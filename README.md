# Sierrayai

Sierrayai is a mobile-first publishing app for `sierrayai.com` with the subtitle _eyes on Sierra Leone_. It runs on Node.js, Express, EJS, and SQLite and presents posts in a narrow phone-style feed.

Top-level governance:

- [SIERRAYAI_CONSTITUTION.md](/Users/wiardvasen/sierrayai/SIERRAYAI_CONSTITUTION.md)

This constitution contains the highest architecture and governance principles for SierraYai. The architecture, governance, and compliance documents in this repository should be read as implementations of that constitutional layer.

Compliance readiness:

- [docs/compliance/](/Users/wiardvasen/sierrayai/docs/compliance/)

Regulatory boundary note:

- SierraYai is intended to remain a software, coordination, and transparency layer unless future legal analysis, licensing decisions, or licensed-partner structures explicitly authorize broader financial activity.

## Neutral Stack Governance

SierraYai is intended to remain a neutral software stack.

That matters because the project should not drift accidentally from community software and orchestration infrastructure into custody, money transmission, FX execution, payout execution, or other regulated financial activity.

The preferred model is partner-led execution:

- SierraYai provides software, workflow, routing, audit, and transparency infrastructure
- licensed or otherwise authorized partners perform regulated financial activity where required

New payment-adjacent or wallet-adjacent features should be evaluated before implementation using the governance documents here:

- [SIERRAYAI_CONSTITUTION.md](/Users/wiardvasen/sierrayai/SIERRAYAI_CONSTITUTION.md)
- [docs/architecture/SIERRAYAI_NEUTRAL_STACK_PRINCIPLE.md](/Users/wiardvasen/sierrayai/docs/architecture/SIERRAYAI_NEUTRAL_STACK_PRINCIPLE.md)
- [docs/governance/FEATURE_BOUNDARY_TEST.md](/Users/wiardvasen/sierrayai/docs/governance/FEATURE_BOUNDARY_TEST.md)
- [docs/compliance/RESPONSIBILITY_MATRIX.md](/Users/wiardvasen/sierrayai/docs/compliance/RESPONSIBILITY_MATRIX.md)
- [docs/compliance/SIERRAYAI_POSITIONING_STATEMENT.md](/Users/wiardvasen/sierrayai/docs/compliance/SIERRAYAI_POSITIONING_STATEMENT.md)

## Supported Network Infrastructure

SierraYai is designed as a neutral coordination layer that may interoperate with multiple blockchain and payment networks, including TRON, Cardano, bank/mobile-money partner networks, and additional partner-approved networks over time.

See: docs/architecture/SUPPORTED_NETWORK_INFRASTRUCTURE.md

## Local start on murende

The source app lives in:

- `~/serrayai`

Install dependencies and start it:

```bash
cd ~/serrayai
npm install
npm start
```

The app listens locally on:

- `http://127.0.0.1:3010`

If port `3010` is already occupied by the live service, start the source copy on a temporary port for testing:

```bash
cd ~/serrayai
PORT=3011 PUBLIC_BASE_URL=http://127.0.0.1:3011 npm start
```

## Test from your own computer with SSH port forwarding

Open a tunnel on your own machine:

```bash
ssh -L 3010:127.0.0.1:3010 murende
```

If you are testing the source app on `3011`, use:

```bash
ssh -L 3011:127.0.0.1:3011 murende
```

Then open locally:

- `http://127.0.0.1:3010`
- or `http://127.0.0.1:3011`

## Public posting flow

1. Visitors open `/request-link`.
2. They enter an email address.
3. A one-time magic link is generated.
4. In `MAIL_MODE=console`, the link is printed in the terminal instead of being emailed.
5. The visitor opens `/write/:token`.
6. The visitor can place one message with:
   - up to 140 words of text
   - up to one media link
   - either a YouTube link or an image/ImgBB link
7. The post stays visible for 48 hours.
8. The same email hash can only place one post every 24 hours.

Comments are currently disabled. Existing archived comment data is not read or shown by the app.

## Database

The SQLite database lives at:

- `~/serrayai/data/serrayai.sqlite`

### `posts`

- `id`
- `body`
- `media_type`
- `original_url`
- `embed_url`
- `created_at`
- `email_hash`
- `expires_at`
- `status`
- `word_count`

### `magic_links`

- `id`
- `token_hash`
- `email_hash`
- `created_at`
- `expires_at`
- `used_at`
- `request_ip_hash`

Email addresses are never stored in plaintext in `posts`. The app stores an HMAC/SHA256 hash instead.

## Auto-expire behavior

- Every post gets `expires_at = created_at + 48 hours`.
- The homepage only shows posts where:
  - `status = 'active'`
  - `expires_at > now`
- Expired posts are also cleaned up:
  - once at app startup
  - once every hour after startup

## One post per 24 hours

Before saving a public post, the app checks whether the same `email_hash` already created a post within the last 24 hours. If so, the user sees:

- `You can place one message every 24 hours. Please try again later.`

## Mail configuration

Required `.env` variables:

- `PORT`
- `SESSION_SECRET`
- `ADMIN_USERNAME`
- `ADMIN_PASSWORD_HASH`
- `PUBLIC_BASE_URL`
- `MAIL_MODE`
- `EMAIL_HASH_SECRET`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `POOL_LOGIN_MODE`
- `POOL_ACCESS_CODE`

