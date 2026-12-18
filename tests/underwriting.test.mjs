import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceType, classify, scan } from "../scripts/audit.mjs";
import { fingerprint, resolvePrice, rulingPrice, requiredDeposit, totalPrice } from "../scripts/pricing.mjs";

function spell(name, key, text, cost = 0) {
  return { name, type: "spell", pack: "world.spells", uuid: "Compendium.world.spells.Item." + name,
    system: { properties: new Set(["material"]), identifier: key, materials: { value: text, cost, consumed: false } } };
}

test("only allow known sources, even with a misconfigured DDB pack", async () => {
  let mod = { active: true, owned: true, protected: true, title: "Premium" };
  let modules = new Map([["book", mod]]);
  let pack = collection => ({ collection, documentName: "Item", metadata: { system: "dnd5e" }, visible: true });
  for (let id of ["chris-premades.CPRSpells", "gambits-premades.gps-spells", "motos-meticulous-machinations.machinations-spells",
    "midi-qol.midiqol-sample-items", "midi-item-showcase-community.misc-spells"]) {
    modules.set(id.split(".")[0], mod);
    assert.equal(sourceType(pack(id), id, modules), undefined);
  }
  assert.equal(sourceType(pack("world.foo"), "world.foo", modules), "D&D Beyond Importer");
  assert.equal(sourceType(pack("world.spells"), "", modules), undefined);
  assert.equal(sourceType(pack("book.spells"), "", modules), "Premium");
  assert.equal(sourceType(pack("book.actors"), "", modules), undefined);
  for (let id of ["dnd5e.spells", "dnd5e.spells24"]) assert.match(sourceType(pack(id), "", modules), /SRD/);
  globalThis.game = { settings: { settings: new Set() }, packs: [pack("gambits-premades.gps-spells")], modules };
  await assert.rejects(scan(["gambits-premades.gps-spells"], () => {}), /available/);
});

test("rulings follow sources, respect material edits and never leak to unrelated spells", () => {
  let item = spell("Warding Bond", "warding-bond", "a pair of rings worth 50+ GP each");
  let other = spell("Other", "warding-bond", "25 gp");
  let { rows, collisions } = classify([item, other], {});
  assert.equal(rows[0].plan[2], 100);
  let rule = { ...rows[0].match, mode: "deposit", amount: 100 };
  let rules = [{ by: "identifier", key: "warding-bond", mode: "charge", cost: 999 }];
  let desk = { rulings: [rule], collisions };
  let owned = { ...item, name: "My rings", pack: undefined, _stats: { compendiumSource: item.uuid } };
  assert.equal(resolvePrice(owned, rules, desk).cp, 10000);
  assert.equal(resolvePrice(other, rules, desk).cp, 2500);
  assert.equal(resolvePrice({ ...item, uuid: "Compendium.other" }, [], desk).manual, true);
  assert.equal(resolvePrice({ ...item, pack: undefined }, [], desk).cp, 10000);
  owned.system.materials.value = "3 gp";
  assert.equal(resolvePrice(owned, rules, desk).cp, 300);
  owned.system.properties.clear();
  assert.equal(resolvePrice(owned, rules, desk), null);
  assert.ok(classify([item], desk).rows[0].warning);
});

test("known alias pairs stay protected and unrelated names restore a grouped advisory", () => {
  let key = "instant-summons";
  let legacy = spell("Instant Summons (Legacy)", key, "A sapphire worth 1000gp", 1000);
  let current = spell("Drawmij’s Instant Summons", key, "a sapphire worth 1,000+ GP");
  legacy.system.source = { rules: "2014" };
  current.system.source = { rules: "2024" };
  let overrides = [{ by: "identifier", key, mode: "charge", cost: 17 }];
  let audit = classify([legacy, current], {}, overrides);
  assert.deepEqual(audit.collisions, [key]);
  assert.deepEqual(audit.advisories, []);
  assert.ok(audit.rows.every(row => row.price.commit === "named" && row.price.cp === 100000));
  overrides.push({ by: "name", key: current.name, mode: "charge", cost: 17 });
  assert.equal(resolvePrice(current, overrides, audit).cp, 1700);
  assert.equal(resolvePrice(legacy, overrides, audit).commit, "named");
  let other = spell("Another spell", key, "a pearl worth 5 gp");
  let changed = classify([legacy, current, other], {}, overrides);
  assert.equal(changed.advisories.length, 1);
  assert.equal(changed.advisories[0].id, key);
  assert.equal(changed.advisories[0].members.length, 3);
  assert.equal(changed.rows[2].price.cp, 500);
});

