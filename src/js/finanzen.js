/* Finanzen: das Depot aus Parqet. Käufe, Verkäufe und Dividenden pflegt man in Parqet (Broker-Import oder von Hand) –
   hier wird nichts mehr eingetragen. Der Server (server.py) holt die Daten über die Parqet Connect API.
   Links oben Gesamtwert und Gewinn/Verlust seit dem Kauf (offene Positionen gegenüber ihrem Kaufpreis), darunter der
   Wert des Depots über 1T … MAX samt Entwicklung im Zeitraum, rechts jede Position mit Kurs, Stückzahl, Wert und Gewinn.
   Noch nicht verbunden: rechts die Schritte „Mit Parqet verbinden“ (Integration im Parqet Developer Hub anlegen,
   Client-ID eintragen, bei Parqet anmelden). Neu geholt wird beim Öffnen der Seite und jede Minute, solange sie zu
   sehen ist (FINANZEN_ALLE_SEK); der Server fragt Parqet für alle Geräte zusammen höchstens einmal pro Minute. */
import { FINANZEN_ALLE_SEK } from './einstellungen.js';
import { $ } from './hilfen.js';
import { daten, beiAenderung, beiStatus } from './speicher.js';
import { diagramm } from './diagramm.js';
import { gesperrt } from './sicherheit.js';

const STORE = 'intranet.parqet.stand.v1';             // letzter Stand, damit nach dem Neuladen sofort etwas dasteht
const STORE_Z = 'intranet.finanzen.zeitraum.v1';      // gewählter Zeitraum (nur auf diesem Gerät)
const ZEITRAUM_NAME = { '1d': 'heute', '1w': '1 Woche', '1m': '1 Monat', '3m': '3 Monate', ytd: 'seit Jahresbeginn',
  '1y': '1 Jahr', '3y': '3 Jahre', '5y': '5 Jahre', max: 'seit Beginn' };
const ART_NAME = { cash: 'Konto', crypto: 'Krypto', commodity: 'Rohstoff', custom: 'Eigene Anlage', insurance: 'Versicherung',
  p2p: 'P2P-Kredit', real_estate: 'Immobilie' };
const RUECKSPRUNG = '/parqet/callback';               // Pfad auf diesem Server, den Parqet nach der Anmeldung aufruft

/* staende: Zeitraum → { zeit, z, d } – d = Antwort von api/parqet/depot. Werte und Positionen hängen nicht vom
   Zeitraum ab (es zählt der neueste Stand), der Verlauf schon. */
let staende = {}, fehler = '', ohneServer = false;
let zeitraum = '1y';
try { zeitraum = localStorage.getItem(STORE_Z) || '1y'; } catch (e) {}
if (!ZEITRAUM_NAME[zeitraum]) zeitraum = '1y';
try { const s = JSON.parse(localStorage.getItem(STORE)); if (s?.d && s.z) staende[s.z] = s; } catch (e) {}
const merken = s => { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {} };
const vergessen = () => { staende = {}; fehler = ''; try { localStorage.removeItem(STORE); } catch (e) {} };
const neuester = () => Object.values(staende).reduce((a, s) => (!a || s.zeit > a.zeit ? s : a), null);

