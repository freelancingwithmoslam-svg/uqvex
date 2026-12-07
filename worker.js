// ============================================================
//  UQVEX — Cloudflare Worker API  (Phase 1: game API + minimal
//  admin endpoints that the Phase-2 control panel will use)
//
//  Secrets (wrangler secret put …) — NEVER hardcode these:
//    BOT_TOKEN            Telegram bot token (BotFather)
//    SESSION_SECRET       random string for session signing
//    ADMIN_PASSWORD       control-panel admin password
//    FIREBASE_PRIVATE_KEY service-account private key (PEM)
//  Vars (wrangler.toml [vars]):
//    FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, APP_URL,
//    ALLOW_DEMO_AUTH ("true" only while testing in a browser)
//
//  Security (spec §7): Telegram initData verified by HMAC on
//  every auth; ALL balances/earnings computed HERE from
//  Firestore state — client numbers are never trusted; one
//  account per device; per-IP/user rate limits; every
//  grant/ban/withdraw/broadcast/redeem written to auditLogs.
// ============================================================

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uJson = o => b64u(enc.encode(JSON.stringify(o)));
async function hmac(keyBytes, msg) {
  const k = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(msg));
}
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");

// ---------- Telegram initData validation ----------
async function validateInitData(initData, botToken) {
  const p = new URLSearchParams(initData);
  const hash = p.get("hash"); if (!hash) return null;
  p.delete("hash");
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmac(enc.encode("WebAppData"), botToken);
  const calc = hex(await hmac(new Uint8Array(secret), dcs));
  if (calc !== hash) return null;
  const authDate = +p.get("auth_date") || 0;
  if (Date.now() / 1000 - authDate > 86400) return null; // stale
  try { return JSON.parse(p.get("user") || "null"); } catch { return null; }
}

// ---------- Firestore REST (service account) ----------
let _tok = null, _tokExp = 0;
async function googleToken(env) {
  if (_tok && Date.now() < _tokExp) return _tok;
  const hdr = b64uJson({ alg: "RS256", typ: "JWT" });
  const t = Math.floor(Date.now() / 1000);
  const pay = b64uJson({ iss: env.FIREBASE_CLIENT_EMAIL, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: t, exp: t + 3600 });
    let rawKey = env.FIREBASE_PRIVATE_KEY || "";
  const k0 = rawKey.indexOf("-----BEGIN PRIVATE KEY-----");
  const k1 = rawKey.indexOf("-----END PRIVATE KEY-----");
  if (k0 >= 0 && k1 > k0) rawKey = rawKey.slice(k0, k1);
  const pem = rawKey.replace(/\\n/g, "\n").replace(/-----BEGIN PRIVATE KEY-----|\-----END PRIVATE KEY-----|\s/g, "");
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(hdr + "." + pay));
  const jwt = hdr + "." + pay + "." + b64u(sig);
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}` });
  const j = await r.json(); _tok = j.access_token; _tokExp = Date.now() + 50 * 60000; return _tok;
}
const fsBase = env => `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
async function fs(env, path, method = "GET", body) {
  const tok = await googleToken(env);
  const r = await fetch(fsBase(env) + path, { method, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 404) return null;
  const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || "firestore"); return j;
}
const toVal = v => v === null ? { nullValue: null } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === "boolean" ? { booleanValue: v } : typeof v === "string" ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(toVal) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toVal(x)])) } };
const fromVal = v => !v ? null : "stringValue" in v ? v.stringValue : "integerValue" in v ? +v.integerValue : "doubleValue" in v ? v.doubleValue : "booleanValue" in v ? v.booleanValue : "arrayValue" in v ? (v.arrayValue.values || []).map(fromVal) : "mapValue" in v ? fromDoc(v.mapValue) : null;
const fromDoc = d => d == null ? null : Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromVal(v)]));
const toDoc = o => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toVal(v)])) });
const getDoc = async (env, col, id) => fromDoc(await fs(env, `/${col}/${id}`));
const setDoc = async (env, col, id, o) => fs(env, `/${col}/${id}`, "PATCH", toDoc(o));
const addDoc = async (env, col, o) => fs(env, `/${col}`, "POST", toDoc(o));
async function listCol(env, col) {
  const j = await fs(env, `/${col}?pageSize=300`);
  return (j?.documents || []).map(d => ({ _id: d.name.split("/").pop(), ...fromDoc(d) }));
}
async function queryByField(env, col, field, value) {
  try {
    const j = await fs(env, ":runQuery", "POST", { structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: String(value) } } }, limit: 300 } });
    return (Array.isArray(j) ? j : []).filter(x => x.document).map(x => ({ _id: x.document.name.split("/").pop(), ...fromDoc(x.document) }));
  } catch { return []; }
}

