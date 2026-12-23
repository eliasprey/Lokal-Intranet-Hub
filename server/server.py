#!/usr/bin/env python3
"""Lokal-Intranet-Hub: liefert die Seite (Ordner src/) aus und speichert Termine, Urlaube, Notizen und Shortcuts
in einer SQLite-Datenbank, damit jedes Gerät dieselben Daten sieht. Das Depot kommt aus Parqet (Parqet Connect API),
die Werte der Solarbank aus der Anker-Cloud.
Braucht nur Python 3 (keine Zusatzpakete).

Starten:  python3 server/server.py            → http://127.0.0.1:8080
Einstellungen über Umgebungsvariablen (im Docker-Image schon gesetzt):
  PORT               Port (Standard 8080)
  WEB_ORDNER         Ordner mit der Seite (Standard ../src)
  DATENBANK          Datenbank-Datei (Standard ../daten/intranet.db)
  SPOTIFY_CLIENT_ID      Client-ID der eigenen Spotify-App (optional, siehe README)
  SPOTIFY_CLIENT_SECRET  Client-Secret dieser App – bleibt auf dem Server, kommt nie in den Browser
  SPOTIFY_REDIRECT       Redirect URI, wie im Spotify-Dashboard eingetragen (Standard http://127.0.0.1:8888/callback)
  UPDATE_REPO        GitHub-Repository für automatische Updates, z. B. eliasprey/Lokal-Intranet-Hub (leer = aus)
  UPDATE_ZWEIG       Zweig, der verfolgt wird (Standard main)
  UPDATE_MINUTEN     so oft nach Updates sehen (Standard 15, 0 = aus) – in der Seite unter Einstellungen änderbar
  GITHUB_API         Adresse der GitHub-API (Standard https://api.github.com; zum Testen änderbar)
  SPOTIFY_ACCOUNTS, SPOTIFY_API  Adressen von Spotify (nur zum Testen ändern)
  PARQET_CONNECT     Adresse der Parqet Connect API (Standard https://connect.parqet.com; nur zum Testen ändern)
  ANKER_API          eine Adresse für alle Anfragen an Anker (Standard: je nach Land ankerpower-api-eu.anker.com
                     oder ankerpower-api.anker.com; nur zum Testen setzen)
  ZEITZONE           Zeitzone für die Uhrzeiten der Google-Termine (Standard Europe/Berlin)
  APP_VERSION        Commit, aus dem der laufende Code stammt (setzt das Docker-Image bzw. das Update)
  APP_DATUM          Zeitpunkt dieses Commits (ISO 8601) – daraus wird die angezeigte Version v<Jahr>.<Monat>.<Tag>;
                     fehlt er, holt ihn die erste Update-Prüfung von GitHub

Updates: Gibt es auf GitHub einen neuen Commit, lädt der Server src/ und server/ nach <Datenbank-Ordner>/code/<commit>,
prüft sie und startet sich mit dem neuen Code neu. Die Seiten im Browser merken das über /api/version und laden neu.

Schnittstelle:
  GET  /api/daten[?warten=1] → { version, termine: { 'JJJJ-MM-TT': [{ id, zeit, text }] }, urlaube: [...], notizen,
                              profil: { name, hub, ort: { name, info, lat, lon, bundesland } | null }, shortcuts: [{ id, name, url }],
                              sicherheit: { pin, gesperrt, finanzen, finanzenStellen },
                              parqet: { verbunden, fehler, clientId, rueckSprung }, anker: { verbunden, fehler, email, land } }
                            Mit "If-None-Match" kommt 304 zurück, solange sich nichts geändert hat.
  POST /api/aenderungen   ← [{ op, ... }, ...] – alle Änderungen eines Geräts, der Reihe nach (siehe aendern()).
                          → { version, abgelehnt: [...] } – ungültige Änderungen werden übersprungen.
  GET  /api/version       → { version, datum, update: { aktiv, modus, minuten, uhr, repo, geprueft, neuester, fehler, laeuft, naechste } } – Commit des laufenden
                            Codes und Ergebnis der letzten Update-Prüfung (zur Fehlersuche)
  POST /api/update/jetzt  → sofort auf GitHub nach einer neuen Version sehen (Einstellungen: „Aktuellste Version ziehen“)
  POST /api/update/modus  ← { modus: 'minuten' | 'taeglich' | 'aus' } – wie oft von selbst nach Updates gesehen wird
  POST /api/sicherheit    ← { aktion: 'pruefen' | 'pin-an' | 'pin-aus' | 'sperren' | 'entsperren'
                                     | 'finanzen-an' | 'finanzen-aus' | 'finanzen-pruefen', pin, neu, finanzPin }
                          → { pin, gesperrt, finanzen, finanzenStellen } – PIN der Einstellungen, Sperre der Konfiguration und
                            PIN der Finanzen samt seiner Länge (Einstellungen → Sicherheit)
  GET  /api/parqet/depot?zeitraum=1d|1w|1m|3m|ytd|1y|3y|5y|max
                          → { stand, portfolios: [name], summe: { wertStart, wertEnde, kursgewinn, realisiert, dividenden,
                              dividendenNetto, gebuehren, steuern, ttwror, xirr }, verlauf: [[zeit, wert, kapital, performance]],
                              positionen: [{ id, name, art, kennung, portfolio, stueck, kaufKurs, kaufWert, kurs, waehrung,
                              kursZeit, startKurs, wert }] } – Depot aus Parqet, Beträge in Euro (siehe pq_aufbereiten())
  POST /api/parqet/verbinden        ← { clientId, rueckSprung } → { url } – Adresse der Anmeldung bei Parqet
  GET  /parqet/callback?code=…&state=…   Rücksprung von Parqet nach der Anmeldung (als Redirect-URL eintragen)
  POST /api/parqet/code             ← { adresse } – dasselbe von Hand: Adresse, auf die Parqet weitergeleitet hat
  POST /api/parqet/trennen
  GET  /api/anker/stand   → { stand, anlagen: [{ id, name, solar, eingaenge: [W], ausgang, akku, ladestand, netzLaden, haus,
                              netzBezug, einspeisung, zaehler: [name], aktualisiert, geraete: [{ name, modell, ladestand,
                              solar, ausgang, akku, online, fehler }], statistik: { erzeugt, co2, gespart: { wert, einheit } },
                              energie: { datum, erzeugt, verlauf: [['HH:MM', W]], tage: [['JJJJ-MM-TT', kWh]] } | null,
                              energieFehler }] } – Solarbank aus der Anker-Cloud, Leistung in Watt, Akku + = lädt (siehe ak_szene())
  GET  /api/anker/tag?anlage=…&datum=JJJJ-MM-TT → { datum, erzeugt, verlauf: [['HH:MM', W]] } – Solarleistung eines Tages
                                           (höchstens 400 Tage zurück)
  POST /api/anker/verbinden         ← { email, passwort, land } – einmal anmelden; gespeichert wird nur das verschlüsselte Passwort
  POST /api/anker/trennen
  GET  /api/google?von=JJJJ-MM-TT&bis=JJJJ-MM-TT → { kalender: [{ id, name, fehler }], termine: { 'JJJJ-MM-TT': [{ zeit, text, von?, bis? }] } }
                                           – Termine der verbundenen Google Kalender (höchstens 400 Tage)
  POST /api/google/kalender         ← { adresse } – Google Kalender über seine geheime iCal-Adresse verbinden
  POST /api/google/entfernen        ← { id }
  GET  /api/spotify/status          → { eingerichtet, angemeldet, rueckSprung, anmeldeUrl }
  POST /api/spotify/code            ← { adresse } – Adresse, auf die Spotify nach der Anmeldung weitergeleitet hat
  POST /api/spotify/abmelden
  GET|PUT|POST /api/spotify/web/…   → wird an die Spotify Web API (/v1/…) weitergereicht, nur /me…, /search,
                                      /playlists/… und /albums/…
"""
import base64
import calendar
import datetime
import hashlib
import hmac
import itertools
import json
import os
import re
import secrets
import shutil
import signal
import sqlite3
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zoneinfo
from concurrent.futures import ThreadPoolExecutor
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HIER = Path(__file__).resolve().parent
WEB = Path(os.environ.get('WEB_ORDNER') or HIER.parent / 'src')
DATENBANK = Path(os.environ.get('DATENBANK') or HIER.parent / 'daten' / 'intranet.db')
PORT = int(os.environ.get('PORT') or 8080)
SPOTIFY_ID = re.sub(r'[^A-Za-z0-9]', '', os.environ.get('SPOTIFY_CLIENT_ID', ''))
SPOTIFY_SECRET = re.sub(r'[^A-Za-z0-9]', '', os.environ.get('SPOTIFY_CLIENT_SECRET', ''))
SPOTIFY_RUECKSPRUNG = os.environ.get('SPOTIFY_REDIRECT') or 'http://127.0.0.1:8888/callback'
SPOTIFY_KONTEN = (os.environ.get('SPOTIFY_ACCOUNTS') or 'https://accounts.spotify.com').rstrip('/')   # zum Testen änderbar
SPOTIFY_API = (os.environ.get('SPOTIFY_API') or 'https://api.spotify.com').rstrip('/')
MAX_ANFRAGE = 1_000_000                  # Bytes je Anfrage (Notizen + viele Termine passen locker)
APP_VERSION = os.environ.get('APP_VERSION', '')
APP_DATUM = os.environ.get('APP_DATUM', '')
UPDATE_REPO = os.environ.get('UPDATE_REPO', '').strip().strip('/')
UPDATE_ZWEIG = os.environ.get('UPDATE_ZWEIG') or 'main'
UPDATE_MINUTEN = float(os.environ.get('UPDATE_MINUTEN') or 15)
GITHUB_API = (os.environ.get('GITHUB_API') or 'https://api.github.com').rstrip('/')
PARQET = (os.environ.get('PARQET_CONNECT') or 'https://connect.parqet.com').rstrip('/')
ANKER_API = (os.environ.get('ANKER_API') or '').rstrip('/')

# ================= Datenbank =================
DATENBANK.parent.mkdir(parents=True, exist_ok=True)
db = sqlite3.connect(DATENBANK, check_same_thread=False, isolation_level=None)
db.execute('PRAGMA journal_mode=WAL')
db.executescript('''
  CREATE TABLE IF NOT EXISTS termine (id TEXT PRIMARY KEY, datum TEXT NOT NULL, zeit TEXT NOT NULL DEFAULT '', text TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS urlaube (id TEXT PRIMARY KEY, text TEXT NOT NULL, von TEXT NOT NULL, bis TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS werte   (name TEXT PRIMARY KEY, wert TEXT NOT NULL);   -- 'notizen', 'version', 'parqet', 'anker' …
  CREATE TABLE IF NOT EXISTS shortcuts (id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL);
''')
sperre = threading.Lock()                # eine Verbindung für alle Anfragen, immer nur eine gleichzeitig

# Beim allerersten Start zwei Beispiel-Shortcuts anlegen (danach nie wieder – auch nicht, wenn alle gelöscht wurden)
if not db.execute("SELECT 1 FROM werte WHERE name = 'shortcuts_angelegt'").fetchone():
    db.executemany('INSERT OR IGNORE INTO shortcuts (id, name, url) VALUES (?, ?, ?)',
                   [('start1', 'Google Kalender', 'https://calendar.google.com'), ('start2', 'Gmail', 'https://mail.google.com')])
    db.execute("INSERT INTO werte (name, wert) VALUES ('shortcuts_angelegt', '1')")


def wert(name, standard=''):
    zeile = db.execute('SELECT wert FROM werte WHERE name = ?', (name,)).fetchone()
    return zeile[0] if zeile else standard


# Sofort-Abgleich: GET /api/daten?warten=1 mit dem aktuellen Stand (If-None-Match) wartet bis zu WARTEN_SEK, bis sich
# etwas ändert, und antwortet dann sofort – so sehen alle Geräte Notizen usw. ohne Verzögerung (Long-Polling).
WARTEN_SEK = 25
neue_daten = threading.Condition()
aenderungen = [0]                        # zählt jede neue Version hoch (weckt die wartenden Anfragen)


def setze(name, inhalt):
    db.execute('INSERT INTO werte (name, wert) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET wert = excluded.wert', (name, str(inhalt)))
    if name == 'version':
        with neue_daten:
            aenderungen[0] += 1
            neue_daten.notify_all()


def version():
    return int(wert('version', '0'))


def alles():
    termine = {}
    for id_, datum, zeit, text in db.execute('SELECT id, datum, zeit, text FROM termine ORDER BY rowid'):
        termine.setdefault(datum, []).append({'id': id_, 'zeit': zeit, 'text': text})
    urlaube = [{'id': i, 'text': t, 'von': v, 'bis': b} for i, t, v, b in db.execute('SELECT id, text, von, bis FROM urlaube ORDER BY rowid')]
    shortcuts = [{'id': i, 'name': n, 'url': u} for i, n, u in db.execute('SELECT id, name, url FROM shortcuts ORDER BY rowid')]
    k = pq_konfig()                      # ohne den Refresh-Token – der bleibt auf dem Server
    parqet = {'verbunden': bool(k.get('verbunden')), 'fehler': k.get('fehler') or '', 'clientId': k.get('client') or '',
              'rueckSprung': k.get('rueckSprung') or ''}
    a = ak_konfig()                      # ohne Zugang und Passwort – die bleiben auf dem Server
    anker = {'verbunden': bool(a.get('verbunden')), 'fehler': a.get('fehler') or '', 'email': a.get('email') or '',
             'land': a.get('land') or 'DE'}
    return {'version': version(), 'termine': termine, 'urlaube': urlaube, 'notizen': wert('notizen'), 'profil': profil(),
            'shortcuts': shortcuts, 'sicherheit': sicherheit(), 'parqet': parqet, 'anker': anker}


# Persönliche Angaben (Einstellungen → Persönliche Angaben / Intranet-Name): Name für die Begrüßung, Name des Intranets
# oben links und der Ort für Wetter, Sonnenzeiten und Feiertage (Bundesland). Gespeichert als JSON im Wert 'profil'.
BUNDESLAENDER = ('BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH')


def profil():
    try:
        p = json.loads(wert('profil', '{}'))
    except ValueError:
        p = {}
    return {'name': p.get('name', ''), 'hub': p.get('hub', ''), 'ort': p.get('ort')}


