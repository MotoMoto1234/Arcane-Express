import { componentKey, componentPlans, defaultComponentRule } from "./defaults.mjs";

export let coins = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };

export function normalize(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[‘’]/g, "'").toLowerCase();
}

export function validateRules(entries) {
  let seen = new Set();
  return entries.map(({ by, key, cost, mode }, index) => {
    let error = (message, field = "key") => { throw Object.assign(new Error(message), { index, field }); };
    if (!["name", "identifier"].includes(by) || !["spell", "charge", "deposit"].includes(mode)) {
      error("Choose a valid match and payment type.");
    }
    key = String(key ?? "").trim();
    if (!key) error("Enter a spell name or identifier.");
    let match = `${by}/${normalize(key)}`;
    if (seen.has(match)) error("This spell already has an override of this type.");
    seen.add(match);
    let amount = String(cost ?? "").trim();
    if (!/^(?:\d+|\d*\.\d{1,2})$/.test(amount) || !Number.isSafeInteger(Math.round(Number(amount) * 100))) {
      error("Enter a nonnegative GP amount with up to two decimal places.", "cost");
    }
    return { by, key, cost: Number(amount), mode };
  });
}

function asCopper(amount, factor) {
  let exact = amount * factor;
  let cp = Math.round(exact);
  return Number.isSafeInteger(cp) && cp > 0 && Math.abs(exact - cp) < 1e-6 ? cp : null;
}

export function materialText(item) {
  return String(item?.system?.materials?.value ?? "").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#x[aA]0;/gi, " ").replace(/\s+/g, " ").trim();
}

export function fromText(text) {
  let matches = [...text.matchAll(/(?<![\d.,])((?:\d{1,3}(?:[ ,]\d{3})+|\d+)(?:\.\d+)?)\s*\+?\s*(pp|gp|ep|sp|cp|(?:platinum|gold|electrum|silver|copper)(?:\s+(?:pieces?|coins?)|(?=[.,;)\s]*$)))\b/gi)];
  for (let match of text.matchAll(/\bworth\s+(?:at least\s+)?(\d[\d,]*(?:\.\d+)?)\s+(gold|platinum|electrum|silver|copper)(?=[,;)]|\.(?:\s|$))/gi)) {
    if (!matches.some(m => m.index === match.index + match[0].search(/\d/))) matches.push(match);
  }
  if (!matches.length) return null;
  if (matches.length !== 1 || /\b(each|per|for every|multiplied by|times the)\b|\d\s*(?:[-–—×]|\bto\b)\s*\d/i.test(text)) {
    return { manual: true };
  }
  let [, quantity, unit] = matches[0];
  let denomination = unit.toLowerCase();
  if (denomination.length > 2) denomination = denomination[0] + "p";
  let cp = asCopper(Number(quantity.replace(/[ ,]/g, "")), coins[denomination]);
  return cp ? { cp } : { manual: true };
}

export function matchingRule(item, rules) {
  let identifier = normalize(item.system.identifier);
  let name = normalize(item.name);
  return rules.find(row => row.by === "identifier" && identifier && normalize(row.key) === identifier)
    ?? rules.find(row => row.by === "name" && name && normalize(row.key) === name);
}

export function eligible(item) {
  return item?.type === "spell" && !!item.system?.properties?.has("material")
    && !item.getFlag?.("dnd5e", "cachedFor") && !item.getFlag?.("dnd5e", "spellLevel");
}

export function fingerprint(item) {
  let { cost, consumed } = item.system.materials ?? {};
  return JSON.stringify([normalize(materialText(item)), Number(cost || 0), !!consumed, item.system.source?.rules ?? ""]);
}

export function rulingFor(item, desk) {
  let rows = desk?.rulings;
  if (!rows?.length) return;
  let uuid = item.pack ? item.uuid : item._stats?.compendiumSource;
  let key = normalize(item.system.identifier);
  if (uuid) return rows.find(r => r.uuid === uuid && r.signature === fingerprint(item));
  let definition = item.flags?.ddbimporter?.definitionId;
  let same = rows.filter(r => definition && r.definition ? String(r.definition) === String(definition)
    : r.id === key && r.name === normalize(item.name));
  if (same.length === 1 && !same[0].ambiguous && same[0].signature === fingerprint(item)) return same[0];
}

export function rulingPrice(rule, source = "GM ruling") {
  if (rule.mode === "waive") return { waived: true, source };
  let cp = asCopper(rule.amount, 100);
  let extra = asCopper(rule.extra, 100);
  if (!cp || (["both", "choice"].includes(rule.mode) && !extra)) throw new Error("Enter a positive amount in gp with up to two decimal places.");
  let policy = {};
  if (["both", "deposit", "reserve", "choice"].includes(rule.mode)) {
    if (["free", "gm"].includes(rule.withdrawal)) policy.withdrawal = rule.withdrawal;
    if (["single", "multiple", "named"].includes(rule.commit)) policy.commit = rule.commit;
    if (rule.mode === "deposit" && rule.purpose === "ritual") {
      policy.purpose = "ritual";
      delete policy.commit;
    }
    if (rule.mode === "reserve" && rule.purpose === "reassert") policy.purpose = "reassert";
  }
  if (rule.mode === "both") return { cp, consumed: true, hold: extra, source, ...policy };
  if (rule.mode === "choice") return { cp, consumed: false, unit: "mile", alternate: extra, source, ...policy };
  if (["reserve", "variable"].includes(rule.mode)) {
    if (!["target", "participant", "corpse", "Hit Die", "CR", "mile"].includes(rule.unit)) throw new Error("Choose a unit.");
    if (rule.mode === "variable" && rule.unit === "target" && rule.includeCaster) policy.includeCaster = true;
    return { cp, consumed: rule.mode === "variable", unit: rule.unit, source, ...policy };
  }
  if (!["charge", "deposit"].includes(rule.mode)) throw new Error("Unknown payment type.");
  return { cp, consumed: rule.mode === "charge", source, ...policy };
}

