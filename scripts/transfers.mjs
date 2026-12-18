import { ID, balance, gold, purseTransfer, reserve, release } from "./banking.mjs";
import { card, escape } from "./card.mjs";
import { cardNumber } from "./card-number.mjs";

let pending = new Map();
let requests = new Set();
let send = ID + ".send";
let verify = ID + ".verify";

export function canSend(actor) {
  return game.settings.get(ID, "transfers") && actor.type === "character" && actor.isOwner
    && !actor.isToken && !actor.pack && game.actors.get(actor.id) === actor;
}

function players() {
  return [...game.users].filter(user => !user.isGM && user.role);
}

function recipientGroup(sender, target, owners, party) {
  if (!target || target.id === sender.id || target.pack || target.isToken || !target.system?.currency) return null;
  if (target.type === "group") return party?.id === target.id ? "Primary party" : null;
  if (!["character", "npc"].includes(target.type)) return null;
  let assigned = false;
  let owned = false;
  for (let user of owners) {
    if (!target.testUserPermission(user, "OWNER")) continue;
    owned = true;
    if (user.character?.id === target.id) {
      assigned = true;
      break;
    }
  }
  return assigned ? "Assigned characters" : owned ? "Minions" : null;
}

export function recipientGroups(sender) {
  let owners = players();
  let party = game.actors.party;
  let groups = { "Assigned characters": [], "Primary party": [], "Minions": [] };
  for (let target of game.actors) {
    let group = recipientGroup(sender, target, owners, party);
    if (group) groups[group].push(target);
  }
  return Object.entries(groups).filter(([, targets]) => targets.length).map(([label, targets]) =>
    [label, targets.sort((a, b) => a.name.localeCompare(b.name))]);
}

function canReceive(sender, target) {
  return target && game.actors.get(target.id) === target && !!recipientGroup(sender, target, players(), game.actors.party);
}

function confirmRequest(request) {
  let match = pending.get(request.id);
  if (!match || !Object.keys(match).every(key => match[key] === request[key])) return false;
  pending.delete(request.id);
  return true;
}

function check(request) {
  let user = game.users.get(request.user);
  let sender = game.actors.get(request.from);
  let recipient = game.actors.get(request.to);
  if (!game.user.isActiveGM || request.gm !== game.user.id || !user?.active || !sender || !canSend(sender)
    || !sender.testUserPermission(user, "OWNER") || !canReceive(sender, recipient)
    || balance(sender) !== request.before) throw new Error("Transfer details changed. Check the accounts and try again.");
  return { user, sender, recipient };
}

async function processRequest(request) {
  let { user, sender, recipient } = check(request);
  let verified = user === game.user ? confirmRequest(request) : await user.query(verify, request, { timeout: 8000 });
  if (!verified) throw new Error("Transfer authorization expired.");
  check(request);
  reserve(sender, request);
  try {
    reserve(recipient, request);
    let changes = purseTransfer(sender, recipient, request.cp);
    let before = balance(recipient);
    let purses = new Map([sender, recipient].map(actor => [actor, { ...actor.system.currency }]));
    let saved = await CONFIG.Actor.documentClass.updateDocuments(changes, { axPayment: {
      from: sender.id, to: recipient.id, cp: request.cp, expected: request.before - request.cp
    } });
    if (saved.length === 2 && balance(sender) === request.before - request.cp
      && balance(recipient) === before + request.cp) return true;
    let posted = saved[0];
    if (saved.length === 1 && (posted === sender || posted === recipient)) {
      let expected = posted === sender ? request.before - request.cp : before + request.cp;
      if (balance(posted) === expected) {
        let original = posted === sender ? request.before : before;
        await posted.update({ "system.currency": purses.get(posted) });
        if (balance(posted) === original) throw new Error("Transfer cancelled. Both purses were restored.");
        let message = "Partial transfer. Check both purses before retrying.";
        ui.notifications.error("Arcane Express · " + message, { permanent: true });
        throw new Error(message);
      }
    }
    throw new Error("Transfer could not be confirmed. Check both purses before retrying.");
  } finally {
    release(recipient, request);
    release(sender, request);
  }
}

