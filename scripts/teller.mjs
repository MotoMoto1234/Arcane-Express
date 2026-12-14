import { ID, accounts, balance, deposited, gold, terms, transfer } from "./banking.mjs";

let windows = new Map();
let icon = "fa-solid fa-credit-card";
let tidy;

function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;").replaceAll("'", "&#39;");
}

function card(actor, label, value, detail) {
  return `<section class="ax-card">
    <div class="ax-brand"><i class="fa-solid fa-hat-wizard"></i> Arcane Express
      <i class="fa-solid fa-wand-magic-sparkles"></i></div>
    <div class="ax-slogan">Don't leave the tavern without it!</div>
    <div class="ax-figures">
      <div><small>${label}</small><strong>${value}</strong></div>
      <div><small>${detail}</small><strong>${gold(balance(actor))}</strong></div>
    </div>
    <div class="ax-holder">${escape(actor.name)}</div>
  </section>`;
}

function options(title, width) {
  return {
    modal: false, classes: [ID], position: { width },
    window: { title: `Arcane Express · ${title}`, icon }
  };
}

export async function approve(actor, item, cp, timeout) {
  let timer;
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
        if (timeout) timer = setTimeout(() => void dialog.close(), timeout);
      }
    });
    return choice === "approve";
  } finally {
    clearTimeout(timer);
  }
}

function entry(actor, id, account) {
  let item = actor.items.get(id);
  let quote = terms(item);
  let held = deposited(actor, id);
  let cost = quote?.consumed === false ? quote.cp : 0;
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

function statement(actor) {
  let deposits = accounts(actor);
  let ids = new Set(Object.keys(deposits));
  let total = 0;
  for (let id of ids) total += deposited(actor, id);
  for (let item of actor.items) {
    if (terms(item)?.consumed === false) ids.add(item.id);
  }
  let rows = Array.from(ids, id => entry(actor, id, deposits[id])).join("");
  return `${card(actor, "In savings", gold(total), "In purse")}
    <div class="ax-ledger"><strong>Spell savings</strong>
    <p>Each deposit covers one spell for unlimited casts. Withdraw it to return the coins to your purse.</p>
    ${rows ? `<ul>${rows}</ul>` : "<p>No reusable components with a listed cost. Check your spells’ material settings.</p>"}
    </div>`;
}

export function canBank(actor) {
  return actor?.isOwner && (actor.type === "character" || (actor.type === "npc"
    && (game.settings.get(ID, "npcs") || Object.keys(accounts(actor)).length)));
}

export function openAccount(actor) {
  if (!canBank(actor)) return;
  let existing = windows.get(actor.uuid);
  if (existing) return existing.bringToFront();
  let dialog = new foundry.applications.api.DialogV2({
    ...options("Spell savings", 480),
    content: "<div class=\"ax-statement\"></div>",
    buttons: [{ action: "close", label: "Done", icon: "fa-solid fa-check" }]
  });
  let refresh = () => {
    if (!canBank(actor)) return void dialog.close();
    let panel = dialog.element.querySelector(".ax-statement");
    let scroll = panel.querySelector("ul")?.scrollTop ?? 0;
    try {
      panel.innerHTML = statement(actor);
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
  windows.set(actor.uuid, dialog);
  return dialog.render({ force: true });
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
  });
  Hooks.on("renderActorSheetV2", (app, element) => {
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
