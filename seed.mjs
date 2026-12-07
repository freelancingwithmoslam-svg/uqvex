// ============================================================
//  UQVEX — Firestore seed
//  Usage:
//    node seed/seed.mjs            → writes seed/firestore-seed.json
//    node seed/seed.mjs --apply    → ALSO writes every document to
//                                    Firestore (needs: npm i firebase-admin
//                                    + GOOGLE_APPLICATION_CREDENTIALS pointing
//                                    at your service-account key file)
//  The content comes from public/catalog.js so the game, the seed
//  and the Console always agree. Edit content later directly in
//  the Firebase Console (see README → "Firestore collections").
// ============================================================
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const win = {};
new Function("window", readFileSync(join(here, "..", "public", "catalog.js"), "utf8"))(win);
const C = win.UQVEX_CATALOG;
const cfg = { channels: [
  { name: "Uqvex Official", username: "@REPLACE_WITH_CHANNEL", url: "https://t.me/REPLACE_WITH_CHANNEL", mandatory: true },
  { name: "Uqvex Community Chat", username: "@REPLACE_WITH_CHAT", url: "https://t.me/REPLACE_WITH_CHAT", mandatory: true }
]};

const docs = {};
const put = (col, list) => list.forEach(d => { docs[`${col}/${d.id}`] = Object.fromEntries(Object.entries(d).filter(([k]) => k !== "id")); });
put("maps", C.maps); put("miners", C.miners); put("gear", C.gear);
put("gemPacks", C.gemPacks); put("boosts", C.boosts); put("tasks", C.tasks);
cfg.channels.forEach((c, i) => { docs[`channels/ch_${i + 1}`] = c; });
docs["settings/economy"] = C.economy;
docs["settings/app"] = { appName: "Uqvex", version: "1.0.0", antiMultiAccount: true, maintenanceMode: false, checkIntervalSec: 30 };
docs["settings/security"] = { antiMultiAccount: true, antiCheat: true, captchaOnSignup: true, bruteForceProtection: true, rateLimitIp: true, rateLimitUser: true, rateLimitDevice: true, auditLog: true, maxDevicesPerUser: 1, tempBanHours: 24 };
docs["settings/automations"] = { autoProcessWithdrawals: false, autoConfirmDeposits: false, autoRewardReferrals: true, autoVerifyTasks: true, streakRewards: true, dailyChallenge: true, weeklyChallenge: true, monthlyChallenge: true, achievements: true, leaderboard: true, autoBackupDaily: true, realTimeSync: true };
docs["redeemCodes/UQV-WELCOME"] = { code: "UQV-WELCOME", rewardOre: 50000, rewardGem: 2, uses: 0, maxUses: 500, expiresAt: Date.now() + 7 * 86400000, enabled: true };

writeFileSync(join(here, "firestore-seed.json"), JSON.stringify(docs, null, 2));
console.log(`Wrote ${Object.keys(docs).length} documents → seed/firestore-seed.json`);

if (process.argv.includes("--apply")) {
  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  const key = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));
  initializeApp({ credential: cert(key) });
  const db = getFirestore();
  const batch = db.batch();
  Object.entries(docs).forEach(([path, data]) => batch.set(db.doc(path), data));
  await batch.commit();
  console.log("Applied to Firestore project:", key.project_id);
}
