import { ID, balance, gold } from "./banking.mjs";
import { card, escape } from "./card.mjs";
import { copper, defaultRates, draft, equipment, invoices, issue, levels, payInvoice, sum, upkeepEnabled } from "./invoices.mjs";

let colors = ["#a9b1bf", "#8edaba", "#f6d38e", "#ffab92"];
let hues = { common: "#b7bcc2", uncommon: "#8edaba", rare: "#8bbfff", veryRare: "#d4a0fc", legendary: "#ffba62", artifact: "#ff9d94" };
let star = `<path d="M0 -7 Q1 -1 6 0 Q1 1 0 7 Q-1 1 -6 0 Q-1 -1 0 -7Z" fill="currentColor"/>`;
let pattern = `<svg aria-hidden="true" viewBox="-200 -200 400 400" fill="none" stroke="currentColor" stroke-width=".8">
  ${[56,67,93,112,116,139,145,160,178,188].map(r => `<circle r="${r}"/>`).join("")}
  ${Array.from({ length: 24 }, (_, i) => `<g transform="rotate(${i * 15})"><ellipse cy="52" rx="62" ry="105"/><path d="M0 139V187"/><g transform="translate(0,161)">${star}</g></g>`).join("")}</svg>`;
let openBills = new Map();
let Statement;
let Assessment;
let icon = name => `<i aria-hidden="true" class="fa-solid fa-${name}"></i>`;
function rarity(key) {
  let label = Object.hasOwn(CONFIG.DND5E.itemRarity, key) ? CONFIG.DND5E.itemRarity[key] : key;
  return escape(label.charAt(0).toLocaleUpperCase(game.i18n.lang) + label.slice(1));
}
let warn = error => ui.notifications.warn("Arcane Express · " + escape(error.message));

function eventDate() {
  return game.time.calendar?.format(game.time.components, "formatMonthDayYear") || new Date().toLocaleDateString(game.i18n.lang);
}

function hero(bill, player = false, preview = false) {
  return `<div class="hero">${pattern}<div>
    <div class="cap">Arcane Express &nbsp; ✦ &nbsp; ${player ? "Member services" : "Underwriting"}</div>
    <h1>${player ? "Equipment statement" : "Equipment assessment"}</h1>
    <div class="subtitle">${icon("dungeon")} ${escape(bill.event)} · ${escape(bill.date)}
      ${player ? (preview ? "" : " · #" + escape(bill.id.slice(-5))) : '<button class="plain" data-act="event" aria-label="Edit event"><i class="fa-solid fa-pencil"></i></button>'}</div></div>
    ${player ? `<div class="cap">${icon("clock")} ${preview ? "Preview" : "Payment due"}</div>`
      : `<div class="actions"><button data-act="rates">${icon("table-cells")} Rate card</button></div>`}</div>`;
}

function label(item, player = false) {
  let type = CONFIG.DND5E.equipmentTypes?.[item.type] ?? CONFIG.DND5E.weaponTypes?.[item.type] ?? item.type;
  return `<div class="name"><img class="art" src="${escape(item.img)}" alt=""><span><b>${escape(item.name)}</b>
    <small>${player ? rarity(item.rarity) : escape(type) + (item.equipped ? "" : " · Carried")}${item.override != null ? " · Adjusted" : ""}</small></span></div>`;
}

function cost(item) {
  return item.cp === undefined ? "Set price" : item.cp ? gold(item.cp) : '<span class="muted">No charge</span>';
}

function statement(actor, bill, preview) {
  let wallet = balance(actor);
  let short = bill.cp > wallet;
  return `${hero(bill, true, preview)}<section class="playerbody">
    <div class="holder">${card(actor, "Amount due", gold(bill.cp), "In purse")}
      <div class="grow"><div class="cap">Amount due</div><strong class="total">${gold(bill.cp)}</strong>
      <div class="bal"><div class="row"><span class="muted">In purse</span><b>${gold(wallet)}</b></div>
      <div class="row"><span class="muted">${short ? "Still needed" : "After payment"}</span>
      <b style="color:${short ? colors[3] : colors[1]}">${gold(Math.abs(wallet - bill.cp))}</b></div></div></div></div>
    <div class="items"><table><thead><tr><th>Equipment</th><th>Usage</th><th>Charge</th></tr></thead>
    <tbody>${bill.items.map(item => `<tr><td>${label(item, true)}</td><td>
      <span class="tag" style="--tone:${colors[item.usage]}">${levels[item.usage]}</span></td>
      <td class="charge">${cost(item)}</td></tr>`).join("")}</tbody></table></div>
    <div class="pricebar"><b>Statement total</b><strong class="total">${gold(bill.cp)}</strong></div></section>
    <footer><span class="notice">${icon("vault")} Spell savings stay untouched.</span><span class="grow"></span>
    <button data-act="later">${preview ? "Back to assessment" : "Later"}</button>
    ${preview ? "" : `<button class="ok" data-act="pay" ${short ? "disabled" : ""}>${icon("credit-card")} Pay ${gold(bill.cp)}</button>`}</footer>`;
}

