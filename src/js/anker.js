/* Anker Solarbank: der gemeinsame Stand für die Seite Solar (solar.js), die Karte „Balkonkraftwerk“ und das Kabel am Haus
   auf dem Dashboard (balkon.js). Geholt wird api/anker/stand beim Start, beim Öffnen von Dashboard oder Solar und jede
   Minute, solange eine der beiden Seiten zu sehen ist (SOLAR_ALLE_SEK). Der Server fragt Anker für alle Geräte zusammen
   höchstens einmal pro Minute. Wer sich mit beiAnker() meldet, wird nach jedem Abruf und jeder Änderung aufgerufen. */
import { SOLAR_ALLE_SEK } from './einstellungen.js';
import { daten, beiAenderung, beiStatus } from './speicher.js';

const STORE = 'intranet.anker.stand.v1';           // letzter Stand, damit nach dem Neuladen sofort etwas dasteht
const STORE_A = 'intranet.solar.anlage.v1';        // gewählte Anlage, wenn das Konto mehrere hat (nur auf diesem Gerät)
export const RUHT_W = 5;                           // darunter gilt eine Leistung als null (Messrauschen)

/* stand = Antwort von api/anker/stand: { stand, anlagen: [...] } (Felder siehe server.py, ak_szene).
   zeit = wann er hier ankam, fehler = letzter Abruf misslungen, ohneServer = Seite ohne server.py (Live Server) */
export const anker = { stand: null, zeit: 0, fehler: '', laedt: false, ohneServer: false };
let anlageId = '';
try { const s = JSON.parse(localStorage.getItem(STORE)); if (s?.d?.anlagen) { anker.stand = s.d; anker.zeit = s.zeit; } } catch (e) {}
try { anlageId = localStorage.getItem(STORE_A) || ''; } catch (e) {}

const hoerer = [];
export const beiAnker = fn => { hoerer.push(fn); };
const melden = () => hoerer.forEach(fn => fn());

/* die gezeigte Anlage: die gewählte, sonst die erste */
export const anlage = () => (anker.stand?.anlagen || []).find(a => a.id === anlageId) || anker.stand?.anlagen?.[0] || null;
export function waehleAnlage(id) {
  anlageId = id;
  try { localStorage.setItem(STORE_A, id); } catch (e) {}
  melden();
}

/* Werte von jetzt? Nach einer längeren Pause (Gerät im Ruhezustand, Anker nicht erreichbar) zeigt das Kabel am Haus nichts an */
export const frisch = () => daten.anker.verbunden && !!anker.stand && Date.now() - anker.zeit < 5 * 60_000;

function vergessen() {
  Object.assign(anker, { stand: null, zeit: 0, fehler: '' });
  try { localStorage.removeItem(STORE); } catch (e) {}
}

/* ================= Zahlen ================= */
export const zahl = (n, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
export const watt = w => (Math.abs(w) >= 10000 ? zahl(w / 1000, 1) + ' kW' : zahl(Math.round(w)) + ' W');
export const kwh = k => zahl(k, k >= 100 ? 0 : k >= 10 ? 1 : 2) + ' kWh';
export function uhrzeit(sek) {                     // heute nur die Uhrzeit, sonst mit Datum
  const d = new Date(sek * 1000);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function akkuText(a) {                      // was der Akku gerade tut
  if (a.akku == null) return '';
  if (a.akku > RUHT_W) return 'lädt mit ' + watt(a.akku) + (a.netzLaden > RUHT_W ? ' · davon aus dem Netz ' + watt(a.netzLaden) : '');
  if (a.akku < -RUHT_W) return 'entlädt mit ' + watt(-a.akku);
  return a.ladestand >= 99 ? 'voll' : 'ruht';
}

/* ================= Abrufen ================= */
export async function ankerHolen(erzwingen = false) {
  if (!daten.anker.verbunden || anker.laedt) return;
  if (!erzwingen && anker.stand && Date.now() - anker.zeit < SOLAR_ALLE_SEK * 800) return;
  anker.laedt = true;
  if (!anker.stand) melden();                      // „wird geladen …“
  try {
    const r = await fetch('api/anker/stand', { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.fehler || 'Fehler ' + r.status);
    Object.assign(anker, { stand: d, zeit: Date.now(), fehler: '' });
    try { localStorage.setItem(STORE, JSON.stringify({ zeit: anker.zeit, d })); } catch (e) {}
  } catch (e) {
    anker.fehler = e.message;                      // Verbindung abgelehnt: der Server meldet es allen Geräten (daten.anker)
  } finally {
    anker.laedt = false;
  }
  melden();
}

/* ================= Start ================= */
export function starteAnker() {
  let warVerbunden = daten.anker.verbunden;
  if (!warVerbunden) vergessen();
  beiAenderung(() => {                             // verbunden oder getrennt – auch von einem anderen Gerät aus
    const jetzt = daten.anker.verbunden;
    if (jetzt === warVerbunden) return;
    vergessen(); warVerbunden = jetzt;
    melden();
    if (jetzt) ankerHolen(true);
  });
  beiStatus(z => { const ohne = z === 'lokal'; if (ohne !== anker.ohneServer) { anker.ohneServer = ohne; melden(); } });

  ankerHolen();
  const offen = () => !document.hidden && ['.dash', '.sol'].some(s => !document.querySelector(s)?.inert);
  setInterval(() => { if (offen()) ankerHolen(); }, SOLAR_ALLE_SEK * 1000);
  document.addEventListener('seitenwechsel', e => { if (e.detail === 'Solar' || e.detail === 'Dashboard') ankerHolen(); });
  document.addEventListener('visibilitychange', () => { if (offen()) ankerHolen(); });
}