def ort_pruefen(o):
    if o is None:
        return None
    if not isinstance(o, dict):
        raise Ungueltig('ort muss ein Objekt sein')
    lat, lon = o.get('lat'), o.get('lon')
    if not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (lat, lon)) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise Ungueltig('ort: lat/lon fehlen oder sind falsch')
    bundesland = o.get('bundesland') or ''
    if bundesland and bundesland not in BUNDESLAENDER:
        raise Ungueltig('ort: unbekanntes Bundesland')
    return {'name': text(o, 'name', 100), 'info': str(o.get('info') or '')[:200], 'lat': lat, 'lon': lon, 'bundesland': bundesland}


# ================= Sicherheit (Einstellungen → Sicherheit) =================
# PIN: 5 Ziffern, ohne ihn öffnet sich das Fenster Einstellungen nicht. In der Datenbank liegt nur ein Hash mit Salz
# (Wert 'pin'), der nie an die Geräte geht – geprüft wird hier. Nach 5 falschen Versuchen 5 Minuten Pause, damit
# niemand alle 100 000 PINs durchprobiert.
# Sperre (Wert 'konfig_gesperrt'): Auf den Seiten lässt sich nichts mehr einrichten – die Parqet-Verbindung, Shortcuts
# und die Spotify-Anmeldung (Google Kalender wird in den Einstellungen verbunden, die der PIN schützt). Termine, Notizen
# und Musik bleiben bedienbar. Der Server lehnt solche Änderungen dann ab.
# Finanzen sichern (Wert 'finanz_pin'): eigener PIN mit 6 bis 12 Ziffern, ebenfalls nur als Hash. Ist er gesetzt,
# zeigen die Geräte Gesamtwert und Positionsgrößen verschwommen, bis jemand mit diesem PIN entsperrt
# ('finanzen-pruefen' – braucht den PIN der Einstellungen nicht). Ausschalten geht nur mit beiden PINs.
# Die Länge dieses PINs (Wert 'finanz_pin_stellen') kennen die Geräte: Sie prüfen den PIN, sobald so viele Ziffern
# eingegeben sind – ohne Bestätigen und ohne kürzere Eingaben als Fehlversuche zu zählen. Bei PINs von vor dieser
# Änderung ist sie unbekannt (0), bis einmal richtig entsperrt wurde.
PIN = re.compile(r'\d{5}')
FIN_PIN = re.compile(r'\d{6,12}')
PIN_VERSUCHE, PIN_PAUSE = 5, 300
pin_fehler = []                          # Zeitpunkte der letzten falschen Eingaben (PIN der Einstellungen)
fin_pin_fehler = []                      # dasselbe für den PIN der Finanzen
AKTIONEN = ('pruefen', 'pin-an', 'pin-aus', 'sperren', 'entsperren', 'finanzen-an', 'finanzen-aus', 'finanzen-pruefen')
KONFIGURATION = ('shortcut+', 'shortcut-')   # Änderungen, die die Sperre verhindert (dazu Parqet, Anker und Spotify, siehe do_POST)


class PinFalsch(Exception):
    pass


def gesperrt():
    return wert('konfig_gesperrt') == '1'


def sicherheit():
    fin = bool(wert('finanz_pin'))
    return {'pin': bool(wert('pin')), 'gesperrt': gesperrt(), 'finanzen': fin,
            'finanzenStellen': int(wert('finanz_pin_stellen', '0')) if fin else 0}


def pin_hash(pin, salz):
    return hashlib.pbkdf2_hmac('sha256', pin.encode(), salz, 200_000).hex()


def pin_pruefen(pin, gespeichert, form=PIN, fehler=pin_fehler):
    """Kein PIN gesetzt oder richtig → ok, sonst PinFalsch (auch bei zu vielen Versuchen)"""
    if not gespeichert:
        return
    jetzt = time.time()
    fehler[:] = [t for t in fehler if jetzt - t < PIN_PAUSE]
    if len(fehler) >= PIN_VERSUCHE:
        raise PinFalsch(f'Zu viele falsche Versuche – in {int(PIN_PAUSE - (jetzt - fehler[0])) // 60 + 1} min nochmal')
    salz, h = gespeichert.split(':')
    if isinstance(pin, str) and form.fullmatch(pin) and hmac.compare_digest(pin_hash(pin, bytes.fromhex(salz)), h):
        fehler.clear()
        return
    fehler.append(jetzt)
    raise PinFalsch('PIN falsch')


def sicherheit_aendern(a):
    aktion = a.get('aktion')
    if aktion not in AKTIONEN:
        raise Ungueltig(f'unbekannte Aktion: {aktion!r}')
    neu = a.get('neu')
    if aktion == 'pin-an' and not (isinstance(neu, str) and PIN.fullmatch(neu)):
        raise Ungueltig('Der PIN muss aus 5 Ziffern bestehen')
    if aktion == 'finanzen-an' and not (isinstance(neu, str) and FIN_PIN.fullmatch(neu)):
        raise Ungueltig('Der PIN für die Finanzen muss aus 6 bis 12 Ziffern bestehen')
    with sperre:
        gespeichert, fin_gespeichert = wert('pin'), wert('finanz_pin')
    # außerhalb der Sperre: das Rechnen dauert etwas
    if aktion == 'finanzen-pruefen':          # Finanzen entsperren (auf der Seite, ohne die Einstellungen)
        if not fin_gespeichert:
            raise Ungueltig('Die Finanzen sind nicht gesichert')
        pin_pruefen(a.get('finanzPin'), fin_gespeichert, FIN_PIN, fin_pin_fehler)
        with sperre:                          # Länge eines älteren PINs nachtragen (siehe oben)
            if wert('finanz_pin') == fin_gespeichert and wert('finanz_pin_stellen') != str(len(a['finanzPin'])):
                setze('finanz_pin_stellen', len(a['finanzPin']))
                setze('version', version() + 1)
        return
    pin_pruefen(a.get('pin'), gespeichert)
    if aktion == 'finanzen-aus':
        pin_pruefen(a.get('finanzPin'), fin_gespeichert, FIN_PIN, fin_pin_fehler)
    if aktion == 'pruefen':
        return
    salz = secrets.token_bytes(16)
    with sperre:
        if aktion == 'pin-an':
            setze('pin', f'{salz.hex()}:{pin_hash(neu, salz)}')
        elif aktion == 'pin-aus':
            db.execute("DELETE FROM werte WHERE name = 'pin'")
        elif aktion == 'finanzen-an':
            setze('finanz_pin', f'{salz.hex()}:{pin_hash(neu, salz)}')
            setze('finanz_pin_stellen', len(neu))
        elif aktion == 'finanzen-aus':
            db.execute("DELETE FROM werte WHERE name IN ('finanz_pin', 'finanz_pin_stellen')")
        else:
            setze('konfig_gesperrt', '1' if aktion == 'sperren' else '0')
        setze('version', version() + 1)      # alle Geräte holen den neuen Stand


# ================= Änderungen prüfen und speichern =================
DATUM = re.compile(r'\d{4}-\d{2}-\d{2}')
ZEIT = re.compile(r'(\d{2}:\d{2})?')


class Ungueltig(ValueError):
    pass


def text(a, feld, laenge):
    w = a.get(feld)
    if not isinstance(w, str) or len(w) > laenge:
        raise Ungueltig(f'{feld} fehlt oder ist zu lang')
    return w


def muster(a, feld, regex):
    w = text(a, feld, 10)
    if not regex.fullmatch(w):
        raise Ungueltig(f'{feld} hat ein falsches Format')
    return w


def aendern(a):
    """Eine Änderung anwenden. Alle sind wiederholbar: Kommt dieselbe zweimal an, ändert sich nichts."""
    op = a.get('op') if isinstance(a, dict) else None
    if op in KONFIGURATION and gesperrt():
        raise Ungueltig(f'{op}: Konfiguration ist gesperrt (Einstellungen → Sicherheit)')
    if op == 'termin+':
        db.execute('INSERT OR IGNORE INTO termine (id, datum, zeit, text) VALUES (?, ?, ?, ?)',
                   (text(a, 'id', 64), muster(a, 'datum', DATUM), muster(a, 'zeit', ZEIT), text(a, 'text', 200)))
    elif op == 'termin-':
        db.execute('DELETE FROM termine WHERE id = ?', (text(a, 'id', 64),))
    elif op == 'urlaub+':
        von, bis = muster(a, 'von', DATUM), muster(a, 'bis', DATUM)
        db.execute('INSERT OR IGNORE INTO urlaube (id, text, von, bis) VALUES (?, ?, ?, ?)',
                   (text(a, 'id', 64), text(a, 'text', 200), von, max(von, bis)))
    elif op == 'urlaub-':
        db.execute('DELETE FROM urlaube WHERE id = ?', (text(a, 'id', 64),))
    elif op == 'profil':                  # nur die mitgeschickten Felder ändern (letzte Änderung gewinnt)
        p = profil()
        if 'name' in a:
            p['name'] = text(a, 'name', 60).strip()
        if 'hub' in a:
            p['hub'] = text(a, 'hub', 40).strip()
        if 'ort' in a:
            p['ort'] = ort_pruefen(a['ort'])
        setze('profil', json.dumps(p, ensure_ascii=False))
    elif op == 'shortcut+':               # Shortcut anlegen oder ändern (gleiche id = ändern, Platz bleibt)
        name, url = text(a, 'name', 60).strip(), text(a, 'url', 2000).strip()
        if not name:
            raise Ungueltig('name fehlt')
        if not re.fullmatch(r'https?://[^\s<>"]+', url):    # nur Webadressen – kein javascript: o. ä.
            raise Ungueltig('url muss mit http:// oder https:// beginnen')
        db.execute('INSERT INTO shortcuts (id, name, url) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, url = excluded.url',
                   (text(a, 'id', 64), name, url))
    elif op == 'shortcut-':
        db.execute('DELETE FROM shortcuts WHERE id = ?', (text(a, 'id', 64),))
    elif op == 'notizen':                 # ganzen Text ersetzen (letzte Änderung gewinnt)
        setze('notizen', text(a, 'text', 200_000))
    elif op == 'notizen-anhaengen':       # Übernahme alter Notizen eines Geräts: nichts überschreiben
        neu, alt = text(a, 'text', 200_000).strip(), wert('notizen')
        if neu and neu not in alt:
            setze('notizen', f'{alt.rstrip()}\n\n{neu}' if alt.strip() else neu)
    else:
        raise Ungueltig(f'unbekannte Änderung: {op!r}')


# ================= Updates aus dem GitHub-Repository =================
CODE = DATENBANK.parent / 'code'           # hier landen heruntergeladene Versionen: code/<commit>/src, code/<commit>/server
ENTPACKEN = {'filter': 'data'} if hasattr(tarfile, 'data_filter') else {}   # 'data' verhindert Pfade außerhalb des Ordners


def github(pfad, accept):
    """Das Repository ist öffentlich, ein Token ist nicht nötig (ohne Anmeldung erlaubt GitHub 60 Anfragen pro Stunde)."""
    anfrage = urllib.request.Request(f'{GITHUB_API}/repos/{UPDATE_REPO}/{pfad}', headers={
        'Accept': accept, 'User-Agent': 'Lokal-Intranet-Hub', 'X-GitHub-Api-Version': '2022-11-28'})
    return urllib.request.urlopen(anfrage, timeout=60)


def neuester_commit():
    """→ (Commit, Zeitpunkt). Die Liste mit nur einem Eintrag statt commits/<zweig>: ohne die geänderten Dateien"""
    with github(f'commits?sha={urllib.parse.quote(UPDATE_ZWEIG)}&per_page=1', 'application/vnd.github+json') as r:
        neuester = json.load(r)[0]
    sha, datum = neuester.get('sha', ''), neuester.get('commit', {}).get('committer', {}).get('date', '')
    if not re.fullmatch(r'[0-9a-f]{40}', sha):
        raise ValueError(f'unerwartete Antwort von GitHub: {sha[:60]!r}')
    return sha, datum


def herunterladen(sha):
    """Holt src/ und server/ dieses Commits nach code/<sha> und prüft, ob server.py fehlerfrei übersetzt."""
    ziel = CODE / sha
    if (ziel / 'server' / 'server.py').is_file() and (ziel / 'src' / 'index.html').is_file():
        return ziel                          # schon da (z. B. nach einem Neustart des Containers)
    neu = CODE / f'{sha}.neu'
    shutil.rmtree(neu, ignore_errors=True)
    neu.mkdir(parents=True)
    with github(f'tarball/{sha}', 'application/vnd.github+json') as r, tarfile.open(fileobj=r, mode='r|gz') as tar:
        for eintrag in tar:                  # im Archiv liegt alles unter <besitzer>-<repo>-<commit>/
            teile = eintrag.name.split('/', 1)
            if len(teile) < 2 or not teile[1].startswith(('src/', 'server/')):
                continue
            # Nur normale Dateien und Ordner ohne „..“ – schützt auch dort, wo Python den Filter 'data' noch nicht
            # kennt (z. B. Python 3.11.2 in Debian 12 / Raspberry Pi OS)
            if not (eintrag.isfile() or eintrag.isdir()) or '..' in teile[1].split('/'):
                continue
            eintrag.name = teile[1]
            tar.extract(eintrag, neu, **ENTPACKEN)
    if not (neu / 'src' / 'index.html').is_file():
        raise ValueError('src/index.html fehlt im Repository')
    compile((neu / 'server' / 'server.py').read_text(encoding='utf-8'), 'server.py', 'exec')   # Syntaxfehler → kein Update
    neu.rename(ziel)
    return ziel


update_stand = {'geprueft': None, 'neuester': None, 'fehler': None, 'laeuft': False}   # letzte Prüfung, für /api/version
START = time.time()


def auf_update_pruefen():
    global APP_DATUM
    sha, datum = neuester_commit()
    update_stand['neuester'] = sha
    if sha == APP_VERSION:
        APP_DATUM = APP_DATUM or datum       # z. B. Image von Hand gebaut: Zeitpunkt nachtragen
        return
    ziel = herunterladen(sha)
    for alt in CODE.iterdir():               # nur die neue Version behalten
        if alt != ziel:
            shutil.rmtree(alt, ignore_errors=True)
    print(f'Neue Version {sha[:7]} von GitHub geladen – Server startet neu', flush=True)
    umgebung = dict(os.environ, APP_VERSION=sha, APP_DATUM=datum, WEB_ORDNER=str(ziel / 'src'))
    with sperre:                             # keine Änderung darf gerade halb gespeichert sein
        db.close()
        os.execve(sys.executable, [sys.executable, '-u', str(ziel / 'server' / 'server.py')], umgebung)