export function accountInvoices(actor) {
  if (!upkeepEnabled() || actor.type !== "character" || actor.isToken || actor.pack) return "";
  let bills = Object.values(invoices(actor)).filter(bill => bill?.id && bill.cp).sort((a, b) => a.created - b.created);
  let assess = game.user.isGM ? `<button type="button" data-assess>${icon("scale-balanced")} Assess equipment</button>` : "";
  if (!bills.length) return assess;
  return `${assess}<section class="ax-outstanding"><strong>${icon("file-invoice-dollar")} Outstanding invoices · ${gold(sum(bills))}</strong>
    <ul>${bills.map(bill => `<li><div><b>${escape(bill.event)}</b><small>${escape(bill.date)} · #${escape(bill.id.slice(-5))}</small></div>
    <button type="button" data-bill="${escape(bill.id)}">Review · ${gold(bill.cp)}</button></li>`).join("")}</ul></section>`;
}

function ask(title, body, action, width = 435) {
  return foundry.applications.api.DialogV2.wait({
    modal: false, classes: [ID, "ax-upkeep-dialog"], position: { width },
    window: { title: "Arcane Express · " + title, icon: "fa-solid fa-file-invoice-dollar" },
    content: `<div class="ax-book">${body}</div>`,
    buttons: [{ action: "cancel", label: "Cancel", default: true }, action]
  });
}

export function openInvoice(actor, id) {
  if (!upkeepEnabled()) return;
  let bill = invoices(actor)[id];
  if (!actor.isOwner || !bill || bill.id !== id || actor.isToken || actor.pack) return;
  let key = actor.id + "." + id;
  if (openBills.has(key)) return openBills.get(key).bringToFront();
  let app = new Statement();
  Object.assign(app, { actor, bill });
  openBills.set(key, app);
  app.addEventListener("close", () => openBills.delete(key), { once: true });
  return app.render({ force: true });
}

function statementClass() {
  return class extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: [ID, "ax-equipment", "ax-member"],
      window: { title: "Arcane Express · Equipment statement", icon: "fa-solid fa-file-invoice-dollar" },
      position: { width: 650, height: "auto" }
    };

    async _renderHTML() {
      let panel = document.createElement("div");
      panel.className = "ax-book player";
      panel.innerHTML = statement(this.actor, this.bill, this.preview);
      panel.onclick = event => {
        let action = event.target.closest("[data-act]")?.dataset.act;
        if (action === "later") void this.close();
        if (action === "pay" && !this.preview) void this.pay();
      };
      return panel;
    }

    _replaceHTML(panel, content) {
      content.replaceChildren(panel);
    }

    async pay() {
      if (this.busy || !upkeepEnabled()) return;
      this.busy = true;
      let { actor, bill } = this;
      try {
        let before = balance(actor);
        if (before < bill.cp) throw new Error("Insufficient funds. The invoice remains outstanding.");
        let answer = await ask("Confirm payment", `<h2>${escape(bill.event)}</h2>
          <p>Pay ${gold(bill.cp)} from ${escape(actor.name)}’s purse? This will leave ${gold(before - bill.cp)}.</p>`,
          { action: "confirm", label: "Pay " + gold(bill.cp) });
        if (answer !== "confirm" || !this.rendered || !upkeepEnabled()) return;
        await payInvoice(actor, bill, before);
        ui.notifications.info("Arcane Express · Paid " + gold(bill.cp) + " for " + escape(bill.event) + ".");
        if (this.rendered) await this.close();
      } catch (error) { warn(error); }
      finally { this.busy = false; }
    }
  };
}