export async function submitTransfer(actor, target, cp, before) {
  if (!canSend(actor) || !canReceive(actor, target) || balance(actor) !== before) throw new Error("Account changed. Review the transfer again.");
  let gm = game.users.activeGM;
  if (!gm || !game.user.hasPermission("QUERY_USER")) throw new Error("An active GM and Query User permission are required.");
  if (requests.has(actor.id)) throw new Error("A transfer is already in progress.");
  if (!Number.isSafeInteger(cp) || cp <= 0 || cp > before) throw new Error("Enter an amount within your purse balance.");
  let id = foundry.utils.randomID();
  let request = { id, user: game.user.id, gm: gm.id, from: actor.id, to: target.id, cp, before };
  if (gm !== game.user) reserve(actor, request);
  pending.set(id, request);
  requests.add(actor.id);
  try {
    let result = gm === game.user ? await processRequest(request) : await gm.query(send, request, { timeout: 20000 });
    if (result !== true) throw new Error("Transfer could not be confirmed.");
    ui.notifications.info(`Arcane Express · Sent ${gold(cp)} to ${escape(target.name)}.`);
  } catch (error) {
    if (/timeout|timed out/i.test(error.message)) throw new Error("Confirmation timed out. Check both purses before retrying.");
    throw error;
  } finally {
    requests.delete(actor.id);
    pending.delete(id);
    if (gm !== game.user) release(actor, request);
  }
}

export async function sendMoney(actor) {
  let groups = recipientGroups(actor);
  if (!groups.length) throw new Error("No other player-owned characters or primary party are available.");
  let before = balance(actor);
  if (!before) throw new Error("Your purse is empty.");
  let label = target => target.type === "group" ? `${escape(target.name)} · Party funds` : `${escape(target.name)} · •••• ${cardNumber(target).slice(-4)}`;
  let choices = groups.map(([heading, targets]) => `<optgroup label="${heading}">${targets.map(target =>
    `<option value="${escape(target.id)}">${label(target)}</option>`).join("")}</optgroup>`).join("");
  let options = { modal: false, classes: [ID], position: { width: 430 },
    window: { title: "Arcane Express · Send money", icon: "fa-solid fa-paper-plane" } };
  let cancel = { action: "cancel", label: "Cancel", default: true };
  let result = await foundry.applications.api.DialogV2.wait({
    ...options,
    content: `<div class="ax-quantity"><strong>${escape(actor.name)} · ${gold(before)} available</strong>
      <label>Recipient<select required name="recipient"><option value="">Choose a recipient</option>${choices}</select></label>
      <label>Amount in gp<input required name="amount" type="number" min="0.01" max="${before / 100}" step="0.01" placeholder="0.00"></label>
      <small>Enter 0.01 for one copper piece. Spell savings stay untouched.</small></div>`,
    buttons: [cancel, { action: "review", label: "Review transfer", callback: (_, button) => {
      let fields = button.form.elements;
      return { target: fields.recipient.value, cp: Math.round(fields.amount.valueAsNumber * 100) };
    } }]
  });
  let target = groups.flatMap(([, targets]) => targets).find(t => t.id === result?.target);
  if (!target) return;
  let cp = result.cp;
  if (!Number.isSafeInteger(cp) || cp <= 0 || cp > before) throw new Error("Enter an amount within your purse balance.");
  let decision = await foundry.applications.api.DialogV2.wait({
    ...options,
    content: `${card(actor, "Sending", gold(cp), "In purse")}<div class="ax-request"><strong>To ${label(target)}</strong>
      <p>After sending, ${escape(actor.name)} will have ${gold(before - cp)} left in their purse.</p></div>`,
    buttons: [cancel, { action: "send", label: "Send " + gold(cp) }]
  });
  if (decision === "send") await submitTransfer(actor, target, cp, before);
}

export function registerTransfers(refresh) {
  game.settings.register(ID, "transfers", {
    name: "Player transfers", hint: "Send purse funds to assigned characters, the primary party or other player-owned characters and NPCs. Requires an active GM.",
    scope: "world", config: true, type: Boolean, default: false, onChange: refresh
  });
  CONFIG.queries[send] = processRequest;
  CONFIG.queries[verify] = confirmRequest;
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    let incoming = options.axPayment;
    if (incoming?.to !== actor.id || !game.users.get(userId)?.isGM || game.user.isGM || !actor.isOwner
      || !game.settings.get(ID, "receipts")) return;
    let sender = game.actors.get(incoming.from);
    if (sender && balance(sender) === incoming.expected) {
      ui.notifications.info(`Arcane Express · ${escape(actor.name)} received ${gold(incoming.cp)} from ${escape(sender.name)}.`);
    }
  });
}