# Wie oft nach Updates gesehen wird, stellt man in der Seite ein (Einstellungen) – gespeichert als Wert 'update_modus':
# 'minuten' = alle UPDATE_MINUTEN Minuten, 'taeglich' = einmal am Tag nachts um 3 Uhr, 'aus' = nur von Hand.
# Ohne gespeicherte Wahl gilt UPDATE_MINUTEN (0 = aus).
UPDATE_MODI = ('minuten', 'taeglich', 'aus')
UPDATE_TAEGLICH_UHR = 3
update_jetzt = threading.Event()             # „Aktuellste Version ziehen“ in den Einstellungen


def update_modus():
    with sperre:
        modus = wert('update_modus')
    return modus if modus in UPDATE_MODI else 'minuten' if UPDATE_MINUTEN > 0 else 'aus'


def naechste_pruefung(letzte):
    modus = update_modus()
    if modus == 'aus':
        return None
    if modus == 'taeglich':
        t = datetime.datetime.fromtimestamp(letzte, HEIMAT)
        ziel = t.replace(hour=UPDATE_TAEGLICH_UHR, minute=0, second=0, microsecond=0)
        return (ziel if ziel > t else ziel + datetime.timedelta(days=1)).timestamp()
    return letzte + (UPDATE_MINUTEN if UPDATE_MINUTEN > 0 else 15) * 60


def update_info():
    """Für /api/version und die Einstellungen"""
    naechste = naechste_pruefung(update_stand['geprueft'] or START) if UPDATE_REPO else None
    return {'aktiv': bool(UPDATE_REPO), 'modus': update_modus(), 'minuten': UPDATE_MINUTEN if UPDATE_MINUTEN > 0 else 15,
            'uhr': UPDATE_TAEGLICH_UHR, 'repo': UPDATE_REPO, **update_stand,
            'naechste': int(naechste) if naechste else None}


def update_warten():
    """Bis zur nächsten Prüfung warten. Alle 30 s nachsehen, ob der Modus geändert wurde; „jetzt prüfen“ weckt sofort."""
    while not update_jetzt.wait(30):
        naechste = naechste_pruefung(update_stand['geprueft'] or START)
        if naechste and time.time() >= naechste:
            return


def update_schleife():
    update_jetzt.wait(10)                    # erst einmal in Ruhe starten
    if update_modus() == 'aus' and not update_jetzt.is_set():
        update_warten()
    while True:
        update_jetzt.clear()
        update_stand['geprueft'], update_stand['fehler'], update_stand['laeuft'] = int(time.time()), None, True
        try:
            auf_update_pruefen()
        except urllib.error.HTTPError as e:
            hinweis = {403: ' – Anfrage-Limit erreicht, später erneut', 404: ' – Repository nicht gefunden oder nicht öffentlich',
                       429: ' – Anfrage-Limit erreicht, später erneut'}.get(e.code, '')
            update_stand['fehler'] = f'GitHub antwortet {e.code}{hinweis}'
        except Exception as e:
            update_stand['fehler'] = f'fehlgeschlagen: {e}'
        update_stand['laeuft'] = False
        if update_stand['fehler']:
            print(f'Update-Prüfung: {update_stand["fehler"]}', flush=True)
        update_warten()


# ================= Spotify: Anmeldung und Steuerung über den Server =================
# Spotify erlaubt die Anmeldung nur mit https:// oder http://127.0.0.1 als Rücksprung-Adresse. Deshalb meldet man sich
# einmal an, landet danach auf http://127.0.0.1:… (dort läuft nichts, der Browser zeigt eine Fehlerseite) und kopiert
# diese Adresse in die Seite. Der Server tauscht den Code darin gegen einen Zugang, merkt ihn sich in der Datenbank
# und reicht ab dann alle Befehle der Geräte an Spotify weiter – auch über http.
# user-library-read: die „Lieblingssongs“ (für Spotify keine Playlist, sondern die Bibliothek: GET /me/tracks)
SPOTIFY_RECHTE = ('user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative'
                  ' user-library-read')
sp = {'access': None, 'ablauf': 0.0, 'states': {}, 'cache': {}}   # Zugang im Speicher, offene Anmeldungen, kurzer Zwischenspeicher
sp_sperre = threading.Lock()


class SpotifyFehler(Exception):
    def __init__(self, status, text, grund=None):
        super().__init__(text)
        self.status, self.grund = status, grund

    def json(self):
        return {'error': {'status': self.status, 'message': str(self), 'reason': self.grund}}


def sp_eingerichtet():
    return bool(SPOTIFY_ID and SPOTIFY_SECRET)


def sp_refresh(neu=None, loeschen=False):
    """Den dauerhaften Zugang (Refresh-Token) aus der Datenbank lesen, speichern oder löschen."""
    with sperre:
        if loeschen:
            db.execute("DELETE FROM werte WHERE name = 'spotify_refresh'")
        elif neu:
            setze('spotify_refresh', neu)
        return wert('spotify_refresh')


def sp_token_anfrage(werte):
    kopf = {'Authorization': 'Basic ' + base64.b64encode(f'{SPOTIFY_ID}:{SPOTIFY_SECRET}'.encode()).decode(),
            'Content-Type': 'application/x-www-form-urlencoded'}
    anfrage = urllib.request.Request(f'{SPOTIFY_KONTEN}/api/token', urllib.parse.urlencode(werte).encode(), kopf)
    try:
        with urllib.request.urlopen(anfrage, timeout=20) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        try:
            d = json.loads(e.read() or b'{}')
        except ValueError:
            d = {}
        raise SpotifyFehler(e.code, d.get('error_description') or d.get('error') or f'Fehler {e.code}', d.get('error'))
    sp['access'], sp['ablauf'] = d['access_token'], time.time() + d.get('expires_in', 3600) - 60
    if d.get('refresh_token'):
        sp_refresh(neu=d['refresh_token'])
    return d


def sp_access():
    with sp_sperre:
        if sp['access'] and time.time() < sp['ablauf']:
            return sp['access']
        refresh = sp_refresh()
        if not refresh:
            raise SpotifyFehler(401, 'Nicht bei Spotify angemeldet', 'NICHT_ANGEMELDET')
        try:
            sp_token_anfrage({'grant_type': 'refresh_token', 'refresh_token': refresh})
        except SpotifyFehler as e:
            if e.status == 400:                  # Zugang abgelaufen oder in Spotify widerrufen
                sp_refresh(loeschen=True)
                raise SpotifyFehler(401, 'Spotify-Anmeldung abgelaufen – bitte neu anmelden', 'NICHT_ANGEMELDET')
            raise
        return sp['access']


def sp_anmelde_url():
    jetzt = time.time()
    sp['states'] = {s: t for s, t in sp['states'].items() if jetzt - t < 3600}   # eine Stunde gültig
    while len(sp['states']) >= 20:
        sp['states'].pop(next(iter(sp['states'])))
    state = secrets.token_urlsafe(16)
    sp['states'][state] = jetzt
    return f'{SPOTIFY_KONTEN}/authorize?' + urllib.parse.urlencode({
        'client_id': SPOTIFY_ID, 'response_type': 'code', 'redirect_uri': SPOTIFY_RUECKSPRUNG,
        'scope': SPOTIFY_RECHTE, 'state': state, 'show_dialog': 'true'})


def sp_status():
    angemeldet = bool(sp_refresh())
    return {'eingerichtet': sp_eingerichtet(), 'angemeldet': angemeldet, 'rueckSprung': SPOTIFY_RUECKSPRUNG,
            'anmeldeUrl': sp_anmelde_url() if sp_eingerichtet() and not angemeldet else None}


def sp_code_einloesen(adresse):
    abfrage = urllib.parse.parse_qs(urllib.parse.urlsplit(adresse.strip()).query)
    if 'error' in abfrage:
        raise SpotifyFehler(400, 'Anmeldung bei Spotify abgebrochen')
    code, state = (abfrage.get('code') or [''])[0], (abfrage.get('state') or [''])[0]
    if not code:
        raise SpotifyFehler(400, 'In der Adresse steht kein Code – bitte die ganze Adresse aus der Adresszeile kopieren')
    if sp['states'].pop(state, None) is None:
        raise SpotifyFehler(400, 'Diese Anmeldung ist veraltet – bitte noch einmal „Bei Spotify anmelden“ antippen')
    with sp_sperre:
        sp_token_anfrage({'grant_type': 'authorization_code', 'code': code, 'redirect_uri': SPOTIFY_RUECKSPRUNG})


def sp_abmelden():
    with sp_sperre:
        sp_refresh(loeschen=True)
        sp['access'], sp['ablauf'] = None, 0.0
        sp['cache'].clear()


# nur das eigene Konto, die Suche und Playlists/Alben lesen (Liste neben dem Player)
ERLAUBT = re.compile(r'/(me(/[\w/-]*)?|search|playlists/\w+(/items|/tracks)?|albums/\w+(/tracks)?)(\?[^#]*)?')


def sp_web(methode, pfad, body):
    """Einen Befehl an die Spotify Web API weiterreichen. Gleiche Abfragen mehrerer Geräte (z. B. „was läuft gerade?“
    alle 3 s) werden 2 Sekunden zwischengespeichert, damit Spotify nicht doppelt gefragt wird."""
    if not ERLAUBT.fullmatch(pfad) or '..' in pfad or (methode != 'GET' and not pfad.startswith(('/me/', '/me?'))):
        raise SpotifyFehler(403, 'Nicht erlaubt')    # Playlists und Alben nur lesen
    if methode == 'GET':
        treffer = sp['cache'].get(pfad)
        if treffer and time.time() - treffer[0] < 2:
            return treffer[1], treffer[2]
    else:
        sp['cache'].clear()
    for versuch in (1, 2):
        kopf = {'Authorization': f'Bearer {sp_access()}'}
        if body:
            kopf['Content-Type'] = 'application/json'
        anfrage = urllib.request.Request(f'{SPOTIFY_API}/v1{pfad}', method=methode, headers=kopf,
                                         data=None if methode == 'GET' else (body or b''))   # PUT/POST ohne Inhalt brauchen Länge 0
        try:
            with urllib.request.urlopen(anfrage, timeout=20) as r:
                status, inhalt = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, inhalt = e.code, e.read()
        if status == 401 and versuch == 1:       # Zugang gerade abgelaufen → erneuern und nochmal
            sp['access'] = None
            continue
        break
    if methode == 'GET' and status == 200:
        sp['cache'][pfad] = (time.time(), status, inhalt)
    return status, inhalt


# ================= Finanzen: das Depot aus Parqet (Parqet Connect API, nur lesen) =================
# Käufe, Verkäufe und Dividenden pflegt man in Parqet (Broker-Import oder von Hand). Der Server meldet sich einmal per
# OAuth 2 an (Authorization Code mit PKCE – ohne Client-Secret, nur mit der Client-ID einer eigenen Integration aus dem
# Parqet Developer Hub) und merkt sich den Refresh-Token in der Datenbank (Wert 'parqet'); der geht nie an den Browser.
# Danach holt er für alle Geräte zusammen Wert, Positionen und Verlauf der freigegebenen Portfolios (POST /performance) –
# je Zeitraum höchstens einmal in PARQET_SEK Sekunden.
# Rücksprung nach der Anmeldung: Am einfachsten auf diesen Server (http://<Adresse>/parqet/callback), dann geht alles von
# selbst. Ist dort nur eine andere Adresse erlaubt (z. B. http://127.0.0.1:…), zeigt der Browser danach eine Fehlerseite;
# deren Adresse kopiert man in die Seite (POST /api/parqet/code) – wie bei Spotify.
PARQET_RECHTE = 'portfolio:read'
PARQET_ZEITRAEUME = ('1d', '1w', '1m', '3m', 'ytd', '1y', '3y', '5y', 'max')
PARQET_SEK = 50                          # so lange gilt ein abgerufener Stand (je Zeitraum, für alle Geräte)
PORTFOLIOS_SEK = 600                     # so lange gilt die Liste der freigegebenen Portfolios
CLIENT_ID = re.compile(r'[A-Za-z0-9._~-]{8,100}')
# Parqet liegt hinter Cloudflare, das den Standard-User-Agent von Python (Python-urllib) mit 403 abweist (Fehler 1010)
PARQET_KOPF = {'User-Agent': 'intranet-server/1.0', 'Accept': 'application/json'}
ART_NAMEN = {'cash': 'Konto', 'custom': 'Eigene Anlage', 'insurance': 'Versicherung', 'p2p': 'P2P-Kredit',
             'real_estate': 'Immobilie', 'commodity': 'Rohstoff'}
pq = {'access': None, 'ablauf': 0.0, 'states': {}, 'cache': {}, 'portfolios': (0.0, None)}
pq_sperre = threading.Lock()             # Zugang und offene Anmeldungen
pq_abruf = threading.Lock()              # fragen mehrere Geräte gleichzeitig, geht nur eine Anfrage an Parqet


class ParqetFehler(Exception):
    def __init__(self, status, text):
        super().__init__(text)
        self.status = status


def pq_konfig():
    """{ client, rueckSprung, refresh, verbunden, fehler } – nur mit gehaltener sperre aufrufen"""
    try:
        k = json.loads(wert('parqet', '{}'))
    except ValueError:
        k = {}
    return k if isinstance(k, dict) else {}


def pq_speichern(k, melden=True):
    with sperre:
        setze('parqet', json.dumps(k))
        if melden:                           # alle Geräte holen den neuen Stand (verbunden ja/nein)
            setze('version', version() + 1)


def pq_vergessen():
    pq['access'], pq['ablauf'] = None, 0.0
    pq['cache'].clear()
    pq['portfolios'] = (0.0, None)


def pq_getrennt(k, fehler=''):
    """Verbindung beenden; Client-ID und Redirect-URL bleiben für das nächste Verbinden stehen."""
    pq_vergessen()
    pq_speichern({'client': k.get('client', ''), 'rueckSprung': k.get('rueckSprung', ''), 'verbunden': False, 'fehler': fehler})


