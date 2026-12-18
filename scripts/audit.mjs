import { fingerprint, materialText, normalize, resolvePrice, rulingFor } from "./pricing.mjs";
import { componentKey, componentPlans, componentPolicies } from "./defaults.mjs";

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
  ...componentPlans,
  "true-strike": ["Equipment", "waive", 0, 0, "Weapon worth 1 cp", "The weapon is required equipment. Waive the Arcane Express payment and keep the weapon requirement."]
};
let expected = {
  "imprisonment": [500], "magnificent-mansion": [5],
  "instant-summons": [1000], "forbiddance": [1000], "magic-jar": [500],
  "compel-avarice": [], "conjure-ferryman": [], "create-magen": [500, 1500],
  "warding-bond": [50], "legend-lore": [250, 50], "astral-projection": [1000, 100],
  "siphon-contamination": [500, 5000], "forced-evolution": [250], "secret-chest": [5000, 50],
  "clone": [1000, 2000], "create-undead": [150], "greater-animate-dead": [75],
  "undead-enthrallment": [500], "deep-roots-of-the-moon": [50, 500], "sacrament-of-the-falling-fire": [100],
  "faerie-toast": [100], "true-strike": [1]
};

let spellNotes = {
  "spellfire-storm": "Circle Casting integration is on hold. Ordinary casts remain exempt."
};

let aliases = new Map([
  ["arcane-hand", ["arcane hand", "bigby's hand"]],
  ["arcanists-magic-aura", ["arcanist's magic aura", "nystul's magic aura"]],
  ["black-tentacles", ["black tentacles", "evard's black tentacles"]],
  ["faithful-hound", ["faithful hound", "mordenkainen's faithful hound"]],
  ["freezing-sphere", ["freezing sphere", "otiluke's freezing sphere"]],
  ["instant-summons", ["instant summons", "drawmij's instant summons"]],
  ["magnificent-mansion", ["magnificent mansion", "mordenkainen's magnificent mansion"]],
  ["private-sanctum", ["private sanctum", "mordenkainen's private sanctum"]],
  ["resilient-sphere", ["resilient sphere", "otiluke's resilient sphere"]],
  ["secret-chest", ["secret chest", "leomund's secret chest"]],
  ["telepathic-bond", ["telepathic bond", "rary's telepathic bond"]],
  ["tiny-hut", ["tiny hut", "leomund's tiny hut"]]
]);

function harmlessMaterial(item, key, text) {
  if (item.system.source?.rules !== "2024" || item.system.materials?.consumed) return false;
  let name = normalize(item.name);
  if (key === "confusion" && name === "confusion") return normalize(text) === "three nut shells";
  return key === "true-strike" && name === "true strike"
    && normalize(text) === "a weapon with which you have proficiency and that is worth 1+ cp";
}

export function inspect(item, policy = {}) {
  let text = materialText(item);
  let price = resolvePrice(item, [], undefined, policy);
  let key = normalize(item.system.identifier);
  let cost = Number(item.system.materials?.cost || 0);
  let advisory = Object.hasOwn(spellNotes, key) ? spellNotes[key] : "";
  if (!item.system.properties.has("material")) {
    if (!cost && harmlessMaterial(item, key, text)) return { warning: "", price };
    let warning = cost || text || advisory ? "Material is off. No payment applies, even with an override." : "";
    return { warning: [warning, advisory].filter(Boolean).join(" "), price };
  }
  let keyByName = componentKey(normalize(item.name));
  let amounts = Array.from(text.matchAll(/([\d,.]+)\s*\+?\s*(?:gp|gold|cp)\b/gi), m => Number(m[1].replaceAll(",", "")));
  let known = keyByName === key || key.endsWith("-" + keyByName) || !key;
  if (["imprisonment", "magnificent-mansion"].includes(keyByName)) known &&= item.system.source?.rules === "2014";
  if (keyByName === "compel-avarice") known &&= /^a gold coin\.?$/i.test(text);
  if (keyByName === "conjure-ferryman") known &&= /^a couple of copper coins\.?$/i.test(text);
  let plan = known && Object.hasOwn(plans, keyByName) && JSON.stringify(amounts) === JSON.stringify(expected[keyByName])
    ? plans[keyByName] : null;
  if (plan && (price?.waived || plan[2] * 100 < policy.minimumCp && !price?.manual)) plan = null;
  let suggestion = plan && Object.hasOwn(componentPolicies, keyByName) ? componentPolicies[keyByName] : {};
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
    return { item, match, price, warning: findings.warning, plan: findings.plan, suggestion: findings.suggestion, saved, stale, collision };
  });
  let advisories = rows.filter(row => row.warning);
  for (let id of collisions) {
    let names = byId.get(id);
    if (names.size === 2 && aliases.get(id)?.every(name => names.has(name))) continue;
    let members = rows.filter(row => row.match.id === id).sort((a, b) => a.item.name.localeCompare(b.item.name));
    advisories.push({ id, members });
  }
  advisories.sort((a, b) => (a.id ?? a.match.name).localeCompare(b.id ?? b.match.name));
  return { rows, collisions, advisories };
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
