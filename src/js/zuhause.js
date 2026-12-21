/* Bild „Mein Zuhause“: das Haus (zwei freigestellte Bilder, Tag und Nacht) vor einer gezeichneten Landschaft – mit dem
   aktuellen Wetter vom DWD: Sonne oben rechts, Wolken je nach Bewölkung, Regen aufs Dach, Schnee mit Schneehaube, Hagel,
   Nebel, Gewitter, Sturm. Jahreszeit und Tageszeit kommen von uhr.js (setzeZeit – dieselben Zeiten wie bei den früheren
   Fotos), das Wetter von wetter.js (beiWetter).
   Von hinten nach vorne: Leinwand „hinten“ (Himmel, Sterne, Sonne oder Mond, Wolken, Blitz, Berge, Wiese, Waldrand),
   die beiden Hausbilder (weich überblendet), Leinwand „vorne“ (Schneehaube, Kaminrauch, Niederschlag, Blätter, Nebel).
   Läuft nur, solange die Karte zu sehen ist; mit „Bewegung reduzieren“ im Betriebssystem bleibt das Bild stehen.
   Ausprobieren: ?wetter=regen – oder sonne, teils, bewoelkt, nebel, wind, starkregen, schneeregen, schnee, hagel, gewitter;
   zusammen mit ?zeit=… z. B. index.html?zeit=2027-01-15T19:00&wetter=schnee */
import { HAUS_BILDER, BLITZ } from './einstellungen.js';
import { $, zoom } from './hilfen.js';
import { beiWetter } from './wetter.js';

const UEBERGANG = 1;            // Sekunden: so träge gleiten Farben zum neuen Zustand (nach etwa 3 s fertig)
const MAX_SCHAERFE = 1.5;       // höchstens 1,5 Leinwand-Pixel je CSS-Pixel – reicht für das weiche Bild und schont das Tablet
const HAUS_TIEFE = .55;         // Teilchen mit kleinerer Tiefe sind hinter dem Haus (landen auf dem Dach), die übrigen davor
const WOLKEN = 12;              // so viele Wolken bei bedecktem Himmel

/* ================= Farben ================= */
/* Je Tageszeit: Himmel oben, Mitte, Horizont (klar und bedeckt), Licht auf der Landschaft, Wolken hell und Schatten, Nebel.
   Auch bedeckt bleibt der Himmel farbig: mittags stahlblau, morgens lavendel bis pfirsich, abends violett bis rosé, nachts tiefblau. */
const ZEIT = {
  morgens: { klar: [[96, 134, 196], [178, 176, 204], [250, 200, 156]], trueb: [[88, 104, 150], [146, 138, 178], [204, 168, 164]],
    licht: [1, .9, .8], wolke: [[255, 232, 214], [176, 164, 184]], wolkeTrueb: [[222, 200, 212], [118, 110, 156]],
    nebel: [238, 206, 200], sonne: [255, 196, 120], sonneY: .27 },
  mittags: { klar: [[50, 116, 208], [106, 162, 226], [188, 218, 242]], trueb: [[84, 100, 134], [132, 148, 178], [186, 198, 214]],
    licht: [1, 1, 1], wolke: [[252, 252, 255], [198, 208, 222]], wolkeTrueb: [[222, 230, 246], [118, 134, 174]],
    nebel: [206, 222, 242], sonne: [255, 238, 176], sonneY: .2 },
  abends: { klar: [[44, 50, 106], [172, 94, 122], [250, 162, 94]], trueb: [[48, 42, 96], [116, 72, 120], [190, 112, 106]],
    licht: [.84, .64, .6], wolke: [[255, 190, 160], [124, 92, 116]], wolkeTrueb: [[194, 136, 150], [78, 58, 104]],
    nebel: [200, 152, 180], sonne: [255, 140, 70], sonneY: .3 },
  nachts: { klar: [[6, 10, 26], [12, 20, 44], [28, 42, 74]], trueb: [[10, 14, 36], [20, 28, 62], [40, 50, 92]],
    licht: [.2, .24, .36], wolke: [[58, 66, 88], [28, 32, 46]], wolkeTrueb: [[56, 64, 102], [24, 28, 56]],
    nebel: [46, 58, 102], sonne: null },
};
/* Je Jahreszeit bei Tageslicht: Berge, Hügel, Wiese hinten/vorne, Nadelbäume und vier Farben für Laubbäume (und Blätter im Wind) */
const LAND = {
  fruehling: { berg: [150, 172, 182], huegel: [96, 140, 104], wiese: [[132, 176, 92], [76, 124, 56]], nadel: [46, 86, 62],
    laub: [[112, 164, 82], [146, 190, 104], [236, 214, 226], [226, 236, 222]] },
  sommer: { berg: [140, 164, 176], huegel: [76, 120, 90], wiese: [[108, 156, 72], [56, 100, 42]], nadel: [36, 72, 50],
    laub: [[52, 104, 54], [74, 126, 62], [60, 112, 48], [88, 136, 66]] },
  herbst: { berg: [156, 160, 168], huegel: [128, 116, 82], wiese: [[146, 148, 86], [96, 96, 52]], nadel: [40, 70, 54],
    laub: [[206, 116, 44], [184, 64, 42], [214, 172, 62], [150, 120, 52]] },
  winter: { berg: [176, 186, 198], huegel: [112, 118, 120], wiese: [[150, 154, 130], [106, 112, 92]], nadel: [44, 66, 60],
    laub: [[112, 100, 94], [96, 90, 86], [120, 108, 100], [104, 96, 90]] },
};
const SCHNEE = [236, 242, 250];

