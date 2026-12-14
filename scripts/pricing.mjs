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

function fromText(text) {
  let matches = [...text.matchAll(/(?<![\d.,])((?:\d{1,3}(?:[ ,]\d{3})+|\d+)(?:\.\d+)?)\s*\+?\s*(pp|gp|ep|sp|cp|(?:platinum|gold|electrum|silver|copper)(?:\s+(?:pieces?|coins?)|(?=[.,;)\s]*$)))\b/gi)];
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

export function resolvePrice(item, rules = []) {
  if (item?.type !== "spell") return null;
  let rule = matchingRule(item, rules);
  let { consumed = false, cost } = item.system.materials ?? {};
  if (rule) {
    let source = rule.by === "identifier" ? "Identifier override" : "Name override";
    if (rule.cost === 0) return { waived: true, source };
    let cp = asCopper(rule.cost, 100);
    return cp ? { cp, consumed: rule.mode === "spell" ? consumed : rule.mode === "charge", source } : { manual: true, source };
  }
  if (!item.system.properties?.has("material")) return null;
  let parsed = fromText(materialText(item));
  if (normalize(item.system.identifier) === "revivify" && cost === 100 && parsed?.cp === 30000 && consumed) {
    return { cp: 30000, consumed, source: "Legacy correction" };
  }
  if (cost) {
    let cp = asCopper(cost, 100);
    return cp ? { cp, consumed, source: "Spell cost" } : { manual: true, source: "Spell cost" };
  }
  if (!parsed) return null;
  return { ...parsed, consumed, source: "Material text" };
}
