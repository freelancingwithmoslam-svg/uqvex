# Control Panel — PHASE 2 (not in the Phase-1 release)

The game (Phase 1) ships first. This folder holds the admin control
panel, built to the owner's reference screenshots (menu, fields and
content follow them exactly, renamed to **Uqvex**):

- `control.html` — panel shell + styles (dark navy/gold, like the screenshots)
- `panel.js` — all sections: Dashboard, Analytics, Live Activity, Online
  Users · All Users, Banned Users, Devices, Referrals, Partners,
  Leaderboard · Tasks, Mandatory Channels, Maps, Miners, Gear, Gem Packs,
  Broadcast, Notifications · Manual Miner Upgrade, Deposits, Withdrawals,
  Redeem Codes, Auto Withdraw (TON), Payment Settings, Revenue · App
  Settings, Economy & Mining, Appearance, Security, Automations,
  Integrations, Logs & Audit, Backup & Restore, Admin Account.

**To activate (Phase 2):**
1. Copy `control.html` and `panel.js` into `../public/`
   (`firebase.json` already rewrites `/control` → `control.html`, and the
   panel loads `../public/config.js` + `catalog.js` — adjust paths if you
   move the files).
2. Set the Worker secret `ADMIN_PASSWORD` (see main README, step 4).
3. The panel talks to the Worker's `/api/admin/*` endpoints; until then it
   runs in demo mode on localStorage (password `admin123`) so every screen
   can be reviewed.
