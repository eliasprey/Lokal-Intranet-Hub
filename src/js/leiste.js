/* Knopf unten in der Seitenleiste: Die Leiste ist schmal (nur Symbole); ab 1400 px Breite lässt sie sich ausklappen –
   dann mit dem Namen des Intranets oben und den Namen der Seiten. Die Wahl gilt nur für dieses Gerät (localStorage).
   Die Klasse am <html> setzt schon ein kleines Skript im <head>, damit die Seite gleich in der richtigen Breite erscheint.
   Unter 1400 px ist der Knopf versteckt und die Leiste immer schmal. */
import { $ } from './hilfen.js';

const STORE = 'intranet.leiste.v2';

export function starteLeiste() {
  const knopf = $('einklappenBtn');
  const html = document.documentElement;
  try { localStorage.removeItem('intranet.leiste.v1'); } catch (e) {}   // alte Wahl (breit = Standard) gilt nicht mehr

  const zeige = () => {
    const auf = html.classList.contains('leiste-auf');
    knopf.title = auf ? 'Seitenleiste einklappen' : 'Seitenleiste ausklappen';
    knopf.setAttribute('aria-label', knopf.title);
    knopf.setAttribute('aria-expanded', String(auf));
    knopf.querySelector('span').textContent = auf ? 'Einklappen' : 'Ausklappen';
  };

  knopf.addEventListener('click', () => {
    const auf = html.classList.toggle('leiste-auf');
    try { if (auf) localStorage.setItem(STORE, 'auf'); else localStorage.removeItem(STORE); } catch (e) {}
    zeige();
    dispatchEvent(new Event('resize'));          // Hauptbereich ist jetzt breiter oder schmaler
  });
  zeige();
}
