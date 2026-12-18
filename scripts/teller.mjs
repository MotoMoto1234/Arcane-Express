import { ID, accounts, available, balance, castingTerms, commitments, deposited, gold, price, terms, transfer, withdrawalRule } from "./banking.mjs";
import { reviewFunds } from "./commitments.mjs";
import { card, escape } from "./card.mjs";
import { applyMinimum, materialText, quantityStep, requiredDeposit, totalPrice } from "./pricing.mjs";
import { editPrice } from "./overrides.mjs";
import { canSend, sendMoney } from "./transfers.mjs";
import { accountInvoices, assessEquipment, openInvoice } from "./equipment.mjs";

let windows = new Map();
let icon = "fa-solid fa-credit-card";
let tidy;

function options(title, width) {
  return {
    modal: false, classes: [ID], position: { width },
    window: { title: `Arcane Express · ${title}`, icon }
  };
}

export async function chooseQuantity(item, quote, held = 0, initial = 1) {
  let step = quantityStep(quote);
  let label = quote.unit === "Hit Die" ? "Target’s total Hit Dice" : quote.unit === "CR" ? "Total CR" : `Quantity (${escape(quote.unit)})`;
  let rates = quote.alternate ? `<label>Route<select name="rate"><option value="local">Shadow Realm · ${gold(quote.cp)} / mile</option><option value="planar">Across planes · ${gold(quote.alternate)} / mile</option></select></label>` : "";
  let read = form => ({ count: form.elements.count.valueAsNumber, alternate: form.elements.rate?.value === "planar" });
  let choice = await foundry.applications.api.DialogV2.wait({
    ...options("Confirm quantity", 410),
    content: `<div class="ax-quantity"><strong>${escape(item.name)}</strong>${rates}
      <label>${label}<input type="number" name="count" min="${step}" step="${step}" required value="${quote.unit === "Hit Die" ? "" : initial}"></label>
      <p class="ax-total"></p></div>`,
    buttons: [{ action: "cancel", label: "Cancel", default: true },
      { action: "continue", label: "Continue", callback: (_, button) => read(button.form) }],
    render: (_, dialog) => {
      let form = dialog.element.querySelector("form");
      let update = () => {
        let label = form.querySelector(".ax-total");
        try {
          let total = totalPrice(quote, read(form)).cp;
          label.textContent = quote.consumed ? `Charge ${gold(total)} for this cast.`
            : `Reserve ${gold(total)} total. Additional deposit required · ${gold(Math.max(0, total - held))}`;
        } catch (error) { label.textContent = error.message; }
      };
      form.addEventListener("input", update);
      update();
    }
  });
  return choice?.count ? choice : null;
}

export async function choosePurpose(quote) {
  let ritual = quote.purpose === "ritual";
  let action = await foundry.applications.api.DialogV2.wait({
    ...options("Casting purpose", 480),
    content: `<div class="ax-request"><strong>${escape(quote.item.name)}</strong>
      <p>${ritual ? `Standard casting keeps ${gold(quote.cp)} in savings. Completing the permanent ritual spends that deposit.`
      : "Animating new creatures requires a deposit. Reasserting control is free."}</p></div>`,
    buttons: [{ action: "cancel", label: "Cancel" },
      { action: "standard", label: ritual ? "Standard casting" : "Animate new creatures", default: true },
      { action: ritual ? "complete" : "reassert", label: ritual ? "Complete permanent ritual" : "Reassert control" }]
  });
  return ["standard", "complete", "reassert"].includes(action) ? action : null;
}

export async function recallObject(quote) {
  let optionsList = commitments(quote.actor, quote.item.id).filter(entry => entry.named);
  if (!optionsList.length) throw new Error("No named sapphires are committed to this spell.");
  let choice = await foundry.applications.api.DialogV2.wait({
    ...options("Recall object", 420),
    content: `<div class="ax-quantity"><strong>${escape(quote.item.name)}</strong>
      <label>Object<select name="sapphire">${optionsList.map(e => `<option value="${escape(e.key)}">${escape(e.label)} · ${gold(e.cp)}</option>`).join("")}</select></label>
      <p>Recalling this object consumes its sapphire even if the object cannot travel.</p></div>`,
    buttons: [{ action: "cancel", label: "Cancel", default: true },
      { action: "consume", label: "Crush sapphire", callback: (_, button) => ({ key: button.form.elements.sapphire.value }) }]
  });
  return choice?.key;
}

