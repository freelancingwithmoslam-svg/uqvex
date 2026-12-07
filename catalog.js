// ============================================================
//  UQVEX — GAME CATALOG (offline fallback copy)
//  In production this exact content lives in FIRESTORE and is
//  managed from the Firebase Console / Phase-2 control panel:
//    maps/  miners/  gear/  gemPacks/  boosts/  tasks/
//    channels/  settings/economy  settings/app
//  The Worker serves it at GET /api/config. This file is only
//  the built-in fallback so the game also runs with no backend.
//  Seed Firestore with:  seed/firestore-seed.json  (see README)
// ============================================================
(function () {
  // ---- Miners: 61 total. Prices in TON, rate in ORE/second. ----
  // Rates rise linearly from the free starter (0.0023 ORE/s) to
  // Apex Annihilator (0.0559 ORE/s), matching the reference app:
  // starter ≈ 198.7 ORE/day ≈ 0.298 TON/30d; apex ≈ 145K ORE/30d ≈ 7.25 TON/30d.
  const GROUPS = [
    ["common",    ["Free Starter Miner","Stone Breaker","Copper Claw","Coal Driller","Iron Picker","Bronze Smasher","Tin Scratcher","Quartz Chipper","Granite Grinder","Slate Splitter","Obsidian Ore"], [0,1,1.5,2,2.5,3,3.5,4,4.5,5,5.5]],
    ["uncommon",  ["Shadow Digger","Frost Hammer","Ember Excavator","Storm Breaker","Void Claw","Crystal Miner","Magma Driller","Thunder Pick","Ice Crusher","Flame Digger"], [6,7,8,9,10,11,12,13,14,15]],
    ["rare",      ["Gold Rusher","Diamond Drill","Platinum Pro","Titanium Titan","Cobalt Crusher","Nickel Noble","Jade Jaw","Ruby Rocker","Sapphire Smasher","Emerald Excavator","Topaz Tunneler","Amethyst Annihilator","Dragon Digger"], [16,18,20,22,24,26,28,30,32,34,36,38,40]],
    ["epic",      ["Phoenix Picker","Kraken Crusher","Hydra Hammer","Griffin Grabber","Unicorn Uprooter","Basilisk Breaker","Chimera Chipper","Wyrm Whacker","Golem Grinder","Titan Tunneler","Colossus Crusher","Leviathan Lithifier","Behemoth Breaker","Celestial Digger"], [42,45,48,51,54,57,60,63,66,69,72,75,78,81]],
    ["legendary", ["Astral Excavator","Cosmic Crusher","Nebula Noble","Galaxy Grabber","Stellar Smasher","Void Voyager","Quantum Quarry","Infinite Iron","Eternal Excavator","Primal Pick","Genesis Grinder","Omega Ore","Apex Annihilator"], [85,90,95,100,105,110,115,120,125,130,135,140,145]]
  ];
  const miners = [];
  GROUPS.forEach(([rarity, names, prices]) => {
    names.forEach((name, i) => {
      const idx = miners.length;
      const rate = +(0.0023 + idx * (0.0559 - 0.0023) / 60).toFixed(6);
      miners.push({
        id: "mn_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
        name, rarity, priceTon: prices[i], rateOrePerSec: rate,
        power: idx === 0 ? 0.0023 : Math.round(3 + idx * 2.7)
      });
    });
  });

  window.UQVEX_CATALOG = {
    maps: [
      { id: "verdant_hollow",  name: "Verdant Hollow",  sub: "Starter shaft",  desc: "Lush green hills rich in crystal deposits.", mult: 1,   hpMult: 1,   reqLevel: 0,  costOre: 0 },
      { id: "ember_depths",    name: "Ember Depths",    sub: "Warm veins",     desc: "Warm veins glowing under the rock.",          mult: 1.6, hpMult: 1.5, reqLevel: 6,  costOre: 6000 },
      { id: "crystal_caverns", name: "Crystal Caverns", sub: "Frozen ore",     desc: "Cold crystals humming with energy.",          mult: 2.4, hpMult: 2.2, reqLevel: 12, costOre: 25000 },
      { id: "obsidian_abyss",  name: "Obsidian Abyss",  sub: "Gem rich",       desc: "Dark pressure, richer seams.",                mult: 3.5, hpMult: 3.4, reqLevel: 20, costOre: 90000 },
      { id: "void_trench",     name: "Void Trench",     sub: "Molten gold",    desc: "Endless dark beyond the last lantern.",       mult: 5,   hpMult: 5,   reqLevel: 32, costOre: 260000 },
      { id: "celestial_core",  name: "Celestial Core",  sub: "Beyond reality", desc: "Pure energy at the heart of the world.",      mult: 8,   hpMult: 8,   reqLevel: 50, costOre: 750000 }
    ],
    miners,
    gear: [
      { id: "gr_pickaxe_grip",    name: "Pickaxe Grip",    slot: "pickaxe", rateOrePerSec: 0.001, pctPerMin: 2,  costOre: 1200,   costGem: 0,  priceTon: 1,  reqLevel: 3 },
      { id: "gr_reinforced_boots",name: "Reinforced Boots",slot: "cart",    rateOrePerSec: 0.002, pctPerMin: 3,  costOre: 8000,   costGem: 0,  priceTon: 3,  reqLevel: 6 },
      { id: "gr_titanium_helmet", name: "Titanium Helmet", slot: "lamp",    rateOrePerSec: 0.003, pctPerMin: 4,  costOre: 20000,  costGem: 3,  priceTon: 5,  reqLevel: 9 },
      { id: "gr_reinforced_drill",name: "Reinforced Drill",slot: "pickaxe", rateOrePerSec: 0.005, pctPerMin: 5,  costOre: 30000,  costGem: 2,  priceTon: 8,  reqLevel: 12 },
      { id: "gr_quantum_pickaxe", name: "Quantum Pickaxe", slot: "pickaxe", rateOrePerSec: 0.008, pctPerMin: 8,  costOre: 120000, costGem: 8,  priceTon: 12, reqLevel: 15 },
      { id: "gr_plasma_drill",    name: "Plasma Drill",    slot: "lamp",    rateOrePerSec: 0.012, pctPerMin: 10, costOre: 180000, costGem: 10, priceTon: 20, reqLevel: 20 },
      { id: "gr_aether_excavator",name: "Aether Excavator",slot: "cart",    rateOrePerSec: 0.02,  pctPerMin: 15, costOre: 250000, costGem: 12, priceTon: 35, reqLevel: 25 }
    ],
    boosts: [
      { id: "bs_drill_overdrive", name: "Drill Overdrive", mult: 2, minutes: 30, priceTon: 0.25, priceGem: 10 },
      { id: "bs_magma_reactor",   name: "Magma Reactor",   mult: 3, minutes: 60, priceTon: 0.6,  priceGem: 0 }
    ],
    gemPacks: [
      { id: "gp_emerald", label: "Emerald Pack", gems: 100,  priceTon: 1,  bonusPercent: 0 },
      { id: "gp_ruby",    label: "Ruby Pack",    gems: 550,  priceTon: 5,  bonusPercent: 10 },
      { id: "gp_diamond", label: "Diamond Pack", gems: 1200, priceTon: 10, bonusPercent: 20 },
      { id: "gp_royal",   label: "Royal Pack",   gems: 3000, priceTon: 25, bonusPercent: 30 }
    ],
    dailyChest: [ // day 1..7
      { ore: 600, gem: 2 }, { ore: 800, gem: 3 }, { ore: 1200, gem: 4 },
      { ore: 1800, gem: 5 }, { ore: 2500, gem: 6 }, { ore: 3500, gem: 8 }, { ore: 5000, gem: 10 }
    ],
    tasks: [
      { id: "task_daily_dig",   title: "Daily Dig",    description: "Mine 500 ORE to earn 100 ORE",   type: "mine", target: 500,  rewardOre: 100, rewardGem: 0, rewardXp: 10 },
      { id: "task_weekend_rush",title: "Weekend Rush", description: "Mine 5K ORE to earn 300 ORE",   type: "mine", target: 5000, rewardOre: 300, rewardGem: 0, rewardXp: 25 }
    ],
    economy: {
      fieldsPerMine: 6, tickMs: 1000, offlineHoursCap: 8, offlineEfficiency: 0.6,
      veinHpBase: 55, veinValueBase: 42, gemDropChance: 0.06,
      respawnMinSec: 6, respawnMaxSec: 16, upgradePowerStep: 0.22, upgradeCostMult: 1.35,
      swapFeePercent: 2, oreToGemRate: 5000, gemToOreRate: 4200, minOreSwap: 500, minGemSwap: 1,
      dailyBaseOre: 600, dailyBaseGem: 2, streakStep: 0.25, streakCapMult: 3,
      swapOrePerTon: 20000, gemAirdrop: 8, referralL1Percent: 10, referralL2Percent: 5
    }
  };
})();
