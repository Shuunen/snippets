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
 * Dump a dconf folder as text (INI format), an empty string if the folder holds nothing or dconf is missing
 * @param filepath the dconf pseudo file path
 * @returns the dump
 */
/* v8 ignore next */
export function readDconf(filepath: string): string {
  const result = spawnSync('dconf', ['dump', dconfFolder(filepath)], { encoding: 'utf8' })
  return result.status === 0 ? result.stdout : ''
}

/**
 * Load a text dump into a dconf folder, keys missing from the dump are left as they are
 * @param filepath the dconf pseudo file path
 * @param content the dump to load
 * @returns true if dconf accepted it
 */
/* v8 ignore next */
export function writeDconf(filepath: string, content: string): boolean {
  return spawnSync('dconf', ['load', dconfFolder(filepath)], { encoding: 'utf8', input: content }).status === 0
}
