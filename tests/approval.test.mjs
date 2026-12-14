import assert from "node:assert/strict";
import { test } from "node:test";
import { approve } from "../scripts/teller.mjs";

globalThis.game = { i18n: { lang: "en" } };
let caster = { id: "ElaraMoonfall001", name: "Elara", system: { currency: { gp: 300 } } };
let spell = { name: "Revivify" };

test("only an expired approval timer reports a timeout, even after a redraw", async t => {
  let timers = new Set();
  t.mock.method(globalThis, "setTimeout", (callback, delay) => {
    assert.equal(delay, 60000);
    timers.add(callback);
    return callback;
  });
  t.mock.method(globalThis, "clearTimeout", timer => timers.delete(timer));
  let respond;
  let DialogV2 = {
    wait({ render }) {
      return new Promise(resolve => {
        respond = resolve;
        let dialog = { close: () => resolve(null) };
        render(null, dialog);
        render(null, dialog);
      });
    }
  };
  globalThis.foundry = { applications: { api: { DialogV2 } } };
  for (let [choice, expected] of [["decline", false], [null, false], ["approve", true], ["expire", "timeout"]]) {
    let result = approve(caster, spell, 30000, 60000);
    assert.equal(timers.size, 1);
    if (choice === "expire") timers.values().next().value();
    else respond(choice);
    assert.equal(await result, expected);
    assert.equal(timers.size, 0);
  }
  let local = approve(caster, spell, 30000);
  assert.equal(timers.size, 0);
  respond("approve");
  assert.equal(await local, true);
});