function roster(focus) {
  let ids = new Set([focus?.id]);
  for (let user of game.users) if (!user.isGM && user.role && user.character) ids.add(user.character.id);
  for (let member of game.actors.party?.system.members ?? []) if (member.actor) ids.add(member.actor.id);
  return [...game.actors].filter(a => a.type === "character" && !a.isToken && !a.pack)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(actor => ({ actor, included: ids.has(actor.id), items: equipment(actor) }));
}

function priced(member, rates) {
  let rows = draft(member.items, rates);
  return { ...member, rows, cp: rows.some(row => row.cp === undefined) ? undefined : sum(rows) };
}

function billFor(app, member) {
  if (member.cp === undefined) throw new Error("Use the pencil to set the price for each marked artifact or unknown rarity.");
  return { id: app.batch, event: app.event, date: app.date, created: Date.now(), items: member.rows, cp: member.cp };
}

function chargeLine(row, i) {
  let hue = Object.hasOwn(hues, row.rarity) ? hues[row.rarity] : hues.common;
  return `<tr><td>${label(row)}</td><td><span class="quality" style="--q:${hue}">${rarity(row.rarity)}</span></td>
    <td><div class="usage" role="group" aria-label="${escape(row.name)}">${levels.map((text, k) =>
      `<button data-use="${i}" data-level="${k}" aria-pressed="${row.usage === k}" style="--tone:${colors[k]}">${text}</button>`).join("")}</div></td>
    <td class="charge">${row.cp === 0 ? "—" : cost(row)}<button class="plain" data-edit="${i}" aria-label="Adjust ${escape(row.name)}">${icon("pencil")}</button></td></tr>`;
}

function desk(app) {
  let party = app.members.filter(m => m.included).map(m => priced(m, app.rates));
  let current = party.find(m => m.actor === app.selected) ?? party[0];
  app.selected = current?.actor;
  let pending = party.filter(m => !m.sent);
  let missing = pending.some(m => m.cp === undefined);
  let due = missing ? 0 : sum(pending);
  let price = m => m.cp === undefined ? "Set price" : gold(m.cp);
  return `${hero(app)}<div class="gmbody"><aside>
    <div class="cap">Adventurers <span>${party.length}</span></div><div class="members">
    ${party.map(m => `<button data-select="${m.actor.id}" class="member ${m === current ? "chosen" : ""}">
      <img class="portrait" alt="" src="${escape(m.actor.img)}"><span><strong>${escape(m.actor.name)}</strong>
      <small>${m.sent ? "Issued" : price(m)}</small></span>${m === current ? icon("chevron-right") : ""}</button>`).join("")}
    </div><button data-act="roster">${icon("user-group")} Choose adventurers</button>
    <div class="grow"></div><div class="sidefoot">Check the charges as this adventurer will see them.
    <button data-act="preview" ${current?.cp && !current.sent ? "" : "disabled"}>${icon("eye")} Preview statement</button></div></aside>
    <section class="gear">${!current ? "<h2>Choose adventurers to begin</h2>" : current.sent ? "<h2>Statement issued</h2>" :
    `<div class="row"><div><h2>${escape(current.actor.name)}</h2><p class="muted">Select usage for each item. Rarity sets the rate.</p></div>
      <button data-act="bulk">${icon("layer-group")} Set all ${icon("chevron-down")}</button></div>
      <div class="items"><table><thead><tr><th>Equipment</th><th>Rarity</th><th>Usage</th><th>Charge</th></tr></thead>
      <tbody>${current.rows.map(chargeLine).join("")}</tbody></table>
      ${current.rows.length ? "" : "<p>No weapons or equipment on this character.</p>"}</div>
      <div class="pricebar"><span class="muted">${current.rows.filter(r => r.cp).length} of ${current.rows.length} items charged</span>
      <span class="grow"></span><span>Character total</span><strong class="total">${price(current)}</strong></div>`}
    </section></div><footer><div><div class="cap">${pending.length === party.length ? "Party total" : "Remaining total"}</div>
    <span class="total">${missing ? "Price needed" : gold(due)}</span> <span class="muted">across ${pending.length} adventurer${pending.length === 1 ? "" : "s"}</span></div>
    <div class="grow"></div><button data-act="close">Cancel</button>
    <button class="ok" data-act="review" ${due ? "" : "disabled"}>${icon("file-invoice")} Review statements ${icon("arrow-right")}</button></footer>`;
}

function rateInput(name, cp) {
  return `<input type="number" required name="${name}" min="0" step="0.01" value="${cp == null ? "" : cp / 100}">`;
}

