import { dconfFolder, dconfLocal, isDconf } from './dconf'

describe('sync dconf', () => {
  it('dconfLocal builds a pseudo file path from a dconf folder', () => {
    expect(dconfLocal('/org/gnome/mutter/')).toBe('dconf:/org/gnome/mutter/')
  })

  it('dconfFolder gets the dconf folder back from a pseudo file path', () => {
    expect(dconfFolder(dconfLocal('/org/gnome/mutter/'))).toBe('/org/gnome/mutter/')
  })

  it('isDconf recognizes a dconf pseudo file path', () => {
    expect(isDconf('dconf:/org/gnome/mutter/')).toBe(true)
  })

  it('isDconf rejects a real file path', () => {
    expect(isDconf('/home/me/.config/mpv/mpv.conf')).toBe(false)
  })
})