/* ================= Hilfen ================= */
const klemm = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const weich = (a, b, v) => { const t = klemm((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const mal = (a, f) => a.map((v, i) => v * (Array.isArray(f) ? f[i] : f));
const rgb = (c, a = 1) => `rgba(${c.map(v => Math.round(klemm(v, 0, 255))).join()},${klemm(a).toFixed(3)})`;
const zz = (a, b) => a + Math.random() * (b - a);
const folge = saat => () => (saat = (saat * 16807) % 2147483647) / 2147483647;   // Zufallszahlen, bei gleicher Saat immer dieselben
const kopie = o => JSON.parse(JSON.stringify(o));
const NEUMOND = Date.UTC(2000, 0, 6, 18, 14), MONAT = 29.530588853 * 864e5;
const mondPhase = d => ((d - NEUMOND) % MONAT + MONAT) % MONAT / MONAT;         // 0 = Neumond, 0,5 = Vollmond

/* ================= Zustand ================= */
const karte = $('zuhause'), hinten = $('szeneHinten'), vorne = $('szeneVorne'), hausTag = $('hausTag'), hausNacht = $('hausNacht');
const gH = hinten.getContext('2d'), gV = vorne.getContext('2d');
const land = document.createElement('canvas'), gL = land.getContext('2d');   // Berge, Wiese, Wald: nur neu gemalt, wenn sich etwas ändert
const zeit = { jahreszeit: '', tageszeit: '', mondPhase: 0 };
const TEST = new URLSearchParams(location.search).get('wetter');
let wetter;                       // was im Bild zu sehen ist (wetterWerte)
let P = null, Z = null;           // Farben und Stärken: P = gerade zu sehen, Z = Ziel (P gleitet zu Z)
let L = null;                     // Aufteilung der Karte (Größe, Lage des Hauses, Horizont …)
let umriss = null;                // aus dem Tagbild: Oberkante je Bildspalte, Umriss, Kamin
let schaerfe = 1, landAlt = true, gemalt = false, neigung = 0;
let wolken = [];
const teile = { regen: [], schnee: [], hagel: [], spritzer: [], blaetter: [], rauch: [] };
const blitz = { naechster: 3, start: -9, pfad: [] };
let rauchUhr = 0;

/* ================= Wetter → was im Bild zu sehen ist ================= */
const TEST_WETTER = { sonne: 'clear-day', klar: 'clear-day', teils: 'partly-cloudy-day', bewoelkt: 'cloudy', nebel: 'fog',
  wind: 'wind', regen: 'rain', starkregen: 'rain', schneeregen: 'sleet', schnee: 'snow', hagel: 'hail', gewitter: 'thunderstorm' };
function testWetter(name) {
  const icon = TEST_WETTER[name] || name;
  return { icon, temperatur: /snow|sleet|hail/.test(icon) ? -1 : null, windRichtung: 250,
    wind: icon === 'wind' ? 55 : icon === 'thunderstorm' ? 35 : 12, niederschlag: name === 'starkregen' ? 8 : null };
}

/* Rohwerte vom DWD (wetter.js) → Stärken 0 … 1 */
function wetterWerte(j) {
  const art = (j?.icon || 'clear-day').replace(/-(day|night)$/, '');
  const bedeckung = j?.bewoelkung != null ? j.bewoelkung / 100
    : { clear: .05, 'partly-cloudy': .45, cloudy: .9, wind: .4, fog: .8 }[art] ?? .95;
  const mm = j?.niederschlag;                                                      // mm pro Stunde
  const menge = mm == null ? .5 : klemm(.3 + Math.log10(1 + mm) * .6, .3, 1);      // 0,1 mm → wenig · 1 mm → mittel · 10 mm → viel
  const regen = { rain: menge, thunderstorm: Math.max(.8, menge), sleet: menge * .6, hail: .3 }[art] || 0;
  const schnee = { snow: menge, sleet: menge * .6 }[art] || 0;
  const hagel = art === 'hail' ? .8 : 0;
  const nebel = art === 'fog' ? (j?.sicht != null ? klemm(1.2 - j.sicht / 2500, .6, 1) : 1) : 0;
  const nass = regen || schnee || hagel ? 1 : 0;
  return {
    art, regen, schnee, hagel, nebel,
    bedeckung: Math.max(bedeckung, nass ? .85 : 0),
    trueb: Math.max(weich(.45, .95, bedeckung), nass ? .9 : 0, nebel * .8),       // wie grau der Himmel ist
    wind: j?.wind ?? 8, richtung: j?.windRichtung ?? 250, temperatur: j?.temperatur ?? null,
    blitz: art === 'thunderstorm', sturm: art === 'wind' || (j?.wind ?? 0) >= 40,
  };
}
const windSeite = () => -Math.sin(wetter.richtung * Math.PI / 180);   // > 0: Wind weht nach rechts (Blick nach Norden angenommen)
const windPx = () => windSeite() * Math.min(wetter.wind, 80) * .9 * L.sk;

/* Zielfarben aus Tageszeit, Jahreszeit und Wetter */
function zielWerte() {
  const z = ZEIT[zeit.tageszeit], l = LAND[zeit.jahreszeit], w = wetter, nacht = zeit.tageszeit === 'nachts', n = w.nebel;
  // Schneedecke: wenn es schneit – und im Winter bei Frost (dann bleibt Schnee liegen)
  const decke = w.art === 'snow' || (zeit.jahreszeit === 'winter' && w.temperatur != null && w.temperatur <= 1) ? 1 : 0;
  const dunkel = 1 - .2 * w.regen - .1 * w.schnee - (w.blitz ? .15 : 0);
  const himmel = z.klar.map((c, i) => mal(mix(c, z.trueb[i], w.trueb), dunkel));
  const licht = mal(z.licht, 1 - .18 * w.trueb);
  const hell = min => z.licht.map(v => Math.max(v, min));
  const weiss = mal(SCHNEE, hell(.5));                 // Schnee bleibt auch nachts hell (reflektiert)
  const nebelFarbe = mix(himmel[2], z.nebel, .5);
  // Landschaft: Grundfarbe im Licht, mit Schnee, Dunst zum Horizont hin und Nebel
  const farbe = (c, schnee, dunst, neb) => mix(mix(mix(mal(c, licht), weiss, schnee * decke), himmel[2], dunst), nebelFarbe, neb * n);
  return {
    h0: himmel[0], h1: himmel[1], h2: himmel[2],
    berg: farbe(l.berg, .8, .45, .9), huegel: farbe(l.huegel, .6, .2, .75), nadel: farbe(l.nadel, .45, .06, .55),
    laub: l.laub.map(c => farbe(c, .55, .06, .55)),
    wiese0: farbe(l.wiese[0], 1, .1, .5), wiese1: farbe(l.wiese[1], 1, 0, .3),
    wolkeHell: mal(mix(z.wolke[0], z.wolkeTrueb[0], w.trueb), dunkel),
    wolkeSchatten: mal(mix(z.wolke[1], z.wolkeTrueb[1], w.trueb), dunkel),
    sonne: z.sonne ? (1 - weich(.4, .85, w.bedeckung)) * (1 - .85 * n) : 0,
    sonneFarbe: z.sonne || [255, 170, 90], sonneY: z.sonneY ?? .3,
    mond: nacht ? (1 - weich(.5, .92, w.bedeckung)) * (1 - .7 * n) : 0,
    sterne: nacht ? (1 - weich(.15, .8, w.bedeckung)) * (1 - n) : 0,
    nebel: n, nebelFarbe, decke, weiss,
    // Niederschlag farbig: Regen blau (vorne heller, cyan), Flocken weiß mit eisblauem Schimmer, Hagel eisig türkis
    tropfen: mal([92, 156, 255], hell(.7)), tropfenVorn: mal([126, 214, 255], hell(.75)),
    flocke: mal([246, 250, 255], hell(.6)), flockeSchein: mal([130, 196, 255], hell(.65)),
    korn: mal([196, 244, 255], hell(.65)), kornSchein: mal([70, 196, 240], hell(.65)),
    rauch: mal([206, 206, 210], hell(.3)),
    schein: { morgens: .25, mittags: 0, abends: .6, nachts: 1 }[zeit.tageszeit],   // warmes Licht aus dem Haus auf der Wiese
    schatten: nacht ? .15 : .35 * (1 - .5 * w.trueb),
  };
}

/* P ein Stück näher an Z bringen; true, wenn sich dabei etwas geändert hat */
function gleiten(a, b, k) {
  let bewegt = false;
  const farbe = (x, y) => { for (let i = 0; i < 3; i++) { const d = y[i] - x[i]; if (Math.abs(d) > .3) { x[i] += d * k; bewegt = true; } else x[i] = y[i]; } };
  for (const s in b) {
    if (!Array.isArray(b[s])) { const d = b[s] - a[s]; if (Math.abs(d) > .002) { a[s] += d * k; bewegt = true; } else a[s] = b[s]; }
    else if (Array.isArray(b[s][0])) b[s].forEach((c, i) => farbe(a[s][i], c));
    else farbe(a[s], b[s]);
  }
  return bewegt;
}

/* Neue Tageszeit, Jahreszeit oder neues Wetter */
function neuesZiel() {
  if (!zeit.tageszeit) return;                  // uhr.js hat sich noch nicht gemeldet
  Z = zielWerte();
  if (!P || !gemalt) { P = kopie(Z); landAlt = true; }
  hausZeigen();
  teileAbgleichen();
  pruefen();
}

export function setzeZeit(jahreszeit, tageszeit, datum) {
  zeit.mondPhase = mondPhase(datum);
  if (jahreszeit === zeit.jahreszeit && tageszeit === zeit.tageszeit) return;
  Object.assign(zeit, { jahreszeit, tageszeit });
  neuesZiel();
}

beiWetter(j => { wetter = wetterWerte(TEST ? testWetter(TEST) : j); neuesZiel(); });

/* ================= Das Haus ================= */
/* Nacht: Nachtbild. Abends und morgens liegt es halb über dem Tagbild (Licht in den Fenstern), bei trübem Wetter etwas mehr. */
function hausZeigen() {
  const tz = zeit.tageszeit, w = wetter;
  const nacht = tz === 'nachts' ? 1 : Math.min(.85, { morgens: .3, mittags: 0, abends: .55 }[tz] + .3 * w.trueb + .1 * w.nebel);
  const hell = { morgens: .95, mittags: 1, abends: .82, nachts: .6 }[tz] * (1 - .12 * w.trueb - .06 * w.regen);
  const satt = (1 - .08 * w.trueb) * (1 - .2 * w.nebel), warm = { morgens: .12, mittags: 0, abends: .2, nachts: 0 }[tz];
  hausNacht.style.opacity = nacht.toFixed(2);
  // Das Tagbild verschwindet erst, wenn das Nachtbild ganz da ist – sonst schiene beim Überblenden der Himmel durchs Haus
  hausTag.style.transition = nacht >= 1 ? 'opacity 0s 3s, filter 3s ease' : 'filter 3s ease';
  hausTag.style.opacity = nacht >= 1 ? '0' : '1';
  hausTag.style.filter = `brightness(${hell.toFixed(2)}) saturate(${satt.toFixed(2)}) sepia(${warm})`;
}

/* Umriss aus dem Tagbild: oberster sichtbarer Punkt je Spalte (dort landen Regen und Schnee), Rahmen, Kamin */
function umrissLesen(img) {
  try {
    const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const a = g.getImageData(0, 0, w, h).data, oben = new Int16Array(w).fill(-1);
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) if (a[(y * w + x) * 4 + 3] > 128) { oben[x] = y; break; }
      if (oben[x] < 0) continue;
      let u = h - 1;
      while (a[(u * w + x) * 4 + 3] <= 128) u--;
      x0 = Math.min(x0, x); x1 = x; y0 = Math.min(y0, oben[x]); y1 = Math.max(y1, u);
    }
    if (x1 <= x0) return null;
    // Kamin: schmale Spitze, die deutlich über die Dachkante links und rechts davon hinausragt
    const spitze = x => oben[x] < 0 || oben[x - 20] < 0 || oben[x + 20] < 0 ? 0 : Math.min(oben[x - 20], oben[x + 20]) - oben[x];
    let best = 8, kx = -1;
    for (let x = x0 + 20; x < x1 - 20; x++) if (spitze(x) > best) { best = spitze(x); kx = x; }
    let kamin = null;
    if (kx >= 0) {
      const spalten = [];
      for (let x = kx - 25; x <= kx + 25; x++) if (spitze(x) >= best - 3) spalten.push(x);
      const mitte = Math.round(spalten.reduce((s, x) => s + x, 0) / spalten.length);
      kamin = { x: mitte, y: oben[mitte] };
    }
    return { oben, box: { x0, y0, x1, y1 }, kamin };
  } catch (e) { return null; }    // z. B. als Datei geöffnet: Bild nicht auslesbar → ohne Spritzer auf dem Dach
}

/* Oberkante des Hauses an der Stelle x der Karte (null = dort ist kein Haus) */
function dachY(x) {
  if (!umriss) return null;
  const y = umriss.oben[Math.round((x - L.ox) / L.s)];
  return y >= 0 ? L.oy + y * L.s : null;
}

/* ================= Aufteilung der Karte ================= */
function aufteilen() {
  const b = karte.clientWidth, h = karte.clientHeight;
  if (!b || !h) return false;
  const iw = hausTag.naturalWidth || 1408, ih = hausTag.naturalHeight || 768;
  const box = umriss?.box || { x0: 0, y0: 0, x1: iw, y1: ih };
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  const s = Math.min(h * .5 / bh, b * .64 / bw), hh = bh * s, basis = h * .87;   // Haus höchstens halb so hoch und 64 % so breit wie die Karte
  const ox = (b - bw * s) / 2 - box.x0 * s, oy = basis - box.y1 * s;     // linke obere Ecke des Hausbilds
  L = { b, h, s, hh, basis, ox, oy, links: ox + box.x0 * s, rechts: ox + box.x1 * s, horizont: basis - hh * .4, sk: h / 560 };
  for (const img of [hausTag, hausNacht]) Object.assign(img.style, { left: ox + 'px', top: oy + 'px', width: iw * s + 'px' });

  schaerfe = Math.min(MAX_SCHAERFE, (window.devicePixelRatio || 1) * zoom());
  for (const c of [hinten, vorne, land]) {
    c.width = Math.round(b * schaerfe); c.height = Math.round(h * schaerfe);
    c.getContext('2d').setTransform(schaerfe, 0, 0, schaerfe, 0, 0);
  }
  // Landschaft – immer dieselbe (feste Saat), Maße relativ zur Hausgröße
  L.berge = kamm(3, hh * .6);
  L.huegel = kamm(9, hh * .22);
  const r = folge(7), abstand = hh * .05;
  L.baeume = [];
  for (let x = -abstand; x < b + abstand; x += abstand * (.5 + r())) {
    const laub = r() < .45, hoehe = hh * (laub ? .1 + r() * .06 : .12 + r() * .1);
    L.baeume.push({ x, y: L.horizont + r() * hh * .015, hoehe, breite: hoehe * (laub ? .8 : .38), laub, farbe: r() * 4 | 0 });
  }
  const rs = folge(11);
  L.sterne = Array.from({ length: 140 }, () => ({ x: rs() * b, y: rs() ** 1.5 * L.horizont * .85, g: .6 + rs() * 1.1, p: rs() * 7, v: .5 + rs() * 2 }));
  L.schwaden = [[L.horizont - hh * .1, .5, 5], [basis - hh * .3, .6, -7], [basis + hh * .02, .5, 10], [(basis + h) / 2 + hh * .1, .6, -12]]
    .map(([y, hoehe, v]) => ({ y, h: hh * hoehe, v, x: Math.random() }));
  wolken.forEach(w => { w.stand = ''; });
  landAlt = true;
  return true;
}

/* Bergkamm als Punkte von links nach rechts: Summe einiger Sinuswellen, Breite relativ zur Hausgröße */
function kamm(saat, hoehe) {
  const r = folge(saat), wellen = [1.3, 2.7, 5.1, 9.7].map((f, i) => ({ f: f * (.8 + .4 * r()), p: r() * 7, a: 1 / (i + 1) }));
  const summe = wellen.reduce((s, w) => s + w.a, 0), punkte = [];
  for (let x = 0; x <= L.b + 8; x += 8) {
    const t = x / (L.hh * 5), v = wellen.reduce((s, w) => s + w.a * Math.sin(w.f * t * 6.283 + w.p), 0) / summe;
    punkte.push([x, L.horizont - hoehe * (.5 + .5 * v)]);
  }
  return punkte;
}

function wolkenErzeugen() {
  const r = folge(5);
  wolken = Array.from({ length: WOLKEN }, () => {
    const n = 5 + (r() * 4 | 0), puffs = [];
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1), bogen = Math.sin(u * Math.PI);
      puffs.push({ dx: (u - .5) * 2.2 + (r() - .5) * .3, dy: -bogen * (.25 + r() * .3), r: .45 + r() * .3 * bogen + .1 });
    }
    return { x: r() * 1.6 - .3, y: .05 + r() * .28, g: .7 + r() * .6, v: .6 + r() * .8, puffs, a: 0, bild: null, stand: '' };
  });
}

