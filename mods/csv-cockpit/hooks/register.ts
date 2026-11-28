// csv-cockpit: verbindet Sicherungs-Wächter, DSGVO-Wächter und Git-Leitplanken
// mit den Ereignissen von Claude Code.
import type { EngineInterface, Register } from 'claude-code'
import {
  DEFAULT_PROTECTED_BRANCHES, RELEASE_WINDOW_MS, WARN_INTERVAL_MS, type ProjectConfig,
} from './config'
import { bashWritesCode, denyText as dsgvoDeny, findOutbound, isCodeFile, newFindings } from './dsgvo'
import { checkCommand, denyText as gitDeny, isCommit, isSecretFile, type Violation } from './git-guard'

type Git = { branch: string; unpushed: number; changed: number }

// Modulvariablen beginnen bei jedem Neuladen von vorn; das ist hier gewollt.
let releaseUntil = 0
let lastWarn = 0

/** Liest <Projekt>/.claude/cockpit.json; fehlt sie oder ist sie kaputt, gelten die Standards. */
async function projectConfig($: EngineInterface): Promise<ProjectConfig> {
  try {
    const path = `${await $.session.cwd()}/.claude/cockpit.json`
    if (!(await $.fs.exists(path))) return {}
    return JSON.parse(await $.fs.read(path)) as ProjectConfig
  } catch {
    $.ui.toast('csv-cockpit: .claude/cockpit.json ist fehlerhaft, Standardregeln gelten.')
    return {}
  }
}

