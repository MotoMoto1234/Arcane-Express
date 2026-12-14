import { ID, accounts, balance, deposited, gold, price, terms, transfer } from "./banking.mjs";
import { card, escape } from "./card.mjs";
import { materialText } from "./pricing.mjs";
import { editPrice } from "./overrides.mjs";

let windows = new Map();
let icon = "fa-solid fa-credit-card";
let tidy;

function options(title, width) {
  return {
    modal: false, classes: [ID], position: { width },
    window: { title: `Arcane Express · ${title}`, icon }
  };
}

export async function approve(actor, item, cp, timeout) {
  let timer;
  let expired = false;
  try {
    let choice = await foundry.applications.api.DialogV2.wait({
      ...options("Authorize payment", 420),
      content: `${card(actor, "Charge", gold(cp), "In purse")}
        <div class="ax-request"><strong>${escape(item.name)}</strong>
        <p>Pay for consumed materials when cast? This would leave ${gold(balance(actor) - cp)} in the caster’s purse.</p></div>`,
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
  let held = deposited(actor, id);
  let cost = quote?.consumed === false && !quote.manual ? quote.cp : 0;
  let due = Math.max(0, cost - held);
  let label = !cost ? (item ? "No deposit required" : "Spell removed") : due ? "Unfunded" : "Covered";
  let button = (action, cp, text) => `<button type="button" data-transfer="${action}" data-cp="${cp}">${text} ${gold(cp)}</button>`;
  return `<li data-spell="${escape(id)}">
    <div><b>${escape(item?.name ?? account.name)}</b>
      <small>${label} · ${gold(held)} held${cost ? ` / ${gold(cost)} required` : ""}</small></div>
    <div class="ax-actions">${due ? button("deposit", due, "Deposit") : ""}
      ${held ? button("withdraw", held, "Withdraw") : ""}</div>
    </li>`;
}

function costRow(item, quote, held) {
  let amount = quote.manual ? "Needs review" : quote.waived ? "Waived" : gold(quote.cp);
  let kind = quote.manual ? "Set a fixed total" : quote.waived ? "No payment"
    : quote.consumed ? "Per cast" : `Deposit · ${gold(held)} held`;
  let text = materialText(item);
  let key = item.system.identifier;
  return `<li data-spell="${escape(item.id)}"><details>
    <summary><span><b>${escape(item.name)}</b><small>${kind} · ${quote.source}</small></span>
      <b class="ax-price">${amount}</b></summary>
    ${key ? `<small>Identifier · ${escape(key)}</small>` : ""}
    ${text ? `<p>${escape(text)}</p>` : ""}
    ${game.user.isGM ? `<button type="button" class="ax-edit-price"><i class="fa-solid fa-coins"></i> Set override</button>` : ""}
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
    let quote = price(item);
    if (!quote) continue;
    priced.push({ item, quote });
    if (quote.consumed === false && !quote.manual) ids.add(item.id);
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
    </div>
    <p>${costs ? "Expand a spell to check its materials and identifier." : "Each deposit covers one spell for unlimited casts. Withdraw it to return the coins to your purse."}</p>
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
    let scroll = next === view ? panel.querySelector("ul")?.scrollTop ?? 0 : 0;
    let expanded = new Set(Array.from(panel.querySelectorAll("details[open]"), el => el.parentElement.dataset.spell));
    view = next;
    try {
      panel.innerHTML = statement(actor, view);
      for (let el of panel.querySelectorAll("details")) el.open = expanded.has(el.parentElement.dataset.spell);
      let list = panel.querySelector("ul");
      if (list) list.scrollTop = scroll;
    } catch (error) {
      panel.textContent = error.message;
    }
    dialog.setPosition({ height: "auto" });
  };
  let listeners = [];
  dialog.addEventListener("render", () => {
    refresh();
    for (let hook of ["updateActor", "createItem", "updateItem", "deleteItem"]) {
      let key = Hooks.on(hook, doc => {
        if (doc.uuid === actor.uuid || doc.parent?.uuid === actor.uuid) refresh();
      });
      listeners.push([hook, key]);
    }
    dialog.element.addEventListener("click", async event => {
      let tab = event.target.closest("[data-ax-view]");
      if (tab) return refresh(tab.dataset.axView);
      let edit = event.target.closest(".ax-edit-price");
      if (edit) return editPrice(actor.items.get(edit.closest("[data-spell]").dataset.spell));
      let button = event.target.closest("button[data-transfer]");
      if (!button || button.disabled) return;
      button.disabled = true;
      let id = button.closest("[data-spell]").dataset.spell;
      try {
        await transfer(actor, id, button.dataset.transfer, Number(button.dataset.cp));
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