/* ================= Teilchen: Regen, Schnee, Hagel, Blätter ================= */
/* Neue Teilchen gleich überall im Bild (beim Start, nach Größenänderung, ohne Bewegung) – sonst setzen sie oben ein */
function teileAbgleichen(irgendwo = !gemalt || ruhig.matches) {
  if (!L) return;
  const f = L.b * L.h / (1000 * 560);          // 1 = so groß wie die Karte am WQHD-Bildschirm
  const anpassen = (liste, anzahl, neu) => { while (liste.length > anzahl) liste.pop(); while (liste.length < anzahl) liste.push(neu(irgendwo)); };
  anpassen(teile.regen, Math.round(wetter.regen * 380 * f), neuerTropfen);
  anpassen(teile.schnee, Math.round(wetter.schnee * 260 * f), neueFlocke);
  anpassen(teile.hagel, Math.round(wetter.hagel * 170 * f), neuesKorn);
  anpassen(teile.blaetter, wetter.sturm && zeit.jahreszeit !== 'winter' ? Math.round(14 * Math.sqrt(f)) : 0, neuesBlatt);
}
function teileNeu() { for (const k in teile) teile[k] = []; teileAbgleichen(true); }

/* irgendwo = beim Erzeugen schon irgendwo im Bild, sonst oben über dem Bild */
function neuerTropfen(irgendwo) {
  const z = Math.random();
  return { x: zz(-.15, 1.15) * L.b, y: irgendwo ? zz(-.2, 1) * L.h : -zz(0, .3) * L.h, z,
    v: (1.2 + .6 * z + zz(0, .2)) * 560 * L.sk, len: (.6 + .9 * z) * 18 * L.sk };
}
function neuesKorn(irgendwo) {
  const z = Math.random();
  return { x: zz(-.1, 1.1) * L.b, y: irgendwo ? zz(-.2, 1) * L.h : -zz(0, .3) * L.h, z, v: (1.5 + .6 * z) * 560 * L.sk, r: (.9 + 1.1 * z) * L.sk };
}
function neueFlocke(irgendwo) {
  const z = Math.random();
  return { x: zz(-.1, 1.1) * L.b, y: irgendwo ? zz(-.1, 1) * L.h : -zz(.02, .2) * L.h, z, r: (.7 + 1.6 * z) * L.sk,
    v: (22 + 50 * z) * L.sk * zz(.8, 1.2), p: zz(0, 7), a: zz(4, 14) * L.sk };
}
function neuesBlatt(irgendwo) {
  const rechts = windSeite() >= 0;
  return { x: irgendwo ? Math.random() * L.b : rechts ? -20 : L.b + 20, y: zz(.2, .9) * L.h, v: zz(.7, 1.3), w: zz(0, 7), d: zz(0, 7),
    g: zz(3, 6) * L.sk, f: Math.random() * 4 | 0 };
}

