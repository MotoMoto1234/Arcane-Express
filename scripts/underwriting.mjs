import { ID, componentPolicy, gold } from "./banking.mjs";
import { escape, renderFace } from "./card.mjs";
import { classify, scan, sources } from "./audit.mjs";
import { planRule } from "./defaults.mjs";
import { eligible, materialText, normalize, rulingPrice } from "./pricing.mjs";

let modes = { deposit: "Reusable deposit", charge: "Charge per cast", both: "Charge and deposit", variable: "Variable charge",
  reserve: "Variable deposit", choice: "Two deposit rates", waive: "Waive payment" };
let read = () => game.settings.get(ID, "underwriting");
let icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
let options = (entries, selected) => entries.map(([value, label]) =>
  `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`).join("");

function quoteText(quote) {
  if (!quote) return "No payment";
  if (quote.manual) return "Needs a ruling";
  if (quote.waived) return "Waived";
  let price = gold(quote.cp);
  if (quote.hold) return price + " + " + gold(quote.hold);
  if (quote.alternate) price += " or " + gold(quote.alternate);
  return quote.unit ? price + " / " + quote.unit : price;
}

function suggestion(row) {
  let { price, plan, saved } = row;
  if (saved) return saved;
  if (plan) return planRule(plan, row.suggestion);
  return { mode: price?.waived ? "waive" : price?.consumed ? "charge" : "deposit", amount: price?.cp ? price.cp / 100 : "" };
}

function display(row) {
  let rule = suggestion(row);
  if (!row.plan && !row.saved) return row.price;
  return rule.amount || rule.mode === "waive" ? rulingPrice(rule) : { manual: true };
}

function details(row) {
  let { item, plan, warning, stale, saved, price } = row;
  let data = suggestion(row);
  let builtIn = price?.source === "Built-in default";
  let label = saved ? "Save changes" : builtIn ? "Save as GM ruling" : plan && plan[2] !== "" ? "Accept recommendation" : "Save ruling";
  let body = `<div class="eyebrow">Material requirements</div>
    <blockquote>${escape(materialText(item) || "No material description")}</blockquote>
    ${warning ? `<p>${escape(warning)}</p>` : ""}
    ${row.collision && eligible(item) ? "<p>This identifier is shared. Use a spell name override or save a ruling for this source.</p>" : ""}
    ${stale ? "<p>The source materials changed. Review the current spell before replacing the old ruling.</p>" : ""}
    <div class="math"><div><small>Imported cost</small><strong>${gold(Math.round((item.system.materials?.cost || 0) * 100))}</strong></div>
    <div><small>${plan ? "Calculation" : "Current price"}</small><strong>${escape(plan?.[4] ?? quoteText(price))}</strong></div>
    <div><small>${saved ? "GM ruling" : builtIn ? "Built-in default" : "Proposed"}</small><strong>${escape(quoteText(display(row)))}</strong></div></div>
    <p>${escape(plan?.[5] ?? "")} ${escape(price?.source?.endsWith("override") ? "A ruling here takes priority over your " + price.source.toLowerCase() + "." : "")}</p>`;
  let remove = saved || stale ? `<button type="button" data-uw="remove" class="flat">Remove ruling</button>` : "";
  if (!eligible(item)) return body + remove;
  return body + `<form class="ax-ruling">
    <div class="fields"><label><span>Payment type</span><select name="mode">${options(Object.entries(modes), data.mode)}</select></label>
    <label><span>Amount (gp)</span><input name="amount" type="number" required min=".01" step=".01" value="${escape(data.amount)}"></label>
    <label><span>Deposit (gp)</span><input name="extra" type="number" required min=".01" step=".01" value="${escape(data.extra || "")}"></label>
    <label><span>Per</span><select name="unit">${options(["target", "corpse", "participant", "Hit Die", "CR", "mile"].map(u => [u, u]), data.unit)}</select></label></div>
    <div class="fields ax-policy">
      <label><span>Withdrawals</span><select name="withdrawal">${options([["inherit", "World setting"], ["free", "Owner may withdraw"], ["gm", "GM approval"]], data.withdrawal)}</select></label>
      <label><span>During a casting</span><select name="commit">${options([["none", "Reuse the deposit"], ["single", "Lock until GM review"], ["multiple", "Commit per casting"], ["named", "Named sapphires"]], data.commit)}</select></label>
      <label><span>Casting purpose</span><select name="purpose">${options([["normal", "Standard"], ["ritual", "Permanent ritual"], ["reassert", "Free control renewal"]], data.purpose)}</select></label>
      <label><span>Suggested quantity</span><select name="includeCaster">${options([["no", "Selected targets"], ["yes", "Include caster once"]], data.includeCaster ? "yes" : "no")}</select></label>
    </div>
    <small class="ax-policy-note"></small>
    <div class="actions">${remove}<button type="button" data-uw="waive" class="flat">Waive payment</button>
    <button type="button" data-uw="later" class="push">Decide later</button>
    <button type="submit" class="primary">${icon("check")} ${label}</button></div></form>`;
}

