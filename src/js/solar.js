/* Solar: die Anker Solarbank. Der Server (server.py) holt die Werte aus der Anker-Cloud – dieselben, die die Anker-App zeigt.
   Links oben die Werte von jetzt: Solarleistung, Akku (Ladestand, lädt/entlädt), was die Solarbank ins Haus gibt und – mit
   Smart Meter oder Shelly – Hausverbrauch und Netz. Darunter die Solarleistung heute als Verlauf, rechts der Ertrag der
   letzten 7 Tage, die Summen seit der Inbetriebnahme und die Geräte.
   Noch nicht verbunden: rechts „Mit Anker verbinden“ (E-Mail, Passwort und Land des Anker-Kontos). Neu geholt wird beim
   Öffnen der Seite und jede Minute, solange sie zu sehen ist (SOLAR_ALLE_SEK); der Server fragt Anker für alle Geräte
   zusammen höchstens einmal pro Minute. */
import { SOLAR_ALLE_SEK } from './einstellungen.js';
import { $, key, parseKey } from './hilfen.js';
import { daten, beiAenderung, beiStatus } from './speicher.js';
import { diagramm } from './diagramm.js';
import { gesperrt } from './sicherheit.js';

const STORE = 'intranet.anker.stand.v1';           // letzter Stand, damit nach dem Neuladen sofort etwas dasteht
const STORE_A = 'intranet.solar.anlage.v1';        // gewählte Anlage, wenn das Konto mehrere hat (nur auf diesem Gerät)
const RUHT_W = 5;                                  // darunter gilt der Akku als ruhend (Messrauschen)

/* stand = Antwort von api/anker/stand: { stand, anlagen: [...] } (Felder siehe server.py, ak_szene) */
let stand = null, zeit = 0, fehler = '', ohneServer = false, anlageId = '';
try { const s = JSON.parse(localStorage.getItem(STORE)); if (s?.d?.anlagen) { stand = s.d; zeit = s.zeit; } } catch (e) {}
try { anlageId = localStorage.getItem(STORE_A) || ''; } catch (e) {}
const vergessen = () => { stand = null; zeit = 0; fehler = ''; try { localStorage.removeItem(STORE); } catch (e) {} };
const anlage = () => (stand?.anlagen || []).find(a => a.id === anlageId) || stand?.anlagen?.[0] || null;

