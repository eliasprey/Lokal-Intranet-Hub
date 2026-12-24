/* Bild „Mein Zuhause“: das Haus (freigestellt, einstellungen.js → HAUS) steht frei auf dem Seitenhintergrund.
   Dahinter liegt ein Himmel als SVG in Bildpunkten des Hauses, so verschiebt und skaliert er sich mit dem Bild:
   – oben rechts das aktuelle Wetter vom DWD, im Stil des Hauses gezeichnet und bewegt: Sonne, Mond und Sterne, Wolken,
     Regen, Schnee, Schneeregen, Hagel, Nebel, Wind, Gewitter. Tag oder Nacht richtet sich nach Sonnenauf- und -untergang.
   – aus dem Kamin steigt Rauch, wenn es draußen kälter als 10 °C ist oder November bis März (RAUCH); er weht mit dem Wind.
   Weil der Himmel hinter dem Haus liegt, verschwinden Wolken und Rauch am Dach und am Kamin wie in echt.
   Die Tageszeit kommt von uhr.js (setzeZeit), das Wetter von wetter.js (beiWetter).
   Regen zeigt es auch, wenn das Symbol nur „bewölkt“ sagt, die Station oder die Vorhersage aber Regen melden (wetter.js → bild).
   Ausprobieren: ?wetter=regen – oder sonne, teils, bewoelkt, nebel, wind, nieselregen, starkregen, schneeregen, schnee, hagel, gewitter;
   ?temperatur=15 setzt die Außentemperatur (für den Rauch). Zusammen mit ?zeit=…, z. B.
   index.html?zeit=2027-07-15T13:00&wetter=teils&temperatur=24 */
import { HAUS, RAUCH, BLITZ } from './einstellungen.js';
import { $ } from './hilfen.js';
import { beiWetter } from './wetter.js';

/* ================= Zeichnen (Bewegung über CSS – style.css „Himmel“) ================= */
const zahl = n => +n.toFixed(1);
/* gleichmäßig verteilte, aber bei jedem Aufbau gleiche Zufallszahlen – Tropfen und Flocken springen nicht */
function zufall(start) { let s = start; return () => (s = s * 16807 % 2147483647) / 2147483647; }

/* Farben wie am Haus: Wolken in den Grautönen der Wände [hell oben rechts, Mitte, Schatten unten], je [Tag, Nacht] */
const WOLKE_FARBEN = {
  leicht: [['#8e98a0', '#737d86', '#5e6871'], ['#6b757e', '#566069', '#454e57']],
  hinten: [['#6f7983', '#5d6771', '#4d5660'], ['#535c65', '#444d56', '#373f47']],
  regen: [['#6c7781', '#56606a', '#444d57'], ['#545e68', '#424b55', '#343c45']],
  gewitter: [['#596470', '#454f5a', '#353d47'], ['#47505a', '#373f48', '#2a3139']],
  schnee: [['#a3adb5', '#89939c', '#737d86'], ['#7c868f', '#666f78', '#535c65']],
};

/* Umriss einer Wolke: unten flach, oben drei Bögen – 240 breit, 122 hoch, (0|0) = unten links.
   Alle Teile laufen gegen den Uhrzeigersinn, so verschmelzen sie zu einer Fläche. */
const kreis = (x, y, r) => `M${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}Z`;
const WOLKE = 'M23 -46A23 23 0 0 0 23 0H217A23 23 0 0 0 217 -46Z' + kreis(70, -50, 38) + kreis(130, -72, 50) + kreis(188, -48, 34);

