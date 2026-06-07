const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');
const expressLayouts = require('express-ejs-layouts');
const nodemailer = require('nodemailer');
const { DatabaseSync } = require('node:sqlite');
const { ensurePoolSchema: ensureWorldCupPoolSchema, seedWorldCup2026 } = require('./scripts/seed-worldcup2026');
const {
  compliancePresentation,
  validateStartupCompliance
} = require('./compliance/guardrails');

dotenv.config();

const complianceStartup = validateStartupCompliance(process.env);
if (!complianceStartup.ok) {
  throw new Error(`Compliance configuration error: ${complianceStartup.issues.join(' ')}`);
}

const app = express();
const PORT = Number(process.env.PORT || 3010);
const SESSION_SECRET = process.env.SESSION_SECRET;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
const EMAIL_HASH_SECRET = process.env.EMAIL_HASH_SECRET;
const MAIL_MODE = (process.env.MAIL_MODE || 'console').toLowerCase();
const POOL_LOGIN_MODE_RAW = (process.env.POOL_LOGIN_MODE || '').trim().toLowerCase();
const POOL_ACCESS_CODE = process.env.POOL_ACCESS_CODE || '';
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${PORT}`;
const SMTP_HOST = process.env.SMTP_HOST || '';
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || 'Sierrayai <no-reply@serrayai.com>';
const ONE_DAY_HOURS = 24;
const POST_VISIBILITY_HOURS = 48;
const MAGIC_LINK_MINUTES = 30;
const REACTION_TYPES = new Set(['thumb', 'heart']);
const TOPIC_LABELS = Object.freeze({
  general: 'General',
  news: 'News',
  community: 'Community',
  culture: 'Culture',
  sports: 'Sports',
  education: 'Education',
  health: 'Health',
  politics: 'Politics',
  business: 'Business',
  environment: 'Environment',
  emergency: 'Emergency'
});
const TOPIC_OPTIONS = Object.entries(TOPIC_LABELS).map(([value, label]) => ({ value, label }));
const TOPIC_KEYS = Object.keys(TOPIC_LABELS);
const TOPIC_SET = new Set(TOPIC_KEYS);
const ALLOWED_AUDIO_EXTENSIONS = /\.(mp3|m4a|ogg|wav)$/i;
const ALLOWED_COVER_EXTENSIONS = /\.(jpe?g|png|webp|gif)$/i;
const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'serrayai.sqlite');

if (!SESSION_SECRET) {
  throw new Error('SESSION_SECRET is missing from .env');
}

if (!ADMIN_PASSWORD_HASH) {
  throw new Error('ADMIN_PASSWORD_HASH is missing from .env');
}

if (!EMAIL_HASH_SECRET) {
  throw new Error('EMAIL_HASH_SECRET is missing from .env');
}

fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(dbPath);
let mailTransport = null;
const complianceState = compliancePresentation(process.env);

function resolvePoolLoginMode() {
  if (POOL_LOGIN_MODE_RAW === 'code' || POOL_LOGIN_MODE_RAW === 'magic') {
    return POOL_LOGIN_MODE_RAW;
  }
  return MAIL_MODE === 'smtp' ? 'magic' : 'code';
}

const POOL_LOGIN_MODE = resolvePoolLoginMode();

ensureSchema();
seedWorldCupScheduleIfEmpty();
cleanupExpiredPosts();
setInterval(cleanupExpiredPosts, 60 * 60 * 1000).unref();

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'https:', 'data:'],
      frameSrc: ["'self'", 'https://www.youtube-nocookie.com', 'https://w.soundcloud.com'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      upgradeInsecureRequests: null
    }
  },
  referrerPolicy: {
    policy: 'strict-origin-when-cross-origin'
  },
  crossOriginEmbedderPolicy: false
}));

app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use('/static', express.static(path.join(__dirname, 'public'), {
  maxAge: '1h',
  extensions: false
}));

app.use(session({
  name: 'serrayai.sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));


function createPoolAutoSeedBackup() {
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const backupPath = path.join(dataDir, `serrayai.sqlite.backup.pool-auto.${timestamp}`);
  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

function seedWorldCupScheduleIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS match_count FROM worldcup_matches').get();
  if (Number(row?.match_count || 0) > 0) {
    return;
  }

  const backupPath = createPoolAutoSeedBackup();
  const result = seedWorldCup2026({ db });
  console.log(`World Cup Pool auto-seed complete: ${result.inserted} inserted, ${result.updated} updated, ${result.total} total. Database backup: ${backupPath}`);
}

function ensureSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      body TEXT,
      media_type TEXT NOT NULL DEFAULT 'none',
      original_url TEXT,
      embed_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      CHECK (media_type IN ('none', 'youtube', 'image'))
    )
  `);

  const columns = new Set(
    db.prepare('PRAGMA table_info(posts)').all().map((column) => column.name)
  );

  if (!columns.has('email_hash')) {
    db.exec('ALTER TABLE posts ADD COLUMN email_hash TEXT');
  }
  if (!columns.has('expires_at')) {
    db.exec('ALTER TABLE posts ADD COLUMN expires_at DATETIME');
  }
  if (!columns.has('status')) {
    db.exec(`ALTER TABLE posts ADD COLUMN status TEXT DEFAULT 'active'`);
  }
  if (!columns.has('word_count')) {
    db.exec('ALTER TABLE posts ADD COLUMN word_count INTEGER DEFAULT 0');
  }
  if (!columns.has('topic')) {
    db.exec(`ALTER TABLE posts ADD COLUMN topic TEXT DEFAULT 'general'`);
  }
  if (!columns.has('author_key')) {
    db.exec(`ALTER TABLE posts ADD COLUMN author_key TEXT`);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS magic_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      email_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      used_at DATETIME,
      request_ip_hash TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_posts_email_hash_created_at
      ON posts(email_hash, created_at);
    CREATE INDEX IF NOT EXISTS idx_posts_expires_at
      ON posts(expires_at);
    CREATE INDEX IF NOT EXISTS idx_magic_links_token_hash
      ON magic_links(token_hash);
    CREATE INDEX IF NOT EXISTS idx_magic_links_email_hash_created_at
      ON magic_links(email_hash, created_at);
    CREATE INDEX IF NOT EXISTS idx_posts_topic_created
      ON posts(topic, created_at);
  `);

  ensureReactionSchema();
  ensureMusicSchema();
  ensureWorldCupPoolSchema(db);

  db.prepare(`
    UPDATE posts
    SET status = 'active'
    WHERE status IS NULL OR TRIM(status) = ''
  `).run();

  db.prepare(`
    UPDATE posts
    SET expires_at = datetime(created_at, '+${POST_VISIBILITY_HOURS} hours')
    WHERE expires_at IS NULL
  `).run();

  db.prepare(`
    UPDATE posts
    SET topic = 'general'
    WHERE topic IS NULL
       OR TRIM(topic) = ''
       OR topic NOT IN (${TOPIC_KEYS.map(() => '?').join(', ')})
  `).run(...TOPIC_KEYS);

  db.prepare(`
    UPDATE posts
    SET author_key = CASE
      WHEN email_hash IS NOT NULL AND TRIM(email_hash) != '' THEN 'legacy:email:' || email_hash
      ELSE 'legacy:post:' || id
    END
    WHERE author_key IS NULL
       OR TRIM(author_key) = ''
  `).run();

  const rowsNeedingWordCount = db.prepare(`
    SELECT id, body
    FROM posts
    WHERE body IS NOT NULL
      AND TRIM(body) != ''
      AND (word_count IS NULL OR word_count = 0)
  `).all();

  const updateWordCount = db.prepare('UPDATE posts SET word_count = ? WHERE id = ?');
  for (const row of rowsNeedingWordCount) {
    updateWordCount.run(countWords(row.body), row.id);
  }
}

function ensureReactionSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS post_reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      session_token TEXT NOT NULL,
      voter_key TEXT,
      reaction_type TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      UNIQUE (post_id, session_token),
      CHECK (reaction_type IN ('thumb', 'heart'))
    );

    CREATE INDEX IF NOT EXISTS idx_post_reactions_post_id
      ON post_reactions(post_id);
    CREATE INDEX IF NOT EXISTS idx_post_reactions_session_token
      ON post_reactions(session_token);
  `);

  const reactionColumns = new Set(
    db.prepare('PRAGMA table_info(post_reactions)').all().map((column) => column.name)
  );

  if (!reactionColumns.has('voter_key')) {
    db.exec('ALTER TABLE post_reactions ADD COLUMN voter_key TEXT');
  }

  db.prepare(`
    UPDATE post_reactions
    SET voter_key = 'legacy:' || session_token
    WHERE voter_key IS NULL
       OR TRIM(voter_key) = ''
  `).run();

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_post_reactions_post_voter_key
      ON post_reactions(post_id, voter_key);
    CREATE INDEX IF NOT EXISTS idx_post_reactions_voter_key
      ON post_reactions(voter_key);
  `);
}

function cleanupExpiredPosts() {
  db.prepare(`
    DELETE FROM posts
    WHERE expires_at IS NOT NULL
      AND expires_at <= datetime('now')
  `).run();
}

function ensureMusicSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS music_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist TEXT,
      audio_url TEXT,
      cover_url TEXT,
      source_type TEXT DEFAULT 'direct_audio',
      source_url TEXT,
      embed_url TEXT,
      embed_title TEXT,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const columns = new Set(
    db.prepare('PRAGMA table_info(music_tracks)').all().map((column) => column.name)
  );

  if (!columns.has('artist')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN artist TEXT`);
  }
  if (!columns.has('audio_url')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN audio_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!columns.has('cover_url')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN cover_url TEXT`);
  }
  if (!columns.has('source_type')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN source_type TEXT DEFAULT 'direct_audio'`);
  }
  if (!columns.has('source_url')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN source_url TEXT`);
  }
  if (!columns.has('embed_url')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN embed_url TEXT`);
  }
  if (!columns.has('embed_title')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN embed_title TEXT`);
  }
  if (!columns.has('is_active')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN is_active INTEGER DEFAULT 1`);
  }
  if (!columns.has('sort_order')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN sort_order INTEGER DEFAULT 0`);
  }
  if (!columns.has('created_at')) {
    db.exec(`ALTER TABLE music_tracks ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP`);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_music_tracks_active_sort
      ON music_tracks(is_active, sort_order, created_at);
  `);

  db.prepare(`
    UPDATE music_tracks
    SET is_active = 1
    WHERE is_active IS NULL
  `).run();

  db.prepare(`
    UPDATE music_tracks
    SET source_type = CASE
      WHEN source_type IS NULL OR TRIM(source_type) = '' THEN
        CASE
          WHEN audio_url IS NOT NULL AND (
            audio_url LIKE 'https://soundcloud.com/%'
            OR audio_url LIKE 'https://www.soundcloud.com/%'
            OR audio_url LIKE 'https://on.soundcloud.com/%'
            OR audio_url LIKE 'https://snd.sc/%'
          ) THEN 'soundcloud'
          ELSE 'direct_audio'
        END
      ELSE source_type
    END
  `).run();

  db.prepare(`
    UPDATE music_tracks
    SET source_url = COALESCE(NULLIF(TRIM(source_url), ''), audio_url)
    WHERE source_url IS NULL OR TRIM(source_url) = ''
  `).run();
}

function ensureCsrfToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString('hex');
  }
  return req.session.csrfToken;
}

function ensureReactionToken(req) {
  if (!req.session.reactionToken) {
    req.session.reactionToken = crypto.randomBytes(24).toString('hex');
  }
  return req.session.reactionToken;
}

function setFlash(req, type, message) {
  req.session.flash = { type, message };
}

function consumeFlash(req) {
  const flash = req.session.flash || null;
  delete req.session.flash;
  return flash;
}

function requireCsrf(req, res, next) {
  const expected = req.session.csrfToken;
  const actual = req.body.csrfToken;
  if (!expected || !actual || expected !== actual) {
    return res.status(403).render('login', {
      pageTitle: 'Login',
      form: { username: req.body.username || '' },
      error: 'Session security expired. Refresh the page and try again.'
    });
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.session.user || req.session.user.username !== ADMIN_USERNAME) {
    setFlash(req, 'error', 'Please sign in before opening the admin page.');
    return res.redirect('/login');
  }
  next();
}

function validateCsrf(req) {
  return Boolean(req.session.csrfToken && req.body.csrfToken && req.session.csrfToken === req.body.csrfToken);
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeEmail(value) {
  return normalizeText(value).toLowerCase();
}

function normalizeTopic(value) {
  const topic = normalizeText(value).toLowerCase();
  return TOPIC_SET.has(topic) ? topic : 'general';
}

function normalizeSortOrder(value) {
  const sortOrder = Number.parseInt(String(value ?? '').trim(), 10);
  if (!Number.isInteger(sortOrder)) {
    return 0;
  }
  return Math.max(-9999, Math.min(9999, sortOrder));
}

function normalizeCheckbox(value) {
  return value === 'on' || value === '1' || value === 'true';
}

function getClientIp(req) {
  return normalizeText(req.ip || req.socket?.remoteAddress || 'unknown-ip').slice(0, 255);
}

function getUserAgent(req) {
  return normalizeText(req.get('user-agent') || 'unknown-ua').slice(0, 512);
}

function buildVisitorKey(req) {
  return hmacSha256(`visitor:${getClientIp(req)}|${getUserAgent(req)}`);
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isForbiddenHostname(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'localhost'
    || host === '::1'
    || host.endsWith('.local')
    || /^127\./.test(host)
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^169\.254\./.test(host)
    || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    || host.startsWith('fe80:')
    || host.startsWith('fc')
    || host.startsWith('fd');
}

function countWords(value) {
  const text = normalizeText(value);
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

function bodyContainsUrl(value) {
  return /\b((https?:\/\/|www\.)\S+)\b/i.test(value);
}

function hmacSha256(value) {
  return crypto.createHmac('sha256', EMAIL_HASH_SECRET).update(value).digest('hex');
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function originFromPublicBaseUrl() {
  try {
    return new URL(PUBLIC_BASE_URL).origin;
  } catch {
    return `http://127.0.0.1:${PORT}`;
  }
}

function listVisiblePosts(voterKey) {
  ensureReactionSchema();
  const posts = db.prepare(`
    SELECT
      posts.id,
      posts.topic,
      posts.body,
      posts.media_type,
      posts.original_url,
      posts.embed_url,
      posts.created_at,
      posts.expires_at,
      posts.word_count,
      COALESCE(reaction_totals.thumb_count, 0) AS thumb_count,
      COALESCE(reaction_totals.heart_count, 0) AS heart_count,
      viewer_reaction.reaction_type AS viewer_reaction,
      CASE
        WHEN posts.author_key IS NOT NULL AND posts.author_key = ? THEN 1
        ELSE 0
      END AS viewer_is_owner
    FROM posts
    LEFT JOIN (
      SELECT
        post_id,
        SUM(CASE WHEN reaction_type = 'thumb' THEN 1 ELSE 0 END) AS thumb_count,
        SUM(CASE WHEN reaction_type = 'heart' THEN 1 ELSE 0 END) AS heart_count
      FROM post_reactions
      GROUP BY post_id
    ) AS reaction_totals
      ON reaction_totals.post_id = posts.id
    LEFT JOIN post_reactions AS viewer_reaction
      ON viewer_reaction.post_id = posts.id
     AND viewer_reaction.voter_key = ?
    WHERE posts.status = 'active'
      AND posts.expires_at > datetime('now')
    ORDER BY datetime(posts.created_at) DESC, posts.id DESC
  `).all(voterKey, voterKey);

  return posts;
}

function findVisiblePostById(postId) {
  return db.prepare(`
    SELECT id, author_key
    FROM posts
    WHERE id = ?
      AND status = 'active'
      AND expires_at > datetime('now')
  `).get(postId);
}

function listAdminPosts(filter = 'active') {
  let whereClause = `status = 'active' AND expires_at > datetime('now')`;
  if (filter === 'expired') {
    whereClause = `expires_at <= datetime('now') OR status != 'active'`;
  } else if (filter === 'all') {
    whereClause = '1 = 1';
  }

  const posts = db.prepare(`
    SELECT
      id,
      topic,
      body,
      media_type,
      original_url,
      embed_url,
      created_at,
      expires_at,
      status,
      word_count,
      CASE
        WHEN expires_at <= datetime('now') OR status != 'active' THEN 1
        ELSE 0
      END AS is_expired
    FROM posts
    WHERE ${whereClause}
    ORDER BY datetime(created_at) DESC, id DESC
  `).all();

  return posts;
}

function extractYouTubeId(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  let id = null;

  if (host === 'youtu.be') {
    id = parts[0] || null;
  } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    if (parsed.pathname === '/watch') {
      id = parsed.searchParams.get('v');
    } else if (parts[0] === 'shorts' || parts[0] === 'embed') {
      id = parts[1] || null;
    }
  }

  return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
}

function isDirectImageUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return ['http:', 'https:'].includes(parsed.protocol)
      && /\.(png|jpe?g|gif|webp)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isDirectImgbbImageUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return ['http:', 'https:'].includes(parsed.protocol)
      && parsed.hostname.toLowerCase() === 'i.ibb.co'
      && /\.(png|jpe?g|gif|webp)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isAllowedDirectMediaUrl(rawUrl, extensionPattern, disallowedHosts = []) {
  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();
    return parsed.protocol === 'https:'
      && !isForbiddenHostname(hostname)
      && !disallowedHosts.includes(hostname)
      && extensionPattern.test(parsed.pathname);
  } catch {
    return false;
  }
}

function isDirectAudioUrl(rawUrl) {
  return isAllowedDirectMediaUrl(rawUrl, ALLOWED_AUDIO_EXTENSIONS, [
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtu.be',
    'spotify.com',
    'www.spotify.com',
    'open.spotify.com'
  ]);
}

function isDirectCoverUrl(rawUrl) {
  return isAllowedDirectMediaUrl(rawUrl, ALLOWED_COVER_EXTENSIONS);
}

function isSoundCloudUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);
    const canonicalHosts = ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'];
    const shortHosts = ['on.soundcloud.com', 'snd.sc'];

    if (parsed.protocol !== 'https:' || isForbiddenHostname(hostname)) {
      return false;
    }

    if (canonicalHosts.includes(hostname)) {
      return parts.length >= 2;
    }

    if (shortHosts.includes(hostname)) {
      return parts.length >= 1;
    }

    return false;
  } catch {
    return false;
  }
}

function sanitizeSoundCloudEmbedUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'w.soundcloud.com') {
      return null;
    }
    if (!parsed.pathname.startsWith('/player')) {
      return null;
    }

    parsed.searchParams.set('auto_play', 'false');
    parsed.searchParams.set('show_comments', 'false');
    parsed.searchParams.set('maxheight', '166');
    return parsed.toString();
  } catch {
    return null;
  }
}

async function resolveSoundCloudEmbed(rawUrl) {
  const value = normalizeText(rawUrl);
  if (!isSoundCloudUrl(value)) {
    throw new Error('Use a public SoundCloud track, playlist, or share link over HTTPS.');
  }

  const oEmbedUrl = new URL('https://soundcloud.com/oembed');
  oEmbedUrl.searchParams.set('format', 'json');
  oEmbedUrl.searchParams.set('url', value);
  oEmbedUrl.searchParams.set('auto_play', 'false');
  oEmbedUrl.searchParams.set('show_comments', 'false');
  oEmbedUrl.searchParams.set('maxheight', '166');

  let response;
  try {
    response = await fetch(oEmbedUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
      headers: {
        'user-agent': 'sierrayai-fetch/1.0'
      }
    });
  } catch {
    throw new Error('Deze SoundCloud-link kan niet worden embedded. Controleer of de track/playlist publiek is en embedden toestaat.');
  }

  if (!response.ok) {
    throw new Error('Deze SoundCloud-link kan niet worden embedded. Controleer of de track/playlist publiek is en embedden toestaat.');
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Deze SoundCloud-link kan niet worden embedded. Controleer of de track/playlist publiek is en embedden toestaat.');
  }

  const html = String(payload.html || '');
  const title = normalizeText(payload.title || '');
  const iframeMatch = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  const embedUrl = sanitizeSoundCloudEmbedUrl(iframeMatch ? iframeMatch[1] : '');

  if (!embedUrl) {
    throw new Error('Deze SoundCloud-link kan niet worden embedded. Controleer of de track/playlist publiek is en embedden toestaat.');
  }

  return {
    sourceType: 'soundcloud',
    sourceUrl: value,
    audioUrl: '',
    embedUrl,
    embedTitle: title || null
  };
}

async function resolveMusicTrackSource(rawUrl) {
  const value = normalizeText(rawUrl);
  if (isDirectAudioUrl(value)) {
    return {
      sourceType: 'direct_audio',
      sourceUrl: value,
      audioUrl: value,
      embedUrl: null,
      embedTitle: null
    };
  }

  if (isSoundCloudUrl(value)) {
    return resolveSoundCloudEmbed(value);
  }

  throw new Error('Use either a direct HTTPS audio link ending in .mp3, .m4a, .ogg, or .wav, or a public SoundCloud track, playlist, or share link.');
}

async function assertRemoteImageUrl(rawUrl) {
  const headers = { 'user-agent': 'sierrayai-fetch/1.0' };
  let response = await fetch(rawUrl, {
    method: 'HEAD',
    redirect: 'follow',
    signal: AbortSignal.timeout(5000),
    headers
  });

  const headContentType = String(response.headers.get('content-type') || '').toLowerCase();
  if (!response.ok || !headContentType.startsWith('image/')) {
    response = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers
    });
  }

  const contentType = String(response.headers.get('content-type') || '').toLowerCase();
  if (!response.ok || !contentType.startsWith('image/')) {
    throw new Error('The image is not reachable. Use a working direct image URL or valid ImgBB page.');
  }
}

async function resolveImgbbPage(rawUrl) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();
  if (!['imgbb.com', 'www.imgbb.com', 'ibb.co', 'www.ibb.co'].includes(host)) {
    throw new Error('Use only a valid ImgBB or direct image link.');
  }

  const response = await fetch(parsed.toString(), {
    redirect: 'follow',
    signal: AbortSignal.timeout(5000),
    headers: {
      'user-agent': 'sierrayai-fetch/1.0'
    }
  });

  if (!response.ok) {
    throw new Error('The ImgBB page could not be fetched. Prefer a direct image link.');
  }

  const html = await response.text();
  const match = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);

  if (!match || !match[1] || !isDirectImageUrl(match[1])) {
    throw new Error('Use a direct ImgBB image link.');
  }

  await assertRemoteImageUrl(match[1]);
  return match[1];
}