function wireFields(form) {
  let { mode, amount, extra, unit, purpose, withdrawal, commit, includeCaster } = form.elements;
  let update = () => {
    let dual = mode.value === "both", routes = mode.value === "choice";
    let deposit = ["reserve", "deposit", "both", "choice"].includes(mode.value);
    let ritual = mode.value === "deposit" && purpose.value === "ritual";
    for (let option of purpose.options) {
      if (option.value === "normal") continue;
      option.hidden = option.disabled = mode.value !== (option.value === "ritual" ? "deposit" : "reserve");
      if (option.disabled && option.selected) purpose.value = "normal";
    }
    for (let [field, visible] of [[amount, mode.value !== "waive"], [extra, dual || routes], [unit, ["reserve", "variable"].includes(mode.value)],
      [purpose, ["deposit", "reserve"].includes(mode.value)], [withdrawal, deposit], [commit, deposit && !ritual],
      [includeCaster, mode.value === "variable" && unit.value === "target"]]) {
      field.disabled = field.parentElement.hidden = !visible;
    }
    amount.previousElementSibling.textContent = dual ? "Charge (gp)" : routes ? "Local rate (gp)" : "Amount (gp)";
    extra.previousElementSibling.textContent = routes ? "Planar rate (gp)" : "Deposit (gp)";
    form.querySelector(".ax-policy-note").textContent = !deposit ? "" : ritual
      ? "The caster chooses when to spend the existing deposit to complete the ritual."
      : commit.value === "none" ? "Uncommitted savings can cover repeated casts."
      : commit.value === "single" ? "The deposit stays locked until the GM releases or consumes it. Only one active casting is covered."
      : commit.value === "named" ? "A separate sapphire is locked for each named object. The owner can crush it from Spell savings."
      : "Each active casting needs its own deposit. The GM can release or consume it in Spell savings.";
  };
  update();
  form.oninput = () => {
    update();
    form.querySelector("[type=submit]").textContent = "Save custom ruling";
  };
}

function sharedHTML({ id, members }) {
  let names = [...new Set(members.map(row => row.item.name))];
  return `<article class="ax-shared" data-record="${members[0].index}">
    <button type="button" class="row" data-uw="shared">
      <span class="spell"><span><b>${escape(id)}</b><small>${names.length} spell names</small></span></span>
      <span class="tag" style="--t:#bfcbff">Shared ID</span>
      <span class="price"><b>View spells</b><small>Use names for overrides</small></span>${icon("arrow-right")}
      <span class="ax-members">${escape(names.join(" · "))}</span>
    </button></article>`;
}

function rowHTML(row, open) {
  if (row.members) return sharedHTML(row);
  let { item, saved, stale, warning, price, plan } = row;
  let status = saved ? "Ruled" : stale ? "Changed" : price?.source === "Built-in default" ? price.source : warning && !eligible(item) ? "Material off" : plan?.[0]
    ?? (warning ? "Advisory" : price ? "Priced" : "No cost");
  let color = saved ? "#87dfbd" : warning ? "#bfcbff" : plan ? "#f3cd86" : "#bccfc9";
  let how = saved || plan ? modes[suggestion(row).mode] : price?.source;
  let img = item.img && !/^(?:javascript|data):/i.test(item.img) ? `<img loading="lazy" src="${escape(item.img)}" alt="">` : "";
  return `<article class="${open ? "open" : ""}" data-record="${row.index}">
    <button type="button" class="row" data-uw="expand" aria-expanded="${open}">
    <span class="spell">${img}<span><b>${escape(item.name)}</b><small>${escape(game.packs.get(item.pack)?.title)} · ${escape(item.system.source?.rules || "—")}</small></span></span>
    <span class="tag" style="--t:${color}">${escape(status)}</span>
    <span class="price"><b>${escape(quoteText(display(row)))}</b><small>${escape(how)}</small></span>
    ${icon(open ? "chevron-up" : "chevron-down")}</button>
    ${open ? `<div class="detail">${details(row)}</div>` : ""}</article>`;
}

