import { type DconfRunner, dconfCompareCommand, dconfFolder, dconfKeys, dconfLocal, isDconf, readDconf, replaceDconf } from './dconf'

/**
 * A fake dconf that records every command and refuses the ones whose first word is listed
 * @param refused - the commands to refuse
 * @param dump - what `dconf dump` prints
 * @returns the runner and the commands it received
 */
function fakeRunner(refused: string[] = [], dump = 'old') {
  const calls: string[] = []
  const run: DconfRunner = (args, input) => {
    calls.push([...args, ...(input === undefined ? [] : [`<${input}>`])].join(' '))
    return { isOk: !refused.includes(args[0] ?? ''), stdout: args[0] === 'dump' ? dump : '' }
  }
  return { calls, run }
}

describe('sync dconf', () => {
  it('replaceDconf loads the new content then resets the keys it lacks', () => {
    const { calls, run } = fakeRunner([], '[/]\nkeep=1\ngone=2\n[sub]\nold=3')
    expect(replaceDconf('/a/', '[/]\nkeep=1', run)).toBe(true)
    expect(calls).toStrictEqual(['dump /a/', 'load /a/ <[/]\nkeep=1>', 'reset /a/gone', 'reset /a/sub/old'])
  })

  it('replaceDconf loads the old content back when a reset fails', () => {
    const { calls, run } = fakeRunner(['reset'], '[/]\ngone=2\nsame=1')
    expect(replaceDconf('/a/', '[/]\nnew=1\nsame=1', run)).toBe(false)
    expect(calls).toStrictEqual(['dump /a/', 'load /a/ <[/]\nnew=1\nsame=1>', 'reset /a/gone', 'load /a/ <[/]\ngone=2\nsame=1>', 'reset /a/new'])
  })

  it('replaceDconf still returns false when the rollback load fails too', () => {
    let loads = 0
    const run: DconfRunner = args => {
      if (args[0] === 'load') loads += 1
      return { isOk: args[0] === 'dump' || (args[0] === 'load' && loads === 1), stdout: args[0] === 'dump' ? '[/]\ngone=2' : '' }
    }
    expect(replaceDconf('/a/', '[/]\nnew=1', run)).toBe(false)
    expect(loads).toBe(2)
  })

  it('replaceDconf changes nothing when the new content is refused', () => {
    const { calls, run } = fakeRunner(['load'])
    expect(replaceDconf('/a/', 'new', run)).toBe(false)
    expect(calls).toStrictEqual(['dump /a/', 'load /a/ <new>'])
  })

  it('replaceDconf touches nothing when the old content cannot be dumped', () => {
    const { calls, run } = fakeRunner(['dump'])
    expect(replaceDconf('/a/', 'new', run)).toBe(false)
    expect(calls).toStrictEqual(['dump /a/'])
  })

  it('readDconf throws when the dump fails instead of returning an empty folder', () => {
    const { run } = fakeRunner(['dump'])
    expect(() => readDconf('dconf:/a/', run)).toThrow('dconf dump failed')
  })

  it('readDconf returns the dump text', () => {
    const { run } = fakeRunner()
    expect(readDconf('dconf:/a/', run)).toBe('old')
  })

  it('dconfKeys reads windows line endings', () => {
    expect(dconfKeys('/a/', '[b]\r\ny=2\r\n')).toStrictEqual(['/a/b/y'])
  })

  it('dconfKeys ignores blank and comment lines', () => {
    expect(dconfKeys('/a/', '# note\n\n[/]\nx=1')).toStrictEqual(['/a/x'])
  })

  it('dconfKeys lists full key paths, root section included', () => {
    expect(dconfKeys('/a/', '[/]\nx=1\n[b]\ny=2')).toStrictEqual(['/a/x', '/a/b/y'])
  })

  it('dconfLocal builds a pseudo file path from a dconf folder', () => {
    expect(dconfLocal('/org/gnome/mutter/')).toBe('dconf:/org/gnome/mutter/')
  })

  it('dconfFolder gets the dconf folder back from a pseudo file path', () => {
    expect(dconfFolder(dconfLocal('/org/gnome/mutter/'))).toBe('/org/gnome/mutter/')
  })

  it('dconfCompareCommand diffs the backup file against a dump of the dconf folder', () => {
    expect(dconfCompareCommand('configs/files/mutter.ini', dconfLocal('/org/gnome/mutter/'))).toBe("diff 'configs/files/mutter.ini' <(dconf dump '/org/gnome/mutter/')")
  })

  it('isDconf recognizes a dconf pseudo file path', () => {
    expect(isDconf('dconf:/org/gnome/mutter/')).toBe(true)
  })

  it('isDconf rejects a real file path', () => {
    expect(isDconf('/home/me/.config/mpv/mpv.conf')).toBe(false)
  })
})
