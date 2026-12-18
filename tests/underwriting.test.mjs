import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceType, classify, scan } from "../scripts/audit.mjs";
import { resolvePrice, rulingPrice, requiredDeposit, totalPrice } from "../scripts/pricing.mjs";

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
