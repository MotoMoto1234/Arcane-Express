import { gold, ID } from "./banking.mjs";
import { escape } from "./card.mjs";
import { matchingRule, normalize, validateRules } from "./pricing.mjs";

let modes = { spell: "Use spell’s Consumed setting", charge: "Charge per cast", deposit: "Reusable deposit" };
let matches = { identifier: "Spell identifier", name: "Spell name" };

function choices(labels, current) {
  return Object.entries(labels).map(([value, label]) =>
    `<option value="${value}"${value === current ? " selected" : ""}>${label}</option>`).join("");
}

function readRow(row) {
  return Object.fromEntries([...row.querySelectorAll("[name]")].map(input => [input.name, input.value]));
}

function ruleRow({ by = "identifier", key = "", cost = "", mode = "spell" } = {}) {
  let row = document.createElement("details");
  row.className = "ax-rule";
  row.innerHTML = `<summary><span></span><b></b></summary>
    <div class="ax-fields">
      <label>Match by<select name="by">${choices(matches, by)}</select></label>
      <label>Match value<input name="key" type="text" value="${escape(key)}"></label>
      <label>Cost in gp<input name="cost" type="number" min="0" step="0.01" value="${escape(cost)}" placeholder="0.00"></label>
      <label>Payment type<select name="mode">${choices(modes, mode)}</select></label>
    </div>
    <button type="button" class="ax-remove"><i class="fa-solid fa-trash"></i> Remove override</button>`;
  let update = () => {
    let rule = readRow(row);
    row.querySelector("input[name=key]").placeholder = rule.by === "identifier" ? "chromatic-orb" : "Chromatic Orb";
    row.querySelector("summary span").textContent = rule.key.trim() ? `${matches[rule.by]} · ${rule.key}` : "New override";
    row.querySelector("summary b").textContent = rule.cost === "" ? "Set cost"
      : Number(rule.cost) === 0 ? "Waived" : gold(Math.round(Number(rule.cost) * 100));
  };
  row.addEventListener("input", update);
  row.querySelector(".ax-remove").addEventListener("click", () => row.remove());
  update();
  return row;
}

export function overrideForm(close, item) {
  let original = game.settings.get(ID, "overrides");
  let form = document.createElement("form");
  form.className = "ax-overrides";
  form.noValidate = true;
  form.innerHTML = `<div class="ax-heading"><strong>Spell cost overrides</strong>
      <button type="button" class="ax-add"><i class="fa-solid fa-plus"></i> Add override</button></div>
    <p>Material prices apply only to direct spells requiring materials. Underwriting rulings take priority, followed by unambiguous identifiers and names. Enter 0 gp to waive both material costs and the casting minimum.</p>
    <div class="ax-rules"></div>
    <p role="alert" hidden></p>
    <footer class="form-footer">
      <button type="button" class="ax-cancel">Cancel</button>
      <button type="submit" class="ax-save"><i class="fa-solid fa-check"></i> Save overrides</button>
    </footer>`;
  let list = form.querySelector(".ax-rules");
  let alert = form.querySelector("[role=alert]");
  let rows = () => [...list.querySelectorAll(".ax-rule")];
  let focus = (row, field) => {
    row.open = true;
    requestAnimationFrame(() => {
      row.scrollIntoView({ block: "nearest" });
      row.querySelector(`input[name=${field}]`).focus();
    });
  };
  for (let rule of original) list.append(ruleRow(rule));
  if (item) {
    let shared = game.settings.get(ID, "underwriting")?.collisions?.includes(normalize(item.system.identifier));
    let by = item.system.identifier && !shared ? "identifier" : "name";
    let key = by === "identifier" ? item.system.identifier : item.name;
    let index = original.indexOf(matchingRule(item, shared ? original.filter(r => r.by === "name") : original));
    let row = rows()[index] ?? ruleRow({ by, key });
    if (index < 0) list.append(row);
    focus(row, "cost");
  }
  form.querySelector(".ax-add").addEventListener("click", () => {
    let row = ruleRow();
    list.append(row);
    focus(row, "key");
  });
  form.querySelector(".ax-cancel").addEventListener("click", close);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    let save = form.querySelector(".ax-save");
    if (save.disabled) return;
    save.disabled = true;
    try {
      if (!game.user.isGM) throw new Error("Only a GM can save spell prices.");
      if (JSON.stringify(original) !== JSON.stringify(game.settings.get(ID, "overrides"))) {
        throw new Error("Another GM changed the prices. Reopen the menu to see their changes.");
      }
      let rules = validateRules(rows().map(readRow));
      await game.settings.set(ID, "overrides", rules);
      await close();
    } catch (error) {
      alert.textContent = error.message;
      alert.hidden = false;
      if (Number.isInteger(error.index)) focus(rows()[error.index], error.field);
    } finally {
      save.disabled = false;
    }
  });
  return form;
}

export function registerPricing(refresh) {
  class PriceMenu extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ["arcane-express", "ax-price-menu"],
      window: { title: "Arcane Express · Pricing desk", icon: "fa-solid fa-credit-card" },
      position: { width: 540, height: "auto" }
    };

    async _renderHTML() {
      let form = overrideForm(() => this.close(), this.spell);
      form.addEventListener("toggle", () => this.setPosition({ height: "auto" }), true);
      return form;
    }

    _replaceHTML(form, content) {
      content.replaceChildren(form);
    }
  }
  game.settings.register(ID, "overrides", {
    scope: "world", config: false, type: Array, default: [], onChange: refresh
  });
  game.settings.registerMenu(ID, "pricing", {
    name: "Spell cost overrides", label: "Manage spell costs", icon: "fa-solid fa-coins",
    hint: "Set world prices by spell identifier or name and choose how components are paid for.",
    restricted: true, type: PriceMenu
  });
}

export function editPrice(item) {
  if (!game.user.isGM || !item) return;
  let Menu = game.settings.menus.get(`${ID}.pricing`).type;
  let menu = new Menu();
  menu.spell = item;
  return menu.render({ force: true });
}
