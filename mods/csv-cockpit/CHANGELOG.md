# Changelog csv-cockpit

## 0.1.0 – 28.11.2026
- Erste Version (Stufe 1)
- Sicherungs-Wächter: Statuszeile mit Branch, nicht gepushten Commits und geänderten Dateien; Warnung höchstens alle 15 Minuten
- DSGVO-Wächter: blockiert neu eingefügte externe Hosts und Cloud-Dienste in Codedateien; Positivliste je Projekt über `.claude/cockpit.json`
- Git-Leitplanken L1 bis L8 mit einmaliger Freigabe über `/cockpit-freigabe`
- Befehl `/cockpit` für den Überblick
- 10 automatische Tests

## Geplant (Stufe 2)
- Projekt-Panel mit letzten Commits und offenen Aufgaben aus GitHub Issues und Notion
- Text-Prüfer (neutrale Ansprache, Floskeln)
- Befehle `/release`, `/register`, `/kundenstatus`