export async function nameObject(quote) {
  let choice = await foundry.applications.api.DialogV2.wait({
    ...options("Name the object", 410),
    content: `<div class="ax-quantity"><strong>${escape(quote.item.name)}</strong>
      <label>Object to summon<input type="text" name="objectName" required maxlength="80" placeholder="Traveling chest"></label>
      <p>Commit a separate ${gold(quote.cp)} sapphire to this object. Crush it from Spell savings.</p></div>`,
    buttons: [{ action: "cancel", label: "Cancel", default: true },
      { action: "continue", label: "Continue", callback: (_, button) => ({ label: button.form.elements.objectName.value.trim() }) }]
  });
  return choice?.label;
}

export async function approve(actor, item, cp, timeout, detail = "", fromDeposit = false, extraDeposit = 0) {
  let timer;
  let expired = false;
  try {
    let choice = await foundry.applications.api.DialogV2.wait({
      ...options("Authorize payment", 420),
      content: `${card(actor, fromDeposit && !extraDeposit ? "Spend savings" : "Charge", gold(cp), "In purse")}
        <div class="ax-request"><strong>${escape(item.name)}</strong>
        <p>${fromDeposit && extraDeposit ? `Spend the ${gold(extraDeposit)} deposit and pay ${gold(cp)} from the purse to reach the casting minimum?`
          : fromDeposit ? "Spend the existing deposit to complete the permanent ritual? Your purse will be unchanged."
          : `${escape(detail)} Pay when cast? This would leave ${gold(balance(actor) - cp)} in the caster’s purse.`}</p></div>`,
      buttons: [
        { action: "decline", label: "Decline", icon: "fa-solid fa-xmark", default: true },
        { action: "approve", label: `Approve ${gold(cp)}`, icon: "fa-solid fa-check" }
      ],
      render: (event, dialog) => {
        if (!timeout || timer !== undefined) return;
        timer = setTimeout(() => {
          expired = true;
          void dialog.close();
        }, timeout);
      }
    });
    return expired ? "timeout" : choice === "approve";
  } finally {
    clearTimeout(timer);
  }
}

function entry(actor, id, account) {
  let item = actor.items.get(id);
  let quote = terms(item);
  let held = available(actor, id);
  let locked = commitments(actor, id);
  let single = quote?.commit === "single" && locked.length;
  let cost = requiredDeposit(quote);
  let due = Math.max(0, cost - held);
  let label = !cost ? (item ? "No deposit required" : "Spell removed") : single ? "Committed" : due ? (locked.length ? "Next casting" : "Unfunded") : "Covered";
  let button = (action, cp, text) => `<button type="button" data-transfer="${action}" data-cp="${cp}">${text} ${gold(cp)}</button>`;
  return `<li data-spell="${escape(id)}">
    <div><b>${escape(item?.name ?? account.name)}</b>
      <small>${cost && quote.unit ? `${gold(cost)} per ${quote.unit}` : label} · ${gold(held)} available${cost && !quote.unit && !single ? ` / ${gold(cost)} required` : ""}</small></div>
    <div class="ax-actions">${single ? "" : cost && quote.unit ? '<button type="button" data-transfer="quantity">Set coverage</button>' : due ? button("deposit", due, "Deposit") : ""}
      ${held ? button("withdraw", held, withdrawalRule(actor, id) === "gm" && !game.user.isGM ? "Request" : "Withdraw") : ""}</div>
    ${locked.map(record => `<div class="ax-commit"><span><b>${escape(record.label)}</b>
      <small>${gold(record.cp)} committed · ${escape(new Date(record.started).toLocaleString(game.i18n.lang))}</small></span>
      ${game.user.isGM || record.named ? `<button type="button" data-review="${escape(record.key)}">${game.user.isGM ? "Review" : "Crush sapphire"}</button>` : ""}</div>`).join("")}
    </li>`;
}

function costRow(item, quote, held) {
  if (!quote.unit) quote = applyMinimum(quote);
  let amount = quote.manual ? "Needs review" : quote.waived ? "Waived" : gold(quote.cp)
    + (quote.hold ? ` + ${gold(quote.hold)}` : "") + (quote.alternate ? ` or ${gold(quote.alternate)}` : "") + (quote.unit ? ` / ${quote.unit}` : "");
  let kind = quote.manual ? "Review price" : quote.waived ? "No payment"
    : quote.hold ? `Charge + deposit · ${gold(held)} held` : quote.consumed ? "Per cast" : `Deposit · ${gold(held)} held`;
  let text = materialText(item);
  let key = item.system.identifier;
  return `<li data-spell="${escape(item.id)}"><details>
    <summary><span><b>${escape(item.name)}</b><small>${kind} · ${quote.source}</small></span>
      <b class="ax-price">${amount}</b></summary>
      ${quote.floor ? `<small>Minimum per cast · ${gold(quote.floor)}. Savings are separate.</small>` : ""}
      ${key ? `<small>Identifier · ${escape(key)}</small>` : ""}
    ${text ? `<p>${escape(text)}</p>` : ""}
    ${game.user.isGM ? `<button type="button" class="ax-edit-price"><i class="fa-solid fa-coins"></i> ${quote.source === "GM ruling" ? "Review ruling" : "Set override"}</button>` : ""}
  </details></li>`;
}

