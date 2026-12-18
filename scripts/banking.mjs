import { coins, requiredDeposit, resolvePrice, totalPrice } from "./pricing.mjs";

export let ID = "arcane-express";

export function copperField() {
  return new foundry.data.fields.NumberField({ required: true, nullable: false, min: 0, max: Number.MAX_SAFE_INTEGER, integer: true, initial: 0 });
}
let depositsPath = `flags.${ID}.deposits`;
let pending = new Map();

export function gold(cp) {
  return `${(cp / 100).toLocaleString(game.i18n.lang, { maximumFractionDigits: 2 })} gp`;
}

function validate(cp) {
  if (!Number.isSafeInteger(cp) || cp < 0) throw new Error("Invalid account balance.");
  return cp;
}

export function balance(actor) {
  let total = 0;
  for (let [coin, value] of Object.entries(coins)) {
    total += validate(actor.system.currency[coin] ?? 0) * value;
  }
  return validate(total);
}

function payChange(purse, cp) {
  for (let coin of ["gp", "sp", "cp"]) {
    let count = Math.floor(cp / coins[coin]);
    purse[coin] = (purse[coin] ?? 0) + count;
    cp -= count * coins[coin];
  }
}

export function payment(actor, cp) {
  let remaining = validate(cp);
  let available = balance(actor);
  if (available < cp) throw new Error(`Insufficient funds. You need ${gold(cp - available)} more in your purse.`);
  let purse = { ...actor.system.currency };
  if (cp % 100 === 0 && purse.gp >= cp / 100) return { "system.currency.gp": purse.gp - cp / 100 };
  for (let [coin, value] of Object.entries(coins)) {
    let count = Math.min(purse[coin] ?? 0, Math.floor(remaining / value));
    if (!count) continue;
    purse[coin] -= count;
    remaining -= count * value;
  }
  if (remaining) {
    let coin = ["sp", "ep", "gp", "pp"].find(key => purse[key] > 0 && coins[key] > remaining);
    if (!coin) throw new Error("Unable to make change.");
    purse[coin]--;
    payChange(purse, coins[coin] - remaining);
  }
  return currencyChanges(actor, purse);
}

function currencyChanges(actor, purse) {
  let updates = {};
  for (let coin of Object.keys(coins)) {
    if (purse[coin] !== actor.system.currency[coin]) updates[`system.currency.${coin}`] = validate(purse[coin]);
  }
  return updates;
}

export function credit(actor, cp) {
  validate(balance(actor) + validate(cp));
  let purse = { ...actor.system.currency };
  payChange(purse, cp);
  return currencyChanges(actor, purse);
}

export function purseTransfer(sender, recipient, cp) {
  if (!sender?.id || !recipient?.id || sender.id === recipient.id) throw new Error("Choose another character.");
  if (!validate(cp)) throw new Error("Enter a positive amount.");
  return [
    { _id: sender.id, ...payment(sender, cp) },
    { _id: recipient.id, ...credit(recipient, cp) }
  ];
}

export function componentPolicy() {
  return { minimumCp: game.settings.get(ID, "minimumCp"), exemptEquipment: game.settings.get(ID, "exemptEquipment") };
}

export function price(item) {
  return resolvePrice(item, game.settings.get(ID, "overrides"), game.settings.get(ID, "underwriting"), componentPolicy());
}

export function terms(item) {
  let quote = price(item);
  return quote?.waived ? null : quote;
}

export function castingTerms(item) {
  if (item?.type !== "spell" || item.getFlag?.("dnd5e", "cachedFor") || item.getFlag?.("dnd5e", "spellLevel")) return null;
  let floor = game.settings.get(ID, item.system.level === 0 ? "cantripMinimum" : "spellMinimum");
  if (!Number.isSafeInteger(floor) || floor <= 0) return terms(item);
  let quote = resolvePrice(item, game.settings.get(ID, "overrides"), game.settings.get(ID, "underwriting"),
    { ...componentPolicy(), allowWaiver: true });
  if (quote?.waived && ["GM ruling", "Name override", "Identifier override"].includes(quote.source)) return null;
  if (!quote || quote.waived) return { cp: 0, consumed: true, source: "Casting minimum", floor };
  return { ...quote, floor };
}

export function accounts(actor) {
  return actor.getFlag(ID, "deposits") ?? {};
}

export function deposited(actor, id) {
  return validate(accounts(actor)[id]?.cp ?? 0);
}

export function commitments(actor, id) {
  return accounts(actor)[id]?.committed ?? [];
}

