import assert from "node:assert/strict";
import { test } from "node:test";
import { castPrice, resolvePrice, rulingPrice, suggestedCount } from "../scripts/pricing.mjs";
import { available, postDeposit, resolveCommitment, transfer } from "../scripts/banking.mjs";
import { matchEffect } from "../scripts/commitments.mjs";
import { inspect } from "../scripts/audit.mjs";

let id = "Spell00000000001";

test("startup and a burst of spell imports produce a single active-GM summary", async t => {
  let hooks = new Map(), scheduled = new Set(), notices = [];
  globalThis.Hooks = { on: (key, fn) => hooks.set(key, fn), once: (key, fn) => hooks.set(key, fn) };
  let docs = [];
  let pack = { collection: "dnd5e.spells24", documentName: "Item", visible: true, metadata: {}, title: "Spells",
    getIndex: async () => docs, getUuid: key => "Compendium.dnd5e.spells24.Item." + key };
  let packs = [pack];
  packs.get = () => pack;
  let settings = { notifyChanges: true, underwriting: { setup: "complete", packs: [pack.collection], reviewed: [] }, overrides: [] };
  globalThis.game = { user: { isActiveGM: true }, packs, settings: { settings: new Set(), get: (_, k) => settings[k] } };
  globalThis.ui = { notifications: { info: msg => notices.push(msg), warn: msg => assert.fail(msg) } };
  await import("../scripts/underwriting.mjs");
  t.mock.method(globalThis, "setTimeout", (fn, ms) => { let job = { fn, ms }; scheduled.add(job); return job; });
  t.mock.method(globalThis, "clearTimeout", job => scheduled.delete(job));
  hooks.get("ready")();
  assert.equal([...scheduled][0].ms, 2000);
  for (let i = 0; i < 20; i++) {
    docs.push({ ...spell("2 gp per creature", "test-" + i), _id: String(i) });
    hooks.get("updateCompendium")(pack);
  }
  hooks.get("ddb-importer.spellsCompendiumUpdateComplete")();
  assert.equal(scheduled.size, 1);
  assert.equal([...scheduled][0].ms, 1800);
  let flush = async () => {
    let [job] = scheduled;
    scheduled.clear();
    job.fn();
    await new Promise(resolve => setImmediate(resolve));
  };
  await flush();
  assert.equal(notices.length, 1);
  assert.match(notices[0], /\(20\)/);
  hooks.get("updateCompendium")(pack);
  await flush();
  assert.equal(notices.length, 1);
  for (let name of ["Delay", "Chorus of the Lost", "Insect Plague"]) {
    docs.push({ ...spell("a bell", "new-spell", name), _id: name });
  }
  for (let name of ["Arcane Hand", "Bigby's Hand"]) {
    docs.push({ ...spell("a glove", "arcane-hand", name), _id: name });
  }
  hooks.get("updateCompendium")(pack);
  await flush();
  assert.equal(notices.length, 2);
  assert.match(notices[1], /\(1\)/);
  docs.reverse();
  hooks.get("updateCompendium")(pack);
  await flush();
  assert.equal(notices.length, 2);
  hooks.get("updateCompendium")({ collection: "midi-qol.midiqol-sample-items" });
  game.user.isActiveGM = false;
  hooks.get("updateCompendium")(pack);
  assert.equal(scheduled.size, 0);
});
function spell(value, identifier = "example", name = "Example") {
  return { id, type: "spell", name, uuid: "Actor.test.Item." + id,
    system: { materials: { value, consumed: false, cost: 0 }, identifier, properties: new Set(["material"]) } };
}

test("component floor is inclusive and never charges an unpriced spell", () => {
  let quote = (value, minimumCp) => resolvePrice(spell(value), [], {}, { minimumCp });
  assert.equal(quote("1 copper piece", 1).cp, 1);
  assert.equal(quote("2 copper pieces", 3).waived, true);
  assert.equal(quote("1 gp", 100).cp, 100);
  assert.equal(quote("a pinch of soot", 100), null);
  let dagger = spell("a dagger worth at least 1 cp");
  assert.equal(resolvePrice(dagger).waived, true);
  assert.equal(resolvePrice(dagger, [], {}, { exemptEquipment: false }).cp, 1);
  assert.equal(resolvePrice(spell("a miniature sword worth 250+ GP")).cp, 25000);
  assert.equal(resolvePrice(spell("a dagger encrusted in jewels worth 100+ GP")).cp, 10000);
  let explicit = [{ by: "identifier", key: "example", cost: 1, mode: "charge" }];
  assert.equal(resolvePrice(dagger, explicit, {}, { minimumCp: 500 }).cp, 100);
  dagger.system.properties.clear();
  assert.equal(resolvePrice(dagger, explicit), null);
});

