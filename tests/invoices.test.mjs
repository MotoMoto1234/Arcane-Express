import { test } from "node:test";
import assert from "node:assert/strict";
import { balance } from "../scripts/banking.mjs";
import { accountInvoices, assessEquipment, openInvoice, registerEquipment } from "../scripts/equipment.mjs";
import { copper, defaultRates, draft, equipment, invoices, issue, payInvoice, sum } from "../scripts/invoices.mjs";

function fixture() {
  let flags = { invoices: {}, deposits: { orb: { cp: 5000 } } };
  let actor = {
    name: "Elara", id: "ElaraDuskvale123", uuid: "Actor.ElaraDuskvale123", type: "character", isOwner: true,
    system: { currency: { pp: 4, gp: 0, ep: 0, sp: 0, cp: 0 } },
    items: ["rare","uncommon","common",""].map((rarity,i) => ({
      id: String(i), name: "Item " + i, type: i % 2 ? "weapon" : "equipment",
      system: { rarity, equipped: i !== 3, type: {value:"test"} }
    })),
    getFlag: (_, key) => flags[key],
    async update(changes) {
      for (let [path,value] of Object.entries(changes)) {
        let key = path.split(".").at(-1);
        if (path.startsWith("system.currency.")) actor.system.currency[key] = value;
        else if (key.startsWith("-=")) delete flags.invoices[key.slice(2)];
        else flags.invoices[key] = structuredClone(value);
      }
      return actor;
    }
  };
  globalThis.game = { actors: new Map([[actor.id,actor]]), user: { isGM:true }, i18n: { lang:"en" },
    settings: { get: (_, key) => key === "equipmentUpkeep" } };
  let rows = equipment(actor);
  rows.forEach((row,i) => row.usage = 3 - i);
  let items = draft(rows,defaultRates);
  let bill = { id:"ExampleInvoice01", created:100, event:"Vault", items, cp:sum(items) };
  return { actor, bill };
}

test("upkeep defaults off, hides both account views and pauses existing invoices without spending coins", async () => {
  let { actor, bill } = fixture();
  await issue(actor, bill);
  let settings = new Map();
  let menus = new Map();
  let hooks = new Map();
  let enabled = false;
  let refreshes = 0;
  let instances = new Set();
  globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn) };
  globalThis.foundry = { applications: { instances, api: { ApplicationV2: class {} } } };
  game.settings = {
    menus,
    register: (_, key, config) => settings.set(key, config),
    registerMenu: (id, key, config) => menus.set(id + "." + key, config),
    get: (_, key) => key === "equipmentUpkeep" && enabled
  };
  registerEquipment(() => refreshes++);
  let toggle = settings.get("equipmentUpkeep");
  assert.equal(toggle.scope, "world");
  assert.equal(toggle.config, true);
  assert.equal(toggle.default, false);
  assert.equal(menus.size, 0);
  assert.equal(accountInvoices(actor), "");
  assert.equal(assessEquipment(actor), undefined);
  game.user.isGM = false;
  assert.equal(openInvoice(actor, bill.id), undefined);
  assert.equal(accountInvoices(actor), "");
  hooks.get("updateActor")(actor, { flags: { "arcane-express": { invoices: invoices(actor) } } });
  toggle.onChange(enabled = true);
  let menu = menus.get("arcane-express.equipment");
  assert.equal(menu.restricted, true);
  assert.match(accountInvoices(actor), /Outstanding invoices/);
  assert.doesNotMatch(accountInvoices(actor), /data-assess/);
  game.user.isGM = true;
  assert.match(accountInvoices(actor), /data-assess/);
  let desk = new menu.type();
  assert.equal(desk._canRender(), true);
  desk.close = () => instances.delete(desk);
  instances.add(desk);
  let dialog = { options: { classes: ["ax-upkeep-dialog"] }, close: () => instances.delete(dialog) };
  instances.add(dialog);
  let account = { options: { classes: ["arcane-express"] } };
  instances.add(account);
  toggle.onChange(enabled = false);
  assert.deepEqual([...instances], [account]);
  assert.equal(desk._canRender(), false);
  assert.equal(menus.size, 0);
  assert.equal(accountInvoices(actor), "");
  await assert.rejects(issue(actor, { ...bill, id: "ExampleInvoice02" }), /disabled/);
  await assert.rejects(payInvoice(actor, bill, 4000), /disabled/);
  assert.deepEqual(invoices(actor), { [bill.id]: bill });
  assert.equal(balance(actor), 4000);
  toggle.onChange(enabled = true);
  assert.equal(refreshes, 3);
  assert.match(accountInvoices(actor), /26 gp/);
  await payInvoice(actor, bill, 4000);
  assert.equal(balance(actor), 1400);
});

test("the preview totals 26 gp and unspecified rarity defaults to common", () => {
  let { bill } = fixture();
  assert.equal(bill.cp,2600);
  assert.deepEqual(bill.items.map(i => i.cp),[2000,500,100,0]);
  assert.equal(bill.items[3].rarity,"common");
  assert.equal(copper("1.25"),125);
  for (let x of ["-4","1e2","0.001","",Infinity]) assert.throws(()=>copper(x));
});

test("artifacts require an explicit amount and no usage always means zero", () => {
  for (let rarity of ["artifact","homebrew"]) {
    let item = { rarity, usage:2 };
    assert.throws(()=>sum(draft([item],defaultRates)));
    item.override = 715;
    assert.equal(sum(draft([item],defaultRates)),715);
    item.usage = 0;
    assert.equal(sum(draft([item],defaultRates)),0);
  }
});

test("issue requires a GM, accurate totals and unchanged equipment", async () => {
  let { actor, bill } = fixture();
  game.user.isGM = false;
  await assert.rejects(issue(actor,bill),/GM/);
  game.user.isGM = true;
  await assert.rejects(issue(actor,{...bill,cp:1}),/Check the statement/);
  actor.items.pop();
  await assert.rejects(issue(actor,bill),/equipment changed/);
  assert.deepEqual(invoices(actor),{});
  assert.equal(balance(actor),4000);
});

test("unpaid statements survive gear changes, mixed coins make change, paid invoices cannot be reused", async () => {
  let { actor, bill } = fixture();
  let second = { ...bill,id:"ExampleInvoice02" };
  await issue(actor,bill);
  await issue(actor,second);
  await assert.rejects(issue(actor,bill),/already issued/);
  actor.items.length = 0;
  game.user.isGM = false;
  await payInvoice(actor,bill,4000);
  assert.equal(balance(actor),1400);
  assert.deepEqual(Object.keys(invoices(actor)),[second.id]);
  await assert.rejects(payInvoice(actor,bill,1400),/already paid/);
  await assert.rejects(payInvoice(actor,second,1400),/Insufficient/);
  assert.equal(balance(actor),1400);
  assert.equal(actor.getFlag("arcane-express","deposits").orb.cp,5000);
  assert.equal(invoices(actor)[second.id].cp,2600);
});

test("declined writes and stale or unauthorized confirmations leave the full bill open", async () => {
  let { actor, bill } = fixture();
  await issue(actor,bill);
  actor.isOwner = false;
  await assert.rejects(payInvoice(actor,bill,4000),/unavailable/);
  actor.isOwner = true;
  await assert.rejects(payInvoice(actor,bill,3100),/purse changed/);
  actor.update = async () => null;
  await assert.rejects(payInvoice(actor,bill,4000),/cancelled/);
  assert.equal(invoices(actor)[bill.id].cp,2600);
  assert.equal(balance(actor),4000);
});
