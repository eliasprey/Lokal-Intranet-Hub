/* Feste Einstellungen der Startseite. Name, Ort und Name des Intranets stellt man auf der Seite unter Einstellungen ein,
   die Shortcuts auf der Seite Shortcuts – beides liegt in der Datenbank. Spotify wird auf dem Server eingerichtet (Container-Variablen SPOTIFY_CLIENT_ID und SPOTIFY_CLIENT_SECRET, siehe README). */

/* Bild „Mein Zuhause“: das Haus, freigestellt (PNG mit Transparenz). Alle Angaben in Bildpunkten des Bilds:
   breite × hoehe = Größe des Bilds, kamin = Mitte des Kamins knapp unter der Kappe (der Rauch steigt dahinter hervor),
   himmel = linke obere Ecke des Wetters oben rechts (ein Bereich von 330 × 370 Bildpunkten, darf über den Bildrand gehen),
   kabel = das Kabel des Balkonkraftwerks (balkon.js), SVG-Pfade in Fließrichtung: solar = von den Solarmodulen zur Solarbank,
   haus = von der Solarbank zur Steckdose; steckdose = deren Mitte, akku = das Lämpchen an der Solarbank (lädt / entlädt).
   Wer das Bild austauscht, passt diese Zahlen an (ohne kabel gibt es kein Kabel). */
export const HAUS = { bild: 'assets/haus/haus.png', breite: 1018, hoehe: 577, kamin: [260, 34], himmel: [706, -40],
  kabel: { solar: 'M652 349L600 344.5L536 339L462 332L386 328.5Q369 328 366 322',
    haus: 'M334 322Q332 328 324 328L236 328Q228 328 228 320L228 307', steckdose: [228, 300], akku: [340, 290] } };
export const RAUCH = { unterGrad: 10, monate: [11, 12, 1, 2, 3] };   // Rauch aus dem Kamin: unter 10 °C draußen oder November bis März
export const BLITZ = true;                          // Gewitter: ab und zu ein Blitz im Bild (false = nur Regen)
export const ZEITEN = { morgens: 5, mittags: 10, abends: 17, nachts: 21 };   // ab dieser Stunde gilt die Tageszeit
export const GRUSS = { morgens: 'Guten Morgen', mittags: 'Guten Tag', abends: 'Guten Abend', nachts: 'Gute Nacht' };

export const UEBERSICHT_TAGE = 7;                   // Karte „Nächste 7 Tage“: heute + 6 Tage

export const WETTER_TAGE = 7;                       // heute + 6 Tage
export const WETTER_ALLE_MIN = 15;                  // so oft das Wetter neu holen

export const FINANZEN_ALLE_SEK = 60;                // Finanzen: so oft das Depot aus Parqet neu holen, solange die Seite offen ist
export const SOLAR_ALLE_SEK = 60;                   // Solarbank: so oft aus der Anker-Cloud neu holen, solange Dashboard oder Solar offen ist