export function suggestedCount(quote, targets, actor) {
  if (!["target", "participant", "corpse"].includes(quote.unit)) return 1;
  let selected = [...(targets ?? [])];
  let includesSelf = selected.some(t => t.actor?.uuid === actor.uuid || t.document?.actor?.uuid === actor.uuid);
  return Math.max(1, selected.length + (quote.includeCaster && !includesSelf ? 1 : 0));
}

export function castPrice(quote, selection) {
  if (!quote) return quote;
  let purpose = selection?.purpose;
  if (quote.purpose === "reassert" && purpose === "reassert") {
    return { ...quote, cp: 0, commit: undefined, selection: { purpose } };
  }
  if (purpose === "complete" && quote.purpose === "ritual") {
    return { ...quote, consumeDeposit: true, selection: { purpose } };
  }
  if (quote.purpose && purpose !== "standard") throw new Error("Choose a casting purpose.");
  let result = totalPrice(quote, selection);
  if (quote.commit === "named") {
    let label = selection?.label?.trim();
    if (!label || label.length > 80) throw new Error("Enter an object name of up to 80 characters.");
  }
  return { ...result, selection };
}

export function applyMinimum(quote) {
  if (!quote?.floor || quote.manual || quote.recall || quote.selection?.purpose === "reassert") return quote;
  let spent = quote.consumed || quote.consumeDeposit ? quote.cp : 0;
  if (spent >= quote.floor) return quote;
  return { ...quote, hold: requiredDeposit(quote) || undefined, consumed: true,
    cp: quote.floor - (quote.consumeDeposit ? spent : 0), minimumApplied: true };
}

export function quantityStep(quote) {
  return quote.unit === "CR" && !quote.consumed ? 0.125 : 1;
}

export function totalPrice(quote, selection) {
  if (!quote?.unit) return quote;
  let { count, alternate } = selection ?? {};
  let step = quantityStep(quote);
  if (typeof count !== "number" || !Number.isSafeInteger(count / step) || count < step || (alternate !== undefined && typeof alternate !== "boolean")
    || (alternate && !quote.alternate)) throw new Error("Choose a valid quantity and rate.");
  let cp = Math.ceil(count * (alternate ? quote.alternate : quote.cp));
  if (!Number.isSafeInteger(cp)) throw new Error("Total cost is too large.");
  return { ...quote, cp, selection: { count, alternate: !!alternate } };
}

export function requiredDeposit(quote) {
  return quote?.hold ?? (quote?.consumed === false ? quote.cp : 0);
}

export function equipmentRequirement(item) {
  if (item.system.materials?.consumed) return false;
  let text = materialText(item).replace(/\band (?:that )?is worth\b/i, "worth");
  return /^(?:(?:a|an|one|your) )?(?:(?:melee|ranged|melee or ranged|ranged or melee) )?(?:weapon|dagger|sword|bow|armor|armour|shield|equipment)(?: with which you (?:have proficiency|are proficient))? worth\b/i.test(text)
    && !/\b(?:and|plus|consumes?|consumed)\b/i.test(text) && !fromText(text)?.manual;
}

export function resolvePrice(item, rules = [], desk, policy = {}) {
  let material = eligible(item);
  if (!material && !policy.allowWaiver) return null;
  let decision = rulingFor(item, desk);
  if (decision) return material || decision.mode === "waive" ? rulingPrice(decision) : null;
  let blocked = desk?.collisions?.includes(normalize(item.system.identifier));
  let rule = matchingRule(item, blocked ? rules.filter(r => r.by === "name") : rules);
  if (!material && rule?.cost !== 0) return null;
  let { consumed = false, cost } = item.system.materials ?? {};
  if (rule) {
    let source = rule.by === "identifier" ? "Identifier override" : "Name override";
    if (rule.cost === 0) return { waived: true, source };
    let cp = asCopper(rule.cost, 100);
    return cp ? { cp, consumed: rule.mode === "spell" ? consumed : rule.mode === "charge", source } : { manual: true, source };
  }
  if (policy.exemptEquipment !== false && equipmentRequirement(item)) return { waived: true, source: "Equipment requirement" };
  let quote = automaticPrice(item, cost, consumed);
  return quote?.cp && quote.cp < policy.minimumCp ? { waived: true, source: "Below component threshold" } : quote;
}

function automaticPrice(item, cost, consumed) {
  let key = normalize(item.system.identifier);
  if (Object.hasOwn(componentPlans, key) && componentKey(normalize(item.name)) === key) {
    let rule = defaultComponentRule(key, item.system.source?.rules, fingerprint(item));
    if (rule) return rulingPrice(rule, "Built-in default");
  }
  let parsed = fromText(materialText(item));
  if (normalize(item.system.identifier) === "revivify" && cost === 100 && parsed?.cp === 30000 && consumed) {
    return { cp: 30000, consumed, source: "Legacy correction" };
  }
  if (parsed?.manual || (cost && parsed && parsed.cp !== asCopper(cost, 100))) {
    return { manual: true, source: cost ? "Price needs review" : "Material text" };
  }
  if (cost) {
    let cp = asCopper(cost, 100);
    return cp ? { cp, consumed, source: "Spell cost" } : { manual: true, source: "Spell cost" };
  }
  if (!parsed) return null;
  return { ...parsed, consumed, source: "Material text" };
}