// ---------- config (Firestore collections, cached 60s) ----------
// Membership in every configured channel: true = member of all,
// false = known non-member of at least one, null = could not verify now.
async function checkMembership(env, cfg, tgId) {
  let unknown = false;
  for (const ch of cfg.channels || []) {
    if (!ch.username) continue;
    try {
      const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(ch.username)}&user_id=${tgId}`);
      const j = await r.json().catch(() => ({}));
      const st = j.result?.status;
      if (["member", "administrator", "creator"].includes(st)) continue;
      if (st === "left" || st === "kicked") return false;
      unknown = true;
    } catch { unknown = true; }
  }
  return unknown ? null : true;
}

let _cfg = null, _cfgAt = 0;
async function getConfig(env) {
  if (_cfg && Date.now() - _cfgAt < 60000) return _cfg;
  const [maps, miners, gear, gemPacks, boosts, tasks, channels, eco, app, pay] = await Promise.all([
    listCol(env, "maps"), listCol(env, "miners"), listCol(env, "gear"), listCol(env, "gemPacks"),
    listCol(env, "boosts"), listCol(env, "tasks"), listCol(env, "channels"),
    getDoc(env, "settings", "economy"), getDoc(env, "settings", "app"), getDoc(env, "settings", "payment")
  ]);
  const strip = a => a.map(({ _id, ...rest }) => ({ id: _id, ...rest }));
  _cfg = { maps: strip(maps), miners: strip(miners), gear: strip(gear), gemPacks: strip(gemPacks), boosts: strip(boosts), tasks: strip(tasks), channels, economy: eco || {}, app: app || {}, payment: pay || {} };
  _cfgAt = Date.now(); return _cfg;
}

// ---------- sessions ----------
async function signSession(env, payload) {
  const body = b64uJson({ ...payload, exp: Date.now() + 7 * 86400000 });
  const sig = b64u(await hmac(enc.encode(env.SESSION_SECRET), body));
  return body + "." + sig;
}
async function readSession(env, req) {
  const h = req.headers.get("Authorization") || "";
  const [body, sig] = h.replace("Bearer ", "").split("."); if (!body || !sig) return null;
  const expect = b64u(await hmac(enc.encode(env.SESSION_SECRET), body));
  if (sig !== expect) return null;
  const p = JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/")));
  return p.exp > Date.now() ? p : null;
}

// ---------- game logic (server-side, authoritative) ----------
function playerRate(cfg, p) {
  let r = 0;
  Object.values(p.assigned || {}).forEach(mid => { const m = cfg.miners.find(x => x.id === mid); if (m) r += m.rateOrePerSec; });
  Object.keys(p.ownedGear || {}).forEach(gid => { const g = cfg.gear.find(x => x.id === gid); if (g) r += g.rateOrePerSec + 0; });
  const gearPct = Object.keys(p.ownedGear || {}).reduce((s, gid) => s + (cfg.gear.find(x => x.id === gid)?.pctPerMin || 0), 0);
  const map = cfg.maps.find(m => m.id === p.mapId) || cfg.maps[0] || { mult: 1 };
  const boost = p.boostUntil > Date.now() ? p.boostMult : 1;
  return r * (map.mult || 1) * boost * (1 + gearPct / 100);
}
async function settle(env, cfg, p) { // apply earnings since lastTick
  const t = Date.now(), dt = Math.min((t - (p.lastTick || t)) / 1000, (cfg.economy.offlineHoursCap || 8) * 3600);
  if (dt > 1) {
    const gain = playerRate(cfg, p) * dt * (dt > 120 ? (cfg.economy.offlineEfficiency || 0.6) : 1);
    p.ore = (p.ore || 0) + gain; p.totalMined = (p.totalMined || 0) + gain; p.xp = (p.xp || 0) + gain / 10;
    p.level = Math.floor(Math.sqrt(p.xp / 100)) + 1; p.depth = Math.floor(p.totalMined / 120);
  }
  p.lastTick = t; p.lastSeen = t; return p;
}
const audit = (env, type, details) => addDoc(env, "auditLogs", { type, details, at: Date.now() }).catch(() => {});
const newPlayer = (u, deviceId, ref) => ({
  tgId: String(u.id), name: u.first_name || "Miner", username: u.username || "", deviceId,
  ore: 0, gem: 0, ton: 0, xp: 0, level: 1, depth: 0, totalMined: 0,
  mapId: "verdant_hollow", ownedMiners: {}, assigned: {}, ownedGear: {},
  boostUntil: 0, boostMult: 1, chestDay: 0, chestAt: 0, airdropClaimed: false,
  claimedTasks: {}, refBy: ref || "", refCode: "uqv_" + String(u.id), earnedRefTon: 0, earnedRefTonL2: 0, banned: false,
  joinedAt: Date.now(), lastTick: Date.now(), lastSeen: Date.now()
});

// ---------- rate limit (per-isolate; use KV/Durable Objects to harden) ----------
const RL = new Map();
function rateLimited(req) {
  const ip = req.headers.get("CF-Connecting-IP") || "x", k = ip + ":" + new URL(req.url).pathname;
  const w = RL.get(k) || []; const t = Date.now();
  const fresh = w.filter(x => t - x < 60000); fresh.push(t); RL.set(k, fresh);
  return fresh.length > 180;
}

// ---------- HTTP ----------
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type" } });
const err = (m, s = 400) => json({ error: m }, s);

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return json({});
    if (rateLimited(req)) return err("rate_limited", 429);
    const url = new URL(req.url), path = url.pathname;
    try {
      // Public game config — straight from Firestore collections.
      if (path === "/api/config" && req.method === "GET") {
        const c = await getConfig(env);
        return json({ maps: c.maps, miners: c.miners, gear: c.gear, gemPacks: c.gemPacks, boosts: c.boosts, tasks: c.tasks, economy: c.economy, payment: c.payment });
      }

      // Bot webhook: /start → Mini App button.
      if (path === "/api/telegram-webhook" && req.method === "POST") {
        const upd = await req.json().catch(() => ({}));
        const chatId = upd.message?.chat?.id, text = upd.message?.text || "";
        if (chatId && text.startsWith("/start")) {
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: "⛏️ Welcome to Uqvex — Idle Mining Empire!", reply_markup: { inline_keyboard: [[{ text: "▶️ Start Mining", web_app: { url: env.APP_URL } }]] } }) });
        }
        return json({ ok: true });
      }

      // Auth — initData HMAC, or demo guest when explicitly enabled for testing.
      if (path === "/api/auth" && req.method === "POST") {
        const { initData, deviceId, ref } = await req.json();
        let user = initData ? await validateInitData(initData, env.BOT_TOKEN) : null;
        if (!user && env.ALLOW_DEMO_AUTH === "true") user = { id: 0, first_name: "Guest Miner" };
        if (!user) return err("invalid_initData", 401);
        if (!deviceId) return err("device_required", 400);
        const cfg = await getConfig(env);
        // One account per device: a device bound to another tgId is rejected (spec §7).
        const dev = await getDoc(env, "devices", deviceId);
        if (dev && dev.tgId !== String(user.id) && (cfg.app?.antiMultiAccount !== false)) return err("device_already_registered", 403);
        let p = await getDoc(env, "players", String(user.id));
        if (!p) {
          // Referral attribution: the share link carries ref_<refCode> as
          // the Telegram start_param, and refCode is "uqv_" + tgId, so the
          // referrer is the player whose tgId follows the prefix — credit
          // them only if that player actually exists (and is not self).
          let refBy = "";
          const m = /^uqv_(\d+)$/.exec(ref || "");
          if (m && m[1] !== String(user.id) && await getDoc(env, "players", m[1])) refBy = m[1];
          if (!refBy && ref) { const ps = await queryByField(env, "partners", "code", ref); if (ps.length) refBy = "partner:" + ref; }
          p = newPlayer(user, deviceId, refBy); await audit(env, "SIGNUP", { tgId: p.tgId, refBy });
        }
                if (p.banned) return err("banned", 403);
        // Live re-check on every entry: joining keeps the gate open,
        // leaving a channel closes it again on the next visit.
        const mNow = await checkMembership(env, cfg, p.tgId);
        if (mNow === true) { p.gatePassed = true; p.gatePassedAt = Date.now(); }
        else if (mNow === false) p.gatePassed = false;
        p.deviceId = deviceId;
        await settle(env, cfg, p);
        try {
          const l1 = await queryByField(env, "players", "refBy", p.tgId);
          p.refFriends = l1.length;
          let l2 = 0; for (const f of l1.slice(0, 50)) l2 += (await queryByField(env, "players", "refBy", f.tgId)).length;
          p.refFriendsL2 = l2;
          if (p.earnedRefTon == null) p.earnedRefTon = 0;
          if (p.earnedRefTonL2 == null) p.earnedRefTonL2 = 0;
        } catch { }
        await setDoc(env, "players", p.tgId, p);
        await setDoc(env, "devices", deviceId, { tgId: p.tgId, lastSeen: Date.now() });
        return json({ session: await signSession(env, { tgId: p.tgId }), user, state: p });
      }

      // ---- everything below needs a session ----
      const sess = await readSession(env, req);
      const isAdmin = path.startsWith("/api/admin");
      if (!sess && !isAdmin) return err("unauthorized", 401);
      if (isAdmin) return await admin(req, env, path);

      const cfg = await getConfig(env);
      let p = await getDoc(env, "players", sess.tgId);
      if (!p || p.banned) return err("player_not_found", 404);
      await settle(env, cfg, p);
      // Live referral stats for the CREW screen (counts only; earnings
      // are credited to earnedRefTon / earnedRefTonL2 on deposit confirm).
      try {
        const l1 = await queryByField(env, "players", "refBy", p.tgId);
        p.refFriends = l1.length;
        let l2 = 0; for (const f of l1.slice(0, 50)) l2 += (await queryByField(env, "players", "refBy", f.tgId)).length;
        p.refFriendsL2 = l2;
        if (p.earnedRefTon == null) p.earnedRefTon = 0;
        if (p.earnedRefTonL2 == null) p.earnedRefTonL2 = 0;
      } catch { }

      if (path === "/api/state" && req.method === "POST") { await setDoc(env, "players", p.tgId, p); return json({ state: p }); }

            if (path === "/api/check-membership" && req.method === "POST") {
        const m = await checkMembership(env, cfg, p.tgId);
        if (m === true) { p.gatePassed = true; p.gatePassedAt = Date.now(); await setDoc(env, "players", p.tgId, p); }
        return json({ ok: m === true });
      }

      // Join gate is enforced server-side: no game action until both
      // channels are joined (gatePassed is set only by the check above
      // or by the live re-check at /api/auth).
      if (!p.gatePassed) return err("join_required", 403);

      if (path === "/api/deposit" && req.method === "POST") { // report a TON payment; verified before credit (README §TON)
        const { txHash, amount, item } = await req.json();
        if (!txHash || !(amount > 0)) return err("bad_deposit");
        const d = await addDoc(env, "deposits", { tgId: p.tgId, txHash, amount, item: item || "", status: "PENDING", at: Date.now() });
        await audit(env, "DEPOSIT", { tgId: p.tgId, txHash, amount });
        return json({ ok: true, id: d?.name?.split("/").pop() });
      }

      if (path === "/api/action" && req.method === "POST") {
        const { action, id, site, amount, code } = await req.json();
        const eco = cfg.economy, msg = m => ({ state: p, message: m });
        const find = (arr) => arr.find(x => x.id === id);
        switch (action) {
          case "chest": {
            if (p.chestAt > Date.now()) return err("chest_not_ready");
            const day = Math.min(p.chestDay || 0, 6), r = [600, 800, 1200, 1800, 2500, 3500, 5000][day], g = [2, 3, 4, 5, 6, 8, 10][day];
            p.ore += r; p.gem += g; p.chestDay = day + 1 >= 7 ? 0 : day + 1; p.chestAt = Date.now() + 86400000;
            await setDoc(env, "players", p.tgId, p); return json(msg(`Claimed +${r} ORE +${g} GEM`));
          }
          case "buy-miner": {
            const m = find(cfg.miners); if (!m) return err("no_miner");
            if ((p.ton || 0) < m.priceTon) return err("not_enough_ton");
            p.ton -= m.priceTon; p.ownedMiners[m.id] = (p.ownedMiners[m.id] || 0) + 1;
            await setDoc(env, "players", p.tgId, p); return json(msg(m.name + " hired!"));
          }
          case "buy-gear": {
            const g = find(cfg.gear); if (!g) return err("no_gear");
            if (p.level < g.reqLevel) return err("level_required");
            if ((p.ton || 0) < g.priceTon) return err("not_enough_ton");
            p.ton -= g.priceTon; p.ownedGear[g.id] = 1;
            await setDoc(env, "players", p.tgId, p); return json(msg(g.name + " equipped"));
          }
          case "buy-boost-gem": case "buy-boost-ton": {
            const b = find(cfg.boosts); if (!b) return err("no_boost");
            if (action.endsWith("gem")) { if ((p.gem || 0) < b.priceGem) return err("not_enough_gem"); p.gem -= b.priceGem; }
            else { if ((p.ton || 0) < b.priceTon) return err("not_enough_ton"); p.ton -= b.priceTon; }
            p.boostUntil = Date.now() + b.minutes * 60000; p.boostMult = b.mult;
            await setDoc(env, "players", p.tgId, p); return json(msg(b.name + " active!"));
          }
          case "buy-gems": {
            const pk = find(cfg.gemPacks); if (!pk) return err("no_pack");
            if ((p.ton || 0) < pk.priceTon) return err("not_enough_ton");
            p.ton -= pk.priceTon; p.gem += Math.round(pk.gems * (1 + (pk.bonusPercent || 0) / 100));
            await setDoc(env, "players", p.tgId, p); return json(msg("Gem pack credited"));
          }
          case "assign": p.assigned[site] = id; await setDoc(env, "players", p.tgId, p); return json(msg("Miner assigned"));
          case "gomap": {
            const m = find(cfg.maps); if (!m) return err("no_map");
            if (p.level < m.reqLevel) return err("level_required");
            if ((p.ore || 0) < (m.costOre || 0)) return err("not_enough_ore");
            p.ore -= m.costOre || 0; p.mapId = m.id;
            await setDoc(env, "players", p.tgId, p); return json(msg("Travelled to " + m.name));
          }
          case "swap": {
            const amt = +amount || 0;
            if (amt < (eco.minOreSwap || 500)) return err("below_min_swap");
            if (amt > p.ore) return err("not_enough_ore");
            p.ore -= amt; p.ton += amt / (eco.swapOrePerTon || 20000);
            await addDoc(env, "transactions", { tgId: p.tgId, type: "SWAP", amount: amt, at: Date.now() });
            await setDoc(env, "players", p.tgId, p); return json(msg("Swap complete"));
          }
          case "withdraw": {
            const amt = +amount || 0;
            if (amt <= 0 || amt > (p.ton || 0)) return err("invalid_amount");
            p.ton -= amt;
            const w = await addDoc(env, "withdrawals", { tgId: p.tgId, amount: amt, status: "PENDING", at: Date.now() });
            await audit(env, "WITHDRAW", { tgId: p.tgId, amount: amt, id: w?.name });
            await setDoc(env, "players", p.tgId, p); return json(msg("Withdrawal requested — pending review"));
          }
          case "redeem": {
            const c = await getDoc(env, "redeemCodes", (code || "").toUpperCase());
            if (!c || c.enabled === false || (c.expiresAt && c.expiresAt < Date.now()) || (c.uses || 0) >= (c.maxUses || 0)) return err("invalid_code");
            if ((p.redeemed || []).includes(c.code)) return err("already_redeemed");
            p.ore += c.rewardOre || 0; p.gem += c.rewardGem || 0; p.redeemed = [...(p.redeemed || []), c.code];
            await setDoc(env, "redeemCodes", c.code, { ...c, uses: (c.uses || 0) + 1 });
            await audit(env, "REDEEM", { tgId: p.tgId, code: c.code });
            await setDoc(env, "players", p.tgId, p); return json(msg("Code redeemed"));
          }
          case "airdrop": {
            if (p.airdropClaimed) return err("already_claimed");
            p.airdropClaimed = true; p.gem += eco.gemAirdrop || 8;
            await setDoc(env, "players", p.tgId, p); return json(msg("Airdrop claimed"));
          }
          case "task": {
            const t = find(cfg.tasks); if (!t) return err("no_task");
            if ((p.totalMined || 0) < t.target) return err("target_not_reached");
            if (p.claimedTasks?.[t.id]) return err("already_claimed");
            p.ore += t.rewardOre || 0; p.gem += t.rewardGem || 0; p.xp += t.rewardXp || 0; p.claimedTasks = { ...(p.claimedTasks || {}), [t.id]: 1 };
            await setDoc(env, "players", p.tgId, p); return json(msg("Task reward claimed"));
          }
        }
        return err("unknown_action");
      }
      return err("not_found", 404);
    } catch (e) { return err(e.message || "server_error", 500); }
  }
};

// ---------- Admin (Phase-2 panel backend; password → token) ----------
async function admin(req, env, path) {
  if (path === "/api/admin/login" && req.method === "POST") {
    const { password } = await req.json().catch(() => ({}));
    if (!env.ADMIN_PASSWORD || password !== env.ADMIN_PASSWORD) return err("bad_password", 401);
    return json({ session: await signSession(env, { admin: true }) });
  }
  const sess = await readSession(env, req);
  if (!sess?.admin) return err("admin_unauthorized", 401);
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  if (path === "/api/admin/overview") {
    const players = await listCol(env, "players");
    return json({ totalUsers: players.length, banned: players.filter(x => x.banned).length, totalOre: players.reduce((s, x) => s + (x.ore || 0), 0), totalGem: players.reduce((s, x) => s + (x.gem || 0), 0) });
  }
  if (path === "/api/admin/users") return json({ users: await listCol(env, "players") });
  if (path === "/api/admin/user") { // grant / ban / unban / reset
    const p = await getDoc(env, "players", String(body.tgId)); if (!p) return err("not_found", 404);
    if (body.op === "grant") { p.ore += body.ore || 0; p.gem += body.gem || 0; p.xp += body.xp || 0; await audit(env, "GRANT", body); }
    if (body.op === "ban") { p.banned = true; await audit(env, "BAN", body); }
    if (body.op === "unban") { p.banned = false; await audit(env, "UNBAN", body); }
    if (body.op === "reset") { Object.assign(p, { ore: 0, gem: 0, ton: 0, xp: 0, level: 1, ownedMiners: {}, assigned: {}, ownedGear: {} }); await audit(env, "RESET", body); }
    if (body.op === "set") { for (const k of ["ore", "gem", "ton", "xp", "level"]) if (body[k] != null && !isNaN(+body[k])) p[k] = +body[k]; await audit(env, "SET", body); }
    if (body.op === "miner") { const q = Math.max(1, body.qty || 1); p.ownedMiners = { ...(p.ownedMiners || {}), [body.minerId]: ((p.ownedMiners || {})[body.minerId] || 0) + q }; await audit(env, "MINER_GRANT", body); }
    if (body.op === "gear") { const q = Math.max(1, body.qty || 1); p.ownedGear = { ...(p.ownedGear || {}), [body.gearId]: ((p.ownedGear || {})[body.gearId] || 0) + q }; await audit(env, "GEAR_GRANT", body); }
    await setDoc(env, "players", p.tgId, p); return json({ ok: true, player: p });
  }
  if (path === "/api/admin/config-get") return json({ docs: await listCol(env, body.collection) });
  if (path === "/api/admin/config-set") { await setDoc(env, body.collection, body.id, body.data); _cfg = null; await audit(env, "CONFIG", body); return json({ ok: true }); }
  if (path === "/api/admin/config-del") { await fs(env, `/${body.collection}/${body.id}`, "DELETE"); _cfg = null; await audit(env, "CONFIG_DEL", body); return json({ ok: true }); }
  if (path === "/api/admin/broadcast") {
    // Actually DELIVER the message via the Bot API (previously this only
    // recorded the broadcast and sent nothing). Targets: users = DM to
    // every player, channel = official channel post, group = community
    // group post, all = everywhere.
    const text = `📣 ${body.title || "Announcement"}\n\n${body.message || ""}`;
    const target = body.target || "users";
    const send = chatId => fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text }) }).then(r => r.ok).catch(() => false);
    let sent = 0;
    const cfgB = await getConfig(env);
    const chans = cfgB.channels || [];
    const official = (chans.find(c => /official/i.test(c.name || "")) || chans[0] || {}).username;
    const community = (chans.find(c => /community|chat/i.test(c.name || "")) || chans[1] || {}).username;
    if ((target === "channel" || target === "all") && official) sent += (await send(official)) ? 1 : 0;
    if ((target === "group" || target === "all") && community) sent += (await send(community)) ? 1 : 0;
    if (target === "users" || target === "all") {
      const users = await listCol(env, "players");
      for (let i = 0; i < users.length; i += 25) { const rs = await Promise.all(users.slice(i, i + 25).map(u => send(u.tgId))); sent += rs.filter(Boolean).length; }
    }
    const b = await addDoc(env, "broadcasts", { title: body.title || "", message: body.message || "", target, sent, at: Date.now() });
    await audit(env, "BROADCAST", { title: body.title, target, sent }); return json({ ok: true, sent, id: b?.name });
  }
  if (path === "/api/admin/logs") return json({ logs: await listCol(env, "auditLogs") });
  if (path === "/api/admin/devices") return json({ devices: await listCol(env, "devices") });
  if (path === "/api/admin/deposits") return json({ deposits: await listCol(env, "deposits") });
  if (path === "/api/admin/withdrawals") return json({ withdrawals: await listCol(env, "withdrawals") });
  if (path === "/api/admin/withdrawal-set") {
    const w = await getDoc(env, "withdrawals", body.id); if (!w) return err("not_found", 404);
    w.status = body.status; await setDoc(env, "withdrawals", body.id, w);
    if (body.status === "REJECTED") { const p = await getDoc(env, "players", w.tgId); if (p) { p.ton += w.amount; await setDoc(env, "players", p.tgId, p); } }
    await audit(env, "WITHDRAW_" + body.status, body); return json({ ok: true });
  }
  if (path === "/api/admin/deposit-set") {
    const d = await getDoc(env, "deposits", body.id); if (!d) return err("not_found", 404);
    const was = d.status;
    d.status = body.status; await setDoc(env, "deposits", body.id, d);
    if (body.status === "PAID" && was !== "PAID") {
      // Credit the depositor, then pay referral commissions:
      // level 1 gets referralL1Percent %, level 2 gets referralL2Percent %.
      const cfg = await getConfig(env), eco = cfg.economy || {};
      const p = await getDoc(env, "players", d.tgId);
      if (p) {
        p.ton = (p.ton || 0) + (d.amount || 0); await setDoc(env, "players", p.tgId, p);
        const r1 = p.refBy ? await getDoc(env, "players", p.refBy) : null;
        if (r1) {
          const pay1 = (d.amount || 0) * (eco.referralL1Percent || 10) / 100;
          r1.ton = (r1.ton || 0) + pay1; r1.earnedRefTon = (r1.earnedRefTon || 0) + pay1;
          await setDoc(env, "players", r1.tgId, r1);
          const r2 = r1.refBy ? await getDoc(env, "players", r1.refBy) : null;
          if (r2) {
            const pay2 = (d.amount || 0) * (eco.referralL2Percent || 5) / 100;
            r2.ton = (r2.ton || 0) + pay2; r2.earnedRefTonL2 = (r2.earnedRefTonL2 || 0) + pay2;
            await setDoc(env, "players", r2.tgId, r2);
          }
        }
      }
      await audit(env, "DEPOSIT_PAID", { ...body, tgId: d.tgId, amount: d.amount });
    }
    await audit(env, "DEPOSIT_" + body.status, body); return json({ ok: true });
  }
  return err("not_found", 404);
}