/* Wolke: hell, darüber dieselbe Form etwas nach links unten versetzt (bleibt oben rechts ein Lichtrand), unten ein Schattenband */
function wolke(x, y, s, [hell, mitte, schatten], { zug = 18, weite = 8, blitz = false, deckkraft = 1 } = {}) {
  return `<g transform="translate(${x} ${y}) scale(${s})"${deckkraft < 1 ? ` opacity="${deckkraft}"` : ''}>`
    + `<g class="h-ziehen" style="--t:${zug}s;--a:${weite}px"><path d="${WOLKE}" fill="${hell}"/>`
    + `<g clip-path="url(#hWolke)"><path d="${WOLKE}" fill="${mitte}" transform="translate(-9 11)"/>`
    + `<rect x="-30" y="-17" width="300" height="17" fill="${schatten}"/></g>`
    + (blitz ? `<path class="h-wolkenblitz" d="${WOLKE}" fill="#ffe9b8"/>` : '')
    + '</g></g>';
}

/* Sonne: warmes Licht wie in den Fenstern, mit zwei weichen Lichtringen; morgens und abends tiefer im Ton */
function sonne(x, y, tief) {
  const ring = tief ? '#f3a259' : '#f7bd68';
  return `<g transform="translate(${x} ${y})"><g class="h-schweben">`
    + '<circle class="h-glimmen" r="130" fill="url(#hSonnenschein)"/>'
    + `<circle class="h-pulsieren" r="66" fill="${ring}" opacity=".09"/>`
    + `<circle class="h-pulsieren" style="--v:-2s" r="53" fill="${ring}" opacity=".15"/>`
    + `<circle r="40" fill="url(#${tief ? 'hSonneTief' : 'hSonne'})"/></g></g>`;
}
function mond(x, y) {
  return `<g transform="translate(${x} ${y})"><g class="h-schweben">`
    + '<circle r="100" fill="url(#hMondschein)"/><circle r="31" fill="#f2e6c8" opacity=".07"/>'
    + '<circle r="31" fill="url(#hMond)" mask="url(#hSichel)"/></g></g>';
}
const STERN = 'M0 -7C.8 -1.2 1.2 -.8 7 0C1.2 .8 .8 1.2 0 7C-.8 1.2 -1.2 .8 -7 0C-1.2 -.8 -.8 -1.2 0 -7Z';
const STERNE = [[62, 52, 1.4, 0], [300, 36, 1.1, -1.3], [118, 156, 1, -2.1], [306, 196, 1.25, -.6], [40, 132, .9, -3], [150, 20, 1.05, -1.8]];
const sterne = liste => liste.map(([x, y, s, v]) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path class="h-funkeln" style="--v:${v}s" d="${STERN}" fill="#f2e6c8"/></g>`).join('');

/* Niederschlag fällt unter der vorderen Wolke (x 62–250) und hört über der Garage auf; kurz = kleine Tropfen (Niesel) */
function tropfen(n, farbe, z, kurz = false) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<g transform="translate(${zahl(62 + z() * 188)} ${zahl(222 + z() * 22)})">`
      + `<path class="h-tropfen" style="--v:${zahl(-z())}s;--t:${zahl(.75 + z() * .3)}s" d="${kurz ? 'M0 0l-2 9' : 'M0 0l-3 15'}" stroke="${farbe}"/></g>`;
  }
  return s;
}
function flocken(n, z) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<g transform="translate(${zahl(62 + z() * 196)} ${zahl(218 + z() * 22)})">`
      + `<g class="h-fallen" style="--v:${zahl(-z() * 6)}s;--t:${zahl(4.5 + z() * 2)}s">`
      + `<circle class="h-pendeln" style="--p:${zahl(2 + z())}s" r="${zahl(2.2 + z() * 2.4)}" fill="#e9eef1"/></g></g>`;
  }
  return s;
}
function hagel(n, z) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<g transform="translate(${zahl(62 + z() * 188)} ${zahl(222 + z() * 20)})">`
      + `<circle class="h-hagel" style="--v:${zahl(-z())}s;--t:${zahl(.55 + z() * .2)}s" r="${zahl(2.6 + z() * .9)}" fill="#d3e3ee"/></g>`;
  }
  return s;
}
const BLITZ_FORM = '150,224 126,282 146,282 124,342 174,266 153,266 172,224';
const blitz = () => `<g class="h-blitz"><polygon points="${BLITZ_FORM}" fill="none" stroke="#ffe6a6" stroke-width="10" `
  + `stroke-linejoin="round" opacity=".22"/><polygon points="${BLITZ_FORM}" fill="#ffe6a6"/></g>`;
