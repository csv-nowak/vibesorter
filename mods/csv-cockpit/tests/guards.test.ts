// Pflicht-Tests für DSGVO-Wächter und Git-Leitplanken (reine Funktionen).
import { expect, test } from 'claude-code/testing'
import { bashWritesCode, findOutbound, isCodeFile, newFindings } from '../hooks/dsgvo'
import { checkCommand, isCommit, isSecretFile } from '../hooks/git-guard'

const ctx = { branch: 'feature/x', protectedBranches: ['main', 'master'] }
const rules = (cmd: string, c = ctx) => checkCommand(cmd, c).map(v => v.rule)

test('DSGVO: lokale Ollama-Adresse ist erlaubt', async () => {
  expect(findOutbound('url = "http://localhost:11434/api/generate"')).toEqual([])
})

test('DSGVO: neuer externer Host und Cloud-SDK werden erkannt', async () => {
  const found = newFindings('', 'import openai\nrequests.post("https://api.example-ai.io/v1", data=x)')
  expect(found.map(f => f.what).sort()).toEqual(['api.example-ai.io', 'openai'])
})

test('DSGVO: Google Fonts in HTML werden erkannt', async () => {
  const found = findOutbound('<link href="https://fonts.googleapis.com/css2?family=Inter">')
  expect(found.map(f => f.what)).toEqual(['fonts.googleapis.com'])
})

test('DSGVO: bereits vorhandene Hosts blockieren nicht erneut', async () => {
  const before = 'API = "https://api.netlify.com"'
  expect(newFindings(before, `${before}\nprint("ok")`)).toEqual([])
})

test('DSGVO: Kommentare und Positivliste', async () => {
  expect(findOutbound('# Doku: https://ollama.com')).toEqual([])
  expect(findOutbound('fetch("https://api.netlify.com")', ['netlify.com'])).toEqual([])
  expect(findOutbound('import openai', [], ['openai'])).toEqual([])
})

test('DSGVO: nur Codedateien, Shell-Umleitung in Code erkannt', async () => {
  expect(isCodeFile('/p/app.py')).toBe(true)
  expect(isCodeFile('/p/README.md')).toBe(false)
  expect(bashWritesCode('cat > app.py <<EOF')).toBe(true)
  expect(bashWritesCode('echo hi > notes.txt')).toBe(false)
})

test('Git: Push auf main und Force-Push blockiert, Feature-Branch frei', async () => {
  expect(rules('git push origin main')).toContain('push-protected')
  expect(rules('git push', { ...ctx, branch: 'main' })).toContain('push-protected')
  expect(rules('git push --force origin feature/x')).toContain('force-push')
  expect(rules('git push origin +feature/x')).toContain('force-push')
  expect(rules('git push --force-with-lease origin feature/x')).toEqual([])
  expect(rules('git push -u origin feature/x')).toEqual([])
})

test('Git: Remote-Branch löschen und Arbeit verwerfen blockiert', async () => {
  expect(rules('git push origin --delete alt')).toContain('push-delete')
  expect(rules('git push origin :alt')).toContain('push-delete')
  expect(rules('git reset --hard HEAD~1')).toContain('discard')
  expect(rules('git clean -fd')).toContain('discard')
  expect(rules('git checkout -- .')).toContain('discard')
  expect(rules('git restore app.py')).toContain('discard')
  expect(rules('git restore --staged app.py')).toEqual([])
  expect(rules('git branch -D alt')).toContain('discard')
  expect(rules('git status && git reset --hard')).toContain('discard')
})

test('Git: --no-verify, Geheimnisse und Commit-Nachrichten', async () => {
  expect(rules('git commit --no-verify -m "Neue Funktion für Export"')).toContain('no-verify')
  expect(rules('git add .env')).toContain('secrets')
  expect(rules('git add -f build/')).toContain('secrets')
  expect(rules('git add .env.example')).toEqual([])
  expect(rules('git commit -m "wip"')).toContain('commit-message')
  expect(rules('git commit -m "Export als CSV ergänzt"')).toEqual([])
  expect(rules('git commit -m "Update von claude-opus-5-5"')).toContain('commit-message')
  expect(isSecretFile('config/id_rsa')).toBe(true)
  expect(isSecretFile('src/app.py')).toBe(false)
  expect(isCommit('git add -A && git commit -m "x"')).toBe(true)
})

test('rm -rf auf gefährliche Ziele blockiert, normale Ordner frei', async () => {
  expect(rules('rm -rf /')).toContain('rm-rf')
  expect(rules('rm -rf .git')).toContain('rm-rf')
  expect(rules('rm -rf build/')).toEqual([])
})
