/* Wetter vom Deutschen Wetterdienst (DWD) über Bright Sky (https://brightsky.dev) – kostenlos, ohne Anmeldung.
   Der Ort kommt aus den persönlichen Angaben (Einstellungen), die Anzahl Tage aus einstellungen.js. */
import { WETTER_TAGE, WETTER_ALLE_MIN } from './einstellungen.js';
import { $, key, parseKey, addDays } from './hilfen.js';
import { daten, beiAenderung } from './speicher.js';

const STORE_W = 'intranet.wetter.v2';
const NIEDERSCHLAG = new Set(['rain', 'sleet', 'snow', 'hail', 'thunderstorm']);

const WETTER_TEXT = { 'clear-day': 'Sonnig', 'clear-night': 'Klar', 'partly-cloudy-day': 'Teils bewölkt',
  'partly-cloudy-night': 'Teils bewölkt', cloudy: 'Bewölkt', fog: 'Nebel', wind: 'Windig', rain: 'Regen',
  sleet: 'Schneeregen', snow: 'Schnee', hail: 'Hagel', thunderstorm: 'Gewitter' };

/* Symbole als Linien (24 × 24) in der Schriftfarbe – in Kacheln, Begrüßung und Vorschau limettengrün (style.css).
   Formen in Anlehnung an Lucide (lucide.dev, ISC-Lizenz). Punkte (Schnee, Hagel) sind Linien der Länge 0 mit runden Enden. */
const W_WOLKE = 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z';
const W_WOLKE_OBEN = 'M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24';       // unten offen: darunter Regen, Schnee …
const punkte = d => `<path stroke-width="2.6" d="${d}"/>`;
const W_SYMBOL = {
  'clear-day': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  'clear-night': '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  'partly-cloudy-day': '<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.93-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
  'partly-cloudy-night': '<path d="M13 16a3 3 0 1 1 0 6H7a5 5 0 1 1 4.9-6Z"/><path d="M10.1 9A6 6 0 0 1 16 4a4.24 4.24 0 0 0 6 6 6 6 0 0 1-3 5.2"/>',
  cloudy: `<path d="${W_WOLKE}"/>`,
  fog: `<path d="${W_WOLKE_OBEN}"/><path d="M16 17H7M17 21H9"/>`,
  wind: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2"/>',
  rain: `<path d="${W_WOLKE_OBEN}"/><path d="M16 14v6M8 14v6M12 16v6"/>`,
  sleet: `<path d="${W_WOLKE_OBEN}"/><path d="M8 14v5M16 14v5"/>` + punkte('M12 16h.01M12 21h.01'),
  snow: `<path d="${W_WOLKE_OBEN}"/>` + punkte('M8 15h.01M8 19.5h.01M12 17h.01M12 21.5h.01M16 15h.01M16 19.5h.01'),
  hail: `<path d="${W_WOLKE_OBEN}"/><path d="M16 14v2M8 14v2M12 16v2"/>` + punkte('M16 20h.01M8 20h.01M12 22h.01'),
  thunderstorm: '<path d="M6 16.33A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.97"/><path d="m13 12-3 5h4l-3 5"/>',
};
const TROPFEN = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg>';
const wetterSvg = icon => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
  + `${W_SYMBOL[icon] || W_SYMBOL.cloudy}</svg>`;

/* ================= Daten holen und aufbereiten ================= */
const stunde = zeitstempel => Number(zeitstempel.slice(11, 13));   // Zeitstempel kommen in Ortszeit (tz=Europe/Berlin)

/* Messwerte haben nicht immer ein Symbol – dann aus Niederschlag, Bewölkung und Tageszeit ableiten */
function symbolJetzt(w) {
  if (w.icon) return w.icon;
  if (NIEDERSCHLAG.has(w.condition) || w.condition === 'fog') return w.condition;
  if (w.cloud_cover > 75) return 'cloudy';
  const nacht = stunde(w.timestamp) < 7 || stunde(w.timestamp) >= 19;
  return (w.cloud_cover > 25 ? 'partly-cloudy-' : 'clear-') + (nacht ? 'night' : 'day');
}

/* Wetter fürs Bild am Haus: Bright Sky zeigt das Regen-Symbol erst ab etwa 0,5 mm – Niesel bleibt eine graue Wolke.
   Fürs Bild zählt darum auch, wenn die Station Niederschlag meldet (condition) oder die Vorhersage ihn für diese Stunde
   ansagt (naechste = der nächste Vorhersage-Eintrag; seine Werte gelten für die Stunde bis dahin).
   mm = wie viel in der Stunde, für die Menge der Tropfen (null = unbekannt) */
function bildJetzt(w, naechste) {
  const icon = symbolJetzt(w), mm = proStunde(w);
  if (NIEDERSCHLAG.has(icon)) return { icon, mm };
  if (NIEDERSCHLAG.has(w.condition)) return { icon: w.condition, mm };
  if (naechste && NIEDERSCHLAG.has(naechste.condition) && (naechste.precipitation >= .1 || naechste.precipitation_probability >= 50)) {
    return { icon: naechste.condition, mm: Math.max(mm ?? 0, naechste.precipitation ?? 0) };
  }
  return { icon, mm };
}