### Console mode

For safe testing:

```env
MAIL_MODE=console
PUBLIC_BASE_URL=http://127.0.0.1:3010
```

In console mode, no real email is sent. The app prints the magic link in the terminal logs.

To keep the World Cup Pool usable without SMTP, you can switch pool login to a server-side access code:

```env
MAIL_MODE=console
POOL_LOGIN_MODE=code
POOL_ACCESS_CODE=TEST2026
PUBLIC_BASE_URL=https://sierrayai.com
```

The pool access code is checked only server-side and should never be shown in browser HTML, screenshots, or logs.

### SMTP mode

For real email later, set:

```env
MAIL_MODE=smtp
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Sierrayai <no-reply@sierrayai.com>"
PUBLIC_BASE_URL=https://sierrayai.com
```

## Supported media

### YouTube

Supported formats:

- `youtube.com/watch?v=`
- `youtu.be/`
- `youtube.com/shorts/`
- `youtube.com/embed/`

They are converted to `youtube-nocookie.com` embeds.

### Images

Supported formats:

- direct image URLs ending in `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`
- direct `i.ibb.co` URLs
- `imgbb.com` and `ibb.co` page URLs if `og:image` resolves to a direct image

## Admin

The existing admin login is preserved:

- `/login`
- `/admin`

Admins can:

- create manual posts
- review active, expired, or all posts
- delete posts
- remove expired posts immediately

Admin views never show plaintext email addresses.

## Useful routes

- `GET /`
- `GET /request-link`
- `POST /request-link`
- `GET /write/:token`
- `POST /write/:token`
- `GET /login`
- `POST /login`
- `POST /logout`
- `GET /admin`
- `POST /admin/posts`
- `POST /admin/posts/:id/delete`
- `POST /admin/posts/cleanup-expired`

## World Cup Pool

The free World Cup Pool runs under `/pool`. It is a prediction game only: no bets, no paid entry, and no money prizes.

### Public pool routes

- `GET /pool` - pool landing page with upcoming matches and top 10 leaderboard preview.
- `GET /pool/join` - join form for either pool-code login or magic-link login.
- `POST /pool/join` - submit `display_name`, `email`, and `pool_code` when `POOL_LOGIN_MODE=code`, or use the existing magic-link flow when `POOL_LOGIN_MODE=magic`.
- `GET /pool/play/:token` - consume a one-time pool token and start a pool session.
- `GET /pool/predictions` - edit predictions for the signed-in pool player.
- `POST /pool/predictions/:matchId` - save one score prediction.
- `GET /pool/leaderboard` - full leaderboard.
- `GET /pool/rules` - scoring rules.
- `POST /pool/logout` - clear the pool player session.

Participant email addresses are normalized, HMAC/SHA256 hashed with `EMAIL_HASH_SECRET`, and never stored in plaintext in the pool player table. Magic links are valid for 30 minutes, one-time-use, and only token hashes are stored. When `POOL_LOGIN_MODE` is not set, the app defaults to magic-link login in `MAIL_MODE=smtp` and pool-code login in `MAIL_MODE=console`.

### Pool database tables

- `pool_players`
- `pool_tokens`
- `worldcup_matches`
- `pool_predictions`
- `pool_settings`

### Schedule import

The FIFA World Cup 2026 seed data lives in:

- `data-seed/worldcup2026_matches.json`

The seed script is:

```bash
node scripts/seed-worldcup2026.js
```

The seed upserts all 104 matches by `fifa_match_no` and does not overwrite existing scores. The admin route can also seed it:

- `POST /admin/pool/seed-worldcup2026`

### Pool scoring

- Exact score: 5 points.
- Correct outcome: 3 points.
- Correct goal difference bonus: +1 when the outcome is correct and the score is not exact.
- Penalty shootout scores can be stored by admin but do not count in V1.
- Predictions lock by `pool_settings.prediction_lock_minutes`, default `5`.

### Pool admin

Admin routes:

- `GET /admin/pool`
- `POST /admin/pool/seed-worldcup2026`
- `POST /admin/pool/matches/:id/result`
- `POST /admin/pool/matches/:id/clear-result`
- `POST /admin/pool/recalculate`
- `POST /admin/pool/matches/:id/update-teams`
- `GET /admin/pool/export.csv`
- `GET /admin/pool/export.csv?type=predictions`

Admin can import the schedule, update knockout teams/placeholders, enter or clear results, recalculate points, and export CSV files. Plaintext emails are not shown.

### Deploy

Deploy without overwriting live `.env` or `data/`:

```bash
rsync -rltD --delete \
  --exclude node_modules \
  --exclude .git \
  --exclude .env \
  --exclude data/ \
  --exclude "*.backup.*" \
  --exclude "views.backup.*" \
  /home/wiard/serrayai/ /var/www/serrayai/
```

Restart and inspect:

```bash
sudo -n /usr/bin/systemctl restart serrayai.service
sudo -n /usr/bin/systemctl status serrayai.service --no-pager -n 20
sudo journalctl -u serrayai -f
sudo nginx -t
```
