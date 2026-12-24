# Lokal-Intranet-Hub

Startseite für das Wandtablet und den PC. Die Seite läuft im Browser; ein kleiner Python-Server
(`server/server.py`, nur Standardbibliothek) liefert sie aus und speichert Termine, Urlaube und Shortcuts
in einer SQLite-Datenbank – so sind auf jedem Gerät dieselben Daten. Aus dem Internet kommen nur das Wetter
(Deutscher Wetterdienst über Bright Sky) und – wenn eingerichtet – das Depot aus Parqet, die Werte der Anker
Solarbank, Spotify und die Termine aus Google Kalender. Die Schrift ist die des Geräts (Systemschrift), es wird keine nachgeladen.

## Ordner

```
Lokal-Intranet-Hub/
├─ server/server.py        Webserver + Datenbank (SQLite) für Termine, Urlaube, Shortcuts; holt das Depot aus Parqet und die Solarbank aus der Anker-Cloud
├─ src/                    ← nur dieser Ordner wird im Browser ausgeliefert
│  ├─ index.html           Aufbau der Seite (nur HTML)
│  ├─ config.js            Einstellungen, die der Docker-Container beim Start einträgt (sonst leer)
│  ├─ css/style.css        Aussehen
│  ├─ js/                  Logik, ein Modul pro Aufgabe
│  │  ├─ main.js           Start: schaltet alle Teile ein
│  │  ├─ aktualisierung.js Seite neu laden, wenn der Server eine neue Version hat
│  │  ├─ seiten.js         Blättern zwischen Finanzen, Kalender, Dashboard, Shortcuts, Solar und Smarthome
│  │  ├─ sonne.js          Sonnenauf- und -untergang
│  │  ├─ einstellungen.js  alle Einstellungen an einem Ort
│  │  ├─ hilfen.js         kleine Hilfsfunktionen (Datum, Kalenderwoche …)
│  │  ├─ speicher.js       Termine, Urlaube, Notizen, Shortcuts: Abgleich mit der Datenbank, Kopie im Browser
│  │  ├─ uhr.js            Uhr, Datum, Begrüßung, Jahres- und Tageszeit fürs Bild „Mein Zuhause“
│  │  ├─ zuhause.js        Bild „Mein Zuhause“: freistehendes Haus, Wetter oben rechts, Rauch aus dem Kamin
│  │  ├─ feiertage.js      Feiertage je Bundesland
│  │  ├─ kalender.js       Kalender (nur anzeigen), Tagesansicht, „Nächste 7 Tage“
│  │  ├─ google.js         Termine aus Google Kalender (nur lesen), Verbinden unter Einstellungen → Kalender
│  │  ├─ wetter.js         Wetter
│  │  ├─ balkon.js         Karte „Balkonkraftwerk“ im Dashboard und das Kabel am Haus, durch das Strom fließt
│  │  ├─ spotify.js        Spotify-Player
│  │  ├─ finanzen.js       Seite „Finanzen“: Depot aus Parqet (Wert, Gewinn, Verlauf, Positionen), Parqet verbinden
│  │  ├─ diagramm.js       Verlaufsdiagramm (SVG) für die Seiten „Finanzen“ und „Solar“
│  │  ├─ anker.js          Werte der Anker Solarbank holen (für Solar und Dashboard gemeinsam)
│  │  ├─ solar.js          Seite „Solar“: Anker Solarbank (jetzt, Verlauf je Tag, letzte 7 Tage, Geräte), mit Anker verbinden
│  │  ├─ einstellungsfenster.js  Fenster „Einstellungen“: Versionsverwaltung, persönliche Angaben, Intranet-Name, Auflösung, Sicherheit
│  │  ├─ aufloesung.js     Seite für FullHD, WQHD oder 3K vergrößern/verkleinern (Einstellungen → Auflösung)
│  │  ├─ sicherheit.js     PIN für die Einstellungen, Konfiguration auf den Seiten sperren
│  │  ├─ vollbild.js       Button oben rechts: Vollbildmodus an/aus
│  │  ├─ leiste.js         Seitenleiste aus-/einklappen (schmal = nur Symbole), gilt nur für dieses Gerät
│  │  └─ shortcuts.js      Seite „Shortcuts“: Kacheln anlegen, ändern, entfernen
│  └─ assets/haus/         das Haus (haus.png – freigestellt)
├─ Dockerfile              baut das Docker-Image (Python + Seite, Datenbank unter /data)
├─ docker-compose.yml      Start mit Docker Compose auf jedem Linux-Rechner
├─ .github/workflows/      baut bei jedem Push auf main das Docker-Image (GitHub Actions, amd64 + arm64)
├─ systemd/                Dienst-Datei für den Betrieb ohne Docker
├─ unraid/                 Vorlage für Unraid (optional)
├─ .vscode/settings.json   Live Server liefert nur src/ aus
└─ README.md
```

## Aufbau der Seite

Dunkles Dashboard in Grün-Grau mit limettengrünem Akzent und schmaler Seitenleiste (nach der Vorlage
„Intranet · Wetterbereich“). Es gibt sechs Seiten: **Finanzen | Kalender | Dashboard | Shortcuts | Solar | Smarthome**. Gewechselt
wird über das Menü links, die Pfeile oben rechts, die Pfeiltasten ← → oder durch Wischen (Touch).
Kopfzeile (Begrüßung, Vollbild, Sync, Pfeile) bleibt immer stehen.

```
┌────┬──────────────────────────────────────────────────────────────────┐
│ ⌁  │ Guten Abend, Elias ☁ (groß)                   ⛶ (☁ Synchron) ‹ › │
│ ▦  │ Montag, 21. Dezember 2026 · KW 52                                │
│[⌂] │ [Außen] [Heute] [Wind] [Luftfeuchte] [Regen]                     │
│ ↗  │  18:24:56     ≈         Niedermurach  ┌ Spotify ───────────────┐ │
│ ⌖  │            ┌─Haus─┐ ☁                 │ [ Cover │ Playlist ]   │ │
│    │            └──────┘                   │ Titel        ⏮ ▶ ⏭     │ │
│    │  (Winter)(Nacht)  (↑ 08:04)(↓ 16:13)   │ ▏Playlist · …         │ │
│ ⇥  │ [Wetter · 7 Tage]   [Nächste 7 Tage]   [Balkonkraftwerk]         │
│ ⚙  │                                                                  │
└────┴──────────────────────────────────────────────────────────────────┘
```

