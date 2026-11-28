// Git-Leitplanken: prüft Shell-Befehle, bevor sie laufen.
// Reine Funktionen ohne Zugriff auf $, damit sie einzeln testbar sind.
import { DANGEROUS_RM_TARGETS, SECRET_FILE_PATTERNS } from './config'

export type Violation = { rule: string; reason: string }
export type GuardContext = { branch?: string; protectedBranches: readonly string[] }

/** Teilt eine Befehlszeile an ; && || | und Zeilenumbrüchen. */
export function splitSegments(command: string): string[] {
  return command.split(/&&|\|\||[;|\n]/).map(s => s.trim()).filter(Boolean)
}

/** Einfache Zerlegung in Wörter; Anführungszeichen halten Wörter zusammen. */
export function tokenize(segment: string): string[] {
  const out: string[] = []
  for (const m of segment.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) out.push(m[1] ?? m[2] ?? m[3] ?? '')
  return out
}

/** Liefert [Unterbefehl, Argumente] für git, auch bei `git -C pfad ...`. */
function gitParts(tokens: string[]): [string, string[]] | undefined {
  let i = tokens.findIndex(t => t === 'git' || t.endsWith('/git'))
  if (i < 0) return undefined
  i++
  while (tokens[i]?.startsWith('-')) i += tokens[i] === '-C' || tokens[i] === '-c' ? 2 : 1
  const sub = tokens[i]
  return sub === undefined ? undefined : [sub, tokens.slice(i + 1)]
}

const hasShortFlag = (args: string[], letter: string) =>
  args.some(a => /^-[a-zA-Z]+$/.test(a) && a.includes(letter))

