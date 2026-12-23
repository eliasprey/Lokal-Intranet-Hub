/* Balkonkraftwerk auf dem Dashboard – die Anker Solarbank auf einen Blick (Werte aus anker.js):
   – Karte unten rechts: aktuelle Produktion, seit 0 Uhr erzeugt und Akkustand. Antippen öffnet die Seite Solar.
   – Kabel am Haus (vor dem Bild, in Bildpunkten des Hauses, einstellungen.js → HAUS.kabel): Strom fließt sichtbar von den
     Solarmodulen zur Solarbank, solange sie Solarstrom bekommt, und von der Solarbank zur Steckdose, solange sie Strom ins Haus
     gibt – limettengrün, kommt er (auch) aus dem Akku, gelb. Je mehr Watt, desto schneller. Kein Strom: kein Fluss.
   Ausprobieren ohne Anker: ?strom=solar (Sonne lädt den Akku und versorgt das Haus), ?strom=akku (abends aus dem Akku). */
import { HAUS } from './einstellungen.js';
import { $, key, parseKey } from './hilfen.js';
import { daten, beiAenderung } from './speicher.js';
import { anker, anlage, beiAnker, frisch, RUHT_W, zahl, watt, kwh, uhrzeit, akkuText } from './anker.js';

const TEST = { solar: { solar: 620, ausgang: 380, akku: 240, ladestand: 64 }, akku: { solar: 0, ausgang: 210, akku: -210, ladestand: 48 } }
  [new URLSearchParams(location.search).get('strom')];
const da = v => v != null;

/* ================= Karte ================= */
function zeile(id, wert, klein = '') {
  const e = $(id), b = e.querySelector(':scope > b'), s = e.querySelector(':scope > div > span');
  if (b.textContent !== wert) b.textContent = wert;
  if (s.textContent !== klein) s.textContent = klein;
}

function zeigeKarte() {
  const verbunden = daten.anker.verbunden, a = verbunden ? anlage() : null, heute = key(new Date());
  const hinweis = !verbunden ? (anker.ohneServer ? 'Die Werte der Solarbank kommen über den Server (server/server.py) – mit Live Server gibt es sie nicht.'
    : 'Noch nicht mit Anker verbunden – auf der Seite Solar einrichten.')
    : anker.stand && !a ? 'In diesem Anker-Konto ist keine Anlage.' : '';
  $('balkonHinweis').textContent = hinweis;
  $('balkonHinweis').hidden = !hinweis;
  $('balkonZeilen').hidden = !!hinweis;
  const stand = $('balkonStand');
  stand.textContent = !verbunden ? '' : anker.fehler ? 'Anker nicht erreichbar' : a ? 'Stand ' + uhrzeit(a.aktualisiert || anker.stand.stand)
    : anker.laedt ? 'Wird geladen …' : '';
  stand.title = anker.fehler;
  stand.classList.toggle('warnung', verbunden && !!anker.fehler);

  const offline = a?.geraete?.length && a.geraete.every(g => !g.online);
  zeile('balkonJetzt', da(a?.solar) ? watt(a.solar) : '–', offline ? 'Solarbank offline' : da(a?.ausgang) ? 'ins Haus ' + watt(a.ausgang) : '');
  $('balkonJetzt').querySelector(':scope > div > span').classList.toggle('warnung', !!offline);

  const e = a?.energie?.datum === heute ? a.energie : null;   // nach Mitternacht zählt gestern nicht mehr
  const vortag = parseKey(heute); vortag.setDate(vortag.getDate() - 1);
  const gestern = e?.tage?.find(t => t[0] === key(vortag))?.[1];
  zeile('balkonHeute', da(e?.erzeugt) ? kwh(e.erzeugt) : '–', da(gestern) ? 'gestern ' + kwh(gestern) : '');

  const soc = a?.ladestand;
  zeile('balkonAkku', da(soc) ? zahl(soc) + ' %' : '–', a ? akkuText(a) : '');
  const balken = $('balkonAkku').querySelector('i');
  balken.style.width = (da(soc) ? Math.max(0, Math.min(100, soc)) : 0) + '%';
  balken.classList.toggle('knapp', da(soc) && soc < 15);
}

/* ================= Kabel am Haus ================= */
const strom = $('strom'), K = HAUS.kabel;
const teil = (id, d) => `<g class="k-teil" id="${id}"><path class="k-kabel" d="${d}"/><path class="k-schein" d="${d}"/>`
  + `<path class="k-fluss" d="${d}"/></g>`;
if (K) {
  strom.setAttribute('viewBox', `0 0 ${HAUS.breite} ${HAUS.hoehe}`);
  const [x, y] = K.steckdose, [lx, ly] = K.akku;
  strom.innerHTML = teil('kSolar', K.solar) + teil('kHaus', K.haus)
    + `<g class="k-dose" transform="translate(${x} ${y})"><rect x="-6" y="-7" width="12" height="13" rx="2.5"/>`
    + '<circle cx="-2" cy="-.5" r="1.1"/><circle cx="2" cy="-.5" r="1.1"/></g>'
    + `<circle class="k-led" id="kLed" cx="${lx}" cy="${ly}" r="2.4"/>`;
}

/* Strom fließt nur über RUHT_W; die Striche laufen mit 25 bis 125 Bildpunkten pro Sekunde (ab 800 W am schnellsten) */
function fluss(id, watt, akku = false) {
  const g = $(id), an = watt > RUHT_W;
  g.classList.toggle('an', an);
  g.classList.toggle('akku', akku);
  if (an) g.querySelector('.k-fluss').style.setProperty('--t', (16 / (25 + 100 * Math.min(1, watt / 800))).toFixed(2) + 's');
}

function zeigeKabel() {
  if (!K) return;
  const a = TEST || (frisch() ? anlage() : null);
  strom.classList.toggle('da', !!TEST || daten.anker.verbunden);
  const offline = a?.geraete?.length && a.geraete.every(g => !g.online);
  const s = offline ? {} : a || {};
  fluss('kSolar', s.solar || 0);
  fluss('kHaus', s.ausgang || 0, s.akku < -RUHT_W);
  const led = $('kLed');
  led.classList.toggle('laedt', s.akku > RUHT_W);
  led.classList.toggle('entlaedt', s.akku < -RUHT_W);
}

/* ================= Start ================= */
export function starteBalkon() {
  const karte = $('balkon');                       // antippen öffnet die Seite Solar (data-seite, seiten.js)
  karte.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); karte.click(); } });
  const zeige = () => { zeigeKarte(); zeigeKabel(); };
  beiAnker(zeige);
  beiAenderung(zeige);
  /* Nur bewegen, solange das Dashboard zu sehen ist */
  document.addEventListener('seitenwechsel', e => strom.classList.toggle('ruht', e.detail !== 'Dashboard'));
  setInterval(zeigeKabel, 60_000);                 // auch ohne neuen Abruf: alte Werte lassen keinen Strom mehr fließen (frisch)
  zeige();
}
