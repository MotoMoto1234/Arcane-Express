import { balance, gold } from "./banking.mjs";
import { cardNumber } from "./card-number.mjs";

let faces = new WeakMap();

export function escape(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;").replaceAll("'", "&#39;");
}

export function renderFace(holder, number) {
  let repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  let star = (x, y, r) => `<path transform="translate(${x} ${y}) scale(${r})" d="M0 -1 Q.1 -.12 .8 0 Q.1 .12 0 1 Q-.1 .12 -.8 0 Q-.1 -.12 0 -1Z"/>`;
  let rings = repeat(22, i => `<ellipse rx="${259 + i*4}" ry="${210 + i*3}" transform="rotate(${i*3})"/>`);
  let waves = repeat(55, i => `<path d="M-65 ${200+i*8} C205 ${385+i*5},330 ${35+i*13},568 ${176+i*6} S890 ${261+i*6},970 ${161+i*7}"/>`);
  let rays = repeat(72, i => `<path transform="rotate(${i*5})" d="M0 -110 V-${i%6 === 0 ? 134 : i%3 === 0 ? 124 : 116}"/>`);
  let rosette = repeat(36, i => `<ellipse rx="40" ry="102" transform="rotate(${i*5})"/>`);

  let emboss = (x,y,size,width,text) => `<g font-family="OCR A Extended, Consolas, monospace" font-size="${size}" text-anchor="start" stroke-linejoin="round" letter-spacing="2">
    ${[["#03140f",2.6,4,3],["#795631",1.5,2.5,2],["#fff9d5",-0.7,-0.8,1.6],["url(#raised)",0,0,0.7]].map(([fill,dx,dy,weight]) =>
      `<text x="${x+dx}" y="${y+dy}" textLength="${width}" lengthAdjust="spacingAndGlyphs" fill="${fill}" stroke="${fill}" stroke-width="${weight}">${text}</text>`).join("")}
    </g>`;
  let name = holder.toUpperCase();
  let art = `<svg xmlns="http://www.w3.org/2000/svg" width="856" height="540" viewBox="0 0 856 540">
  <defs>
    <linearGradient id="enamel" x2="1" y2=".7">
      <stop stop-color="#021e20"/><stop offset=".39" stop-color="#126251"/><stop offset=".7" stop-color="#064138"/><stop offset="1" stop-color="#022127"/>
    </linearGradient>
    <linearGradient id="shade" x1="0" y1="0" x2=".2" y2="1">
      <stop stop-color="#06372f" stop-opacity="0"/><stop offset=".48" stop-color="#042f2b" stop-opacity=".06"/>
      <stop offset=".7" stop-color="#001812" stop-opacity=".44"/><stop offset="1" stop-color="#010a15" stop-opacity=".49"/>
    </linearGradient>
    <linearGradient id="foil" x1=".1" x2=".9" y1="0" y2=".5">
      <stop stop-color="#bc8544"/><stop offset=".2" stop-color="#ffefb8"/><stop offset=".37" stop-color="#f5cf82"/>
      <stop offset=".59" stop-color="#fff3bb"/><stop offset=".86" stop-color="#d8a050"/><stop offset="1" stop-color="#f5d598"/>
    </linearGradient>
    <linearGradient id="raised" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#fff5c6"/><stop offset=".44" stop-color="#f9dfa5"/><stop offset=".55" stop-color="#ca9d62"/><stop offset="1" stop-color="#fff3bd"/>
    </linearGradient>
    <linearGradient id="chip" x1="0" y1=".2" x2="1" y2=".65">
      <stop stop-color="#bb803c"/><stop offset=".18" stop-color="#f7d280"/><stop offset=".42" stop-color="#fff3c5"/>
      <stop offset=".58" stop-color="#daaf5d"/><stop offset=".73" stop-color="#f2d383"/><stop offset="1" stop-color="#b9853a"/>
    </linearGradient>
    <linearGradient id="sheen" x2=".95" y2=".35">
      <stop stop-color="#fff" stop-opacity=".01"/><stop offset=".34" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".53" stop-color="#f5f7ca" stop-opacity=".12"/><stop offset=".68" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" stitchTiles="stitch"/></filter>
  </defs>
  <path fill="url(#enamel)" d="M0 0H856V540H0Z"/>
  <g stroke="#c4e5ad" stroke-width="1.05" opacity=".19" fill="none">${waves}</g>
  <g transform="translate(700 158)" fill="none" stroke="#e3ce87" stroke-width="1" opacity=".18">${rings}</g>
  <path fill="url(#shade)" d="M0 0H856V540H0Z"/>
  <rect width="856" height="540" filter="url(#grain)" opacity=".1"/>
  <rect x="13" y="13" width="830" height="514" rx="24" fill="none" stroke="url(#foil)" stroke-width="1.5" opacity=".58"/>
  <g fill="url(#foil)" font-family="Georgia, serif">
    <text x="51" y="88" font-size="44" font-weight="bold" textLength="454" lengthAdjust="spacingAndGlyphs" letter-spacing="1.25">ARCANE EXPRESS</text>
    <text x="55" y="126" font-size="25" font-style="italic" fill="#ffebc2">Don't leave the tavern without it!</text>
  </g>
  <g transform="translate(682 166)">
    <g fill="none" stroke="url(#foil)">
      <circle r="130" opacity=".61" stroke-width="1.2"/><circle r="125" opacity=".47"/>
      <circle r="106" stroke-width="1.7"/><circle r="100" opacity=".55"/>
      <g opacity=".72" stroke-width="1.7">${rays}</g>
      <g opacity=".24" stroke-width=".98">${rosette}</g>
      <circle r="80" stroke-width="1.3"/>
    </g>
    <g fill="url(#foil)">${star(0,-129,18)}${star(0,129,18)}${star(129,0,18)}${star(-129,0,18)}</g>
    <g stroke="url(#foil)" stroke-width="3.6" stroke-linejoin="round">
      <path d="M0 -71 62 -35 62 35 0 71 -62 35 -62 -35Z" fill="#06332e"/>
      <path d="M0 -71 -43 24 43 24Z" fill="#125445"/>
      <path d="M0 -71 -62 -35 -43 24Z M43 24 62 -35 62 35Z M-43 24 0 71 43 24Z" fill="#48886c" fill-opacity=".6"/>
      <path d="M0 -71 62 -35 43 24Z M-43 24 -62 35 -62 -35Z" fill="#1b6454"/>
    </g>
    <text y="14" text-anchor="middle" font-family="Georgia,serif" font-size="31" font-weight="bold" fill="#ffe6a0">20</text>
  </g>
  <g fill="#fee49c">
    ${[[442,194,10],[490,245,16],[307,229,6],[532,85,6],[374,274,8],[527,203,5],[791,276,9],[570,264,5],[349,188,5],[396,212,5]].map(s => star(...s)).join("")}
  </g>
  <g transform="translate(57 183)">
    <rect width="113" height="87" rx="15" y="2" fill="#04201a" stroke="#011615" stroke-width="3"/>
    <rect width="113" height="87" rx="15" fill="url(#chip)" stroke="#fff1b5" stroke-width="2.3"/>
    <path d="M38 0V16L28 25V62L38 71V87M75 0V16L85 25V62L75 71V87M0 25H28M0 44H28M0 62H28M85 25H113M85 44H113M85 62H113M38 16H75M38 71H75M56 16V25H44V62H69V44H85" fill="none" stroke="#836331" stroke-width="2"/>
  </g>
  <g transform="translate(192 226)" stroke="#f7dfad" stroke-width="4.8" stroke-linecap="round" fill="none">
    ${repeat(4,i=>`<path d="M${i*9} -${9+i*6} q${6+i*3} ${9+i*6} 0 ${18+i*12}"/>`)}
  </g>
  <rect width="856" height="540" fill="url(#sheen)"/>
  ${number.split(" ").map((group, i) => emboss(51 + i * 198, 368, 57, 157, group)).join("")}
  ${emboss(54, 474, 34, Math.min(510, name.length * 23), escape(name))}
  <g fill="#eed39b" font-family="Arial,sans-serif" font-weight="bold">
    <text x="800" y="438" text-anchor="end" font-size="15.5" letter-spacing="2.8">MEMBER SINCE</text>
    <text x="800" y="475" text-anchor="end" font-size="30" font-family="Georgia,serif" letter-spacing="3">1492 DR</text>
  </g></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(art);
}

export function card(actor, label, value, detail) {
  let number = cardNumber(actor);
  let holder = actor.name.toWellFormed().replace(/[\u0000-\u001F\uFFFE\uFFFF]/g, " ").trim() || "Adventurer";
  let face = faces.get(actor);
  if (face?.holder !== holder || face.number !== number) {
    face = { holder, number, src: renderFace(holder, number) };
    faces.set(actor, face);
  }
  return `<div class="ax-card">
    <img class="ax-plastic" src="${face.src}" alt="Arcane Express · ${escape(holder)} · ${number}">
    <div class="ax-figures">
      <div><small>${label}</small><strong>${value}</strong></div>
      <div><small>${detail}</small><strong>${gold(balance(actor))}</strong></div>
    </div>
  </div>`;
}