| Breite | Anordnung |
|---|---|
| ab 1400 px | wie oben; die Seitenleiste lässt sich unten (⇥) mit Namen ausklappen |
| 600–1399 px | schmale Seitenleiste nur mit Symbolen (z. B. Tablet quer) |
| Hochformat oder unter 1000 px | Karten untereinander, die Seite scrollt |
| unter 600 px | Menü als Leiste unten (Handy) |

**Auflösung (Einstellungen → Auflösung):** Die Seite ist für WQHD (2560 × 1440, Skalierung 100 %) gebaut.
Wählt man an einem Gerät FullHD oder WQXGA+ / 3K, wird die ganze Seite so vergrößert oder verkleinert, dass sie
genauso aussieht wie auf WQHD – gleich breit, bei 16:10 unten etwas mehr Platz. Die Skalierung des Betriebssystems
wird herausgerechnet. Die Wahl gilt nur für dieses Gerät (sie liegt im Browser); am Tablet „Keine Anpassung“ lassen.

## Was macht der Code? (grob)

- **Mein Zuhause** (`zuhause.js`, Tageszeit aus `uhr.js`): Das Haus (ein freigestelltes Bild) steht frei auf dem
  Seitenhintergrund, ohne Rahmen. Dahinter liegt der Himmel, gezeichnet im Stil des Hauses:
  - **Wetter** vom DWD oben rechts, bewegt: Sonne, Sonne hinter einer Wolke, Wolken, Nebel, Wind, Regen
    (bei Starkregen dichter), Gewitter mit Blitz (`BLITZ` in `einstellungen.js`), Schneeregen, Schnee, Hagel.
    Nachts statt der Sonne Mond und Sterne. Tag ist zwischen Sonnenauf- und -untergang; morgens und abends ist die
    Sonne orangeroter. Weil der Himmel hinter dem Haus liegt, verschwinden Wolken und Regen hinter dem Dach.
  - **Rauch aus dem Kamin**, wenn es draußen kälter als 10 °C ist oder von November bis März (`RAUCH` in
    `einstellungen.js`). Er weht mit dem Wind: bei Westwind nach rechts, bei Ostwind nach links.
  - Unten links Jahreszeit und Tageszeit, unten rechts Sonnenauf- und -untergang (je ein Chip).
  - **Kabel des Balkonkraftwerks** (`balkon.js`, ist Anker verbunden): Bekommt die Solarbank Sonnenstrom, fließt er
    sichtbar von den Solarmodulen am Geländer zur Solarbank; gibt sie Strom ins Haus, fließt er von ihr zur Steckdose
    an der Wand – limettengrün, kommt er (auch) aus dem Akku, gelb. Je mehr Watt, desto schneller. Fließt nichts,
    liegt nur das Kabel da. Ein Lämpchen an der Solarbank leuchtet, solange der Akku lädt (grün) oder entlädt (gelb).
  - Ist am Gerät „Bewegung reduzieren“ eingestellt, steht das Wetter still und der Rauch ist aus.
- **Uhr & Datum** (`uhr.js`): Wird jede Sekunde aktualisiert; die Uhrzeit steht groß oben links im Bild
  „Mein Zuhause“, jede Ziffer rollt beim Wechsel. Zeigt außerdem die Begrüßung
  („Guten Morgen, Anna“ usw., Name aus den Einstellungen) mit Datum und Kalenderwoche darunter.
- **Sonnenzeiten** (`sonne.js`): Sonnenauf- und -untergang für den Ort aus den Einstellungen, selbst berechnet. Stehen
  unten rechts im Bild „Mein Zuhause“.
- **Feiertage** (`feiertage.js`): Die gesetzlichen Feiertage des Bundeslands, das in den Einstellungen beim Ort
  steht (ohne Ort nur die bundesweiten). Werden für jedes Jahr selbst berechnet, auch die beweglichen rund um Ostern
  und der Buß- und Bettag; in Augsburg kommt das Friedensfest dazu.
- **Seiten** (`seiten.js`): Blättert zwischen Finanzen, Kalender, Dashboard, Shortcuts, Solar und Smarthome – über das Menü, die Pfeile,
  die Pfeiltasten oder Wischen (die Seite folgt dem Finger). Nach 5 Minuten ohne Eingabe geht es zurück zum Dashboard.
- **Kalender** (`kalender.js`): Große Monatsansicht auf eigener Seite mit Kalenderwochen, Feiertagen
  und den Terminen aus Google Kalender. Nur zum Anzeigen – Termine werden in Google angelegt und geändert;
  der Knopf **Kalender** öffnet dafür Google Kalender. Ein Klick auf einen Tag öffnet rechts die **Tagesansicht**
  (ein Drittel des Kalenders) mit allen 24 Stunden: ganztägige Termine oben, die übrigen in ihrer Länge im Stundenraster,
  heute mit roter Linie für die aktuelle Uhrzeit. Mit ‹ › tageweise blättern, ✕, Esc oder nochmal auf den Tag schließt sie.
- **Google Kalender** (`google.js`, Abruf in `server.py`): Termine aus den eigenen Google Kalendern erscheinen
  limettengrün im Kalender und unter „Nächste 7 Tage“ (nur anzeigen – ändern weiter in Google). Einrichtung siehe unten.
- **Nächste 7 Tage** (`kalender.js`): Dashboard-Karte mit allem, was von heute bis in 6 Tagen ansteht – je Eintrag
  „Text · Tag“ (bei Terminen mit Uhrzeit).