/* Wo ein Teilchen landet: hinten auf dem Dach oder auf der Wiese hinter dem Haus, vorne auf der Wiese davor */
function auftreffen(p) {
  if (p.z >= HAUS_TIEFE) { p.dach = false; return L.basis + (L.h - L.basis) * (p.z - HAUS_TIEFE) / (1 - HAUS_TIEFE); }
  const boden = L.horizont + (L.basis - L.horizont) * p.z / HAUS_TIEFE, dach = dachY(p.x);
  p.dach = dach != null && dach < boden;
  return p.dach ? dach : boden;
}

function fallen(liste, dt, schraeg, korn) {
  for (let i = 0; i < liste.length; i++) {
    const p = liste[i], vorher = p.y;
    p.y += p.v * dt; p.x += p.v * schraeg * dt;
    const ende = auftreffen(p);
    if (p.y < ende) continue;
    if (vorher < ende) spritzen(p.x, ende, p.z, p.dach, korn);
    liste[i] = korn ? neuesKorn(false) : neuerTropfen(false);
  }
}
function spritzen(x, y, z, dach, korn) {
  const n = korn ? 2 : dach ? 3 : Math.random() < .5 ? 1 : 0;     // auf dem Dach spritzt es deutlicher
  if (teile.spritzer.length > 220) return;
  for (let k = 0; k < n; k++) teile.spritzer.push({ x, y, vx: zz(-1, 1) * 45 * L.sk, vy: -zz(.4, 1) * (korn ? 120 : 70) * L.sk,
    t: 0, dauer: korn ? .45 : .28, g: (.6 + .8 * z) * L.sk, korn });
}

