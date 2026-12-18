import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePrice, validateRules } from "../scripts/pricing.mjs";
import { statement } from "../scripts/teller.mjs";

function spell(value, cost = 0, consumed = true, name = "Hero’s Feast", identifier = "heroes-feast") {
  return {
    id: identifier, name, type: "spell", getFlag() {},
    system: { identifier, materials: { cost, consumed, value }, properties: new Set(["material"]) }
  };
}

let nameRule = { by: "name", key: "  HERO'S    Feast ", cost: 12.5, mode: "charge" };
let idRule = { by: "identifier", key: "HEROES-FEAST", cost: 20, mode: "deposit" };

test("parses fixed material prices in standard coins, including HTML and thousands", () => {
  for (let [text, cp] of [
    ["Incense worth <b>1,200+</b>&nbsp;GP", 120000],
    ["1 000 gold pieces", 100000], ["worth 100 gold", 10000], ["5 PP", 5000], ["2 EP", 100],
    ["three rings worth 5.5 gp", 550], ["10sp", 100], ["2 Copper Pieces", 2], ["1+ CP", 1],
    ["one 1,000.50 gp ruby", 100050], ["2 silver rings worth 20 gp", 2000]
  ]) {
    assert.equal(resolvePrice(spell(text))?.cp, cp, text);
  }
  assert.equal(resolvePrice(spell("2 silver rings")), null);
  assert.equal(resolvePrice(spell("a feather")), null);
  assert.equal(resolvePrice(spell("1,000 gp", 20)).manual, true);
  assert.equal(resolvePrice(spell("worth 250 gold, which the target consumes")).cp, 25000);
});

test("unclear prices require a decision, explicit totals resolve them", () => {
  for (let text of ["50 gp each", "25 gp and 500 gp", "10 gp per target", "50–100 gp", "0.001 GP", "1 gp for every level"]) {
    assert.ok(resolvePrice(spell(text)).manual, text);
    assert.equal(resolvePrice(spell(text), [idRule]).cp, 2000);
  }
});

test("rules match full names or identifiers, with identifier priority and explicit waivers", () => {
  let item = spell("500 gp", 15, false);
  assert.deepEqual(resolvePrice(item, [nameRule]), { source: "Name override", cp: 1250, consumed: true });
  assert.deepEqual(resolvePrice(item, [nameRule, idRule]), { source: "Identifier override", cp: 2000, consumed: false });
  assert.equal(resolvePrice(item, [{ ...nameRule, mode: "spell" }]).consumed, false);
  assert.equal(resolvePrice(item, [{ ...nameRule, cost: 0 }]).waived, true);
  assert.equal(resolvePrice(item, [{ ...nameRule, key: "Feast" }]).manual, true);
  item.system.properties.clear();
  assert.equal(resolvePrice(item, [idRule]), null);
  assert.equal(resolvePrice(item, [nameRule]), null);
  item.system.properties.add("material");
  for (let flag of ["cachedFor", "spellLevel"]) {
    assert.equal(resolvePrice({ ...item, getFlag: (_, key) => key === flag }, [idRule]), null);
  }
  assert.equal(resolvePrice({ ...item, type: "feat" }, [idRule]), null);
});

test("validate money and reject duplicate or incomplete settings", () => {
  assert.throws(() => validateRules([nameRule, { ...nameRule, key: "Hero’s Feast" }]), /already/);
  assert.throws(() => validateRules([{ ...idRule, key: "  " }]), /Enter/);
  for (let cost of [null, "", "-5", "0.001", "NaN", "1e8", Infinity]) {
    assert.throws(() => validateRules([{ ...idRule, cost }]), /GP/);
  }
  assert.equal(validateRules([{ ...idRule, cost: "0.01" }])[0].cost, 0.01);
  assert.equal(validateRules([{ ...nameRule, cost: 0 }])[0].cost, 0);
});

test("spellbook shows charged, reusable, waived and ambiguous costs and keeps old deposits accessible", () => {
  let rules = [{ ...idRule, cost: 0 }];
  globalThis.game = { user: { isGM: false }, settings: { get: () => rules }, i18n: { lang: "en" } };
  let items = [
    spell("incense"), spell("50 gp", 0, false, "Chromatic Orb", "orb"),
    spell("300 gp", 0, true, "Revivify", "revivify"), spell("50 gp each", 0, false, "Bond", "bond"),
    spell("a pinch of salt", 0, false, "Salt", "salt")
  ];
  items.get = id => items.find(item => item.id === id);
  let actor = {
    id: "test", name: "Sample", items, system: { currency: { gp: 300 } },
    getFlag: () => ({ "heroes-feast": { name: "Hero’s Feast", cp: 15000 } })
  };
  let costs = statement(actor, "costs");
  for (let label of ["Spell costs (4)", "Per cast", "Deposit", "Needs review", "Waived", "Material text"]) {
    assert.ok(costs.includes(label), label);
  }
  assert.ok(!costs.includes("Set override") && !costs.includes(">Salt<"));
  assert.ok(statement(actor).includes("Withdraw 150 gp"));
  game.user.isGM = true;
  assert.ok(statement(actor, "costs").includes("Set override"));
});
