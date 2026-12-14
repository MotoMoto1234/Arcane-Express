import { ID, deposited, gold, payment, release, reserve, terms } from "./banking.mjs";
import { approve, openAccount, refreshAccounts, registerSheets } from "./teller.mjs";
import { registerPricing } from "./overrides.mjs";
import { registerCardNumbers } from "./card-number.mjs";

let authorizations = new WeakMap();
let uses = new WeakSet();
let settlements = new WeakMap();
let query = `${ID}.payment`;
let approvalTimeout = 60000;
let queryTimeout = approvalTimeout + 5000;
let expiredMessage = "GM approval timed out. No coins or spell slots were spent.";

function setting(key) {
  return game.settings.get(ID, key);
}

function decline(message) {
  ui.notifications.warn(`Arcane Express · ${message}`);
  return false;
}

function offer(activity, usage) {
  let { actor, item } = activity;
  if (item?.type !== "spell" || !actor || setting("mode") === "off") return null;
  if (actor.type !== "character" && !(actor.type === "npc" && setting("npcs"))) return null;
  if (activity.isRider || activity.isScaledScroll || usage.cause?.activity || item.getFlag("dnd5e", "cachedFor")) return null;
  if (activity.consumption?.spellSlot === false && item.system.activities.some(other => other.consumption.spellSlot)) return null;
  let quote = terms(item);
  if (!quote) return null;
  if (quote.manual) throw new Error("Unclear component price. Ask the GM to set a total under Manage spell costs before casting.");
  let original = actor.items.get(item.id);
  let current = terms(original);
  if (quote.cp !== current?.cp || quote.consumed !== current.consumed) throw new Error("Spell details changed. Cast again.");
  return { actor, item: original, ...quote, mode: setting("mode"), activityId: activity.id };
}

function checkDeposit({ actor, item, cp }) {
  let held = deposited(actor, item.id);
  if (held >= cp) return true;
  openAccount(actor);
  return decline(`Deposit ${gold(cp - held)} more for this spell, then cast again.`);
}

async function review({ actorUuid, itemId, activityId, cp }) {
  if (!game.user.isGM || setting("mode") !== "gm" || typeof actorUuid !== "string"
    || !/^(?:Actor\.[a-zA-Z0-9]{16}|Scene\.[a-zA-Z0-9]{16}\.Token\.[a-zA-Z0-9]{16}\.Actor\.[a-zA-Z0-9]{16})$/.test(actorUuid)) return false;
  let actor = await fromUuid(actorUuid);
  if (actor?.documentName !== "Actor" || actor.pack) return false;
  let activity = actor.items.get(itemId)?.system.activities?.get(activityId);
  let quote = activity && offer(activity, {});
  if (!quote?.consumed || quote.cp !== cp) return false;
  payment(actor, cp);
  return approve(actor, quote.item, cp, approvalTimeout);
}

async function allowed({ actor, item, activityId, cp, mode }) {
  if (mode === "auto") return true;
  if (mode === "caster" || game.user.isGM) return (await approve(actor, item, cp)) === true;
  let gm = game.users.activeGM;
  if (!gm) return decline("No GM is online to authorize this payment.");
  if (!game.user.hasPermission("QUERY_USER")) return decline("The GM must enable Query User permission for payment requests.");
  ui.notifications.info("Arcane Express · Waiting for GM authorization.");
  try {
    let result = await gm.query(query, { actorUuid: actor.uuid, itemId: item.id, activityId, cp }, { timeout: queryTimeout });
    if (result === "timeout") return decline(expiredMessage);
    return result === true || decline("The GM declined or closed the request.");
  } catch (error) {
    if (/timed out|timeout/i.test(error?.message)) return decline(expiredMessage);
    console.warn("Arcane Express | GM authorization failed", error);
    return decline("GM authorization was unavailable. No payment made.");
  }
}

async function authorize({ workflow, usage }) {
  try {
    authorizations.delete(workflow);
    let quote = offer(workflow.activity, usage);
    if (!quote) return true;
    if (quote.consumed) {
      payment(quote.actor, quote.cp);
      if (!await allowed(quote)) return false;
    } else if (!checkDeposit(quote)) return false;
    authorizations.set(workflow, quote);
    return true;
  } catch (error) {
    return decline(error.message);
  }
}

function settle(activity, usage, message, updates) {
  if (!uses.has(usage) && !usage.workflow) return;
  try {
    let prior = authorizations.get(usage.workflow);
    let current = offer(activity, usage);
    if (!current && !prior) return;
    if (!current || !prior || prior.actor.uuid !== current.actor.uuid || prior.item.id !== current.item.id
      || prior.activityId !== current.activityId || prior.cp !== current.cp
      || prior.mode !== current.mode || prior.consumed !== current.consumed) {
      return decline("Missing or changed authorization. Check Midi-QOL automation and cast again.");
    }
    authorizations.delete(usage.workflow);
    if (!current.consumed) return checkDeposit(current);
    let { actor, cp } = current;
    let paths = Object.keys(foundry.utils.flattenObject(updates.actor));
    if (paths.some(path => path === "system.currency" || path.startsWith("system.currency."))) {
      return decline("This activity already spends coins. Remove its separate currency cost before casting.");
    }
    let changes = payment(actor, cp);
    reserve(actor, usage);
    let timer = setTimeout(() => release(actor, usage), 15000);
    settlements.set(usage, { actor, cp, timer });
    foundry.utils.mergeObject(updates.actor, changes);
    return true;
  } catch (error) {
    return decline(error.message);
  }
}

function receipt(activity, usage) {
  let result = settlements.get(usage);
  if (!result) return;
  settlements.delete(usage);
  clearTimeout(result.timer);
  release(result.actor, usage);
  if (setting("receipts")) ui.notifications.info(`Arcane Express · Payment posted · ${gold(result.cp)}`);
}

Hooks.once("init", () => {
  registerPricing(refreshAccounts);
  game.settings.register(ID, "spellbookButton", {
    name: "Spellbook button", hint: "Show Arcane Express beside the spell filters on core and Tidy sheets. Reopen the sheet after changing this.",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(ID, "mode", {
    name: "Payment authorization",
    hint: "Choose who approves charges for consumed components. All active modes require a separate deposit for each reusable component.",
    scope: "world", config: true, type: String, default: "caster",
    choices: { caster: "Ask the caster", auto: "Automatic debit", gm: "Request GM approval", off: "Suspend service" }
  });
  game.settings.register(ID, "npcs", {
    name: "Offer accounts to NPCs", hint: "Apply the same charges and deposit rules to NPC spellcasters.",
    scope: "world", config: true, type: Boolean, default: false
  });
  game.settings.register(ID, "receipts", {
    name: "Payment receipts", hint: "Show a private notification after a charge posts.",
    scope: "client", config: true, type: Boolean, default: true
  });
  CONFIG.queries[query] = review;
  game.modules.get(ID).api = { openAccount };
});

registerCardNumbers();
registerSheets();
Hooks.on("midi-qol.preItemRollV2", authorize);
Hooks.on("dnd5e.preUseActivity", (activity, usage) => { uses.add(usage); });
Hooks.on("dnd5e.activityConsumption", settle);
Hooks.on("dnd5e.postActivityConsumption", receipt);