function schritt(dt, t) {
  if (gleiten(P, Z, 1 - Math.exp(-dt / UEBERGANG))) landAlt = true;
  // Wolken: so viele, wie die Bewölkung sagt; sie ziehen mit dem Wind
  const anzahl = Math.round(wetter.bedeckung * WOLKEN), seite = windSeite() < 0 ? -1 : 1;
  const tempo = (3 + Math.min(wetter.wind, 80) * .45) * L.sk / L.b;
  wolken.forEach((w, i) => {
    w.a += ((i < anzahl ? 1 : 0) - w.a) * Math.min(1, dt * .4);
    w.x += seite * tempo * w.v * dt;
    if (w.x > 1.3) w.x = -.3; else if (w.x < -.3) w.x = 1.3;
  });
  neigung = klemm(wetter.wind / 70, 0, .45) * windSeite();
  fallen(teile.regen, dt, neigung, false);
  fallen(teile.hagel, dt, neigung * .5, true);
  const wind = windPx();
  teile.schnee.forEach((p, i) => {
    p.y += p.v * dt;
    p.x += (wind * (.3 + .7 * p.z) + Math.sin(t * 1.1 + p.p) * p.a) * dt;
    if (p.x < -20) p.x += L.b + 40; else if (p.x > L.b + 20) p.x -= L.b + 40;
    if (p.y >= auftreffen(p)) teile.schnee[i] = neueFlocke(false);
  });
  for (const p of teile.spritzer) { p.t += dt; p.vy += 900 * L.sk * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  teile.spritzer = teile.spritzer.filter(p => p.t < p.dauer);
  const rechts = windSeite() >= 0 ? 1 : -1;
  teile.blaetter.forEach((p, i) => {
    p.x += rechts * (50 + Math.min(wetter.wind, 90) * 1.5) * p.v * L.sk * dt;
    p.y += (Math.sin(t * 2.2 + p.w) * 40 + 12) * L.sk * dt;
    p.d += dt * 5 * p.v;
    if (p.x < -30 || p.x > L.b + 30 || p.y > L.h + 20) teile.blaetter[i] = neuesBlatt(false);
  });
  // Kaminrauch, wenn es kalt ist (ohne Temperatur: im Winter)
  const k = umriss?.kamin, rauchen = k && (wetter.temperatur != null ? wetter.temperatur <= 10 : zeit.jahreszeit === 'winter');
  if (rauchen && (rauchUhr -= dt) <= 0) {
    rauchUhr = .35;
    teile.rauch.push({ x: L.ox + k.x * L.s, y: L.oy + k.y * L.s, r: 3 * L.sk, t: 0, dauer: zz(5, 7), w: zz(0, 7) });
  }
  for (const p of teile.rauch) { p.t += dt; p.y -= 16 * L.sk * dt; p.x += (wind * .35 + Math.sin(p.t * 1.5 + p.w) * 4 * L.sk) * dt; p.r += 3.5 * L.sk * dt; }
  teile.rauch = teile.rauch.filter(p => p.t < p.dauer);
  for (const s of L.schwaden) s.x += s.v * L.sk * dt / (L.b * 1.25);
  // Gewitter: alle 9–28 Sekunden ein Blitz
  if (BLITZ && wetter.blitz && t > blitz.naechster) {
    blitz.start = t; blitz.naechster = t + zz(9, 28); blitz.pfad = [];
    let x = zz(.1, .7) * L.b, y = 0;
    const bis = L.horizont - L.hh * .1;
    while (y < bis) { blitz.pfad.push([x, y]); y += zz(.04, .09) * L.h; x += zz(-1, 1) * .04 * L.b; }
    blitz.pfad.push([x, bis]);
  }
}
function blitzHelligkeit(t) {          // kurz hell, kurz dunkler, nochmal hell, dann abklingen
  const a = t - blitz.start;
  if (a < 0 || a > .7) return 0;
  return a < .05 ? a / .05 : a < .12 ? 1 - (a - .05) / .07 * .75 : a < .2 ? .25 + (a - .12) / .08 * .5 : .75 * (1 - (a - .2) / .5);
}

/* ================= Malen ================= */
function malen(t) {
  if (landAlt) { maleLand(); landAlt = false; }
  maleHinten(t);
  maleVorne(t);
  gemalt = true;
}

function maleHinten(t) {
  const g = gH, { b, h, horizont } = L;
  const gr = g.createLinearGradient(0, 0, 0, horizont);
  gr.addColorStop(0, rgb(P.h0)); gr.addColorStop(.55, rgb(P.h1)); gr.addColorStop(1, rgb(P.h2));
  g.fillStyle = gr; g.fillRect(0, 0, b, h);
  if (P.sterne > .01) {
    g.fillStyle = '#eef2ff';
    for (const s of L.sterne) { g.globalAlpha = P.sterne * (.45 + .55 * Math.sin(t * s.v + s.p) ** 2); g.fillRect(s.x, s.y, s.g, s.g); }
    g.globalAlpha = 1;
  }
  if (P.mond > .01) maleMond(g, b * .84, h * .2, Math.max(9, L.hh * .065), P.mond);
  if (P.sonne > .01) maleSonne(g, t);
  const schluessel = [...P.wolkeHell, ...P.wolkeSchatten].map(v => v >> 2).join();
  for (const w of wolken) {
    if (w.a < .01) continue;
    if (w.stand !== schluessel) wolkenBild(w, schluessel);
    g.globalAlpha = w.a;
    g.drawImage(w.bild, w.x * b - w.br / 2, w.y * h - w.ho / 2, w.br, w.ho);
  }
  g.globalAlpha = 1;
  const hell = blitzHelligkeit(t);
  if (hell > .05 && t - blitz.start < .35) {           // Blitz: breiter violetter Schein, darauf ein warmweißer Kern
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); blitz.pfad.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = rgb([186, 120, 255], .55 * hell); g.lineWidth = 6 * L.sk;
    g.shadowColor = 'rgba(160,90,255,.95)'; g.shadowBlur = 22 * L.sk;
    g.stroke();
    g.strokeStyle = rgb([255, 246, 210], hell); g.lineWidth = 1.8 * L.sk;
    g.shadowColor = 'rgba(255,220,150,.9)'; g.shadowBlur = 6 * L.sk;
    g.stroke();
    g.restore();
  }
  g.drawImage(land, 0, 0, b, h);
}

