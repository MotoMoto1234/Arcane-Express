import { ID, balance, payment, reserve, release } from "./banking.mjs";

export let levels = ["None", "Low", "Medium", "Heavy"];
export let defaultRates = {
  common: [100, 250, 500], uncommon: [200, 500, 1000], rare: [400, 1000, 2000],
  veryRare: [800, 2000, 4000], legendary: [1600, 4000, 8000]
};

export function copper(text) {
  let value = String(text).trim();
  let cp = Math.round(Number(value) * 100);
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(value) || !Number.isSafeInteger(cp)) {
    throw new Error("Enter a nonnegative gp amount with up to two decimal places.");
  }
  return cp;
}

export function equipment(actor) {
  return [...actor.items].filter(item => ["weapon", "equipment"].includes(item.type)
    && !["natural", "unarmed"].includes(item.system.type?.value) && item.system.quantity !== 0)
    .map(item => ({
      itemId: item.id, name: item.name, img: item.img, rarity: item.system.rarity || "common",
      type: item.system.type?.value || item.type, equipped: !!item.system.equipped, usage: 0
    }));
}

export function amount(item, rates) {
  if (!item.usage) return 0;
  if (item.override !== undefined) return item.override;
  return Object.hasOwn(defaultRates, item.rarity) ? rates[item.rarity]?.[item.usage - 1] : undefined;
}

export function sum(items) {
  let total = 0;
  for (let { cp } of items) {
    if (!Number.isSafeInteger(cp) || cp < 0) throw new Error("Check each equipment charge.");
    total += cp;
    if (!Number.isSafeInteger(total)) throw new Error("The statement total is too large.");
  }
  return total;
}

export function draft(items, rates) {
  return items.map(item => ({ ...item, cp: amount(item, rates) }));
}

export function upkeepEnabled() {
  return game.settings.get(ID, "equipmentUpkeep");
}

export function invoices(actor) {
  return actor.getFlag(ID, "invoices") ?? {};
}

function verify(actor, id) {
  if (!upkeepEnabled()) throw new Error("Equipment upkeep is disabled.");
  if (!actor?.isOwner || actor.type !== "character" || actor.isToken || actor.pack || game.actors.get(actor.id) !== actor
    || !/^[A-Za-z0-9]{16}$/.test(id)) throw new Error("This account is unavailable.");
}

export async function issue(actor, bill) {
  verify(actor, bill.id);
  if (!game.user.isGM) throw new Error("Only the GM can issue a statement.");
  if (!bill.event.trim() || !bill.cp || sum(bill.items) !== bill.cp) throw new Error("Check the statement before issuing.");
  if (invoices(actor)[bill.id]) throw new Error("This statement was already issued.");
  let current = equipment(actor);
  if (current.length !== bill.items.length || current.some((row, i) =>
    Object.keys(row).some(k => k !== "usage" && row[k] !== bill.items[i][k]))) {
    throw new Error(actor.name + "’s equipment changed. Reopen the assessment to review it.");
  }
  let saved = await actor.update({ [`flags.${ID}.invoices.${bill.id}`]: bill });
  if (!saved || !invoices(actor)[bill.id]) throw new Error("Statement could not be issued to " + actor.name + ".");
}

export async function payInvoice(actor, bill, expectedBalance) {
  verify(actor, bill.id);
  let current = invoices(actor)[bill.id];
  if (!current || current.cp !== bill.cp || current.created !== bill.created || !current.cp || sum(current.items) !== current.cp) {
    throw new Error("The statement changed or was already paid. Reopen the account.");
  }
  if (balance(actor) !== expectedBalance) throw new Error("Your purse changed. Review the payment again.");
  let changes = payment(actor, current.cp);
  changes[`flags.${ID}.invoices.-=${bill.id}`] = null;
  reserve(actor, changes);
  try {
    if (!await actor.update(changes)) throw new Error("Payment cancelled.");
    if (invoices(actor)[bill.id] || balance(actor) !== expectedBalance - current.cp) {
      throw new Error("Payment could not be confirmed. Check your purse and outstanding invoices.");
    }
  } finally {
    release(actor, changes);
  }
}
