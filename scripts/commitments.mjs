import { ID, accounts, available, commitments, gold, resolveCommitment, withdrawalRule } from "./banking.mjs";
import { escape } from "./card.mjs";

let prompts = new Set();

function dialog(title, content, buttons) {
  return foundry.applications.api.DialogV2.wait({
    modal: false, classes: [ID], position: { width: 435 },
    window: { title: `Arcane Express · ${title}`, icon: "fa-solid fa-vault" },
    content: `<div class="ax-request">${content}</div>`,
    buttons: [{ action: "later", label: "Cancel", default: true }, ...buttons]
  });
}

export async function reviewFunds(actor, id, key, effectName = "") {
  let entry = commitments(actor, id).find(record => record.key === key);
  if (!entry || prompts.has(key)) return;
  let gm = game.user.isGM;
  if (!gm && !(actor.isOwner && entry.named)) return;
  prompts.add(key);
  try {
    let reason = effectName ? `<p>The effect “${escape(effectName)}” ended. Confirm this is the right casting.</p>` : "";
    let content = `<strong>${escape(actor.name)} · ${escape(accounts(actor)[id].name)}</strong>
      <p>${escape(entry.label)} · ${gold(entry.cp)} committed</p>
      <p>${escape(new Date(entry.started).toLocaleString(game.i18n.lang))}</p>${reason}
      <p>${gm ? "Release makes the deposit available in savings. Consume permanently spends it." :
      "Crushing this sapphire permanently spends this deposit. Other objects stay funded."}</p>`;
    let buttons = [{ action: "consume", label: entry.named ? "Crush sapphire" : "Consume" }];
    if (gm) buttons.unshift({ action: "release", label: "Release" });
    let decision = await dialog("Committed funds", content, buttons);
    if (!["consume", "release"].includes(decision)) return;
    await resolveCommitment(actor, id, key, decision);
    ui.notifications.info(`Arcane Express · ${gold(entry.cp)} ${decision === "consume" ? "consumed" : "released into savings"}.`);
  } catch (error) {
    ui.notifications.warn("Arcane Express · " + escape(error.message));
  } finally {
    prompts.delete(key);
  }
}

export function matchEffect(effect, actor, id) {
  let entries = commitments(actor, id);
  let created = effect._stats?.createdTime;
  if (!created) return;
  let matches = entries.filter(entry => {
    let delta = created - entry.started;
    return delta >= 0 && delta < 120000 &&
      (effect.origin === entry.origin || effect.origin === entry.origin + ".Activity." + entry.activity);
  });
  return matches.sort((a, b) => b.started - a.started)[0];
}

function ended(effect) {
  if (!game.user.isActiveGM || !effect.origin || effect.parent?.documentName !== "Actor" || effect.parent.pack) return;
  let source = fromUuidSync(effect.origin, { strict: false });
  let item = source?.item ?? source;
  if (item?.type !== "spell" || !item.actor || item.pack) return;
  let entry = matchEffect(effect, item.actor, item.id);
  if (entry) void reviewFunds(item.actor, item.id, entry.key, effect.name);
}

async function approveWithdrawal({ actorUuid, id, cp }) {
  if (!game.user.isGM || !/^(Actor\.[a-zA-Z0-9]{16}|Scene\.[a-zA-Z0-9]{16}\.Token\.[a-zA-Z0-9]{16}\.Actor\.[a-zA-Z0-9]{16})$/.test(actorUuid)
    || !/^[a-zA-Z0-9]{16}$/.test(id) || !Number.isSafeInteger(cp) || cp <= 0) return false;
  let actor = await fromUuid(actorUuid);
  if (actor?.documentName !== "Actor" || actor.pack || available(actor, id) !== cp || withdrawalRule(actor, id) !== "gm") return false;
  let timer;
  try {
    let result = await foundry.applications.api.DialogV2.wait({
      modal: false, classes: [ID], position: { width: 410 },
      window: { title: "Arcane Express · Withdrawal request", icon: "fa-solid fa-vault" },
      content: `<div class="ax-request"><strong>${escape(actor.name)} · ${escape(accounts(actor)[id].name)}</strong>
        <p>Return ${gold(cp)} of available savings to this character’s purse?</p></div>`,
      buttons: [{ action: "decline", label: "Decline", default: true }, { action: "approve", label: "Approve" }],
      render: (_, app) => { timer ??= setTimeout(() => void app.close(), 60000); }
    });
    return result === "approve" && available(actor, id) === cp;
  } finally { clearTimeout(timer); }
}

export function registerCommitments(refresh) {
  CONFIG.queries[ID + ".withdraw"] = approveWithdrawal;
  game.settings.register(ID, "withdrawal", {
    scope: "world", config: true, type: String, default: "free", name: "Savings withdrawals",
    hint: "Allow owner withdrawals or require GM approval. Individual spell rulings can override this. Committed funds stay locked.",
    choices: { free: "Allow withdrawals", gm: "Request GM approval" }, onChange: refresh
  });
  game.settings.register(ID, "minimumCp", {
    scope: "world", config: true, type: Number, default: 1, name: "Ignore component prices below (cp)",
    hint: "1 counts every priced component. 100 ignores prices under 1 gp. Explicit GM prices take priority.", onChange: refresh
  });
  game.settings.register(ID, "exemptEquipment", {
    scope: "world", config: true, type: Boolean, default: true, name: "Exempt required equipment",
    hint: "Skip automatic payment for a required piece of equipment. Explicit GM prices take priority.", onChange: refresh
  });
}

export function registerEffectReview() {
  Hooks.on("deleteActiveEffect", ended);
  Hooks.on("updateActiveEffect", (effect, change) => {
    if (change.disabled === true) ended(effect);
  });
}
