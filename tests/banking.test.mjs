import { test } from "node:test";
import assert from "node:assert/strict";
import { balance, deposited, payment, purseTransfer, terms, transfer } from "../scripts/banking.mjs";

globalThis.game = { i18n: { lang: "en" }, settings: { get: () => [] } };

function spell(cost, consumed, value = "", identifier = "") {
  return { type: "spell", system: { identifier, properties: new Set(["material"]), materials: { cost, consumed, value } } };
}

function customer(currency) {
  let deposits = {};
  return {
    uuid: "Actor.test", isOwner: true, items: new Map(), system: { currency },
    getFlag: () => deposits,
    async update(changes) {
      for (let [key, value] of Object.entries(changes)) {
        let field = key.split(".").at(-1);
        if (key.startsWith("system.currency.")) currency[field] = value;
        else if (field.startsWith("-=")) delete deposits[field.slice(2)];
        else deposits[field] = value;
      }
      return this;
    }
  };
}

test("a transfer makes exact change and preserves both characters’ savings", async () => {
  let sender = Object.assign(customer({ pp: 1, ep: 1, gp: 0, sp: 0, cp: 0 }), { id: "sender" });
  let recipient = Object.assign(customer({ gp: 1, sp: 0, cp: 0 }), { id: "recipient" });
  sender.getFlag().orb = { cp: 5000 };
  recipient.getFlag().orb = { cp: 2000 };
  let plan = purseTransfer(sender, recipient, 689);
  assert.equal(balance(sender), 1050);
  for (let { _id, ...changes } of plan) {
    assert.ok(Object.keys(changes).every(key => key.startsWith("system.currency.")));
    await (_id === sender.id ? sender : recipient).update(changes);
  }
  assert.equal(balance(sender), 361);
  assert.equal(balance(recipient), 789);
  assert.equal(deposited(sender, "orb"), 5000);
  assert.equal(deposited(recipient, "orb"), 2000);
  for (let invalid of [0, -1, 0.5, NaN, 362, "1"]) assert.throws(() => purseTransfer(sender, recipient, invalid));
  assert.throws(() => purseTransfer(sender, sender, 1));
  assert.throws(() => purseTransfer(sender, { ...recipient, system: { currency: { cp: Number.MAX_SAFE_INTEGER } } }, 1));
});

test("priced materials use the spell fields and recognize V13 compendium exceptions", () => {
  assert.equal(terms(spell(0, true, "a diamond worth 300+ GP")).cp, 30000);
  assert.equal(terms(spell(100, true, "Diamonds worth 300gp", "revivify")).cp, 30000);
  assert.equal(terms(spell(100, true, "Diamonds worth 300gp", "other")).manual, true);
  assert.deepEqual(terms(spell(0, false, "a diamond worth 50+ GP")), { cp: 5000, consumed: false, source: "Material text" });
  assert.equal(terms(spell(0, true, "dust worth at least 1,500 gp")).cp, 150000);
  assert.equal(terms(spell(0, true, "a pinch of soot")), null);
  assert.equal(terms(spell(0, true, "50 gp each")).manual, true);
  assert.equal(terms(spell(0, false, "50 gp and 500 gp")).manual, true);
  assert.equal(terms(spell(0.25, true)).cp, 25);
  assert.equal(terms(spell(0.001, true)).manual, true);
  let free = spell(200, true);
  free.system.properties.clear();
  assert.equal(terms(free), null);
});

test("exact GP, mixed coins, change and insufficient funds", () => {
  assert.deepEqual(payment(customer({ gp: 320, pp: 40 }), 30000), { "system.currency.gp": 20 });
  assert.deepEqual(payment(customer({ gp: 299, pp: 1 }), 30000), { "system.currency.pp": 0, "system.currency.gp": 9 });
  assert.throws(() => payment(customer({ gp: 299 }), 30000), /Insufficient/);
  assert.throws(() => payment(customer({ cp: -1 }), 2), /Invalid/);
});

test("every payment preserves value to the copper without negative coins", async () => {
  for (let seed = 1; seed <= 500; seed++) {
    let coins = { pp: seed % 4, gp: seed % 15, ep: seed % 6, sp: seed % 11, cp: seed % 13 };
    for (let ratio of [0.01, 0.25, 0.71, 0.99, 1]) {
      let actor = customer({ ...coins });
      let before = balance(actor);
      let due = Math.ceil(before * ratio);
      let changes = payment(actor, due);
      assert.equal(balance(actor), before);
      await actor.update(changes);
      assert.equal(balance(actor), before - due);
    }
  }
});

test("funds stay with each spell, survive deletion, and return on withdrawal", async () => {
  let actor = customer({ gp: 100 });
  let id = "abcdefgh12345678";
  let other = "abcdefgh12345679";
  actor.items.set(id, spell(50, false));
  actor.items.set(other, spell(50, false));
  await transfer(actor, id, "deposit", 5000);
  assert.equal(deposited(actor, other), 0);
  assert.equal(deposited(actor, id), 5000);
  await assert.rejects(transfer(actor, id, "deposit", 5000));
  actor.items.get(id).system.materials.cost = 75;
  await transfer(actor, id, "deposit", 2500);
  assert.equal(deposited(actor, id), 7500);
  assert.equal(balance(actor), 2500);
  await assert.rejects(transfer(actor, other, "deposit", 5000));
  actor.items.delete(id);
  await transfer(actor, id, "withdraw", 7500);
  assert.equal(balance(actor), 10000);
  assert.equal(deposited(actor, id), 0);
  await assert.rejects(transfer(actor, id, "withdraw", 7500));
});

test("reject stale, unauthorized and simultaneous transfers", async () => {
  let actor = customer({ gp: 100 });
  let id = "abcdefgh12345678";
  actor.items.set(id, spell(50, false));
  actor.isOwner = false;
  await assert.rejects(transfer(actor, id, "deposit", 5000));
  actor.isOwner = true;
  await assert.rejects(transfer(actor, id, "deposit", 1000));
  let write = actor.update.bind(actor);
  let finish;
  actor.update = changes => new Promise(resolve => { finish = () => resolve(write(changes)); });
  let deposit = transfer(actor, id, "deposit", 5000);
  await assert.rejects(transfer(actor, id, "deposit", 5000), /processing/);
  finish();
  await deposit;
  assert.equal(balance(actor), 5000);
});