function welcome(desk) {
  let packs = sources();
  let selected = desk.packs?.length ? desk.packs : [packs[0]?.id];
  let face = renderFace("Game Master", "0020 1492 0713 0001");
  return `<div class="banner intro"><div class="eyebrow">Underwriting Department</div><h1>Arcane Express</h1>
    <p>Don’t leave the tavern without it!</p><img class="plastic" src="${face}" alt="Game Master card"></div>
    <div class="content"><h2>Welcome, Game Master</h2>
    <p>Choose the compendiums your players use to add spells to their sheets. We’ll check component prices and flag any costs that need your ruling.</p>
    <div class="sources">${packs.map(pack => `<label class="source"><input type="checkbox" value="${escape(pack.id)}" ${selected.includes(pack.id) ? "checked" : ""}>
      ${icon("book-open")}<span><b>${escape(pack.name)}</b><small>${escape(pack.provider)}</small></span>
      <span>${pack.priority === 2 ? "Free" : ""}</span></label>`).join("") || "No eligible spell packs are available."}</div>
    <div class="info" role="status">${icon("shield-halved")} The scan is read-only. Only accepted rulings and audit preferences are saved.</div></div>
    <footer><button class="flat" data-uw="skip">${desk.setup ? "Close" : "Skip setup"}</button>
    <button class="push" data-uw="close">${desk.setup ? "Cancel" : "Remind me later"}</button>
    <button class="primary" data-uw="scan">Begin audit ${icon("arrow-right")}</button></footer>`;
}

export function needsReview(row) {
  return !row.saved && eligible(row.item) && (row.stale || (row.plan && row.price?.source !== "Built-in default"))
    && !row.price?.source?.endsWith("override");
}

function reviewKeys(rows, advisories) {
  let keys = rows.filter(row => row.plan || row.warning || row.stale).map(({ match, warning, suggestion, plan }) =>
    JSON.stringify([match.uuid, match.id, match.signature, warning, suggestion, plan?.[0]]));
  for (let { id, members } of advisories) {
    if (members) keys.push(JSON.stringify(["shared", id, [...new Set(members.map(row => row.match.name))].sort()]));
  }
  return keys;
}