def pq_antwort_lesen(e):
    try:
        d = json.loads(e.read() or b'{}')
    except ValueError:
        d = {}
    return d if isinstance(d, dict) else {}


def pq_fehlertext(d, status):
    """Grund aus einer Fehlerantwort: OAuth (error_description), Parqet (message) oder Cloudflare (title)"""
    for feld in ('error_description', 'error', 'message', 'title'):
        if isinstance(d.get(feld), str) and d[feld]:
            return f'Parqet antwortet {status}: {d[feld]}'
    return f'Parqet antwortet {status}'


def pq_token(werte):
    """Zugang holen (Code einlösen oder erneuern). Nur mit gehaltener pq_sperre aufrufen."""
    anfrage = urllib.request.Request(f'{PARQET}/oauth2/token', urllib.parse.urlencode(werte).encode(),
                                     {**PARQET_KOPF, 'Content-Type': 'application/x-www-form-urlencoded'})
    try:
        with urllib.request.urlopen(anfrage, timeout=20) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        d = pq_antwort_lesen(e)
        raise ParqetFehler(e.code, pq_fehlertext(d, e.code))
    if not isinstance(d, dict) or not d.get('access_token'):
        raise ParqetFehler(502, 'Parqet hat keinen Zugang geschickt')
    gueltig = float(d.get('expires_in') or 3600)
    pq['access'], pq['ablauf'] = d['access_token'], time.time() + max(gueltig * 0.9, gueltig - 60)   # etwas früher erneuern
    return d


def pq_anmelde_url(client, rueck):
    client, rueck = client.strip(), rueck.strip()
    if not CLIENT_ID.fullmatch(client):
        raise Ungueltig('Bitte die Client-ID der Integration aus dem Parqet Developer Hub eintragen')
    if not re.fullmatch(r'https?://[^\s<>"#]{3,300}', rueck):
        raise Ungueltig('Die Redirect-URL muss mit http:// oder https:// beginnen – genau so, wie sie im Developer Hub steht')
    jetzt = time.time()
    pruefer, state = secrets.token_urlsafe(48), secrets.token_urlsafe(16)   # PKCE: 64 zufällige Zeichen
    with pq_sperre:
        pq['states'] = {s: v for s, v in pq['states'].items() if jetzt - v['zeit'] < 3600}   # eine Stunde gültig
        while len(pq['states']) >= 20:
            pq['states'].pop(next(iter(pq['states'])))
        pq['states'][state] = {'zeit': jetzt, 'pruefer': pruefer, 'client': client, 'rueck': rueck}
    challenge = base64.urlsafe_b64encode(hashlib.sha256(pruefer.encode()).digest()).rstrip(b'=').decode()
    return f'{PARQET}/oauth2/authorize?' + urllib.parse.urlencode({
        'client_id': client, 'redirect_uri': rueck, 'response_type': 'code', 'scope': PARQET_RECHTE,
        'code_challenge': challenge, 'code_challenge_method': 'S256', 'state': state})


def pq_code_einloesen(abfrage):
    """abfrage: Parameter des Rücksprungs (code, state bzw. error) wie von urllib.parse.parse_qs"""
    eins = lambda name: (abfrage.get(name) or [''])[0]
    if eins('error'):
        grund = eins('error_description') or eins('error')
        raise ParqetFehler(400, 'Anmeldung bei Parqet abgebrochen' + ('' if grund == 'access_denied' else f' ({grund})'))
    code, state = eins('code'), eins('state')
    if not code:
        raise ParqetFehler(400, 'In der Adresse steht kein Code – bitte die ganze Adresse aus der Adresszeile kopieren')
    with pq_sperre:
        s = pq['states'].pop(state, None)
        if not s:
            raise ParqetFehler(400, 'Diese Anmeldung ist veraltet – bitte noch einmal „Mit Parqet verbinden“ antippen')
        d = pq_token({'grant_type': 'authorization_code', 'code': code, 'redirect_uri': s['rueck'],
                      'client_id': s['client'], 'code_verifier': s['pruefer']})
        pq['cache'].clear()
        pq['portfolios'] = (0.0, None)
    pq_speichern({'client': s['client'], 'rueckSprung': s['rueck'], 'refresh': d.get('refresh_token') or '',
                  'verbunden': True, 'fehler': ''})


def pq_access():
    with pq_sperre:
        if pq['access'] and time.time() < pq['ablauf']:
            return pq['access']
        with sperre:
            k = pq_konfig()
        if not k.get('verbunden'):
            raise ParqetFehler(401, 'Nicht mit Parqet verbunden')
        abgelaufen = 'Die Verbindung zu Parqet ist abgelaufen oder wurde in Parqet getrennt – bitte neu verbinden.'
        if not k.get('refresh'):
            pq_getrennt(k, abgelaufen)
            raise ParqetFehler(401, abgelaufen)
        try:
            d = pq_token({'grant_type': 'refresh_token', 'refresh_token': k['refresh'], 'client_id': k['client']})
        except ParqetFehler as e:
            if e.status in (400, 401):           # Refresh-Token ungültig: abgelaufen oder in Parqet widerrufen
                pq_getrennt(k, abgelaufen)
                raise ParqetFehler(401, abgelaufen)
            raise
        if d.get('refresh_token') and d['refresh_token'] != k['refresh']:   # Parqet hat einen neuen Refresh-Token geschickt
            pq_speichern({**k, 'refresh': d['refresh_token']}, melden=False)
        return pq['access']


