import { fingerprint, materialText, normalize, resolvePrice, rulingFor } from "./pricing.mjs";

let excluded = new Set(["chris-premades", "motos-meticulous-machinations", "gambits-premades", "midi-qol", "midi-item-showcase-community"]);
let systemPacks = { "dnd5e.spells24": "SRD 5.2 · 2024", "dnd5e.spells": "SRD 5.1 · 2014" };

export function sourceType(pack, configured, modules) {
  let id = pack.collection;
  let owner = id.split(".")[0];
  if (pack.documentName !== "Item" || !pack.visible || excluded.has(owner) || excluded.has(pack.metadata.packageName)) return;
  if (Object.hasOwn(systemPacks, id)) return systemPacks[id];
  if (id === configured) return "D&D Beyond Importer";
  let mod = modules.get(owner);
  if (!mod?.active) return;
  if (id === "dnd-players-handbook.spells") return mod.title;
  let types = pack.metadata.flags?.dnd5e?.types;
  if (mod.protected && mod.owned !== false && pack.metadata.system === "dnd5e"
    && (types?.includes("spell") || /(?:^|[.-])spells(?:24)?$/i.test(id))) return mod.title;
}

export function sources() {
  let setting = "entity-spell-compendium";
  let configured = game.settings.settings.has("ddb-importer." + setting) && game.settings.get("ddb-importer", setting);
  let choices = [];
  for (let pack of game.packs) {
    let provider = sourceType(pack, configured, game.modules);
    if (provider) choices.push({ id: pack.collection, name: pack.title, provider, priority: pack.collection === configured ? 0 : pack.collection.startsWith("dnd5e.") ? 2 : 1 });
  }
  return choices.sort((a, b) => a.priority - b.priority || b.provider.localeCompare(a.provider));
}

let plans = {
"instant-summons":["Named deposits","deposit",1000,0,"1,000 gp per object","Name the object when casting. Each sapphire stays committed until crushed or released by the GM."],
"forbiddance":["Ritual","deposit",1000,0,"1,000 gp in savings","Standard casts reuse the deposit. Choose Complete permanent ritual on the final casting to spend it."],
"magic-jar":["Container","deposit",500,0,"500 gp per container","Commit the deposit until the GM confirms whether the container was destroyed."],
"compel-avarice":["Physical coin","deposit",1,0,"1 gold coin","Reserve the value of one gold coin."],
"conjure-ferryman":["Physical coins","deposit",0.02,0,"2 copper coins","Reserve the value of two copper coins."],
"warding-bond":["Quantity","deposit",100,0,"2 rings × 50 gp","Both rings are required. One deposit covers the pair."],
"legend-lore":["Mixed costs","both",250,200,"250 gp + 4 × 50 gp","The incense is consumed. Keep the four ivory strips in savings."],
"astral-projection":["Per target","variable",1100,0,"1,000 gp + 100 gp","Count each traveler, including the caster. Confirm the number when casting.","target"],
"siphon-contamination":["Partial price","charge",5500,0,"500 gp + 5,000 gp","The imported price covers only the fluids. The geode is consumed too."],
"forced-evolution":["Missed price","charge",250,0,"250 gold","The cocktail is consumed. The price is written as gold instead of gp."],
"secret-chest":["Two items","deposit",5050,0,"5,000 gp + 50 gp","A single deposit covers the chest and its replica."],
"clone":["Mixed costs","both",1000,2000,"1,000 gp + 2,000 gp","Only the diamond is consumed. The vessel stays in savings."],
"create-undead":["Per corpse","reserve",150,0,"150 gp × corpses","Reserve one stone for every corpse.","corpse"],
"greater-animate-dead":["Casting purpose","reserve",75,0,"75 gp × total CR","Use the total CR for new creatures. Reasserting control is free.","CR"],
"undead-enthrallment":["Per corpse","reserve",500,0,"500 gp × corpses","Reserve one pot for every corpse.","corpse"],
"deep-roots-of-the-moon":["Route choice","choice",50,500,"50 or 500 gp per mile","Use the lower rate within the Shadow Realm and the higher rate when crossing planes.","mile"],
"sacrament-of-the-falling-fire":["Per creature","variable",100,0,"100 gp × participants","Confirm the number of participating creatures when casting.","participant"],
"faerie-toast":["Check quantity","charge",100,0,"1 wine × 100 gp","The cups scale with the group. The price only applies to the wine."],
"true-strike":["Equipment","waive",0,0,"Weapon worth 1 cp","The weapon is required equipment. Waive the Arcane Express payment and keep the weapon requirement."]
};
let expected = {
  "instant-summons": [1000], "forbiddance": [1000], "magic-jar": [500],
  "compel-avarice": [], "conjure-ferryman": [],
  "warding-bond": [50], "legend-lore": [250, 50], "astral-projection": [1000, 100],
  "siphon-contamination": [500, 5000], "forced-evolution": [250], "secret-chest": [5000, 50],
  "clone": [1000, 2000], "create-undead": [150], "greater-animate-dead": [75],
  "undead-enthrallment": [500], "deep-roots-of-the-moon": [50, 500], "sacrament-of-the-falling-fire": [100],
  "faerie-toast": [100], "true-strike": [1]
};

