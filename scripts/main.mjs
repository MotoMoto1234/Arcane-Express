import { ID, available, castingTerms, commitments, copperField, gold, payment, postDeposit, release, reserve } from "./banking.mjs";
import { approve, choosePurpose, chooseQuantity, nameObject, recallObject, openAccount, refreshAccounts, registerSheets } from "./teller.mjs";
import { applyMinimum, castPrice, requiredDeposit, suggestedCount } from "./pricing.mjs";
import { registerCommitments, registerEffectReview } from "./commitments.mjs";
import { registerPricing } from "./overrides.mjs";
import { registerCardNumbers } from "./card-number.mjs";
import { registerUnderwriting, underwrite } from "./underwriting.mjs";
import { registerTransfers } from "./transfers.mjs";
import { assessEquipment, registerEquipment } from "./equipment.mjs";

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
  let secondary = activity.consumption?.spellSlot === false && item.system.activities.some(other => other.consumption.spellSlot);
  let recall = secondary && (activity.id === "ASO8TzkhkDzSNQAD" || /^recall object$/i.test(activity.name?.trim()));
  if (secondary && !recall) return null;
  let quote = castingTerms(item);
  if (recall && quote?.commit !== "named") return null;
  if (!quote) return null;
  if (quote.commit === "single" && item.system.identifier === "magic-jar" && item.system.source?.rules === "2014"
    && activity.type === "save" && activity.id === "dnd5eactivity100"
    && commitments(actor, item.id).some(entry => entry.activity === "dnd5eactivity000")) return null;
  if (quote.manual) throw new Error("Unclear component price. Ask the GM to review this spell in Underwriting or set a cost override.");
  let original = actor.items.get(item.id);
  let current = castingTerms(original);
  if (!current || JSON.stringify(quote) !== JSON.stringify(current)) throw new Error("Spell details changed. Cast again.");
  return { actor, item: original, ...quote, mode: setting("mode"), activityId: activity.id, isRecall: recall };
}

function selectedPrice(quote, selection) {
  if (!quote?.isRecall) return applyMinimum(castPrice(quote, selection));
  let entry = commitments(quote.actor, quote.item.id).find(x => x.named && x.key === selection?.recall);
  if (!entry) throw new Error("This sapphire is no longer committed.");
  return { ...quote, cp: entry.cp, recall: entry.key, selection };
}

function checkDeposit(quote) {
  if (quote.recall) return true;
  let { actor, item } = quote;
  let cp = requiredDeposit(quote);
  if (!cp) return true;
  if (quote.commit === "single" && commitments(actor, item.id).length) return decline("This spell already has committed funds. Ask the GM to review them.");
  let held = available(actor, item.id);
  if (held >= cp) return true;
  openAccount(actor);
  return decline(`Deposit ${gold(cp - held)} more for this spell, then cast again.`);
}

function details(quote) {
  if (quote.minimumApplied) return `Casting minimum · ${gold(quote.floor)}.${quote.hold ? " Deposit · " + gold(quote.hold) + "." : ""}`;
  if (quote.hold) return `Deposit required · ${gold(quote.hold)}.`;
  if (quote.unit) return `Quantity · ${quote.selection.count} (${quote.unit}).`;
  return "";
}

async function review({ actorUuid, itemId, activityId, cp, selection, hold }) {
  if (!game.user.isGM || setting("mode") !== "gm" || typeof actorUuid !== "string"
    || !/^(?:Actor\.[a-zA-Z0-9]{16}|Scene\.[a-zA-Z0-9]{16}\.Token\.[a-zA-Z0-9]{16}\.Actor\.[a-zA-Z0-9]{16})$/.test(actorUuid)) return false;
  let actor = await fromUuid(actorUuid);
  if (actor?.documentName !== "Actor" || actor.pack) return false;
  let activity = actor.items.get(itemId)?.system.activities?.get(activityId);
  let quote = activity && selectedPrice(offer(activity, {}), selection);
  if (!(quote?.consumed || quote?.consumeDeposit) || quote.cp !== cp || quote.hold !== hold || requiredDeposit(quote) > available(actor, itemId)) return false;
  if (quote.consumed) payment(actor, cp);
  return approve(actor, quote.item, cp, approvalTimeout, details(quote), quote.consumeDeposit, quote.minimumApplied && quote.hold);
}