/* Sonne oben rechts: Schein, langsam drehende Strahlen, Scheibe */
function maleSonne(g, t) {
  const x = L.b * .86, y = L.h * P.sonneY, r = Math.max(12, L.hh * .085), a = P.sonne, c = P.sonneFarbe;
  const gr = g.createRadialGradient(x, y, r * .5, x, y, r * 6);
  gr.addColorStop(0, rgb(c, .45 * a)); gr.addColorStop(1, rgb(c, 0));
  g.fillStyle = gr; g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
  g.save(); g.translate(x, y); g.rotate(t * .04);
  g.fillStyle = rgb(c, .2 * a); g.beginPath();
  for (let i = 0; i < 12; i++) {
    const w = i * Math.PI / 6, l = r * (2.4 + .5 * Math.sin(t * .8 + i * 1.7)), q = r * .13;
    g.moveTo(Math.cos(w) * r * 1.2 - Math.sin(w) * q, Math.sin(w) * r * 1.2 + Math.cos(w) * q);
    g.lineTo(Math.cos(w) * l, Math.sin(w) * l);
    g.lineTo(Math.cos(w) * r * 1.2 + Math.sin(w) * q, Math.sin(w) * r * 1.2 - Math.cos(w) * q);
  }
  g.fill(); g.restore();
  g.fillStyle = rgb(mix(c, [255, 255, 245], .6), a); g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
}

/* Mond in der echten Mondphase (zunehmend rechts hell, abnehmend links) */
function maleMond(g, x, y, r, a) {
  const p = zeit.mondPhase, k = Math.cos(2 * Math.PI * p), zunehmend = p < .5, hell = (1 - k) / 2;
  const gr = g.createRadialGradient(x, y, r, x, y, r * 5);
  gr.addColorStop(0, rgb([200, 210, 240], .22 * a * hell)); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
  g.fillStyle = rgb([70, 80, 110], .3 * a); g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
  g.fillStyle = rgb([242, 238, 222], a); g.beginPath();
  g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !zunehmend);
  g.ellipse(x, y, r * Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, k > 0 ? zunehmend : !zunehmend);
  g.fill();
}

