import { ID } from "./banking.mjs";

let assigned = new Map();
let taken = new Set();
let serialLimit = 1_000_000_000_000;

function serialFor(id) {
  let hash = 0xcbf29ce484222325n;
  for (let char of id) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.charCodeAt(0))) * 0x100000001b3n);
  }
  return Number(hash % BigInt(serialLimit));
}

function issue(actor) {
  if (actor.pack || actor.isToken || !["character", "npc"].includes(actor.type)) return;
  if (assigned.has(actor.id)) return;
  let saved = actor.getFlag(ID, "card");
  let valid = saved?.actorId === actor.id && Number.isSafeInteger(saved.serial)
    && saved.serial >= 0 && saved.serial < serialLimit;
  let initial = valid ? saved.serial : serialFor(actor.id);
  let serial = initial;
  while (taken.has(serial)) serial = (serial + 1) % serialLimit;
  assigned.set(actor.id, serial);
  taken.add(serial);
  if (serial !== initial && game.user.isActiveGM) {
    actor.setFlag(ID, "card", { actorId: actor.id, serial }).catch(error => {
      console.error("Arcane Express | Could not save the alternate card number", error);
    });
  }
}

export function registerCardNumbers() {
  Hooks.once("ready", () => {
    let actors = game.actors.contents.sort((a, b) =>
      (a._stats.createdTime ?? 0) - (b._stats.createdTime ?? 0) || (a.id < b.id ? -1 : 1));
    for (let actor of actors) issue(actor);
    Hooks.on("createActor", issue);
    Hooks.on("deleteActor", actor => {
      if (actor.pack || actor.isToken) return;
      taken.delete(assigned.get(actor.id));
      assigned.delete(actor.id);
    });
  });
}

export function cardNumber(actor) {
  let id = actor.token?.actorId ?? actor.id;
  let serial = assigned.get(id) ?? serialFor(id);
  return `0020${String(serial).padStart(12, "0")}`.match(/.{4}/g).join(" ");
}