/* ================= Zahlen ================= */
const zahl = (n, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const watt = w => (Math.abs(w) >= 10000 ? zahl(w / 1000, 1) + ' kW' : zahl(Math.round(w)) + ' W');
const kwh = k => zahl(k, k >= 100 ? 0 : k >= 10 ? 1 : 2) + ' kWh';
const da = v => v != null;
const datum = (sek, o) => new Date(sek * 1000).toLocaleString('de-DE', o);
function uhrzeit(sek) {                                // heute nur die Uhrzeit, sonst mit Datum
  const d = new Date(sek * 1000);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : datum(sek, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
const sekunden = (tag, hm) => { const d = parseKey(tag), [h, m] = hm.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime() / 1000; };
function akkuText(a) {                                 // was der Akku gerade tut
  if (!da(a.akku)) return '';
  if (a.akku > RUHT_W) return 'lädt mit ' + watt(a.akku) + (a.netzLaden > RUHT_W ? ' · davon aus dem Netz ' + watt(a.netzLaden) : '');
  if (a.akku < -RUHT_W) return 'entlädt mit ' + watt(-a.akku);
  return a.ladestand >= 99 ? 'voll' : 'ruht';
}

/* ================= Abrufen ================= */
let laedt = false;
async function holen(erzwingen = false) {
  if (!daten.anker.verbunden || laedt) return;
  if (!erzwingen && stand && Date.now() - zeit < SOLAR_ALLE_SEK * 800) return;
  laedt = true;
  if (!stand) zeige();                               // „wird geladen …“
  try {
    const r = await fetch('api/anker/stand', { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.fehler || 'Fehler ' + r.status);
    stand = d; zeit = Date.now(); fehler = '';
    try { localStorage.setItem(STORE, JSON.stringify({ zeit, d })); } catch (e) {}
  } catch (e) {
    fehler = e.message;                              // Verbindung abgelehnt: der Server meldet es allen Geräten (daten.anker)
  } finally {
    laedt = false;
  }
  zeige();
}

/* ================= Anzeigen ================= */
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function zeige() {
  const verbunden = daten.anker.verbunden, a = verbunden ? anlage() : null;
  $('solTitel').textContent = a?.name || 'Solarbank';
  $('solStand').textContent = !verbunden ? '' : fehler ? 'Anker gerade nicht erreichbar'
    : a ? 'Stand ' + uhrzeit(a.aktualisiert || stand.stand) + ' · Anker' : '';
  $('solStand').title = fehler;
  $('solStand').classList.toggle('warnung', verbunden && !!fehler);
  zeigeAnlagen();
  zeigeJetzt(a);
  zeigeEinrichten();
  zeigeRechts(a);
  zeichneChart(a);
}

/* Mehrere Anlagen im Konto: Knöpfe zum Umschalten im Kopf der Karte */
function zeigeAnlagen() {
  const liste = daten.anker.verbunden ? stand?.anlagen || [] : [], box = $('solAnlagen'), aktiv = anlage()?.id;
  box.hidden = liste.length < 2;
  box.replaceChildren(...(liste.length < 2 ? [] : liste.map(a => {
    const b = el('button', a.id === aktiv ? 'on' : '', a.name);
    b.onclick = () => { anlageId = a.id; try { localStorage.setItem(STORE_A, a.id); } catch (e) {} zeige(); };
    return b;
  })));
}

/* ---- Links oben: die Werte von jetzt ---- */
function wert(id, gross, klein = '', kleinKlasse = '') {
  const e = $(id), b = e.querySelector('b'), s = e.querySelector('span');
  if (b.textContent !== gross) b.textContent = gross;
  if (s.textContent !== klein) s.textContent = klein;
  s.className = kleinKlasse;
}

function zeigeJetzt(a) {
  const pv = (a?.eingaenge || []).map((w, i) => [i + 1, w]).filter(([, w]) => w > 0);
  wert('solSolar', da(a?.solar) ? watt(a.solar) : '–', pv.length > 1 ? pv.map(([n, w]) => `PV ${n}: ${watt(w)}`).join(' · ') : '');

  const soc = a?.ladestand;
  wert('solAkku', da(soc) ? zahl(soc) + ' %' : '–', a ? akkuText(a) : '');
  const balken = $('solAkku').querySelector('i');
  balken.style.width = (da(soc) ? Math.max(0, Math.min(100, soc)) : 0) + '%';
  balken.classList.toggle('knapp', da(soc) && soc < 15);

  const offline = a?.geraete?.length && a.geraete.every(g => !g.online);
  wert('solAusgang', da(a?.ausgang) ? watt(a.ausgang) : '–', offline ? 'Solarbank offline' : a ? 'Ausgang der Solarbank' : '',
    offline ? 'warnung' : '');

  /* Nur mit Smart Meter oder Shelly: Hausverbrauch (mit Anteil, der nicht aus dem Netz kommt) und Netz */
  $('solVerbrauch').hidden = !da(a?.haus);
  if (da(a?.haus)) wert('solVerbrauch', watt(a.haus), da(a.netzBezug) && a.haus > 0
    ? zahl(Math.max(0, Math.min(100, (1 - a.netzBezug / a.haus) * 100))) + ' % selbst gedeckt' : '');
  const mitNetz = da(a?.netzBezug) || da(a?.einspeisung);
  $('solNetz').hidden = !mitNetz;
  $('solNetz').title = mitNetz ? 'Gemessen mit ' + (a.zaehler.join(', ') || 'dem Stromzähler') : '';
  if (mitNetz) {
    const ein = a.einspeisung > RUHT_W;
    wert('solNetz', watt(ein ? a.einspeisung : a.netzBezug || 0), ein ? 'Einspeisung ins Netz' : 'Bezug aus dem Netz', ein ? 'plus' : '');
  }
}

/* ---- Rechts: letzte 7 Tage, Summen seit Inbetriebnahme, Geräte ---- */
function zeigeRechts(a) {
  if (!daten.anker.verbunden) return;
  const e = a?.energie?.tage?.length ? a.energie : null;
  $('solTageSumme').textContent = e ? 'zusammen ' + kwh(e.tage.reduce((s, t) => s + t[1], 0)) : '';
  const tage = $('solTage');
  if (!e) {
    tage.replaceChildren(el('div', 'empty', !stand ? (fehler ? 'Gerade nicht abrufbar – ' + fehler : 'Wird geladen …')
      : !a ? 'In diesem Anker-Konto ist keine Anlage.' : a.energieFehler ? 'Ertrag gerade nicht abrufbar – ' + a.energieFehler
      : 'Wird geladen …'));
  } else {
    const max = Math.max(...e.tage.map(t => t[1]), 0.1), heute = key(new Date());
    tage.replaceChildren(...e.tage.map(([tag, w]) => {
      const d = parseKey(tag), spalte = el('div', 'sol-tag' + (tag === heute ? ' heute' : ''));
      spalte.title = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + kwh(w);
      const saeule = el('div', 'sol-saeule'), b = el('i');
      b.style.height = Math.max(w > 0 ? 2 : 0, w / max * 100) + '%';
      b.append(el('small', '', zahl(w, w >= 10 ? 1 : 2)));   // Wert direkt über der Säule
      saeule.append(b);
      spalte.append(saeule, el('span', '', tag === heute ? 'heute' : d.toLocaleDateString('de-DE', { weekday: 'short' })));
      return spalte;
    }));
  }

  const s = a?.statistik || {}, summen = [['Erzeugt', s.erzeugt, 1], ['CO₂ eingespart', s.co2, 0], ['Gespart', s.gespart, 2]]
    .filter(([, x]) => da(x?.wert));
  $('solGesamt').replaceChildren(...(summen.length ? summen.map(([name, x, stellen]) => {
    const f = el('div', 'sol-summe');
    f.append(el('small', '', name), el('b', '', zahl(x.wert, x.wert >= 1000 ? 0 : stellen) + ' ' + x.einheit));
    return f;
  }) : [el('div', 'empty', a ? 'Keine Angaben.' : '–')]));

  const zeilen = (a?.geraete || []).map(g => {
    const z = el('div', 'sol-geraet');
    const name = el('div'), akku = el('div', 'sol-g-akku'), leistung = el('div', 'sol-g-leistung');
    name.append(el('b', '', g.name), el('small', g.online ? '' : 'warnung', g.online ? g.modell : g.modell + ' · offline'));
    akku.append(el('b', '', da(g.ladestand) ? zahl(g.ladestand) + ' %' : '–'), el('small', '', akkuText(g)));
    leistung.append(el('b', '', da(g.solar) ? watt(g.solar) : '–'), el('small', '', da(g.ausgang) ? 'Ausgang ' + watt(g.ausgang) : 'Solar'));
    leistung.title = 'Solar → Ausgang';
    if (g.fehler) z.title = 'Die Solarbank meldet Fehler ' + g.fehler + ' – Details in der Anker-App';
    z.append(name, akku, leistung);
    return z;
  });
  (a?.zaehler || []).forEach(n => {
    const z = el('div', 'sol-geraet'), name = el('div');
    name.append(el('b', '', n), el('small', '', 'Stromzähler'));
    z.append(name);
    zeilen.push(z);
  });
  $('solGeraete').replaceChildren(...(zeilen.length ? zeilen : [el('div', 'empty', a ? 'Keine Solarbank in dieser Anlage.' : '–')]));
}

/* ================= Diagramm: Solarleistung heute ================= */
let chart = null;
const achse = sek => [new Date(sek * 1000).getHours(), datum(sek, { hour: '2-digit', minute: '2-digit' })];
const zeitText = sek => datum(sek, { hour: '2-digit', minute: '2-digit' }) + ' Uhr';

function zeichneChart(a) {
  if (!chart) return;
  const kopf = $('solHeute');
  kopf.textContent = '';
  if (!daten.anker.verbunden) return chart.meldung(ohneServer ? 'Die Solarbank braucht den Server (server/server.py).'
    : 'Noch nicht mit Anker verbunden – rechts einrichten.');
  const e = a?.energie?.datum === key(new Date()) ? a.energie : null;   // nach Mitternacht: gestern ist nicht „heute“
  if (!e) return chart.meldung(!stand ? (fehler ? 'Gerade nicht abrufbar – ' + fehler : 'Wird geladen …')
    : !a ? 'In diesem Anker-Konto ist keine Anlage.'
    : a.energieFehler ? 'Verlauf gerade nicht abrufbar – ' + a.energieFehler : 'Verlauf wird geladen …');
  let punkte = e.verlauf.map(([hm, w]) => [sekunden(e.datum, hm), w]);
  const erster = punkte.findIndex(p => p[1] > 0);
  const spitze = punkte.reduce((m, p) => (p[1] > m[1] ? p : m), [0, 0]);
  kopf.textContent = [da(e.erzeugt) ? kwh(e.erzeugt) + ' erzeugt' : '',
    spitze[1] > 0 ? 'Spitze ' + watt(spitze[1]) + ' um ' + datum(spitze[0], { hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · ');
  if (erster < 0) return chart.meldung('Heute noch kein Solarstrom.');
  punkte = punkte.slice(Math.max(0, erster - 1));    // die Nacht davor weglassen
  if (punkte.length < 2) return chart.meldung('Gerade erst die ersten Werte – gleich mehr.');
  chart.setze({ punkte, abNull: true, wertText: watt, zeitText, achse,
    beschreibung: `Solarleistung heute, höchstens ${watt(spitze[1])}` });
}

/* ================= Mit Anker verbinden ================= */
let landGesetzt = false;
function zeigeEinrichten() {
  const ak = daten.anker, offen = !ak.verbunden;
  $('akEinrichten').hidden = !offen;
  $('solInhalt').hidden = offen;
  $('akTrennen').hidden = offen;
  $('solTageSumme').hidden = offen;
  $('solRechtsTitel').textContent = offen ? 'Mit Anker verbinden' : 'Letzte 7 Tage';
  if (!offen) return;
  const einrichtbar = !ohneServer && !gesperrt(), warnung = einrichtbar && !!ak.fehler;
  $('akHinweis').textContent = ohneServer ? 'Die Werte kommen aus der Anker-Cloud – dafür braucht es den Server (server/server.py), mit Live Server geht es nicht.'
    : gesperrt() ? 'Nicht mit Anker verbunden. Verbinden geht erst wieder, wenn die Konfiguration entsperrt ist (Einstellungen → Sicherheit).'
    : warnung ? ak.fehler                            // z. B. Passwort inzwischen geändert
    : 'Die Werte kommen aus der Anker-Cloud – dieselben, die die Anker-App zeigt. Einmal mit dem Anker-Konto verbinden genügt, für alle Geräte. Die App bleibt dabei angemeldet.';
  $('akHinweis').classList.toggle('warnung', warnung);
  $('akForm').hidden = !einrichtbar;
  if (!$('akEmail').value && ak.email) $('akEmail').value = ak.email;
  if (!landGesetzt && ak.land) {
    if (![...$('akLand').options].some(o => o.value === ak.land)) $('akLand').append(new Option(ak.land, ak.land));
    $('akLand').value = ak.land;
    landGesetzt = true;
  }
}

async function senden(pfad, inhalt = {}) {
  const r = await fetch('api/anker/' + pfad, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inhalt) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.fehler || (r.status === 404 || r.status === 501 ? 'Die Solarbank braucht den Server (server/server.py)' : 'Fehler ' + r.status));
  return d;
}

async function verbinden(e) {
  e.preventDefault();
  const email = $('akEmail').value.trim(), passwort = $('akPasswort').value, land = $('akLand').value;
  $('akFehler').textContent = '';
  if (!email) { $('akFehler').textContent = 'Bitte die E-Mail-Adresse des Anker-Kontos eintragen.'; return $('akEmail').focus(); }
  if (!passwort) { $('akFehler').textContent = 'Bitte das Passwort eintragen.'; return $('akPasswort').focus(); }
  const knopf = $('akVerbinden');
  knopf.disabled = true; knopf.textContent = 'Verbinde …';
  try {
    await senden('verbinden', { email, passwort, land });
    $('akPasswort').value = '';                      // der Server meldet allen Geräten „verbunden“ (daten.anker)
  } catch (err) {
    $('akFehler').textContent = err.message;
  } finally {
    knopf.disabled = false; knopf.textContent = 'Mit Anker verbinden';
  }
}

async function trennen() {
  if (!confirm('Verbindung zur Anker-Cloud trennen? Die Seite Solar zeigt dann auf allen Geräten nichts mehr an, bis wieder verbunden wird.')) return;
  try { await senden('trennen'); } catch (err) { alert('Trennen hat nicht geklappt: ' + err.message); }
}

/* ================= Start ================= */
export function starteSolar() {
  chart = diagramm($('solChart'));
  $('akForm').addEventListener('submit', verbinden);
  $('akTrennen').onclick = trennen;
  ['akEmail', 'akPasswort'].forEach(id => $(id).addEventListener('input', () => { $('akFehler').textContent = ''; }));

  let warVerbunden = daten.anker.verbunden;
  if (!warVerbunden) vergessen();
  beiAenderung(() => {                               // verbunden oder getrennt – auch von einem anderen Gerät aus
    const jetzt = daten.anker.verbunden;
    if (jetzt !== warVerbunden) { vergessen(); warVerbunden = jetzt; if (jetzt) holen(true); }
    zeige();
  });
  beiStatus(z => { const ohne = z === 'lokal'; if (ohne !== ohneServer) { ohneServer = ohne; zeige(); } });

  zeige();
  holen();
  const sichtbar = () => !document.hidden && !document.querySelector('.sol').inert;
  setInterval(() => { if (sichtbar()) holen(); }, SOLAR_ALLE_SEK * 1000);
  document.addEventListener('seitenwechsel', e => { if (e.detail === 'Solar') holen(); });
  document.addEventListener('visibilitychange', () => { if (sichtbar()) holen(); });
}
