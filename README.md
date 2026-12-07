# ⛏️ Uqvex — Idle Mining Empire (Telegram Mini App)

Deployable package: **GitHub** (this repo) + **Firebase** (Hosting + Firestore)
+ **Cloudflare Worker** (API). No real credentials are stored anywhere in
this repo — every secret is a placeholder or a Worker secret.

## Phases
- **Phase 1 (this release): the game** — `public/` (Mini App front-end),
  `worker.js` (API), Firestore config + rules + seed.
- **Phase 2: the control panel** — see `phase-2-control-panel/`
  (kept separate so it never delays the game).

## How the pieces fit together
```
Telegram user → BotFather bot → Mini App (public/, Firebase Hosting)
                                   │  Telegram initData
                                   ▼
                        Cloudflare Worker (worker.js)
                          • verifies initData (HMAC, BOT_TOKEN secret)
                          • computes ALL earnings/balances server-side
                          • reads/writes Firestore via a service account
                                   ▼
                        Firestore (players, config, finance, logs)
```
The game never trusts client numbers: balances exist only as Worker
writes (see `firestore.rules`). Content (maps, miners, prices…) is data,
not code — it lives in Firestore and the Worker serves it at
`GET /api/config`; the game falls back to `public/catalog.js` offline.
With no backend configured, the game runs in **demo mode**
(localStorage) so it can be previewed immediately.

---

## Step 1 — GitHub
```bash
cd uqvex-deploy
git init && git add . && git commit -m "Uqvex Phase 1"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/uqvex.git
git push -u origin main
```

## Step 2 — Firebase project + config
1. Go to https://console.firebase.google.com → **Add project** → name it
   (e.g. `uqvex`) → create.
2. **Build → Firestore Database → Create database** (production mode).
3. **Project settings → Service accounts → Generate new private key** —
   download the JSON and keep it SAFE (never commit it; `.gitignore`
   already excludes it). You need `project_id`, `client_email`,
   `private_key` from it for the Worker (step 4).
4. **Project settings → General → Your apps → Web (`</>`)** → register the
   app → copy the `firebaseConfig` values into **`public/config.js`**
   (replace every `REPLACE_WITH_…`).
5. Deploy hosting + rules:
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase deploy --only hosting,firestore:rules
   ```
   Your game is now live at `https://YOUR_PROJECT_ID.web.app`
   (demo mode until the Worker is connected).

## Step 3 — Seed the game content into Firestore
```bash
node seed/seed.mjs            # regenerates seed/firestore-seed.json (89 docs)
npm i firebase-admin          # once
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json node seed/seed.mjs --apply
```
(Or import the documents from `seed/firestore-seed.json` by hand in the
Console — one document per key, e.g. key `maps/ember_depths` =
collection `maps`, document `ember_depths`.)

## Step 4 — Cloudflare Worker (API)
```bash
npm i -g wrangler
wrangler login
# edit wrangler.toml [vars]: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, APP_URL
wrangler secret put BOT_TOKEN            # token from BotFather — never in code
wrangler secret put SESSION_SECRET       # any long random string
wrangler secret put ADMIN_PASSWORD       # control-panel password (Phase 2)
wrangler secret put FIREBASE_PRIVATE_KEY # paste the private_key from step 2.3
wrangler deploy
```
Then put the Worker URL into `public/config.js` → `apiBase`
(e.g. `https://uqvex-api.YOUR_SUBDOMAIN.workers.dev`) and re-deploy
hosting (`firebase deploy --only hosting`).
Optional while testing in a plain browser: set `ALLOW_DEMO_AUTH = "true"`
in `wrangler.toml` (guest login), and set it back to `"false"` for launch.

## Step 5 — BotFather: launch the Mini App
1. Telegram → **@BotFather** → `/newbot` → name it **Uqvex**, username
   e.g. `UqvexBot`. BotFather gives you the **bot token** → that is the
   `BOT_TOKEN` secret from step 4. **Never paste the token into code,
   config.js, or chat.**
2. BotFather → `/setmenubutton` → choose your bot → enter the Mini App
   URL: `https://YOUR_PROJECT_ID.web.app`.
3. Put the bot username + your channel usernames into `public/config.js`
   (`botUsername`, `channels`, `supportUrl`) **and** into Firestore
   `channels/` (Console), then redeploy hosting.
4. Point the bot webhook at the Worker so `/start` shows the
   “▶️ Start Mining” button:
   ```
   https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://uqvex-api.YOUR_SUBDOMAIN.workers.dev/api/telegram-webhook
   ```
5. Put your project TON wallet's **public deposit address** into
   `config.js` → `tonDepositAddress`.

## TON deposits — honest note
`POST /api/deposit` records a deposit as **PENDING** with its tx hash;
it does **not** auto-credit. Before real launch, verify each deposit
on-chain (toncenter API, match hash + memo + amount) and credit from
the panel/Worker — the reference app also processed payouts after
manual review. Withdrawals are created as **PENDING** and settled from
the admin side; auto-payout (wallet key as a Worker secret) is a
Phase-2 hardening item.

---

## Firestore collections — what lives where & how to edit in the Console