/* Eine Wolke aus weichen Bällen: erst der Schatten etwas tiefer, dann die helle Oberseite – als Bild zwischengespeichert */
function wolkenBild(w, schluessel) {
  const R = L.hh * .16 * w.g, br = R * 4.6, ho = R * 2.8;
  const c = w.bild || document.createElement('canvas');
  c.width = Math.ceil(br * schaerfe); c.height = Math.ceil(ho * schaerfe);
  const g = c.getContext('2d');
  g.setTransform(schaerfe, 0, 0, schaerfe, 0, 0);
  for (const [farbe, dy, f, a] of [[P.wolkeSchatten, R * .16, 1, .9], [P.wolkeHell, -R * .04, .9, .95]]) {
    for (const p of w.puffs) {
      const x = br / 2 + p.dx * R, y = ho * .58 + p.dy * R + dy, rr = p.r * R * f;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, rgb(farbe, a)); gr.addColorStop(.55, rgb(farbe, a * .75)); gr.addColorStop(1, rgb(farbe, 0));
      g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }
  Object.assign(w, { bild: c, stand: schluessel, br, ho });
}

/* Berge, Hügel, Wiese, Waldrand, Schatten unter dem Haus und warmes Licht aus den Fenstern */
function maleLand() {
  const g = gL, { b, h, horizont } = L;
  g.clearRect(0, 0, b, h);
  for (const [punkte, farbe] of [[L.berge, P.berg], [L.huegel, P.huegel]]) {
    g.fillStyle = rgb(farbe); g.beginPath(); g.moveTo(0, horizont + 2);
    for (const [x, y] of punkte) g.lineTo(x, y);
    g.lineTo(b, horizont + 2); g.closePath(); g.fill();
  }
  const gr = g.createLinearGradient(0, horizont, 0, h);
  gr.addColorStop(0, rgb(P.wiese0)); gr.addColorStop(1, rgb(P.wiese1));
  g.fillStyle = gr; g.fillRect(0, horizont, b, h - horizont);
  for (const t of L.baeume) { g.fillStyle = rgb(t.laub ? P.laub[t.farbe] : P.nadel); baum(g, t); }
  const mx = (L.links + L.rechts) / 2, rx = (L.rechts - L.links) * .58;
  oval(g, mx, L.basis - L.hh * .015, rx, L.hh * .07, [0, 0, 0], P.schatten);
  if (P.schein > .01) oval(g, mx - rx * .1, L.basis + L.hh * .06, rx * .8, L.hh * .14, [255, 186, 110], .22 * P.schein);
}
function baum(g, t) {
  g.beginPath();
  if (t.laub) {                               // runde Krone aus drei Bällen, kurzer Stamm
    const r = t.breite / 2, y = t.y - t.hoehe + r;
    for (const [dx, dy, f] of [[0, 0, 1], [-.45, .45, .7], [.45, .4, .72]]) { g.moveTo(t.x + dx * r + f * r, y + dy * r); g.arc(t.x + dx * r, y + dy * r, f * r, 0, 6.2832); }
    g.rect(t.x - r * .1, y + r * .8, r * .2, t.y - y - r * .8);
  } else {                                    // Nadelbaum aus drei Stufen
    const w = t.breite / 2, h = t.hoehe;
    for (let k = 0; k < 3; k++) {
      const spitze = t.y - h * (1 - .26 * k), fuss = t.y - h * (.62 - .26 * k), breit = w * (.55 + .25 * k);
      g.moveTo(t.x, spitze); g.lineTo(t.x + breit, fuss); g.lineTo(t.x - breit, fuss); g.closePath();
    }
    g.rect(t.x - w * .08, t.y - h * .12, w * .16, h * .12);
  }
  g.fill();
}
function oval(g, x, y, rx, ry, c, a) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, rgb(c, a)); gr.addColorStop(1, rgb(c, 0));
  g.fillStyle = gr; g.fillRect(-rx, -rx, rx * 2, rx * 2);
  g.restore();
}

function maleVorne(t) {
  const g = gV, { b, h } = L;
  g.clearRect(0, 0, b, h);
  // Schneehaube entlang der Oberkante des Hauses (bei Sprüngen – Wand, Kamin – neu ansetzen)
  if (umriss && P.decke > .02) {
    const { oben, box } = umriss, schritt = Math.max(1, Math.round(2 / L.s)), dicke = Math.max(2, 7 * L.s);
    g.strokeStyle = rgb(P.weiss, .95 * P.decke); g.lineWidth = dicke; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    let vorher = -1;
    for (let ix = box.x0; ix <= box.x1; ix += schritt) {
      const y = oben[ix], px = L.ox + ix * L.s, py = L.oy + y * L.s - dicke * .15;
      if (y < 0) { vorher = -1; continue; }
      if (vorher < 0 || Math.abs(y - vorher) > 3 * schritt) g.moveTo(px, py); else g.lineTo(px, py);
      vorher = y;
    }
    g.stroke();
  }
  for (const p of teile.rauch) {
    const a = .3 * Math.min(1, p.t * 3) * (1 - p.t / p.dauer) * (1 - .6 * wetter.regen);
    const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    gr.addColorStop(0, rgb(P.rauch, a)); gr.addColorStop(1, rgb(P.rauch, 0));
    g.fillStyle = gr; g.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
  }
  // Regen: hinten dünn und blau, vorne kräftiger und heller (cyan)
  if (teile.regen.length) {
    g.lineCap = 'round';
    for (const [vorn, breite, a, farbe] of [[false, .9, .5, P.tropfen], [true, 1.5, .75, P.tropfenVorn]]) {
      g.strokeStyle = rgb(farbe, a); g.lineWidth = breite * L.sk; g.beginPath();
      for (const p of teile.regen) if ((p.z >= HAUS_TIEFE) === vorn) { g.moveTo(p.x - p.len * neigung, p.y - p.len); g.lineTo(p.x, p.y); }
      g.stroke();
    }
  }
  // Flocken und Hagelkörner: erst ein farbiger Schimmer (größer, durchscheinend), darauf der helle Kern
  for (const [liste, kern, schein] of [[teile.schnee, P.flocke, P.flockeSchein], [teile.hagel, P.korn, P.kornSchein]]) {
    if (!liste.length) continue;
    for (const [vorn, a] of [[false, .7], [true, .95]]) {
      for (const [farbe, f, deck] of [[schein, 2.3, .3], [kern, 1, 1]]) {
        g.fillStyle = rgb(farbe, a * deck); g.beginPath();
        for (const p of liste) if ((p.z >= HAUS_TIEFE) === vorn) { g.moveTo(p.x + p.r * f, p.y); g.arc(p.x, p.y, p.r * f, 0, 6.2832); }
        g.fill();
      }
    }
  }
  for (const p of teile.spritzer) {
    g.globalAlpha = .85 * (1 - p.t / p.dauer);
    g.fillStyle = rgb(p.korn ? P.korn : P.tropfenVorn);
    g.fillRect(p.x, p.y, p.g * 1.5, p.g * 1.5);
  }
  g.globalAlpha = 1;
  for (const p of teile.blaetter) {
    g.save(); g.translate(p.x, p.y); g.rotate(p.d); g.scale(1, .35 + .65 * Math.abs(Math.sin(p.d * .8)));
    g.fillStyle = rgb(P.laub[p.f]); g.beginPath(); g.ellipse(0, 0, p.g, p.g * .5, 0, 0, 6.2832); g.fill();
    g.restore();
  }
  // Nebel: Schwaden ziehen langsam durch, darüber ein leichter Schleier
  if (P.nebel > .02) {
    const bild = nebelBild(), breite = b * 1.25;
    g.globalAlpha = P.nebel * .85;
    for (const s of L.schwaden) {
      const x0 = (s.x % 1 + 1) % 1 * breite;
      g.drawImage(bild, x0 - breite, s.y - s.h / 2, breite, s.h);
      g.drawImage(bild, x0, s.y - s.h / 2, breite, s.h);
    }
    g.globalAlpha = 1;
    g.fillStyle = rgb(P.nebelFarbe, .2 * P.nebel); g.fillRect(0, 0, b, h);
  }
  const hell = blitzHelligkeit(t);
  if (hell > .01) { g.fillStyle = rgb([208, 186, 255], .3 * hell); g.fillRect(0, 0, b, h); }   // Blitzlicht leicht violett
}