export function registerUnderwriting(refresh) {
  class Underwriting extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: [ID, "ax-underwriting"],
      window: { title: "Arcane Express · Underwriting Department", icon: "fa-solid fa-credit-card" },
      position: { width: 650, height: "auto" }
    };

    async _renderHTML() {
      if (!game.user.isGM) throw new Error("Only a GM can review prices.");
      this.desk = read();
      let root = this.panel = document.createElement("div");
      root.className = "ax-uw";
      root.innerHTML = welcome(this.desk);
      root.onclick = event => {
        let button = event.target.closest("[data-uw]");
        if (button) this.act(button.dataset.uw, button.closest("article")?.dataset.record);
      };
      root.onsubmit = event => {
        event.preventDefault();
        this.act("save", event.target.closest("article").dataset.record, event.target);
      };
      return root;
    }

    _replaceHTML(html, content) {
      content.replaceChildren(html);
    }

    async persist(patch) {
      if (!game.user.isGM || JSON.stringify(read()) !== JSON.stringify(this.desk)) {
        throw new Error("Audit settings changed. Reopen Underwriting before saving.");
      }
      await game.settings.set(ID, "underwriting", { ...this.desk, ...patch });
      this.desk = read();
    }

    async act(action, record, form) {
      if (this.busy || !game.user.isGM) return;
      this.busy = true;
      let root = this.panel;
      try {
        if (action === "skip" && !this.desk.setup) await this.persist({ setup: "skipped" });
        if (["close", "skip", "finish"].includes(action)) return await this.close();
        if (action === "sources") {
          root.innerHTML = welcome(this.desk);
          return this.resizeDesk(650);
        }
        if (action === "scan") {
          let packs = [...root.querySelectorAll(".sources input:checked")].map(el => el.value);
          let status = root.querySelector("[role=status]");
          this.items = await scan(packs, title => { status.textContent = "Checking " + title + "…"; });
          if (!this.rendered) return;
          let { rows, collisions, advisories } = classify(this.items, this.desk, [], componentPolicy());
          await this.persist({ setup: "complete", packs, collisions, reviewed: reviewKeys(rows, advisories) });
          this.focusId = this.focusSpell ? normalize(this.focusSpell.name) : "";
          this.focusSpell = null;
          this.tab = this.focusId ? "all" : "review";
          this.search = this.focusId;
          this.opened = null;
          this.dashboard();
          this.resizeDesk(920);
          return;
        }
        if (["review", "all", "notes", "saved"].includes(action)) {
          this.tab = action;
          this.opened = null;
          this.search = "";
          return this.dashboard();
        }
        if (action === "more") {
          this.limit += 60;
          return this.list(true);
        }
        let row = this.rows[Number(record)];
        if (!row) return;
        if (action === "shared") {
          this.tab = "all";
          this.opened = null;
          this.search = row.match.id;
          this.sharedId = row.match.id;
          return this.dashboard();
        }
        if (action === "expand" || action === "later") {
          this.opened = action === "later" || this.opened === row.index ? null : row.index;
          return this.list(true);
        }
        if (!["save", "waive", "remove"].includes(action)) return;
        let rulings = (this.desk.rulings ?? []).filter(r => r.uuid !== row.item.uuid);
        if (action !== "remove") {
          if (!eligible(row.item)) throw new Error("Material is disabled on this spell.");
          let rule = { ...row.match, mode: "waive" };
          if (form) {
            let fields = new FormData(form);
            Object.assign(rule, { mode: fields.get("mode"), amount: Number(fields.get("amount")), extra: Number(fields.get("extra")), unit: fields.get("unit") });
            Object.assign(rule, { withdrawal: fields.get("withdrawal"), commit: fields.get("commit"),
              purpose: fields.get("purpose"), includeCaster: fields.get("includeCaster") === "yes" });
          }
          rulingPrice(rule);
          rulings.push(rule);
        }
        await this.persist({ rulings });
        this.opened = null;
        this.dashboard(row.item.name + (action === "remove" ? " · Ruling removed" : " · Ruling saved"));
      } catch (error) {
        ui.notifications.warn("Arcane Express · " + escape(error.message));
        let status = root.querySelector("[role=status]");
        if (status) status.textContent = error.message;
      } finally {
        this.busy = false;
      }
    }

    resizeDesk(width) {
      let left = Math.max(0, (window.innerWidth - width) / 2);
      this.setPosition({ width, left, height: "auto", top: Math.max(10, (window.innerHeight - this.element.offsetHeight) / 2) });
    }

    dashboard(message) {
      let { rows, advisories } = classify(this.items, this.desk, game.settings.get(ID, "overrides"), componentPolicy());
      this.rows = rows.sort((a, b) => Number(!!needsReview(b)) - Number(!!needsReview(a)) || a.item.name.localeCompare(b.item.name));
      rows.forEach((row, i) => row.index = i);
      let groups = { all: rows, review: rows.filter(needsReview), saved: rows.filter(r => r.saved), notes: advisories };
      let titles = { all: "Spells checked", review: "Pricing reviews", saved: "Saved rulings", notes: "Advisories" };
      if (!message && this.tab === "review" && !groups.review.length) this.tab = "all";
      this.group = groups[this.tab];
      if (this.tab !== "all" || this.search !== this.sharedId) this.sharedId = null;
      this.limit = 60;
      let root = this.panel;
      root.innerHTML = `<div class="banner"><div class="eyebrow">Arcane Express</div><h1>Underwriting report</h1>
        <p>${escape(this.desk.packs.map(id => game.packs.get(id)?.title).join(" · "))}</p>${icon("dice-d20")}</div>
        <div class="metrics">${Object.entries(groups).map(([key, values], i) => `<button data-uw="${key}" class="metric ${key === this.tab ? "active" : ""}">
          <strong>${values.length.toLocaleString(game.i18n.lang)}${icon(["book-open", "coins", "check", "circle-info"][i])}</strong><small>${titles[key]}</small></button>`).join("")}</div>
        <div class="tools"><h2>${this.tab === "review" ? "Spell rulings" : titles[this.tab]}</h2>
          <input type="search" aria-label="Search spells" placeholder="Search this view…" value="${escape(this.search)}"></div>
        <div class="cols"><span>Spell</span><span>Status</span><span>Ruling</span></div>
        <div class="list"></div>
        <footer><span class="tip" role="status">${icon("shield-halved")} ${escape(message ?? groups.review.length + " pricing decisions pending")}</span>
        <button class="push flat" data-uw="sources">Change sources</button><button class="primary" data-uw="finish">${icon("check")} Finish review</button></footer>`;
      root.querySelector("input").oninput = event => {
        this.search = normalize(event.target.value);
        this.sharedId = null;
        this.limit = 60;
        this.opened = null;
        this.list();
      };
      this.list();
    }

    list(keepScroll = false) {
      let box = this.panel.querySelector(".list");
      let matches = this.group.filter(entry => this.sharedId ? entry.match.id === this.sharedId
        : !this.search || (entry.members ?? [entry]).some(row =>
        row.match.name.includes(this.search) || row.match.id.includes(this.search)));
      let scroll = box.scrollTop;
      box.innerHTML = matches.slice(0, this.limit).map(r => rowHTML(r, this.opened === r.index)).join("")
        || '<div class="empty">No spells in this view. Select Spells checked to browse the full list.</div>';
      if (matches.length > this.limit) box.insertAdjacentHTML("beforeend", '<button data-uw="more">Show more spells</button>');
      let form = box.querySelector(".ax-ruling");
      if (form) wireFields(form);
      let opened = box.querySelector(".open");
      box.scrollTop = opened ? opened.offsetTop - box.offsetTop - 6 : keepScroll ? scroll : 0;
    }
  }

  game.settings.register(ID, "underwriting", { scope: "world", config: false, type: Object, default: {}, onChange: refresh });
  game.settings.register(ID, "notifyChanges", {
    scope: "world", config: true, type: Boolean, default: true, name: "Check for new pricing issues",
    hint: "Check selected packs on world load and after imports. The active GM gets one summary after changes settle."
  });
  game.settings.registerMenu(ID, "audit", { name: "Underwriting Department", label: "Review spell costs",
    hint: "Scan player spell compendiums and manage per-spell rulings. No source documents are edited.",
    icon: "fa-solid fa-book-open", type: Underwriting, restricted: true });
}

