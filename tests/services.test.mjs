import { test } from "node:test";
import assert from "node:assert/strict";
import { castingTerms } from "../scripts/banking.mjs";
import { applyMinimum, castPrice, requiredDeposit } from "../scripts/pricing.mjs";
import { recipientGroups } from "../scripts/transfers.mjs";

let settings = { overrides: [], spellMinimum: 100, cantripMinimum: 3 };
globalThis.game = { settings: { get: (_, key) => settings[key] } };
let spell = level => ({ type: "spell", name: "Test", system: { level, properties: new Set() } });

test("the optional minimum reaches unpriced spells with separate cantrip rates and respects waivers", () => {
  assert.equal(applyMinimum(castingTerms(spell(0))).cp, 3);
  assert.equal(applyMinimum(castingTerms(spell(5))).cp, 100);
  for (let flag of ["cachedFor", "spellLevel"]) {
    assert.equal(castingTerms({ ...spell(1), getFlag: (_, key) => flag === key }), null);
  }
  settings.overrides = [{ by: "name", key: "Test", cost: 0, mode: "charge" }];
  assert.equal(castingTerms(spell(1)), null);
  settings.overrides = [];
  settings.cantripMinimum = 0;
  assert.equal(castingTerms(spell(0)), null);
});

test("one minimum per cast after quantity, with independent deposits and no surcharge above the floor", () => {
  let charge = { consumed: true, cp: 50, floor: 100, unit: "target", hold: 2500 };
  assert.equal(applyMinimum(castPrice(charge, { count: 3 })).cp, 150);
  assert.equal(applyMinimum(castPrice(charge, { count: 1 })).cp, 100);
  let deposit = applyMinimum(castPrice({ ...charge, consumed: false, hold: undefined }, { count: 3 }));
  assert.equal(deposit.cp, 100);
  assert.equal(requiredDeposit(deposit), 150);
  assert.equal(requiredDeposit(applyMinimum(charge)), 2500);
  assert.equal(applyMinimum({ cp: 30000, consumed: true, floor: 100 }).cp, 30000);
});

test("the last ritual only spends the difference and free follow-ups stay exempt", () => {
  let ritual = { cp: 100000, floor: 120000, consumed: false, purpose: "ritual" };
  let final = applyMinimum(castPrice(ritual, { purpose: "complete" }));
  assert.equal(requiredDeposit(final), 100000);
  assert.equal(final.cp, 20000);
  assert.ok(final.consumed && final.consumeDeposit);
  assert.equal(applyMinimum(castPrice({ ...ritual, floor: 100 }, { purpose: "complete" })).consumed, false);
  assert.equal(applyMinimum(castPrice({ ...ritual, purpose: "reassert" }, { purpose: "reassert" })).cp, 0);
  assert.equal(applyMinimum({ ...ritual, recall: "test" }).consumed, false);
});

test("recipient groups follow assignments, primary party and minions with no duplicates or GM-only actors", () => {
  let actor = (name, type, owners) => ({ name, id: name, type, system: { currency: {} },
    testUserPermission: (user, level) => level === "OWNER" && owners.includes(user.id) });
  let sender = actor("Sender", "character", ["one"]);
  let recipient = actor("Zora", "character", ["one", "two"]);
  let party = actor("Party", "group", []);
  let other = actor("Alt", "character", ["one"]);
  let npc = actor("Companion", "npc", ["two"]);
  let hidden = actor("Hidden", "npc", ["gm"]);
  game.users = [{ id: "gm", isGM: true, role: 4, character: hidden }, { id: "one", role: 1, character: sender },
    { id: "two", role: 1, character: recipient, active: false }, { id: "three", role: 1, character: null }];
  game.actors = [npc, hidden, party, actor("Other party", "group", ["one"]), sender, other, recipient,
    { ...npc, id: "token", isToken: true }, { ...npc, id: "missing", system: {} }];
  game.actors.party = party;
  assert.deepEqual(recipientGroups(sender), [["Assigned characters", [recipient]], ["Primary party", [party]], ["Minions", [other, npc]]]);
  game.actors.party = null;
  assert.deepEqual(recipientGroups(sender), [["Assigned characters", [recipient]], ["Minions", [other, npc]]]);
  game.users[2].character = null;
  assert.deepEqual(recipientGroups(sender), [["Minions", [other, npc, recipient]]]);
  game.actors = [sender, hidden];
  assert.deepEqual(recipientGroups(sender), []);
});