def pq_api(methode, pfad, body=None):
    for versuch in (1, 2):
        kopf = {**PARQET_KOPF, 'Authorization': f'Bearer {pq_access()}'}
        if body is not None:
            kopf['Content-Type'] = 'application/json'
        anfrage = urllib.request.Request(PARQET + pfad, method=methode, headers=kopf,
                                         data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(anfrage, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 401 and versuch == 1:   # Zugang gerade abgelaufen → erneuern und nochmal
                with pq_sperre:
                    pq['access'] = None
                continue
            d = pq_antwort_lesen(e)
            if e.code == 403 and d.get('code') == 'account_unavailable':
                text = 'Parqet hat das Konto gerade gesperrt – die Verbindung bleibt bestehen, später geht es wieder.'
            elif e.code == 403 and d.get('code') == 'insufficient_permissions':
                text = 'Parqet verweigert den Zugriff – beim Verbinden die Portfolios freigeben (neu verbinden).'
            elif e.code == 429:
                text = 'Zu viele Anfragen an Parqet – gleich geht es weiter.'
            else:
                text = pq_fehlertext(d, e.code)
            raise ParqetFehler(e.code, text)


def pq_portfolios():
    zeit, liste = pq['portfolios']
    if liste is not None and time.time() - zeit < PORTFOLIOS_SEK:
        return liste
    d = pq_api('GET', '/portfolios')
    liste = [{'id': p['id'], 'name': p.get('name') or 'Portfolio'} for p in d.get('items') or [] if p.get('id')][:25]
    pq['portfolios'] = (time.time(), liste)
    return liste


def zahl(quelle, *pfad):
    """Zahl tief in einem Objekt, sonst None: zahl(d, 'valuation', 'atIntervalEnd')"""
    for schluessel in pfad:
        quelle = quelle.get(schluessel) if isinstance(quelle, dict) else None
    return quelle if isinstance(quelle, (int, float)) and not isinstance(quelle, bool) else None


def zeitpunkt(text):
    """ISO-Zeitpunkt von Parqet (2025-11-17T09:33:39.892Z) → Sekunden seit 1970, sonst None"""
    try:
        return datetime.datetime.fromisoformat(str(text).replace('Z', '+00:00')).timestamp()
    except ValueError:
        return None


def pq_aufbereiten(d, portfolios):
    """Antwort von POST /performance auf das kürzen, was die Seite braucht. Beträge in Euro (currency: EUR);
    Prozentwerte (ttwror, xirr, Performance im Verlauf) so, wie Parqet sie schickt."""
    namen = {p['id']: p['name'] for p in portfolios}
    perf = d.get('performance') or {}
    summe = {'wertStart': zahl(perf, 'valuation', 'atIntervalStart'), 'wertEnde': zahl(perf, 'valuation', 'atIntervalEnd'),
             'kursgewinn': zahl(perf, 'unrealizedGains', 'inInterval', 'gainGross'),
             'realisiert': zahl(perf, 'realizedGains', 'inInterval', 'gainGross'),
             'dividenden': zahl(perf, 'dividends', 'inInterval', 'gainGross'),
             'dividendenNetto': zahl(perf, 'dividends', 'inInterval', 'gainNet'),
             'gebuehren': zahl(perf, 'fees', 'inInterval', 'fees'), 'steuern': zahl(perf, 'taxes', 'inInterval', 'taxes'),
             'ttwror': zahl(perf, 'kpis', 'inInterval', 'ttwror'), 'xirr': zahl(perf, 'kpis', 'inInterval', 'xirr')}
    verlauf = []
    for c in d.get('charts') or []:
        t, w = zeitpunkt((c or {}).get('date')), zahl(c, 'values', 'history')
        if t is not None and w is not None:
            verlauf.append([t, w, zahl(c, 'values', 'capitalHistory'), zahl(c, 'values', 'perfHistory')])
    verlauf.sort(key=lambda p: p[0])
    positionen = []
    for h in d.get('holdings') or []:
        pos, asset, quote = h.get('position') or {}, h.get('asset') or {}, h.get('quote') or {}
        if pos.get('isSold') or not zahl(pos, 'shares'):
            continue                             # verkauft: steht nicht mehr im Depot
        art = asset.get('type') or ''
        positionen.append({
            'id': str(h.get('id') or ''), 'art': art,
            'name': h.get('nickname') or asset.get('name') or ART_NAMEN.get(art, 'Position'),
            'kennung': asset.get('isin') or asset.get('symbol') or '',
            'portfolio': namen.get(str(h.get('subAccount') or '').split('::')[0], ''),
            'stueck': zahl(pos, 'shares'), 'kaufKurs': zahl(pos, 'purchasePrice'), 'kaufWert': zahl(pos, 'purchaseValue'),
            'kurs': zahl(quote, 'price') if zahl(quote, 'price') is not None else zahl(pos, 'currentPrice'),
            'waehrung': quote.get('currency') if zahl(quote, 'price') is not None and quote.get('currency') else 'EUR',
            'kursZeit': zeitpunkt(quote.get('datetime')), 'startKurs': zahl(h, 'startQuote', 'price'),
            'wert': zahl(pos, 'currentValue')})
    positionen.sort(key=lambda p: -(p['wert'] or 0))
    return {'stand': time.time(), 'portfolios': [p['name'] for p in portfolios], 'summe': summe, 'verlauf': verlauf,
            'positionen': positionen}


def pq_depot(zeitraum):
    with pq_abruf:
        alt = pq['cache'].get(zeitraum)
        if alt and time.time() - alt[0] < PARQET_SEK:
            return alt[1]
        portfolios = pq_portfolios()
        if portfolios:
            neu = pq_aufbereiten(pq_api('POST', '/performance', {
                'portfolioIds': [p['id'] for p in portfolios], 'interval': {'type': 'relative', 'value': zeitraum},
                'currency': 'EUR'}), portfolios)
        else:
            neu = {'stand': time.time(), 'portfolios': [], 'summe': None, 'verlauf': [], 'positionen': []}
        pq['cache'][zeitraum] = (time.time(), neu)
        return neu


# ================= Google Kalender: Termine über die geheime iCal-Adresse (nur lesen) =================
# Google bietet für jeden Kalender eine „geheime Adresse im iCal-Format“. Damit holt der Server die Termine ohne
# Anmeldung bei Google. Die Adressen liegen in der Datenbank (Wert 'google_kalender') und gehen nie an den Browser –
# wer sie kennt, kann den Kalender lesen. Abgerufen wird höchstens jede Minute, für alle Geräte zusammen.
# Wiederholungen werden selbst ausgerechnet (FREQ DAILY/WEEKLY/MONTHLY/YEARLY mit INTERVAL, COUNT, UNTIL, BYDAY,
# BYMONTHDAY und BYMONTH – das, was Google beim Anlegen erzeugt), samt Ausnahmen (EXDATE) und einzeln geänderten Terminen.
GOOGLE_SEK = 60                          # so lange gilt ein abgerufener Kalender
ICAL_MAX = 20_000_000                    # Bytes je Kalender
ical_cache, ical_sperre = {}, threading.Lock()   # adresse → (Abrufzeit, { name, termine })
WOCHENTAGE = {'MO': 0, 'TU': 1, 'WE': 2, 'TH': 3, 'FR': 4, 'SA': 5, 'SU': 6}


def zone(name):
    try:
        return zoneinfo.ZoneInfo(name)
    except (zoneinfo.ZoneInfoNotFoundError, ValueError):
        return None


HEIMAT = zone(os.environ.get('ZEITZONE') or 'Europe/Berlin')   # in dieser Zeitzone werden die Uhrzeiten angezeigt


def umrechnen(t, von, nach):
    """Uhrzeit t (ohne Zeitzone, gilt in von) in die Zeitzone nach umrechnen. None = ganztägig bzw. unbekannt → unverändert."""
    if von is None or nach is None or von is nach:
        return t
    return t.replace(tzinfo=von).astimezone(nach).replace(tzinfo=None)


def ical_feld(zeile):
    """'DTSTART;TZID=Europe/Berlin:20261028T090000' → ('DTSTART', {'TZID': 'Europe/Berlin'}, '20261028T090000')"""
    in_klammer = False
    for i, c in enumerate(zeile):
        if c == '"':
            in_klammer = not in_klammer
        elif c == ':' and not in_klammer:
            break
    else:
        return None
    name, *teile = zeile[:i].split(';')
    params = {}
    for p in teile:
        k, _, v = p.partition('=')
        params[k.upper()] = v.strip('"')
    return name.upper(), params, zeile[i + 1:]


def ical_text(w):
    return re.sub(r'\\([\\;,nN])', lambda m: '\n' if m.group(1) in 'nN' else m.group(1), w).strip()


def ical_zeit(w, params):
    """→ (Uhrzeit ohne Zeitzone, Zeitzone oder None, ganztägig?)"""
    w = w.strip()
    if params.get('VALUE') == 'DATE' or len(w) == 8:
        return datetime.datetime.strptime(w[:8], '%Y%m%d'), None, True
    t = datetime.datetime.strptime(w[:15], '%Y%m%dT%H%M%S')
    if w.endswith('Z'):
        return t, datetime.timezone.utc, False
    return t, zone(params['TZID']) if params.get('TZID') else None, False


def ical_dauer(w):
    """'P1D', 'PT1H30M', 'P2W' → timedelta"""
    m = re.fullmatch(r'([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?', w.strip())
    if not m:
        return None
    w_, d, h, mi, s = (int(x or 0) for x in m.groups()[1:])
    return (-1 if m.group(1) == '-' else 1) * datetime.timedelta(weeks=w_, days=d, hours=h, minutes=mi, seconds=s)


def ical_lesen(inhalt):
    """iCal-Text → (Name des Kalenders, [Termin]) – Termin: dict mit start, tz, ganz, dauer, text, uid, regel, aus, rid"""
    zeilen = []
    for z in inhalt.replace('\r\n', '\n').replace('\r', '\n').split('\n'):
        if z[:1] in (' ', '\t') and zeilen:
            zeilen[-1] += z[1:]              # umgebrochene Zeile fortsetzen
        elif z:
            zeilen.append(z)
    name, termine, t, tiefe = '', [], None, 0   # t = Termin, der gerade gelesen wird; tiefe = Blöcke darin (z. B. VALARM)
    for z in zeilen:
        feld = ical_feld(z)
        if not feld:
            continue
        k, params, w = feld
        if t is None:
            if k == 'BEGIN' and w.upper() == 'VEVENT':
                t, tiefe = {'aus': set(), 'text': ''}, 0
            elif k == 'X-WR-CALNAME':
                name = ical_text(w)
            continue
        if k == 'BEGIN':
            tiefe += 1
        elif k == 'END':
            if tiefe:
                tiefe -= 1
            else:                            # END:VEVENT
                if 'start' in t and not t.get('kaputt'):
                    termine.append(t)        # abgesagte auch: sie verdecken die Wiederholung, die sie ersetzen
                t = None
        elif tiefe:
            continue                         # z. B. Erinnerungen (VALARM) im Termin
        else:
            try:
                if k == 'DTSTART':
                    t['start'], t['tz'], t['ganz'] = ical_zeit(w, params)
                elif k == 'DTEND':
                    t['ende'] = ical_zeit(w, params)
                elif k == 'DURATION':
                    t['dauer'] = ical_dauer(w)
                elif k == 'SUMMARY':
                    t['text'] = ical_text(w)
                elif k == 'UID':
                    t['uid'] = w.strip()
                elif k == 'STATUS':
                    t['status'] = w.strip().upper()
                elif k == 'RRULE':
                    t['regel'] = w.strip()
                elif k == 'EXDATE':
                    for x in w.split(','):
                        t['aus'].add(ical_zeit(x, params))
                elif k == 'RECURRENCE-ID':
                    t['rid'] = ical_zeit(w, params)
            except ValueError:
                t['kaputt'] = True           # unlesbarer Termin → weglassen, der Rest des Kalenders bleibt
    for t in termine:                        # Dauer aus dem Ende; ohne Ende: ganztägig 1 Tag, sonst 0
        if t.get('dauer') is None:
            if 'ende' in t:
                e, e_tz, _ = t.pop('ende')
                t['dauer'] = max(datetime.timedelta(0), umrechnen(e, e_tz, t['tz']) - t['start'])
            else:
                t['dauer'] = datetime.timedelta(days=1) if t['ganz'] else datetime.timedelta(0)
        t['aus'] = {umrechnen(x, x_tz, t['tz']) for x, x_tz, _ in t['aus']}
    return name, termine


def tage_im_monat(j, m, nr, wochentag):
    """nr. Wochentag im Monat (1 = erster, -1 = letzter, 0 = alle)"""
    alle = [datetime.date(j, m, d) for d in range(1, calendar.monthrange(j, m)[1] + 1) if datetime.date(j, m, d).weekday() == wochentag]
    if not nr:
        return alle
    return [alle[nr - 1 if nr > 0 else nr]] if -len(alle) <= nr <= len(alle) else []


def monatstag(j, m, nr):
    letzter = calendar.monthrange(j, m)[1]
    tag = nr if nr > 0 else letzter + 1 + nr
    return [datetime.date(j, m, tag)] if 1 <= tag <= letzter else []


def wiederholungen(start, tz, regel, bis):
    """Beginn aller Wiederholungen eines Termins bis einschließlich bis (Uhrzeit wie start, in dessen Zeitzone)."""
    r = dict(p.split('=', 1) for p in regel.upper().split(';') if '=' in p)
    freq, n = r.get('FREQ'), max(1, int(r.get('INTERVAL') or 1))
    anzahl = int(r['COUNT']) if r.get('COUNT') else None
    ende = None
    if r.get('UNTIL'):
        u, u_tz, ganz = ical_zeit(r['UNTIL'], {})
        ende = datetime.datetime.combine(u.date(), datetime.time.max) if ganz else umrechnen(u, u_tz, tz)
    tage = [(int(m.group(1) or 0), WOCHENTAGE[m.group(2)]) for m in re.finditer(r'([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)', r.get('BYDAY', ''))]
    monatstage = [int(x) for x in r.get('BYMONTHDAY', '').split(',') if x.lstrip('-').isdigit()]
    monate = [int(x) for x in r.get('BYMONTH', '').split(',') if x.isdigit()]
    if freq not in ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'):
        yield start
        return

    def im_monat(j, m):
        if tage:
            return [d for nr, wt in tage for d in tage_im_monat(j, m, nr, wt)]
        return [d for nr in (monatstage or [start.day]) for d in monatstag(j, m, nr)]

    gezaehlt, s = 0, start.date()
    for p in itertools.count():
        if freq == 'DAILY':
            erster = s + datetime.timedelta(days=p * n)
            kandidaten = [erster]
        elif freq == 'WEEKLY':
            erster = s - datetime.timedelta(days=s.weekday()) + datetime.timedelta(weeks=p * n)
            kandidaten = [erster + datetime.timedelta(days=wt) for wt in sorted({wt for _, wt in tage} or {s.weekday()})]
        elif freq == 'MONTHLY':
            j, m = divmod(s.year * 12 + s.month - 1 + p * n, 12)
            erster = datetime.date(j, m + 1, 1)
            kandidaten = im_monat(j, m + 1)
        else:
            j = s.year + p * n
            erster = datetime.date(j, 1, 1)
            kandidaten = [d for m in (monate or [s.month]) for d in im_monat(j, m)]
        if erster > bis.date():
            return
        for d in sorted(set(kandidaten)):
            if (monate and d.month not in monate) or (freq == 'DAILY' and tage and d.weekday() not in {wt for _, wt in tage}):
                continue
            t = datetime.datetime.combine(d, start.time())
            if t < start:
                continue
            if (ende and t > ende) or t > bis:
                return
            yield t
            gezaehlt += 1
            if anzahl and gezaehlt >= anzahl:
                return


def kalender_holen(adresse):
    """iCal-Datei laden und lesen (1 Minute zwischengespeichert). → { name, termine } oder { fehler }"""
    with ical_sperre:
        alt = ical_cache.get(adresse)
    if alt and time.time() - alt[0] < GOOGLE_SEK:
        return alt[1]
    try:
        anfrage = urllib.request.Request(adresse, headers={'User-Agent': 'Lokal-Intranet-Hub'})
        with urllib.request.urlopen(anfrage, timeout=20) as r:
            inhalt = r.read(ICAL_MAX + 1)
        if len(inhalt) > ICAL_MAX:
            raise ValueError('Kalender zu groß')
        inhalt = inhalt.decode('utf-8', 'replace')
        if 'BEGIN:VCALENDAR' not in inhalt[:2000]:
            raise ValueError('das ist keine iCal-Adresse')
        name, termine = ical_lesen(inhalt)
        neu = {'name': name, 'termine': termine}
    except urllib.error.HTTPError as e:
        neu = {'fehler': 'Adresse ungültig oder zurückgesetzt' if e.code in (401, 403, 404) else f'Google antwortet {e.code}'}
    except (OSError, ValueError) as e:
        neu = {'fehler': f'nicht abrufbar ({e})'}
    if 'fehler' in neu and alt and 'fehler' not in alt[1]:
        return alt[1]                        # lieber den letzten bekannten Stand zeigen
    with ical_sperre:
        ical_cache[adresse] = (time.time(), neu)
    return neu


def termine_zwischen(termine, von, bis):
    """Termine eines Kalenders → { 'JJJJ-MM-TT': [{ zeit, text, von?, bis? }] } für die Tage von … bis (date).
    zeit = Beginn (nur am ersten Tag, leer bei ganztägigen); von/bis = Teil des Termins an diesem Tag ('00:00' … '24:00')
    für die Tagesansicht – fehlen bei ganztägigen Terminen."""
    serien = {t.get('uid'): t['tz'] for t in termine if t.get('regel') and not t.get('rid')}
    # einzeln geänderte oder abgesagte Wiederholungen: (uid, Beginn in der Zeitzone der Serie)
    geaendert = {(t['uid'], umrechnen(*t['rid'][:2], serien.get(t['uid']))) for t in termine if t.get('rid') and t.get('uid')}
    bis_dt = datetime.datetime.combine(bis, datetime.time.max) + datetime.timedelta(days=1)   # Spielraum für Zeitzonen
    tage = {}
    for t in termine:
        if t.get('status') == 'CANCELLED':
            continue
        if t.get('regel') and not t.get('rid'):
            try:
                beginne = [b for b in wiederholungen(t['start'], t['tz'], t['regel'], bis_dt)
                           if b not in t['aus'] and (t.get('uid'), b) not in geaendert]
            except (ValueError, KeyError, IndexError):
                continue                     # Regel nicht verstanden → Termin weglassen
        else:
            beginne = [t['start']]
        for b in beginne:
            if b + t['dauer'] < datetime.datetime.combine(von, datetime.time.min) - datetime.timedelta(days=1):
                continue                     # endet lange vor dem Zeitraum
            anfang, schluss = umrechnen(b, t['tz'], HEIMAT), umrechnen(b + t['dauer'], t['tz'], HEIMAT)
            letzter = (schluss - datetime.timedelta(microseconds=1)).date() if schluss > anfang else anfang.date()
            tag = max(anfang.date(), von)
            while tag <= min(letzter, bis, anfang.date() + datetime.timedelta(days=62)):
                zeit = '' if t['ganz'] or tag != anfang.date() else anfang.strftime('%H:%M')
                eintrag = {'zeit': zeit, 'text': t['text'] or '(ohne Titel)'}
                if not t['ganz']:
                    eintrag['von'] = anfang.strftime('%H:%M') if tag == anfang.date() else '00:00'
                    eintrag['bis'] = schluss.strftime('%H:%M') if schluss.date() == tag else '24:00' if schluss > anfang else eintrag['von']
                tage.setdefault(tag.isoformat(), []).append(eintrag)
                tag += datetime.timedelta(days=1)
    return tage


def google_liste():
    with sperre:
        try:
            liste = json.loads(wert('google_kalender', '[]'))
        except ValueError:
            liste = []
    return liste if isinstance(liste, list) else []


def google_speichern(liste):
    with sperre:
        setze('google_kalender', json.dumps(liste, ensure_ascii=False))


def google_termine(von, bis):
    """→ { kalender: [{ id, name, fehler }], termine: { 'JJJJ-MM-TT': [{ zeit, text, von?, bis? }] } } – ohne die Adressen"""
    liste = google_liste()
    with ThreadPoolExecutor(4) as pool:
        geholt = list(pool.map(lambda k: kalender_holen(k['adresse']), liste))
    kalender, termine = [], {}
    for k, g in zip(liste, geholt):
        kalender.append({'id': k['id'], 'name': g.get('name') or k.get('name') or 'Google Kalender', 'fehler': g.get('fehler')})
        if 'fehler' not in g:
            for tag, eintraege in termine_zwischen(g['termine'], von, bis).items():
                termine.setdefault(tag, []).extend(eintraege)
    return {'kalender': kalender, 'termine': termine}


def google_hinzufuegen(adresse):
    adresse = re.sub(r'^webcals?://', 'https://', adresse.strip(), flags=re.I)
    if not re.fullmatch(r'https://[^\s]{10,2000}', adresse):
        raise Ungueltig('Bitte die vollständige Adresse einfügen (beginnt mit https://)')
    liste = google_liste()
    if any(k['adresse'] == adresse for k in liste):
        raise Ungueltig('Dieser Kalender ist schon verbunden')
    with ical_sperre:
        ical_cache.pop(adresse, None)
    g = kalender_holen(adresse)
    if 'fehler' in g:
        raise Ungueltig(f'Kalender {g["fehler"]}')
    liste.append({'id': secrets.token_hex(6), 'adresse': adresse, 'name': g['name']})
    google_speichern(liste)


# ================= Anker Solix: die Solarbank über die Anker-Cloud (nur lesen) =================
# Anker hat keine offizielle Schnittstelle. Der Server stellt dieselben Anfragen wie die Anker-App – nachgebaut nach der
# Bibliothek anker-solix-api (github.com/thomluther/anker-solix-api). Ändert Anker daran etwas, kann das hier ausfallen.
# Verbunden wird einmal mit E-Mail und Passwort des Anker-Kontos (Seite Solar). Das Passwort geht wie in der App
# verschlüsselt an Anker: Ein eigenes Schlüsselpaar (ECDH, Kurve P-256) ergibt mit dem öffentlichen Schlüssel von Anker
# einen gemeinsamen Schlüssel, damit wird es mit AES-256-CBC verschlüsselt. In der Datenbank (Wert 'anker') liegen nur
# dieses verschlüsselte Passwort und der eigene öffentliche Schlüssel – der private wird sofort verworfen. Damit meldet sich
# der Server von selbst neu an, wenn Anker den Zugang ablaufen lässt; das Passwort lässt sich daraus aber nicht
# zurückrechnen (entschlüsseln kann es nur Anker). Seit der App-Version 3.10 (Juli 2025) darf dasselbe Konto gleichzeitig
# in der App und hier angemeldet sein.
# Abgerufen wird für alle Geräte zusammen: die Werte von jetzt höchstens alle ANKER_SEK Sekunden, Tagesverlauf und die
# letzten 7 Tage höchstens alle ANKER_ENERGIE_SEK Sekunden.
ANKER_SERVER = {'eu': 'https://ankerpower-api-eu.anker.com', 'com': 'https://ankerpower-api.anker.com'}
ANKER_EU = set('DE AT CH BE NL LU FR IT ES PT IE DK SE NO FI IS LI PL CZ SK HU SI HR RO BG EL GR CY MT EE LV LT UK GB BA ME '
               'MD MK GE AL RS TR UA XK AM BY AZ IL'.split())   # diese Länder laufen über den Server in Europa
ANKER_LAENDER = re.compile(r'[A-Z]{2}')
ANKER_SCHLUESSEL = bytes.fromhex('04c5c00c4f8d1197cc7c3167c52bf7acb054d722f0ef08dcd7e0883236e0d72a38'
                                 '68d9750cb47fa4619248f3d83f0f662671dadc6e2d31c2f41db0161651c7c076')   # öffentlicher Schlüssel von Anker
ANKER_KOPF = {'User-Agent': 'intranet-server/1.0', 'Content-Type': 'application/json', 'Accept': 'application/json',
              'Model-Type': 'DESKTOP', 'App-Name': 'anker_power', 'Os-Type': 'android'}
ANKER_SEK = 50                           # so lange gelten die Werte von jetzt (für alle Geräte)
ANKER_ENERGIE_SEK = 300                  # so lange gelten Tagesverlauf und die letzten 7 Tage
ANKER_ANLAGEN_SEK = 600                  # so lange gilt die Liste der Anlagen im Konto
ANKER_TAG_SEK = 3600                     # ein vergangener Tag (api/anker/tag) gilt so lange, dann wird er neu geholt
ANKER_TAGE_ZURUECK = 400                 # so viele Tage zurück lässt sich der Verlauf abrufen
ANKER_PAUSE_SEK = 300                    # nach einer misslungenen Anmeldung so lange nicht von selbst neu versuchen
ANKER_MODELLE = {'A17C0': 'Solarbank E1600', 'A17C1': 'Solarbank 2 E1600 Pro', 'A17C2': 'Solarbank 2 E1600 AC',
                 'A17C3': 'Solarbank 2 E1600 Plus', 'A17C5': 'Solarbank 3 E2700 Pro', 'AE103': 'Solarbank 4 E5000 Pro',
                 'A17E2': 'Solarbank Max AC', 'AE111': 'Solarbank Max', 'A17X7': 'Anker Smart Meter',
                 'SHEM3': 'Shelly 3EM', 'SHEMP3': 'Shelly Pro 3EM'}
ANKER_MELDUNGEN = {
    26108: 'E-Mail oder Passwort falsch.', 26156: 'E-Mail oder Passwort falsch.',
    26052: 'Anker verlangt einen Bestätigungscode – einmal in der Anker-App ab- und wieder anmelden, dann hier nochmal verbinden.',
    26070: 'Anker lehnt den Schlüssel der Anmeldung ab.',
    100053: 'Zu viele Anmeldeversuche – Anker lässt erst in 24 Stunden wieder eine Anmeldung zu.',
    21105: 'Anker ist gerade ausgelastet – gleich geht es weiter.',
    26084: 'Anker hat den Zugang beendet.',
    160003: 'Das Konto hat keine Berechtigung für diese Anlage.'}
ANKER_NEU_ANMELDEN = (401, 403, 26084)   # Zugang abgelaufen → einmal neu anmelden
ANKER_ABGELEHNT = (26108, 26156, 26052, 26070)   # Anmeldung abgelehnt (z. B. Passwort geändert) → Verbindung trennen
ak = {'token': None, 'gtoken': None, 'ablauf': 0.0, 'angemeldet': 0.0, 'pause': (0.0, ''), 'anlagen': (0.0, None),
      'stand': None, 'energie': {}, 'tage': {}}
ak_abruf = threading.Lock()              # immer nur eine Anfrage an Anker; auch Verbinden und Trennen warten darauf


class AnkerFehler(Exception):
    def __init__(self, status, text):
        super().__init__(text)
        self.status = status                 # HTTP-Status oder Fehlernummer von Anker


# --- Verschlüsselung des Passworts mit der Standardbibliothek: Python hat weder ECDH noch AES eingebaut, und ein
#     Zusatzpaket käme mit den automatischen Updates nicht auf die Rechner (die tauschen nur src/ und server/ aus).
#     Gebraucht wird beides nur beim Verbinden, für ein einziges, kurzes Passwort. ---
EC_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff   # Kurve P-256 (secp256r1)
EC_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551
EC_G = (0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296,
        0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5)


def ec_plus(a, b):
    """Zwei Punkte der Kurve addieren (None = Punkt im Unendlichen)"""
    if a is None or b is None:
        return a or b
    (x1, y1), (x2, y2) = a, b
    if x1 == x2 and (y1 + y2) % EC_P == 0:
        return None
    m = (3 * x1 * x1 - 3) * pow(2 * y1, -1, EC_P) if a == b else (y2 - y1) * pow(x2 - x1, -1, EC_P)
    x3 = (m * m - x1 - x2) % EC_P
    return x3, (m * (x1 - x3) - y1) % EC_P


def ec_mal(k, punkt):
    ergebnis = None
    while k:
        if k & 1:
            ergebnis = ec_plus(ergebnis, punkt)
        punkt, k = ec_plus(punkt, punkt), k >> 1
    return ergebnis


def _aes_sbox():
    sbox, p, q = [0x63] * 256, 1, 1
    dreh = lambda v, n: ((v << n) | (v >> (8 - n))) & 0xff
    while True:
        p = (p ^ (p << 1) ^ (0x1b if p & 0x80 else 0)) & 0xff        # p · 3
        q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff              # q / 3
        if q & 0x80:
            q ^= 0x09
        sbox[p] = q ^ dreh(q, 1) ^ dreh(q, 2) ^ dreh(q, 3) ^ dreh(q, 4) ^ 0x63
        if p == 1:
            return sbox


AES_SBOX = _aes_sbox()
aes_mal2 = lambda b: ((b << 1) ^ (0x1b if b & 0x80 else 0)) & 0xff


def aes256_cbc(schluessel, iv, daten):
    """AES-256-CBC mit PKCS#7-Auffüllung, nur verschlüsseln"""
    w = [list(schluessel[i:i + 4]) for i in range(0, 32, 4)]
    rcon = 1
    for i in range(8, 60):                   # Rundenschlüssel
        t = w[i - 1]
        if i % 8 == 0:
            t = [AES_SBOX[b] for b in t[1:] + t[:1]]
            t[0] ^= rcon
            rcon = aes_mal2(rcon)
        elif i % 8 == 4:
            t = [AES_SBOX[b] for b in t]
        w.append([a ^ b for a, b in zip(w[i - 8], t)])
    runden = [sum(w[4 * r:4 * r + 4], []) for r in range(15)]
    n = 16 - len(daten) % 16
    daten, vorher, aus = daten + bytes([n]) * n, iv, b''
    for start in range(0, len(daten), 16):
        s = [a ^ b ^ k for a, b, k in zip(daten[start:start + 16], vorher, runden[0])]
        for r in range(1, 15):
            s = [AES_SBOX[b] for b in s]
            s = [s[(i + 4 * (i % 4)) % 16] for i in range(16)]   # Zeilen verschieben
            if r < 14:                       # Spalten mischen
                neu = []
                for c in range(0, 16, 4):
                    a0, a1, a2, a3 = s[c:c + 4]
                    b0, b1, b2, b3 = map(aes_mal2, (a0, a1, a2, a3))
                    neu += [b0 ^ a1 ^ b1 ^ a2 ^ a3, a0 ^ b1 ^ a2 ^ b2 ^ a3, a0 ^ a1 ^ b2 ^ a3 ^ b3, a0 ^ b0 ^ a1 ^ a2 ^ b3]
                s = neu
            s = [a ^ k for a, k in zip(s, runden[r])]
        vorher = bytes(s)
        aus += vorher
    return aus


def ak_passwort_verschluesseln(passwort, geheim=None):
    """→ (eigener öffentlicher Schlüssel als Hex, verschlüsseltes Passwort als Base64) – so, wie Anker es erwartet"""
    geheim = geheim or secrets.randbelow(EC_N - 1) + 1
    x, y = ec_mal(geheim, EC_G)
    anker = (int.from_bytes(ANKER_SCHLUESSEL[1:33], 'big'), int.from_bytes(ANKER_SCHLUESSEL[33:], 'big'))
    gemeinsam = ec_mal(geheim, anker)[0].to_bytes(32, 'big')
    eigen = (b'\x04' + x.to_bytes(32, 'big') + y.to_bytes(32, 'big')).hex()
    return eigen, base64.b64encode(aes256_cbc(gemeinsam, gemeinsam[:16], passwort.encode())).decode()


# --- Verbindung ---
def ak_konfig():
    """{ email, land, schluessel, passwort, token, gtoken, ablauf, verbunden, fehler } – nur mit gehaltener sperre aufrufen"""
    try:
        k = json.loads(wert('anker', '{}'))
    except ValueError:
        k = {}
    return k if isinstance(k, dict) else {}


def ak_speichern(k, melden=True):
    with sperre:
        setze('anker', json.dumps(k))
        if melden:                           # alle Geräte holen den neuen Stand (verbunden ja/nein)
            setze('version', version() + 1)


def ak_vergessen():
    ak.update(token=None, gtoken=None, ablauf=0.0, angemeldet=0.0, pause=(0.0, ''), anlagen=(0.0, None), stand=None)
    ak['energie'].clear()
    ak['tage'].clear()


def ak_getrennt(k, fehler=''):
    """Verbindung beenden; Zugang und verschlüsseltes Passwort werden gelöscht, E-Mail und Land bleiben stehen."""
    ak_vergessen()
    ak_speichern({'email': k.get('email', ''), 'land': k.get('land', 'DE'), 'verbunden': False, 'fehler': fehler})


def ak_zeitzone():
    """→ ('GMT+01:00', Versatz in Millisekunden) für die Zeitzone ZEITZONE"""
    minuten = int(datetime.datetime.now(HEIMAT).utcoffset().total_seconds() // 60)
    return f'GMT{"+" if minuten >= 0 else "-"}{abs(minuten) // 60:02d}:{abs(minuten) % 60:02d}', minuten * 60_000


def ak_post(k, pfad, body, mit_zugang=True):
    land = k.get('land') or 'DE'
    kopf = {**ANKER_KOPF, 'Country': land, 'Timezone': ak_zeitzone()[0]}
    if mit_zugang:
        kopf.update({'X-Auth-Token': ak['token'] or '', 'Gtoken': ak['gtoken'] or ''})
    basis = ANKER_API or ANKER_SERVER['eu' if land in ANKER_EU else 'com']
    anfrage = urllib.request.Request(f'{basis}/{pfad}', json.dumps(body).encode(), kopf)
    try:
        with urllib.request.urlopen(anfrage, timeout=30) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        d = pq_antwort_lesen(e)
        text = ('Anker hat den Zugang abgelehnt.' if e.code in (401, 403) else
                'Zu viele Anfragen an Anker – gleich geht es weiter.' if e.code == 429 else
                f'Anker antwortet {e.code}' + (f': {d["msg"]}' if isinstance(d.get('msg'), str) and d['msg'] else ''))
        raise AnkerFehler(e.code, text)
    if not isinstance(d, dict):
        raise AnkerFehler(502, 'Unerwartete Antwort von Anker')
    try:
        code = int(d.get('code') or 0)
    except (TypeError, ValueError):
        code = 0
    if code:
        raise AnkerFehler(code, ANKER_MELDUNGEN.get(code) or f'Anker meldet Fehler {code}: {d.get("msg") or "ohne Text"}')
    return d.get('data') if isinstance(d.get('data'), dict) else {}


def ak_anmelden(k):
    """Neuen Zugang holen (mit dem verschlüsselten Passwort aus k). Nur mit gehaltenem ak_abruf aufrufen."""
    d = ak_post(k, 'passport/login', {
        'ab': k['land'], 'client_secret_info': {'public_key': k['schluessel']}, 'enc': 0, 'email': k['email'],
        'password': k['passwort'], 'time_zone': ak_zeitzone()[1], 'transaction': str(int(time.time() * 1000))},
        mit_zugang=False)
    if not d.get('auth_token') or not d.get('user_id'):
        raise AnkerFehler(502, 'Anker hat keinen Zugang geschickt')
    try:
        ablauf = float(d.get('token_expires_at') or 0)
    except (TypeError, ValueError):
        ablauf = 0.0
    ak.update(token=str(d['auth_token']), gtoken=hashlib.md5(str(d['user_id']).encode()).hexdigest(),
              ablauf=ablauf if ablauf > time.time() else time.time() + 86400, angemeldet=time.time())
    return {**k, 'token': ak['token'], 'gtoken': ak['gtoken'], 'ablauf': ak['ablauf']}


def ak_neu_anmelden(k):
    """Zugang abgelaufen: von selbst neu anmelden – nach einem Fehlschlag erst wieder nach ANKER_PAUSE_SEK."""
    zeit, fehler = ak['pause']
    if time.time() - zeit < ANKER_PAUSE_SEK:
        raise AnkerFehler(503, fehler)
    try:
        neu = ak_anmelden(k)
    except AnkerFehler as e:
        if e.status in ANKER_ABGELEHNT:
            text = f'Anker hat die Anmeldung abgelehnt ({e}) Wurde das Passwort geändert? Bitte neu verbinden.'
            ak_getrennt(k, text)
            raise AnkerFehler(401, text)
        ak['pause'] = (time.time(), str(e))
        raise
    except OSError as e:
        ak['pause'] = (time.time(), f'Anker nicht erreichbar ({e})')
        raise
    ak_speichern(neu, melden=False)      # Zugang merken, damit nach einem Neustart keine neue Anmeldung nötig ist


def ak_api(pfad, body):
    """Anfrage mit Zugang. Ist er abgelaufen, wird einmal neu angemeldet. Nur mit gehaltenem ak_abruf aufrufen."""
    with sperre:
        k = ak_konfig()
    if not k.get('verbunden') or not k.get('passwort'):
        raise AnkerFehler(401, 'Nicht mit Anker verbunden')
    if not ak['token'] and k.get('token'):  # nach einem Neustart: gespeicherten Zugang nehmen
        ak.update(token=k['token'], gtoken=k.get('gtoken'), ablauf=float(k.get('ablauf') or 0))
    for versuch in (1, 2):
        if not ak['token'] or time.time() > ak['ablauf'] - 3600:   # eine Stunde vor Ablauf erneuern
            ak_neu_anmelden(k)
        try:
            return ak_post(k, pfad, body)
        except AnkerFehler as e:
            # Zugang abgelehnt → neu anmelden, aber nicht, wenn gerade erst angemeldet wurde (sonst ginge das endlos)
            if e.status in ANKER_NEU_ANMELDEN and versuch == 1 and time.time() - ak['angemeldet'] > ANKER_PAUSE_SEK:
                ak['token'] = None
                continue
            raise


def ak_verbinden(email, passwort, land):
    email, land = email.strip(), (land.strip().upper() or 'DE')
    if not re.fullmatch(r'[^@\s]{1,100}@[^@\s]{1,150}\.[^@\s]{2,30}', email):
        raise Ungueltig('Bitte die E-Mail-Adresse des Anker-Kontos eintragen')
    if not passwort or len(passwort) > 200:
        raise Ungueltig('Bitte das Passwort des Anker-Kontos eintragen')
    if not ANKER_LAENDER.fullmatch(land):
        raise Ungueltig('Bitte das Land des Anker-Kontos wählen')
    schluessel, verschluesselt = ak_passwort_verschluesseln(passwort)
    with ak_abruf:
        ak_vergessen()
        k = ak_anmelden({'email': email, 'land': land, 'schluessel': schluessel, 'passwort': verschluesselt})
        ak_speichern({**k, 'verbunden': True, 'fehler': ''})


# --- Werte aufbereiten ---
def ak_zahl(w):
    """Zahl aus einer Angabe von Anker ("534", "0.15", "200W", 12) – sonst None"""
    if isinstance(w, bool):
        return None
    if isinstance(w, (int, float)):
        return float(w)
    m = re.fullmatch(r'\s*(-?\d+(?:\.\d+)?)\s*[a-zA-Z%€]*\s*', str(w or ''))
    return float(m.group(1)) if m else None


def ak_zeitpunkt(text):
    """'2025-07-18 13:22:23' (Ortszeit der Anlage) → Sekunden seit 1970; Platzhalter wie 1970-01-01 → None"""
    try:
        t = datetime.datetime.strptime(str(text), '%Y-%m-%d %H:%M:%S').replace(tzinfo=HEIMAT)
    except ValueError:
        return None
    return t.timestamp() if t.year >= 2020 else None


def ak_szene(s):
    """Antwort von get_scen_info (Startbildschirm der App) auf das kürzen, was die Seite braucht. Leistungen in Watt.
    Akku: + = lädt, − = entlädt. Neuere Solarbanks melden das selbst (bat_charge_power / bat_discharge_power), ältere
    nicht – dann ist es das, was hineingeht (Solar, Laden aus dem Netz), minus das, was herauskommt."""
    sb, netz = s.get('solarbank_info') or {}, s.get('grid_info') or {}
    liste = [g for g in sb.get('solarbank_list') or [] if isinstance(g, dict)]
    netz_laden = ak_zahl(sb.get('grid_to_battery_power')) or 0
    geraete = []
    for g in liste:
        pv = ak_zahl((g.get('pv_power') or {}).get('total') if isinstance(g.get('pv_power'), dict) else None)
        pv = pv if pv is not None else ak_zahl(g.get('photovoltaic_power'))
        aus = ak_zahl(g.get('output_power'))
        laden, entladen = ak_zahl(g.get('bat_charge_power')) or 0, ak_zahl(g.get('bat_discharge_power')) or 0
        akku = laden if laden > 0 else -entladen if entladen > 0 else \
            (pv or 0) + (netz_laden if len(liste) == 1 else 0) - (aus or 0)
        pn = str(g.get('device_pn') or '')
        geraete.append({'name': g.get('device_name') or ANKER_MODELLE.get(pn, 'Solarbank'), 'modell': ANKER_MODELLE.get(pn, pn),
                        'ladestand': ak_zahl(g.get('battery_power')), 'solar': pv, 'ausgang': aus, 'akku': akku,
                        'online': str(g.get('status')) != '0', 'fehler': ak_zahl(g.get('err_code')) or 0})
    stande = [g['ladestand'] for g in geraete if g['ladestand'] is not None]
    gesamt = ak_zahl(sb.get('total_battery_power'))
    mit_zaehler = bool(netz.get('grid_list'))     # Smart Meter / Shelly: dann gibt es Hausverbrauch und Netz
    plugs = (s.get('smart_plug_info') or {}).get('smartplug_list') if isinstance(s.get('smart_plug_info'), dict) else None
    statistik = {}
    for e in s.get('statistics') or []:
        if isinstance(e, dict) and str(e.get('type')) in ('1', '2', '3'):
            statistik[{'1': 'erzeugt', '2': 'co2', '3': 'gespart'}[str(e['type'])]] = \
                {'wert': ak_zahl(e.get('total')), 'einheit': str(e.get('unit') or '')}
    return {
        'solar': ak_zahl(sb.get('total_photovoltaic_power')),
        'eingaenge': [w for i in range(1, 5) if (w := ak_zahl(sb.get(f'solar_power_{i}'))) is not None],
        'ausgang': ak_zahl(sb.get('total_output_power')),
        'akku': sum(g['akku'] for g in geraete) if geraete else None,
        'ladestand': sum(stande) / len(stande) if stande else (gesamt * 100 if gesamt is not None else None),
        'netzLaden': netz_laden,
        'haus': ak_zahl(s.get('home_load_power')) if mit_zaehler or plugs else None,
        'netzBezug': ak_zahl(netz.get('grid_to_home_power')) if mit_zaehler else None,
        'einspeisung': ak_zahl(netz.get('photovoltaic_to_grid_power')) if mit_zaehler else None,
        'zaehler': [ANKER_MODELLE.get(str(z.get('device_pn')), z.get('device_name') or 'Zähler')
                    for z in netz.get('grid_list') or [] if isinstance(z, dict)],
        'aktualisiert': ak_zeitpunkt(sb.get('updated_time')),
        'geraete': geraete, 'statistik': statistik}


def ak_kwh(verlauf):
    """Ertrag aus dem Verlauf [['HH:MM', W]] (Trapezregel), falls Anker keine Tagessumme nennt"""
    minuten = [(int(hm[:2]) * 60 + int(hm[3:]), w) for hm, w in verlauf]
    return round(sum((w1 + w2) / 2 * (m2 - m1) / 60 for (m1, w1), (m2, w2) in zip(minuten, minuten[1:])) / 1000, 2)


def ak_tag(id_, datum, heute):
    """Solarleistung eines Tages: Verlauf (Watt, alle paar Minuten) und Ertrag (kWh). Heute nur bis jetzt."""
    d = ak_api('power_service/v1/site/energy_analysis', {
        'site_id': id_, 'device_sn': '', 'type': 'day', 'device_type': 'solar_production',
        'start_time': datum.isoformat(), 'end_time': datum.isoformat()})
    bis = datetime.datetime.now(HEIMAT).strftime('%H:%M') if datum == heute else '23:59'   # ohne '24:00'
    verlauf = [[p['time'], w] for p in d.get('power') or [] if isinstance(p, dict)
               and re.fullmatch(r'\d\d:\d\d', str(p.get('time'))) and p['time'] <= bis and (w := ak_zahl(p.get('value'))) is not None]
    erzeugt = ak_zahl(d.get('solar_total'))
    return {'datum': datum.isoformat(), 'erzeugt': erzeugt if erzeugt is not None else ak_kwh(verlauf) if verlauf else None,
            'verlauf': verlauf}


def ak_energie(id_, heute):
    """Solarertrag: heute im Verlauf und je Tag der letzten 7 Tage (kWh)"""
    tag = ak_tag(id_, heute, heute)
    woche = ak_api('power_service/v1/site/energy_analysis', {
        'site_id': id_, 'device_sn': '', 'type': 'week', 'device_type': 'solar_production',
        'start_time': (heute - datetime.timedelta(days=6)).isoformat(), 'end_time': heute.isoformat()})
    tage = [[p['time'], w] for p in woche.get('power') or [] if isinstance(p, dict)
            and DATUM.fullmatch(str(p.get('time'))) and (w := ak_zahl(p.get('value'))) is not None]
    # erzeugt heute: die Tagessumme der Woche ist oft aktueller als die der Tagesabfrage – der größere Wert gilt
    werte = [w for w in (tag['erzeugt'], dict(tage).get(heute.isoformat())) if w is not None]
    return {**tag, 'erzeugt': max(werte) if werte else None, 'tage': tage}


def ak_energie_holen(id_):
    """→ (Energie-Daten oder None, Fehlertext). Ein Fehler hier lässt die Werte von jetzt stehen."""
    heute = datetime.datetime.now(HEIMAT).date()
    zeit, alt, fehler = ak['energie'].get(id_, (0.0, None, ''))
    if time.time() - zeit < ANKER_ENERGIE_SEK and (alt is None or alt['datum'] == heute.isoformat()):
        return alt, fehler
    try:
        neu, fehler = ak_energie(id_, heute), ''
    except AnkerFehler as e:
        if e.status == 401:
            raise
        neu, fehler = alt, str(e)
    except OSError as e:
        neu, fehler = alt, f'Anker nicht erreichbar ({e})'
    except (ValueError, TypeError, KeyError, AttributeError) as e:
        neu, fehler = alt, f'Unerwartete Antwort von Anker ({e})'
    ak['energie'][id_] = (time.time(), neu, fehler)
    return neu, fehler


def ak_anlagen():
    """Anlagen im Konto: [{ id, name }]. Nur mit gehaltenem ak_abruf aufrufen."""
    zeit, anlagen = ak['anlagen']
    if anlagen is None or time.time() - zeit >= ANKER_ANLAGEN_SEK:
        d = ak_api('power_service/v1/site/get_site_list', {})
        anlagen = [{'id': str(a['site_id']), 'name': str(a.get('site_name') or 'Solaranlage')}
                   for a in d.get('site_list') or [] if isinstance(a, dict) and a.get('site_id')][:10]
        ak['anlagen'] = (time.time(), anlagen)
    return anlagen


def ak_stand():
    with ak_abruf:
        if ak['stand'] and time.time() - ak['stand'][0] < ANKER_SEK:
            return ak['stand'][1]
        liste = []
        for a in ak_anlagen():
            eintrag = {**a, **ak_szene(ak_api('power_service/v1/site/get_scen_info', {'site_id': a['id']}))}
            eintrag['energie'], eintrag['energieFehler'] = ak_energie_holen(a['id'])
            liste.append(eintrag)
        neu = {'stand': time.time(), 'anlagen': liste}
        ak['stand'] = (time.time(), neu)
        return neu


def ak_tag_holen(id_, datum):
    """Ein Tag für api/anker/tag → { datum, erzeugt, verlauf }. Heute kommt aus dem Stand (ak_energie_holen),
    vergangene Tage ändern sich kaum und gelten eine Stunde."""
    with ak_abruf:
        heute = datetime.datetime.now(HEIMAT).date()
        if not datetime.timedelta(0) <= heute - datum <= datetime.timedelta(days=ANKER_TAGE_ZURUECK):
            raise Ungueltig(f'Nur die letzten {ANKER_TAGE_ZURUECK} Tage')
        if id_ not in {a['id'] for a in ak_anlagen()}:
            raise Ungueltig('Diese Anlage gibt es im Anker-Konto nicht')
        if datum == heute:
            e, fehler = ak_energie_holen(id_)
            if e is None or e['datum'] != heute.isoformat():
                raise AnkerFehler(502, fehler or 'Verlauf gerade nicht abrufbar')
            return {k: e[k] for k in ('datum', 'erzeugt', 'verlauf')}
        schluessel = (id_, datum.isoformat())
        zeit, alt = ak['tage'].get(schluessel, (0.0, None))
        if alt is not None and time.time() - zeit < ANKER_TAG_SEK:
            return alt
        neu = ak_tag(id_, datum, heute)
        ak['tage'][schluessel] = (time.time(), neu)
        while len(ak['tage']) > 60:          # nicht endlos sammeln: den ältesten Abruf vergessen
            del ak['tage'][min(ak['tage'], key=lambda k: ak['tage'][k][0])]
        return neu


# ================= Webserver =================
class Anfrage(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def antwort(self, status, daten=None, kopf=None):
        inhalt = json.dumps(daten, ensure_ascii=False).encode() if daten is not None else b''
        self.send_response(status)
        for k, v in (kopf or {}).items():
            self.send_header(k, v)
        if daten is not None:
            self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(inhalt)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(inhalt)

    def do_GET(self):
        pfad = self.path.split('?', 1)[0]
        if pfad == '/api/daten':
            alt = self.headers.get('If-None-Match')
            if 'warten=1' in self.path and alt:   # Stand ist aktuell → warten, bis sich etwas ändert
                with sperre:
                    aktuell = alt == f'"v{version()}"'
                    with neue_daten:
                        zaehler = aenderungen[0]
                if aktuell:
                    with neue_daten:
                        neue_daten.wait_for(lambda: aenderungen[0] != zaehler, timeout=WARTEN_SEK)
            with sperre:
                etag = f'"v{version()}"'
                if alt == etag:
                    return self.antwort(HTTPStatus.NOT_MODIFIED, kopf={'ETag': etag})
                return self.antwort(HTTPStatus.OK, alles(), {'ETag': etag})
        if pfad == '/api/version':
            return self.antwort(HTTPStatus.OK, {'version': APP_VERSION, 'datum': APP_DATUM, 'update': update_info()})
        if pfad == '/api/parqet/depot':
            return self.parqet_depot()
        if pfad == '/parqet/callback':
            return self.parqet_rueckruf()
        if pfad == '/api/anker/stand':
            return self.anker_stand()
        if pfad == '/api/anker/tag':
            return self.anker_tag()
        if pfad == '/api/google':
            abfrage = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:
                von = datetime.date.fromisoformat((abfrage.get('von') or [''])[0])
                bis = datetime.date.fromisoformat((abfrage.get('bis') or [''])[0])
                if not datetime.timedelta(0) <= bis - von <= datetime.timedelta(days=400):
                    raise ValueError('Zeitraum zu lang')
            except ValueError as e:
                return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': f'von/bis fehlen oder sind falsch ({e})'})
            return self.antwort(HTTPStatus.OK, google_termine(von, bis))
        if pfad == '/api/spotify/status':
            return self.antwort(HTTPStatus.OK, sp_status())
        if pfad.startswith('/api/spotify/web/'):
            return self.spotify_web('GET')
        if pfad.startswith('/api/'):
            return self.antwort(HTTPStatus.NOT_FOUND, {'fehler': 'unbekannt'})
        if pfad == '/config.js':          # Einstellungen aus den Umgebungsvariablen
            inhalt = f"window.INTRANET_CONFIG = {json.dumps({'version': APP_VERSION, 'datum': APP_DATUM})};\n".encode()
            self.send_response(HTTPStatus.OK)
            self.send_header('Content-Type', 'text/javascript; charset=utf-8')
            self.send_header('Content-Length', str(len(inhalt)))
            self.end_headers()
            return self.wfile.write(inhalt)
        # Immer die Datei selbst schicken, nie „unverändert“ (304): Nach einem Update tragen die Dateien das Datum
        # ihres Commits, das älter sein kann als das der bisherigen – der Browser behielte sonst den alten Stand.
        del self.headers['If-Modified-Since']
        return super().do_GET()

    def do_HEAD(self):
        return self.do_GET() if self.path.startswith(('/api/', '/config.js')) else super().do_HEAD()

    def inhalt_lesen(self):
        laenge = int(self.headers.get('Content-Length') or 0)
        if laenge > MAX_ANFRAGE:
            raise Ungueltig('Anfrage zu groß')
        return self.rfile.read(laenge)

    def parqet_depot(self):
        zeitraum = (urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get('zeitraum') or [''])[0]
        if zeitraum not in PARQET_ZEITRAEUME:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': f'zeitraum muss einer von {", ".join(PARQET_ZEITRAEUME)} sein'})
        try:
            return self.antwort(HTTPStatus.OK, pq_depot(zeitraum))
        except ParqetFehler as e:
            status = e.status if e.status in (401, 403, 429) else HTTPStatus.BAD_GATEWAY
            return self.antwort(status, {'fehler': str(e)})
        except OSError as e:                     # Parqet nicht erreichbar
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Parqet nicht erreichbar ({e})'})
        except (ValueError, KeyError, TypeError, AttributeError) as e:   # unerwartete Antwort
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Unerwartete Antwort von Parqet ({e})'})

    def anker_stand(self):
        return self.anker_abruf(ak_stand)

    def anker_tag(self):
        abfrage = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        try:
            datum = datetime.date.fromisoformat((abfrage.get('datum') or [''])[0])
        except ValueError:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': 'datum fehlt oder ist falsch (JJJJ-MM-TT)'})
        return self.anker_abruf(lambda: ak_tag_holen((abfrage.get('anlage') or [''])[0], datum))

    def anker_abruf(self, abruf):
        try:
            daten = abruf()
        except Ungueltig as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
        except AnkerFehler as e:
            status = e.status if e.status in (401, 403, 429, 503) else HTTPStatus.BAD_GATEWAY
            return self.antwort(status, {'fehler': str(e)})
        except OSError as e:                     # Anker nicht erreichbar
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Anker nicht erreichbar ({e})'})
        except (ValueError, KeyError, TypeError, AttributeError) as e:   # unerwartete Antwort
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Unerwartete Antwort von Anker ({e})'})
        return self.antwort(HTTPStatus.OK, daten)

    def anker_post(self):
        try:
            anfrage = json.loads(self.inhalt_lesen() or b'{}')
            if not isinstance(anfrage, dict):
                raise Ungueltig('Objekt erwartet')
            if self.path == '/api/anker/verbinden':
                ak_verbinden(str(anfrage.get('email', '')), str(anfrage.get('passwort', '')), str(anfrage.get('land', '')))
                self.log_message('Anker: verbunden')
            elif self.path == '/api/anker/trennen':
                with ak_abruf:
                    with sperre:
                        k = ak_konfig()
                    ak_getrennt(k)
                self.log_message('Anker: getrennt')
            else:
                return self.antwort(HTTPStatus.NOT_FOUND, {'fehler': 'unbekannt'})
        except AnkerFehler as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
        except (Ungueltig, ValueError) as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
        except OSError as e:
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Anker nicht erreichbar ({e})'})
        return self.antwort(HTTPStatus.OK, {'ok': True})

    def parqet_rueckruf(self):
        """Hierher leitet Parqet nach der Anmeldung weiter (wenn diese Adresse als Redirect-URL eingetragen ist)."""
        try:
            with sperre:
                zu = gesperrt()
            if zu:
                raise ParqetFehler(403, 'Die Konfiguration ist gesperrt (Einstellungen → Sicherheit).')
            pq_code_einloesen(urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query))
        except ParqetFehler as e:
            return self.html_seite(HTTPStatus.BAD_REQUEST, 'Parqet nicht verbunden', str(e))
        except OSError as e:
            return self.html_seite(HTTPStatus.BAD_GATEWAY, 'Parqet nicht erreichbar', str(e))
        self.log_message('Parqet: verbunden')
        self.send_response(HTTPStatus.SEE_OTHER)  # zurück zur Startseite, dort öffnet sich die Seite Finanzen
        self.send_header('Location', '/?parqet=verbunden')
        self.send_header('Content-Length', '0')
        self.end_headers()

    def html_seite(self, status, titel, text):
        e = lambda t: t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
        inhalt = (f'<!DOCTYPE html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
                  f'<title>{e(titel)}</title><body style="font:16px/1.5 system-ui,sans-serif;background:#101413;color:#f1f5ef;'
                  f'max-width:36em;margin:15vh auto;padding:0 20px"><h1 style="font-size:22px">{e(titel)}</h1><p>{e(text)}</p>'
                  f'<p><a href="/" style="color:#d9ff68">Zurück zur Startseite</a></p>').encode()
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(inhalt)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(inhalt)

    def spotify_web(self, methode):
        try:
            body = self.inhalt_lesen() if methode != 'GET' else None
            status, inhalt = sp_web(methode, self.path[len('/api/spotify/web'):], body)
        except SpotifyFehler as e:
            return self.antwort(e.status, e.json())
        except (Ungueltig, ValueError) as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'error': {'status': 400, 'message': str(e)}})
        except OSError as e:                     # Spotify nicht erreichbar
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'error': {'status': 502, 'message': f'Spotify nicht erreichbar ({e})'}})
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(inhalt)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(inhalt)

    def parqet_post(self):
        try:
            anfrage = json.loads(self.inhalt_lesen() or b'{}')
            if not isinstance(anfrage, dict):
                raise Ungueltig('Objekt erwartet')
            if self.path == '/api/parqet/verbinden':
                return self.antwort(HTTPStatus.OK, {'url': pq_anmelde_url(str(anfrage.get('clientId', '')), str(anfrage.get('rueckSprung', '')))})
            if self.path == '/api/parqet/code':
                adresse = str(anfrage.get('adresse', '')).strip()
                pq_code_einloesen(urllib.parse.parse_qs(urllib.parse.urlsplit(adresse).query))
                self.log_message('Parqet: verbunden')
            elif self.path == '/api/parqet/trennen':
                with pq_sperre:
                    with sperre:
                        k = pq_konfig()
                    pq_getrennt(k)
                self.log_message('Parqet: getrennt')
            else:
                return self.antwort(HTTPStatus.NOT_FOUND, {'fehler': 'unbekannt'})
        except ParqetFehler as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
        except (Ungueltig, ValueError) as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
        except OSError as e:
            return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Parqet nicht erreichbar ({e})'})
        return self.antwort(HTTPStatus.OK, {'ok': True})

    def do_PUT(self):
        if self.path.startswith('/api/spotify/web/'):
            return self.spotify_web('PUT')
        return self.antwort(HTTPStatus.NOT_FOUND, {'fehler': 'unbekannt'})

    def do_POST(self):
        if self.path.startswith('/api/spotify/web/'):
            return self.spotify_web('POST')
        if self.path == '/api/sicherheit':
            try:
                anfrage = json.loads(self.inhalt_lesen() or b'{}')
                if not isinstance(anfrage, dict):
                    raise Ungueltig('Objekt erwartet')
                sicherheit_aendern(anfrage)
            except PinFalsch as e:
                return self.antwort(HTTPStatus.FORBIDDEN, {'fehler': str(e)})
            except (Ungueltig, ValueError) as e:
                return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
            if anfrage['aktion'] not in ('pruefen', 'finanzen-pruefen'):
                self.log_message('Sicherheit: %s', anfrage['aktion'])
            with sperre:
                return self.antwort(HTTPStatus.OK, sicherheit())
        if self.path in ('/api/spotify/abmelden', '/api/spotify/code', '/api/parqet/verbinden', '/api/parqet/code', '/api/parqet/trennen',
                         '/api/anker/verbinden', '/api/anker/trennen'):
            with sperre:
                zu = gesperrt()
            if zu:
                return self.antwort(HTTPStatus.FORBIDDEN, {'fehler': 'Konfiguration ist gesperrt (Einstellungen → Sicherheit)'})
        if self.path.startswith('/api/parqet/'):
            return self.parqet_post()
        if self.path.startswith('/api/anker/'):
            return self.anker_post()
        if self.path == '/api/spotify/abmelden':
            sp_abmelden()
            return self.antwort(HTTPStatus.OK, sp_status())
        if self.path == '/api/spotify/code':
            try:
                adresse = json.loads(self.inhalt_lesen() or b'{}').get('adresse', '')
                if not sp_eingerichtet():
                    raise SpotifyFehler(400, 'Spotify ist auf dem Server nicht eingerichtet')
                sp_code_einloesen(str(adresse))
            except SpotifyFehler as e:
                return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
            except (Ungueltig, ValueError, AttributeError) as e:
                return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': f'Ungültige Anfrage ({e})'})
            except OSError as e:
                return self.antwort(HTTPStatus.BAD_GATEWAY, {'fehler': f'Spotify nicht erreichbar ({e})'})
            self.log_message('Spotify: angemeldet')
            return self.antwort(HTTPStatus.OK, sp_status())
        if self.path in ('/api/update/jetzt', '/api/update/modus'):
            if not UPDATE_REPO:
                return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': 'Updates sind aus (UPDATE_REPO ist leer)'})
            if self.path == '/api/update/modus':
                try:
                    modus = json.loads(self.inhalt_lesen() or b'{}').get('modus')
                except (Ungueltig, ValueError, AttributeError) as e:
                    return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
                if modus not in UPDATE_MODI:
                    return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': f'modus muss einer von {", ".join(UPDATE_MODI)} sein'})
                with sperre:
                    setze('update_modus', modus)
            else:
                self.log_message('Update von Hand angestoßen')
                update_stand['fehler'], update_stand['laeuft'] = None, True
                update_jetzt.set()            # Schleife wacht auf und prüft sofort
            return self.antwort(HTTPStatus.OK, update_info())
        if self.path in ('/api/google/kalender', '/api/google/entfernen'):
            try:
                anfrage = json.loads(self.inhalt_lesen() or b'{}')
                if self.path == '/api/google/kalender':
                    google_hinzufuegen(str(anfrage.get('adresse', '')))
                    self.log_message('Google Kalender verbunden')
                else:
                    google_speichern([k for k in google_liste() if k['id'] != anfrage.get('id')])
            except (Ungueltig, ValueError, AttributeError) as e:
                return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
            return self.antwort(HTTPStatus.OK, {'ok': True})
        if self.path != '/api/aenderungen':
            return self.antwort(HTTPStatus.NOT_FOUND, {'fehler': 'unbekannt'})
        try:
            liste = json.loads(self.inhalt_lesen() or b'[]')
            if not isinstance(liste, list):
                raise Ungueltig('Liste erwartet')
        except (ValueError, UnicodeDecodeError) as e:
            return self.antwort(HTTPStatus.BAD_REQUEST, {'fehler': str(e)})
        abgelehnt = []                    # ungültige Änderungen überspringen, die übrigen trotzdem speichern
        with sperre:
            try:
                db.execute('BEGIN')
                for a in liste:
                    try:
                        aendern(a)
                    except Ungueltig as e:
                        abgelehnt.append(str(e))
                if len(abgelehnt) < len(liste):
                    setze('version', version() + 1)
                db.execute('COMMIT')
            except Exception:
                db.execute('ROLLBACK')
                raise
            if abgelehnt:
                self.log_message('Abgelehnt: %s', '; '.join(abgelehnt))
            return self.antwort(HTTPStatus.OK, {'version': version(), 'abgelehnt': abgelehnt})

    def end_headers(self):
        # Seite, Skripte und Stile immer frisch laden (Updates kommen sofort an); Bilder eine Woche zwischenspeichern
        if not self.path.startswith('/api/'):     # die Schnittstelle setzt ihren eigenen Wert (no-store)
            self.send_header('Cache-Control', 'public, max-age=604800' if self.path.startswith('/assets/') else 'no-cache')
        super().end_headers()

    def list_directory(self, path):       # keine Ordnerlisten zeigen
        self.send_error(HTTPStatus.NOT_FOUND)

    def log_request(self, code='-', size='-'):
        # Das regelmäßige Abfragen der Geräte nicht ins Protokoll schreiben, nur Fehler und Änderungen
        if self.path.startswith(('/api/daten', '/api/version', '/api/spotify/web/me/player', '/api/spotify/status', '/api/parqet/depot', '/api/anker/', '/api/google?')) and str(code) in ('200', '204', '304'):
            return
        if not self.path.startswith('/api/') and str(code)[0] in '23':
            return
        super().log_request(code, size)


def main():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))   # Docker stoppt den Container sofort statt nach 10 s
    server = ThreadingHTTPServer(('', PORT), Anfrage)
    server.daemon_threads = True
    print(f'Lokal-Intranet-Hub läuft auf Port {PORT}  (Version: {APP_VERSION[:7] or "unbekannt"}, Seite: {WEB}, Datenbank: {DATENBANK})', flush=True)
    if UPDATE_REPO:
        print(f'Updates: {update_modus()} von github.com/{UPDATE_REPO} ({UPDATE_ZWEIG})', flush=True)
        threading.Thread(target=update_schleife, daemon=True).start()
    try:
        server.serve_forever()
    except (KeyboardInterrupt, SystemExit):
        pass
    finally:
        db.close()


if __name__ == '__main__':
    main()