export async function underwrite(item) {
  if (!game.user.isGM) return;
  let Menu = game.settings.menus.get(ID + ".audit").type;
  let app = new Menu();
  app.focusSpell = item;
  await app.render({ force: true });
  if (item) await app.act("scan");
}

let announced = new Set();
let scheduled;
let revision = 0;

async function checkChanges(version) {
  let desk = read();
  if (!game.user.isActiveGM || !desk.packs?.length || !game.settings.get(ID, "notifyChanges")) return;
  try {
    let items = await scan(desk.packs, () => {});
    if (version !== revision || !game.user.isActiveGM || JSON.stringify(read()) !== JSON.stringify(desk)) return;
    let previous = new Set(desk.reviewed);
    let { rows, advisories } = classify(items, desk, game.settings.get(ID, "overrides"), componentPolicy());
    let changes = reviewKeys(rows.filter(row => needsReview(row) || row.warning), advisories)
      .filter(key => !previous.has(key) && !announced.has(key));
    if (changes.length) {
      for (let key of changes) announced.add(key);
      ui.notifications.info(`Arcane Express · New or changed spell issues (${changes.length}). Open Underwriting to review.`);
    }
  } catch (error) {
    ui.notifications.warn("Arcane Express · " + escape(error.message));
  }
}

function queueCheck(delay) {
  if (!game.user.isActiveGM || !game.settings.get(ID, "notifyChanges") || !read().packs?.length) return;
  let version = ++revision;
  clearTimeout(scheduled);
  scheduled = setTimeout(() => void checkChanges(version), delay);
}

Hooks.once("ready", () => {
  Hooks.on("updateCompendium", pack => {
    if (game.user.isActiveGM && read().packs?.includes(pack.collection)) queueCheck(8000);
  });
  Hooks.on("ddb-importer.spellsCompendiumUpdateComplete", () => queueCheck(1800));
  if (!game.user.isActiveGM) return;
  if (!read().setup) return underwrite();
  queueCheck(2000);
});