async function resolveYoutubeMedia(rawUrl) {
  const value = normalizeText(rawUrl);
  if (!value) {
    return { mediaType: 'none', originalUrl: null, embedUrl: null };
  }

  const youtubeId = extractYouTubeId(value);
  if (!youtubeId) {
    throw new Error('Use only a valid youtube.com or youtu.be link.');
  }

  const origin = encodeURIComponent(originFromPublicBaseUrl());
  return {
    mediaType: 'youtube',
    originalUrl: value,
    embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&modestbranding=1&origin=${origin}`
  };
}

async function resolveImageMedia(rawUrl) {
  const value = normalizeText(rawUrl);
  if (!value) {
    return { mediaType: 'none', originalUrl: null, embedUrl: null };
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Use only a valid YouTube link, direct image link, or ImgBB link.');
  }
  const host = parsed.hostname.toLowerCase();

  if (isDirectImageUrl(value)) {
    await assertRemoteImageUrl(value);
    return {
      mediaType: 'image',
      originalUrl: value,
      embedUrl: value
    };
  }

  if (['imgbb.com', 'www.imgbb.com', 'ibb.co', 'www.ibb.co'].includes(host)) {
    const resolvedImage = await resolveImgbbPage(value);
    return {
      mediaType: 'image',
      originalUrl: value,
      embedUrl: resolvedImage
    };
  }

  throw new Error('Use only a valid YouTube link, direct image link, or ImgBB link.');
}

async function resolvePublicMedia(rawUrl) {
  const value = normalizeText(rawUrl);
  if (!value) {
    return { mediaType: 'none', originalUrl: null, embedUrl: null };
  }

  const youtubeId = extractYouTubeId(value);
  if (youtubeId) {
    return resolveYoutubeMedia(value);
  }

  return resolveImageMedia(value);
}

function getPostFormDefaults() {
  return { topic: 'general', body: '', mediaUrl: '' };
}

function getAdminFormDefaults() {
  return { topic: 'general', body: '', youtubeUrl: '', imageUrl: '' };
}

function getMusicTrackFormDefaults() {
  return {
    title: '',
    artist: '',
    audioUrl: '',
    coverUrl: '',
    sortOrder: '0',
    isActive: true
  };
}

function enrichMusicTrack(row) {
  const sourceType = row.source_type || 'direct_audio';
  return {
    ...row,
    source_type: sourceType,
    source_url: row.source_url || row.audio_url,
    embed_url: sourceType === 'soundcloud' ? (row.embed_url || null) : null,
    embed_title: row.embed_title || null
  };
}

function getRequestLinkDefaults() {
  return { email: '', website: '' };
}

function getPoolJoinDefaults() {
  return { display_name: '', email: '', pool_code: '' };
}

function buildMagicLink(rawToken) {
  return new URL(`/write/${rawToken}`, PUBLIC_BASE_URL).toString();
}


function normalizeDisplayName(value) {
  return normalizeText(value).replace(/\s+/g, ' ').slice(0, 40);
}

function normalizePoolCode(value) {
  return normalizeText(value).replace(/\s+/g, ' ').slice(0, 80);
}

function containsHtml(value) {
  return /<[^>]*>|[<>]/.test(String(value || ''));
}

function safeTokenEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''), 'utf8');
  const rightBuffer = Buffer.from(String(right || ''), 'utf8');
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function buildPoolMagicLink(rawToken) {
  return new URL(`/pool/play/${rawToken}`, PUBLIC_BASE_URL).toString();
}

async function sendPoolMagicLinkEmail(magicLink, emailAddress) {
  if (MAIL_MODE === 'console') {
    console.log(`[pool-magic-link] ${magicLink}`);
    return;
  }

  const transport = await getMailTransport();
  await transport.sendMail({
    from: SMTP_FROM,
    to: emailAddress,
    subject: 'Your World Cup Pool link',
    text: [
      'Click this link to join or open your World Cup Pool predictions.',
      'The link is valid for 30 minutes and can be used once.',
      '',
      magicLink
    ].join('\n')
  });
}

function findValidPoolToken(rawToken) {
  const tokenHash = sha256(rawToken);
  return db.prepare(`
    SELECT id, token_hash, email_hash, display_name, created_at, expires_at, used_at
    FROM pool_tokens
    WHERE token_hash = ?
      AND used_at IS NULL
      AND expires_at > datetime('now')
  `).get(tokenHash);
}

function requirePoolPlayer(req, res, next) {
  if (!req.session.pool_player_id) {
    setFlash(req, 'error', 'Sign in to the pool before making predictions.');
    return res.redirect('/pool/join');
  }
  const player = getPoolPlayer(req.session.pool_player_id);
  if (!player) {
    delete req.session.pool_player_id;
    setFlash(req, 'error', 'Your pool session expired. Join again to continue.');
    return res.redirect('/pool/join');
  }
  req.poolPlayer = player;
  next();
}

function getPoolPlayer(playerId) {
  return db.prepare(`
    SELECT id, display_name, created_at, last_login_at, is_active
    FROM pool_players
    WHERE id = ?
      AND is_active = 1
  `).get(playerId);
}

function getPoolLockMinutes() {
  const row = db.prepare(`SELECT value FROM pool_settings WHERE key = 'prediction_lock_minutes'`).get();
  const value = Number.parseInt(row?.value || '5', 10);
  return Number.isInteger(value) && value >= 0 ? value : 5;
}

function renderPoolJoin(res, options = {}) {
  const form = { ...getPoolJoinDefaults(), ...(options.form || {}) };
  form.pool_code = '';
  return res.status(options.statusCode || 200).render('pool-join', {
    pageTitle: 'Join the World Cup Pool',
    form,
    error: options.error || null,
    successMessage: options.successMessage || null,
    loginMode: POOL_LOGIN_MODE
  });
}

function toUtcDate(value) {
  return new Date(`${String(value).replace(' ', 'T')}Z`);
}

function formatEt(value) {
  const date = toUtcDate(value);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  }).format(date);
}

function isPredictionLocked(match, lockMinutes = getPoolLockMinutes()) {
  return toUtcDate(match.kickoff_utc).getTime() - (lockMinutes * 60 * 1000) <= Date.now();
}

function getMatchLabel(row, side) {
  return row[`${side}_team_name`] || row[`${side}_placeholder`] || 'TBD';
}

function isKnockoutStage(stage) {
  return !String(stage || '').startsWith('Group ');
}

function decoratePoolMatch(row, lockMinutes = getPoolLockMinutes()) {
  const locked = isPredictionLocked(row, lockMinutes);
  const resultSet = row.home_score !== null && row.away_score !== null;
  return {
    ...row,
    home_label: getMatchLabel(row, 'home'),
    away_label: getMatchLabel(row, 'away'),
    kickoff_iso: `${String(row.kickoff_utc).replace(' ', 'T')}Z`,
    kickoff_et: formatEt(row.kickoff_utc),
    is_locked: locked,
    is_knockout: isKnockoutStage(row.stage),
    result_set: resultSet,
    prediction_status: locked ? 'Locked' : 'Open'
  };
}

function listPoolMatches({ playerId = null, filter = 'upcoming', limit = null } = {}) {
  const lockMinutes = getPoolLockMinutes();
  const rows = db.prepare(`
    SELECT
      worldcup_matches.*,
      pool_predictions.predicted_home_score,
      pool_predictions.predicted_away_score,
      pool_predictions.points,
      pool_predictions.exact_score,
      pool_predictions.correct_outcome,
      pool_predictions.correct_goal_difference,
      pool_predictions.locked_at AS prediction_locked_at
    FROM worldcup_matches
    LEFT JOIN pool_predictions
      ON pool_predictions.match_id = worldcup_matches.id
     AND pool_predictions.player_id = ?
    ORDER BY datetime(worldcup_matches.kickoff_utc) ASC, worldcup_matches.fifa_match_no ASC
  `).all(playerId || -1).map((row) => decoratePoolMatch(row, lockMinutes));

  let filtered = rows;
  if (filter === 'upcoming') {
    filtered = rows.filter((match) => !match.is_locked);
  } else if (filter === 'group') {
    filtered = rows.filter((match) => String(match.stage).startsWith('Group '));
  } else if (filter === 'knockout') {
    filtered = rows.filter((match) => match.is_knockout);
  } else if (filter === 'missing') {
    filtered = rows.filter((match) => !match.is_locked && match.predicted_home_score === null);
  }

  return Number.isInteger(limit) ? filtered.slice(0, limit) : filtered;
}

function groupMatchesByDate(matches) {
  const groups = [];
  for (const match of matches) {
    const dateKey = match.kickoff_iso.slice(0, 10);
    let group = groups[groups.length - 1];
    if (!group || group.dateKey !== dateKey) {
      group = { dateKey, matches: [] };
      groups.push(group);
    }
    group.matches.push(match);
  }
  return groups;
}

function getPoolSummary() {
  const matchRow = db.prepare('SELECT COUNT(*) AS count FROM worldcup_matches').get();
  const playerRow = db.prepare('SELECT COUNT(*) AS count FROM pool_players WHERE is_active = 1').get();
  const predictionRow = db.prepare('SELECT COUNT(*) AS count FROM pool_predictions').get();
  return {
    matchCount: Number(matchRow?.count || 0),
    playerCount: Number(playerRow?.count || 0),
    predictionCount: Number(predictionRow?.count || 0),
    expectedMatches: 104
  };
}

function getLeaderboard(limit = null) {
  const rows = db.prepare(`
    SELECT
      pool_players.id,
      pool_players.display_name,
      COALESCE(SUM(pool_predictions.points), 0) AS total_points,
      COALESCE(SUM(pool_predictions.exact_score), 0) AS exact_scores,
      COALESCE(SUM(pool_predictions.correct_outcome), 0) AS correct_outcomes,
      COUNT(pool_predictions.id) AS predictions_count
    FROM pool_players
    LEFT JOIN pool_predictions
      ON pool_predictions.player_id = pool_players.id
    WHERE pool_players.is_active = 1
    GROUP BY pool_players.id
    ORDER BY total_points DESC,
             exact_scores DESC,
             correct_outcomes DESC,
             predictions_count DESC,
             pool_players.display_name ASC
  `).all();
  const ranked = rows.map((row, index) => ({ ...row, rank: index + 1 }));
  return Number.isInteger(limit) ? ranked.slice(0, limit) : ranked;
}

function getOutcome(home, away) {
  if (home > away) return 'home';
  if (home < away) return 'away';
  return 'draw';
}

function calculatePredictionPoints(prediction, match) {
  if (match.home_score === null || match.away_score === null) {
    return { points: 0, exact_score: 0, correct_outcome: 0, correct_goal_difference: 0 };
  }

  const exact = prediction.predicted_home_score === match.home_score
    && prediction.predicted_away_score === match.away_score;
  if (exact) {
    return { points: 5, exact_score: 1, correct_outcome: 1, correct_goal_difference: 1 };
  }

  const correctOutcome = getOutcome(prediction.predicted_home_score, prediction.predicted_away_score) === getOutcome(match.home_score, match.away_score);
  const correctGoalDifference = (prediction.predicted_home_score - prediction.predicted_away_score) === (match.home_score - match.away_score);
  return {
    points: correctOutcome ? 3 + (correctGoalDifference ? 1 : 0) : 0,
    exact_score: 0,
    correct_outcome: correctOutcome ? 1 : 0,
    correct_goal_difference: correctOutcome && correctGoalDifference ? 1 : 0
  };
}

function recalculateMatchPoints(matchId) {
  const match = db.prepare(`
    SELECT id, home_score, away_score
    FROM worldcup_matches
    WHERE id = ?
  `).get(matchId);
  if (!match) {
    return 0;
  }

  const predictions = db.prepare(`
    SELECT id, predicted_home_score, predicted_away_score
    FROM pool_predictions
    WHERE match_id = ?
  `).all(matchId);
  const update = db.prepare(`
    UPDATE pool_predictions
    SET points = ?,
        exact_score = ?,
        correct_outcome = ?,
        correct_goal_difference = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  for (const prediction of predictions) {
    const score = calculatePredictionPoints(prediction, match);
    update.run(score.points, score.exact_score, score.correct_outcome, score.correct_goal_difference, prediction.id);
  }
  return predictions.length;
}

function recalculateAllPoints() {
  const matches = db.prepare('SELECT id FROM worldcup_matches').all();
  let total = 0;
  for (const match of matches) {
    total += recalculateMatchPoints(match.id);
  }
  return total;
}

function parsePoolScore(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const number = Number.parseInt(text, 10);
  return Number.isInteger(number) && number >= 0 && number <= 30 ? number : null;
}


function csvEscape(value) {
  const text = value === null || typeof value === 'undefined' ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function getPoolMatchById(matchId) {
  return db.prepare('SELECT * FROM worldcup_matches WHERE id = ?').get(matchId);
}

function listActiveMusicTracks() {
  ensureMusicSchema();
  return db.prepare(`
    SELECT
      id,
      title,
      artist,
      audio_url,
      cover_url,
      source_type,
      source_url,
      embed_url,
      embed_title,
      is_active,
      sort_order,
      created_at
    FROM music_tracks
    WHERE is_active = 1
    ORDER BY sort_order ASC, datetime(created_at) DESC, id DESC
  `).all().map(enrichMusicTrack);
}

function listAdminMusicTracks() {
  ensureMusicSchema();
  return db.prepare(`
    SELECT
      id,
      title,
      artist,
      audio_url,
      cover_url,
      source_type,
      source_url,
      embed_url,
      embed_title,
      is_active,
      sort_order,
      created_at
    FROM music_tracks
    ORDER BY sort_order ASC, datetime(created_at) DESC, id DESC
  `).all().map(enrichMusicTrack);
}

function renderAdminPage(res, {
  filter = 'active',
  form = getAdminFormDefaults(),
  postError = null,
  musicForm = getMusicTrackFormDefaults(),
  musicError = null,
  statusCode = 200
} = {}) {
  return res.status(statusCode).render('admin', {
    pageTitle: 'Admin',
    posts: listAdminPosts(filter),
    musicTracks: listAdminMusicTracks(),
    poolSummary: getPoolSummary(),
    filter,
    form,
    postError,
    musicForm,
    musicError
  });
}

async function getMailTransport() {
  if (MAIL_MODE !== 'smtp') {
    return null;
  }
  if (mailTransport) {
    return mailTransport;
  }

  mailTransport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined
  });

  return mailTransport;
}

