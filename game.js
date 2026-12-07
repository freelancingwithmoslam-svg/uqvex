// ============================================================
//  UQVEX — Idle Mining Mini App (Phase 1: the game)
//  Modes:
//   • API mode  — when config.apiBase is reachable, ALL state and
//     earnings are computed by the Cloudflare Worker (server-side,
//     anti-cheat). The client never invents a balance.
//   • Demo mode — no backend yet: full game runs on localStorage
//     so it can be previewed/tested before deployment.
//  Config/catalog come from Firestore via GET /api/config
//  (collections: maps, miners, gear, gemPacks, boosts, tasks,
//  channels, settings/*). Falls back to catalog.js offline.
// ============================================================
(function () {
  "use strict";
  const CFG = window.UQVEX_CONFIG;
  let CAT = window.UQVEX_CATALOG;                 // replaced by /api/config when available
  const $ = (s, el) => (el || document).querySelector(s);
  const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "K" : Math.floor(n).toLocaleString("en-US");
  const fmt2 = n => (+n).toFixed(4).replace(/0+$/, "").replace(/\.$/, ".0");
  const now = () => Date.now();

  // ---------- icons (mining theme, inline SVG) ----------
  const P = {
    pick: '<path d="M14.5 3.5 20.5 9.5M4 20l6.2-6.2M13 4l7 7-2.5 2.5-7-7zM6.5 12.5l5 5L9 20l-5-5z"/>',
    gem: '<path d="M6 3h12l3 5-9 13L3 8zM3 8h18M9 3l3 5 3-5M12 8v13"/>',
    drill: '<path d="M12 2v6M8 8h8l-1 7h-6zM12 15v7M9 22h6"/>',
    cart: '<path d="M2 4h3l2.5 11h10L20 8H7M9 20a1.5 1.5 0 1 0 0 .01M17 20a1.5 1.5 0 1 0 0 .01"/>',
    lamp: '<path d="M9 3h6M12 3v3M7 10a5 5 0 0 1 10 0c0 3-2 4-2 7H9c0-3-2-4-2-7zM10 21h4"/>',
    helm: '<path d="M4 16a8 8 0 0 1 6-7.8V5h4v3.2a8 8 0 0 1 6 7.8M2 20h20M2 16h20"/>',
    clip: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4a3 3 0 0 1 6 0M9 11h6M9 15h4"/>',
    bag: '<path d="M5 8h14l-1.2 12H6.2zM9 8V6a3 3 0 0 1 6 0v2"/>',
    crew: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-4-5.9"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
    chest: '<rect x="3" y="10" width="18" height="10" rx="2"/><path d="M3 14h18M12 10V7M8 7h8v3H8zM10 3h4"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 15h2"/>',
    swap: '<path d="M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>'
  };
  const ic = (n, cls) => `<svg class="ic ${cls || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n] || ""}</svg>`;
  const minerAvatar = () => `<div class="avatar"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">${P.helm}${P.pick}</svg></div>`;

  // ---------- state ----------
  const DEF = () => ({
    ore: 0, gem: 0, ton: 0, xp: 0, level: 1, depth: 0, totalMined: 0,
    mapId: CAT.maps[0].id, ownedMiners: {}, assigned: {}, ownedGear: {},
    boostUntil: 0, boostMult: 1, chestDay: 0, chestAt: 0, airdropClaimed: false,
    tx: [], claimedTasks: {}, settings: { haptic: true, sound: true, anim: true, accent: "gold" },
    refCode: "", lastTick: now(), joinedAt: now()
  });
  // Server state can carry null for fields that are empty maps in
// Firestore (ownedMiners / assigned / ownedGear / claimedTasks) —
// Object.assign would copy the null over the default and every
// S.field[id] lookup would crash. Sanitize after every state load.
const fixState = s => { const d = DEF(); for (const k of ["ownedMiners", "assigned", "ownedGear", "claimedTasks", "tx", "settings"]) if (s[k] == null) s[k] = d[k]; return s; };
let S = DEF();
  try { const raw = localStorage.getItem("uqvex_state"); if (raw) S = fixState(Object.assign(DEF(), JSON.parse(raw))); } catch (e) {}
  let session = localStorage.getItem("uqvex_session") || null;
  let apiMode = false, tgUser = null;

  const save = () => { try { localStorage.setItem("uqvex_state", JSON.stringify(S)); } catch (e) {} };
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2600); if (S.settings.haptic && window.Telegram?.WebApp?.HapticFeedback) Telegram.WebApp.HapticFeedback.notificationOccurred("success"); }

  // ---------- derived values ----------
  const mapOf = id => CAT.maps.find(m => m.id === id) || CAT.maps[0];
  function baseRate() { // ORE/sec from assigned miners + gear, before map/boost
    let r = 0;
    Object.values(S.assigned).forEach(mid => { const m = CAT.miners.find(x => x.id === mid); if (m) r += m.rateOrePerSec; });
    Object.keys(S.ownedGear).forEach(gid => { const g = CAT.gear.find(x => x.id === gid); if (g) r += g.rateOrePerSec; });
    return r;
  }
  function gearPct() { let p = 0; Object.keys(S.ownedGear).forEach(gid => { const g = CAT.gear.find(x => x.id === gid); if (g) p += g.pctPerMin; }); return p; }
  function boostActive() { return S.boostUntil > now() ? S.boostMult : 1; }
  function rate() { return baseRate() * mapOf(S.mapId).mult * boostActive() * (1 + gearPct() / 100); }
  function levelFromXp(xp) { return Math.floor(Math.sqrt(xp / 100)) + 1; }

  function tick() {
    const t = now(), dt = Math.min((t - S.lastTick) / 1000, 8 * 3600); // offline cap 8h (economy settings)
    if (dt > 0) {
      const eff = document.hidden ? CAT.economy.offlineEfficiency : 1;
      const gain = rate() * dt * eff;
      if (gain > 0) { S.ore += gain; S.totalMined += gain; S.xp += gain / 10; S.level = levelFromXp(S.xp); S.depth = Math.floor(S.totalMined / 120); }
      S.lastTick = t;
    }
    $("#balOre").textContent = fmt(S.ore); $("#balGem").textContent = fmt(S.gem); $("#balTon").textContent = fmt2(S.ton);
    const out = $("#outRate"); if (out) out.textContent = rate().toFixed(4);
    const out10 = $("#out10"); if (out10) out10.textContent = (rate() * 10).toFixed(2);
  }
  setInterval(tick, 1000);

  // ---------- API ----------
  async function api(path, body) {
    const r = await fetch(CFG.apiBase + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(session ? { Authorization: "Bearer " + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return r.json();
  }
  let authDone = false;
  async function tryApiInit() {
    if (!CFG.apiBase || CFG.apiBase.includes("REPLACE")) return;
    try {
      const c = await api("/api/config"); if (c && c.maps && c.maps.length && c.miners && c.miners.length) CAT = Object.assign({}, CAT, c);
      if (c && c.payment && c.payment.tonDepositAddress) CFG.tonDepositAddress = c.payment.tonDepositAddress;
      const initData = window.Telegram?.WebApp?.initData || "";
      const dev = localStorage.getItem("uqvex_device") || ("dev_" + Math.random().toString(36).slice(2, 12));
      localStorage.setItem("uqvex_device", dev);
      // Referral links open the app with ?startapp=ref_<code>; Telegram
      // delivers that as initData's start_param — NOT as a page URL param,
      // which is why referrals were never attributed before.
      const sp = new URLSearchParams(initData).get("start_param") || new URLSearchParams(location.search).get("tgWebAppStartParam") || "";
      const ref = sp.startsWith("ref_") ? sp.slice(4) : (new URLSearchParams(location.search).get("ref") || "");
      const a = await api("/api/auth", { initData, deviceId: dev, ref });
      session = a.session; localStorage.setItem("uqvex_session", session);
      S = fixState(Object.assign(DEF(), a.state)); tgUser = a.user; apiMode = true;
    } catch (e) { apiMode = false; }
  }

  // ---------- gate ----------
  function renderGate() {
    $("#gateChannels").innerHTML = (CFG.channels || []).map(c =>
      `<a href="${c.url}" target="_blank" style="text-decoration:none"><button class="btn-cyan" style="width:100%;margin-bottom:10px">Join Channel — ${c.name}</button></a>`).join("");
  }
  $("#gateCheck").addEventListener("click", async () => {
    // Fail-closed, no exceptions: the gate opens ONLY after the Worker
  // verifies membership. Three ways it used to slip through are now
  // blocked: tapping before the server connection finished (race),
  // opening the game outside Telegram (no verified identity), and
  // any membership-check error.
        if (!authDone) { toast("Connecting to the server… wait a moment, then tap again"); return; }
  if (!apiMode) { toast("Please open the game from the @UqvexBot bot inside Telegram"); return; }
  let r;
  try { r = await api("/api/check-membership", {}); } catch (e) { toast("Could not verify membership — check your connection and try again"); return; }
  if (!r || !r.ok) { toast("Please join both channels first"); return; }
    $("#gate").classList.add("hidden"); $("#app").classList.remove("hidden"); render();
    toast("Welcome! You can start mining now.");
  });

  // ---------- navigation ----------
  const TABS = [["dig", "DIG", "pick"], ["jobs", "JOBS", "clip"], ["shop", "SHOP", "bag"], ["crew", "CREW", "crew"], ["menu", "MENU", "menu"]];
  let tab = "dig", shopTab = "miners", menuPage = null;
  $("#nav").innerHTML = TABS.map(([id, label, icon]) => `<button data-tab="${id}">${ic(icon)}${label}</button>`).join("");
  $("#nav").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (!b) return; tab = b.dataset.tab; menuPage = null; render(); });

    function render() {
    document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
    const v = $("#view");
    try {
      if (tab === "dig") v.innerHTML = viewDig();
      else if (tab === "jobs") v.innerHTML = viewJobs();
      else if (tab === "shop") v.innerHTML = viewShop();
      else if (tab === "crew") v.innerHTML = viewCrew();
      else v.innerHTML = menuPage === "wallet" ? viewWallet() : menuPage === "tx" ? viewTx() : menuPage === "settings" ? viewSettings() : menuPage === "about" ? viewAbout() : viewMenu();
    } catch (e) {
      v.innerHTML = `<div class="card"><h3>⚠️ Something went wrong</h3><p class="mut" style="margin:8px 0">This screen failed to load (${e.message}). Please close and reopen the app.</p></div>`;
      return;
    }
    bind(v); tick();
  }

  // ---------- DIG ----------
  function chestState() {
    const t = now();
    if (S.chestAt > t) return { ready: false, day: S.chestDay, wait: S.chestAt - t };
    return { ready: true, day: Math.min(S.chestDay, 6) };
  }
  function viewDig() {
    const m = mapOf(S.mapId), cs = chestState(), r = CAT.dailyChest[cs.day];
    const sites = [];
    for (let i = 0; i < CAT.economy.fieldsPerMine; i++) {
      const reqLv = i === 0 ? 1 : 1 + i * 2, mid = S.assigned[i], miner = mid && CAT.miners.find(x => x.id === mid);
      if (S.level < reqLv) sites.push(`<div class="site">🔒<br>LV ${reqLv}</div>`);
      else if (miner) sites.push(`<div class="site busy" data-site="${i}">${minerAvatar()}<span>${miner.name}</span></div>`);
      else sites.push(`<div class="site open" data-site="${i}"><span style="font-size:22px">+</span>Assign a miner</div>`);
    }
    return `
    <div class="card">
      <div class="spread"><h3>⛏️ Shaft Output</h3><span class="pill"><span id="outRate">${rate().toFixed(4)}</span> ORE/s</span></div>
      <p class="mut" style="margin:8px 0"><span id="out10">${(rate() * 10).toFixed(2)}</span> ORE/10s • Depth ${S.depth} m • Next depth ${S.depth * 120 + 120 - Math.floor(S.totalMined) % 120 > 0 ? "" : ""}${Math.floor(S.totalMined % 120)}/120 • LV ${S.level}</p>
      <div class="switchrow"><button class="btn-ghost" data-act="maps">🗺️ Maps</button><button class="btn-ghost" data-act="boost">${ic("bolt")} Boost</button><button class="btn-gold" data-act="hire" style="width:auto">Hire</button></div>
    </div>
    <div class="card">
      <div class="spread"><h3>🎁 Daily Chest</h3>${cs.ready ? `<span class="rar rar-legendary">DAY ${cs.day + 1}</span>` : `<span class="mut">Day ${cs.day + 2} in ${Math.ceil(cs.wait / 3600000)}h</span>`}</div>
      <p class="mut" style="margin:8px 0">${cs.ready ? `Your daily reward is ready! +${r.ore.toLocaleString()} ORE +${r.gem} GEM` : "Come back tomorrow to keep your streak."}</p>
      <button class="btn-gold ${cs.ready ? "" : "btn-off"}" data-act="chest">Claim</button>
    </div>
    <div class="card">
      <h3 style="margin-bottom:8px">Active Seam</h3>
      <div class="seam"><div class="rail"></div><div class="glow" style="left:22%;top:34%"></div><div class="glow" style="left:64%;top:52%"></div><div style="position:absolute;left:12px;top:10px">${ic("lamp")}</div><div style="position:absolute;right:14px;bottom:22px;color:var(--gold)">${ic("cart")}</div></div>
      <div class="spread"><div><b>${m.name}</b><p class="mut">${m.desc}</p></div><button class="btn-cyan" data-act="maps">Switch</button></div>
    </div>
    <div class="card"><h3 style="margin-bottom:10px">Dig Sites</h3><div class="sites">${sites.join("")}</div></div>`;
  }

  // ---------- JOBS ----------
  function viewJobs() {
    const cards = CAT.tasks.map(t => {
      const done = !!S.claimedTasks[t.id];
      return `<div class="card"><div class="spread"><b>${t.title}</b><span class="rar rar-uncommon">+${t.rewardOre} ORE</span></div>
      <p class="mut" style="margin:6px 0">${t.description}</p>
      <button class="${done ? "btn-ghost btn-off" : "btn-gold"}" data-act="task" data-id="${t.id}">${done ? "Completed" : "Claim"}</button></div>`;
    }).join("");
    return `<div class="card"><h3>${ic("clip")} Mine Ops Missions</h3><p class="mut" style="margin-top:6px">Missions refresh daily and reward ORE, gems and free miners. Complete tasks to unlock stronger payouts.</p></div>${cards}`;
  }

  // ---------- SHOP ----------
  function minerCard(m) {
    const owned = S.ownedMiners[m.id] > 0;
    const per30 = m.rateOrePerSec * 86400 * 30;
    return `<div class="mcard">${minerAvatar()}
      <div class="spread" style="margin-top:6px"><b style="font-size:13px">${m.name}</b><span class="rar rar-${m.rarity}">${m.rarity.toUpperCase()}</span></div>
      <p class="mut">+${m.rateOrePerSec} ORE/s • ${(m.rateOrePerSec * 3600).toFixed(1)}/h<br>${(m.rateOrePerSec * 86400).toFixed(0)}/24h • ${fmt(per30)}/30d • ~${(per30 / CAT.economy.swapOrePerTon).toFixed(2)} TON/30d</p>
      ${m.priceTon === 0
        ? `<button class="btn-gold" data-act="buy-miner" data-id="${m.id}" ${owned ? "disabled style=opacity:.5" : ""}>${owned ? "Active" : "Activate Free"}</button>`
        : `<button class="btn-ton" style="width:100%;margin-top:6px" data-act="buy-miner" data-id="${m.id}">${m.priceTon} TON ${owned ? "• Upgrade" : ""}</button>`}
      <p class="mut" style="margin-top:4px">ID: ${m.id}</p></div>`;
  }
  function viewShop() {
    let body = "";
    if (shopTab === "miners") body = `<div class="grid2">${CAT.miners.map(minerCard).join("")}</div>`;
    else if (shopTab === "gear") body = CAT.gear.map(g => `<div class="card"><div class="spread"><b>${g.name}</b><span class="rar rar-rare">${g.slot.toUpperCase()}</span></div>
      <p class="mut" style="margin:6px 0">+${g.rateOrePerSec} ORE/s • +${g.pctPerMin}%/min • Requires LV ${g.reqLevel}</p>
      <button class="btn-ton" style="width:100%" data-act="buy-gear" data-id="${g.id}" ${S.ownedGear[g.id] ? "disabled style=opacity:.5" : ""}>${S.ownedGear[g.id] ? "Owned" : g.priceTon + " TON"}</button></div>`).join("") + `<p class="mut" style="padding:0 14px">Gear boosts your whole crew.</p>`;
    else if (shopTab === "boosts") body = CAT.boosts.map(b => `<div class="card"><div class="spread"><b>${ic("bolt")} ${b.name}</b><span class="rar rar-legendary">${b.mult}× speed</span></div>
      <p class="mut" style="margin:6px 0">Multiplies your whole crew output for ${b.minutes} minutes.</p>
      <div class="switchrow">${b.priceGem ? `<button class="btn-gold" data-act="buy-boost-gem" data-id="${b.id}">Pay ${b.priceGem} GEM</button>` : ""}<button class="btn-cyan" data-act="buy-boost-ton" data-id="${b.id}">Pay ${b.priceTon} TON</button></div></div>`).join("");
    else body = CAT.gemPacks.map(p => `<div class="card"><div class="spread"><b>💎 ${p.label}</b>${p.bonusPercent ? `<span class="rar rar-legendary">+${p.bonusPercent}% bonus</span>` : ""}</div>
      <p class="mut" style="margin:6px 0">${p.gems.toLocaleString()} GEM — gems pay for boosts, gear and instant upgrades.</p>
      <button class="btn-ton" style="width:100%" data-act="buy-gems" data-id="${p.id}">Buy • ${p.priceTon} TON</button></div>`).join("");
    return `<div class="subtabs">${["miners", "gear", "boosts", "gems"].map(t => `<button data-shop="${t}" class="${shopTab === t ? "on" : ""}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}</div>${body}`;
  }

  // ---------- CREW ----------
  function viewCrew() {
    const link = `https://t.me/${CFG.botUsername}?startapp=ref_${S.refCode || "guest"}`;
    return `<div class="card" style="text-align:center">${ic("crew")}<h3 style="margin:8px 0">Build your crew</h3>
    <p class="mut">Earn ${CAT.economy.referralL1Percent}% from every friend who joins using your link, plus ${CAT.economy.referralL2Percent}% from their referrals.</p>
    <p style="margin:12px 0">Your code: <b>${S.refCode || "— (open via Telegram)"}</b></p>
    <div class="switchrow"><button class="btn-gold" data-act="share">Share</button><button class="btn-ghost" data-act="copylink" data-link="${link}">Copy link</button></div></div>
    <div class="grid2">
      <div class="mcard"><p class="mut">Friends</p><p class="big">${S.refFriends || 0}</p></div>
      <div class="mcard"><p class="mut">Earned (TON)</p><p class="big">${S.earnedRefTon || 0}</p></div>
      <div class="mcard"><p class="mut">Level 2 friends</p><p class="big">${S.refFriendsL2 || 0}</p></div>
      <div class="mcard"><p class="mut">Earned L2 (TON)</p><p class="big">${S.earnedRefTonL2 || 0}</p></div>
    </div>
    <div class="card"><h3>How it works</h3><p class="mut" style="margin-top:6px">Share your link with friends — Earn ${CAT.economy.referralL1Percent}% of every referral's deposit — Level 2 referrals pay ${CAT.economy.referralL2Percent}% more. Payouts land in your TON wallet instantly.</p></div>`;
  }

  // ---------- MENU / WALLET ----------
  function viewMenu() {
    const name = tgUser?.first_name || "Guest Miner";
    return `<div class="card"><div class="row">${minerAvatar()}<div><b>${name}</b><p class="mut">LV ${S.level} • XP ${Math.floor(S.xp)}</p></div></div>
    ${tgUser ? "" : '<p class="mut" style="margin-top:8px;color:var(--teal)">Open via Telegram to sync your profile</p>'}</div>
    <div class="card"><h3 class="mut" style="margin-bottom:6px">MY WALLET</h3>
      <div class="txrow" data-act="wallet" style="cursor:pointer"><span>${ic("wallet")} Wallet</span><span class="mut">Your balance and swap ›</span></div>
      <div class="txrow" data-act="tx" style="cursor:pointer"><span>🧾 Transactions</span><span class="mut">${S.tx.length} records ›</span></div></div>
    <div class="card"><h3 class="mut" style="margin-bottom:6px">APP</h3>
      <div class="txrow" data-act="settings" style="cursor:pointer"><span>${ic("gear")} Settings</span><span class="mut">Interface, sound, save data ›</span></div>
      <div class="txrow" data-act="about" style="cursor:pointer"><span>ℹ️ About</span><span class="mut">How it works, terms ›</span></div>
      <div class="txrow"><a href="${CFG.supportUrl}" target="_blank" style="color:var(--text);text-decoration:none">💬 Support</a><span class="mut">Contact the team ›</span></div>
      <div class="txrow" data-act="exit" style="cursor:pointer;color:var(--red)"><span>🚪 Exit app</span><span class="mut">Close and return to Telegram</span></div></div>
    <p class="mut" style="text-align:center;padding:8px">Uqvex v1.0.0 — Idle Mining Empire — © 2026 Uqvex. All rights reserved.</p>`;
  }
  function viewWallet() {
    const eco = CAT.economy;
    return `<div class="card"><button class="btn-ghost" data-act="back">‹ Back</button>
    <h3 style="margin:10px 0">${ic("wallet")} Wallet</h3>
    <p class="mut">Main balance</p><p class="big">${fmt(S.ore)} ORE ~ ${(S.ore / eco.swapOrePerTon).toFixed(4)} TON</p>
    <p class="mut" style="margin-top:4px">1 TON = ${eco.swapOrePerTon.toLocaleString()} ORE</p></div>
    <div class="card"><h3>TON Wallet</h3><p class="mut" style="margin:6px 0">TON balance: <b style="color:var(--text)">${fmt2(S.ton)} TON</b></p>
      <p class="mut">Deposit address (TON Network only):</p>
      <div class="row"><input id="depAddr" readonly value="${CFG.tonDepositAddress}"><button class="btn-ghost" data-act="copyaddr">Copy</button></div>
      <p class="mut" style="margin:10px 0 4px">Redeem code</p>
      <div class="row"><input id="redeemIn" placeholder="UQV-XXXXXX"><button class="btn-gold" style="width:auto" data-act="redeem">Redeem</button></div></div>
    <div class="card"><h3>${ic("swap")} Swap ORE to TON</h3>
      <p class="mut" style="margin:6px 0">Convert your ORE to TON at the fixed rate. The withdrawal fee is applied only when you cash out.</p>
      <div class="row"><input id="swapIn" type="number" placeholder="ORE amount"><button class="btn-ghost" data-act="swapmax">MAX</button></div>
      <button class="btn-gold" style="margin-top:10px" data-act="swap">SWAP</button></div>
    <div class="card"><h3>Withdraw TON</h3><div class="row" style="margin-top:8px"><input id="wdIn" type="number" placeholder="TON amount"></div>
      <button class="btn-cyan" style="width:100%;margin-top:10px" data-act="withdraw">WITHDRAW</button>
      <p class="mut" style="margin-top:6px">Withdrawals are processed after review. Fee ${CFG.withdrawFeePercent}% on cash-out.</p></div>
    <div class="card"><h3>💎 GEM Airdrop</h3><p class="mut" style="margin:6px 0">GEM is the premium currency. Use it to buy boosts, gear and skip timers. Every GEM airdrop is paid instantly. You will receive ${eco.gemAirdrop} GEM.</p>
      <button class="btn-gold ${S.airdropClaimed ? "btn-off" : ""}" data-act="airdrop">${S.airdropClaimed ? "Claimed" : "Claim Airdrop"}</button></div>
    <div class="card"><h3>Earnings &amp; Boosts</h3>
      <div class="txrow"><span>Level bonus</span><span>+${(S.level - 1)}%</span></div>
      <div class="txrow"><span>Team bonus</span><span>+0%</span></div>
      <div class="txrow"><span>Gear bonus</span><span>+${gearPct()}%</span></div>
      <div class="txrow"><span>Boosts</span><span>${boostActive() > 1 ? "+" + (boostActive() - 1) * 100 + "%" : "+0%"}</span></div>
      <div class="txrow"><span><b>Your total earnings multiplier</b></span><span><b>${(mapOf(S.mapId).mult * boostActive()).toFixed(1)}x</b></span></div></div>`;
  }
  function viewTx() {
    const rows = S.tx.slice().reverse().map(t => `<div class="txrow"><span>${t.label}</span><span>${t.amount}</span></div>`).join("");
    return `<div class="card"><button class="btn-ghost" data-act="back">‹ Back</button><h3 style="margin:10px 0">Transactions</h3>${rows || '<p class="mut">No transactions yet. Your purchases and withdrawals will appear here.</p>'}</div>`;
  }
  function viewSettings() {
    const st = S.settings;
    const tgl = (k, label) => `<div class="txrow"><span>${label}</span><span class="tgl ${st[k] ? "on" : ""}" data-act="tgl" data-k="${k}"></span></div>`;
    const colors = { gold: "#f5b301", cyan: "#22d3ee", green: "#4ade80", purple: "#c084fc", red: "#fb7185" };
    return `<div class="card"><button class="btn-ghost" data-act="back">‹ Back</button><h3 style="margin:10px 0">Settings</h3>
    ${tgl("haptic", "Haptic")}${tgl("sound", "Sound")}${tgl("anim", "Animations")}
    <p class="mut" style="margin:12px 0 6px">Accent Color</p>
    <div class="row">${Object.entries(colors).map(([k, c]) => `<span class="swatch ${st.accent === k ? "on" : ""}" style="background:${c}" data-act="accent" data-k="${k}"></span>`).join("")}</div>
    <p class="mut" style="margin-top:14px">This mini app pulls its full configuration from the control panel database. Commands are pushed to users/{id}/inbox in the database.</p></div>`;
  }
  function viewAbout() {
    return `<div class="card"><button class="btn-ghost" data-act="back">‹ Back</button><h3 style="margin:10px 0">About</h3>
    <p style="font-size:14px">UQVEX is an idle mining mini app. Hire miners, assign them to dig sites, break ore veins, collect loot and grow your shaft deeper and richer.</p>
    <h3 style="margin:14px 0 6px">Terms</h3>
    <p class="mut">In-app purchases are final once delivered. Withdrawals are processed manually after review. One account per user.</p>
    <h3 style="margin:14px 0 6px">Links</h3>
    <p class="mut">Support channel ${CFG.supportUrl}<br>Powered by TON — v1.0.0</p></div>`;
  }

  // ---------- sheets ----------
  function openSheet(html) { $("#sheet").innerHTML = html; $("#sheetWrap").classList.add("open"); bind($("#sheet")); }
  function closeSheet() { $("#sheetWrap").classList.remove("open"); }
  $("#sheetWrap").addEventListener("click", e => { if (e.target.id === "sheetWrap") closeSheet(); });
  function sheetMaps() {
    openSheet(`<h3 style="margin-bottom:4px">Mine maps — Choose a shaft</h3><p class="mut" style="margin-bottom:10px">Tap a map to travel. Higher maps multiply ALL output.</p>` +
      CAT.maps.map(m => `<div class="card" style="margin:8px 0"><div class="spread"><b>${m.name}</b><span class="rar ${S.mapId === m.id ? "rar-legendary" : "rar-common"}">${S.mapId === m.id ? "ACTIVE" : "×" + m.mult + " output"}</span></div>
      <p class="mut">${m.desc} • Requires LV ${m.reqLevel}${m.costOre ? " • " + fmt(m.costOre) + " ORE" : ""}</p>
      ${S.mapId !== m.id ? `<button class="btn-gold" style="margin-top:8px" data-act="gomap" data-id="${m.id}" ${S.level < m.reqLevel ? "disabled style=opacity:.45" : ""}>${S.level < m.reqLevel ? "Locked — LV " + m.reqLevel : "Travel"}</button>` : ""}</div>`).join(""));
  }
  function sheetBoost() {
    const b = CAT.boosts[0];
    openSheet(`<h3 style="margin-bottom:10px">${ic("bolt")} Boost</h3><div class="card" style="margin:0">
      <b>${b.name}</b><p class="mut" style="margin:6px 0">Double your mining speed for ${b.minutes} minutes.</p>
      <div class="switchrow"><button class="btn-gold" data-act="buy-boost-gem" data-id="${b.id}">Pay ${b.priceGem} GEM</button><button class="btn-cyan" data-act="buy-boost-ton" data-id="${b.id}">Pay ${b.priceTon} TON</button></div>
      <p class="mut" style="margin-top:8px">Your balance: ${fmt(S.gem)} GEM • Paying with TON opens TON Connect and creates a purchase.</p></div>`);
  }
  function sheetAssign(siteIdx) {
        const owned = CAT.miners.filter(m => S.ownedMiners[m.id] > 0);
    const free = owned.filter(m => !Object.values(S.assigned).includes(m.id));
    openSheet(`<h3 style="margin-bottom:10px">Assign miner — Choose a miner for this dig site</h3>` +
      (free.length ? free.map(m => `<div class="card" style="margin:8px 0"><div class="row">${minerAvatar()}<div style="flex:1"><b>${m.name}</b><p class="mut">+${m.rateOrePerSec} ORE/s</p></div><button class="btn-gold" style="width:auto" data-act="assign" data-site="${siteIdx}" data-id="${m.id}">Assign</button></div></div>`).join("")
        : !owned.length ? `<p class="mut">You don't own any miners yet. Activate the free Starter Miner or hire one in the store first.</p><button class="btn-gold" style="margin-top:10px" data-act="hire">Open store</button>`
        : `<p class="mut">Every owned miner is already working. Hire more miners in the store.</p><button class="btn-gold" style="margin-top:10px" data-act="hire">Open store</button>`));
  }

  // ---------- actions ----------
  function addTx(label, amount) { S.tx.push({ label, amount, at: now() }); }
    // Pure-UI actions must NEVER be sent to the Worker — it only knows
  // game actions and rejects these as "unknown_action", which used to
  // break Wallet / Hire / Maps / Settings navigation in API mode.
  const LOCAL_ONLY = ["maps", "boost", "hire", "share", "copylink", "copyaddr", "wallet", "tx", "settings", "about", "back", "exit", "closex", "exitnow", "swapmax", "tgl", "accent"];
  async function act(action, el) {
    // In API mode, mutating actions are executed by the Worker and the
    // returned server state replaces local state (anti-cheat by design).
    if (apiMode && !LOCAL_ONLY.includes(action)) {
      try {
        const r = await api("/api/action", { action, id: el?.dataset.id, site: el?.dataset.site, amount: $("#swapIn")?.value || $("#wdIn")?.value || undefined, code: $("#redeemIn")?.value || undefined });
        if (r.state) { S = fixState(Object.assign(DEF(), r.state)); save(); }
        if (r.message) toast(r.message);
        closeSheet(); render(); return;
      } catch (e) { toast(e.message || "Action failed"); return; }
    }
    switch (action) {
      case "chest": {
        const cs = chestState(); if (!cs.ready) return;
        const r = CAT.dailyChest[cs.day];
        S.ore += r.ore; S.gem += r.gem; S.chestDay = cs.day + 1 >= 7 ? 0 : cs.day + 1; S.chestAt = now() + 24 * 3600 * 1000;
        addTx("Daily Chest Day " + (cs.day + 1), `+${r.ore} ORE +${r.gem} GEM`); toast(`Claimed +${r.ore} ORE +${r.gem} GEM`); break;
      }
      case "maps": sheetMaps(); return;
      case "boost": sheetBoost(); return;
      case "hire": tab = "shop"; shopTab = "miners"; closeSheet(); break;
      case "gomap": {
        const m = mapOf(el.dataset.id);
        if (S.level < m.reqLevel) { toast("Locked"); return; }
        if (S.ore < m.costOre) { toast("Not enough ORE"); return; }
        S.ore -= m.costOre; S.mapId = m.id; toast("Travelled to " + m.name); closeSheet(); break;
      }
      case "assign": S.assigned[el.dataset.site] = el.dataset.id; toast("Miner assigned"); closeSheet(); break;
      case "buy-miner": {
        const m = CAT.miners.find(x => x.id === el.dataset.id);
        if (m.priceTon > 0 && S.ton < m.priceTon) { toast("Not enough TON — deposit first"); return; }
        S.ton -= m.priceTon; S.ownedMiners[m.id] = (S.ownedMiners[m.id] || 0) + 1;
        const freeSite = [...Array(CAT.economy.fieldsPerMine).keys()].find(i => !S.assigned[i] && S.level >= (i === 0 ? 1 : 1 + i * 2));
        if (freeSite !== undefined && !Object.values(S.assigned).includes(m.id)) S.assigned[freeSite] = m.id;
        addTx("Miner: " + m.name, `-${m.priceTon} TON`); toast(m.name + " hired!"); break;
      }
      case "buy-gear": {
        const g = CAT.gear.find(x => x.id === el.dataset.id);
        if (S.level < g.reqLevel) { toast("Requires LV " + g.reqLevel); return; }
        if (S.ton < g.priceTon) { toast("Not enough TON"); return; }
        S.ton -= g.priceTon; S.ownedGear[g.id] = 1; addTx("Gear: " + g.name, `-${g.priceTon} TON`); toast(g.name + " equipped"); break;
      }
      case "buy-boost-gem": case "buy-boost-ton": {
        const b = CAT.boosts.find(x => x.id === el.dataset.id);
        if (action.endsWith("gem")) { if (S.gem < b.priceGem) { toast("Not enough GEM"); return; } S.gem -= b.priceGem; }
        else { if (S.ton < b.priceTon) { toast("Not enough TON"); return; } S.ton -= b.priceTon; }
        S.boostUntil = now() + b.minutes * 60000; S.boostMult = b.mult; addTx("Boost: " + b.name, ""); toast(b.name + " active!"); closeSheet(); break;
      }
      case "buy-gems": {
        const p = CAT.gemPacks.find(x => x.id === el.dataset.id);
        if (S.ton < p.priceTon) { toast("Not enough TON — deposit first"); return; }
        S.ton -= p.priceTon; const g = Math.round(p.gems * (1 + p.bonusPercent / 100)); S.gem += g;
        addTx("Gem pack: " + p.label, `+${g} GEM`); toast(`+${g} GEM`); break;
      }
      case "task": {
        const t = CAT.tasks.find(x => x.id === el.dataset.id);
        if (S.totalMined < t.target) { toast(`Mine ${fmt(t.target)} ORE first (${fmt(S.totalMined)} done)`); return; }
        S.ore += t.rewardOre; S.gem += t.rewardGem; S.xp += t.rewardXp; S.claimedTasks[t.id] = 1; toast(`+${t.rewardOre} ORE`); break;
      }
      case "share": { const link = `https://t.me/${CFG.botUsername}?startapp=ref_${S.refCode || "guest"}`; window.open("https://t.me/share/url?url=" + encodeURIComponent(link), "_blank"); return; }
      case "copylink": navigator.clipboard?.writeText(el.dataset.link); toast("Copied"); return;
      case "copyaddr": navigator.clipboard?.writeText(CFG.tonDepositAddress); toast("Copied"); return;
      case "wallet": menuPage = "wallet"; break;
      case "tx": menuPage = "tx"; break;
      case "settings": menuPage = "settings"; break;
      case "about": menuPage = "about"; break;
      case "back": menuPage = null; break;
      case "exit": openSheet(`<h3>Exit app?</h3><p class="mut" style="margin:8px 0">You will return to Telegram. Your crew keeps mining in the background.</p><div class="switchrow"><button class="btn-ghost" data-act="closex">Cancel</button><button class="btn-gold" style="background:var(--red);color:#fff" data-act="exitnow">Exit</button></div>`); return;
      case "closex": closeSheet(); return;
      case "exitnow": window.Telegram?.WebApp?.close(); closeSheet(); return;
      case "swapmax": { const i = $("#swapIn"); if (i) i.value = Math.floor(S.ore); return; }
      case "swap": {
        const amt = +($("#swapIn")?.value || 0);
        if (amt < CAT.economy.minOreSwap) { toast("Minimum swap " + CAT.economy.minOreSwap + " ORE"); return; }
        if (amt > S.ore) { toast("Not enough ORE"); return; }
        S.ore -= amt; const got = amt / CAT.economy.swapOrePerTon; S.ton += got;
        addTx("Swap ORE→TON", `+${got.toFixed(4)} TON`); toast(`You received ${got.toFixed(4)} TON`); break;
      }
      case "withdraw": {
        const amt = +($("#wdIn")?.value || 0);
        if (amt <= 0 || amt > S.ton) { toast("Invalid amount"); return; }
        S.ton -= amt; addTx("Withdraw TON (pending review)", `-${amt} TON`); toast("Withdrawal requested — pending review"); break;
      }
      case "redeem": {
        const code = ($("#redeemIn")?.value || "").trim().toUpperCase();
        if (!code) return;
        if (code === "UQV-WELCOME") { S.ore += 50000; S.gem += 2; addTx("Redeem " + code, "+50K ORE +2 GEM"); toast("Code redeemed: +50K ORE +2 GEM"); }
        else toast("Invalid or expired code"); break;
      }
      case "airdrop": if (!S.airdropClaimed) { S.airdropClaimed = true; S.gem += CAT.economy.gemAirdrop; toast(`+${CAT.economy.gemAirdrop} GEM`); } break;
      case "tgl": S.settings[el.dataset.k] = !S.settings[el.dataset.k]; break;
      case "accent": S.settings.accent = el.dataset.k; document.documentElement.style.setProperty("--accent", { gold: "#f5b301", cyan: "#22d3ee", green: "#4ade80", purple: "#c084fc", red: "#fb7185" }[el.dataset.k]); break;
    }
    save(); render();
  }
  function bind(root) {
    root.querySelectorAll("[data-act]").forEach(el => el.addEventListener("click", () => act(el.dataset.act, el)));
    root.querySelectorAll("[data-shop]").forEach(el => el.addEventListener("click", () => { shopTab = el.dataset.shop; render(); }));
    root.querySelectorAll("[data-site]").forEach(el => el.addEventListener("click", () => sheetAssign(+el.dataset.site)));
  }

  // ---------- boot ----------
  renderGate();
  tryApiInit().finally(() => { authDone = true; tick(); });
  if (window.Telegram?.WebApp) { Telegram.WebApp.ready(); Telegram.WebApp.expand(); }
})();