Open **Firebase Console → Firestore Database → Data**. Everything the
game shows is a document here; the Worker caches config for 60 s, so
Console edits appear in-game within about a minute.

| Collection / document | Contents | Edit it to… |
|---|---|---|
| `maps/{id}` (6 docs) | `name, sub, desc, mult, hpMult, reqLevel, costOre` | rename maps, change output multipliers, unlock levels, travel cost |
| `miners/{id}` (61 docs) | `name, rarity, priceTon, rateOrePerSec, power` | change miner prices/rates, add a new miner (new doc = new shop card) |
| `gear/{id}` (7 docs) | `name, slot (pickaxe/lamp/cart), rateOrePerSec, pctPerMin, costOre, costGem, priceTon, reqLevel` | tune gear |
| `gemPacks/{id}` (4 docs) | `label, gems, priceTon, bonusPercent` | change pack sizes/prices |
| `boosts/{id}` (2 docs) | `name, mult, minutes, priceTon, priceGem` | tune boosts |
| `tasks/{id}` | `title, description, type, target, rewardOre, rewardGem, rewardXp, link, limitPerUser, dailyLimit, globalLimit, minLevel, expiryDays, country, enabled` | add/edit JOBS missions and panel tasks |
| `channels/ch_1, ch_2` | `name, username, url, mandatory` | set the mandatory-join channels (must match your real channels) |
| `settings/economy` (1 doc) | `fieldsPerMine, tickMs, offlineHoursCap, offlineEfficiency, veinHpBase, veinValueBase, gemDropChance, respawnMin/MaxSec, upgradePowerStep, upgradeCostMult, swapFeePercent, oreToGemRate, gemToOreRate, minOreSwap, minGemSwap, dailyBaseOre, dailyBaseGem, streakStep, streakCapMult, swapOrePerTon, gemAirdrop, referralL1Percent, referralL2Percent` | rebalance the whole economy without touching code |
| `settings/app` | `appName, version, antiMultiAccount, maintenanceMode, checkIntervalSec` | app-wide switches |
| `settings/security` | anti-multi-account, anti-cheat, rate-limit & policy fields | security policy (panel Phase 2 edits this) |
| `settings/automations` | automation toggles | automation policy (panel Phase 2) |
| `redeemCodes/{CODE}` | `code, rewardOre, rewardGem, uses, maxUses, expiresAt, enabled` | create a code in the Console: add a doc whose ID is the code itself |
| `players/{telegramId}` | one doc per player: balances (`ore, gem, ton, xp, level`), `ownedMiners, assigned, ownedGear`, `mapId`, chest/boost state, `deviceId`, `banned`, `refBy/refCode`, `lastTick` | **created by the Worker only.** Don't hand-edit balances except for support grants — every Worker action is written to `auditLogs` |
| `players/{id}/inbox/{msg}` | panel/bot-pushed notifications & commands | read by the app; written by panel/bot |
| `devices/{deviceId}` | `tgId, lastSeen` — one account per device binding | Worker-only |
| `deposits/{id}` | `tgId, txHash, amount, item, status (PENDING/PAID)` | review & mark deposits |
| `withdrawals/{id}` | `tgId, amount, status (PENDING/PAID/REJECTED)` | approve/reject payouts (reject refunds automatically via Worker) |
| `transactions/{id}` | swaps & purchases ledger | read-only history |
| `partners/{code}` | partner tracked links: `name, code, joined, spent, purchases` | partner tracking (panel Phase 2) |
| `broadcasts/{id}` | broadcast history | written by panel/Worker |
| `auditLogs/{id}` | `type (SIGNUP/GRANT/BAN/UNBAN/WITHDRAW/REDEEM/BROADCAST/CONFIG…), details, at` | tamper-evident admin trail — never delete |

**Console editing how-to:** click a collection → click a document →
✎ edit a field → it saves instantly. To add a miner/map/pack: **Add
document** in the collection with the fields from the table above
(use an existing doc as the template). To disable anything without
deleting it, add/set `enabled: false` where the panel supports it.

## Security checklist (spec §7)
- [x] initData HMAC verified in the Worker; stale/forged data rejected
- [x] All earnings & balances computed in the Worker from Firestore state
- [x] Firestore rules: clients can never write balances or config
- [x] One account per device (`devices/` binding, `settings/app.antiMultiAccount`)
- [x] Rate limiting per IP/path in the Worker (harden with KV/DO for scale)
- [x] Secrets only as Worker secrets; `config.js` holds no secrets
- [x] Audit log for grant/ban/withdraw/redeem/broadcast/config
- [ ] Before launch: `ALLOW_DEMO_AUTH="false"`, real channels in
      `channels/`, on-chain deposit verification, TON payout review flow

## File map
```
public/            Phase 1 game (deploy to Firebase Hosting)
  index.html  style.css  config.js  catalog.js (offline fallback)  game.js
worker.js  wrangler.toml     Cloudflare Worker API
firebase.json  firestore.rules
seed/              seed.mjs + firestore-seed.json (89 documents)
phase-2-control-panel/       admin panel (later phase)
```