async function rateCard(rates) {
  let rows = Object.keys(defaultRates).map(key => `<tr><td>${rarity(key)}</td>
    ${rates[key].map((cp, i) => `<td>${rateInput(key + i, cp)}</td>`).join("")}</tr>`).join("");
  let result = await ask("Rate card", `<h2>Equipment rates in gp</h2><p>Changing world rates leaves issued invoices intact.</p>
    <table><thead><tr><th>Rarity</th><th>Low</th><th>Medium</th><th>Heavy</th></tr></thead><tbody>${rows}</tbody></table>
    <p>Choose None for unused items to leave them free. Items without rarity use Common. Set individual prices for artifacts.</p>`,
    { action: "save", label: "Save world rates", callback: (_, button) =>
      Object.fromEntries(Object.keys(defaultRates).map(key => [key, rates[key].map((_, i) =>
        button.form.elements[key + i].value)])) }, 540);
  if (!result || typeof result !== "object" || !upkeepEnabled()) return;
  for (let key of Object.keys(defaultRates)) result[key] = result[key].map(copper);
  await game.settings.set(ID, "equipmentRates", result);
  return result;
}

function setUsage(item, level) {
  item.usage = level;
  delete item.override;
}

function assessmentClass() {
  return class extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: [ID, "ax-equipment", "ax-assessment"],
      window: { title: "Arcane Express · Equipment assessment", icon: "fa-solid fa-scale-balanced" },
      position: { width: 1020, height: "auto" }
    };

    _canRender() {
      return game.user.isGM && upkeepEnabled();
    }

    async _renderHTML() {
      this.members ??= roster(this.selected);
      this.rates ??= game.settings.get(ID, "equipmentRates");
      this.batch ??= foundry.utils.randomID();
      this.event ??= "Adventure upkeep";
      this.date ??= eventDate();
      let root = this.panel = document.createElement("div");
      root.className = "ax-book";
      root.innerHTML = desk(this);
      root.onclick = event => {
        let button = event.target.closest("button");
        if (button) void this.act(button.dataset);
      };
      return root;
    }

    _replaceHTML(panel, content) {
      content.replaceChildren(panel);
    }

    refresh() {
      if (!this.rendered || !upkeepEnabled()) return;
      let top = this.panel.querySelector(".items")?.scrollTop ?? 0;
      let left = this.panel.querySelector(".members").scrollTop;
      this.panel.innerHTML = desk(this);
      let list = this.panel.querySelector(".items");
      if (list) list.scrollTop = top;
      this.panel.querySelector(".members").scrollTop = left;
      this.setPosition({ height: "auto" });
    }

    async act({ act, select, edit, use, level }) {
      if (this.busy || !game.user.isGM || !upkeepEnabled()) return;
      this.busy = true;
      let current = this.members.find(m => m.actor === this.selected);
      try {
        if (act === "close") return void this.close();
        if (select) this.selected = game.actors.get(select);
        if (act === "event") {
          let event = await ask("Adventure", `<label>Event name<input name="event" type="text" required maxlength="80" value="${escape(this.event)}"></label>`,
            { action: "save", label: "Apply", callback: (_, b) => ({ name: b.form.elements.event.value.trim() }) });
          if (event?.name) this.event = event.name;
        }
        if (act === "roster") {
          let rows = this.members.map(m => `<label class="pick"><input type="checkbox" name="member" value="${m.actor.id}" ${m.included ? "checked" : ""}>
            ${escape(m.actor.name)} ${m.sent ? " · Issued" : ""}</label>`).join("");
          let ids = await ask("Choose adventurers", `<div class="picklist">${rows || "No world characters found."}</div>`,
            { action: "save", label: "Apply", callback: (_, b) => new FormData(b.form).getAll("member") });
          if (Array.isArray(ids)) for (let m of this.members) m.included = ids.includes(m.actor.id);
        }
        if (act === "rates") this.rates = await rateCard(this.rates) ?? this.rates;
        if (use !== undefined) setUsage(current.items[Number(use)], Number(level));
        if (act === "bulk") {
          let choice = await ask("Set all usage", `<p>Replace all usage and price adjustments for ${escape(current.actor.name)}?</p>
            <select name="level">${levels.map((text, i) => `<option value="${i}">${text}</option>`).join("")}</select>`,
            { action: "apply", label: "Apply", callback: (_, b) => ({ level: Number(b.form.elements.level.value) }) });
          if (choice?.level !== undefined) for (let item of current.items) setUsage(item, choice.level);
        }
        if (edit !== undefined) {
          let item = current.items[Number(edit)];
          if (!item.usage) throw new Error("Select Low, Medium or Heavy usage before adjusting the price.");
          let cp = priced(current, this.rates).rows[Number(edit)].cp;
          let result = await ask("Adjust charge", `<h2>${escape(item.name)}</h2><p>${levels[item.usage]} usage · Selecting usage again restores the standard rate.</p>
            <label>Charge in gp${rateInput("amount", cp)}</label>`,
            { action: "apply", label: "Apply", callback: (_, b) => ({ value: b.form.elements.amount.value }) });
          if (result?.value !== undefined) item.override = copper(result.value);
        }
        if (act === "preview") {
          let app = new Statement();
          Object.assign(app, { actor: current.actor, bill: billFor(this, priced(current, this.rates)), preview: true });
          return await app.render({ force: true });
        }
        if (act === "review") await this.review();
      } catch (error) { warn(error); }
      finally {
        this.busy = false;
        this.refresh();
      }
    }

    async review() {
      let entries = this.members.filter(m => m.included && !m.sent).map(member =>
        ({ member, bill: billFor(this, priced(member, this.rates)) })).filter(entry => entry.bill.cp);
      if (!entries.length) return;
      let total = sum(entries.map(e => e.bill));
      let answer = await ask("Review statements", `<h2>${escape(this.event)}</h2>
        <p>Each listed character will receive an invoice. No coins are spent until payment.</p>
        ${entries.map(({ member, bill }) => `<div class="row"><span>${escape(member.actor.name)}</span><b>${gold(bill.cp)}</b></div>`).join("")}
        <div class="row"><b>Total</b><b class="gold">${gold(total)}</b></div>`, { action: "issue", label: "Issue statements" });
      if (answer !== "issue" || !this.rendered) return;
      for (let { member, bill } of entries) {
        if (!upkeepEnabled()) return;
        await issue(member.actor, bill);
        member.sent = true;
      }
      ui.notifications.info(`Arcane Express · Issued ${entries.length} equipment statement${entries.length === 1 ? "" : "s"} for ${gold(total)}.`);
      await this.close();
    }
  };
}