/* Stündliche Werte → ein Eintrag pro Tag: Min/Max, häufigstes Symbol tagsüber, höchste Regenwahrscheinlichkeit */
function tage(stunden) {
  const nachTag = {};
  stunden.forEach(s => (nachTag[s.timestamp.slice(0, 10)] = nachTag[s.timestamp.slice(0, 10)] || []).push(s));
  return Object.keys(nachTag).sort().map(datum => {
    const h = nachTag[datum], temps = h.map(s => s.temperature).filter(t => t != null);
    const tagsueber = h.filter(s => stunde(s.timestamp) >= 8 && stunde(s.timestamp) <= 20);
    const punkte = {};
    (tagsueber.length ? tagsueber : h).forEach(s => {
      if (!s.icon) return;
      const icon = s.icon.replace('-night', '-day');
      punkte[icon] = (punkte[icon] || 0) + (NIEDERSCHLAG.has(icon) ? 2 : 1);   // Regen zählt doppelt, sonst geht er neben Wolken unter
    });
    return {
      datum,
      icon: Object.keys(punkte).sort((a, b) => punkte[b] - punkte[a])[0] || 'cloudy',
      min: temps.length ? Math.round(Math.min(...temps)) : null,
      max: temps.length ? Math.round(Math.max(...temps)) : null,
      regen: Math.max(0, ...h.map(s => s.precipitation_probability || 0)),
    };
  });
}

/* Niederschlag in mm pro Stunde – aus den letzten 10, 30 oder 60 Minuten, je nachdem, was die Station meldet */
function proStunde(w) {
  const r = [[w.precipitation_10, 6], [w.precipitation_30, 2], [w.precipitation_60, 1]].filter(([v]) => v != null).map(([v, f]) => v * f);
  return r.length ? Math.max(...r) : null;
}

const ortSchluessel = () => { const o = daten.profil.ort; return o ? `${o.lat},${o.lon}` : ''; };

async function abrufen() {
  const o = daten.profil.ort, ort = `lat=${o.lat}&lon=${o.lon}&tz=Europe/Berlin`;
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const holen = pfad => fetch('https://api.brightsky.dev' + pfad).then(r => r.ok ? r.json() : Promise.reject(new Error('Fehler ' + r.status)));
  const [jetzt, vorhersage] = await Promise.all([
    holen(`/current_weather?${ort}`),
    holen(`/weather?${ort}&date=${key(heute)}&last_date=${key(addDays(heute, WETTER_TAGE))}`)]);
  const w = jetzt.weather, jetztMs = Date.now();
  const naechste = vorhersage.weather.find(s => new Date(s.timestamp).getTime() > jetztMs);
  return {
    zeit: Date.now(),
    ort: `${o.lat},${o.lon}`,
    stand: w.timestamp,
    jetzt: { icon: symbolJetzt(w), temperatur: w.temperature, wind: w.wind_speed_10, windRichtung: w.wind_direction_10,
      feuchte: w.relative_humidity, bewoelkung: w.cloud_cover, niederschlag: proStunde(w), sicht: w.visibility,
      bild: bildJetzt(w, naechste) },
    tage: tage(vorhersage.weather),
  };
}

/* ================= Anzeige ================= */
/* Das Bild „Mein Zuhause“ (zuhause.js) bekommt das aktuelle Wetter mit – oder null, solange kein Ort eingestellt ist */
const wetterBeobachter = [];
let letztesWetter;
export function beiWetter(fn) { wetterBeobachter.push(fn); if (letztesWetter !== undefined) fn(letztesWetter); }
function wetterMelden(j) { letztesWetter = j; wetterBeobachter.forEach(fn => fn(j)); }

const windText = kmh => kmh < 6 ? 'Windstill' : kmh < 20 ? 'Leichte Brise' : kmh < 39 ? 'Mäßiger Wind' : kmh < 62 ? 'Starker Wind' : 'Sturm';
const feuchteText = p => p < 40 ? 'Trocken' : p <= 65 ? 'Angenehm' : 'Feucht';