async function sendMagicLinkEmail(magicLink, emailAddress) {
  if (MAIL_MODE === 'console') {
    console.log(`[magic-link] ${magicLink}`);
    return;
  }

  const transport = await getMailTransport();
  await transport.sendMail({
    from: SMTP_FROM,
    to: emailAddress,
    subject: 'Your Sierrayai posting link',
    text: [
      'Click this link to place your message.',
      'The link is valid for 30 minutes and can be used once.',
      '',
      magicLink
    ].join('\n')
  });
}

function findValidMagicLinkByToken(rawToken) {
  const tokenHash = sha256(rawToken);
  return db.prepare(`
    SELECT id, token_hash, email_hash, created_at, expires_at, used_at
    FROM magic_links
    WHERE token_hash = ?
      AND used_at IS NULL
      AND expires_at > datetime('now')
  `).get(tokenHash);
}

function countRecentPostsByEmailHash(emailHash) {
  const row = db.prepare(`
    SELECT COUNT(*) AS post_count
    FROM posts
    WHERE email_hash = ?
      AND created_at >= datetime('now', '-${ONE_DAY_HOURS} hours')
  `).get(emailHash);

  return row ? Number(row.post_count || 0) : 0;
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).render('login', {
      pageTitle: 'Login',
      form: { username: '' },
      error: 'Too many sign-in attempts. Please wait a moment and try again.'
    });
  }
});

const requestLinkLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).render('request-link', {
      pageTitle: 'Place your message',
      form: getRequestLinkDefaults(),
      error: 'Too many link requests. Please try again later.',
      successMessage: null
    });
  }
});

const writeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).render('write', {
      pageTitle: 'Write your message',
      form: getPostFormDefaults(),
      error: 'Too many posting attempts. Please try again later.',
      tokenStatus: 'invalid'
    });
  }
});


const poolJoinLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    renderPoolJoin(res, {
      statusCode: 429,
      error: POOL_LOGIN_MODE === 'code'
        ? 'Too many join attempts. Please try again later.'
        : 'Too many pool link requests. Please try again later.'
    });
  }
});

const predictionLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler(req, res) {
    setFlash(req, 'error', 'Too many prediction saves. Please wait a moment and try again.');
    res.redirect('/pool/predictions');
  }
});

app.use((req, res, next) => {
  res.setHeader('X-SierraYai-Compliance-Mode', complianceState.mode);
  res.setHeader('X-SierraYai-Regulated-Service-Active', String(complianceState.regulated_service_active));
  res.locals.isAuthenticated = Boolean(req.session.user);
  res.locals.isPoolAuthenticated = Boolean(req.session.pool_player_id);
  res.locals.flash = consumeFlash(req);
  res.locals.csrfToken = ensureCsrfToken(req);
  res.locals.topicLabels = TOPIC_LABELS;
  res.locals.topicOptions = TOPIC_OPTIONS;
  res.locals.complianceState = complianceState;
  next();
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/partner-ecosystem', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'partner-ecosystem.html'));
});

app.get('/api/music-tracks', (_req, res) => {
  res.json({
    tracks: listActiveMusicTracks(),
    compliance: complianceState
  });
});

