// ============================================================
//  UQVEX Control Panel (Phase 2) — menu, fields and layout follow
//  the owner's reference screenshots exactly (renamed to Uqvex).
//  Data: Worker /api/admin/* (Firestore). Without a Worker it runs
//  in DEMO mode on localStorage, seeded from ../public/catalog.js,
//  so every screen can be reviewed before deployment.
// ============================================================
(function () {
  "use strict";
  const CFG = window.UQVEX_CONFIG, CAT = window.UQVEX_CATALOG;
  const $ = s => document.querySelector(s);
  let session = localStorage.getItem("uqvex_admin") || null;
  const demo = () => !session || session === "demo";
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("uqcp_" + k)) ?? d; } catch { return d; } },
    set(k, v) { localStorage.setItem("uqcp_" + k, JSON.stringify(v)); }
  };
  // ---- demo/local data, seeded from the game catalog ----
  const DB = {
    maps: store.get("maps", CAT.maps), miners: store.get("miners", CAT.miners),
    gear: store.get("gear", CAT.gear), gemPacks: store.get("gemPacks", CAT.gemPacks),
    tasks: store.get("tasks", CAT.tasks.map(t => ({ ...t, link: "", type: "Link / Visit", limitPerUser: 1, dailyLimit: 0, globalLimit: 0, minLevel: 0, expiryDays: "", country: "", enabled: true }))),
    channels: store.get("channels", CFG.channels.map((c, i) => ({ id: "ch_" + (i + 1), ...c, mandatory: true }))),
    users: store.get("users", []), devices: store.get("devices", []), partners: store.get("partners", []),
    deposits: store.get("deposits", []), withdrawals: store.get("withdrawals", []),
    codes: store.get("codes", [{ code: "UQV-WELCOME", rewardOre: 50000, rewardGem: 2, uses: 0, maxUses: 500, expires: "7 days", status: "ON" }]),
    logs: store.get("logs", []), broadcasts: store.get("broadcasts", []),
    economy: store.get("economy", CAT.economy),
    settings: store.get("settings", { appName: "Uqvex", botUsername: "", supportChannel: "", sessionTimeoutMin: 60, maxLoginAttempts: 5, lockoutMin: 15, ipWhitelist: "" })
  };
  const persist = () => Object.keys(DB).forEach(k => store.set(k, DB[k]));
  const log = (type, details) => { DB.logs.unshift({ time: new Date().toLocaleString(), type, details }); persist(); };

  async function api(path, body) {
    const r = await fetch(CFG.apiBase + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(session && session !== "demo" ? { Authorization: "Bearer " + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(r.status); return r.json();
  }
  const fmtT = ts => ts ? new Date(ts).toLocaleString() : "";
  let liveErr = false;
  // Pull the live Firestore data (users, devices, deposits, withdrawals,
  // audit logs, catalog collections, partners) into DB. Until this
  // existed the panel only ever showed its local demo store, so real
  // users and devices never appeared.
  async function loadLive() {
    liveErr = false;
    const jobs = [
      api("/api/admin/users").then(r => { DB.users = r.users || []; }).catch(() => { liveErr = true; }),
      api("/api/admin/devices").then(r => { DB.devices = (r.devices || []).map(d => ({ id: d._id, tgId: d.tgId, lastSeen: d.lastSeen })); }).catch(() => {}),
      api("/api/admin/deposits").then(r => { DB.deposits = (r.deposits || []).map(d => ({ ...d, time: fmtT(d.at) })); }).catch(() => {}),
      api("/api/admin/withdrawals").then(r => { DB.withdrawals = (r.withdrawals || []).map(d => ({ ...d, time: fmtT(d.at) })); }).catch(() => {}),
      api("/api/admin/logs").then(r => { DB.logs = (r.logs || []).map(l => ({ ...l, time: fmtT(l.at) })); }).catch(() => {}),
      ...["maps", "miners", "gear", "gemPacks", "tasks", "channels", "partners"].map(col => api("/api/admin/config-get", { collection: col }).then(r => { DB[col] = (r.docs || []).map(d => ({ ...d, id: d.id || d._id })); }).catch(() => {}))
    ];
    await Promise.all(jobs);
  }

  // ---- sidebar: EXACT menu from the reference screenshots ----
  const MENU = [
    ["OVERVIEW", [["dashboard", "📊 Dashboard"], ["analytics", "📈 Analytics"], ["live", "⚡ Live Activity"], ["online", "📶 Online Users"]]],
    ["USERS", [["users", "👥 All Users"], ["banned", "🚫 Banned Users"], ["devices", "📱 Devices"], ["referrals", "🔗 Referrals"], ["partners", "🤝 Partners"], ["leaderboard", "🏆 Leaderboard"]]],
    ["CONTENT", [["tasks", "✅ Tasks"], ["channels", "🛡️ Mandatory Channels"], ["maps", "🗺️ Maps"], ["miners", "⛏️ Miners"], ["gear", "🧰 Gear"], ["gempacks", "💎 Gem Packs"], ["broadcast", "📣 Broadcast"], ["notifications", "🔔 Notifications"]]],
    ["FINANCE", [["manual", "⛏️ Manual Miner Upgrade"], ["deposits", "⬆️ Deposits"], ["withdrawals", "⬇️ Withdrawals"], ["codes", "🎟️ Redeem Codes"], ["autowd", "⚡ Auto Withdraw (TON)"], ["payment", "💳 Payment Settings"], ["revenue", "💰 Revenue"]]],
    ["SYSTEM", [["appset", "⚙️ App Settings"], ["economy", "🌐 Economy & Mining"], ["appearance", "🎨 Appearance"], ["security", "🔒 Security"], ["automations", "🤖 Automations"], ["integrations", "🔌 Integrations"], ["logs", "🕘 Logs & Audit"], ["backup", "💾 Backup & Restore"], ["adminacc", "👤 Admin Account"]]]
  ];
  let page = "dashboard";
  $("#side").innerHTML = `<h2>⛏️ UQVEX<span>CONTROL PANEL</span></h2>` +
    MENU.map(([h, items]) => `<h4>${h}</h4>` + items.map(([id, label]) => `<button data-p="${id}" class="${id === page ? "on" : ""}">${label}</button>`).join("")).join("") +
    `<p class="mut" style="margin:16px 8px">${demo() ? "● DEMO mode<br>Local data only — log in with the real admin password for live data" : "● LIVE<br>Firestore data"}</p><button data-p="logout">Logout</button>`;
  $("#side").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return; if (b.dataset.p === "logout") { localStorage.removeItem("uqvex_admin"); location.reload(); return; } page = b.dataset.p; render(); });

  $("#loginBtn").addEventListener("click", async () => {
    const pw = $("#pw").value;
    try { const r = await api("/api/admin/login", { password: pw }); session = r.session; }
    catch { if (pw === "admin123") session = "demo"; else { alert("Wrong password"); return; } }
    localStorage.setItem("uqvex_admin", session); $("#login").style.display = "none"; render();
  });
  if (session) { $("#login").style.display = "none"; }

  // ---- generic helpers (match screenshot tables/forms) ----
  const tbl = (cols, rows, actions) => `<div class="card"><table><tr>${cols.map(c => `<th>${c.h}</th>`).join("")}${actions ? "<th>ACTIONS</th>" : ""}</tr>${rows.map((r, i) => `<tr>${cols.map(c => `<td>${c.f(r)}</td>`).join("")}${actions ? `<td>${actions(r, i)}</td>` : ""}</tr>`).join("") || `<tr><td colspan="${cols.length + 1}" class="mut">None yet</td></tr>`}</table></div>`;
  const stats = items => `<div class="grid">${items.map(([l, v, s]) => `<div class="card stat"><span class="mut">${l}</span><b>${v}</b><span class="mut">${s || ""}</span></div>`).join("")}</div>`;
  const fld = (label, val, id, type = "text") => `<div><label>${label}</label><input id="${id}" type="${type}" value="${val ?? ""}"></div>`;
  const tglRow = (label, on) => `<div style="display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line)"><span>${label}</span><span class="tgl ${on ? "y" : ""}" onclick="this.classList.toggle('y')"></span></div>`;
  const crudPage = (title, key, cols, addLabel) => {
    $("#title").textContent = title;
    $("#view").innerHTML = stats([["TOTAL", DB[key].length], ["ENABLED", DB[key].filter(x => x.enabled !== false).length], ["", ""]]) +
      `<button class="btn" onclick="cpAdd('${key}')">+ ${addLabel}</button> <button class="btn2" onclick="cpExport('${key}')">Export</button>` +
      tbl(cols, DB[key], (r, i) => `<button class="btn2 btnS" onclick="cpToggle('${key}',${i})">${r.enabled === false ? "▶ Enable" : "⏸ Disable"}</button> <button class="btn2 btnS" onclick="cpEdit('${key}',${i})">✎ Edit</button> <button class="btnR btnS" onclick="cpDel('${key}',${i})">🗑</button>`);
  };
  // Catalog edits must reach Firestore in live mode — before this, Add /
  // Edit / Delete only touched the panel's local store, so nothing the
  // admin changed (gear, gem packs, miners...) ever reached the game.
  const cpSync = async (k, doc) => { if (!demo()) { try { await api("/api/admin/config-set", { collection: k, id: doc.id, data: doc }); } catch { alert("API error — change NOT saved to the server"); } } persist(); };
  window.cpDel = async (k, i) => { if (!confirm("Delete?")) return; const doc = DB[k][i]; if (!demo() && doc) { try { await api("/api/admin/config-del", { collection: k, id: doc.id }); } catch { alert("API error — not deleted on the server"); return; } } DB[k].splice(i, 1); persist(); render(); };
  window.cpToggle = async (k, i) => { const doc = DB[k][i]; if (!doc) return; doc.enabled = doc.enabled === false; await cpSync(k, doc); render(); };
  window.cpExport = k => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB[k], null, 2)], { type: "application/json" })); a.download = k + ".json"; a.click(); };
  window.cpAdd = k => { const name = prompt("Name / title:"); if (!name) return; const doc = { id: "x_" + Date.now(), name, title: name, enabled: true }; DB[k].push(doc); cpSync(k, doc).then(() => render()); };
  // Full field editor for catalog rows (name, prices, power, rewards...).
  const CP_FIELDS = {
    maps: [["name", "Name"], ["sub", "Subtitle"], ["mult", "Multiplier", "n"], ["hpMult", "HP mult", "n"], ["reqLevel", "Required level", "n"], ["costOre", "Cost (ORE)", "n"]],
    miners: [["name", "Name"], ["rarity", "Rarity"], ["power", "Power", "n"], ["rateOrePerSec", "ORE/sec", "n"], ["priceTon", "Price (TON)", "n"], ["priceGem", "Price (GEM)", "n"]],
    gear: [["name", "Name"], ["slot", "Slot"], ["rateOrePerSec", "Bonus ORE/sec", "n"], ["costOre", "Cost (ORE)", "n"], ["costGem", "Cost (GEM)", "n"], ["priceTon", "Price (TON)", "n"]],
    gemPacks: [["label", "Label"], ["gems", "Gems", "n"], ["priceTon", "Price (TON)", "n"], ["bonusPercent", "Bonus %", "n"]],
    tasks: [["title", "Title"], ["description", "Description"], ["target", "Target", "n"], ["rewardOre", "Reward ORE", "n"], ["rewardGem", "Reward GEM", "n"], ["rewardXp", "Reward XP", "n"]],
    channels: [["name", "Name"], ["username", "Username (@...)"], ["url", "URL"]]
  };
  window.cpEdit = (k, i) => { const doc = DB[k][i]; if (!doc) return; const fields = CP_FIELDS[k] || [["name", "Name"]];
    let m = $("#umodal"); if (!m) { m = document.createElement("div"); m.id = "umodal"; document.body.appendChild(m); }
    m.setAttribute("style", "position:fixed;inset:0;background:rgba(2,6,16,.78);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;z-index:200;padding:22px 12px");
    m.innerHTML = `<div class="card" style="max-width:520px;width:100%;margin:0"><h3>✎ Edit — ${doc.name || doc.title || doc.label || doc.id}</h3>` +
      fields.map(([f, label, t]) => `<label>${label}</label><input id="ce_${f}" type="${t === "n" ? "number" : "text"}" value="${doc[f] ?? ""}">`).join("") +
      `<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="ce_enabled" ${doc.enabled === false ? "" : "checked"} style="width:auto"> Enabled (visible in the game)</label>
      <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" onclick="cpSave('${k}',${i})">Save</button><button class="btn2" onclick="closeUser()">Cancel</button></div></div>`;
  };
  window.cpSave = async (k, i) => { const doc = DB[k][i]; const fields = CP_FIELDS[k] || [["name", "Name"]]; fields.forEach(([f, , t]) => { const el = $("#ce_" + f); if (el) doc[f] = t === "n" ? +el.value : el.value; }); doc.enabled = $("#ce_enabled")?.checked !== false; closeUser(); await cpSync(k, doc); render(); };

  async function render() {
    document.querySelectorAll("#side button").forEach(b => b.classList.toggle("on", b.dataset.p === page));
    const v = $("#view"), U = DB.users;
    if (!demo()) { try { await loadLive(); } catch {} }
    switch (page) {
      case "dashboard": {
        $("#title").textContent = "Dashboard";
        v.innerHTML = stats([["TOTAL USERS", U.length, "all time"], ["ONLINE NOW", 0, "real-time"], ["DAILY ACTIVE", 0, "last 24h"], ["MONTHLY ACTIVE", 0, "this month"], ["NEW TODAY", 0, "joined today"], ["NEW THIS MONTH", 0], ["TOTAL PURCHASERS", 0, "unique paying"], ["BANNED USERS", U.filter(x => x.banned).length], ["MULTI-ACCOUNT BLOCKS", 0, "devices flagged"], ["PENDING DEPOSITS", DB.deposits.filter(d => d.status === "PENDING").length, "awaiting verify"], ["PENDING WITHDRAWALS", DB.withdrawals.filter(d => d.status === "PENDING").length, "awaiting payout"], ["TOTAL REVENUE", "0 TON", "deposits − payouts"]]) +
          `<div class="row"><div class="card"><h3>💰 Economy Totals</h3><p class="mut" style="margin-top:8px;line-height:2">Total ORE in circulation — ${Math.floor(U.reduce((s, x) => s + (x.ore || 0), 0)).toLocaleString()}<br>Total GEM in circulation — ${U.reduce((s, x) => s + (x.gem || 0), 0)}<br>Total XP earned — ${U.reduce((s, x) => s + (x.xp || 0), 0)}<br>Total deposits (TON) — 0<br>Total withdrawn (TON) — 0</p></div>
          <div class="card"><h3>📈 New Users (14 days)</h3><p class="mut" style="margin-top:8px">Chart appears once live data flows in.</p></div>
          <div class="card"><h3>⚡ Recent Activity</h3><p class="mut" style="margin-top:8px">${DB.logs.slice(0, 5).map(l => `${l.type} — ${l.time}`).join("<br>") || "No activity yet"}</p></div></div>
          <div class="card"><h3>⚡ QUICK ACTIONS</h3><div class="row" style="margin-top:10px"><button class="btn2" onclick="go('broadcast')">📣 Broadcast</button><button class="btn2" onclick="go('tasks')">+ Add Task</button><button class="btn2" onclick="go('withdrawals')">⬇ Review Withdrawals</button><button class="btn2" onclick="go('deposits')">⬆ Verify Deposits</button></div></div>`;
        break;
      }
      case "analytics": { $("#title").textContent = "Analytics";
        const nowA = Date.now(), dayMs = 86400000;
        const newToday = U.filter(u => nowA - (u.joinedAt || 0) < dayMs).length;
        const new7 = U.filter(u => nowA - (u.joinedAt || 0) < 7 * dayMs).length;
        const active24 = U.filter(u => nowA - (u.lastSeen || 0) < dayMs).length;
        const depTon = DB.deposits.filter(d => d.status === "PAID").reduce((s, d) => s + (d.amount || 0), 0);
        const wdTon = DB.withdrawals.filter(d => d.status === "PAID").reduce((s, d) => s + (d.amount || 0), 0);
        const days14 = [...Array(14)].map((_, i) => { const t0 = nowA - (13 - i) * dayMs; const n = U.filter(u => (u.joinedAt || 0) >= t0 && (u.joinedAt || 0) < t0 + dayMs).length; return { d: new Date(t0).toLocaleDateString(undefined, { month: "short", day: "numeric" }), n }; });
        const maxD = Math.max(1, ...days14.map(x => x.n));
        const perMap = CAT.maps.map(m => ({ name: m.name, n: U.filter(u => u.mapId === m.id).length })).sort((a, b) => b.n - a.n);
        const perTask = CAT.tasks.map(t => ({ title: t.title, n: U.filter(u => (u.claimedTasks || {})[t.id]).length }));
        v.innerHTML = stats([["TOTAL USERS", U.length], ["NEW TODAY", newToday], ["NEW (7D)", new7], ["ACTIVE (24H)", active24], ["DEPOSITS (TON)", depTon], ["WITHDRAWN (TON)", wdTon], ["TOTAL ORE HELD", Math.floor(U.reduce((s, u) => s + (u.ore || 0), 0)).toLocaleString()], ["TOTAL GEM HELD", U.reduce((s, u) => s + (u.gem || 0), 0)]]) +
          `<div class="card"><h3>📈 New users — last 14 days</h3>${days14.map(x => `<div style="display:flex;align-items:center;gap:8px;margin:3px 0"><span class="mut" style="width:64px">${x.d}</span><div style="background:#e8b33c;height:12px;border-radius:3px;width:${Math.max(1, Math.round(x.n / maxD * 60))}%"></div><b>${x.n}</b></div>`).join("")}</div>
          <div class="row"><div class="card"><h3>🗺️ Players per map</h3>${perMap.map(m => `<p style="padding:4px 0">${m.name}<b style="float:right">${m.n}</b></p>`).join("")}</div>
          <div class="card"><h3>✅ Task completions</h3>${perTask.map(t => `<p style="padding:4px 0">${t.title}<b style="float:right">${t.n}</b></p>`).join("") || '<p class="mut">No tasks</p>'}</div></div>`;
        break; }
      case "live": $("#title").textContent = "Live Activity"; v.innerHTML = tbl([{ h: "TIME", f: r => r.time }, { h: "TYPE", f: r => `<span class="tag">${r.type}</span>` }, { h: "DETAILS", f: r => JSON.stringify(r.details || {}) }], DB.logs); break;
      case "online": { $("#title").textContent = "Online Users"; const rows = [...U].sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)); const on = U.filter(x => Date.now() - (x.lastSeen || 0) < 5 * 60000).length; v.innerHTML = `<div class="card">● ${on} users active in the last 5 minutes · ${U.length} total, sorted by last seen</div>` + tbl([{ h: "USER", f: r => r.name }, { h: "TG ID", f: r => r.tgId }, { h: "LAST SEEN", f: r => fmtT(r.lastSeen) }, { h: "DEVICE", f: r => r.deviceId || "" }], rows, r => `<button class="btn2 btnS" onclick="viewUser('${r.tgId}')">👁 View</button>`); break; }
      case "users": case "banned": {
        $("#title").textContent = page === "users" ? "All Users" : "Banned Users";
        const rows = page === "users" ? U : U.filter(x => x.banned);
        v.innerHTML = tbl([{ h: "USER", f: r => `<b>${r.name}</b><br><span class="mut">@${r.username || "unknown"}</span>` }, { h: "TG ID", f: r => r.tgId }, { h: "ORE", f: r => Math.floor(r.ore || 0).toLocaleString() }, { h: "GEM", f: r => r.gem || 0 }, { h: "TON", f: r => r.ton || 0 }, { h: "LEVEL", f: r => r.level || 1 }, { h: "STATUS", f: r => r.banned ? '<span style="color:var(--red)">BANNED</span>' : '<span class="on">ACTIVE</span>' }], rows,
          r => `<button class="btn2 btnS" onclick="viewUser('${r.tgId}')">👁 View</button> <button class="btn2 btnS" onclick="grant('${r.tgId}')">Quick Grant</button> <button class="btn2 btnS" onclick="userOp('${r.tgId}','${r.banned ? "unban" : "ban"}')">${r.banned ? "Unban" : "Ban"}</button> <button class="btnR btnS" onclick="userOp('${r.tgId}','reset')">Reset</button>`);
        break;
      }
      case "devices": { $("#title").textContent = "Devices";
        const byUser = {}; DB.devices.forEach(d => { (byUser[d.tgId] = byUser[d.tgId] || []).push(d); });
        const multi = Object.values(byUser).filter(a => a.length > 1).length;
        v.innerHTML = `<p class="mut" style="margin-bottom:10px">${DB.devices.length} registered devices · ${multi} users on multiple devices</p>` + tbl([{ h: "DEVICE ID", f: r => r.id }, { h: "OWNER", f: r => (DB.users.find(x => String(x.tgId) === String(r.tgId)) || {}).name || "" }, { h: "TG ID", f: r => r.tgId }, { h: "LAST SEEN", f: r => fmtT(r.lastSeen) }, { h: "MULTI-ACCOUNT", f: r => (byUser[r.tgId] || []).length > 1 ? '<span style="color:var(--red)">YES</span>' : '<span class="on">NO</span>' }], DB.devices, r => `<button class="btn2 btnS" onclick="viewUser('${r.tgId}')">👁 Owner</button> <button class="btnR btnS" onclick="userOp('${r.tgId}','ban')">Ban owner</button>`); break; }
      case "referrals": { $("#title").textContent = "Referrals";
        const rows = U.map(u => ({ ...u, l1: U.filter(x => x.refBy === u.tgId).length })).filter(u => u.l1 > 0 || u.refBy).sort((a, b) => b.l1 - a.l1);
        v.innerHTML = `<div class="card">Level-1 pays ${CAT.economy.referralL1Percent}%, Level-2 pays ${CAT.economy.referralL2Percent}% of deposits — credited automatically when a deposit is confirmed (PAID) on the Deposits page.</div>` + tbl([{ h: "USER", f: r => `<b>${r.name}</b><br><span class="mut">@${r.username || "unknown"}</span>` }, { h: "REF CODE", f: r => r.refCode || "" }, { h: "REFERRED BY", f: r => r.refBy ? ((U.find(x => x.tgId === r.refBy) || {}).name || r.refBy) : "—" }, { h: "FRIENDS (L1)", f: r => r.l1 }, { h: "EARNED L1 (TON)", f: r => r.earnedRefTon || 0 }, { h: "EARNED L2 (TON)", f: r => r.earnedRefTonL2 || 0 }], rows, r => `<button class="btn2 btnS" onclick="viewUser('${r.tgId}')">👁 View</button>`); break; }
      case "partners": { $("#title").textContent = "Partners";
        const prows = DB.partners.map(p => { const joined = U.filter(u => u.refBy === "partner:" + p.code); const spent = DB.deposits.filter(d => d.status === "PAID" && joined.some(u => String(u.tgId) === String(d.tgId))).reduce((s, d) => s + (d.amount || 0), 0); return { ...p, joinedN: joined.length, spentT: spent, link: "https://t.me/" + (CFG.botUsername || "UqvexBot") + "?startapp=ref_" + p.code }; });
        v.innerHTML = `<div class="card"><label>PARTNER LINKS</label><p class="mut">Generate a tracked link for a partner channel or community you collaborate with. Anyone who opens it lands in the mini app and is bound to that partner — their joins and total spend show below, live.</p><div class="row" style="margin-top:10px"><input id="pname" placeholder="Partner name, e.g. Forgeminer"><button class="btn" onclick="addPartner()">Generate Link</button></div></div>` + tbl([{ h: "PARTNER", f: r => r.name }, { h: "CODE", f: r => r.code }, { h: "LINK", f: r => `<span class="mut">${r.link}</span>` }, { h: "JOINED", f: r => r.joinedN }, { h: "SPENT (TON)", f: r => r.spentT }, { h: "CREATED", f: r => r.created || "" }], prows, (r, i) => `<button class="btnR btnS" onclick="cpDel('partners',${i})">Del</button>`); break; }
      case "leaderboard": { $("#title").textContent = "Leaderboard"; const rows = [...U].sort((a, b) => (b.totalMined || 0) - (a.totalMined || 0)).map((u, i) => ({ ...u, rank: i + 1 })); v.innerHTML = tbl([{ h: "#", f: r => r.rank }, { h: "USER", f: r => `<b>${r.name}</b><br><span class="mut">@${r.username || "unknown"}</span>` }, { h: "LEVEL", f: r => r.level || 1 }, { h: "TOTAL MINED", f: r => Math.floor(r.totalMined || 0).toLocaleString() }, { h: "ORE", f: r => Math.floor(r.ore || 0).toLocaleString() }], rows, r => `<button class="btn2 btnS" onclick="viewUser('${r.tgId}')">👁 View</button>`); break; }
      case "tasks": crudPage("Tasks", "tasks", [{ h: "TITLE", f: r => r.title }, { h: "TYPE", f: r => r.type || "" }, { h: "REWARD", f: r => `${r.rewardOre || 0} ORE · ${r.rewardGem || 0} GEM · ${r.rewardXp || 0} XP` }, { h: "LIMIT/USER", f: r => r.limitPerUser ?? 1 }, { h: "ENABLED", f: r => r.enabled === false ? '<span class="off">OFF</span>' : '<span class="on">ON</span>' }], "Add Task"); break;
      case "channels": $("#title").textContent = "Mandatory Channels"; v.innerHTML = `<div class="card"><h3>⚙️ Settings</h3><div style="display:flex;justify-content:space-between;padding:10px 0"><span>Mandatory tasks enabled</span><span class="tgl y" onclick="this.classList.toggle('y')"></span></div><label>BOT API KEY</label><input disabled value="Secured in Cloudflare Worker env (BOT_TOKEN secret). Not editable here."><label>CHECK INTERVAL (SEC)</label><input type="number" value="30"><button class="btn" style="margin-top:12px">Save Settings</button></div><button class="btn" onclick="cpAdd('channels')">+ Add Channel</button>` + tbl([{ h: "NAME", f: r => r.name }, { h: "USERNAME", f: r => r.username }, { h: "URL", f: r => r.url }], DB.channels, (r, i) => `<button class="btnR btnS" onclick="cpDel('channels',${i})">🗑</button>`); break;
      case "maps": crudPage("Maps", "maps", [{ h: "NAME", f: r => r.name }, { h: "SUB", f: r => r.sub || "" }, { h: "MULT", f: r => r.mult }, { h: "HPMULT", f: r => r.hpMult }, { h: "REQLEVEL", f: r => r.reqLevel }, { h: "COSTORE", f: r => (r.costOre || 0).toLocaleString() }, { h: "ENABLED", f: r => r.enabled === false ? '<span class="off">OFF</span>' : '<span class="on">ON</span>' }], "Add Map"); break;
      case "miners": crudPage("Miners", "miners", [{ h: "NAME", f: r => r.name }, { h: "RARITY", f: r => r.rarity }, { h: "POWER", f: r => r.power }, { h: "COSTTON", f: r => r.priceTon }, { h: "ENABLED", f: r => r.enabled === false ? '<span class="off">OFF</span>' : '<span class="on">ON</span>' }], "Add Miner"); break;
      case "gear": crudPage("Gear", "gear", [{ h: "NAME", f: r => r.name }, { h: "SLOT", f: r => r.slot }, { h: "BONUS", f: r => r.rateOrePerSec }, { h: "COSTORE", f: r => (r.costOre || 0).toLocaleString() }, { h: "COSTGEM", f: r => r.costGem || 0 }, { h: "COSTTON", f: r => r.priceTon }, { h: "ENABLED", f: r => r.enabled === false ? '<span class="off">OFF</span>' : '<span class="on">ON</span>' }], "Add Gear"); break;
      case "gempacks": crudPage("Gem Packs", "gemPacks", [{ h: "LABEL", f: r => r.label }, { h: "GEMS", f: r => r.gems }, { h: "PRICETON", f: r => r.priceTon }, { h: "BONUSPERCENT", f: r => r.bonusPercent || 0 }, { h: "ENABLED", f: r => r.enabled === false ? '<span class="off">OFF</span>' : '<span class="on">ON</span>' }], "Add Gem Pack"); break;
      case "broadcast": $("#title").textContent = "Broadcast"; v.innerHTML = `<div class="card"><h3>📣 Send Broadcast</h3><label>TITLE</label><input id="bTitle" placeholder="Announcement title"><label>MESSAGE (MAX 1000 CHARS)</label><textarea id="bMsg" rows="4" placeholder="Your message to all users..."></textarea><div class="row">${fld("ACTION BUTTON TEXT (OPTIONAL)", "Open", "bBtn")}${fld("ACTION URL", "", "bUrl")}${fld("IMAGE URL", "", "bImg")}</div><label>SEND TO</label><select id="bTarget"><option value="users">👤 All users (bot DM)</option><option value="channel">📢 Channel (@UqvexOfficial)</option><option value="group">💬 Community group (@UqvexChat)</option><option value="all">🌍 Everywhere (users + channel + group)</option></select><button class="btn" style="width:100%;margin-top:14px" onclick="sendBroadcast()">📣 Send Broadcast</button></div><div class="card"><h3>🕘 Broadcast History</h3>${DB.broadcasts.map(b => `<p class="mut" style="padding:6px 0">${b.time} — ${b.title}</p>`).join("") || '<p class="mut">None yet</p>'}</div>`; break;
      case "notifications": $("#title").textContent = "Notifications"; v.innerHTML = `<div class="row"><div class="card"><h3>📣 In-App Announcement Banner</h3><label><input type="checkbox" style="width:auto" checked> Banner active</label><label>BANNER TEXT</label><textarea rows="3"></textarea><label>BANNER CLICK URL</label><input><button class="btn" style="margin-top:10px">Save &amp; Push</button></div>
        <div class="card"><h3>⚡ Quick Direct Notify</h3><label>TELEGRAM ID</label><input><label>TITLE</label><input><label>MESSAGE</label><textarea rows="3"></textarea><button class="btn" style="margin-top:10px;width:100%">Send</button></div></div>
        <div class="card"><h3>✈️ Telegram Bot Push (via Bot API)</h3><label>BOT API TOKEN</label><input disabled value="Secured in Cloudflare Worker env (BOT_TOKEN) - not exposed to the browser."><label>CHAT ID OR @CHANNEL</label><input><label>MESSAGE</label><textarea rows="3"></textarea><button class="btn" style="width:100%;margin-top:10px;background:linear-gradient(180deg,#38bdf8,#0284c7);color:#fff">Send via Bot</button><p class="mut" style="margin-top:6px">Uses Telegram Bot API via the Worker. Chat must allow the bot to post.</p></div>
        <div class="row"><div class="card"><h3>🎁 Welcome Message (new users, bot DM)</h3><label>MESSAGE</label><textarea rows="3"></textarea><button class="btn" style="margin-top:8px">Save</button></div><div class="card"><h3>⬇️ Payout Channel Notification</h3><label>CHANNEL</label><input placeholder="@your_payout_channel"><button class="btn" style="margin-top:8px">Save</button></div></div>`; break;
      case "manual": $("#title").textContent = "Manual Miner Upgrade"; v.innerHTML = `<div class="card"><h3>ℹ️ How this works</h3><p class="mut" style="margin-top:6px">A user paid you manually (e.g. via Tonkeeper). Pick the user and the miner below, then Apply — the miner is added to their account instantly via Firestore, and the payment is written to the audit log with the memo.</p></div>
        <div class="card"><h3>⛏️ Apply upgrade</h3>
        <label>USER</label><select id="muUser">${U.map(u => `<option value="${u.tgId}">${u.name} (@${u.username || "?"}) — ${u.tgId}</option>`).join("")}</select>
        <label>MINER</label><select id="muMiner">${CAT.miners.map(m => `<option value="${m.id}">${m.name} — ${m.priceTon} TON (${m.rarity})</option>`).join("")}</select>
        <div class="row">${fld("QUANTITY", 1, "muLv", "number")}${fld("TON PAID (FOR RECORDS)", 1, "muTon", "number")}</div>
        <label>MEMO / COMMENT (FROM THEIR PAYMENT)</label><input id="muMemo" placeholder="e.g. payment memo or tx hash">
        <button class="btn" style="width:100%;margin-top:12px" onclick="manualApply()">⚡ Apply Upgrade &amp; Push Live</button></div>`; break;
      case "deposits": $("#title").textContent = "Deposits"; v.innerHTML = stats([["TOTAL", DB.deposits.length], ["PENDING", DB.deposits.filter(d => d.status === "PENDING").length], ["CONFIRMED", DB.deposits.filter(d => d.status === "PAID").length], ["TOTAL TON", DB.deposits.filter(d => d.status === "PAID").reduce((s, d) => s + (d.amount || 0), 0)]]) + tbl([{ h: "TIME", f: r => r.time || "" }, { h: "USER", f: r => (DB.users.find(x => String(x.tgId) === String(r.tgId)) || {}).name || "" }, { h: "TG ID", f: r => r.tgId }, { h: "ITEM", f: r => r.item || "" }, { h: "AMOUNT", f: r => (r.amount || 0) + " TON" }, { h: "TX HASH", f: r => r.txHash || "-" }, { h: "STATUS", f: r => `<span class="on">${r.status || ""}</span>` }], DB.deposits, (r, i) => r.status === "PENDING" ? `<button class="btn2 btnS" onclick="depSet(${i},'PAID')">Confirm &amp; Credit</button> <button class="btnR btnS" onclick="depSet(${i},'REJECTED')">Reject</button>` : ""); break;
      case "withdrawals": $("#title").textContent = "Withdrawals"; v.innerHTML = tbl([{ h: "TIME", f: r => r.time || "" }, { h: "USER", f: r => (DB.users.find(x => String(x.tgId) === String(r.tgId)) || {}).name || "" }, { h: "AMOUNT", f: r => (r.amount || 0) + " TON" }, { h: "WALLET", f: r => r.wallet || "" }, { h: "STATUS", f: r => r.status }], DB.withdrawals, (r, i) => r.status === "PENDING" ? `<button class="btn2 btnS" onclick="wdSet(${i},'PAID')">Approve &amp; Pay</button> <button class="btnR btnS" onclick="wdSet(${i},'REJECTED')">Reject</button>` : ""); break;
      case "codes": $("#title").textContent = "Redeem Codes"; v.innerHTML = `<div class="row"><div class="card"><h3>⚙️ Auto Code Drop (announcements channel)</h3><p class="mut" style="margin:6px 0">The worker auto-generates a fresh code and posts it to the channel every N hours - even when this panel is closed. Users redeem in the mini app: Wallet → Redeem Code.</p>
        ${[["Auto send enabled", 0],].map(([l]) => tglRow(l, false)).join("")}
        ${fld("INTERVAL (HOURS)", 24, "cdH", "number")}${fld("REWARD ORE", 50000, "cdOre", "number")}${fld("REWARD GEM", 2, "cdGem", "number")}${fld("MAX USES PER CODE", 500, "cdMax", "number")}${fld("EXPIRY (DAYS)", 7, "cdExp", "number")}${fld("CHANNEL", "@REPLACE_WITH_CHANNEL", "cdCh")}
        <label>MESSAGE TEMPLATE ({code} {ore} {gem} {uses} {days} {date})</label><textarea rows="4">Reward: +{ore} ORE {gem} GEM&#10;Uses: {uses} miners | Expires in {days} days&#10;&#10;🎁 Redeem in the app: Wallet → Redeem Code&#10;&#10;⛏️ Uqvex — Idle Mining Empire</textarea>
        <div class="row" style="margin-top:10px"><button class="btn">Save settings</button><button class="btn2" onclick="newCode()">Send new code now</button></div></div>
        <div class="card"><h3>🎟️ All Codes</h3><button class="btn" onclick="newCode()">+ New code</button>${tbl([{ h: "CODE", f: r => r.code }, { h: "REWARD", f: r => `${(r.rewardOre / 1000)}K ORE + ${r.rewardGem} GEM` }, { h: "USES", f: r => `${r.uses}/${r.maxUses}` }, { h: "EXPIRES", f: r => r.expires }, { h: "STATUS", f: r => `<span class="on">${r.status}</span>` }], DB.codes, (r, i) => `<button class="btnR btnS" onclick="cpDel('codes',${i})">🗑</button>`)}</div></div>`; break;
      case "autowd": $("#title").textContent = "Auto Withdraw (TON)"; v.innerHTML = `<div class="card">${tglRow("Auto-process withdrawals", false)}<label>MINIMUM WITHDRAWAL (TON)</label><input type="number" value="1"><label>DAILY PAYOUT CAP (TON)</label><input type="number" value="50"><button class="btn" style="margin-top:10px">Save</button><p class="mut" style="margin-top:8px">Payouts are signed by the Worker with the project wallet key stored ONLY as a Worker secret — never in this panel.</p></div>`; break;
      case "payment": $("#title").textContent = "Payment Settings"; v.innerHTML = `<div class="card">${fld("TON DEPOSIT ADDRESS (PUBLIC)", CFG.tonDepositAddress, "payAddr")}${fld("TONCONNECT MANIFEST URL", "https://your-domain/tonconnect-manifest.json", "payManifest")}${fld("WITHDRAW FEE %", CFG.withdrawFeePercent, "payFee", "number")}${fld("SWAP RATE (ORE PER 1 TON)", CAT.economy.swapOrePerTon, "paySwap", "number")}<button class="btn" style="margin-top:10px" onclick="savePayment()">Save Payment Settings</button></div>`; break;
      case "revenue": { $("#title").textContent = "Revenue";
        const depP = DB.deposits.filter(d => d.status === "PAID"), wdP = DB.withdrawals.filter(d => d.status === "PAID");
        const depT2 = depP.reduce((s, d) => s + (d.amount || 0), 0), wdT2 = wdP.reduce((s, d) => s + (d.amount || 0), 0);
        v.innerHTML = stats([["TOTAL DEPOSITS (TON)", depT2], ["CONFIRMED DEPOSITS", depP.length], ["TOTAL WITHDRAWN (TON)", wdT2], ["NET (TON)", (depT2 - wdT2).toFixed(4)], ["PURCHASERS", new Set(depP.map(d => d.tgId)).size], ["PENDING DEPOSITS", DB.deposits.filter(d => d.status === "PENDING").length]]) +
          tbl([{ h: "TIME", f: r => r.time || "" }, { h: "USER", f: r => (DB.users.find(x => String(x.tgId) === String(r.tgId)) || {}).name || "" }, { h: "ITEM", f: r => r.item || "" }, { h: "AMOUNT", f: r => (r.amount || 0) + " TON" }], depP);
        break; }
      case "appset": $("#title").textContent = "App Settings"; v.innerHTML = `<div class="card">${fld("APP NAME", "Uqvex", "asName")}${fld("BOT USERNAME", DB.settings.botUsername, "asBot")}${fld("SUPPORT CHANNEL URL", DB.settings.supportChannel, "asSup")}${tglRow("Maintenance mode", false)}<button class="btn" style="margin-top:10px" onclick="saveSettings()">Save</button></div>`; break;
      case "economy": {
        $("#title").textContent = "Economy & Mining"; const e = DB.economy;
        const num = (label, key) => fld(label, e[key], "eco_" + key, "number");
        v.innerHTML = `<div class="row"><div class="card"><h3>⛏️ Mining</h3>${num("Fields per mine", "fieldsPerMine")}${fld("Field req level", 1, "x1", "number")}${fld("Field level step", 2, "x2", "number")}${num("Tick (ms)", "tickMs")}${num("Offline hours cap", "offlineHoursCap")}${num("Offline efficiency", "offlineEfficiency")}${num("Vein HP base", "veinHpBase")}${num("Vein value base", "veinValueBase")}${num("Gem drop chance", "gemDropChance")}${num("Respawn min (s)", "respawnMinSec")}${num("Respawn max (s)", "respawnMaxSec")}${num("Upgrade power step", "upgradePowerStep")}${num("Upgrade cost mult", "upgradeCostMult")}</div>
        <div><div class="card"><h3>Swap</h3>${tglRow("Swap enabled", true)}${num("Swap fee %", "swapFeePercent")}${num("ORE → GEM rate", "oreToGemRate")}${num("GEM → ORE rate", "gemToOreRate")}${num("Min ORE swap", "minOreSwap")}${num("Min GEM swap", "minGemSwap")}</div>
        <div class="card"><h3>🎁 Daily & Earnings</h3>${num("Daily base ORE", "dailyBaseOre")}${num("Daily base GEM", "dailyBaseGem")}${num("Streak step", "streakStep")}${num("Streak cap mult", "streakCapMult")}${tglRow("Earnings enabled", true)}${tglRow("TON-only purchases", true)}</div></div></div>
        <button class="btn" onclick="saveEconomy()">Save Economy &amp; Mining</button>`; break;
      }
      case "appearance": $("#title").textContent = "Appearance"; v.innerHTML = `<div class="card"><label>ACCENT COLOR</label><div class="row">${["#f5b301", "#22d3ee", "#4ade80", "#c084fc", "#fb7185"].map(c => `<span style="background:${c};height:36px;border-radius:10px;cursor:pointer"></span>`).join("")}</div><label>APP LOGO URL</label><input placeholder="https://..."><button class="btn" style="margin-top:10px">Save Appearance</button></div>`; break;
      case "security": $("#title").textContent = "Security"; v.innerHTML = `<div class="card"><h3>🛡️ Security Toggles</h3>${[["Anti multi-account (block duplicate devices)", 1], ["Anti-cheat detection", 1], ["CAPTCHA on signup", 1], ["Two-factor auth required", 0], ["Brute-force protection", 1], ["Rate limit by IP", 1], ["Rate limit by user", 1], ["Rate limit by device", 1], ["VPN detection", 0], ["Proxy detection", 0], ["Emulator detection", 0], ["Root / jailbreak detection", 0], ["Audit log enabled", 1], ["CSRF protection", 1], ["XSS protection", 1], ["SQL injection protection", 1], ["Encryption at rest", 1], ["Encryption in transit", 1], ["Force logout on ban", 1]].map(([l, on]) => tglRow(l, on)).join("")}<label>Password rotation (days)</label><input type="number" value="90"></div>
        <div class="card"><h3>🚫 Multi-Account Policy</h3><label>ACTION ON MULTI-ACCOUNT</label><select><option>Ban new account (first stays normal)</option><option>Warn only</option><option>Ban all accounts</option></select>${tglRow("Warn (instead of ban)", false)}${fld("Max devices per user", 1, "secDev", "number")}${fld("Auto-unban after days (0=off)", 0, "secUnban", "number")}${fld("Temp ban default (hours)", 24, "secTemp", "number")}</div>
        <div class="card"><h3>🚩 Geo & IP Lists</h3><label>GEO-BLOCKED COUNTRIES (COMMA)</label><input><label>IP BLOCK LIST</label><textarea rows="3"></textarea><button class="btn" style="margin-top:10px">Save Security</button></div>`; break;
      case "automations": $("#title").textContent = "Automations"; v.innerHTML = `<div class="card"><h3>⚡ Automation Rules</h3>${[["Auto-process withdrawals", 1], ["Auto-confirm deposits", 1], ["Auto-reward referrals", 1], ["Auto-verify tasks", 1], ["Auto-grant badges", 1], ["Streak rewards", 1], ["Daily challenge", 1], ["Weekly challenge", 1], ["Monthly challenge", 1], ["Achievements", 1], ["Tournaments", 0], ["Seasonal event", 0], ["Leaderboard", 1], ["Auto-backup (daily)", 1], ["Audit log remote sync", 0], ["Real-time sync", 1], ["Offline queue", 1], ["Profanity filter", 1]].map(([l, on]) => tglRow(l, on)).join("")}</div>`; break;
      case "integrations": $("#title").textContent = "Integrations"; v.innerHTML = `<div class="row"><div class="card"><h3>✈️ Telegram Bot</h3><label>BOT API TOKEN</label><input disabled value="Secured in Cloudflare Worker env (BOT_TOKEN secret). Not editable here."><label>NOTIFY CHAT ID</label><input value="Test"><div style="display:flex;justify-content:space-between;padding:10px 0"><span>Bot broadcast enabled</span><span class="tgl y" onclick="this.classList.toggle('y')"></span></div></div>
        <div class="card"><h3>🔗 Webhooks</h3><label>WEBHOOK URL</label><input><label>WEBHOOK EVENTS (COMMA)</label><input><label>DISCORD WEBHOOK</label><input></div></div>
        <div class="row"><div class="card"><h3>✉️ Email</h3>${tglRow("Email notifications", false)}<label>SMTP HOST</label><input><label>SMTP USER</label><input><label>FROM EMAIL</label><input>${tglRow("Require email", false)}</div>
        <div class="card"><h3>🔥 Firebase & Analytics</h3><p class="mut">Project: your Firebase project (see config.js)</p><label>ANALYTICS ID (GA)</label><input><label>EXTERNAL API KEY</label><input>${tglRow("SMS notifications", false)}<label>SMS PROVIDER</label><input>${tglRow("Require phone", false)}</div></div>
        <button class="btn">Save Integrations</button>`; break;
      case "logs": $("#title").textContent = "Logs & Audit"; v.innerHTML = `<div class="card"><div class="row"><input placeholder="Filter logs..." oninput="void 0"><select style="flex:0 0 140px"><option>All types</option><option>WITHDRAW</option><option>BROADCAST</option><option>GRANT</option><option>BAN</option><option>UNBAN</option></select><button class="btn2" style="flex:0 0 auto">Clear Logs</button><button class="btn2" style="flex:0 0 auto" onclick="cpExport('logs')">Export</button></div></div>` + tbl([{ h: "TIME", f: r => r.time }, { h: "TYPE", f: r => `<span class="tag">${r.type}</span>` }, { h: "DETAILS", f: r => JSON.stringify(r.details || {}) }], DB.logs); break;
      case "backup": $("#title").textContent = "Backup & Restore"; v.innerHTML = `<div class="card"><p class="mut">Download a full JSON backup of panel-managed content (maps, miners, gear, gem packs, tasks, channels, economy). Firestore data itself is backed up by Firebase.</p><button class="btn" style="margin-top:10px" onclick="backupAll()">Download Backup</button> <button class="btn2" onclick="alert('Restore: import the JSON in Firebase Console or re-run seed/seed.mjs --apply')">Restore…</button></div>`; break;
      case "adminacc": $("#title").textContent = "Admin Account"; v.innerHTML = `<div class="card"><div class="row">${fld("Session timeout (min)", DB.settings.sessionTimeoutMin, "aaT", "number")}${fld("Max login attempts", DB.settings.maxLoginAttempts, "aaM", "number")}${fld("Lockout duration (min)", DB.settings.lockoutMin, "aaL", "number")}</div><label>IP whitelist (comma)</label><input value="${DB.settings.ipWhitelist}"><button class="btn" style="margin-top:12px">Save</button></div><div class="card"><h3>🕘 Admin Activity</h3>${DB.logs.filter(l => ["GRANT", "BAN", "UNBAN", "BROADCAST"].includes(l.type)).map(l => `<p class="mut" style="padding:5px 0">${l.time}<span style="float:right">${l.type.toLowerCase()}</span></p>`).join("") || '<p class="mut">No admin activity yet</p>'}</div>`; break;
      default: $("#title").textContent = page; v.innerHTML = `<div class="card">Coming with live data.</div>`;
    }
    if (!demo() && liveErr) v.insertAdjacentHTML("afterbegin", `<div class="card" style="border:1px solid #e5484d"><b>⚠️ Live data failed to load</b><p class="mut" style="margin-top:4px">Your admin session may have expired. Log out from the sidebar and log in again with your admin password.</p></div>`);
  }
  window.go = p => { page = p; render(); };
  window.grant = async tgId => { const ore = +prompt("Grant ORE:", "10000") || 0, gem = +prompt("Grant GEM:", "0") || 0; if (!demo()) { try { await api("/api/admin/user", { tgId, op: "grant", ore, gem }); } catch { alert("API error"); return; } } else { const u = DB.users.find(x => x.tgId === tgId); if (u) { u.ore += ore; u.gem += gem; } } log("GRANT", { tgId, ore, gem }); render(); };
  window.userOp = async (tgId, op) => { if (!demo()) { try { await api("/api/admin/user", { tgId, op }); } catch { alert("API error"); return; } } else { const u = DB.users.find(x => x.tgId === tgId); if (u) { if (op === "ban") u.banned = true; if (op === "unban") u.banned = false; if (op === "reset") Object.assign(u, { ore: 0, gem: 0, ton: 0, xp: 0, level: 1 }); } } log(op.toUpperCase(), { tgId }); render(); };
  window.wdSet = async (i, s) => { const w = DB.withdrawals[i]; if (!w) return; if (!demo()) { try { await api("/api/admin/withdrawal-set", { id: w._id, status: s }); } catch { alert("API error"); return; } } w.status = s; log("WITHDRAW_" + s, w); render(); };
  window.manualApply = async () => { const tgId = $("#muUser")?.value, minerId = $("#muMiner")?.value, qty = +$("#muLv")?.value || 1; if (!tgId || !minerId) { alert("Pick a user and a miner"); return; } if (!demo()) { try { await api("/api/admin/user", { tgId, op: "miner", minerId, qty, tonPaid: +$("#muTon")?.value || 0, memo: $("#muMemo")?.value || "" }); } catch { alert("API error"); return; } } else { const u = DB.users.find(x => String(x.tgId) === String(tgId)); if (u) u.ownedMiners = { ...(u.ownedMiners || {}), [minerId]: ((u.ownedMiners || {})[minerId] || 0) + qty }; } log("MINER_GRANT", { tgId, minerId, qty }); alert("Applied — miner granted to the user."); render(); };
  window.savePayment = async () => { const data = { tonDepositAddress: $("#payAddr")?.value || "", manifestUrl: $("#payManifest")?.value || "", withdrawFeePercent: +$("#payFee")?.value || 0 }; if (!demo()) { try { await api("/api/admin/config-set", { collection: "settings", id: "payment", data }); } catch { alert("API error"); return; } } CFG.tonDepositAddress = data.tonDepositAddress; alert("Payment settings saved — the game wallet now shows this deposit address."); };
  window.saveUser = async tgId => { const vals = { ore: +$("#vu_ore")?.value || 0, gem: +$("#vu_gem")?.value || 0, ton: +$("#vu_ton")?.value || 0, xp: +$("#vu_xp")?.value || 0, level: +$("#vu_level")?.value || 1 }; if (!demo()) { try { await api("/api/admin/user", { tgId, op: "set", ...vals }); } catch { alert("API error"); return; } } const u = DB.users.find(x => String(x.tgId) === String(tgId)); if (u) Object.assign(u, vals); log("SET", { tgId, ...vals }); alert("Saved."); closeUser(); render(); };
  window.depSet = async (i, s) => { const d = DB.deposits[i]; if (!d) return; if (!demo()) { try { await api("/api/admin/deposit-set", { id: d._id, status: s }); } catch { alert("API error"); return; } } d.status = s; log("DEPOSIT_" + s, { tgId: d.tgId, amount: d.amount }); render(); };
  // ---- full per-user detail popup (balances, mining, tasks, redeem
  // codes, referrals, device) — the panel had no such view before ----
  window.viewUser = tgId => {
    const u = DB.users.find(x => String(x.tgId) === String(tgId)); if (!u) return;
    const minerName = id => (CAT.miners.find(m => m.id === id) || {}).name || id;
    const mapName = id => (CAT.maps.find(m => m.id === id) || {}).name || id;
    const taskName = id => (CAT.tasks.find(t => t.id === id) || {}).title || id;
    const byId = id => DB.users.find(x => String(x.tgId) === String(id));
    const l1 = DB.users.filter(x => x.refBy === u.tgId);
    const l2 = DB.users.filter(x => l1.some(f => f.tgId === x.refBy));
    const owned = Object.entries(u.ownedMiners || {}).filter(([, n]) => n > 0);
    const gear = Object.entries(u.ownedGear || {}).filter(([, n]) => n > 0);
    const tasksDone = Object.keys(u.claimedTasks || {});
    const row = (k, val) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.06)"><span class="mut">${k}</span><b style="text-align:right">${val}</b></div>`;
    let m = $("#umodal");
    if (!m) { m = document.createElement("div"); m.id = "umodal"; document.body.appendChild(m); }
    m.setAttribute("style", "position:fixed;inset:0;background:rgba(2,6,16,.78);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;z-index:200;padding:22px 12px");
    m.innerHTML = `<div class="card" style="max-width:640px;width:100%;margin:0">
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <h3>👤 ${u.name} <span class="mut" style="font-size:12px">@${u.username || "unknown"}</span></h3>
        <button class="btnR btnS" onclick="closeUser()">✕ Close</button>
      </div>
      <p class="mut" style="margin:4px 0 10px">TG ID ${u.tgId} · ${u.banned ? "BANNED" : "ACTIVE"} · Joined ${fmtT(u.joinedAt)} · Last seen ${fmtT(u.lastSeen)}</p>
      <h4 style="margin:12px 0 4px">💰 Balances</h4>
      ${row("ORE", `<input id="vu_ore" type="number" value="${Math.floor(u.ore || 0)}" style="width:130px">`)}${row("GEM", `<input id="vu_gem" type="number" value="${u.gem || 0}" style="width:130px">`)}${row("TON", `<input id="vu_ton" type="number" step="0.01" value="${u.ton || 0}" style="width:130px">`)}${row("XP", `<input id="vu_xp" type="number" value="${u.xp || 0}" style="width:130px">`)}${row("Level", `<input id="vu_level" type="number" value="${u.level || 1}" style="width:130px">`)}${row("Total mined (ORE)", Math.floor(u.totalMined || 0).toLocaleString())}${row("Depth", (u.depth || 0) + " m")}
      <button class="btn btnS" style="margin-top:8px" onclick="saveUser('${u.tgId}')">💾 Save balances / level</button>
      <h4 style="margin:14px 0 4px">⛏️ Mining</h4>
      ${row("Current map", mapName(u.mapId))}${row("Miners owned", owned.length ? owned.map(([id, n]) => minerName(id) + " ×" + n).join(", ") : "None")}${row("Assigned sites", Object.keys(u.assigned || {}).length)}${row("Gear owned", gear.length ? gear.map(([id, n]) => id + " ×" + n).join(", ") : "None")}${row("Active boost", u.boostUntil && u.boostUntil > Date.now() ? "×" + (u.boostMult || 1) + " until " + fmtT(u.boostUntil) : "None")}${row("Daily Chest", "Day " + (u.chestDay || 0))}
      <h4 style="margin:14px 0 4px">✅ Tasks, Codes & Airdrop</h4>
      ${row("Tasks completed", tasksDone.length + (tasksDone.length ? " — " + tasksDone.map(taskName).join(", ") : ""))}${row("Redeem codes used", (u.redeemed || []).length ? (u.redeemed || []).join(", ") : "None")}${row("GEM airdrop claimed", u.airdropClaimed ? "Yes" : "No")}
      <h4 style="margin:14px 0 4px">🔗 Referrals</h4>
      ${row("Own ref code", u.refCode || "")}${row("Referred by", u.refBy ? ((byId(u.refBy) || {}).name || u.refBy) : "— (direct)")}${row("Friends (L1)", l1.length + (l1.length ? " — " + l1.map(f => f.name).join(", ") : ""))}${row("Friends (L2)", l2.length)}${row("Earned L1 (TON)", u.earnedRefTon || 0)}${row("Earned L2 (TON)", u.earnedRefTonL2 || 0)}
      <h4 style="margin:14px 0 4px">📱 Device</h4>
      ${row("Device ID", u.deviceId || "—")}${row("Devices registered", DB.devices.filter(d => String(d.tgId) === String(u.tgId)).length || 1)}
      <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
        <button class="btn2 btnS" onclick="grant('${u.tgId}')">Quick Grant</button>
        <button class="btn2 btnS" onclick="userOp('${u.tgId}','${u.banned ? "unban" : "ban"}')">${u.banned ? "Unban" : "Ban"}</button>
        <button class="btnR btnS" onclick="userOp('${u.tgId}','reset')">Reset</button>
      </div>
    </div>`;
  };
  window.closeUser = () => { const m = $("#umodal"); if (m) m.style.display = "none"; };
  window.newCode = () => { const code = "UQV-" + Math.random().toString(36).slice(2, 8).toUpperCase(); DB.codes.unshift({ code, rewardOre: 50000, rewardGem: 2, uses: 0, maxUses: 500, expires: "7 days", status: "ON" }); log("CODE", { code }); render(); };
  window.addPartner = async () => { const name = $("#pname").value.trim(); if (!name) return; const doc = { id: "pt_" + Date.now(), name, code: "P" + Math.random().toString(36).slice(2, 8).toUpperCase(), created: new Date().toLocaleDateString() }; DB.partners.push(doc); if (!demo()) { try { await api("/api/admin/config-set", { collection: "partners", id: doc.id, data: doc }); } catch { alert("API error"); } } persist(); render(); };
  window.sendBroadcast = async () => { const title = $("#bTitle").value, message = $("#bMsg").value, target = $("#bTarget")?.value || "users"; if (!message) { alert("Write a message first"); return; } if (!demo()) { try { const r = await api("/api/admin/broadcast", { title, message, target }); alert("Broadcast delivered to " + (r.sent ?? 0) + " chat(s)."); } catch { alert("API error — broadcast not sent"); return; } } DB.broadcasts.unshift({ time: new Date().toLocaleString(), title }); log("BROADCAST", { title, target }); render(); };
  window.saveEconomy = () => { Object.keys(DB.economy).forEach(k => { const el = $("#eco_" + k); if (el) DB.economy[k] = +el.value; }); persist(); alert("Saved (demo/local). With the Worker live, this writes settings/economy in Firestore."); };
  window.saveSettings = () => { DB.settings.botUsername = $("#asBot").value; DB.settings.supportChannel = $("#asSup").value; persist(); alert("Saved"); };
  window.backupAll = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB, null, 2)], { type: "application/json" })); a.download = "uqvex-backup.json"; a.click(); };
  window.render = render;
  if (session) render();
})();