- **Finanzen** (`finanzen.js`, Diagramm in `diagramm.js`, Abruf in `server.py`): Das Depot kommt aus
  **Parqet** – Käufe, Verkäufe und Dividenden pflegt man dort (Broker-Import oder von Hand), hier wird nichts mehr
  eingetragen. Einrichtung siehe [Parqet verbinden](#parqet-verbinden). Links oben der **Gesamtwert** und der
  **Gewinn/Verlust seit dem Kauf** in Euro und Prozent: aktueller Wert der offenen Positionen minus ihr Kaufpreis
  (Konten zählen nicht mit, Dividenden und Verkäufe auch nicht). Beispiel: A gekauft für 1.000 €, jetzt 1.500 €,
  B gekauft für 500 €, jetzt 250 €: Gewinn +250 € = +16,67 %. Daneben (schmal: darunter) drei Kennzahlen für den
  beim Diagramm gewählten Zeitraum: **erhaltene Dividenden** (vor Steuern und Gebühren, darunter netto), **IZF**
  (interner Zinsfuß – Rendite pro Jahr, berücksichtigt den Zeitpunkt von Ein- und Auszahlungen) und **TTWROR**
  (zeitgewichtete Rendite, unabhängig von Ein- und Auszahlungen) – beide so, wie Parqet sie berechnet. Darunter der **Wert des Depots** über 1T, 1W, 1M, 3M,
  YTD, 1J, 3J, 5J oder MAX; darüber die Entwicklung im Zeitraum – Performance laut Parqet in Prozent und der Gewinn
  in Euro (Kursgewinne + Verkäufe + Dividenden; beim Darüberfahren aufgeschlüsselt, dazu Gebühren und Steuern). Mit Maus oder Finger über das Diagramm fahren zeigt Datum und Wert. Rechts jede **Position** (größte
  zuerst) mit Kurs, Stückzahl, Wert und Gewinn seit Kauf; verkaufte Positionen fehlen. Bei mehreren freigegebenen
  Portfolios zählen alle zusammen, bei jeder Position steht, in welchem sie liegt. Neu geholt wird beim Öffnen der
  Seite und jede Minute, solange sie zu sehen ist; der Server fragt Parqet für alle Geräte zusammen höchstens einmal
  pro Minute und Zeitraum.
- **Shortcuts** (`shortcuts.js`): Eigene Seite (Menüpunkt „Shortcuts“) mit großen Kacheln, die Webseiten und
  Geräte im Heimnetz öffnen. Unten rechts **Shortcut hinzufügen** (Name und Adresse, z. B. `fritz.box` oder
  `http://192.168.178.1`) und **Shortcuts bearbeiten**: Dann öffnet ein Antippen der Kachel das Fenster zum Ändern
  oder Entfernen. Die Liste liegt in der Datenbank und gilt auf allen Geräten. Beim allerersten Start stehen
  Google Kalender und Gmail drin. Das Symbol (Mail, Kalender, Router, Drucker, Cloud …) wird am Namen erkannt.
- **Solar** (`solar.js`, Abruf in `server.py`): Die **Anker Solarbank** (Solarbank 1, 2, 3 und neuere) mit den Werten
  aus der Anker-Cloud – dieselben, die die Anker-App zeigt. Einrichtung siehe [Anker Solarbank verbinden](#anker-solarbank-verbinden).
  Links oben die Werte von jetzt: **Solar** (bei mehreren Eingängen je PV-Eingang), **Akku** mit Ladestand als Balken und
  ob er gerade lädt oder entlädt, **Ins Haus** (Ausgang der Solarbank) und – nur mit Anker Smart Meter oder Shelly – der
  **Hausverbrauch** (mit dem Anteil, der nicht aus dem Netz kommt) und das **Netz** (Bezug oder Einspeisung). Darunter
  die **Solarleistung eines Tages** als Verlauf (Nacht davor und danach weggelassen) mit dem **Ertrag** in kWh,
  dem **Ø pro Stunde** und der **Spitze**. Ø pro Stunde = Ertrag je Stunde, gemittelt nur über die Stunden, in denen
  Strom erzeugt wurde (im Mittel mindestens 5 W) – Nachtstunden zählen also nicht mit. Mit **‹ ›** blättert man Tag für
  Tag zurück (bis gut ein Jahr), **Heute** springt zurück; wer länger als 5 Minuten weg war, sieht beim Öffnen wieder
  heute. Rechts der **Ertrag der letzten 7 Tage** als Säulen – antippen zeigt diesen Tag links im Verlauf, der
  gezeigte Tag ist limettengrün –, die Summen **seit Inbetriebnahme** (Strom, CO₂, gespartes Geld – so, wie
  Anker sie rechnet) und die **Geräte**. Hat das Konto mehrere Anlagen, schaltet man oben in der Karte um. Neu geholt
  wird beim Öffnen von Solar oder Dashboard und jede Minute, solange eine der beiden zu sehen ist (`anker.js`); der
  Server fragt Anker für alle Geräte zusammen höchstens einmal pro Minute, den Verlauf von heute und die letzten
  7 Tage höchstens alle 5 Minuten, einen vergangenen Tag höchstens einmal pro Stunde.
- **Smarthome**: Eigene Seite ganz rechts, noch ohne Inhalt.
- **Wetter** (`wetter.js`): Aktuelles Wetter für den Ort aus den Einstellungen in den Kacheln ganz oben (Temperatur,
  Höchst/Tiefst, Wind, Luftfeuchte, Regenrisiko), im Bild „Mein Zuhause“ und in der Karte „Wetter“ eine Vorschau für heute und die nächsten 6 Tage (7 Tage):
  je Tag ein Balken von Tiefst- bis Höchstwert, dazu die Regenwahrscheinlichkeit (ab 10 %). Die Daten stammen vom Deutschen Wetterdienst (DWD) und kommen
  kostenlos und ohne Anmeldung über <https://brightsky.dev>. Sie werden alle 15 Minuten neu geladen und
  im Browser zwischengespeichert, damit nach dem Neuladen sofort etwas dasteht.
- **Balkonkraftwerk** (`balkon.js`): Kleine Karte unten rechts im Dashboard mit der **aktuellen Produktion** (darunter,
  was gerade ins Haus geht), dem **seit 0 Uhr produzierten** Strom (darunter gestern) und dem **Akkustand** mit Balken
  und ob der Akku lädt oder entlädt. Antippen öffnet die Seite Solar. Ohne Verbindung zu Anker steht dort nur der
  Hinweis, sie auf der Seite Solar einzurichten.
- **Spotify** (`spotify.js`, Anmeldung in `server.py`): Einmal mit dem Spotify-Konto anmelden, dann steuern
  alle Geräte dasselbe Konto – auch über `http://`. Der Player zeigt oben, was gerade läuft (großes Cover), rechts
  daneben die laufende Playlist bzw. das Album zum Durchscrollen – antippen spielt ab diesem Titel (läuft nichts aus
  einer Playlist, steht dort die Warteschlange; ist die Karte sehr niedrig, z. B. am Tablet quer, bleibt die Liste
  weg; läuft gar nichts, steht dort nur das Spotify-Logo, `assets/spotify/logo.png`). Darunter Titel und Künstler mit vor/zurück und dem
  limettengrünen Abspielknopf, Fortschritt (springen), Wiedergabegerät und Lautstärke; ganz unten Name der Playlist
  bzw. des Albums. Über „Musik“
  öffnet sich ein Fenster zum Suchen von Liedern und mit den eigenen Playlists (ganz oben die Lieblingssongs). Ein gesuchtes Lied wird im
  zugehörigen Album weitergespielt. Einrichtung siehe unten.
- **Einstellungen** (`einstellungsfenster.js`): Knopf unten in der Seitenleiste (nicht auf dem Handy), vier Reiter:
  - **Versionsverwaltung:** „Aktuellste Version ziehen“ holt sofort die neueste Version von GitHub; darunter wählt
    man, wie oft der Server das von selbst tut: alle 15 Minuten, 1× am Tag (nachts um 3 Uhr) oder aus.
  - **Persönliche Angaben:** Name für die Begrüßung und der Ort (Suche über Open-Meteo, nur Deutschland) für
    Wetter, Sonnenzeiten und Feiertage. Das Bundesland wird beim Ort vorgeschlagen und lässt sich ändern.
  - **Intranet-Name:** steht oben in der ausgeklappten Seitenleiste und im Browser-Tab.
  - **Kalender:** Google Kalender über die geheime iCal-Adresse verbinden und wieder entfernen (siehe unten).
  - **Sicherheit** (`sicherheit.js`): **PIN einschalten** – ab dann öffnen sich die Einstellungen nur mit einem
    5-stelligen PIN. Geprüft wird auf dem Server, in der Datenbank liegt nur ein Hash; nach 5 falschen Versuchen
    gibt es 5 Minuten Pause. **Konfiguration sperren** – auf den Seiten lässt sich dann nichts mehr einrichten:
    Parqet verbinden/trennen (Finanzen), Anker verbinden/trennen (Solar), Shortcuts und Spotify an-/abmelden. Die Knöpfe dafür
    verschwinden, und der Server lehnt solche Änderungen ab. Musik geht weiter.
    Ohne PIN kann jeder die Sperre in den Einstellungen wieder aufheben.
    **Finanzen sichern** – eigener PIN mit 6 bis 12 Ziffern (auch nur als Hash auf dem Server). Danach sind auf der
    Seite Finanzen Gesamtwert, Gewinn und Dividenden in Euro, das Diagramm des Depots und bei jeder Position
    Stückzahl, Wert und Gewinn verschwommen. Über „Entsperren“ (oder Tippen auf die Zahlen) und den PIN werden sie auf diesem
    Gerät sichtbar – bis 5 Minuten lang nichts getan wird (eigene Uhr, unabhängig von der Rückkehr zum Dashboard).
    Die Eingabe braucht kein OK: Sobald der PIN vollständig ist, wird er geprüft. Ausschalten
    geht nur mit dem PIN der Finanzen. Das ist ein Sichtschutz: Die Zahlen kommen weiterhin vom Server.
  Alles davon liegt in der Datenbank und gilt auf allen Geräten.
- **Tablet** (`main.js`): Große Tippflächen, Seitenwechsel durch Wischen. Nach dem Sperren und
  Entsperren wird die Seite neu geladen.

## Wo werden die Daten gespeichert?

**Termine, Urlaube, die Shortcuts und die persönlichen Angaben** liegen in der Datenbank auf dem Server (`intranet.db`, im Container
unter `/data`, siehe [Installation auf Linux](#installation-auf-linux)). Jedes Gerät – PC, Tablet, Handy – sieht dieselben Einträge.

- Jede Änderung erscheint sofort und wird an den Server geschickt. Die anderen Geräte sehen sie ebenfalls
  sofort (etwa eine halbe Sekunde nach dem Tippen): Jedes Gerät hält eine Anfrage beim Server offen, und der
  Server antwortet, sobald sich etwas ändert (`/api/daten?warten=1`).
- Oben rechts zeigt eine Wolke den Stand: **limettengrün „Synchron“** = alles in der Datenbank, **gelb
  „Offline“** = Server gerade nicht erreichbar. Die Änderungen sind dann im Browser gesichert und werden
  automatisch nachgeholt. **Grau „Nur lokal“** = Seite ohne Server geöffnet (z. B. mit Live Server).
- Jeder Browser behält eine Kopie, damit die Seite sofort etwas zeigt. Die Kopie wird bei jedem Abgleich
  durch den Stand der Datenbank ersetzt.
- **Umstieg:** Was ein Gerät vor der Datenbank gespeichert hatte, schickt es beim ersten Öffnen einmalig
  an den Server. Termine und Urlaube kommen dazu, alte Notizen werden an die vorhandenen angehängt.
  Überschrieben wird nichts. (Die frühere Karte „Notiz“ gibt es nicht mehr; ihr Text bleibt in der Datenbank, Wert `notizen`.)

Auch die **Parqet-Verbindung**, die **Anker-Verbindung** und die **Spotify-Anmeldung** liegen auf dem Server und gelten
für alle Geräte. Das Depot selbst liegt in Parqet, die Werte der Solarbank in der Anker-Cloud; jeder Browser merkt sich
nur den letzten Stand, damit nach dem Neuladen sofort etwas dasteht. Nur diese Kopie, die zwischengespeicherten Wetterdaten und die gewählte **Auflösung** bleiben pro Gerät.

**Sicherung:** Den Daten-Ordner mit ins Backup nehmen – bei Docker Compose `daten/` neben der
`docker-compose.yml`, ohne Docker `/var/lib/lokal-intranet-hub`, auf Unraid `/mnt/user/appdata/lokal-intranet-hub`.
Die Datenbank lässt sich mit jedem SQLite-Programm öffnen.

Die Schnittstelle ist im Heimnetz ohne Passwort erreichbar – wer die Seite öffnen kann, kann auch
Einträge ändern. Die Seite deshalb nicht ungeschützt ins Internet stellen.

## Häufige Anpassungen

| Was | Wo |
|---|---|
| Kacheln auf der Seite „Shortcuts“ | auf der Seite selbst: „Shortcut hinzufügen“ / „Shortcuts bearbeiten“ |
| Spotify-App (Client-ID, Client-Secret) | Container-Variablen `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` |
| Parqet verbinden oder trennen | auf der Seite Finanzen (siehe [Parqet verbinden](#parqet-verbinden)) |
| Name, Ort (Wetter, Sonne, Feiertage), Name des Intranets | Einstellungen → Persönliche Angaben / Intranet-Name |
| Anzahl Tage in der Karte „Wetter“ | `WETTER_TAGE` in `src/js/einstellungen.js` |
| Anker Solarbank verbinden oder trennen | auf der Seite Solar (siehe [Anker Solarbank verbinden](#anker-solarbank-verbinden)) |
| Wie oft die Solarbank neu geholt wird | `SOLAR_ALLE_SEK` in `src/js/einstellungen.js` (der Server fragt Anker höchstens alle `ANKER_SEK` Sekunden, Verlauf und Tage alle `ANKER_ENERGIE_SEK`, einen vergangenen Tag alle `ANKER_TAG_SEK`, `server/server.py`) |
| Wie oft das Depot aus Parqet neu geholt wird | `FINANZEN_ALLE_SEK` in `src/js/einstellungen.js` (der Server fragt Parqet höchstens alle `PARQET_SEK` Sekunden, `server/server.py`) |
| Uhrzeiten für Morgen / Mittag / Abend / Nacht | `ZEITEN` in `src/js/einstellungen.js` |
| Begrüßungstexte | `GRUSS` in `src/js/einstellungen.js` |
| Anzahl Tage in der Übersicht | `UEBERSICHT_TAGE` in `src/js/einstellungen.js` |
| Farben (Hintergrund, Karten, Akzent-Limette) | Variablen in `:root` oben in `src/css/style.css` |
| Haus im Bild „Mein Zuhause“ | `haus.png` in `src/assets/haus/` ersetzen (PNG mit Transparenz), dann in `HAUS` in `src/js/einstellungen.js` Größe, Kamin, Wetterbereich und das Kabel des Balkonkraftwerks (`kabel`, SVG-Pfade in Bildpunkten) anpassen |
| Wann Rauch aus dem Kamin steigt | `RAUCH` in `src/js/einstellungen.js` (Temperatur und Monate) |
| Blitz im Gewitter an/aus | `BLITZ` in `src/js/einstellungen.js` |

## Ausprobieren

Die Skripte sind JavaScript-Module. Browser laden Module nur von einem Webserver, **ein Doppelklick auf
`index.html` reicht deshalb nicht mehr**.

- **Mit Datenbank (wie auf dem Server):** `python3 server/server.py` → `http://127.0.0.1:8080`.
  Die Datenbank landet dabei in `daten/intranet.db` (von Git ignoriert).
- **Nur die Seite, in VS Code:** Mit der Erweiterung „Live Server“ unten rechts auf **Go Live** klicken. Die Einstellung in
  `.vscode/settings.json` sorgt dafür, dass Live Server nur den Ordner `src/` ausliefert – es erscheint
  also gleich die Startseite unter `http://127.0.0.1:5500` statt einer Ordnerliste.
- **Nur die Seite, ohne VS Code:** `python3 -m http.server 8000 -d src` → `http://127.0.0.1:8000`

Ohne `server.py` gibt es keine Datenbank: Oben rechts steht dann „Nur lokal“, die Einträge bleiben in
diesem Browser.

Spotify braucht den Server; zum Ausprobieren `SPOTIFY_CLIENT_ID` und `SPOTIFY_CLIENT_SECRET` als
Umgebungsvariablen setzen, z. B.
`SPOTIFY_CLIENT_ID=… SPOTIFY_CLIENT_SECRET=… python3 server/server.py`.

**Andere Uhrzeit oder Jahreszeit ansehen:** Hänge `?zeit=…` an die Adresse, z. B.
`http://127.0.0.1:5500/?zeit=2027-01-15T07:30` für einen Wintermorgen.

**Anderes Wetter im Bild ansehen:** `?wetter=…` mit `sonne`, `teils`, `bewoelkt`, `nebel`, `wind`, `regen`, `nieselregen`,
`starkregen`, `schneeregen`, `schnee`, `hagel` oder `gewitter` – auch zusammen mit `?zeit=…`, z. B.
`http://127.0.0.1:8080/?zeit=2027-01-15T19:00&wetter=schnee` für eine verschneite Winternacht. Das gilt nur fürs
Bild, die Kacheln zeigen weiter das echte Wetter. `?temperatur=…` setzt die Außentemperatur fürs Bild (Rauch aus
dem Kamin), z. B. `?zeit=2027-07-15T13:00&wetter=sonne&temperatur=24` für einen Sommertag ohne Rauch.

**Strom im Kabel am Haus ansehen (ohne Anker):** `?strom=solar` – die Sonne lädt den Akku und versorgt das Haus –
oder `?strom=akku` – abends kommt der Strom aus dem Akku. Das gilt nur fürs Kabel, die Karte zeigt die echten Werte.

## Google Kalender verbinden

Die Termine kommen über die **geheime iCal-Adresse** des Kalenders – ohne Google-Anmeldung und ohne
Google-Cloud-Projekt. Der Server holt sie höchstens jede Minute für alle Geräte zusammen.

1. Google Kalender **am PC** öffnen (<https://calendar.google.com>) → Zahnrad → **Einstellungen**.
2. Links unter „Einstellungen für meine Kalender“ den Kalender wählen → **Kalender integrieren**.
3. **Geheime Adresse im iCal-Format** kopieren (beginnt mit `https://calendar.google.com/calendar/ical/…`).
4. Auf der Startseite: **Einstellungen** (unten in der Seitenleiste) → Reiter **Kalender** → Adresse einfügen → **Verbinden**.

Für weitere Kalender (z. B. Familie, Geburtstage) Schritte 2–4 wiederholen. Die Adressen liegen nur in der Datenbank
auf dem Server und gehen nie an den Browser. Wer sie kennt, kann den Kalender lesen. Gerät sie in falsche Hände,
in Google unter derselben Stelle **Zurücksetzen** wählen und die neue Adresse verbinden.
Neue Termine in Google erscheinen mit etwas Verzögerung (Google aktualisiert die iCal-Datei nicht sofort).

## Parqet verbinden

Das Depot kommt über die **Parqet Connect API**. Dafür braucht es eine eigene, private **Integration** im Parqet
Developer Hub – kostenlos, ohne Client-Secret. Der Server meldet sich damit einmal an und liest danach nur
(Berechtigung `portfolio:read`); ändern kann er in Parqet nichts.

### Einmalig im Parqet Developer Hub

1. Auf <https://developer.parqet.com/console> mit dem Parqet-Konto anmelden → **Integrations** → neue Integration.
   - Name und Logo: beliebig, z. B. „Intranet“ – das sieht man beim Freigeben in Parqet.
   - Berechtigung: **read** genügt.
   - **Redirect-URL:** die Adresse, die auf der Seite Finanzen unter Schritt 2 steht – also die Adresse der Startseite
     mit `/parqet/callback` dahinter, z. B. `http://192.168.178.50:8080/parqet/callback`. Genau so eintragen, ohne
     Schrägstrich am Ende. Für mehrere Adressen (PC, Tablet, `localhost` beim Ausprobieren) alle eintragen.
2. Die **Client-ID** der Integration kopieren.

Die Integration bleibt privat: Freigeben lässt sie sich nur für das eigene Parqet-Konto.

### Verbinden (einmal, an einem beliebigen Gerät)

1. Auf der Startseite zur Seite **Finanzen** → rechts Client-ID eintragen (die Redirect-URL steht schon da) →
   **Mit Parqet verbinden**.
2. Bei Parqet anmelden, die **Portfolios auswählen**, die das Intranet sehen darf, und bestätigen.
3. Parqet leitet zurück zur Startseite, die Seite Finanzen zeigt das Depot – auf allen Geräten.

**Wenn Parqet die Adresse des Servers nicht als Redirect-URL annimmt** (z. B. weil sie mit `http://` und einer IP
beginnt): im Developer Hub `http://127.0.0.1:8888/callback` eintragen und auf der Seite Finanzen dieselbe Adresse
unter Schritt 2. Nach der Anmeldung öffnet sich dann eine Fehlerseite („127.0.0.1 … nicht erreichbar“) – das ist
richtig so: deren Adresse aus der Adresszeile kopieren und auf der Seite Finanzen einfügen (wie bei Spotify).

Der Zugang (Refresh-Token) liegt nur in der Datenbank auf dem Server und geht nie an den Browser. **Trennen** oben
rechts auf der Seite Finanzen löscht ihn; Client-ID und Redirect-URL bleiben fürs nächste Verbinden stehen. Läuft
der Zugang ab oder wird er in Parqet entzogen, zeigt die Seite das an und bietet wieder „Mit Parqet verbinden“.

## Anker Solarbank verbinden

Anker hat keine offizielle Schnittstelle für die Solarbank. Der Server stellt deshalb dieselben Anfragen wie die
Anker-App an die Anker-Cloud – nachgebaut nach der freien Bibliothek
[anker-solix-api](https://github.com/thomluther/anker-solix-api), auf der auch die Home-Assistant-Integration beruht.
Er liest nur; Einstellungen der Solarbank ändert er nicht. Ändert Anker etwas an der Schnittstelle, kann die Seite
ausfallen, bis das hier angepasst ist.

1. Auf der Startseite zur Seite **Solar** → rechts **E-Mail-Adresse** und **Passwort** des Anker-Kontos eintragen
   (dasselbe wie in der Anker-App) und das **Land**, in dem das Konto angelegt ist → **Mit Anker verbinden**.
2. Fertig – die Seite zeigt die Solarbank, auf allen Geräten.

Gut zu wissen:

- **Die Anker-App bleibt angemeldet.** Seit der App-Version 3.10 (Juli 2025) darf ein Konto gleichzeitig in der App und
  hier angemeldet sein. Wer trotzdem lieber nicht das Hauptkonto nimmt: In der Anker-App ein zweites Konto als
  **Mitglied** einladen (Anlage teilen) und hier dieses Konto verbinden. Mitglieder sehen die Werte von jetzt; ob Anker
  ihnen auch Verlauf und Tage zeigt, hängt vom Modell ab.
- **Das Passwort wird nirgends gespeichert.** Es geht beim Verbinden verschlüsselt an Anker, wie in der App
  (Schlüsselaustausch ECDH P-256, dann AES-256). Auf dem Server bleibt nur diese verschlüsselte Form – damit meldet er
  sich von selbst neu an, wenn Anker den Zugang ablaufen lässt. Zurückrechnen lässt sich das Passwort daraus nicht,
  entschlüsseln kann es nur Anker. Wer die Datenbank hat, könnte sich damit aber bei Anker anmelden – den Daten-Ordner
  also wie bisher schützen.
- **Passwort geändert?** Dann lehnt Anker die nächste Anmeldung ab; die Seite meldet das und bietet wieder
  „Mit Anker verbinden“. **Trennen** oben rechts auf der Seite Solar löscht Zugang und verschlüsseltes Passwort.
- **Falsches Land** gewählt: Die Anmeldung klappt, aber es erscheint keine Anlage – dann trennen und mit dem richtigen
  Land neu verbinden.
- Hausverbrauch und Netz gibt es nur mit **Anker Smart Meter** oder **Shelly 3EM / Pro 3EM** in der Anlage.

## Spotify einrichten

Spotify erlaubt die Steuerung nur für eine **eigene „App“** im Spotify-Entwicklerbereich. Das ist
kostenlos und dauert ein paar Minuten.

### Einmalig im Spotify-Dashboard

1. Auf <https://developer.spotify.com/dashboard> mit dem Spotify-Konto anmelden und **Create app** wählen
   (oder die schon vorhandene App öffnen).
   - Name und Beschreibung: beliebig, z. B. „Lokal-Intranet-Hub“
   - **Redirect URI:** genau **`http://127.0.0.1:8888/callback`** eintragen → **Add**
   - Bei „Which API/SDKs are you planning to use?“ **Web API** ankreuzen.
2. In der App unter **Settings** die **Client ID** kopieren und bei **View client secret** das **Client
   Secret**.
3. Unter **User Management** die E-Mail-Adresse jedes Spotify-Kontos eintragen, das sich anmelden soll
   (höchstens 5).

### Auf dem Server

Client-ID und Client-Secret als `SPOTIFY_CLIENT_ID` und `SPOTIFY_CLIENT_SECRET` eintragen:

- **Docker Compose:** in der `docker-compose.yml` unter `environment`, dann `docker compose up -d`.
- **Ohne Docker:** `sudo systemctl edit lokal-intranet-hub`, dort unter `[Service]` je eine Zeile
  `Environment=SPOTIFY_CLIENT_ID=…` und `Environment=SPOTIFY_CLIENT_SECRET=…`, dann
  `sudo systemctl restart lokal-intranet-hub`.
- **Unraid:** beim Container **Spotify Client-ID** und **Spotify Client-Secret** → **Apply**.

Das Secret bleibt auf dem Server und kommt nie in den Browser.

### Anmelden (einmal, an einem beliebigen Gerät)

1. Im Spotify-Feld auf **„1. Bei Spotify anmelden“** tippen. Es öffnet sich ein neuer Tab mit Spotify.
2. Anmelden und **Zustimmen**.
3. Danach zeigt der Browser eine **Fehlerseite** („127.0.0.1 … nicht erreichbar“). **Das ist richtig so.**
   Die Adresse aus der Adresszeile dieser Seite kopieren (sie beginnt mit
   `http://127.0.0.1:8888/callback?code=…`) und den Tab schließen.
4. Die Adresse im Spotify-Feld bei **„2. Adresse der Fehlerseite hier einfügen“** einfügen →
   **Übernehmen**.

Fertig – ab jetzt zeigen alle Geräte den Player. Der Server merkt sich die Anmeldung in der Datenbank und
erneuert sie selbst. **Abmelden** (oben im Spotify-Feld) meldet alle Geräte ab.

Warum der Umweg? Spotify lässt als Rücksprung-Adresse nur `https://…` oder `http://127.0.0.1` zu, nicht
`http://192.168.178.50`. Deshalb kommt der Anmelde-Code über die kopierte Adresse zum Server.

Wichtig:

- **Spotify Premium** ist nötig – für den Besitzer der App und zum Steuern.
- **Wo kommt der Ton raus?** Auf einem Spotify-Gerät: die Spotify-App auf Handy, Tablet oder PC, ein
  Lautsprecher, der Fernseher … Das Gerät wählt man unten im Spotify-Feld. Taucht ein Gerät nicht auf,
  einmal kurz die Spotify-App darauf öffnen. Im Browser selbst wird nicht abgespielt.
- **Lieblingssongs:** Wer sich vor diesem Update angemeldet hat, muss sich einmal **abmelden und neu
  anmelden**, damit Spotify auch die Bibliothek freigibt (Recht `user-library-read`). Vorher lassen sie sich
  abspielen, aber die Titel stehen nicht in der Liste neben dem Player.
- Ganz entziehen lässt sich der Zugriff unter <https://www.spotify.com/account/apps/>.

## Installation auf Linux

Der Hub läuft auf jedem Linux-Rechner im Heimnetz, der dauerhaft an ist – Server, NAS, alter PC oder Raspberry Pi.
Am einfachsten mit Docker; ohne Docker reicht Python ab 3.9 (ohne Zusatzpakete).

Bei jedem Push auf `main` baut GitHub automatisch ein fertiges Docker-Image
(`.github/workflows/docker.yml`) für **amd64** (Intel/AMD) und **arm64** (Raspberry Pi 4/5, 64-Bit-System) und
legt es unter **`ghcr.io/eliasprey/lokal-intranet-hub:latest`** ab. Im Image liefert `server/server.py` den Ordner
`src/` auf Port 80 aus und speichert die Daten in `/data/intranet.db`.

Ist das Image auf GitHub privat (**Packages → lokal-intranet-hub → Package settings**), muss man sich auf dem
Rechner einmal anmelden: `docker login ghcr.io -u eliasprey` (als Passwort ein GitHub-Token mit dem Recht
`read:packages`). Steht es auf **Public**, entfällt das – es enthält keine Zugangsdaten.

### Mit Docker Compose (empfohlen)

1. Docker mit dem Compose-Plugin installieren (<https://docs.docker.com/engine/install/>; auf Debian, Ubuntu und
   Raspberry Pi OS z. B. `curl -fsSL https://get.docker.com | sudo sh`).
2. Einen Ordner anlegen und die `docker-compose.yml` aus diesem Repository hineinlegen:
   ```sh
   sudo mkdir -p /opt/lokal-intranet-hub && cd /opt/lokal-intranet-hub
   sudo curl -fsSLO https://raw.githubusercontent.com/eliasprey/Lokal-Intranet-Hub/main/docker-compose.yml
   ```
3. Optional in der Datei Spotify Client-ID und Client-Secret eintragen oder den Port ändern.
4. `sudo docker compose up -d` → die Seite ist unter **`http://<IP des Rechners>:8080`** erreichbar
   (die IP zeigt `hostname -I`).

Die Datenbank liegt in `daten/` neben der `docker-compose.yml`. Der Container startet nach einem Neustart des
Rechners von selbst. Log ansehen: `sudo docker compose logs -f`.

Ohne Compose geht dasselbe mit einem Befehl:
`docker run -d --name lokal-intranet-hub --restart unless-stopped -p 8080:80 -v /opt/lokal-intranet-hub/daten:/data ghcr.io/eliasprey/lokal-intranet-hub:latest`

### Ohne Docker (systemd)

Für Rechner, auf denen kein Docker laufen soll. Braucht nur `python3` (ab 3.9) und `git`:

```sh
sudo git clone https://github.com/eliasprey/Lokal-Intranet-Hub.git /opt/lokal-intranet-hub
sudo cp /opt/lokal-intranet-hub/systemd/lokal-intranet-hub.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lokal-intranet-hub
```

→ **`http://<IP des Rechners>:8080`**. Der Dienst läuft mit einem eigenen Benutzer ohne Rechte, die Datenbank und
geladene Updates liegen in `/var/lib/lokal-intranet-hub`. Log ansehen: `journalctl -u lokal-intranet-hub -f`.
Port, Spotify usw. ändern: `sudo systemctl edit lokal-intranet-hub` (Variablen siehe oben in `server/server.py`).

### Unraid

1. Die Vorlage `unraid/lokal-intranet-hub.xml` nach `/boot/config/plugins/dockerMan/templates-user/`
   kopieren (z. B. über die Netzwerkfreigabe `flash` → `config/plugins/dockerMan/templates-user/`).
2. Im Docker-Tab **Container hinzufügen** → Vorlage **lokal-intranet-hub** wählen. Netzwerk ist schon
   **Custom: br0** mit der festen IP **192.168.178.50** (siehe „Feste IP-Adresse“ unten). Den Ordner
   **Daten** (Standard `/mnt/user/appdata/lokal-intranet-hub`) und optional Spotify Client-ID und
   Client-Secret eintragen → **Anwenden**. Die Seite ist dann unter **`http://192.168.178.50`** erreichbar.
3. **Wer den Container schon vorher eingerichtet hat** und dort noch keinen Ordner „Daten“ hat: im Container
   **Edit → Add another Path** mit Container-Pfad `/data` und Host-Pfad `/mnt/user/appdata/lokal-intranet-hub`
   ergänzen. Ohne diesen Pfad liegt die Datenbank im Container und ist bei einem Update weg.

#### Feste IP-Adresse (192.168.178.50)

Der Container bekommt eine eigene Adresse im Heimnetz, wie ein eigenes Gerät. Die Seite läuft dort
direkt auf Port 80: `http://192.168.178.50` – ohne `:8080`. Die Port-Einstellung der Vorlage gilt nur,
wenn man wieder auf Netzwerk-Typ `bridge` umstellt.

Einmalig vorbereiten:

1. **FritzBox:** Die FritzBox vergibt Adressen standardmäßig von `.20` bis `.200` – `.50` liegt mitten
   drin und könnte schon an ein anderes Gerät vergeben sein. Unter **Heimnetz → Netzwerk →
   Netzwerkeinstellungen → IPv4-Einstellungen** den DHCP-Bereich so ändern, dass `.50` außerhalb liegt
   (z. B. von `192.168.178.100` bis `192.168.178.200`). Geräte, die schon eine Adresse unter `.100`
   haben, bekommen nach dem nächsten Neuverbinden eine neue.
2. **Unraid:** **Settings → Docker** → Docker auf **Disabled** stellen (Erweiterte Ansicht oben rechts),
   dann bei **IPv4 custom network on interface br0** einen Haken setzen: Subnet `192.168.178.0/24`,
   Gateway `192.168.178.1` → **Apply** → Docker wieder auf **Enabled**.
   Ist bei Unraid die Netzwerkbrücke ausgeschaltet (Standard ab Unraid 6.12), heißt das Netzwerk
   **eth0** statt **br0** – dann in der Vorlage bzw. beim Container **Custom: eth0** wählen.
3. **Bestehender Container:** Im Docker-Tab auf den Container → **Edit** → **Network Type:
   Custom: br0**, **Fixed IP address: 192.168.178.50** → **Apply**.

**Unraid selbst erreicht die Adresse zunächst nicht.** Alle anderen Geräte im Heimnetz schon. Soll
der Unraid-Server oder ein anderer Container im Netzwerk `bridge` (z. B. ein Reverse-Proxy) die Seite
erreichen, unter **Settings → Docker** die Option **Host access to custom networks** auf **Enabled** stellen.

### Automatische Updates

Der Server sieht alle **15 Minuten** auf GitHub nach, ob auf `main` ein neuer Commit liegt – oder, je nach Wahl
unter **Einstellungen** (Knopf unten in der Seitenleiste), nur 1× am Tag nachts um 3 Uhr oder gar nicht von selbst.
Dort holt **„Aktuellste Version ziehen“** ein Update sofort. Gibt es einen neuen Commit:

1. lädt er `src/` und `server/` dieses Commits in den Daten-Ordner (`code/<commit>`),
2. prüft, ob `server.py` fehlerfrei ist – sonst bleibt alles beim Alten und er versucht es beim nächsten Mal,
3. startet sich mit dem neuen Code neu (dauert unter einer Sekunde; die Datenbank bleibt, wie sie ist),
4. die offenen Seiten (Tablet, PC) merken die neue Version innerhalb einer Minute und laden sich neu –
   aber erst, wenn eine Minute lang nichts eingegeben wurde. Noch nicht gespeicherte Einträge gehen nicht
   verloren.

Das gilt für alle drei Wege oben gleich. Nach einem Push ist die Änderung also nach spätestens etwa 16 Minuten
überall zu sehen (bei „1× am Tag“ am nächsten Morgen, mit „Aktuellste Version ziehen“ sofort). Was sich am
Docker-Image selbst ändert (`Dockerfile`, Python-Version), kommt nur mit einem neuen Image:
`sudo docker compose pull && sudo docker compose up -d`, auf Unraid **Aktualisieren** im Docker-Tab bzw. das
Plugin **CA Auto Update Applications**.

**Versionsnummer:** Klein über dem Knopf **Einstellungen** steht, welcher Stand läuft, z. B. `v2026.10.29 · 20:04`.
Das ist der Zeitpunkt des Commits (Jahr.Monat.Tag · Uhrzeit), der Commit selbst steht im Tooltip. Die Nummer entsteht
von selbst, man muss nichts hochzählen. Mit Uhrzeit, weil oft mehrere Commits am selben Tag kommen. So sieht man
z. B. am Wandtablet sofort, ob es schon den neuesten Stand hat.

**Kein Token nötig:** Das Repository ist öffentlich, der Server holt die Updates ohne Anmeldung. GitHub erlaubt
so 60 Anfragen pro Stunde je Internetanschluss – alle 15 Minuten nachsehen braucht davon 4.

Im Log (siehe oben; Unraid: Container-Symbol → **Logs**) steht, was passiert, z. B.
`Neue Version 3f2a1b9 von GitHub geladen – Server startet neu`. Steht dort `GitHub antwortet 404`, ist das
Repository nicht (mehr) öffentlich oder `UPDATE_REPO` falsch; bei `403` oder `429` ist das Anfrage-Limit erreicht.

Einstellungen (Umgebungsvariablen): `UPDATE_MINUTEN` (Standard `15`, `0` schaltet die Updates ab),
`UPDATE_REPO` (im Image und in der systemd-Datei `eliasprey/Lokal-Intranet-Hub`), `UPDATE_ZWEIG` (Standard `main`).
Lokal mit `python3 server/server.py` gibt es keine Updates, solange `UPDATE_REPO` nicht gesetzt ist.

### Gut zu wissen

- Die Datenbank liegt im Daten-Ordner, nicht im Container. Ein Update oder Neuaufsetzen des
  Containers löscht also nichts.
- **Spotify** funktioniert auch unter einer Adresse wie `http://192.168.178.50` – die Anmeldung läuft über den
  Server (siehe „Spotify einrichten“).
- **Parqet** ebenso – der Server holt das Depot, der Browser fragt nur den Server (siehe „Parqet verbinden“).
  Dasselbe gilt für die **Anker Solarbank** (siehe „Anker Solarbank verbinden“).
- **Feste Adresse:** Damit Tablet und Lesezeichen den Hub immer finden, dem Rechner im Router eine feste IP geben
  (FritzBox: **Heimnetz → Netzwerk → Gerät bearbeiten → Diesem Netzwerkgerät immer die gleiche IPv4-Adresse
  zuweisen**).
- Image selbst bauen und testen: `docker build -t lokal-intranet-hub . && docker run --rm -p 127.0.0.1:8080:80 -v "$PWD/daten:/data" lokal-intranet-hub`
  → `http://127.0.0.1:8080`