test("shared identifier groups preserve individual component warnings and all spell records", () => {
  let items = [spell("Delay", "new-spell", "a sign"), spell("Other", "new-spell", ""),
    spell("Spark", "eldritch-blast", "a spark"), spell("Eldritch Blast", "eldritch-blast", "a flame")];
  let { rows, advisories } = classify(items, {});
  assert.equal(rows.length, 4);
  assert.equal(advisories.length, 3);
  assert.deepEqual(advisories.filter(a => a.members).map(a => a.id), ["eldritch-blast", "new-spell"]);
  assert.equal(advisories.find(a => a.warning).item.name, "Other");
});

test("Material-off exceptions only cover known unconsumed 2024 imports with no numeric price", () => {
  for (let [name, key, text] of [
    ["Confusion", "confusion", "three nut shells"],
    ["True Strike", "true-strike", "a weapon with which you have proficiency and that is worth 1+ CP"]
  ]) {
    let item = spell(name, key, text);
    item.system.source = { rules: "2024" };
    item.system.properties.clear();
    assert.deepEqual(classify([item], {}).advisories, []);
    assert.equal(resolvePrice(item), null);
    for (let edit of [{ cost: 1 }, { consumed: true }, { value: "a pearl worth 25 gp" }]) {
      item.system.materials = { cost: 0, consumed: false, value: text, ...edit };
      assert.equal(classify([item], {}).advisories.length, 1);
    }
  }
  let storm = spell("Spellfire Storm", "spellfire-storm", "");
  storm.system.properties.clear();
  assert.match(classify([storm], {}).advisories[0].warning, /Circle Casting/);
});

test("known components work before scanning and respect GM choices, edits and Material", () => {
  let item = spell("Create Undead", "create-undead", "one 150+ GP black onyx stone for each corpse");
  item.system.source = { rules: "2024" };
  let quote = resolvePrice(item);
  assert.deepEqual(quote, { cp: 15000, consumed: false, unit: "corpse", source: "Built-in default" });
  assert.equal(requiredDeposit(totalPrice(quote, { count: 3 })), 45000);
  assert.equal(resolvePrice(item, [], {}, { minimumCp: 15001 }).waived, true);
  let overrides = [{ by: "identifier", key: "create-undead", mode: "charge", cost: 25 }];
  let desk = { rulings: [{ uuid: item.uuid, signature: fingerprint(item), mode: "waive" }] };
  assert.equal(resolvePrice(item, overrides).cp, 2500);
  assert.equal(resolvePrice(item, overrides, desk).waived, true);
  assert.equal(resolvePrice(item, [], { rulings: [] }).unit, "corpse");
  item.system.properties.clear();
  assert.equal(resolvePrice(item), null);
  item.system.properties.add("material");
  item.system.source.rules = "2014";
  assert.equal(resolvePrice(item).manual, true);
  item.system.source.rules = "2024";
  item.system.materials.cost = 10;
  assert.equal(resolvePrice(item).manual, true);
  item.system.materials.cost = 0;
  item.system.materials.value += " and a second stone";
  assert.equal(resolvePrice(item, [], desk).manual, true);
  item.system.materials.value = "one 150+ GP black onyx stone for each corpse";
  item.name = "Unrelated spell";
  assert.equal(resolvePrice(item).manual, true);
});