const branchOf = (ref: string) => ref.replace(/^\+/, '').replace(/^refs\/heads\//, '')

/** Prüft einen einzelnen Befehlsteil gegen alle Leitplanken. */
export function checkSegment(segment: string, ctx: GuardContext): Violation[] {
  const tokens = tokenize(segment)
  const v: Violation[] = []

  // L8: rm -rf auf gefährliche Ziele
  if (tokens[0] === 'rm' || tokens[0] === 'sudo' && tokens[1] === 'rm') {
    const args = tokens.slice(tokens[0] === 'rm' ? 1 : 2)
    const recursive = hasShortFlag(args, 'r') || hasShortFlag(args, 'R') || args.includes('--recursive')
    const force = hasShortFlag(args, 'f') || args.includes('--force')
    const targets = args.filter(a => !a.startsWith('-'))
    if (recursive && force && targets.some(t => DANGEROUS_RM_TARGETS.includes(t))) {
      v.push({ rule: 'rm-rf', reason: 'rm -rf auf Wurzel-, Home-, Projekt- oder .git-Ordner' })
    }
  }

  const parts = gitParts(tokens)
  if (!parts) return v
  const [sub, args] = parts
  const positional = args.filter(a => !a.startsWith('-'))

  if (sub === 'push') {
    const refs = positional.slice(1)
    // L1: Push auf geschützte Branches
    const targetsProtected = refs.some(r => {
      const dst = branchOf(r.includes(':') ? r.split(':')[1] ?? '' : r)
      return ctx.protectedBranches.includes(dst)
    })
    const implicitProtected = refs.length === 0 && !!ctx.branch && ctx.protectedBranches.includes(ctx.branch)
    if (targetsProtected || implicitProtected || args.includes('--all') || args.includes('--mirror')) {
      v.push({ rule: 'push-protected', reason: `Push auf geschützten Branch (${ctx.protectedBranches.join(', ')})` })
    }
    // L2: Force-Push (--force-with-lease bleibt erlaubt)
    if (args.includes('--force') || hasShortFlag(args, 'f') || refs.some(r => r.startsWith('+'))) {
      v.push({ rule: 'force-push', reason: 'Force-Push überschreibt fremde Arbeit; nur --force-with-lease ist erlaubt' })
    }
    // L3: Remote-Branch löschen
    if (args.includes('--delete') || hasShortFlag(args, 'd') || refs.some(r => r.startsWith(':'))) {
      v.push({ rule: 'push-delete', reason: 'Löschen eines Remote-Branches' })
    }
  }

  // L4: Arbeit unwiderruflich verwerfen
  if (sub === 'reset' && args.includes('--hard')) v.push({ rule: 'discard', reason: 'git reset --hard verwirft ungesicherte Änderungen' })
  if (sub === 'clean' && (hasShortFlag(args, 'f') || args.includes('--force'))) v.push({ rule: 'discard', reason: 'git clean -f löscht ungetrackte Dateien' })
  if (sub === 'checkout' && args.includes('--') && positional.includes('.') || sub === 'checkout' && args[0] === '.') {
    v.push({ rule: 'discard', reason: 'git checkout . verwirft alle Änderungen' })
  }
  if (sub === 'restore' && !args.includes('--staged')) v.push({ rule: 'discard', reason: 'git restore verwirft Änderungen im Arbeitsordner' })
  if (sub === 'stash' && (positional[0] === 'drop' || positional[0] === 'clear')) v.push({ rule: 'discard', reason: 'git stash drop/clear löscht gesicherte Zwischenstände' })
  if (sub === 'branch' && (args.includes('-D') || args.includes('--delete') && args.includes('--force'))) v.push({ rule: 'discard', reason: 'git branch -D löscht einen Branch samt nicht gemergter Commits' })
  if (sub === 'filter-branch' || sub === 'filter-repo') v.push({ rule: 'discard', reason: 'Umschreiben der gesamten Historie' })

  // L5: Prüfungen umgehen
  if ((sub === 'commit' || sub === 'push') && (args.includes('--no-verify') || sub === 'commit' && hasShortFlag(args, 'n'))) {
    v.push({ rule: 'no-verify', reason: '--no-verify überspringt die Prüf-Hooks' })
  }

  // L7a: Geheimnisse beim Hinzufügen
  if (sub === 'add') {
    if (hasShortFlag(args, 'f') || args.includes('--force')) v.push({ rule: 'secrets', reason: 'git add -f fügt Dateien hinzu, die .gitignore bewusst ausschließt' })
    const secret = positional.find(isSecretFile)
    if (secret) v.push({ rule: 'secrets', reason: `${secret} enthält vermutlich Zugangsdaten` })
  }

  // L6: Commit-Nachricht
  if (sub === 'commit') {
    const i = args.findIndex(a => a === '-m' || a === '--message')
    const msg = i >= 0 ? args[i + 1] ?? '' : ''
    if (i >= 0 && !msg.includes('$(') && isWeakMessage(msg)) {
      v.push({ rule: 'commit-message', reason: `Commit-Nachricht "${msg}" sagt nicht, was sich ändert (mind. 10 Zeichen, kein wip/fix/update allein)` })
    }
  }
  return v
}

/** Nichtssagende Commit-Nachricht? */
export function isWeakMessage(msg: string): boolean {
  const m = msg.trim()
  return m.length < 10 || /^(wip|fix|fixes|update|updates|changes|test|tmp|asdf|commit|stuff|\.+)$/i.test(m)
}

/** Datei mit vermutlichen Zugangsdaten? */
export function isSecretFile(path: string): boolean {
  return SECRET_FILE_PATTERNS.some(re => re.test(path))
}

/** Modellkennungen gehören nicht in Commits. */
export function hasModelId(text: string): boolean {
  return /\bclaude-(opus|sonnet|haiku|fable|instant)[-\w.]*/i.test(text)
}

/** Prüft eine ganze Befehlszeile. */
export function checkCommand(command: string, ctx: GuardContext): Violation[] {
  const v = splitSegments(command).flatMap(s => checkSegment(s, ctx))
  // L6b: über die ganze Zeile, weil Nachrichten oft per Heredoc über mehrere Zeilen kommen
  if (/\bgit\b[^\n]*\bcommit\b/.test(command) && hasModelId(command)) {
    v.push({ rule: 'commit-message', reason: 'Commit-Nachricht enthält eine Modellkennung (claude-...)' })
  }
  return v
}

/** Ist in der Zeile ein git commit enthalten? Dann prüft register.ts die vorgemerkten Dateien. */
export function isCommit(command: string): boolean {
  return splitSegments(command).some(s => gitParts(tokenize(s))?.[0] === 'commit')
}

/** Meldetext für Claude, wenn eine Leitplanke greift. */
export function denyText(violations: Violation[]): string {
  return [
    'csv-cockpit Git-Leitplanke: Befehl blockiert.',
    ...violations.map(x => `- [${x.rule}] ${x.reason}`),
    'Wenn das wirklich gewollt ist: die Nutzerin fragen. Sie kann mit /cockpit-freigabe',
    'den nächsten blockierten Befehl einmalig für 10 Minuten freigeben.',
  ].join('\n')
}