let geladen = false;
function zeigen(w) {
  geladen = true;
  const j = w.jetzt, hk = key(new Date());
  const tage = w.tage.filter(t => t.datum >= hk).slice(0, WETTER_TAGE), heute = tage[0];

  /* Kacheln oben + Symbol neben der Begrüßung */
  $('kAussenIcon').innerHTML = $('grussIcon').innerHTML = wetterSvg(j.icon);
  $('kAussen').textContent = j.temperatur != null ? Math.round(j.temperatur) + ' °C' : '–';
  $('kAussenText').textContent = WETTER_TEXT[j.icon] || '';
  $('kHeute').textContent = heute ? `${heute.max ?? '–'}° / ${heute.min ?? '–'}°` : '–';
  $('kWind').textContent = j.wind != null ? Math.round(j.wind) + ' km/h' : '–';
  $('kWindText').textContent = j.wind != null ? windText(j.wind) : '';
  $('kFeuchte').textContent = j.feuchte != null ? j.feuchte + ' %' : '–';
  $('kFeuchteText').textContent = j.feuchte != null ? feuchteText(j.feuchte) : '';
  $('kRegen').textContent = heute ? heute.regen + ' %' : '–';
  $('wetterStand').textContent = 'DWD · Stand ' + new Date(w.stand).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  $('wetterStand').title = 'Quelle: Deutscher Wetterdienst, über brightsky.dev';
  wetterMelden(j);

  /* Vorschau: je Tag ein Balken von Tiefst- bis Höchstwert, alle Tage auf derselben Skala */
  const werte = tage.flatMap(t => [t.min, t.max]).filter(t => t != null);
  const unten = Math.min(...werte), oben = Math.max(...werte), spanne = Math.max(1, oben - unten);
  const pos = t => (t - unten) / spanne * 100;            // 0 % = kältester Wert, 100 % = wärmster
  const box = $('wetterTage');
  box.innerHTML = '';
  box.style.gridTemplateColumns = `repeat(${tage.length}, minmax(0, 1fr))`;
  tage.forEach(t => {
    const istHeute = t.datum === hk, name = istHeute ? 'Heute' : parseKey(t.datum).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
    const e = document.createElement('div');
    e.className = 'w-tag' + (istHeute ? ' heute' : '');
    e.title = `${name}: ${WETTER_TEXT[t.icon] || ''}, ${t.max ?? '–'}° / ${t.min ?? '–'}°, Regen ${t.regen} %`;
    // Höchstwert steht direkt über dem Balken, Tiefstwert direkt darunter
    const spur = t.min == null || t.max == null ? '' : `<span class="w-balken" style="top:${100 - pos(t.max)}%;bottom:${pos(t.min)}%"></span>`
      + `<span class="w-wert" style="bottom:${pos(t.max)}%">${t.max}°</span>`
      + `<span class="w-wert min" style="top:${100 - pos(t.min)}%">${t.min}°</span>`;
    e.innerHTML = `<small>${name}</small><span class="w-icon">${wetterSvg(t.icon)}</span>`
      + `<span class="w-spur">${spur}</span>`
      + `<span class="regen">${t.regen >= 10 ? TROPFEN + t.regen + ' %' : '&nbsp;'}</span>`;
    box.appendChild(e);
  });
}

async function laden() {
  if (!ortSchluessel()) return ohneOrt();
  try {
    const w = await abrufen();
    if (w.ort !== ortSchluessel()) return;     // inzwischen ein anderer Ort gewählt
    try { localStorage.setItem(STORE_W, JSON.stringify(w)); } catch (e) {}
    zeigen(w);
  } catch (e) {
    if (geladen) return;                     // offline: die zuletzt gezeigten Werte stehen lassen
    $('kAussenText').textContent = 'Keine Wetterdaten';
  }
}

/* Noch kein Ort in den persönlichen Angaben */
function ohneOrt() {
  geladen = false;
  ['kAussen', 'kHeute', 'kWind', 'kFeuchte', 'kRegen'].forEach(id => { $(id).textContent = '–'; });
  ['kWindText', 'kFeuchteText', 'wetterStand'].forEach(id => { $(id).textContent = ''; });
  $('kAussenIcon').innerHTML = $('grussIcon').innerHTML = '';
  $('kAussenText').textContent = 'Kein Ort eingestellt';
  $('wetterTage').innerHTML = '<p class="empty">Unter Einstellungen → Persönliche Angaben einen Ort eintragen.</p>';
  $('wetterTage').style.gridTemplateColumns = '';
  wetterMelden(null);
}

function ortZeigen() {
  const name = daten.profil.ort?.name || '';
  $('zuhauseOrt').textContent = name;
  $('zuhauseOrt').hidden = !name;
}

export function starteWetter() {
  ortZeigen();
  // Zuletzt geladene Werte sofort zeigen (wenn sie zum Ort passen); neu holen, wenn sie älter als 10 Minuten sind
  let alt = null;
  try { alt = JSON.parse(localStorage.getItem(STORE_W)); } catch (e) {}
  if (alt && alt.ort !== ortSchluessel()) alt = null;
  if (alt) zeigen(alt); else if (!ortSchluessel()) ohneOrt();
  if (!alt || Date.now() - alt.zeit > 10 * 60e3 || alt.tage.filter(t => t.datum >= key(new Date())).length < WETTER_TAGE) laden();   // nach dem Neuladen am Tablet nicht jedes Mal abfragen
  setInterval(laden, WETTER_ALLE_MIN * 60e3);
  let bisher = ortSchluessel();
  beiAenderung(() => {                       // anderer Ort gewählt (auch auf einem anderen Gerät) → gleich neu laden
    ortZeigen();
    if (ortSchluessel() === bisher) return;
    bisher = ortSchluessel();
    geladen = false;
    laden();
  });
}