/** Git-Lage des Projekts; undefined außerhalb eines Repos. */
async function gitState($: EngineInterface): Promise<Git | undefined> {
  const run = (argv: string[]) => $.process.run(['git', ...argv], { timeoutMs: 5000 })
  const inside = await run(['rev-parse', '--is-inside-work-tree']).catch(() => undefined)
  if (!inside || inside.exitCode !== 0) return undefined
  const branch = (await run(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim()
  const ahead = await run(['rev-list', '--count', 'HEAD', '--not', '--remotes'])
  const status = await run(['status', '--porcelain'])
  return {
    branch,
    unpushed: ahead.exitCode === 0 ? Number(ahead.stdout.trim()) || 0 : 0,
    changed: status.stdout.split('\n').filter(Boolean).length,
  }
}

/** Statuszeile: Branch, Sicherungsstand, Wächter. */
async function refreshStatus($: EngineInterface): Promise<Git | undefined> {
  const git = await gitState($).catch(() => undefined)
  if (!git) {
    $.ui.status('Cockpit · kein Git-Repo · DSGVO-Wächter an')
    return undefined
  }
  const parts = [`Cockpit · ${git.branch}`]
  if (git.unpushed) parts.push(`${git.unpushed} nicht gepusht`)
  if (git.changed) parts.push(`${git.changed} geändert`)
  if (!git.unpushed && !git.changed) parts.push('gesichert')
  parts.push('DSGVO an')
  $.ui.status(parts.join(' · '))
  return git
}

/** Nutzt eine offene Freigabe auf; true, wenn eine galt. */
async function useRelease($: EngineInterface): Promise<boolean> {
  if (releaseUntil > (await $.clock.now())) {
    releaseUntil = 0
    $.ui.toast('csv-cockpit: Freigabe verbraucht.')
    return true
  }
  return false
}

/** DSGVO-Wächter für Datei-Änderungen: liefert den Sperrgrund oder undefined. */
async function guardFile($: EngineInterface, file: string, before: () => Promise<string>, after: string) {
  if (!isCodeFile(file) || isOwnFile($, file)) return undefined
  const cfg = await projectConfig($)
  if (cfg.dsgvo?.enabled === false) return undefined
  const found = newFindings(await before(), after, cfg.dsgvo?.allowHosts, cfg.dsgvo?.allowServices)
  return found.length ? dsgvoDeny(file, found) : undefined
}

/** Eigene Dateien des Mods prüft der Wächter nicht, sonst blockiert er seine eigene Musterliste. */
function isOwnFile($: EngineInterface, path: string) {
  return path.startsWith($.plugin.root)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({
      name: 'cockpit-freigabe',
      description: 'Gibt den nächsten von einer Git-Leitplanke blockierten Befehl einmalig frei (10 Minuten)',
    })
    await $.command.register({ name: 'cockpit', description: 'Zeigt den Sicherungsstand und die aktiven Regeln' })
    await refreshStatus($)
    return result
  })

  // Freigabe nur durch einen Menschen, nie durch ein anderes Plugin
  on('command.run', { command: 'cockpit-freigabe' }, async ($, e) => {
    if (e.origin.kind === 'plugin') return { text: 'csv-cockpit: Freigaben erteilt nur die Nutzerin selbst.' }
    releaseUntil = (await $.clock.now()) + RELEASE_WINDOW_MS
    return {
      text: 'csv-cockpit: Der nächste blockierte Git-Befehl ist für 10 Minuten einmalig freigegeben.',
      context: ['Die Nutzerin hat den nächsten von csv-cockpit blockierten Git-Befehl einmalig freigegeben.'],
    }
  })

  on('command.run', { command: 'cockpit' }, async $ => {
    const git = await refreshStatus($)
    const cfg = await projectConfig($)
    const lines = git
      ? [`Branch: ${git.branch}`, `Nicht gepusht: ${git.unpushed} Commit(s)`, `Geändert, nicht committet: ${git.changed} Datei(en)`]
      : ['Kein Git-Repository in diesem Ordner.']
    lines.push(
      `DSGVO-Wächter: ${cfg.dsgvo?.enabled === false ? 'aus (per cockpit.json)' : 'an, blockiert'}`,
      `Zusätzlich erlaubte Hosts: ${cfg.dsgvo?.allowHosts?.join(', ') || 'keine'}`,
      `Geschützte Branches: ${(cfg.git?.protectedBranches ?? DEFAULT_PROTECTED_BRANCHES).join(', ')}`,
    )
    return { text: lines.join('\n') }
  })

  const deny = (reason: string) => ({ deny: reason })
  const failClosed = { deny: 'csv-cockpit: Die Prüfung ist fehlgeschlagen, deshalb wurde die Änderung vorsichtshalber blockiert.' }

  on('tool.call', { tool: 'Edit' }, async ($, e, next) => {
    const why = await guardFile($, e.file_path, async () => e.old_string, e.new_string)
    return why ? deny(why) : next(e)
  }).catch(($, e, next) => (next.called ? next(e) : failClosed))

  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    const before = async () => ((await $.fs.exists(e.file_path)) ? $.fs.read(e.file_path) : '')
    const why = await guardFile($, e.file_path, before, e.content)
    return why ? deny(why) : next(e)
  }).catch(($, e, next) => (next.called ? next(e) : failClosed))

  on('tool.call', { tool: 'NotebookEdit' }, async ($, e, next) => {
    const cfg = await projectConfig($)
    if (cfg.dsgvo?.enabled === false) return next(e)
    const found = findOutbound(e.new_source, cfg.dsgvo?.allowHosts, cfg.dsgvo?.allowServices)
    return found.length ? deny(dsgvoDeny(e.notebook_path, found)) : next(e)
  }).catch(($, e, next) => (next.called ? next(e) : failClosed))

  // Git-Leitplanken und DSGVO-Wächter für Shell-Befehle, danach Statuszeile auffrischen
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const cfg = await projectConfig($)
    const git = await gitState($).catch(() => undefined)
    const ctx = { branch: git?.branch, protectedBranches: cfg.git?.protectedBranches ?? DEFAULT_PROTECTED_BRANCHES }
    const violations: Violation[] = checkCommand(e.command, ctx)

    if (git && isCommit(e.command)) {
      const staged = await $.process.run(['git', 'diff', '--cached', '--name-only'], { timeoutMs: 5000 })
      const secrets = staged.stdout.split('\n').filter(isSecretFile)
      if (secrets.length) violations.push({ rule: 'secrets', reason: `Vorgemerkt sind Dateien mit vermutlichen Zugangsdaten: ${secrets.join(', ')}` })
    }
    if (violations.length && !(await useRelease($))) return deny(gitDeny(violations))

    if (cfg.dsgvo?.enabled !== false && bashWritesCode(e.command)) {
      const found = findOutbound(e.command, cfg.dsgvo?.allowHosts, cfg.dsgvo?.allowServices)
      if (found.length) return deny(dsgvoDeny('Shell-Befehl', found))
    }

    const ran = await next(e)
    if (/\bgit\b/.test(e.command)) await refreshStatus($)
    return ran
  }).catch(($, e, next) => (next.called ? next(e) : failClosed))

  // Sicherungs-Wächter: nach jeder Antwort Stand prüfen und bei Bedarf warnen
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) return result
    const git = await refreshStatus($)
    const now = await $.clock.now()
    if (git && (git.unpushed || git.changed) && now - lastWarn > WARN_INTERVAL_MS) {
      lastWarn = now
      const what = [
        git.unpushed ? `${git.unpushed} Commit(s) nicht gepusht` : '',
        git.changed ? `${git.changed} Datei(en) nicht committet` : '',
      ].filter(Boolean).join(', ')
      $.ui.toast(`csv-cockpit: ${what}. Ohne Push geht das verloren, wenn der Container endet.`)
    }
    return result
  })
}