export function statement(actor, view = "savings") {
  let deposits = accounts(actor);
  let ids = new Set(Object.keys(deposits));
  let total = 0;
  for (let id of ids) total += deposited(actor, id);
  let priced = [];
  for (let item of actor.items) {
    if (item.type !== "spell" || item.getFlag("dnd5e", "cachedFor")) continue;
    let quote = castingTerms(item) ?? price(item);
    if (!quote) continue;
    priced.push({ item, quote });
    if (requiredDeposit(quote)) ids.add(item.id);
  }
  let costs = view === "costs";
  let rows = costs ? priced.sort((a, b) => a.item.name.localeCompare(b.item.name))
    .map(({ item, quote }) => costRow(item, quote, deposited(actor, item.id))).join("")
    : Array.from(ids, id => entry(actor, id, deposits[id])).join("");
  let empty = costs ? "No priced spells in this spellbook." : "No reusable components with a listed cost.";
  return `${card(actor, "In savings", gold(total), "In purse")}
    <div class="ax-ledger">
    <div class="ax-tabs">
      <button type="button" data-ax-view="savings" aria-pressed="${!costs}">Spell savings</button>
      <button type="button" data-ax-view="costs" aria-pressed="${costs}">Spell costs (${priced.length})</button>
      ${canSend(actor) ? '<button type="button" data-ax-send><i class="fa-solid fa-paper-plane"></i> Send money</button>' : ""}
    </div>
    ${accountInvoices(actor)}
    <p>${costs ? "Expand a spell to check its materials and identifier." : "Each deposit covers one spell. Committed funds stay locked until resolved."}</p>
    ${rows ? `<ul>${rows}</ul>` : `<p>${empty}</p>`}
    </div>`;
}

export function canBank(actor) {
  return actor?.isOwner && (actor.type === "character" || (actor.type === "npc"
    && (game.settings.get(ID, "npcs") || Object.keys(accounts(actor)).length)));
}

export function refreshAccounts() {
  for (let account of windows.values()) account.refresh();
}

