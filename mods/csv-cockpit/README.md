# csv-cockpit

Claude Code Mod von csv Studio. Läuft im Hintergrund jeder Session und verhindert drei typische Pannen: verlorene Arbeit, versehentliche Datenübertragung an Dritte und riskante Git-Befehle.

**Typ:** Claude Code Mod (Funktions-Hooks) · **Version:** 0.1.0 · **Status:** getestet

## Was es macht

### 1. Sicherungs-Wächter
- **Statuszeile:** `Cockpit · <Branch> · 2 nicht gepusht · 3 geändert · DSGVO an` oder `… · gesichert`
- **Warnung** nach einer Antwort, sobald Commits nicht gepusht oder Dateien nicht committet sind (höchstens alle 15 Minuten).
- Wichtig für Cloud-Sessions: Der Container ist nur auf Zeit da, und was nicht gepusht ist, geht verloren.

### 2. DSGVO-Wächter (blockiert)
Prüft jede Änderung an Codedateien (`.py`, `.js`, `.ts`, `.html`, `.css`, `.php` u. a.). Blockiert werden **neu eingefügte**:
- Adressen externer Server (`https://…`), außer `localhost` und Beispiel-Adressen
- bekannte Cloud-Dienste und Tracker: OpenAI, Anthropic, Google AI, Mistral, Cohere, AWS, Firebase, Google Analytics/Tag Manager, Meta Pixel, Hotjar, Sentry
- Google Fonts und ähnliche CDN-Einbindungen (über die Host-Prüfung)

Nicht geprüft werden Doku-Dateien (`.md`, `.txt`), Kommentarzeilen und Adressen, die vorher schon im Code standen.

### 3. Git-Leitplanken (blockiert)

| # | Leitplanke | Blockiert | Warum |
|---|---|---|---|
| L1 | Geschützte Branches | Push auf `main`, `master`, `production`, `live`, `--all`, `--mirror` | Live-Stand nur über geprüfte Pull Requests ändern |
| L2 | Kein Force-Push | `--force`, `-f`, `+branch` (erlaubt: `--force-with-lease`) | Überschreibt sonst fremde oder eigene frühere Arbeit |
| L3 | Keine Remote-Branches löschen | `push --delete`, `push origin :branch` | Nicht rückgängig zu machen |
| L4 | Keine Arbeit verwerfen | `reset --hard`, `clean -f`, `checkout -- .`, `restore` (ohne `--staged`), `stash drop/clear`, `branch -D`, `filter-branch` | Ungesicherte Änderungen wären weg |
| L5 | Prüfungen nicht umgehen | `--no-verify` bei Commit und Push | Prüf-Hooks sollen immer laufen |
| L6 | Aussagekräftige Commits | Nachrichten unter 10 Zeichen, nur „wip/fix/update“, Modellkennungen (`claude-…`) | Nachvollziehbare Historie |
| L7 | Keine Zugangsdaten | `.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`, `.npmrc` u. a. beim `add` und im Commit, `git add -f` | Schlüssel gehören nie ins Repo |
| L8 | Kein Kahlschlag | `rm -rf` auf `/`, `~`, `.`, `..`, `*`, `.git` | Schutz vor Totalverlust |

**Ausnahme:** Mit `/cockpit-freigabe` gibt die Nutzerin den nächsten blockierten Git-Befehl einmalig frei (gilt 10 Minuten). Claude selbst oder ein anderes Plugin können diese Freigabe nicht erteilen.

## Befehle

| Befehl | Wirkung |
|---|---|
| `/cockpit` | Zeigt Sicherungsstand, DSGVO-Status, erlaubte Hosts und geschützte Branches |
| `/cockpit-freigabe` | Einmalige Freigabe für den nächsten blockierten Git-Befehl |

## Einstellungen je Projekt

Optional legt man im Projekt die Datei `.claude/cockpit.json` an (Vorlage: `cockpit.example.json`):

```json
{
  "dsgvo": {
    "enabled": true,
    "allowHosts": ["api.netlify.com", "eu.mailerlite.com"],
    "allowServices": []
  },
  "git": { "protectedBranches": ["main", "live"] }
}
```

- `allowHosts`: geprüfte, gewollte Verbindungen. Subdomains zählen mit (`netlify.com` erlaubt auch `api.netlify.com`).
- `allowServices`: Namen aus der Liste oben, z. B. `"anthropic"` für ein Projekt, das die Claude-API bewusst nutzt.
- `enabled: false` schaltet den DSGVO-Wächter für dieses Projekt ab.

Fehlt die Datei oder ist sie fehlerhaft, gelten die strengen Standardregeln.

## Abschalten und entfernen

- **Für ein Projekt (nur DSGVO):** `"dsgvo": { "enabled": false }` in `.claude/cockpit.json`
- **Ganz:** Mod-Ordner löschen oder Plugin deinstallieren (siehe INSTALL.md, Abschnitt „Entfernen“)

## DSGVO-Einschätzung

| Frage | Antwort |
|---|---|
| Fließen personenbezogene Daten? | Nein. Das Mod liest nur lokale Git-Daten und den Inhalt geplanter Änderungen. |
| Wohin? | Nirgendwohin. Keine Netzwerkverbindung, keine externen Dienste. |
| Gespeichert? | Nein. Freigabe und Warnzeitpunkt liegen nur im Arbeitsspeicher. |

## Grenzen

- Der DSGVO-Wächter erkennt Muster, er versteht den Code nicht. Adressen, die zur Laufzeit zusammengesetzt werden (`"https://" + host`), rutschen durch. Er ersetzt keine Datenschutzprüfung, er fängt Versehen ab.
- Die Git-Leitplanken prüfen Befehle, die Claude ausführt, nicht Befehle, die man selbst im Terminal eingibt.
- `cd ordner && git push`: Geprüft wird der Branch des Session-Ordners.

## Testergebnisse (28.11.2026)

| Test | Ergebnis | Hinweis |
|---|---|---|
| Start: Manifest und Hooks validieren (`claude plugin validate`) | bestanden | nur Hinweise auf fehlende Lizenz und fehlendes Icon (betrifft nur den öffentlichen Plugin-Katalog) |
| Kernfunktion DSGVO: Ollama lokal frei, externer Host, Cloud-SDK, Google Fonts erkannt, Bestand, Kommentare, Positivliste | bestanden | 6 Tests |
| Kernfunktion Git: L1 bis L8, erlaubte Befehle laufen durch | bestanden | 4 Tests mit 30 Einzelprüfungen |
| Fehlerfall: kaputte `cockpit.json` | Code-Pfad vorhanden | Standardregeln greifen, Hinweis erscheint; im Live-Betrieb **ungetestet** |
| Fehlerfall: Prüfung stürzt ab | Code-Pfad vorhanden | Änderung wird vorsichtshalber blockiert; im Live-Betrieb **ungetestet** |
| Statuszeile, Warnung, Slash-Befehle in der Claude-App (Handy/Desktop) | **ungetestet** | Die Darstellung hängt von der jeweiligen App ab |

Tests selbst ausführen: `claude plugin test <Mod-Ordner>`