test("both 2014 sapphire imports use named deposits and edited variants fall back to normal pricing", () => {
  for (let text of ["a sapphire worth 1,000 gp", "A sapphire worth 1000gp"]) {
    let item = spell("Instant Summons", "instant-summons", text, 1000);
    item.system.source = { rules: "2014" };
    assert.deepEqual(resolvePrice(item), { cp: 100000, consumed: false, source: "Built-in default", commit: "named" });
    item.system.materials.consumed = true;
    assert.equal(resolvePrice(item).commit, undefined);
  }
});

test("DDB coin deposits respect the threshold, overrides and source rulings", () => {
  for (let [name, id, text, rules, cp] of [
    ["Compel Avarice", "compel-avarice", "a gold coin", "2024", 100],
    ["Conjure Ferryman", "conjure-ferryman", "a couple of copper coins", "2014", 2]
  ]) {
    let item = spell(name, id, text);
    item.system.source = { rules };
    assert.deepEqual(resolvePrice(item), { cp, consumed: false, source: "Built-in default" });
    assert.equal(resolvePrice(item, [], {}, { minimumCp: cp + 1 }).waived, true);
    let override = [{ by: "name", key: name, mode: "charge", cost: 10 }];
    assert.equal(resolvePrice(item, override).cp, 1000);
    let desk = { rulings: [{ uuid: item.uuid, signature: fingerprint(item), mode: "waive" }] };
    assert.equal(resolvePrice(item, override, desk).source, "GM ruling");
  }
});

test("GF spells retain a blank GM recommendation without a price or a cast block", () => {
  for (let [name, gf] of [["Correspondence", 10], ["Graffiti Trap", 5], ["Identify Curse", 50]]) {
    let item = spell(name, name.toLowerCase().replace(" ", "-"), `material worth ${gf}+ GF`);
    item.system.materials.consumed = true;
    item.system.source = { rules: "2024" };
    let [row] = classify([item], {}).rows;
    assert.equal(row.price, null);
    assert.equal(row.plan[2], "");
  }
});

test("Hit Dice price a separate prison and a flat 2024 component remains reusable", () => {
  let rule = rulingPrice({ mode: "reserve", amount: 500, unit: "Hit Die", commit: "multiple" });
  assert.equal(requiredDeposit(totalPrice(rule, { count: 8 })), 400000);
  assert.equal(rule.commit, "multiple");
  for (let count of [0, -1, 1.5, undefined]) assert.throws(() => totalPrice(rule, { count }));
  let current = spell("Imprisonment", "imprisonment", "a statuette of the target worth 5,000+ GP");
  current.system.source = { rules: "2024" };
  assert.deepEqual(resolvePrice(current), { cp: 500000, consumed: false, source: "Material text" });
});

test("multiple amounts and partial numeric fields need an explicit ruling", () => {
  let siphon = spell("Siphon Contamination", "siphon-contamination", "500 gp fluids and a 5,000 gp geode", 500);
  let lore = spell("Legend Lore", "legend-lore", "250+ gp incense and four 50+ gp strips each");
  let { rows } = classify([siphon, lore], {});
  assert.equal(rows[0].price.manual, true);
  assert.equal(rows[0].plan[2], 5500);
  let both = rulingPrice({ mode: "both", amount: rows[1].plan[2], extra: rows[1].plan[3] });
  assert.equal(both.cp, 25000);
  assert.equal(requiredDeposit(both), 20000);
  assert.throws(() => rulingPrice({ mode: "both", amount: 250, extra: 0 }));
});

test("quantity charges and route deposits reject invalid counts, unsafe totals and invalid rates", () => {
  let variable = rulingPrice({ mode: "variable", unit: "target", amount: 1100 });
  assert.equal(totalPrice(variable, { count: 3 }).cp, 330000);
  for (let count of [0, -1, 1.5, "2", Infinity, Number.MAX_SAFE_INTEGER]) assert.throws(() => totalPrice(variable, { count }));
  assert.throws(() => totalPrice(variable, { count: 1, alternate: true }));
  let routes = rulingPrice({ mode: "choice", amount: 50, extra: 500 });
  assert.equal(requiredDeposit(totalPrice(routes, { count: 4 })), 20000);
  assert.equal(requiredDeposit(totalPrice(routes, { count: 4, alternate: true })), 200000);
});