export function openAccount(actor, view = "savings") {
  if (!canBank(actor)) return;
  let existing = windows.get(actor.uuid);
  if (existing) return existing.show(view);
  let dialog = new foundry.applications.api.DialogV2({
    ...options("Spell account", 480),
    content: "<div class=\"ax-statement\"></div>",
    buttons: [{ action: "close", label: "Done", icon: "fa-solid fa-check" }]
  });
  let refresh = (next = view) => {
    if (!dialog.element) return;
    if (!canBank(actor)) return void dialog.close();
    let panel = dialog.element.querySelector(".ax-statement");
    let scroll = next === view ? panel.querySelector(".ax-ledger > ul")?.scrollTop ?? 0 : 0;
    let invoiceScroll = panel.querySelector(".ax-outstanding ul")?.scrollTop ?? 0;
    let expanded = new Set(Array.from(panel.querySelectorAll("details[open]"), el => el.parentElement.dataset.spell));
    view = next;
    try {
      panel.innerHTML = statement(actor, view);
      for (let el of panel.querySelectorAll("details")) el.open = expanded.has(el.parentElement.dataset.spell);
      let bills = panel.querySelector(".ax-outstanding ul");
      if (bills) bills.scrollTop = invoiceScroll;
      let list = panel.querySelector(".ax-ledger > ul");
      if (list) list.scrollTop = scroll;
    } catch (error) {
      panel.textContent = error.message;
    }
    dialog.setPosition({ height: "auto" });
  };
  let listeners = [];
  dialog.addEventListener("render", () => {
    refresh();
    for (let hook of ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
      let key = Hooks.on(hook, doc => {
        if (doc.uuid === actor.uuid || doc.parent?.uuid === actor.uuid || doc.parent?.parent?.uuid === actor.uuid) refresh();
      });
      listeners.push([hook, key]);
    }
    dialog.element.addEventListener("click", async event => {
      if (event.target.closest("[data-assess]")) return assessEquipment(actor);
      let invoice = event.target.closest("[data-bill]");
      if (invoice) return openInvoice(actor, invoice.dataset.bill);
      let send = event.target.closest("[data-ax-send]");
      if (send) {
        try {
          send.disabled = true;
          await sendMoney(actor);
        } catch (error) {
          ui.notifications.warn(`Arcane Express · ${escape(error.message)}`);
        } finally { send.disabled = false; }
        return;
      }
      let tab = event.target.closest("[data-ax-view]");
      if (tab) return refresh(tab.dataset.axView);
      let edit = event.target.closest(".ax-edit-price");
      if (edit) {
        let item = actor.items.get(edit.closest("[data-spell]").dataset.spell);
        if (price(item)?.source === "GM ruling") return game.modules.get(ID).api.underwrite(item);
        return editPrice(item);
      }
      let review = event.target.closest("[data-review]");
      if (review) return reviewFunds(actor, review.closest("[data-spell]").dataset.spell, review.dataset.review);
      let button = event.target.closest("button[data-transfer]");
      if (!button || button.disabled) return;
      button.disabled = true;
      let id = button.closest("[data-spell]").dataset.spell;
      try {
        if (button.dataset.transfer === "quantity") {
          let item = actor.items.get(id);
          let quote = terms(item);
          let held = available(actor, id);
          let selection = await chooseQuantity(item, quote, held);
          if (!selection) return;
          let due = requiredDeposit(totalPrice(quote, selection)) - held;
          if (due <= 0) return ui.notifications.info("Your deposit already covers that quantity.");
          await transfer(actor, id, "deposit", due, selection);
        } else await transfer(actor, id, button.dataset.transfer, Number(button.dataset.cp));
      } catch (error) {
        ui.notifications.warn(`Arcane Express · ${escape(error.message)}`);
      } finally {
        if (dialog.rendered) refresh();
      }
    });
  }, { once: true });
  dialog.addEventListener("close", () => {
    for (let [hook, key] of listeners) Hooks.off(hook, key);
    windows.delete(actor.uuid);
  }, { once: true });
  windows.set(actor.uuid, { refresh, show(next) { refresh(next); dialog.bringToFront(); } });
  return dialog.render({ force: true });
}

export function insertSpellbookButton(actor, element) {
  let toolbar = element.querySelector(".tab[data-tab=spells] .inventory-element > .middle, [data-tab-contents-for=spellbook] :is(.utility-toolbar, .action-bar)");
  if (!toolbar) return;
  let existing = toolbar.querySelector(".ax-spellbook");
  if (!canBank(actor) || !game.settings.get(ID, "spellbookButton")) return existing?.remove();
  if (existing) return;
  let button = document.createElement("button");
  button.type = "button";
  button.className = "ax-spellbook always-interactive";
  button.dataset.tooltip = "Arcane Express · Spell costs and savings";
  button.setAttribute("aria-label", button.dataset.tooltip);
  button.innerHTML = `<i class="${icon}" inert></i>`;
  button.addEventListener("click", () => openAccount(actor, "costs"));
  toolbar.append(button);
}

export function registerSheets() {
  let label = "Arcane Express · Spell savings";
  Hooks.once("tidy5e-sheet.ready", api => {
    tidy = api;
    let control = {
      icon, label, position: "header", ownership: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
      visible() { return canBank(this.document); },
      onClickAction() { openAccount(this.document); }
    };
    api.registerCharacterHeaderControls({ controls: [control] });
    api.registerNpcHeaderControls({ controls: [control] });
    api.registerActorContent(new api.models.HtmlContent({
      onRender({ app, element }) {
        requestAnimationFrame(() => insertSpellbookButton(app.document, element));
      }
    }));
  });
  Hooks.on("renderActorSheetV2", (app, element) => {
    insertSpellbookButton(app.document, element);
    let header = element.querySelector(":scope > .window-header");
    if (!header || tidy?.isTidy5eSheet(app)) return;
    let existing = header.querySelector(".ax-savings");
    if (!canBank(app.document)) return existing?.remove();
    if (existing) return;
    let button = document.createElement("button");
    button.type = "button";
    button.className = `header-control icon ${icon} ax-savings`;
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => openAccount(app.document));
    let close = header.querySelector("button[data-action=\"close\"]");
    header.insertBefore(button, close);
  });
}
