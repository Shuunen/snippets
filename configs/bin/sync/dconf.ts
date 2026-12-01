import { spawnSync } from 'node:child_process'

/** what a "local file path" starts with when it points into the dconf database instead of the disk */
const prefix = 'dconf:'

/**
 * Build the pseudo file path of a dconf folder, so it can be used wherever a local file path is expected
 * @param dconfPath the dconf folder, like `/org/gnome/mutter/`
 * @returns the pseudo file path
 * @example dconfLocal('/org/gnome/mutter/') // 'dconf:/org/gnome/mutter/'
 */
export function dconfLocal(dconfPath: string): string {
  return `${prefix}${dconfPath}`
}

/**
 * Whether a local file path points into the dconf database
 * @param filepath the file path
 * @returns true if it is a dconf pseudo path
 */
export function isDconf(filepath: string): boolean {
  return filepath.startsWith(prefix)
}

/**
 * Get the dconf folder out of a pseudo file path
 * @param filepath the pseudo file path
 * @returns the dconf folder
 * @example dconfFolder('dconf:/org/gnome/mutter/') // '/org/gnome/mutter/'
 */
export function dconfFolder(filepath: string): string {
  return filepath.slice(prefix.length)
}

/**
 * A shell command that shows how a backup file differs from its dconf folder, as there is no live file to give to `merge`
 * @param backupFile the backup file path
 * @param filepath the dconf pseudo file path
 * @returns the command, to run in bash
 * @example dconfCompareCommand('configs/files/gnome-mutter.dconf.ini', 'dconf:/org/gnome/mutter/') // 'diff configs/files/gnome-mutter.dconf.ini <(dconf dump /org/gnome/mutter/)'
 */
export function dconfCompareCommand(backupFile: string, filepath: string): string {
  return `diff ${backupFile} <(dconf dump ${dconfFolder(filepath)})`
}

/** runs one dconf command, the seam that lets tests replace the real binary */
export type DconfRunner = (args: string[], input?: string) => { isOk: boolean; stdout: string }

/**
 * Run the real dconf binary
 * @param args the dconf arguments
 * @param input the text sent on stdin, if any
 * @returns whether dconf succeeded and what it printed
 */
/* v8 ignore next */
const runDconf: DconfRunner = (args, input) => {
  const result = spawnSync('dconf', args, { encoding: 'utf8', input })
  return { isOk: result.status === 0, stdout: result.stdout ?? '' }
}

/**
 * Dump a dconf folder as text (INI format), an empty string if the folder holds nothing or dconf is missing
 * @param filepath the dconf pseudo file path
 * @returns the dump
 */
/* v8 ignore next */
export function readDconf(filepath: string): string {
  const result = runDconf(['dump', dconfFolder(filepath)])
  return result.isOk ? result.stdout : ''
}

/**
 * Make a dconf folder hold exactly the given dump : it is emptied first, so keys missing from the dump are
 * removed too. The previous content is dumped beforehand and loaded back if the new one is refused
 * @param folder the dconf folder
 * @param content the dump to load
 * @param run runs one dconf command
 * @returns true if the folder now holds exactly the dump, false if nothing changed or the old content was restored
 */
export function replaceDconf(folder: string, content: string, run: DconfRunner = runDconf): boolean {
  const backup = run(['dump', folder])
  if (!backup.isOk || !run(['reset', '-f', folder]).isOk) return false
  if (run(['load', folder], content).isOk) return true
  run(['load', folder], backup.stdout)
  return false
}

/**
 * Load a text dump into a dconf folder, making it identical to the dump
 * @param filepath the dconf pseudo file path
 * @param content the dump to load
 * @returns true if dconf accepted it
 */
/* v8 ignore next */
export function writeDconf(filepath: string, content: string): boolean {
  return replaceDconf(dconfFolder(filepath), content)
}