/* ================= Zahlen ================= */
function geld(n, waehrung = 'EUR', stellen = 2) {
  const f = { minimumFractionDigits: stellen, maximumFractionDigits: stellen };
  try { return n.toLocaleString('de-DE', { style: 'currency', currency: waehrung, ...f }); }
  catch (e) { return n.toLocaleString('de-DE', f) + ' ' + waehrung; }
}
const kursText = (n, w) => geld(n, w, n >= 1 ? 2 : n >= 0.01 ? 4 : 8);   // Kryptos kosten oft nur Bruchteile eines Cents
const stueck = n => n.toLocaleString('de-DE', { maximumFractionDigits: 8 });
const vz = n => (n > 0 ? '+' : n < 0 ? '−' : '±');        // Vorzeichen, damit Plus/Minus nicht nur an der Farbe hängt
const prozent = p => vz(p) + Math.abs(p * 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
const differenz = d => vz(d) + geld(Math.abs(d));
const richtung = n => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');
const anteil = p => p / 100;                              // Parqet schickt Prozentwerte als Prozent (12,5 = 12,5 %)
const datum = (sek, o) => new Date(sek * 1000).toLocaleString('de-DE', o);
function uhrzeit(sek) {                                   // heute nur die Uhrzeit, sonst mit Datum
  const d = new Date(sek * 1000);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : datum(sek, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/* Gewinn seit Kauf: offene Positionen (ohne Konten) gegenüber dem, was für sie bezahlt wurde.
   Beispiel: A gekauft für 1.000 €, jetzt 1.500 € wert, B für 500 €, jetzt 250 €: Gewinn +250 € = +16,67 % */
const kaufGewinn = p => (p.wert != null && p.kaufWert != null && p.art !== 'cash' ? p.wert - p.kaufWert : null);
function summe(positionen) {
  const mitKauf = positionen.filter(p => kaufGewinn(p) != null);
  return { wert: positionen.reduce((s, p) => s + (p.wert || 0), 0), n: mitKauf.length,
    kosten: mitKauf.reduce((s, p) => s + p.kaufWert, 0), gewinn: mitKauf.reduce((s, p) => s + kaufGewinn(p), 0) };
}

/* ================= Abrufen ================= */
let laedt = '';
async function holen(erzwingen = false) {
  if (!daten.parqet.verbunden || laedt === zeitraum) return;
  const z = zeitraum, alt = staende[z];
  if (!erzwingen && alt && Date.now() - alt.zeit < FINANZEN_ALLE_SEK * 800) return;
  laedt = z;
  if (!alt) zeige();                              // „wird geladen …“
  try {
    const r = await fetch('api/parqet/depot?zeitraum=' + z, { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.fehler || 'Fehler ' + r.status);
    staende[z] = { zeit: Date.now(), z, d };
    fehler = '';
    merken(staende[z]);
  } catch (e) {
    fehler = e.message;                           // Verbindung abgelaufen: der Server meldet es allen Geräten (daten.parqet)
  } finally {
    if (laedt === z) laedt = '';
  }
  zeige();
}

/* ================= Anzeigen ================= */
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function zeige() {
  const verbunden = daten.parqet.verbunden, s = verbunden ? neuester() : null, d = s?.d;
  $('depotTitel').textContent = d?.portfolios.length === 1 ? d.portfolios[0] : 'Mein Depot';
  $('depotTitel').title = d?.portfolios.length > 1 ? d.portfolios.join(', ') : '';
  $('depotStand').textContent = !verbunden ? '' : fehler ? 'Parqet gerade nicht erreichbar'
    : d ? 'Stand ' + uhrzeit(d.stand) + ' · Parqet' : '';
  $('depotStand').title = fehler;
  $('depotStand').classList.toggle('warnung', verbunden && !!fehler);

  /* Oben links: Gesamtwert und Gewinn seit Kauf */
  const sum = d ? summe(d.positionen) : null;
  const wert = d ? d.summe?.wertEnde ?? (d.positionen.length ? sum.wert : null) : null;
  $('depotWert').textContent = wert != null ? geld(wert) : '–';
  $('depotGewinn').textContent = sum?.n ? differenz(sum.gewinn) : '–';
  $('depotGewinn').className = sum?.n ? richtung(sum.gewinn) : '';
  $('depotGewinnProz').textContent = sum?.n && sum.kosten > 0 ? prozent(sum.gewinn / sum.kosten) : '';
  $('depotGewinnProz').className = sum?.n ? richtung(sum.gewinn) : 'leer';
  $('dsGewinnText').title = 'Offene Positionen gegenüber ihrem Kaufpreis – ohne Dividenden und Verkäufe';

  zeigeKennzahlen();
  zeigeEinrichten();
  zeigeListe(s);
  zeichneChart();
}

/* Oben rechts daneben: erhaltene Dividenden, IZF und TTWROR im gewählten Zeitraum (wie das Diagramm).
   Hat Parqet im Zeitraum keine Dividenden, fehlt der Wert – das sind dann 0 €. */
function zeigeKennzahlen() {
  const k = daten.parqet.verbunden ? staende[zeitraum]?.d?.summe : null;
  document.querySelectorAll('.ds-zahlen .ds-zeitraum').forEach(e => { e.textContent = '· ' + ZEITRAUM_NAME[zeitraum]; });
  const dividenden = k ? k.dividenden ?? 0 : null;
  $('depotDividenden').textContent = dividenden != null ? geld(dividenden) : '–';
  $('depotDividendenNetto').textContent = dividenden && k.dividendenNetto != null ? 'netto ' + geld(k.dividendenNetto) : '';
  [['depotIzf', k?.xirr], ['depotTtwror', k?.ttwror]].forEach(([id, w]) => {
    $(id).textContent = w != null ? prozent(anteil(w)) : '–';
    $(id).className = w != null ? richtung(w) : '';
  });
}

/* ---- Rechts: jede Position; einmal aufbauen, danach nur Texte ändern ---- */
const zeilenEl = new Map();                       // id → { box, name, kurs, wert }
const feld = cls => { const f = el('div', cls); f.b = el('b'); f.s = el('small'); f.append(f.b, f.s); return f; };
function setze(f, b, s, bKlasse = '', sKlasse = '') {
  if (f.b.textContent !== b) f.b.textContent = b;
  if (f.s.textContent !== s) f.s.textContent = s;
  f.b.className = bKlasse; f.s.className = sKlasse;
}

function zeigeListe(s) {
  const liste = $('depotListe'), d = s?.d;
  $('depotAnzahl').textContent = d?.positionen.length || '';
  if (!d || !d.positionen.length) {
    zeilenEl.clear();
    liste.replaceChildren(el('div', 'empty', !daten.parqet.verbunden ? ''
      : !d ? (fehler ? 'Positionen gerade nicht abrufbar – ' + fehler : 'Positionen werden geladen …')
      : !d.portfolios.length ? 'Parqet hat kein Portfolio freigegeben – „Trennen“ und beim neuen Verbinden ein Portfolio auswählen.'
      : 'Keine Positionen – in Parqet Käufe erfassen oder einen Broker importieren.'));
    return;
  }
  liste.querySelector(':scope > .empty')?.remove();
  const mehrere = d.portfolios.length > 1, ids = new Set(d.positionen.map(p => p.id));
  for (const [id, e] of zeilenEl) if (!ids.has(id)) { e.box.remove(); zeilenEl.delete(id); }
  d.positionen.forEach((p, i) => {
    let e = zeilenEl.get(p.id);
    if (!e) {
      e = { box: el('div', 'pos'), name: feld('pos-name'), kurs: feld('pos-kurs'), wert: feld('pos-wert') };
      e.box.append(e.name, e.kurs, e.wert);
      zeilenEl.set(p.id, e);
    }
    if (liste.children[i] !== e.box) liste.insertBefore(e.box, liste.children[i] || null);
    fuelle(e, p, mehrere, s.z);
  });
}

/* Kurs kurz grün bzw. rot aufleuchten lassen, wenn er sich seit dem letzten Abruf geändert hat */
function blinken(e, kurs) {
  let k = '';
  if (e.letzterKurs != null && kurs !== e.letzterKurs) {
    e.kurs.b.classList.remove('auf', 'ab'); void e.kurs.b.offsetWidth;
    k = kurs > e.letzterKurs ? 'auf' : 'ab';
  } else if (e.kurs.b.classList.contains('auf') || e.kurs.b.classList.contains('ab')) {
    k = e.kurs.b.className;                       // Aufleuchten nicht abbrechen
  }
  e.letzterKurs = kurs;
  return k;
}

function fuelle(e, p, mehrere, z) {
  const art = p.kennung || (ART_NAME[p.art] !== p.name && ART_NAME[p.art]) || '';   // ohne „Konto · Konto“
  setze(e.name, p.name, [art, mehrere ? p.portfolio : ''].filter(Boolean).join(' · '));
  if (p.art === 'cash') setze(e.kurs, ' ', ' ');  // Konto: weder Kurs noch Stückzahl
  else setze(e.kurs, p.kurs != null ? kursText(p.kurs, p.waehrung) : '–', p.stueck != null ? stueck(p.stueck) + ' Stück' : ' ',
    p.kurs != null ? blinken(e, p.kurs) : '');
  e.kurs.title = [p.kursZeit ? 'Kurs vom ' + uhrzeit(p.kursZeit) : '',
    p.kaufKurs != null && p.art !== 'cash' ? 'Kaufkurs ' + kursText(p.kaufKurs, 'EUR') : '',
    p.kurs != null && p.startKurs ? ZEITRAUM_NAME[z] + ' ' + prozent(p.kurs / p.startKurs - 1) : ''].filter(Boolean).join(' · ');
  const g = kaufGewinn(p);
  setze(e.wert, p.wert != null ? geld(p.wert) : '–', g != null ? differenz(g) + (p.kaufWert > 0 ? ' · ' + prozent(g / p.kaufWert) : '') : ' ',
    '', g != null ? richtung(g) : '');
}

/* ================= Diagramm: Wert des Depots im Zeitraum ================= */
let chart = null;
function achse(sek) {                             // Beschriftung der x-Achse je Zeitraum
  const d = new Date(sek * 1000);
  if (zeitraum === '1d') return [d.getHours(), datum(sek, { hour: '2-digit', minute: '2-digit' })];
  if (zeitraum === '1w') return [d.toDateString(), datum(sek, { weekday: 'short', day: 'numeric' }) + '.'];
  if (zeitraum === '1m') return [d.toDateString(), datum(sek, { day: '2-digit', month: '2-digit' }) + '.'];
  if (['3m', 'ytd', '1y'].includes(zeitraum)) return [d.getFullYear() * 12 + d.getMonth(),
    d.getMonth() ? datum(sek, { month: 'short' }) : String(d.getFullYear())];
  if (zeitraum === '3y') return [d.getFullYear() * 4 + Math.floor(d.getMonth() / 3), datum(sek, { month: 'short', year: '2-digit' })];
  return [d.getFullYear(), String(d.getFullYear())];
}
const zeitText = sek => ['1d', '1w'].includes(zeitraum)
  ? datum(sek, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  : datum(sek, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

function zeichneChart() {
  if (!chart) return;
  document.querySelectorAll('#zeitraeume button').forEach(b => b.classList.toggle('on', b.dataset.zeitraum === zeitraum));
  const aenderung = $('chartAenderung');
  aenderung.textContent = aenderung.title = ''; aenderung.className = '';
  if (!daten.parqet.verbunden) return chart.meldung(ohneServer ? 'Parqet braucht den Server (server/server.py).'
    : 'Noch nicht mit Parqet verbunden – rechts einrichten.');
  const d = staende[zeitraum]?.d;
  if (!d) return chart.meldung(fehler ? 'Verlauf gerade nicht abrufbar – ' + fehler : 'Verlauf wird geladen …');
  if (!d.portfolios.length) return chart.meldung('Parqet hat kein Portfolio freigegeben.');
  const punkte = d.verlauf.map(p => [p[0], p[1]]);
  if (punkte.length < 2) return chart.meldung('Zu wenige Werte in diesem Zeitraum.');

  /* Entwicklung im Zeitraum: Performance laut Parqet (Kurse, Verkäufe und Dividenden) und der Gewinn dahinter in Euro */
  const s = d.summe || {}, teile = [s.kursgewinn, s.realisiert, s.dividenden];
  const gewinn = teile.some(x => x != null) ? teile.reduce((a, x) => a + (x || 0), 0) : null;
  const perf = d.verlauf.at(-1)[3];
  aenderung.textContent = [perf != null ? prozent(anteil(perf)) : null, gewinn != null ? differenz(gewinn) : null,
    ZEITRAUM_NAME[zeitraum]].filter(Boolean).join(' · ');
  aenderung.className = richtung(gewinn ?? perf ?? 0);
  aenderung.title = [                             // Aufschlüsselung beim Darüberfahren
    s.kursgewinn ? 'Kursgewinne ' + differenz(s.kursgewinn) : '', s.realisiert ? 'Verkäufe ' + differenz(s.realisiert) : '',
    s.dividenden ? 'Dividenden ' + differenz(s.dividenden) : '', s.gebuehren ? 'Gebühren ' + geld(s.gebuehren) : '',
    s.steuern ? 'Steuern ' + geld(s.steuern) : ''].filter(Boolean).join(' · ');
  chart.setze({ punkte, wertText: w => geld(w), zeitText, achse,
    beschreibung: `Wert des Depots ${ZEITRAUM_NAME[zeitraum]}: ${geld(punkte[0][1])} bis ${geld(punkte.at(-1)[1])}` });
}

/* ================= Mit Parqet verbinden ================= */
let codeModus = false;                            // Redirect-URL zeigt nicht auf diesen Server → Adresse von Hand einfügen
const zeigtHierher = u => { try { const x = new URL(u); return x.origin === location.origin && x.pathname === RUECKSPRUNG; } catch (e) { return false; } };

function zeigeEinrichten() {
  const pq = daten.parqet, offen = !pq.verbunden;
  $('pqEinrichten').hidden = !offen;
  $('depotListe').hidden = offen;
  $('pqTrennen').hidden = offen;
  $('finRechtsTitel').textContent = offen ? 'Mit Parqet verbinden' : 'Positionen';
  if (!offen) { codeModus = false; return; }
  const einrichtbar = !ohneServer && !gesperrt(), warnung = einrichtbar && !codeModus && !!pq.fehler;
  $('pqHinweis').textContent = ohneServer ? 'Das Depot kommt aus Parqet – dafür braucht es den Server (server/server.py), mit Live Server geht es nicht.'
    : gesperrt() ? 'Nicht mit Parqet verbunden. Verbinden geht erst wieder, wenn die Konfiguration entsperrt ist (Einstellungen → Sicherheit).'
    : codeModus ? 'Nach der Anmeldung zeigt der Browser eine Fehlerseite – das ist richtig so: die Adresse aus deren Adresszeile kopieren und unten einfügen.'
    : warnung ? pq.fehler                         // z. B. Verbindung abgelaufen
    : 'Das Depot kommt aus Parqet: Käufe, Verkäufe und Dividenden pflegt man dort, hier erscheinen Wert, Verlauf und Positionen. Einmal verbinden genügt – für alle Geräte.';
  $('pqHinweis').classList.toggle('warnung', warnung);
  $('pqForm').hidden = !einrichtbar;
  $('pqCodeForm').hidden = !einrichtbar || !codeModus;
  if (!$('pqClient').value && pq.clientId) $('pqClient').value = pq.clientId;
  if (!$('pqRueck').value) $('pqRueck').value = pq.rueckSprung || location.origin + RUECKSPRUNG;
}

async function senden(pfad, inhalt = {}) {
  const r = await fetch('api/parqet/' + pfad, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inhalt) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.fehler || (r.status === 404 || r.status === 501 ? 'Parqet braucht den Server (server/server.py)' : 'Fehler ' + r.status));
  return d;
}

async function verbinden(e) {
  e.preventDefault();
  const clientId = $('pqClient').value.trim(), rueckSprung = $('pqRueck').value.trim();
  $('pqFehler').textContent = '';
  if (!clientId) { $('pqFehler').textContent = 'Bitte die Client-ID der Integration eintragen.'; return $('pqClient').focus(); }
  const hierher = zeigtHierher(rueckSprung);
  /* Kommt Parqet nicht hierher zurück, öffnet sich die Anmeldung in einem neuen Tab – gleich jetzt, beim Antippen,
     sonst hält der Browser sie für ein unerwünschtes Popup */
  const tab = hierher ? null : window.open('about:blank', '_blank');
  $('pqVerbinden').disabled = true;
  try {
    const { url } = await senden('verbinden', { clientId, rueckSprung });
    if (hierher) { location.href = url; return; }  // Parqet leitet danach zurück auf diesen Server
    if (tab) { tab.opener = null; tab.location.href = url; } else window.open(url, '_blank', 'noopener');
    codeModus = true;
    zeigeEinrichten();
    $('pqCode').focus();
  } catch (err) {
    tab?.close();
    $('pqFehler').textContent = err.message;
  } finally {
    $('pqVerbinden').disabled = false;
  }
}

async function codeEinloesen(e) {
  e.preventDefault();
  const adresse = $('pqCode').value.trim();
  if (!adresse) return;
  $('pqFehler').textContent = '';
  try {
    await senden('code', { adresse });
    codeModus = false; $('pqCode').value = '';
  } catch (err) {
    $('pqFehler').textContent = err.message;
  }
}

async function trennen() {
  if (!confirm('Verbindung zu Parqet trennen? Die Seite Finanzen zeigt dann auf allen Geräten nichts mehr an, bis wieder verbunden wird.')) return;
  try { await senden('trennen'); } catch (err) { alert('Trennen hat nicht geklappt: ' + err.message); }
}

/* ================= Start ================= */
export function starteFinanzen() {
  chart = diagramm($('chart'));
  document.querySelectorAll('#zeitraeume button').forEach(b => {
    b.onclick = () => {
      zeitraum = b.dataset.zeitraum;
      try { localStorage.setItem(STORE_Z, zeitraum); } catch (e) {}
      zeige(); holen();                           // Diagramm und Kennzahlen gehören zum Zeitraum
    };
  });
  $('pqForm').addEventListener('submit', verbinden);
  $('pqCodeForm').addEventListener('submit', codeEinloesen);
  $('pqTrennen').onclick = trennen;
  ['pqClient', 'pqRueck', 'pqCode'].forEach(id => $(id).addEventListener('input', () => { $('pqFehler').textContent = ''; }));

  let warVerbunden = daten.parqet.verbunden;
  if (!warVerbunden) vergessen();
  beiAenderung(() => {                            // verbunden oder getrennt – auch von einem anderen Gerät aus
    const jetzt = daten.parqet.verbunden;
    if (jetzt !== warVerbunden) { vergessen(); warVerbunden = jetzt; if (jetzt) holen(true); }
    zeige();
  });
  beiStatus(z => { const ohne = z === 'lokal'; if (ohne !== ohneServer) { ohneServer = ohne; zeige(); } });

  /* Zurück von der Anmeldung bei Parqet (server.py leitet auf /?parqet=verbunden): gleich die Seite Finanzen zeigen */
  const adresse = new URL(location.href);
  if (adresse.searchParams.get('parqet') === 'verbunden') {
    adresse.searchParams.delete('parqet');
    history.replaceState(null, '', adresse.pathname + adresse.search + adresse.hash);
    setTimeout(() => document.querySelector('.menue [data-seite="0"]')?.click());
  }

  zeige();
  holen();
  const sichtbar = () => !document.hidden && !document.querySelector('.fin').inert;
  setInterval(() => { if (sichtbar()) holen(); }, FINANZEN_ALLE_SEK * 1000);
  document.addEventListener('seitenwechsel', e => { if (e.detail === 'Finanzen') holen(); });
  document.addEventListener('visibilitychange', () => { if (sichtbar()) holen(); });
}
