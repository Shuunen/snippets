/* v8 ignore start */
import type { Config } from '../core/types'
import { dconfLocal } from './dconf'

export type Platform = {
  /** where this platform keeps application settings */ appData: string
  /** the current user's home directory */ home: string
  isWindows: boolean
}

/**
 * This machine's home directory, or an empty string when the environment doesn't say
 * @returns the home directory path
 */
export function homeDir(): string {
  return process.env.HOME ?? ''
}

/**
 * Work out this machine's home and app-data directories, and whether it's Windows
 * @returns the detected platform
 */
export function detectPlatform(): Platform {
  const home = homeDir()
  const isWindows = process.env.APPDATA !== undefined
  const appData = process.env.APPDATA ?? (process.platform === 'darwin' ? `${home}Library/Preferences` : `${home}/.config`)
  return { appData, home, isWindows }
}

/**
 * The configs backed up on every platform
 * @param platform - the detected platform
 * @returns the shared configs
 */
function sharedConfigs(platform: Platform): Config[] {
  const { appData, home } = platform
  return [
    { local: `${home}/.bash_aliases` },
    { local: `${home}/.aria2/aria2.conf` },
    { local: `${appData}/Code/User/keybindings.json`, renameTo: 'vscode-keybindings.json' },
    { local: `${appData}/Code/User/settings.json`, renameTo: 'vscode-settings.json' },
    // { local: `${appData}/HandBrake/presets.json`, renameTo: 'handbrake-presets.json' },
    // { local: `${appData}/HandBrake/settings.json`, renameTo: 'handbrake-settings.json' },
    { local: `${appData}/kupfer/kupfer.cfg` },
    { local: `${appData}/mpv/mpv.conf` },
    {
      local: `${appData}/qBittorrent/qBittorrent.conf`,
      removeBlocksMatching: [/(?<block>TorrentCreator|Dialog)\]/u],
      removeLinesMatching: [/@Size/, /(?<qt>Qt6|qt5)/, /(?<setting>Cookies|CurrentTab|FileLogger\\Path|geometry|LastDir|LastViewedPage|SavePathHistory|Sizes|Width)=/],
    },
    { local: `${home}/.gitconfig-anatec` },
    { local: `${home}/.gitconfig-collectif-energie` },
    { local: `${home}/.gitconfig-github` },
    { local: `${home}/.gitconfig` },
    { local: `${home}/.gitignore` },
    { local: `${home}/.local/share/qBittorrent/themes/qbittorrent-darkstylesheet.qbtheme` },
    { local: `${home}/.profile` },
    { local: `${home}/.claude/CLAUDE.md`, renameTo: 'claude-md.md' },
    { local: `${home}/.claude/RTK.md`, renameTo: 'claude-rtk.md' },
    { local: `${home}/.claude/settings.json`, renameTo: 'claude-settings.json' },
    { local: `${home}/.claude/statusline-command.sh`, renameTo: 'claude-status-line.sh' },
    { local: `${home}/.claude/hooks/bootstrap.sh`, renameTo: 'claude-hook-bootstrap.sh' },
    { local: `${home}/.claude/hooks/check-before-commit.sh`, renameTo: 'claude-hook-check-before-commit.sh' },
    { local: `${home}/.claude/hooks/format-after-edit.sh`, renameTo: 'claude-hook-format-after-edit.sh' },
    { local: `${home}/.gstack/ship-no-pr-override.sh`, renameTo: 'claude-hook-ship-no-pr-override.sh' },
    { local: `${home}/.claude/skills/interview/SKILL.md`, renameTo: 'claude-skill-interview.md' },
    { local: `${home}/.claude/skills/update-project/SKILL.md`, renameTo: 'claude-skill-update-project.md' },
    { local: `${home}/.claude/skills/fix-projects/SKILL.md`, renameTo: 'claude-skill-fix-projects.md' },
    { local: `${home}/.claude/skills/review-loop/SKILL.md`, renameTo: 'claude-skill-review-loop.md' },
    { local: `${home}/.claude/skills/stuff-finder-add-item/SKILL.md`, renameTo: 'claude-skill-stuff-finder-add-item.md' },
    { local: `${home}/.config/autostart/xbox-controller-driver.desktop`, renameTo: 'autostart-xbox.desktop' },
    // { local: `${home}/repo-checker.config.js` },
  ]
}