export function available(actor, id) {
  return validate(deposited(actor, id) - commitments(actor, id).reduce((sum, entry) => sum + validate(entry.cp), 0));
}

export function withdrawalRule(actor, id) {
  let item = actor.items.get(id);
  let policy = item ? terms(item)?.withdrawal : accounts(actor)[id]?.withdrawal;
  return policy || game.settings.get(ID, "withdrawal");
}

export function postDeposit(quote, key, now) {
  let { actor, item, commit, consumeDeposit } = quote;
  if (quote.recall) {
    let record = commitments(actor, item.id).find(row => row.key === quote.recall && row.named);
    if (!record || record.cp !== quote.cp) throw new Error("The selected sapphire is no longer available.");
    return resolveChanges(actor, item.id, record, "consume");
  }
  let cp = requiredDeposit(quote);
  if (!cp || (!commit && !consumeDeposit)) return {};
  if (available(actor, item.id) < cp) throw new Error("Insufficient uncommitted savings.");
  let path = `${depositsPath}.${item.id}`;
  let held = deposited(actor, item.id);
  if (consumeDeposit) return { [path + ".cp"]: held - cp };
  let prior = commitments(actor, item.id);
  if (commit === "single" && prior.length) throw new Error("This spell already has an active commitment.");
  let entry = { key, cp, started: now, label: quote.selection?.label || item.name, named: commit === "named",
    origin: item.uuid, activity: quote.activityId };
  return { [path + ".committed"]: [...prior, entry] };
}

export async function resolveCommitment(actor, id, key, decision) {
  let prior = commitments(actor, id);
  let entry = prior.find(record => record.key === key);
  if (!entry || !["release", "consume"].includes(decision)) throw new Error("This commitment is no longer available.");
  if (!game.user.isGM && !(actor.isOwner && entry.named && decision === "consume")) throw new Error("Ask a GM to review this deposit.");
  await write(actor, resolveChanges(actor, id, entry, decision));
}

function resolveChanges(actor, id, entry, decision) {
  available(actor, id);
  let path = `${depositsPath}.${id}`;
  let changes = { [path + ".committed"]: commitments(actor, id).filter(row => row.key !== entry.key) };
  if (decision === "consume") changes[path + ".cp"] = deposited(actor, id) - entry.cp;
  return changes;
}

export function reserve(actor, transaction) {
  if (pending.has(actor.uuid)) throw new Error("A payment is still processing. Please try again shortly.");
  pending.set(actor.uuid, transaction);
}

export function release(actor, transaction) {
  if (pending.get(actor.uuid) === transaction) pending.delete(actor.uuid);
}

export async function transfer(actor, id, action, expected, selection) {
  if (!actor.isOwner || !/^[A-Za-z0-9]{16}$/.test(id)) throw new Error("Account unavailable.");
  let held = deposited(actor, id);
  let updates;
  if (action === "withdraw") {
    let free = available(actor, id);
    if (!free || free !== expected) throw new Error("The deposit has changed. Check the current balance.");
    if (withdrawalRule(actor, id) === "gm" && !game.user.isGM) {
      let gm = game.users.activeGM;
      if (!gm || !game.user.hasPermission("QUERY_USER")) throw new Error("An active GM and Query User permission are required.");
      let result = await gm.query(ID + ".withdraw", { actorUuid: actor.uuid, id, cp: free }, { timeout: 65000 });
      if (result !== true) throw new Error("Withdrawal was not approved.");
      if (!actor.isOwner || held !== deposited(actor, id) || free !== available(actor, id)) throw new Error("Account changed. Request withdrawal again.");
    }
    updates = credit(actor, free);
    if (held === free) updates[`${depositsPath}.-=${id}`] = null;
    else updates[`${depositsPath}.${id}.cp`] = held - free;
  } else if (action === "deposit") {
    let item = actor.items.get(id);
    let quote = totalPrice(terms(item), selection);
    let target = requiredDeposit(quote);
    let free = available(actor, id);
    if (!quote || quote.manual || target <= free || target - free !== expected
      || (quote.commit === "single" && commitments(actor, id).length)) {
      throw new Error("The deposit amount has changed. Check the current cost.");
    }
    updates = payment(actor, expected);
    updates[`${depositsPath}.${id}`] = { ...accounts(actor)[id], cp: validate(held + expected), name: item.name, withdrawal: quote.withdrawal ?? null };
  } else throw new Error("Unknown transfer.");
  return write(actor, updates);
}

async function write(actor, updates) {
  reserve(actor, updates);
  try {
    if (!await actor.update(updates)) throw new Error("Transfer cancelled.");
  } finally {
    release(actor, updates);
  }
}
