import { type DconfRunner, dconfCompareCommand, dconfFolder, dconfLocal, isDconf, replaceDconf } from './dconf'

/**
 * A fake dconf that records every command and refuses the ones whose first word is listed
 * @param refused the commands to refuse
 * @returns the runner and the commands it received
 */
function fakeRunner(refused: string[] = []) {
  const calls: string[] = []
  const run: DconfRunner = (args, input) => {
    calls.push([...args, ...(input === undefined ? [] : [`<${input}>`])].join(' '))
    return { isOk: !refused.includes(args[0] ?? ''), stdout: args[0] === 'dump' ? 'old' : '' }
  }
  return { calls, run }
}

describe('sync dconf', () => {
  it('replaceDconf empties the folder before loading the new content', () => {
    const { calls, run } = fakeRunner()
    expect(replaceDconf('/a/', 'new', run)).toBe(true)
    expect(calls).toStrictEqual(['dump /a/', 'reset -f /a/', 'load /a/ <new>'])
  })

  it('replaceDconf loads the old content back when the new one is refused', () => {
    const { calls, run } = fakeRunner(['load'])
    expect(replaceDconf('/a/', 'new', run)).toBe(false)
    expect(calls).toStrictEqual(['dump /a/', 'reset -f /a/', 'load /a/ <new>', 'load /a/ <old>'])
  })

  it('replaceDconf touches nothing when the old content cannot be dumped', () => {
    const { calls, run } = fakeRunner(['dump'])
    expect(replaceDconf('/a/', 'new', run)).toBe(false)
    expect(calls).toStrictEqual(['dump /a/'])
  })

  it('replaceDconf gives up when the folder cannot be emptied', () => {
    const { calls, run } = fakeRunner(['reset'])
    expect(replaceDconf('/a/', 'new', run)).toBe(false)
    expect(calls).toStrictEqual(['dump /a/', 'reset -f /a/'])
  })

  it('dconfLocal builds a pseudo file path from a dconf folder', () => {
    expect(dconfLocal('/org/gnome/mutter/')).toBe('dconf:/org/gnome/mutter/')
  })

  it('dconfFolder gets the dconf folder back from a pseudo file path', () => {
    expect(dconfFolder(dconfLocal('/org/gnome/mutter/'))).toBe('/org/gnome/mutter/')
  })

  it('dconfCompareCommand diffs the backup file against a dump of the dconf folder', () => {
    expect(dconfCompareCommand('configs/files/mutter.ini', dconfLocal('/org/gnome/mutter/'))).toBe('diff configs/files/mutter.ini <(dconf dump /org/gnome/mutter/)')
  })

  it('isDconf recognizes a dconf pseudo file path', () => {
    expect(isDconf('dconf:/org/gnome/mutter/')).toBe(true)
  })

  it('isDconf rejects a real file path', () => {
    expect(isDconf('/home/me/.config/mpv/mpv.conf')).toBe(false)
  })
})