app.post('/posts/:id/reactions', requireCsrf, (req, res) => {
  ensureReactionSchema();
  const postId = Number.parseInt(req.params.id, 10);
  const reactionType = normalizeText(req.body.reactionType);
  const voterKey = buildVisitorKey(req);

  if (!Number.isInteger(postId) || postId <= 0 || !REACTION_TYPES.has(reactionType)) {
    return res.status(400).redirect('/');
  }

  const post = findVisiblePostById(postId);
  if (!post) {
    return res.status(404).redirect('/');
  }

  if (post.author_key && post.author_key === voterKey) {
    setFlash(req, 'error', 'You cannot react to your own post.');
    return res.redirect(`/#post-${postId}`);
  }

  const existingReaction = db.prepare(`
    SELECT id, reaction_type
    FROM post_reactions
    WHERE post_id = ?
      AND voter_key = ?
  `).get(postId, voterKey);

  if (existingReaction) {
    if (existingReaction.reaction_type !== reactionType) {
      db.prepare(`
        UPDATE post_reactions
        SET reaction_type = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(reactionType, existingReaction.id);
    }
  } else {
    db.prepare(`
      INSERT INTO post_reactions (post_id, session_token, voter_key, reaction_type)
      VALUES (?, ?, ?, ?)
    `).run(postId, voterKey, voterKey, reactionType);
  }

  res.redirect(`/#post-${postId}`);
});

app.get('/request-link', (_req, res) => {
  res.render('request-link', {
    pageTitle: 'Place your message',
    form: getRequestLinkDefaults(),
    error: null,
    successMessage: null
  });
});

app.post('/request-link', requestLinkLimiter, async (req, res) => {
  const form = {
    email: normalizeEmail(req.body.email),
    website: normalizeText(req.body.website)
  };

  if (!validateCsrf(req)) {
    return res.status(403).render('request-link', {
      pageTitle: 'Place your message',
      form,
      error: 'Session security expired. Refresh the page and try again.',
      successMessage: null
    });
  }

  if (form.website) {
    return res.render('request-link', {
      pageTitle: 'Place your message',
      form: getRequestLinkDefaults(),
      error: null,
      successMessage: 'If this email address is valid, a posting link has been sent.'
    });
  }

  if (!isValidEmail(form.email)) {
    return res.status(400).render('request-link', {
      pageTitle: 'Place your message',
      form,
      error: 'Enter a valid email address.',
      successMessage: null
    });
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const magicLink = buildMagicLink(rawToken);
  const tokenHash = sha256(rawToken);
  const emailHash = hmacSha256(form.email);
  const requestIpHash = hmacSha256(req.ip || 'unknown');

  db.prepare(`
    INSERT INTO magic_links (token_hash, email_hash, expires_at, request_ip_hash)
    VALUES (?, ?, datetime('now', '+${MAGIC_LINK_MINUTES} minutes'), ?)
  `).run(tokenHash, emailHash, requestIpHash);

  try {
    await sendMagicLinkEmail(magicLink, form.email);
  } catch (error) {
    console.error('Unable to send magic link email:', error.message);
    return res.status(500).render('request-link', {
      pageTitle: 'Place your message',
      form,
      error: 'The link could not be sent right now. Please try again shortly.',
      successMessage: null
    });
  }

  res.render('request-link', {
    pageTitle: 'Place your message',
    form: getRequestLinkDefaults(),
    error: null,
    successMessage: 'If this email address is valid, a posting link has been sent.'
  });
});

app.get('/write/:token', (req, res) => {
  const tokenStatus = findValidMagicLinkByToken(req.params.token) ? 'valid' : 'invalid';
  res.render('write', {
    pageTitle: 'Write your message',
    form: getPostFormDefaults(),
    error: tokenStatus === 'invalid' ? 'This link is invalid or has expired.' : null,
    tokenStatus,
    pageScript: tokenStatus === 'valid' ? 'write-form.js' : null
  });
});

app.post('/write/:token', writeLimiter, async (req, res) => {
  const form = {
    topic: normalizeTopic(req.body.topic),
    body: normalizeText(req.body.body),
    mediaUrl: normalizeText(req.body.mediaUrl)
  };
  const honeypot = normalizeText(req.body.company);

  if (!validateCsrf(req)) {
    return res.status(403).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'Session security expired. Refresh the page and try again.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  const magicLinkRow = findValidMagicLinkByToken(req.params.token);
  if (!magicLinkRow) {
    return res.status(410).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'This link is invalid or has expired.',
      tokenStatus: 'invalid',
      pageScript: null
    });
  }

  if (honeypot) {
    setFlash(req, 'success', 'Your message has been placed and will remain visible for 48 hours.');
    return res.redirect('/');
  }

  if (!form.body && !form.mediaUrl) {
    return res.status(400).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'Add text, a valid YouTube link, or a valid image link.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  if (form.body.length > 1200) {
    return res.status(400).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'Keep your text under 1200 characters.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  if (form.body && bodyContainsUrl(form.body)) {
    return res.status(400).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'Put links in the media field, not in the text.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  const wordCount = countWords(form.body);
  if (wordCount > 140) {
    return res.status(400).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'Use no more than 140 words.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  let media = { mediaType: 'none', originalUrl: null, embedUrl: null };
  try {
    media = await resolvePublicMedia(form.mediaUrl);
  } catch (error) {
    return res.status(400).render('write', {
      pageTitle: 'Write your message',
      form,
      error: error.message || 'The media URL is invalid.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  try {
    db.exec('BEGIN IMMEDIATE');

    const freshToken = findValidMagicLinkByToken(req.params.token);
    if (!freshToken) {
      db.exec('ROLLBACK');
      return res.status(410).render('write', {
        pageTitle: 'Write your message',
        form,
        error: 'This link is invalid or has expired.',
        tokenStatus: 'invalid',
        pageScript: null
      });
    }

    if (countRecentPostsByEmailHash(freshToken.email_hash) > 0) {
      db.exec('ROLLBACK');
      return res.status(429).render('write', {
        pageTitle: 'Write your message',
        form,
        error: 'You can place one message every 24 hours. Please try again later.',
        tokenStatus: 'valid',
        pageScript: 'write-form.js'
      });
    }

    db.prepare(`
      INSERT INTO posts (
        topic,
        body,
        media_type,
        original_url,
        embed_url,
        email_hash,
        author_key,
        expires_at,
        status,
        word_count
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', '+${POST_VISIBILITY_HOURS} hours'), 'active', ?)
    `).run(
      form.topic,
      form.body || null,
      media.mediaType,
      media.originalUrl,
      media.embedUrl,
      freshToken.email_hash,
      buildVisitorKey(req),
      wordCount
    );

    const updateResult = db.prepare(`
      UPDATE magic_links
      SET used_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND used_at IS NULL
    `).run(freshToken.id);

    if (!updateResult.changes) {
      db.exec('ROLLBACK');
      return res.status(409).render('write', {
        pageTitle: 'Write your message',
        form,
        error: 'This link has already been used.',
        tokenStatus: 'invalid',
        pageScript: null
      });
    }

    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors after a failed transaction
    }
    console.error(error);
    return res.status(500).render('write', {
      pageTitle: 'Write your message',
      form,
      error: 'The message could not be placed. Please try again.',
      tokenStatus: 'valid',
      pageScript: 'write-form.js'
    });
  }

  setFlash(req, 'success', 'Your message has been placed and will remain visible for 48 hours.');
  res.redirect('/');
});


app.get('/pool', (req, res) => {
  res.render('pool', {
    pageTitle: 'World Cup Pool',
    pageScript: 'pool-time.js',
    upcomingMatches: listPoolMatches({ playerId: req.session.pool_player_id || null, filter: 'upcoming', limit: 8 }),
    leaderboard: getLeaderboard(10),
    summary: getPoolSummary(),
    poolPlayer: req.session.pool_player_id ? getPoolPlayer(req.session.pool_player_id) : null
  });
});

app.get('/pool/join', (req, res) => {
  renderPoolJoin(res);
});

app.post('/pool/join', poolJoinLimiter, async (req, res) => {
  const form = {
    display_name: normalizeDisplayName(req.body.display_name),
    email: normalizeEmail(req.body.email),
    pool_code: normalizePoolCode(req.body.pool_code)
  };

  if (!validateCsrf(req)) {
    return renderPoolJoin(res, {
      statusCode: 403,
      form,
      error: 'Session security expired. Refresh the page and try again.'
    });
  }

  if (!form.display_name) {
    return renderPoolJoin(res, {
      statusCode: 400,
      form,
      error: 'Add a display name.'
    });
  }

  if (containsHtml(form.display_name)) {
    return renderPoolJoin(res, {
      statusCode: 400,
      form,
      error: 'Display name cannot include HTML.'
    });
  }

  if (!isValidEmail(form.email)) {
    return renderPoolJoin(res, {
      statusCode: 400,
      form,
      error: 'Enter a valid email address.'
    });
  }

  if (POOL_LOGIN_MODE === 'code') {
    if (!form.pool_code) {
      return renderPoolJoin(res, {
        statusCode: 400,
        form,
        error: 'Enter the pool code.'
      });
    }

    if (!POOL_ACCESS_CODE) {
      return renderPoolJoin(res, {
        statusCode: 503,
        form,
        error: 'Pool code login is not configured right now. Please try again shortly.'
      });
    }

    if (!safeTokenEqual(form.pool_code, POOL_ACCESS_CODE)) {
      return renderPoolJoin(res, {
        statusCode: 400,
        form,
        error: 'Invalid pool code.'
      });
    }

    const emailHash = hmacSha256(form.email);

    try {
      db.prepare(`
        INSERT INTO pool_players (display_name, email_hash, last_login_at, is_active)
        VALUES (?, ?, CURRENT_TIMESTAMP, 1)
        ON CONFLICT(email_hash) DO UPDATE SET
          display_name = excluded.display_name,
          last_login_at = CURRENT_TIMESTAMP,
          is_active = 1
      `).run(form.display_name, emailHash);

      const player = db.prepare('SELECT id FROM pool_players WHERE email_hash = ?').get(emailHash);
      if (!player) {
        return renderPoolJoin(res, {
          statusCode: 500,
          form,
          error: 'The pool could not sign you in right now. Please try again shortly.'
        });
      }

      req.session.pool_player_id = player.id;
      setFlash(req, 'success', 'You are in the World Cup Pool.');
      return res.redirect('/pool/predictions');
    } catch (error) {
      console.error('Unable to sign in with pool code:', error.message);
      return renderPoolJoin(res, {
        statusCode: 500,
        form,
        error: 'The pool could not sign you in right now. Please try again shortly.'
      });
    }
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256(rawToken);
  const emailHash = hmacSha256(form.email);
  const requestIpHash = hmacSha256(req.ip || 'unknown');
  const magicLink = buildPoolMagicLink(rawToken);

  db.prepare(`
    INSERT INTO pool_tokens (token_hash, email_hash, display_name, expires_at, request_ip_hash)
    VALUES (?, ?, ?, datetime('now', '+${MAGIC_LINK_MINUTES} minutes'), ?)
  `).run(tokenHash, emailHash, form.display_name, requestIpHash);

  try {
    await sendPoolMagicLinkEmail(magicLink, form.email);
  } catch (error) {
    console.error('Unable to send pool magic link email:', error.message);
    return renderPoolJoin(res, {
      statusCode: 500,
      form,
      error: 'The pool link could not be sent right now. Please try again shortly.'
    });
  }

  renderPoolJoin(res, {
    successMessage: 'If this email address is valid, a pool link has been sent.'
  });
});

app.get('/pool/play/:token', (req, res) => {
  const poolToken = findValidPoolToken(req.params.token);
  if (!poolToken) {
    setFlash(req, 'error', 'This pool link is invalid or has expired.');
    return res.redirect('/pool/join');
  }

  try {
    db.exec('BEGIN IMMEDIATE');
    const freshToken = findValidPoolToken(req.params.token);
    if (!freshToken) {
      db.exec('ROLLBACK');
      setFlash(req, 'error', 'This pool link has already been used or expired.');
      return res.redirect('/pool/join');
    }

    db.prepare(`
      INSERT INTO pool_players (display_name, email_hash, last_login_at, is_active)
      VALUES (?, ?, CURRENT_TIMESTAMP, 1)
      ON CONFLICT(email_hash) DO UPDATE SET
        display_name = excluded.display_name,
        last_login_at = CURRENT_TIMESTAMP,
        is_active = 1
    `).run(freshToken.display_name || 'Player', freshToken.email_hash);

    const player = db.prepare('SELECT id FROM pool_players WHERE email_hash = ?').get(freshToken.email_hash);
    const updateResult = db.prepare(`
      UPDATE pool_tokens
      SET used_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND used_at IS NULL
    `).run(freshToken.id);

    if (!player || !updateResult.changes) {
      db.exec('ROLLBACK');
      setFlash(req, 'error', 'This pool link has already been used.');
      return res.redirect('/pool/join');
    }

    req.session.pool_player_id = player.id;
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    console.error(error);
    setFlash(req, 'error', 'The pool link could not be opened. Try requesting a new link.');
    return res.redirect('/pool/join');
  }

  setFlash(req, 'success', 'You are in the World Cup Pool.');
  res.redirect('/pool/predictions');
});

app.get('/pool/predictions', requirePoolPlayer, (req, res) => {
  const allowedFilters = new Set(['all', 'upcoming', 'group', 'knockout', 'missing']);
  const filter = allowedFilters.has(req.query.filter) ? req.query.filter : 'upcoming';
  const matches = listPoolMatches({ playerId: req.poolPlayer.id, filter });
  res.render('pool-predictions', {
    pageTitle: 'My predictions',
    pageScript: 'pool-time.js',
    poolPlayer: req.poolPlayer,
    filter,
    groupedMatches: groupMatchesByDate(matches),
    lockMinutes: getPoolLockMinutes()
  });
});

app.post('/pool/predictions/:matchId', predictionLimiter, requirePoolPlayer, (req, res) => {
  if (!validateCsrf(req)) {
    setFlash(req, 'error', 'Session security expired. Refresh the page and try again.');
    return res.redirect('/pool/predictions');
  }

  const matchId = Number.parseInt(req.params.matchId, 10);
  const match = Number.isInteger(matchId) ? getPoolMatchById(matchId) : null;
  if (!match) {
    setFlash(req, 'error', 'Match not found.');
    return res.redirect('/pool/predictions');
  }

  if (isPredictionLocked(match)) {
    setFlash(req, 'error', 'Predictions for this match are locked.');
    return res.redirect('/pool/predictions');
  }

  const homeScore = parsePoolScore(req.body.predicted_home_score);
  const awayScore = parsePoolScore(req.body.predicted_away_score);
  if (homeScore === null || awayScore === null) {
    setFlash(req, 'error', 'Use whole-number scores from 0 to 30.');
    return res.redirect('/pool/predictions');
  }

  const score = calculatePredictionPoints({ predicted_home_score: homeScore, predicted_away_score: awayScore }, match);
  db.prepare(`
    INSERT INTO pool_predictions (
      player_id,
      match_id,
      predicted_home_score,
      predicted_away_score,
      points,
      exact_score,
      correct_outcome,
      correct_goal_difference,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(player_id, match_id) DO UPDATE SET
      predicted_home_score = excluded.predicted_home_score,
      predicted_away_score = excluded.predicted_away_score,
      points = excluded.points,
      exact_score = excluded.exact_score,
      correct_outcome = excluded.correct_outcome,
      correct_goal_difference = excluded.correct_goal_difference,
      updated_at = CURRENT_TIMESTAMP
  `).run(req.poolPlayer.id, match.id, homeScore, awayScore, score.points, score.exact_score, score.correct_outcome, score.correct_goal_difference);

  setFlash(req, 'success', 'Prediction saved.');
  res.redirect(`/pool/predictions?filter=${encodeURIComponent(req.body.filter || 'upcoming')}`);
});

app.get('/pool/leaderboard', (_req, res) => {
  res.render('pool-leaderboard', {
    pageTitle: 'Pool leaderboard',
    leaderboard: getLeaderboard(),
    summary: getPoolSummary()
  });
});

app.get('/pool/rules', (_req, res) => {
  res.render('pool-rules', {
    pageTitle: 'Pool rules',
    lockMinutes: getPoolLockMinutes()
  });
});

app.post('/pool/logout', requirePoolPlayer, (req, res) => {
  if (!validateCsrf(req)) {
    setFlash(req, 'error', 'Session security expired. Refresh the page and try again.');
    return res.redirect('/pool');
  }
  delete req.session.pool_player_id;
  setFlash(req, 'success', 'You are signed out of the pool.');
  res.redirect('/pool');
});

app.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect('/admin');
  }

  res.render('login', {
    pageTitle: 'Login',
    form: { username: ADMIN_USERNAME },
    error: null
  });
});

app.post('/login', loginLimiter, requireCsrf, async (req, res) => {
  const username = normalizeText(req.body.username);
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (username !== ADMIN_USERNAME) {
    return res.status(401).render('login', {
      pageTitle: 'Login',
      form: { username },
      error: 'Incorrect username or password.'
    });
  }

  const passwordOk = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
  if (!passwordOk) {
    return res.status(401).render('login', {
      pageTitle: 'Login',
      form: { username },
      error: 'Incorrect username or password.'
    });
  }

  req.session.regenerate((err) => {
    if (err) {
      return res.status(500).render('login', {
        pageTitle: 'Login',
        form: { username },
        error: 'Sign-in failed because of a session problem. Please try again.'
      });
    }

    req.session.user = { username: ADMIN_USERNAME };
    req.session.csrfToken = crypto.randomBytes(24).toString('hex');
    setFlash(req, 'success', 'You are signed in.');
    res.redirect('/admin');
  });
});

app.post('/logout', requireCsrf, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('serrayai.sid');
    res.redirect('/');
  });
});

app.get('/admin', requireAuth, (req, res) => {
  const filter = ['active', 'expired', 'all'].includes(req.query.filter) ? req.query.filter : 'active';
  renderAdminPage(res, { filter });
});


app.get('/admin/pool', requireAuth, (_req, res) => {
  const filter = 'all';
  res.render('admin-pool', {
    pageTitle: 'World Cup Pool admin',
    pageScript: 'pool-time.js',
    summary: getPoolSummary(),
    matches: listPoolMatches({ filter }),
    leaderboard: getLeaderboard(20),
    lockMinutes: getPoolLockMinutes(),
    poolLoginMode: POOL_LOGIN_MODE,
    poolAccessCodeConfigured: Boolean(POOL_ACCESS_CODE)
  });
});

app.post('/admin/pool/seed-worldcup2026', requireAuth, requireCsrf, (req, res) => {
  try {
    const result = seedWorldCup2026({ db });
    setFlash(req, 'success', `World Cup schedule seeded: ${result.inserted} added, ${result.updated} updated, ${result.total} total.`);
  } catch (error) {
    console.error(error);
    setFlash(req, 'error', 'World Cup schedule could not be seeded.');
  }
  res.redirect('/admin/pool');
});

app.post('/admin/pool/matches/:id/result', requireAuth, requireCsrf, (req, res) => {
  const matchId = Number.parseInt(req.params.id, 10);
  const match = Number.isInteger(matchId) ? getPoolMatchById(matchId) : null;
  if (!match) {
    setFlash(req, 'error', 'Match not found.');
    return res.redirect('/admin/pool');
  }

  const homeScore = parsePoolScore(req.body.home_score);
  const awayScore = parsePoolScore(req.body.away_score);
  const penaltyHomeScore = req.body.penalty_home_score === '' ? null : parsePoolScore(req.body.penalty_home_score);
  const penaltyAwayScore = req.body.penalty_away_score === '' ? null : parsePoolScore(req.body.penalty_away_score);
  if (homeScore === null || awayScore === null || penaltyHomeScore === null && req.body.penalty_home_score !== '' || penaltyAwayScore === null && req.body.penalty_away_score !== '') {
    setFlash(req, 'error', 'Use whole-number result scores from 0 to 30.');
    return res.redirect('/admin/pool');
  }

  db.prepare(`
    UPDATE worldcup_matches
    SET home_score = ?,
        away_score = ?,
        penalty_home_score = ?,
        penalty_away_score = ?,
        status = 'completed',
        result_locked_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(homeScore, awayScore, penaltyHomeScore, penaltyAwayScore, match.id);
  const recalculated = recalculateMatchPoints(match.id);
  setFlash(req, 'success', `Result saved. ${recalculated} predictions recalculated.`);
  res.redirect('/admin/pool');
});

app.post('/admin/pool/matches/:id/clear-result', requireAuth, requireCsrf, (req, res) => {
  const matchId = Number.parseInt(req.params.id, 10);
  const match = Number.isInteger(matchId) ? getPoolMatchById(matchId) : null;
  if (!match) {
    setFlash(req, 'error', 'Match not found.');
    return res.redirect('/admin/pool');
  }

  db.prepare(`
    UPDATE worldcup_matches
    SET home_score = NULL,
        away_score = NULL,
        penalty_home_score = NULL,
        penalty_away_score = NULL,
        status = 'scheduled',
        result_locked_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(match.id);
  const recalculated = recalculateMatchPoints(match.id);
  setFlash(req, 'success', `Result cleared. ${recalculated} predictions reset.`);
  res.redirect('/admin/pool');
});

app.post('/admin/pool/recalculate', requireAuth, requireCsrf, (req, res) => {
  const recalculated = recalculateAllPoints();
  setFlash(req, 'success', `Pool points recalculated for ${recalculated} predictions.`);
  res.redirect('/admin/pool');
});

app.post('/admin/pool/matches/:id/update-teams', requireAuth, requireCsrf, (req, res) => {
  const matchId = Number.parseInt(req.params.id, 10);
  const match = Number.isInteger(matchId) ? getPoolMatchById(matchId) : null;
  if (!match) {
    setFlash(req, 'error', 'Match not found.');
    return res.redirect('/admin/pool');
  }

  const homeTeamName = normalizeText(req.body.home_team_name);
  const awayTeamName = normalizeText(req.body.away_team_name);
  const homePlaceholder = normalizeText(req.body.home_placeholder);
  const awayPlaceholder = normalizeText(req.body.away_placeholder);
  const homeTeamCode = normalizeText(req.body.home_team_code).toUpperCase().slice(0, 8);
  const awayTeamCode = normalizeText(req.body.away_team_code).toUpperCase().slice(0, 8);

  db.prepare(`
    UPDATE worldcup_matches
    SET home_team_name = ?,
        home_team_code = ?,
        home_placeholder = ?,
        away_team_name = ?,
        away_team_code = ?,
        away_placeholder = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    homeTeamName || null,
    homeTeamName ? (homeTeamCode || null) : null,
    homeTeamName ? null : (homePlaceholder || match.home_placeholder),
    awayTeamName || null,
    awayTeamName ? (awayTeamCode || null) : null,
    awayTeamName ? null : (awayPlaceholder || match.away_placeholder),
    match.id
  );

  setFlash(req, 'success', 'Match teams updated.');
  res.redirect('/admin/pool');
});

app.get('/admin/pool/export.csv', requireAuth, (req, res) => {
  const type = req.query.type === 'predictions' ? 'predictions' : 'leaderboard';
  let rows;
  if (type === 'predictions') {
    rows = db.prepare(`
      SELECT
        pool_players.display_name,
        worldcup_matches.fifa_match_no,
        worldcup_matches.stage,
        COALESCE(worldcup_matches.home_team_name, worldcup_matches.home_placeholder) AS home_team,
        COALESCE(worldcup_matches.away_team_name, worldcup_matches.away_placeholder) AS away_team,
        worldcup_matches.kickoff_utc,
        pool_predictions.predicted_home_score,
        pool_predictions.predicted_away_score,
        pool_predictions.points
      FROM pool_predictions
      JOIN pool_players ON pool_players.id = pool_predictions.player_id
      JOIN worldcup_matches ON worldcup_matches.id = pool_predictions.match_id
      ORDER BY pool_players.display_name ASC, worldcup_matches.fifa_match_no ASC
    `).all();
  } else {
    rows = getLeaderboard();
  }

  const headers = type === 'predictions'
    ? ['display_name', 'fifa_match_no', 'stage', 'home_team', 'away_team', 'kickoff_utc', 'predicted_home_score', 'predicted_away_score', 'points']
    : ['rank', 'display_name', 'total_points', 'exact_scores', 'correct_outcomes', 'predictions_count'];
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((header) => csvEscape(row[header])).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pool-${type}.csv"`);
  res.send(`${lines.join('\n')}\n`);
});

app.post('/admin/posts', requireAuth, requireCsrf, async (req, res) => {
  const topic = normalizeTopic(req.body.topic);
  const body = normalizeText(req.body.body);
  const youtubeUrl = normalizeText(req.body.youtubeUrl);
  const imageUrl = normalizeText(req.body.imageUrl);
  const filter = ['active', 'expired', 'all'].includes(req.body.filter) ? req.body.filter : 'active';
  const form = { topic, body, youtubeUrl, imageUrl };

  if (!body && !youtubeUrl && !imageUrl) {
    return renderAdminPage(res, {
      filter,
      form,
      postError: 'Add text, a valid YouTube link, or a valid ImgBB link.',
      statusCode: 400
    });
  }

  if (youtubeUrl && imageUrl) {
    return renderAdminPage(res, {
      filter,
      form,
      postError: 'Use either the YouTube field or the ImgBB field for each post.',
      statusCode: 400
    });
  }

  let media = { mediaType: 'none', originalUrl: null, embedUrl: null };
  try {
    if (youtubeUrl) {
      media = await resolveYoutubeMedia(youtubeUrl);
    } else if (imageUrl) {
      media = await resolveImageMedia(imageUrl);
    }
  } catch (error) {
    return renderAdminPage(res, {
      filter,
      form,
      postError: error.message || 'The media URL is invalid.',
      statusCode: 400
    });
  }

  db.prepare(`
    INSERT INTO posts (
      topic,
      body,
      media_type,
      original_url,
      embed_url,
      author_key,
      expires_at,
      status,
      word_count
    )
    VALUES (?, ?, ?, ?, ?, ?, datetime('now', '+${POST_VISIBILITY_HOURS} hours'), 'active', ?)
  `).run(
    topic,
    body || null,
    media.mediaType,
    media.originalUrl,
    media.embedUrl,
    buildVisitorKey(req),
    countWords(body)
  );

  setFlash(req, 'success', 'Post published.');
  res.redirect(`/admin?filter=${filter}`);
});

app.post('/admin/music/tracks', requireAuth, requireCsrf, async (req, res) => {
  const filter = ['active', 'expired', 'all'].includes(req.body.filter) ? req.body.filter : 'active';
  const musicForm = {
    title: normalizeText(req.body.title),
    artist: normalizeText(req.body.artist),
    audioUrl: normalizeText(req.body.audioUrl),
    coverUrl: normalizeText(req.body.coverUrl),
    sortOrder: String(normalizeSortOrder(req.body.sortOrder)),
    isActive: normalizeCheckbox(req.body.isActive)
  };

  if (!musicForm.title) {
    return renderAdminPage(res, {
      filter,
      musicForm,
      musicError: 'Add a track title.',
      statusCode: 400
    });
  }

  if (musicForm.coverUrl && !isDirectCoverUrl(musicForm.coverUrl)) {
    return renderAdminPage(res, {
      filter,
      musicForm,
      musicError: 'Use a direct https image link ending in .jpg, .jpeg, .png, .webp, or .gif.',
      statusCode: 400
    });
  }

  let source;
  try {
    source = await resolveMusicTrackSource(musicForm.audioUrl);
  } catch (error) {
    return renderAdminPage(res, {
      filter,
      musicForm,
      musicError: error.message || 'The music link is invalid.',
      statusCode: 400
    });
  }

  db.prepare(`
    INSERT INTO music_tracks (
      title,
      artist,
      audio_url,
      cover_url,
      source_type,
      source_url,
      embed_url,
      embed_title,
      is_active,
      sort_order
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    musicForm.title,
    musicForm.artist || null,
    source.audioUrl,
    musicForm.coverUrl || null,
    source.sourceType,
    source.sourceUrl,
    source.embedUrl,
    source.embedTitle,
    musicForm.isActive ? 1 : 0,
    normalizeSortOrder(musicForm.sortOrder)
  );

  setFlash(req, 'success', 'Music track added.');
  res.redirect(`/admin?filter=${filter}`);
});

app.post('/admin/music/tracks/:id/delete', requireAuth, requireCsrf, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const filter = ['active', 'expired', 'all'].includes(req.body.filter) ? req.body.filter : 'active';

  if (!Number.isInteger(id) || id <= 0) {
    setFlash(req, 'error', 'Invalid track ID.');
    return res.redirect(`/admin?filter=${filter}`);
  }

  db.prepare('DELETE FROM music_tracks WHERE id = ?').run(id);
  setFlash(req, 'success', 'Music track deleted.');
  res.redirect(`/admin?filter=${filter}`);
});

app.post('/admin/music/tracks/:id/toggle', requireAuth, requireCsrf, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const filter = ['active', 'expired', 'all'].includes(req.body.filter) ? req.body.filter : 'active';

  if (!Number.isInteger(id) || id <= 0) {
    setFlash(req, 'error', 'Invalid track ID.');
    return res.redirect(`/admin?filter=${filter}`);
  }

  db.prepare(`
    UPDATE music_tracks
    SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END
    WHERE id = ?
  `).run(id);

  setFlash(req, 'success', 'Music track updated.');
  res.redirect(`/admin?filter=${filter}`);
});

app.post('/admin/posts/:id/delete', requireAuth, requireCsrf, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const filter = ['active', 'expired', 'all'].includes(req.body.filter) ? req.body.filter : 'active';
  if (!Number.isInteger(id) || id <= 0) {
    setFlash(req, 'error', 'Invalid post ID.');
    return res.redirect(`/admin?filter=${filter}`);
  }

  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  setFlash(req, 'success', 'Post deleted.');
  res.redirect(`/admin?filter=${filter}`);
});

app.post('/admin/posts/cleanup-expired', requireAuth, requireCsrf, (req, res) => {
  cleanupExpiredPosts();
  setFlash(req, 'success', 'Expired posts removed.');
  res.redirect('/admin?filter=expired');
});

app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).render('login', {
    pageTitle: 'Error',
    form: { username: '' },
    error: 'Something went wrong. Please try again.'
  });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Sierrayai is listening on http://127.0.0.1:${PORT}`);
});