/* Nebel: weiche Schwaden, zu den Enden hin durchsichtig (Verlauf hNebel…), die langsam hin und her ziehen */
const nebelschwaden = nacht => [[0, 168, 290, .55, 13], [50, 198, 280, .7, 10], [-10, 230, 270, .5, 15], [40, 262, 290, .65, 12], [90, 294, 230, .45, 17]]
  .map(([x, y, b, o, t], i) => `<rect class="h-wabern" style="--t:${t}s;--r:${i % 2 ? 'reverse' : 'normal'}" x="${x}" y="${y}" `
    + `width="${b}" height="22" rx="11" fill="url(#hNebel${nacht ? 'Nacht' : 'Tag'})" opacity="${o}"/>`).join('');
/* Wind: Böen ziehen als Linien von links nach rechts durchs Bild, eine davon mit Wirbel */
const BOEEN = ['M-10 236C50 226 110 246 170 234C214 226 236 204 220 192C206 182 190 196 200 208',
  'M30 272C84 262 140 282 200 270S270 256 330 264', 'M-20 306C40 296 100 314 160 304S240 292 290 300'];
const boeen = farbe => BOEEN.map((d, i) => `<path class="h-boe" style="--v:${zahl(-i * .9)}s" d="${d}" stroke="${farbe}"/>`).join('');

/* Ein Bild je Wetter – im Bereich oben rechts, 330 × 370 Bildpunkte (HAUS.himmel = linke obere Ecke) */
function wetterBild(art, nacht, tief, menge) {
  const f = k => WOLKE_FARBEN[k][nacht ? 1 : 0], z = zufall(art.length * 7919 + 1);
  const hinten = (o = {}) => wolke(140, 160, .7, f('hinten'), { zug: 22, weite: 7, ...o });
  const vorn = (k, o = {}) => wolke(38, 228, .95, f(k), o);
  const regenFarbe = nacht ? '#8b9eb0' : '#a3b6c6';
  switch (art) {
    case 'sonne': return sonne(190, 132, tief);
    case 'mond': return sterne(STERNE) + mond(205, 118);
    case 'sonne-wolke': return sonne(214, 120, tief) + wolke(26, 240, .8, f('leicht'));
    case 'mond-wolke': return sterne(STERNE.slice(0, 4)) + mond(216, 110) + wolke(26, 240, .8, f('leicht'));
    case 'nebel': return wolke(60, 196, .82, f('leicht'), { deckkraft: .45, zug: 24 }) + nebelschwaden(nacht);
    case 'wind': return hinten({ zug: 7, weite: 16 }) + wolke(30, 212, .9, f('leicht'), { zug: 6, weite: 18 }) + boeen(nacht ? '#8f9aa3' : '#aab4bc');
    case 'regen': return hinten() + tropfen({ leicht: 11, stark: 30 }[menge] || 17, regenFarbe, z, menge === 'leicht') + vorn('regen');
    case 'gewitter': return hinten() + tropfen(14, regenFarbe, z) + blitz() + vorn('gewitter', { blitz: true });
    case 'schneeregen': return hinten() + tropfen(9, regenFarbe, z) + flocken(8, z) + vorn('regen');
    case 'schnee': return hinten() + flocken(18, z) + vorn('schnee');
    case 'hagel': return hinten() + hagel(15, z) + vorn('regen');
    default: return hinten() + vorn('leicht');                   // bewölkt
  }
}

