import assert from "node:assert/strict";
import { test } from "node:test";
import { card } from "../scripts/card.mjs";
import { cardNumber } from "../scripts/card-number.mjs";

globalThis.game = { i18n: { lang: "en" } };

function character(id, createdTime = 0) {
  return {
    id, name: "Elara Moonfall", type: "character", _stats: { createdTime },
    system: { currency: { gp: 625 } },
    getFlag(scope, key) { return this[key]; },
    async setFlag(scope, key, value) { this[key] = value; }
  };
}

async function loadWorld(actors, client, gm) {
  let hooks = new Map();
  globalThis.Hooks = {
    once: (name, callback) => hooks.set(name, callback),
    on: (name, callback) => hooks.set(name, callback)
  };
  game.actors = { contents: actors.slice() };
  game.user = { isActiveGM: gm };
  let api = await import(`../scripts/card-number.mjs?client=${client}`);
  api.registerCardNumbers();
  hooks.get("ready")();
  return { number: api.cardNumber, create: hooks.get("createActor"), remove: hooks.get("deleteActor") };
}

test("one number survives reloads, renames, balance changes and token use", async () => {
  let actor = character("ElaraMoonfall001");
  let initial = "0020 5991 8156 4893";
  let gm = await loadWorld([actor], "gm", true);
  assert.equal(gm.number(actor), initial);
  assert.equal(actor.card, undefined);
  actor.name = "Elara of Waterdeep";
  actor.system.currency.gp = 0;
  let player = await loadWorld([actor], "player", false);
  assert.equal(player.number(actor), initial);
  assert.equal(player.number({ id: "unlinked", token: { actorId: actor.id } }), initial);
  let copy = { ...actor, id: "ElaraMoonfall002" };
  player.create(copy);
  assert.notEqual(player.number(copy), initial);
});

test("two colliding IDs stay distinct across clients, deletion, duplication and reload", async () => {
  let first = character("08cb8caedf13f88a", 1);
  let second = character("e5a04cea7cf43bf2", 2);
  assert.equal(cardNumber(first), cardNumber(second));
  let gm = await loadWorld([first], "issue", true);
  let original = gm.number(first);
  gm.create(second);
  let alternate = gm.number(second);
  assert.notEqual(original, alternate);
  assert.equal(gm.number(first), original);
  assert.equal(second.card.actorId, second.id);
  let player = await loadWorld([second, first], "observer", false);
  assert.equal(player.number(second), alternate);
  assert.equal(player.number(first), original);
  gm.remove(first);
  let copy = { ...second, id: "CopiedActor00001" };
  let reload = await loadWorld([copy, second], "reload", true);
  assert.equal(reload.number(second), alternate);
  assert.notEqual(reload.number(copy), alternate);
  assert.equal(reload.number(copy), cardNumber(copy));
});

test("savings and authorization share one card face with escaped, current lettering", () => {
  let actor = character("ElaraMoonfall001");
  let savings = card(actor, "In savings", "150 gp", "In purse");
  let charge = card(actor, "Charge", "300 gp", "In purse");
  let svg = markup => decodeURIComponent(markup.match(/charset=utf-8,([^"]+)/)[1]);
  assert.equal(svg(savings), svg(charge));
  assert.match(savings, /0020 5991 8156 4893/);
  assert.match(svg(charge), /ELARA MOONFALL/);
  for (let group of cardNumber(actor).split(" ")) assert.ok(svg(charge).includes(`>${group}</text>`));
  assert.match(charge, /300 gp/);
  actor.name = "A&B <mage> \"Moon\"";
  let changed = card(actor, "In savings", "150 gp", "In purse");
  assert.match(svg(changed), /A&amp;B &lt;MAGE&gt; &quot;MOON&quot;/);
  assert.match(changed, /0020 5991 8156 4893/);
  assert.doesNotMatch(changed, /<mage>/);
});