async function allowed(quote) {
  let { actor, item, activityId, cp, mode, selection, hold } = quote;
  if (mode === "auto") return true;
  if (mode === "caster" || game.user.isGM) return (await approve(actor, item, cp, undefined, details(quote), quote.consumeDeposit, quote.minimumApplied && quote.hold)) === true;
  let gm = game.users.activeGM;
  if (!gm) return decline("No GM is online to authorize this payment.");
  if (!game.user.hasPermission("QUERY_USER")) return decline("The GM must enable Query User permission for payment requests.");
  ui.notifications.info("Arcane Express · Waiting for GM authorization.");
  try {
    let result = await gm.query(query, { actorUuid: actor.uuid, itemId: item.id, activityId, cp, selection, hold }, { timeout: queryTimeout });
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
    let selection = {};
    if (quote.isRecall) {
      selection.recall = await recallObject(quote);
      if (!selection.recall) return false;
      authorizations.set(workflow, selectedPrice(quote, selection));
      return true;
    }
    if (quote.purpose) {
      selection.purpose = await choosePurpose(quote);
      if (!selection.purpose) return false;
    }
    if (quote.unit && selection.purpose !== "reassert") {
      let initial = suggestedCount(quote, workflow.targets, quote.actor);
      let quantity = await chooseQuantity(quote.item, quote, available(quote.actor, quote.item.id), initial);
      if (!quantity) return false;
      Object.assign(selection, quantity);
    }
    if (quote.commit === "named" && selection.purpose !== "reassert") {
      if (!quote.unit && !checkDeposit(quote)) return false;
      selection.label = await nameObject(quote);
      if (!selection.label) return false;
    }
    quote = selectedPrice(quote, selection);
    if (!checkDeposit(quote)) return false;
    if (quote.consumed || quote.consumeDeposit) {
      if (quote.consumed) payment(quote.actor, quote.cp);
      if (!await allowed(quote)) return false;
    }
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
    let current = selectedPrice(offer(activity, usage), prior?.selection);
    if (!current && !prior) return;
    if (!current || !prior || prior.actor.uuid !== current.actor.uuid || prior.item.id !== current.item.id
      || prior.activityId !== current.activityId || prior.cp !== current.cp
      || prior.mode !== current.mode || prior.consumed !== current.consumed || prior.hold !== current.hold
      || prior.unit !== current.unit || prior.alternate !== current.alternate || prior.commit !== current.commit
      || prior.purpose !== current.purpose || prior.consumeDeposit !== current.consumeDeposit || prior.recall !== current.recall) {
      return decline("Missing or changed authorization. Check Midi-QOL automation and cast again.");
    }
    authorizations.delete(usage.workflow);
    if (!checkDeposit(current)) return false;
    if (!current.consumed && !current.commit && !current.consumeDeposit) return true;
    let { actor, cp } = current;
    let paths = Object.keys(foundry.utils.flattenObject(updates.actor));
    if (paths.some(path => path === "system.currency" || path.startsWith("system.currency."))) {
      return decline("This activity already spends coins. Remove its separate currency cost before casting.");
    }
    let changes = current.consumed ? payment(actor, cp) : {};
    if (current.commit || current.consumeDeposit) {
      Object.assign(changes, postDeposit(current, foundry.utils.randomID(), Date.now()));
    }
    reserve(actor, usage);
    let timer = setTimeout(() => release(actor, usage), 15000);
    let receiptText = [current.consumed ? `Payment posted · ${gold(cp)}` : "",
      current.consumeDeposit ? `Deposit spent · ${gold(requiredDeposit(current))}` : "",
      current.recall ? `Sapphire consumed · ${gold(cp)}` : current.commit ? `Committed · ${gold(requiredDeposit(current))}` : ""].filter(Boolean).join(" · ");
    settlements.set(usage, { actor, receiptText, timer });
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
  if (setting("receipts")) ui.notifications.info(`Arcane Express · ${result.receiptText}`);
}

Hooks.once("init", () => {
  registerTransfers(refreshAccounts);
  registerEquipment(refreshAccounts);
  for (let [key, label] of [["spellMinimum", "Leveled spells"], ["cantripMinimum", "Cantrips"]]) {
    game.settings.register(ID, key, {
      name: label + " · minimum per cast (cp)", scope: "world", config: true, type: copperField(), default: 0,
      hint: "0 disables the minimum. Use whole copper pieces (100 = 1 gp). Consumed materials count toward the minimum. Reusable deposits stay separate.",
      onChange: refreshAccounts
    });
  }
  registerCommitments(refreshAccounts);
  registerUnderwriting(refreshAccounts);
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
  game.modules.get(ID).api = { openAccount, underwrite, assessEquipment };
});

registerCardNumbers();
registerEffectReview();
registerSheets();
Hooks.on("midi-qol.preItemRollV2", authorize);
Hooks.on("dnd5e.preUseActivity", (activity, usage) => { uses.add(usage); });
Hooks.on("dnd5e.activityConsumption", settle);
Hooks.on("dnd5e.postActivityConsumption", receipt);
