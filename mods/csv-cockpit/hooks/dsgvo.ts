// DSGVO-Wächter: findet neu eingefügte Verbindungen nach außen im Code.
// Reine Funktionen ohne Zugriff auf $, damit sie einzeln testbar sind.
import { CLOUD_PATTERNS, CODE_EXTENSIONS, DEFAULT_ALLOWED_HOSTS } from './config'

export type Finding = { kind: 'host' | 'service'; what: string }

const URL_RE =
  /\b(?:https?|wss?|ftp):\/\/(\[[0-9a-f:]+\]|[a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::\d+)?/gi
const COMMENT_RE = /^\s*(#|\/\/|\*|\/\*|<!--|--\s)/

/** Liegt die Datei in einer Sprache, die der Wächter prüft? */
export function isCodeFile(path: string): boolean {
  const ext = path.toLowerCase().split('.').pop() ?? ''
  return path.includes('.') && CODE_EXTENSIONS.includes(ext)
}

/** Host erlaubt, wenn er einem Eintrag gleicht oder eine Subdomain davon ist. */
export function isHostAllowed(host: string, allow: readonly string[]): boolean {
  const h = host.toLowerCase()
  return allow.some(raw => {
    const a = raw.toLowerCase().replace(/^\*\./, '')
    return h === a || h.endsWith(`.${a}`)
  })
}

/** Alle externen Hosts und Cloud-Dienste in einem Codetext; Kommentarzeilen zählen nicht. */
export function findOutbound(
  text: string,
  allowHosts: readonly string[] = [],
  allowServices: readonly string[] = [],
): Finding[] {
  const allow = [...DEFAULT_ALLOWED_HOSTS, ...allowHosts]
  const found = new Map<string, Finding>()
  for (const line of text.split('\n')) {
    if (COMMENT_RE.test(line)) continue
    for (const m of line.matchAll(URL_RE)) {
      const host = (m[1] ?? '').toLowerCase()
      // Platzhalter ohne Punkt (z. B. http://server) sind keine echten Ziele
      if (!host.includes('.') && !host.startsWith('[') && host !== 'localhost') continue
      if (!isHostAllowed(host, allow)) found.set(`host:${host}`, { kind: 'host', what: host })
    }
    for (const p of CLOUD_PATTERNS) {
      if (!allowServices.includes(p.name) && p.re.test(line)) {
        found.set(`service:${p.name}`, { kind: 'service', what: p.name })
      }
    }
  }
  return [...found.values()]
}

/** Nur was im neuen Text dazukommt, nicht was vorher schon drinstand. */
export function newFindings(
  before: string,
  after: string,
  allowHosts: readonly string[] = [],
  allowServices: readonly string[] = [],
): Finding[] {
  const old = new Set(findOutbound(before, allowHosts, allowServices).map(f => `${f.kind}:${f.what}`))
  return findOutbound(after, allowHosts, allowServices).filter(f => !old.has(`${f.kind}:${f.what}`))
}

/** Schreibt ein Shell-Befehl direkt in eine Codedatei (Umleitung, tee, sed -i)? */
export function bashWritesCode(command: string): boolean {
  const targets = [...command.matchAll(/(?:>>?|\btee\s+(?:-a\s+)?|\bsed\s+-i\S*\s+(?:'[^']*'|"[^"]*"|\S+)\s+)\s*["']?([^\s"'|;&]+)/g)]
  return targets.some(m => isCodeFile(m[1] ?? ''))
}

/** Meldetext für Claude, wenn der Wächter blockiert. */
export function denyText(file: string, findings: Finding[]): string {
  const list = findings
    .map(f => (f.kind === 'host' ? `- Host: ${f.what}` : `- Cloud-Dienst: ${f.what}`))
    .join('\n')
  return [
    `csv-cockpit DSGVO-Wächter: Änderung an ${file} blockiert.`,
    'Neu eingefügte Verbindung(en) nach außen:',
    list,
    'Das kann personenbezogene Daten an Dritte übertragen. Bitte die Nutzerin fragen.',
    'Ist die Verbindung gewollt und datenschutzrechtlich geklärt, trägt sie den Host unter',
    '"dsgvo.allowHosts" bzw. den Dienst unter "dsgvo.allowServices" in .claude/cockpit.json ein.',
  ].join('\n')
}
