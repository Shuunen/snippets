import { spawnSync } from 'node:child_process'
import { logger } from '../core/logger'

/** what a "local file path" starts with when it points into the dconf database instead of the disk */
const prefix = 'dconf:'

/**
 * Build the pseudo file path of a dconf folder, so it can be used wherever a local file path is expected
 * @param dconfPath - the dconf folder, like `/org/gnome/mutter/`
 * @returns the pseudo file path
 * @example dconfLocal('/org/gnome/mutter/') // 'dconf:/org/gnome/mutter/'
 */
export function dconfLocal(dconfPath: string): string {
  return `${prefix}${dconfPath}`
}

/**
 * Whether a local file path points into the dconf database
 * @param filepath - the file path
 * @returns true if it is a dconf pseudo path
 */
export function isDconf(filepath: string): boolean {
  return filepath.startsWith(prefix)
}

/**
 * Get the dconf folder out of a pseudo file path
 * @param filepath - the pseudo file path
 * @returns the dconf folder
 * @example dconfFolder('dconf:/org/gnome/mutter/') // '/org/gnome/mutter/'
 */
export function dconfFolder(filepath: string): string {
  return filepath.slice(prefix.length)
}

/**
 * A shell command that shows how a backup file differs from its dconf folder, as there is no live file to give to `merge`
 * @param backupFile - the backup file path
 * @param filepath - the dconf pseudo file path
 * @returns the command, to run in bash
 * @example dconfCompareCommand('configs/files/gnome-mutter.dconf.ini', 'dconf:/org/gnome/mutter/') // 'diff configs/files/gnome-mutter.dconf.ini <(dconf dump /org/gnome/mutter/)'
 */
export function dconfCompareCommand(backupFile: string, filepath: string): string {
  return `diff '${backupFile}' <(dconf dump '${dconfFolder(filepath)}')`
}

/** runs one dconf command, the seam that lets tests replace the real binary */
export type DconfRunner = (args: string[], input?: string) => { isOk: boolean; stdout: string }

/**
 * Run the real dconf binary
 * @param args - the dconf arguments
 * @param input - the text sent on stdin, if any
 * @returns whether dconf succeeded and what it printed
 */
/* v8 ignore next */
const runDconf: DconfRunner = (args, input) => {
  const result = spawnSync('dconf', args, { encoding: 'utf8', input })
  return { isOk: result.status === 0, stdout: result.stdout ?? '' }
}

/**
 * Dump a dconf folder as text (INI format), an empty string meaning the folder holds nothing
 * @param filepath - the dconf pseudo file path
 * @param run - runs one dconf command
 * @returns the dump
 * @throws {Error} when dconf is missing or fails, so a failed dump is never mistaken for an empty folder
 */
export function readDconf(filepath: string, run: DconfRunner = runDconf): string {
  const result = run(['dump', dconfFolder(filepath)])
  if (!result.isOk) throw new Error(`dconf dump failed for ${filepath}`)
  return result.stdout
}

/**
 * List the full dconf key paths of a dump
 * @param folder - the dconf folder the dump comes from
 * @param dump - the dump (INI format)
 * @returns the key paths
 * @example dconfKeys('/a/', '[/]\nx=1\n[b]\ny=2') // ['/a/x', '/a/b/y']
 */
export function dconfKeys(folder: string, dump: string): string[] {
  const keys: string[] = []
  let section = ''
  for (const line of dump.split(/\r?\n/u)) {
    const header = /^\[(?<name>.*)\]$/u.exec(line)?.groups?.name
    if (header !== undefined) section = header === '/' ? '' : `${header}/`
    else if (/^[\w-]+=/u.test(line)) keys.push(`${folder}${section}${line.slice(0, line.indexOf('='))}`)
  }
  return keys
}

/**
 * Make a dconf folder hold exactly the given dump : the dump is loaded first (so a refused dump changes nothing),
 * then the keys the old content had and the dump lacks are reset
 * @param folder - the dconf folder
 * @param rawContent - the dump to load, windows line endings are fine
 * @param run - runs one dconf command
 * @returns true if the folder now holds exactly the dump, false if dconf refused something
 */
export function replaceDconf(folder: string, rawContent: string, run: DconfRunner = runDconf): boolean {
  const content = rawContent.replaceAll('\r\n', '\n')
  const backup = run(['dump', folder])
  if (!backup.isOk || !run(['load', folder], content).isOk) return false
  const kept = new Set(dconfKeys(folder, content))
  const isCleaned = dconfKeys(folder, backup.stdout)
    .filter(key => !kept.has(key))
    .every(key => run(['reset', key]).isOk)
  if (isCleaned) return true
  // a reset failed halfway : put the old content back, and drop the keys only the new content brought
  if (!run(['load', folder], backup.stdout).isOk) logger.error(`dconf ${folder} is left half-changed : the old content could not be loaded back`)
  const previous = new Set(dconfKeys(folder, backup.stdout))
  for (const key of kept) if (!previous.has(key)) run(['reset', key])
  return false
}

/**
 * Load a text dump into a dconf folder, making it identical to the dump
 * @param filepath - the dconf pseudo file path
 * @param content - the dump to load
 * @returns true if dconf accepted it
 */
/* v8 ignore next */
export function writeDconf(filepath: string, content: string): boolean {
  return replaceDconf(dconfFolder(filepath), content)
}