/* Rauch: weiche Wölkchen steigen nacheinander aus dem Kamin, werden größer und verblassen */
const RAUCH_WOELKCHEN = Array.from({ length: 12 }, (_, i) =>
  `<g class="h-steigen" style="--v:${zahl(-i * 7 / 12)}s"><g class="h-wehen"><circle class="h-puff" r="10" fill="url(#hRauch)"/></g></g>`).join('');

const nebelVerlauf = (name, farbe) => `<linearGradient id="hNebel${name}"><stop offset="0" stop-color="${farbe}" stop-opacity="0"/>`
  + `<stop offset=".3" stop-color="${farbe}" stop-opacity=".75"/><stop offset=".7" stop-color="${farbe}" stop-opacity=".75"/>`
  + `<stop offset="1" stop-color="${farbe}" stop-opacity="0"/></linearGradient>`;
const VERLAEUFE = '<defs>'
  + `<clipPath id="hWolke"><path d="${WOLKE}"/></clipPath>`
  + '<radialGradient id="hSonne" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#ffeabc"/><stop offset=".55" stop-color="#fbc36e"/><stop offset="1" stop-color="#ee9a4c"/></radialGradient>'
  + '<radialGradient id="hSonneTief" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#ffdba6"/><stop offset=".55" stop-color="#f5a35c"/><stop offset="1" stop-color="#df7a3f"/></radialGradient>'
  + '<radialGradient id="hSonnenschein"><stop offset="0" stop-color="#ffc46e" stop-opacity=".42"/><stop offset=".42" stop-color="#ffc46e" stop-opacity=".13"/><stop offset="1" stop-color="#ffc46e" stop-opacity="0"/></radialGradient>'
  + '<radialGradient id="hMond" cx=".35" cy=".6" r=".8"><stop offset="0" stop-color="#fbf3de"/><stop offset="1" stop-color="#e6d6ad"/></radialGradient>'
  + '<radialGradient id="hMondschein"><stop offset="0" stop-color="#f2e6c8" stop-opacity=".24"/><stop offset=".4" stop-color="#f2e6c8" stop-opacity=".08"/><stop offset="1" stop-color="#f2e6c8" stop-opacity="0"/></radialGradient>'
  + '<radialGradient id="hRauch"><stop offset="0" stop-color="#c9d0d5" stop-opacity=".8"/><stop offset=".55" stop-color="#c9d0d5" stop-opacity=".38"/><stop offset="1" stop-color="#c9d0d5" stop-opacity="0"/></radialGradient>'
  + nebelVerlauf('Tag', '#a3adb4') + nebelVerlauf('Nacht', '#7f8992')
  + '<mask id="hSichel"><circle r="31" fill="#fff"/><circle cx="14" cy="-9" r="27" fill="#000"/></mask>'
  + '</defs>';

/* Symbol des DWD (wetter.js) → Wetter im Bild */
function artFuer(icon, nacht) {
  return {
    clear: nacht ? 'mond' : 'sonne', 'partly-cloudy': nacht ? 'mond-wolke' : 'sonne-wolke', cloudy: 'bewoelkt', fog: 'nebel',
    wind: 'wind', rain: 'regen', thunderstorm: BLITZ ? 'gewitter' : 'regen', sleet: 'schneeregen', snow: 'schnee', hail: 'hagel',
  }[icon.replace(/-(day|night)$/, '')] || 'bewoelkt';
}

/* ?wetter=… und ?temperatur=… zum Ausprobieren */
const TEST_WETTER = { sonne: 'clear-day', klar: 'clear-day', teils: 'partly-cloudy-day', bewoelkt: 'cloudy', nebel: 'fog',
  wind: 'wind', regen: 'rain', nieselregen: 'rain', starkregen: 'rain', schneeregen: 'sleet', schnee: 'snow', hagel: 'hail', gewitter: 'thunderstorm' };
const suche = new URLSearchParams(location.search);
const TEST = suche.get('wetter'), TEST_TEMP = parseFloat(suche.get('temperatur'));