export function assessEquipment(actor) {
  if (!game.user.isGM || !upkeepEnabled()) return;
  let app = new Assessment();
  app.selected = actor;
  return app.render({ force: true });
}

function syncEquipmentMenu() {
  if (!upkeepEnabled()) {
    game.settings.menus.delete(ID + ".equipment");
    return;
  }
  game.settings.registerMenu(ID, "equipment", {
    name: "Equipment upkeep", label: "Assess equipment", icon: "fa-solid fa-scale-balanced",
    hint: "Review usage and rates after an adventure, then issue individual statements.", restricted: true, type: Assessment
  });
}

export function registerEquipment(refreshAccounts) {
  Statement = statementClass();
  Assessment = assessmentClass();
  game.settings.register(ID, "equipmentUpkeep", {
    name: "Enable Equipment Upkeep", scope: "world", config: true, type: Boolean, default: false,
    hint: "Let the GM assess gear and issue invoices. Turning this off hides unpaid invoices and keeps them for later.",
    onChange: enabled => {
      syncEquipmentMenu();
      if (!enabled) {
        for (let app of foundry.applications.instances.values()) {
          if (app instanceof Assessment || app instanceof Statement || app.options.classes.includes("ax-upkeep-dialog")) {
            void app.close({ animate: false });
          }
        }
      }
      refreshAccounts();
    }
  });
  game.settings.register(ID, "equipmentRates", { scope: "world", config: false, type: Object, default: defaultRates });
  syncEquipmentMenu();
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if (!upkeepEnabled() || actor.isToken || actor.pack || actor.type !== "character") return;
    let updates = changes.flags?.[ID]?.invoices;
    for (let app of openBills.values()) {
      if (app.actor !== actor) continue;
      if (!actor.isOwner || !invoices(actor)[app.bill.id]) void app.close();
      else if (changes.system?.currency) void app.render();
    }
    if (game.user.isGM || !actor.isOwner || !updates || !game.users.get(userId)?.isGM) return;
    for (let [id, entry] of Object.entries(updates)) {
      if (entry?.id === id && invoices(actor)[id]) void openInvoice(actor, id);
    }
  });
}
