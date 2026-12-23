/* Solar: die Anker Solarbank. Der Server (server.py) holt die Werte aus der Anker-Cloud – dieselben, die die Anker-App zeigt;
   abgerufen wird gemeinsam mit dem Dashboard (anker.js).
   Links oben die Werte von jetzt: Solarleistung, Akku (Ladestand, lädt/entlädt), was die Solarbank ins Haus gibt und – mit
   Smart Meter oder Shelly – Hausverbrauch und Netz. Darunter die Solarleistung eines Tages als Verlauf mit Ertrag, Spitze und
   dem Ertrag pro Stunde, gemittelt nur über die Stunden mit Sonne. Mit ‹ › oder einer Säule rechts blättert man durch die Tage
   (api/anker/tag). Rechts der Ertrag der letzten 7 Tage, die Summen seit der Inbetriebnahme und die Geräte.
   Noch nicht verbunden: rechts „Mit Anker verbinden“ (E-Mail, Passwort und Land des Anker-Kontos). */
import { $, key, parseKey } from './hilfen.js';
import { daten, beiAenderung } from './speicher.js';
import { anker, anlage, waehleAnlage, beiAnker, RUHT_W, zahl, watt, kwh, uhrzeit, akkuText } from './anker.js';
import { diagramm } from './diagramm.js';
import { gesperrt } from './sicherheit.js';

const TAGE_ZURUECK = 399;                          // so weit zurück blättern (der Server liefert 400 Tage)
const ZURUECK_NACH_MS = 5 * 60_000;                // so lange nach dem letzten Blättern zeigt die Seite beim Öffnen wieder heute

const da = v => v != null;
const datum = (sek, o) => new Date(sek * 1000).toLocaleString('de-DE', o);
const sekunden = (tag, hm) => { const d = parseKey(tag), [h, m] = hm.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime() / 1000; };
const plusTage = (tag, n) => { const d = parseKey(tag); d.setDate(d.getDate() + n); return key(d); };
const wh = w => (w >= 1000 ? kwh(w / 1000) : zahl(Math.round(w)) + ' Wh');

/* ================= Anzeigen ================= */
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function zeige() {
  const verbunden = daten.anker.verbunden, a = verbunden ? anlage() : null, { stand, fehler } = anker;
  $('solTitel').textContent = a?.name || 'Solarbank';
  $('solStand').textContent = !verbunden ? '' : fehler ? 'Anker gerade nicht erreichbar'
    : a ? 'Stand ' + uhrzeit(a.aktualisiert || stand.stand) + ' · Anker' : '';
  $('solStand').title = fehler;
  $('solStand').classList.toggle('warnung', verbunden && !!fehler);
  zeigeAnlagen();
  zeigeJetzt(a);
  zeigeEinrichten();
  zeigeRechts(a);
  zeigeTag(a);
}

