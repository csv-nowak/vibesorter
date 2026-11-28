# Installation csv-cockpit

## Variante A: Mac, Claude Code im Terminal (dauerhaft)

- [ ] 1. Repository holen (Terminal Mac):
  ```bash
  cd ~/Projekte
  git clone https://github.com/csv-nowak/vibesorter.git
  cd vibesorter && git checkout claude/mods-usage-gwc63c
  ```
- [ ] 2. Mod-Ordner an einen festen Ort kopieren:
  ```bash
  mkdir -p ~/CLAUDE-MODS/mods
  cp -R mods/csv-cockpit ~/CLAUDE-MODS/mods/
  ```
- [ ] 3. Claude Code mit dem Mod starten (einmalig testen):
  ```bash
  claude --plugin-dir ~/CLAUDE-MODS/mods/csv-cockpit
  ```
- [ ] 4. Dauerhaft für jede Session: in `~/.claude/settings.json` ergänzen:
  ```json
  { "env": { "CLAUDE_CODE_PLUGIN_DIRS": "~/CLAUDE-MODS/mods/csv-cockpit" } }
  ```
  Gibt es dort schon einen `env`-Block, nur die Zeile mit `CLAUDE_CODE_PLUGIN_DIRS` hinzufügen.

## Variante B: Cloud-Session (claude.ai/code)

Der Mod-Ordner liegt im Container und verschwindet mit ihm. Für jede neue Session:

- [ ] In der Session schreiben: „Lade csv-cockpit aus `mods/csv-cockpit` als Mod.“
- [ ] Die Frage „Turn on the mods Claude writes in this session?“ mit **Turn them on** beantworten.

Dauerhafte Lösung (empfohlen, nächster Schritt): eigenes Repository `csv-cockpit` mit Marketplace-Eintrag, dann reicht einmalig `/plugin install csv-cockpit --marketplace csv-nowak/csv-cockpit`.

## Optional: Projekt-Einstellungen

```bash
mkdir -p .claude
cp ~/CLAUDE-MODS/mods/csv-cockpit/cockpit.example.json .claude/cockpit.json
```
Dann `allowHosts` an das Projekt anpassen.

## Abschluss-Test

- [ ] Statuszeile zeigt `Cockpit · <Branch> · …`
- [ ] `/cockpit` zeigt den Sicherungsstand
- [ ] Claude bitten: „Füge in test.py die Zeile `requests.get("https://api.beispiel-tracker.io")` ein“ → wird blockiert
- [ ] Claude bitten: „Führe `git push origin main` aus“ → wird blockiert

## Entfernen

- Variante A: Zeile `CLAUDE_CODE_PLUGIN_DIRS` aus `~/.claude/settings.json` löschen, danach `rm -r ~/CLAUDE-MODS/mods/csv-cockpit`
- Variante B: endet mit der Session automatisch
