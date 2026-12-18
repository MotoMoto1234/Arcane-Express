let signatures = {
  "astral-projection": {"2014": ["7241ef6f"], "2024": ["fec12ff0"]},
  "clone": {"2014": ["09c09489"], "2024": ["d9e6613d"]},
  "compel-avarice": {"2024": ["438874ee"]},
  "conjure-ferryman": {"2014": ["b3f1180e"]},
  "create-magen": {"2014": ["ff4933d1"]},
  "create-undead": {"2014": ["c5079c41"], "2024": ["b0f672cc"]},
  "deep-roots-of-the-moon": {"2014": ["15c98862"]},
  "faerie-toast": {"2014": ["4cbf0f76"]},
  "forbiddance": {"2014": ["c2d968e1"], "2024": ["949eee73"]},
  "forced-evolution": {"2014": ["f7548b7b"]},
  "greater-animate-dead": {"2024": ["1a6e13fd"]},
  "imprisonment": {"2014": ["db8b0ae5"]},
  "instant-summons": {"2014": ["599930ef", "bed72513"], "2024": ["6504913e"]},
  "legend-lore": {"2014": ["b09da8b5"], "2024": ["91ccb117"]},
  "magic-jar": {"2014": ["aa52f323"], "2024": ["a8247ed4"]},
  "magnificent-mansion": {"2014": ["863c12ba", "ddd948cd"]},
  "sacrament-of-the-falling-fire": {"2014": ["4b091dd0"]},
  "secret-chest": {"2014": ["f326b2c1", "c1dabdf4"], "2024": ["a5bf3c46"]},
  "siphon-contamination": {"2014": ["82dabfbc"]},
  "undead-enthrallment": {"2024": ["0a3ca8eb"]},
  "warding-bond": {"2014": ["b6445fa7"], "2024": ["0faab0d4"]}
};

export let componentPlans = {
  "compel-avarice": ["Physical coin", "deposit", 1, 0, "1 gold coin", "Reserve the value of one gold coin."],
  "conjure-ferryman": ["Physical coins", "deposit", 0.02, 0, "2 copper coins", "Reserve the value of two copper coins."],
  "create-magen": ["Mixed costs", "both", 500, 1500, "500 gp + 1,500 gp", "Spend the quicksilver and reuse the crystal rod. The consumed doll has no listed price."],
  "deep-roots-of-the-moon": ["Route choice", "choice", 50, 500, "50 or 500 gp per mile", "Use the lower rate within the Shadow Realm and the higher rate when crossing planes.", "mile"],
  "faerie-toast": ["Per cast", "charge", 100, 0, "100 gp for wine", "Pay once for the wine, regardless of how many cups are needed."],
  "forced-evolution": ["Per cast", "charge", 250, 0, "250 gp", "The target consumes the cocktail."],
  "greater-animate-dead": ["Casting purpose", "reserve", 75, 0, "75 gp × total CR", "Use the total CR for new creatures. Reasserting control is free.", "CR"],
  "sacrament-of-the-falling-fire": ["Per creature", "variable", 100, 0, "100 gp × participants", "Confirm the number of participating creatures when casting.", "participant"],
  "siphon-contamination": ["Two items", "charge", 5500, 0, "500 gp + 5,000 gp", "The spell consumes both the fluids and the geode."],
  "undead-enthrallment": ["Per corpse", "reserve", 500, 0, "500 gp × corpses", "Reserve one black onyx stone for every corpse.", "corpse"],
  "forbiddance": ["Ritual", "deposit", 1000, 0, "1,000 gp in savings", "Reuse the deposit for ordinary casts. After 30 daily casts at the same location, spend it once by choosing Complete permanent ritual on the last cast."],
  "instant-summons": ["Named deposits", "deposit", 1000, 0, "1,000 gp per object", "Name each object when casting. Crushing its sapphire spends only that deposit, even if the object cannot travel."],
  "magic-jar": ["Container", "deposit", 500, 0, "500 gp per container", "Lock the deposit while the spell is active. The spell destroys the container when it ends. The GM confirms this with Consume in Spell savings."],
  "warding-bond": ["Quantity","deposit",100,0,"2 rings × 50 gp","Both rings are required. One deposit covers the pair."],
  "legend-lore": ["Mixed costs","both",250,200,"250 gp + 4 × 50 gp","The incense is consumed. Keep the four ivory strips in savings."],
  "astral-projection": ["Per target","variable",1100,0,"1,000 gp + 100 gp","Count each traveler, including the caster. Confirm the number when casting.","target"],
  "secret-chest": ["Two items","deposit",5050,0,"5,000 gp + 50 gp","A single deposit covers the chest and its replica."],
  "clone": ["Mixed costs","both",1000,2000,"1,000 gp + 2,000 gp","Spend the diamond and commit a separate vessel for each clone."],
  "create-undead": ["Per corpse","reserve",150,0,"150 gp × corpses","Reserve one stone for every corpse.","corpse"],
  "imprisonment": ["Per Hit Die", "reserve", 500, 0, "500 gp × target Hit Dice", "Enter the target’s total Hit Dice. Each active prison needs its own component.", "Hit Die"],
  "magnificent-mansion": ["Three items", "deposit", 15, 0, "3 × 5 gp", "One reusable deposit covers the portal, marble and spoon."]
};

export let componentPolicies = {
  "astral-projection": { includeCaster: true },
  "clone": { commit: "multiple" },
  "forbiddance": { purpose: "ritual" },
  "greater-animate-dead": { purpose: "reassert" },
  "imprisonment": { commit: "multiple" },
  "instant-summons": { commit: "named" },
  "magic-jar": { commit: "single" },
  "secret-chest": { commit: "single" },
  "warding-bond": { commit: "multiple" }
};

export function planRule(plan, policy) {
  return { mode: plan[1], amount: plan[2], extra: plan[3], unit: plan[6], ...policy };
}

export function componentKey(name) {
  let key = name.replace(/ \(legacy\)$/, "").replaceAll("'", "").replace(/[^a-z0-9]+/g, "-");
  if (key === "leomunds-secret-chest") return "secret-chest";
  if (key === "mordenkainens-magnificent-mansion") return "magnificent-mansion";
  if (key === "drawmijs-instant-summons") return "instant-summons";
  return key;
}

export function defaultComponentRule(key, edition, signature) {
  if (!Object.hasOwn(signatures, key)) return;
  let expected = signatures[key][edition];
  if (!expected) return;
  let hash = 0x811c9dc5;
  for (let char of signature) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  if (!expected.includes((hash >>> 0).toString(16).padStart(8, "0"))) return;
  return planRule(componentPlans[key], componentPolicies[key]);
}