/* Mehrere Anlagen im Konto: Knöpfe zum Umschalten im Kopf der Karte */
function zeigeAnlagen() {
  const liste = daten.anker.verbunden ? anker.stand?.anlagen || [] : [], box = $('solAnlagen'), aktiv = anlage()?.id;
  box.hidden = liste.length < 2;
  box.replaceChildren(...(liste.length < 2 ? [] : liste.map(a => {
    const b = el('button', a.id === aktiv ? 'on' : '', a.name);
    b.onclick = () => waehleAnlage(a.id);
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

/* ---- Rechts: letzte 7 Tage (antippen = diesen Tag im Verlauf zeigen), Summen seit Inbetriebnahme, Geräte ---- */
function zeigeRechts(a) {
  if (!daten.anker.verbunden) return;
  const { stand, fehler } = anker, e = a?.energie?.tage?.length ? a.energie : null;
  $('solTageSumme').textContent = e ? 'zusammen ' + kwh(e.tage.reduce((s, t) => s + t[1], 0)) : '';
  const tage = $('solTage');
  if (!e) {
    tage.replaceChildren(el('div', 'empty', !stand ? (fehler ? 'Gerade nicht abrufbar – ' + fehler : 'Wird geladen …')
      : !a ? 'In diesem Anker-Konto ist keine Anlage.' : a.energieFehler ? 'Ertrag gerade nicht abrufbar – ' + a.energieFehler
      : 'Wird geladen …'));
  } else {
    const max = Math.max(...e.tage.map(t => t[1]), 0.1), heute = key(new Date()), gezeigt = tag || heute;
    tage.replaceChildren(...e.tage.map(([t, w]) => {
      const d = parseKey(t), spalte = el('button', 'sol-tag' + (t === gezeigt ? ' gewaehlt' : ''));
      spalte.type = 'button';
      spalte.title = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + kwh(w) + ' – Verlauf zeigen';
      spalte.setAttribute('aria-pressed', String(t === gezeigt));
      spalte.onclick = () => waehleTag(t);
      const saeule = el('div', 'sol-saeule'), b = el('i');
      b.style.height = Math.max(w > 0 ? 2 : 0, w / max * 100) + '%';
      b.append(el('small', '', zahl(w, w >= 10 ? 1 : 2)));   // Wert direkt über der Säule
      saeule.append(b);
      spalte.append(saeule, el('span', '', t === heute ? 'heute' : d.toLocaleDateString('de-DE', { weekday: 'short' })));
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

/* ================= Ein Tag: Verlauf, Ertrag, Ø pro Stunde mit Ertrag, Spitze ================= */
let tag = '', gewaehltUm = 0;                       // gezeigter Tag 'JJJJ-MM-TT', '' = heute
const tagDaten = new Map();                        // 'Anlage|JJJJ-MM-TT' → { zeit, d, fehler } für vergangene Tage

function waehleTag(t) {
  const heute = key(new Date());
  tag = t >= heute ? '' : t < plusTage(heute, -TAGE_ZURUECK) ? plusTage(heute, -TAGE_ZURUECK) : t;
  gewaehltUm = Date.now();
  zeige();
}

/* Vergangene Tage holt api/anker/tag; was schon da ist, gilt eine halbe Stunde (ein Fehler: eine Minute) */
async function tagHolen(id, t) {
  const k = id + '|' + t, alt = tagDaten.get(k);
  if (alt && (alt.laedt || Date.now() - alt.zeit < (alt.fehler ? 60_000 : 30 * 60_000))) return;
  tagDaten.set(k, { ...alt, laedt: true });
  let neu;
  try {
    const r = await fetch(`api/anker/tag?anlage=${encodeURIComponent(id)}&datum=${t}`, { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.fehler || 'Fehler ' + r.status);
    neu = { zeit: Date.now(), d, fehler: '' };
  } catch (e) {
    neu = { zeit: Date.now(), d: alt?.d, fehler: e.message };
  }
  if (!daten.anker.verbunden) return;              // inzwischen getrennt
  tagDaten.set(k, neu);
  if (tagDaten.size > 60) tagDaten.delete(tagDaten.keys().next().value);   // nicht endlos sammeln
  if (anlage()?.id === id && tag === t) zeigeTag(anlage());
}

/* Ertrag je Stunde: Mittel der Leistung in dieser Stunde (W) = Ertrag der Stunde (Wh). Zählen nur Stunden mit Sonne. */
function stunden(verlauf) {
  const je = new Map();
  verlauf.forEach(([hm, w]) => { const s = je.get(hm.slice(0, 2)) || [0, 0]; s[0] += w; s[1]++; je.set(hm.slice(0, 2), s); });
  return [...je.values()].map(([summe, n]) => summe / n).filter(w => w >= RUHT_W);
}

let chart = null;
const achse = sek => [new Date(sek * 1000).getHours(), datum(sek, { hour: '2-digit', minute: '2-digit' })];
const zeitText = sek => datum(sek, { hour: '2-digit', minute: '2-digit' }) + ' Uhr';

function tagWert(id, gross, klein = '') {
  $(id).querySelector('b').textContent = gross;
  $(id).querySelector('span').textContent = klein;
}

function zeigeTag(a) {
  if (!chart) return;
  const heute = key(new Date()), t = tag && tag < heute ? tag : heute, istHeute = t === heute;
  const d = parseKey(t), gestern = t === plusTage(heute, -1);
  $('solTagTitel').textContent = 'Solarleistung ' + (istHeute ? 'heute' : gestern ? 'gestern'
    : 'am ' + d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long',
      ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }));
  const verbunden = daten.anker.verbunden;
  $('solTagWahl').hidden = !verbunden;
  $('solTagWeiter').disabled = istHeute;
  $('solTagHeute').hidden = istHeute;
  $('solTagZurueck').disabled = t <= plusTage(heute, -TAGE_ZURUECK);
  ['solTagErzeugt', 'solTagSchnitt', 'solTagSpitze'].forEach(id => tagWert(id, '–'));
  $('solTagWerte').hidden = !verbunden;

  if (!verbunden) return chart.meldung(anker.ohneServer ? 'Die Solarbank braucht den Server (server/server.py).'
    : 'Noch nicht mit Anker verbunden – rechts einrichten.');
  if (!a) return chart.meldung(!anker.stand ? (anker.fehler ? 'Gerade nicht abrufbar – ' + anker.fehler : 'Wird geladen …')
    : 'In diesem Anker-Konto ist keine Anlage.');

  let e, fehler = '';
  if (istHeute) {
    e = a.energie?.datum === heute ? a.energie : null;   // nach Mitternacht: gestern ist nicht „heute“
    fehler = a.energieFehler;
  } else {
    tagHolen(a.id, t);
    const x = tagDaten.get(a.id + '|' + t);
    e = x?.d; fehler = x?.fehler;
  }
  if (!e) return chart.meldung(fehler ? 'Verlauf gerade nicht abrufbar – ' + fehler : 'Verlauf wird geladen …');

  /* Ertrag: wie die Säule rechts, sonst die Tagessumme von Anker */
  const ausWoche = istHeute ? null : a.energie?.tage?.find(x => x[0] === t)?.[1], erzeugt = ausWoche ?? e.erzeugt;
  let punkte = e.verlauf.map(([hm, w]) => [sekunden(t, hm), w]);
  const spitze = punkte.reduce((m, p) => (p[1] > m[1] ? p : m), [0, 0]);
  const sonne = stunden(e.verlauf);
  tagWert('solTagErzeugt', da(erzeugt) ? kwh(erzeugt) : '–', istHeute ? 'seit 0 Uhr' : '');
  tagWert('solTagSchnitt', sonne.length ? wh(sonne.reduce((s, w) => s + w, 0) / sonne.length) : '–',
    sonne.length ? `über ${sonne.length} ${sonne.length === 1 ? 'Stunde' : 'Stunden'} mit Ertrag` : '');
  tagWert('solTagSpitze', spitze[1] > 0 ? watt(spitze[1]) : '–', spitze[1] > 0 ? 'um ' + datum(spitze[0], { hour: '2-digit', minute: '2-digit' }) + ' Uhr' : '');

  const erster = punkte.findIndex(p => p[1] > 0);
  let letzter = punkte.length - 1;
  while (letzter > erster && !(punkte[letzter][1] > 0)) letzter--;
  if (erster < 0) return chart.meldung(istHeute ? 'Heute noch kein Solarstrom.' : 'An diesem Tag kein Solarstrom.');
  punkte = punkte.slice(Math.max(0, erster - 1), letzter + 2);   // die Nacht davor und danach weglassen
  if (punkte.length < 2) return chart.meldung('Gerade erst die ersten Werte – gleich mehr.');
  chart.setze({ punkte, abNull: true, wertText: watt, zeitText, achse,
    beschreibung: `Solarleistung ${istHeute ? 'heute' : 'am ' + d.toLocaleDateString('de-DE')}, höchstens ${watt(spitze[1])}` });
}

/* ================= Mit Anker verbinden ================= */
let landGesetzt = false;
function zeigeEinrichten() {
  const ak = daten.anker, offen = !ak.verbunden, ohneServer = anker.ohneServer;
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
  if (!confirm('Verbindung zur Anker-Cloud trennen? Die Seite Solar und das Balkonkraftwerk zeigen dann auf allen Geräten nichts mehr an, bis wieder verbunden wird.')) return;
  try { await senden('trennen'); } catch (err) { alert('Trennen hat nicht geklappt: ' + err.message); }
}

/* ================= Start ================= */
export function starteSolar() {
  chart = diagramm($('solChart'));
  $('akForm').addEventListener('submit', verbinden);
  $('akTrennen').onclick = trennen;
  ['akEmail', 'akPasswort'].forEach(id => $(id).addEventListener('input', () => { $('akFehler').textContent = ''; }));
  const gezeigt = () => tag || key(new Date());
  $('solTagZurueck').onclick = () => waehleTag(plusTage(gezeigt(), -1));
  $('solTagWeiter').onclick = () => waehleTag(plusTage(gezeigt(), 1));
  $('solTagHeute').onclick = () => waehleTag(key(new Date()));

  beiAnker(() => { if (!daten.anker.verbunden) tagDaten.clear(); zeige(); });
  beiAenderung(zeige);                             // z. B. Hinweis nach einer abgelehnten Anmeldung, Sperre
  /* Wer länger weg war, sieht beim Öffnen wieder heute */
  document.addEventListener('seitenwechsel', e => {
    if (e.detail === 'Solar' && tag && Date.now() - gewaehltUm > ZURUECK_NACH_MS) { tag = ''; zeige(); }
  });
  zeige();
}