/**
 * The configs only backed up on Windows
 * @param platform - the detected platform
 * @returns the windows-only configs
 */
function windowsConfigs(platform: Platform): Config[] {
  const { appData, home } = platform
  return [
    { local: `${home}/.bashrc`, renameTo: '.bashrc-windows' },
    {
      local: `${appData}/Launchy/launchy.ini`,
      removeLinesAfter: /\[History\]/u,
      removeLinesMatching: [/^(?:pos=|proxyType=)/u],
    },
    { local: 'D:/Apps/Espanso/.espanso/config/default.yml', renameTo: 'espanso-config.yml' },
    { local: 'D:/Apps/Espanso/.espanso/match/base.yml', renameTo: 'espanso-match.yml' },
    {
      local: `${appData}/Greenshot/Greenshot.ini`,
      removeLinesAfter: /PowerpointSlideLayout=ppLayoutPictureWithCaption/u,
      removeLinesMatching: [/^(?:BaseIconSize|ImgurUploadHistory|LastCapturedRegion|LastSaveWithVersion|LastUpdateCheck|OutputFileAsFull|OutputFilePath|DeletedBuildInCommands|Win10BorderCrop|Commands=)/u, /MS Paint/u, /Paint\.NET/u],
    },
  ]
}

/**
 * The configs only backed up on Linux
 * @param platform - the detected platform
 * @returns the linux-only configs
 */
function linuxConfigs(platform: Platform): Config[] {
  const { home } = platform
  const applications = `${home}/.local/share/applications`
  const desktopFiles = ['add-stuff', 'app-image-pool', 'appimagekit-photopea', 'boxy', 'electorrent', 'font-base', 'imagine', 'isolate-lines-clipboard', 'league-of-legends', 'lol-practice-5v5', 'stuff-finder']
  return [
    { local: `${home}/.bashrc`, renameTo: '.bashrc-linux' },
    { local: `${home}/.config/autostart/xbox-controller-driver.desktop` },
    { local: `${home}/.config/ulauncher/scripts.json`, renameTo: 'ulauncher-scripts.json' },
    ...desktopFiles.map(name => ({ local: `${applications}/${name}.desktop` })),
    // the PWA id differs per machine, repo-check-launch writes these lines itself
    { local: `${applications}/repo-check.desktop`, removeLinesMatching: [/^(?:Icon|StartupWMClass)=/u] },
    { local: `${home}/.local/share/kio/servicemenus/take-screenshot.desktop` },
    { local: `${home}/.config/monitors.xml`, renameTo: 'linux-monitors.xml' },
    // gnome settings live in dconf, not in a file : the VRR (g-sync) switch is in there
    { local: dconfLocal('/org/gnome/mutter/'), renameTo: 'gnome-mutter.dconf.ini' },
    { local: `${home}/.config/xfce4/helpers.rc`, renameTo: 'xfce4-helpers.rc' },
    { local: `${home}/.config/Thunar/uca.xml`, renameTo: 'thunar-user-actions.xml' },
    { local: `${home}/.local/bin/copy-path`, renameTo: 'thunar-copy-path.sh' },
    { local: `${home}/.local/bin/extract-progress`, renameTo: 'thunar-extract-progress.sh' },
    { local: `${home}/.local/bin/create-archive-progress`, renameTo: 'thunar-create-archive-progress.sh' },
    { local: `${home}/.local/bin/repo-check-launch`, renameTo: 'repo-check-launch.sh' },
    { local: `${home}/.local/bin/zenity-askpass`, renameTo: 'zenity-askpass.sh' },
    // { local: `${home}/.local/share/nautilus/scripts/Shrink all pdf` },
    // { local: `${home}/.local/share/nautilus/scripts/Take screenshot` },
    { local: `${home}/.config/espanso/config/default.yml`, renameTo: 'espanso-config.yml' },
    { local: `${home}/.config/espanso/match/base.yml`, renameTo: 'espanso-match.yml' },
  ]
}

/**
 * Every config to back up on this machine
 * @param platform - the detected platform
 * @returns the configs, shared ones first
 */
export function getConfigs(platform: Platform): Config[] {
  return [...sharedConfigs(platform), ...(platform.isWindows ? windowsConfigs(platform) : linuxConfigs(platform))]
}