test("standard ritual, sapphire and jar policies need no saved rulings and yield to overrides", () => {
  for (let [name, key, value, gp, policy] of [
    ["Forbiddance", "forbiddance", "ruby dust worth 1,000+ GP", 1000, { purpose: "ritual" }],
    ["Drawmij’s Instant Summons", "instant-summons", "a sapphire worth 1,000+ GP", 1000, { commit: "named" }],
    ["Magic Jar", "magic-jar", "a gem, crystal, or reliquary worth 500+ GP", 500, { commit: "single" }]
  ]) {
    let item = spell(value, key, name);
    item.system.source = { rules: "2024" };
    let quote = resolvePrice(item);
    assert.deepEqual(quote, { cp: gp * 100, consumed: false, source: "Built-in default", ...policy });
    let override = { by: "identifier", key, cost: gp, mode: "deposit" };
    assert.deepEqual(resolvePrice(item, [override]), { cp: gp * 100, consumed: false, source: "Identifier override" });
    item.system.materials.value += " for an alternate casting";
    assert.notEqual(resolvePrice(item).source, "Built-in default");
    item.system.properties.clear();
    assert.equal(resolvePrice(item), null);
  }
});

test("casting purposes, target suggestions and exceptional deposits follow the selected ruling", () => {
  let ritual = rulingPrice({ mode: "deposit", amount: 1000, purpose: "ritual", commit: "multiple" });
  assert.throws(() => castPrice(ritual));
  assert.equal(castPrice(ritual, { purpose: "standard" }).consumeDeposit, undefined);
  assert.equal(castPrice(ritual, { purpose: "complete" }).consumeDeposit, true);
  let controlled = rulingPrice({ mode: "reserve", amount: 75, unit: "CR", purpose: "reassert" });
  assert.equal(castPrice(controlled, { purpose: "reassert" }).cp, 0);
  assert.equal(castPrice(controlled, { purpose: "standard", count: 4 }).cp, 30000);
  assert.equal(castPrice(controlled, { purpose: "standard", count: 0.125 }).cp, 938);
  assert.equal(castPrice(controlled, { purpose: "standard", count: 1.25 }).cp, 9375);
  for (let count of [0, 0.1, "0.5", -0.125]) assert.throws(() => castPrice(controlled, { purpose: "standard", count }));
  let actor = { uuid: "Actor.a" }, targets = new Set([{ actor: { uuid: "Actor.b" } }]);
  let travel = rulingPrice({ mode: "variable", amount: 1100, unit: "target", includeCaster: true });
  assert.equal(suggestedCount(travel, targets, actor), 2);
  targets.add({ actor });
  assert.equal(suggestedCount(travel, targets, actor), 2);
  assert.equal(castPrice(travel, { count: 3 }).cp, 330000);
  assert.equal(rulingPrice({ mode: "deposit", amount: 50 }).commit, undefined);
  assert.equal(inspect(spell("a sapphire worth 1,000+ GP", "instant-summons", "Drawmij’s Instant Summons")).suggestion.commit, "named");
  assert.equal(inspect(spell("a gold coin", "compel-avarice", "Compel Avarice")).plan[2], 1);
  assert.equal(inspect(spell("a gold coin", "compel-avarice", "Compel Avarice"), { minimumCp: 101 }).plan, null);
  assert.equal(inspect(spell("a couple of copper coins", "conjure-ferryman", "Conjure Ferryman")).plan[2], 0.02);
});

test("named commitments remain isolated and cannot also be withdrawn", async () => {
  let item = spell("a sapphire worth 1000 gp");
  let record = { cp: 200000, name: item.name };
  let actor = {
    isOwner: true, uuid: "Actor.test", items: new Map([[id, item]]), getFlag: () => ({ [id]: record }),
    system: { currency: { gp: 0 } }, async update(data) {
      for (let [path, value] of Object.entries(data)) {
        if (path.startsWith("system.currency.")) this.system.currency[path.split(".").at(-1)] = value;
        else record[path.split(".").at(-1)] = value;
      }
      return true;
    }
  };
  globalThis.game = { user: { isGM: false }, settings: { get: (_, k) => k === "overrides" ? [] : undefined } };
  let quote = { actor, item, activityId: "activity", ...rulingPrice({ mode: "deposit", amount: 1000, commit: "named" }) };
  assert.throws(() => castPrice(quote, { label: " " }));
  await actor.update(postDeposit(castPrice(quote, { label: "Book" }), "book", 100));
  await actor.update(postDeposit(castPrice(quote, { label: "Chest" }), "chest", 150));
  assert.equal(available(actor, id), 0);
  assert.throws(() => postDeposit(quote, "duplicate", 200));
  await assert.rejects(transfer(actor, id, "withdraw", 200000));
  let effect = { origin: item.uuid, _stats: { createdTime: 130 } };
  assert.equal(matchEffect(effect, actor, id).key, "book");
  assert.equal(matchEffect({ ...effect, origin: "unrelated" }, actor, id), undefined);
  await assert.rejects(resolveCommitment(actor, id, "book", "release"));
  await resolveCommitment(actor, id, "book", "consume");
  assert.equal(record.cp, 100000);
  assert.equal(available(actor, id), 0);
  await assert.rejects(resolveCommitment(actor, id, "book", "consume"));
  game.user.isGM = true;
  await resolveCommitment(actor, id, "chest", "release");
  assert.equal(available(actor, id), 100000);
  assert.equal(actor.system.currency.gp, 0);
  let completion = postDeposit({ ...quote, consumeDeposit: true, commit: undefined }, "unused", 220);
  await actor.update(completion);
  assert.equal(available(actor, id), 0);
  assert.equal(actor.system.currency.gp, 0);
});