let recommendations = {
  "astral-projection": { includeCaster: true },
  "instant-summons": { commit: "named" },
  "magic-jar": { commit: "single" },
  "forbiddance": { purpose: "ritual" },
  "greater-animate-dead": { purpose: "reassert" },
  "clone": { commit: "multiple" },
  "warding-bond": { commit: "multiple" },
  "secret-chest": { commit: "single" }
};

let advisories = {
  "spellfire-storm": "Circle Casting integration is on hold. Ordinary casts remain exempt."
};

export function inspect(item, policy = {}) {
  let text = materialText(item);
  let price = resolvePrice(item, [], undefined, policy);
  let key = normalize(item.system.identifier);
  let cost = Number(item.system.materials?.cost || 0);
  let advisory = Object.hasOwn(advisories, key) ? advisories[key] : "";
  if (!item.system.properties.has("material")) {
    let warning = cost || text || advisory ? "Material is off. No payment applies, even with an override." : "";
    return { warning: [warning, advisory].filter(Boolean).join(" "), price };
  }
  let keyByName = normalize(item.name).replace(/ \(legacy\)$/, "").replaceAll("'", "").replace(/[^a-z0-9]+/g, "-");
  if (keyByName === "leomunds-secret-chest") keyByName = "secret-chest";
  if (keyByName === "drawmijs-instant-summons") keyByName = "instant-summons";
  let amounts = Array.from(text.matchAll(/([\d,.]+)\s*\+?\s*(?:gp|gold|cp)\b/gi), m => Number(m[1].replaceAll(",", "")));
  let known = keyByName === key || key.endsWith("-" + keyByName) || !key;
  if (keyByName === "compel-avarice") known &&= /^a gold coin\.?$/i.test(text);
  if (keyByName === "conjure-ferryman") known &&= /^a couple of copper coins\.?$/i.test(text);
  let plan = known && Object.hasOwn(plans, keyByName) && JSON.stringify(amounts) === JSON.stringify(expected[keyByName])
    ? plans[keyByName] : null;
  if (plan && (price?.waived || plan[2] * 100 < policy.minimumCp && !price?.manual)) plan = null;
  let suggestion = plan && Object.hasOwn(recommendations, keyByName) ? recommendations[keyByName] : {};
  if (!plan && (price?.manual || (!price && /\b(?:worth|costing)\s+(?:at least\s+)?\d/i.test(text)))) {
    plan = ["Check price", item.system.materials?.consumed ? "charge" : "deposit", "", "", "GM decision",
      "Check the quantities and consumption before entering the amount."];
  }
  let warning = advisory || (!text && !cost ? "Material is enabled without a price or description." : "");
  return { price, plan, warning, suggestion };
}

export function classify(items, desk, overrides = [], policy = {}) {
  let byId = new Map(), byName = new Map();
  for (let item of items) {
    let id = normalize(item.system.identifier);
    let name = normalize(item.name).replace(/ \(legacy\)$/, "");
    if (id) {
      if (!byId.has(id)) byId.set(id, new Set());
      byId.get(id).add(name);
    }
    let pair = JSON.stringify([id, name]);
    byName.set(pair, (byName.get(pair) ?? 0) + 1);
  }
  let collisions = [...byId].filter(([, names]) => names.size > 1).map(([id]) => id);
  let rows = items.map(item => {
    let id = normalize(item.system.identifier), name = normalize(item.name);
    let ambiguous = byName.get(JSON.stringify([id, name.replace(/ \(legacy\)$/, "")])) > 1;
    let match = { uuid: item.uuid, id, name, ambiguous, signature: fingerprint(item), definition: item.flags?.ddbimporter?.definitionId ?? null };
    let findings = inspect(item, policy);
    let saved = rulingFor(item, desk);
    let stale = !saved && desk.rulings?.some(r => r.uuid === item.uuid);
    let collision = collisions.includes(id);
    let price = resolvePrice(item, overrides, { ...desk, collisions }, policy);
    let warning = findings.warning || (collision ? "Another spell shares this identifier. Use a source ruling or a name override." : "");
    return { item, match, price, warning, plan: findings.plan, suggestion: findings.suggestion, saved, stale, collision };
  });
  return { rows, collisions };
}

export async function scan(ids, progress) {
  let allowed = new Set(sources().map(pack => pack.id));
  if (!ids.length || !ids.every(id => allowed.has(id))) throw new Error("Choose an available player spell compendium.");
  let items = [];
  for (let id of ids) {
    let pack = game.packs.get(id);
    progress(pack.title);
    let index = await pack.getIndex({ fields: ["system.identifier", "system.materials", "system.properties", "system.source.rules", "flags.ddbimporter.definitionId"] });
    for (let doc of index) {
      if (doc.type !== "spell") continue;
      if (!doc.system?.properties) throw new Error("Spell details unavailable in " + pack.title);
      items.push({ type: "spell", name: doc.name, img: doc.img, pack: id, uuid: pack.getUuid(doc._id), flags: doc.flags,
        system: { ...doc.system, properties: new Set(doc.system.properties) } });
    }
  }
  return items;
}