/* Eine Nebelschwade aus vielen weichen Bällen, links und rechts nahtlos aneinanderzusetzen */
let nebel = null, nebelSchluessel = '';
function nebelBild() {
  const schluessel = P.nebelFarbe.map(v => v >> 3).join();
  if (nebel && schluessel === nebelSchluessel) return nebel;
  nebelSchluessel = schluessel;
  nebel = nebel || document.createElement('canvas');
  const w = 512, h = 128, g = nebel.getContext('2d'), r = folge(3);
  nebel.width = w; nebel.height = h;
  for (let i = 0; i < 46; i++) {
    const x = r() * w, y = h * (.35 + r() * .3), rad = h * (.25 + r() * .3);
    for (const dx of [-w, 0, w]) {
      const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, rad);
      gr.addColorStop(0, rgb(P.nebelFarbe, .22)); gr.addColorStop(1, rgb(P.nebelFarbe, 0));
      g.fillStyle = gr; g.fillRect(x + dx - rad, y - rad, rad * 2, rad * 2);
    }
  }
  return nebel;
}

/* ================= Ablauf ================= */
/* Läuft nur, wenn die Karte zu sehen ist (Dashboard, Tab im Vordergrund). Bewegt sich viel (Niederschlag, Wind),
   30 Bilder pro Sekunde, sonst 15. Mit „Bewegung reduzieren“ wird nur bei Änderungen ein stehendes Bild gemalt. */
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
let raf = 0, zuletzt = 0, angehalten = 0, sichtbar = true;

function bild(jetzt) {
  raf = requestAnimationFrame(bild);
  const viel = teile.regen.length || teile.schnee.length || teile.hagel.length || teile.blaetter.length;
  if (jetzt - zuletzt < 1000 / (viel ? 30 : 15) - 4) return;
  const dt = Math.min(.1, (jetzt - zuletzt) / 1000);
  zuletzt = jetzt;
  schritt(dt, jetzt / 1000);
  malen(jetzt / 1000);
}

/* Sofort im Zielzustand (nach langer Pause oder ohne Bewegung) */
function sofort() {
  P = kopie(Z); landAlt = true;
  const anzahl = Math.round(wetter.bedeckung * WOLKEN);
  wolken.forEach((w, i) => { w.a = i < anzahl ? 1 : 0; });
}

function pruefen() {
  if (!L || !Z) return;
  const soll = sichtbar && !document.hidden && !ruhig.matches;
  if (soll && !raf) {
    if (!gemalt || performance.now() - angehalten > 5000) sofort();
    zuletzt = performance.now();
    raf = requestAnimationFrame(bild);
  } else if (!soll && raf) {
    cancelAnimationFrame(raf); raf = 0; angehalten = performance.now();
  }
  if (!soll && ruhig.matches && sichtbar && !document.hidden) {      // stehendes Bild: Teilchen an Ort und Stelle, nur malen
    sofort();
    schritt(0, 0);
    malen(0);
  }
}

function bereit() {
  if (!aufteilen()) return;
  teileNeu();
  pruefen();
}

wetter = wetterWerte(TEST ? testWetter(TEST) : null);
wolkenErzeugen();
const version = window.INTRANET_CONFIG?.version, q = version ? '?v=' + version.slice(0, 7) : '';   // nach einem Update die Bilder neu holen
hausTag.onload = () => { umriss = umrissLesen(hausTag); bereit(); };
hausTag.onerror = bereit;
hausTag.src = HAUS_BILDER.tag + q;
hausNacht.src = HAUS_BILDER.nacht + q;

new ResizeObserver(() => { if (L && (L.b !== karte.clientWidth || L.h !== karte.clientHeight)) bereit(); else if (!L) bereit(); }).observe(karte);
new IntersectionObserver(e => { sichtbar = e[e.length - 1].isIntersecting; pruefen(); }).observe(karte);
document.addEventListener('visibilitychange', pruefen);
ruhig.addEventListener?.('change', pruefen);
