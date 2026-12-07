// ============================================================
//  UQVEX — CENTRAL CONFIG  (EDIT THIS FILE ONLY)
//  Every value below is a PLACEHOLDER. Replace with your own.
//  NO real credentials belong in this file — the bot token is
//  NEVER stored here; it lives only as a Cloudflare Worker
//  secret (BOT_TOKEN). See README.md, steps 3-5.
// ============================================================
window.UQVEX_CONFIG = {
  // --- Firebase web config (Firebase Console → Project settings → Your apps → Web) ---
  firebase: {
    apiKey: "AIzaSyDTEvwxLQ6f6LnbJMXKRBEEVhwuhI_9F5E",
    authDomain: "uqvex-bdbb4.firebaseapp.com",
    projectId: "uqvex-bdbb4",
    storageBucket: "uqvex-bdbb4.firebasestorage.app",
    messagingSenderId: "1068070359775",
    appId: "1:1068070359775:web:f82847fb61f456611b8f6a",
    measurementId: "G-3RXP173FTS"
  },

  // --- Cloudflare Worker API base URL (after `wrangler deploy`) ---
  // Leave "" to run the game in offline DEMO mode (localStorage only).
  apiBase: "https://uqvex-api.freelancingwithmoslam.workers.dev",

  // --- Telegram ---
  botUsername: "UqvexBot",     // e.g. UqvexBot (no @)
  supportUrl: "https://t.me/UqvexOfficial",

  // Mandatory-join channels (also stored in Firestore: channels/ collection —
  // Firestore wins when the API is reachable; these are the offline fallback).
  channels: [
    { name: "Uqvex Official",      username: "@UqvexOfficial", url: "https://t.me/UqvexOfficial" },
    { name: "Uqvex Community Chat", username: "@UqvexChat",    url: "https://t.me/UqvexChat" }
  ],

  // --- TON ---
  // Public deposit address of YOUR project wallet (this is an address, not a secret).
  tonDepositAddress: "UQCMumvNhW5aJ755wFMBr8e30d7ZJs-dz_DK2e2uOH2yeWoq",
  swapOrePerTon: 20000,        // 1 TON = 20,000 ORE (fixed)
  withdrawFeePercent: 2        // charged only on cash-out
};