/* ================= Zustand ================= */
const himmel = $('himmel'), hausBild = $('haus');
himmel.setAttribute('viewBox', `0 0 ${HAUS.breite} ${HAUS.hoehe}`);
himmel.innerHTML = VERLAEUFE
  + `<g class="h-rauch" id="hRauchKamin" transform="translate(${HAUS.kamin[0]} ${HAUS.kamin[1]})">${RAUCH_WOELKCHEN}</g>`
  + `<g id="hWetter" transform="translate(${HAUS.himmel[0]} ${HAUS.himmel[1]})"></g>`;
const wetterEl = $('hWetter'), rauchEl = $('hRauchKamin');
$('hausBuehne').style.setProperty('--seiten', String(HAUS.breite / HAUS.hoehe));

let tageszeit = '', nacht = false, monat = 0;
let jetzt = TEST ? { icon: TEST_WETTER[TEST] || TEST, niederschlag: { nieselregen: .2, starkregen: 5 }[TEST] ?? null } : null;   // null = noch kein Wetter / kein Ort
let gezeigt;

function zeigen() {
  const bild = jetzt?.bild || jetzt;                             // zuletzt gespeichertes Wetter von vorher hat noch kein bild
  const art = bild?.icon ? artFuer(bild.icon, nacht) : '';
  const tief = !nacht && (tageszeit === 'morgens' || tageszeit === 'abends');
  const mm = jetzt?.bild ? bild.mm : jetzt?.niederschlag;          // mm in der Stunde: unter 0,5 Niesel, ab 2,5 Starkregen
  const menge = mm == null ? 'mittel' : mm < .5 ? 'leicht' : mm >= 2.5 ? 'stark' : 'mittel';
  const schluessel = [art, nacht, tief, menge].join('|');
  if (schluessel !== gezeigt) {
    gezeigt = schluessel;
    wetterEl.innerHTML = art ? wetterBild(art, nacht, tief, menge) : '';
  }

  /* Rauch: kalt draußen oder Heizzeit; ohne Wetter zählt nur der Monat */
  const temp = Number.isFinite(TEST_TEMP) ? TEST_TEMP : jetzt?.temperatur;
  const an = (temp != null && temp < RAUCH.unterGrad) || RAUCH.monate.includes(monat);
  rauchEl.style.display = an && monat ? '' : 'none';
  /* Er weht mit dem Wind: Wind aus Westen (270°) treibt ihn nach rechts, aus Osten nach links, aus Norden/Süden kaum */
  const richtung = jetzt?.windRichtung, wind = jetzt?.wind ?? 8;
  const seite = richtung == null ? 1 : -Math.sin(richtung * Math.PI / 180);
  const weg = seite * Math.min(1, .25 + wind / 30) * 70;
  rauchEl.style.setProperty('--rx', Math.round(Math.abs(weg) < 14 ? (seite < 0 ? -14 : 14) : weg) + 'px');   // ein wenig weht er immer
}

/* uhr.js meldet sich jede Sekunde – neu gezeichnet wird nur, wenn sich etwas ändert.
   tz = Tageszeit fürs Bild, nachtJetzt = Sonne untergegangen, m = Monat (1–12) */
export function setzeZeit(tz, nachtJetzt, m) {
  if (tz === tageszeit && nachtJetzt === nacht && m === monat) return;
  tageszeit = tz; nacht = nachtJetzt; monat = m;
  zeigen();
}

beiWetter(j => {
  if (TEST) return;
  jetzt = j || null;
  zeigen();
});

const version = window.INTRANET_CONFIG?.version;              // nach einem Update das Bild neu holen
hausBild.addEventListener('load', () => hausBild.classList.add('da'), { once: true });
hausBild.src = HAUS.bild + (version ? '?v=' + version.slice(0, 7) : '');
zeigen();
