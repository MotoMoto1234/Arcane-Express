export let ID = "arcane-express";
let coins = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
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

export function terms(item) {
  if (item?.type !== "spell" || !item.system.properties.has("material")) return null;
  let { cost, consumed, value = "" } = item.system.materials;
  let prices = Array.from(value.matchAll(/(?:^|[^\d.,])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*\+?\s*gp\b/gi),
    match => Number(match[1].replaceAll(",", "")));
  if (item.system.identifier === "revivify" && cost === 100 && prices[0] === 300 && consumed) cost = 300;
  if (!cost && prices.length) {
    if (prices.length !== 1 || /\b(each|per|for every)\b/i.test(value)) return { manual: true };
    cost = prices[0];
  }
  if (!cost) return null;
  let cp = Math.round(cost * 100);
  if (!Number.isSafeInteger(cp) || cp <= 0 || Math.abs(cost * 100 - cp) > 1e-6) return { manual: true };
  return { cp, consumed };
}

export function accounts(actor) {
  return actor.getFlag(ID, "deposits") ?? {};
}

export function deposited(actor, id) {
  return validate(accounts(actor)[id]?.cp ?? 0);
}

export function reserve(actor, transaction) {
  if (pending.has(actor.uuid)) throw new Error("A payment is still processing. Please try again shortly.");
  pending.set(actor.uuid, transaction);
}

export function release(actor, transaction) {
  if (pending.get(actor.uuid) === transaction) pending.delete(actor.uuid);
}

export async function transfer(actor, id, action, expected) {
  if (!actor.isOwner || !/^[A-Za-z0-9]{16}$/.test(id)) throw new Error("Account unavailable.");
  let held = deposited(actor, id);
  let updates;
  if (action === "withdraw") {
    if (!held || held !== expected) throw new Error("The deposit has changed. Check the current balance.");
    let purse = { ...actor.system.currency };
    balance(actor);
    payChange(purse, held);
    updates = currencyChanges(actor, purse);
    updates[`${depositsPath}.-=${id}`] = null;
  } else if (action === "deposit") {
    let item = actor.items.get(id);
    let quote = terms(item);
    if (!quote || quote.manual || quote.consumed || quote.cp <= held || quote.cp - held !== expected) {
      throw new Error("The deposit amount has changed. Check the current cost.");
    }
    updates = payment(actor, quote.cp - held);
    updates[`${depositsPath}.${id}`] = { cp: quote.cp, name: item.name };
  } else throw new Error("Unknown transfer.");
  reserve(actor, updates);
  try {
    if (!await actor.update(updates)) throw new Error("Transfer cancelled.");
  } finally {
    release(actor, updates);
  }
}
