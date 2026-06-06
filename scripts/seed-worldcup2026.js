const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'serrayai.sqlite');
const DEFAULT_SEED_PATH = path.join(__dirname, '..', 'data-seed', 'worldcup2026_matches.json');

function ensurePoolSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pool_players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      display_name TEXT NOT NULL,
      email_hash TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_login_at DATETIME,
      is_active INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS pool_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      email_hash TEXT NOT NULL,
      display_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      used_at DATETIME,
      request_ip_hash TEXT
    );

    CREATE TABLE IF NOT EXISTS worldcup_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fifa_match_no INTEGER UNIQUE NOT NULL,
      stage TEXT NOT NULL,
      group_code TEXT,
      home_team_code TEXT,
      home_team_name TEXT,
      away_team_code TEXT,
      away_team_name TEXT,
      home_placeholder TEXT,
      away_placeholder TEXT,
      kickoff_utc DATETIME NOT NULL,
      source_timezone TEXT DEFAULT 'America/New_York',
      venue_city TEXT,
      venue_name TEXT,
      status TEXT DEFAULT 'scheduled',
      home_score INTEGER,
      away_score INTEGER,
      penalty_home_score INTEGER,
      penalty_away_score INTEGER,
      result_locked_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS pool_predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL,
      match_id INTEGER NOT NULL,
      predicted_home_score INTEGER NOT NULL,
      predicted_away_score INTEGER NOT NULL,
      points INTEGER DEFAULT 0,
      exact_score INTEGER DEFAULT 0,
      correct_outcome INTEGER DEFAULT 0,
      correct_goal_difference INTEGER DEFAULT 0,
      locked_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(player_id, match_id)
    );

    CREATE TABLE IF NOT EXISTS pool_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_worldcup_matches_kickoff ON worldcup_matches(kickoff_utc);
    CREATE INDEX IF NOT EXISTS idx_worldcup_matches_stage ON worldcup_matches(stage);
    CREATE INDEX IF NOT EXISTS idx_pool_predictions_player ON pool_predictions(player_id);
    CREATE INDEX IF NOT EXISTS idx_pool_predictions_match ON pool_predictions(match_id);
    CREATE INDEX IF NOT EXISTS idx_pool_tokens_token_hash ON pool_tokens(token_hash);
    CREATE INDEX IF NOT EXISTS idx_pool_players_email_hash ON pool_players(email_hash);
  `);

  db.prepare(`
    INSERT OR IGNORE INTO pool_settings (key, value)
    VALUES ('prediction_lock_minutes', '5')
  `).run();
}

function seedWorldCup2026({ db, dbPath = DEFAULT_DB_PATH, seedPath = DEFAULT_SEED_PATH } = {}) {
  const ownDb = db || new DatabaseSync(dbPath);
  const matches = require(seedPath);
  ensurePoolSchema(ownDb);

  const existingStmt = ownDb.prepare('SELECT id FROM worldcup_matches WHERE fifa_match_no = ?');
  const insertStmt = ownDb.prepare(`
    INSERT INTO worldcup_matches (
      fifa_match_no,
      stage,
      group_code,
      home_team_code,
      home_team_name,
      away_team_code,
      away_team_name,
      home_placeholder,
      away_placeholder,
      kickoff_utc,
      source_timezone,
      venue_city,
      venue_name,
      status,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', CURRENT_TIMESTAMP)
  `);
  const updateStmt = ownDb.prepare(`
    UPDATE worldcup_matches
    SET stage = ?,
        group_code = ?,
        home_team_code = ?,
        home_team_name = ?,
        away_team_code = ?,
        away_team_name = ?,
        home_placeholder = ?,
        away_placeholder = ?,
        kickoff_utc = ?,
        source_timezone = ?,
        venue_city = ?,
        venue_name = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE fifa_match_no = ?
  `);

  let inserted = 0;
  let updated = 0;
  ownDb.exec('BEGIN IMMEDIATE');
  try {
    for (const match of matches) {
      const exists = existingStmt.get(match.fifa_match_no);
      if (exists) {
        updateStmt.run(
          match.stage,
          match.group_code || null,
          match.home_team_code || null,
          match.home_team_name || null,
          match.away_team_code || null,
          match.away_team_name || null,
          match.home_placeholder || null,
          match.away_placeholder || null,
          match.kickoff_utc,
          match.source_timezone || 'America/New_York',
          match.venue_city || null,
          match.venue_name || null,
          match.fifa_match_no
        );
        updated += 1;
      } else {
        insertStmt.run(
          match.fifa_match_no,
          match.stage,
          match.group_code || null,
          match.home_team_code || null,
          match.home_team_name || null,
          match.away_team_code || null,
          match.away_team_name || null,
          match.home_placeholder || null,
          match.away_placeholder || null,
          match.kickoff_utc,
          match.source_timezone || 'America/New_York',
          match.venue_city || null,
          match.venue_name || null
        );
        inserted += 1;
      }
    }
    ownDb.exec('COMMIT');
  } catch (error) {
    try { ownDb.exec('ROLLBACK'); } catch {}
    throw error;
  } finally {
    if (!db) {
      ownDb.close();
    }
  }

  return { inserted, updated, total: matches.length };
}

if (require.main === module) {
  const result = seedWorldCup2026();
  console.log(`World Cup 2026 seed complete: ${result.inserted} inserted, ${result.updated} updated, ${result.total} total.`);
}

module.exports = { ensurePoolSchema, seedWorldCup2026 };
