#!/bin/bash
# Crée une archive .zip à côté des éléments sélectionnés : avec Bun (multi-thread, barre oscillante + temps écoulé),
# ou avec 7z si aucun Bun ne sait écrire les zip ou si Bun échoue (vraie barre de progression + temps restant).
[ $# -ge 1 ] || exit 1
command -v zenity >/dev/null || { echo "zenity est requis (sudo apt install zenity)" >&2; exit 1; }

# Affiche le chemin d'un Bun qui sait lire et écrire les zip (Bun.Archive, depuis la 1.4.6) ; Thunar n'a pas forcément nvm dans son PATH
find_bun() {
  local c
  for c in "$(command -v bun 2>/dev/null)" "$HOME/.bun/bin/bun" "$HOME"/.nvm/versions/node/*/bin/bun; do
    [ -n "$c" ] && [ -x "$c" ] || continue
    (cd "$bun_cwd" && "$c" -e 'const b = await new Bun.Archive({ a: "" }, { format: "zip" }).bytes(); process.exit(b[0] === 0x50 && b[1] === 0x4b ? 0 : 1)' </dev/null >/dev/null 2>&1) \
      && { echo "$c"; return 0; }
  done
  return 1
}

# Durée lisible. $1=secondes
dur() {
  if [ "$1" -ge 3600 ]; then printf '%d h %02d min' $(($1 / 3600)) $(($1 % 3600 / 60))
  elif [ "$1" -ge 60 ]; then printf '%d min %02d s' $(($1 / 60)) $(($1 % 60))
  else printf '%d s' "$1"; fi
}

# Arrête 7z (PID écrit dans $1) ; attend que le PID soit connu puis qu'il se termine
stop7z() {
  local pid
  for _ in $(seq 20); do pid="$(cat "$1" 2>/dev/null)"; [ -n "$pid" ] && break; sleep 0.1; done
  [ -n "$pid" ] || return 0
  kill "$pid" 2>/dev/null
  for _ in $(seq 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
}

# Parcourt la sélection et écrit le zip. Les liens sont suivis comme le fait 7z ; un dossier déjà ouvert plus haut
# (boucle de liens) n'est pas reparcouru ; les liens cassés et les fichiers spéciaux sont ignorés.
# Bun démarre dans $bun_cwd puis rejoint le dossier de la sélection (1er argument)
read -r -d '' bun_zip <<'JS'
import { lstat, readdir, realpath, stat } from "node:fs/promises"
const [cwd, out, ...names] = Bun.argv.slice(1)
const files = {}
async function add(path, parents) {
  let info = await lstat(path)
  if (info.isSymbolicLink()) {
    info = await stat(path).catch(() => undefined)
    if (info === undefined) return
  }
  if (info.isDirectory()) {
    const real = await realpath(path)
    if (parents.has(real)) return
    const inside = new Set(parents).add(real)
    const entries = await readdir(path)
    if (entries.length === 0) files[`${path}/`] = ""
    for (const entry of entries) await add(`${path}/${entry}`, inside)
  } else if (info.isFile()) files[path] = Bun.file(path)
}
try {
  process.chdir(cwd)
  for (const name of names) await add(name, new Set())
  await Bun.Archive.write(out, files, { format: "zip" })
} catch (error) {
  console.error(`${error?.code ?? ""} ${error?.message ?? String(error)}${error?.path ? ` (${error.path})` : ""}`.trim())
  process.exit(1)
}
JS

first="${1%/}"; dir="$(cd "$(dirname "$first")" && pwd)" || exit 1
if [ $# -eq 1 ]; then
  b="$(basename "$first")"; [ -d "$first" ] && name="$b" || { name="${b%.*}"; [[ $name == *.tar ]] && name="${name%.*}"; }
else
  name="$(basename "$dir")"
fi
{ [ -n "$name" ] && [ "$name" != "/" ]; } || name="archive"
out="$dir/$name.zip"; n=1
while [ -e "$out" ]; do out="$dir/${name}_$n.zip"; n=$((n+1)); done
names=()
for a in "$@"; do
  a="${a%/}"
  if [ "$(cd "$(dirname "$a")" 2>/dev/null && pwd)" != "$dir" ]; then
    zenity --error --title="Échec de la création" --no-markup --width=500 --text="Les éléments sélectionnés ne sont pas tous dans le même dossier."
    exit 1
  fi
  names+=("./$(basename "$a")")
done
start=$SECONDS
cd "$dir" || exit 1
# L'archive est écrite dans un dossier caché à part : Bun y met aussi son fichier temporaire, tout part au nettoyage
work="$(mktemp -d -p "$dir" ".creation-archive-en-cours.XXXXXX")" || {
  zenity --error --title="Échec de la création" --no-markup --width=500 --text="$(basename "$out") : impossible de créer un dossier temporaire dans $dir (droits ou dossier en lecture seule)."
  exit 1
}
tmp="$work/archive.zip"
# Bun lit le bunfig.toml (preload) et le .env du dossier courant : on le lance toujours depuis ce dossier vide
bun_cwd="$(mktemp -d)" || { rm -rf -- "$work"; exit 1; }
trap '[ -n "$bun_cwd" ] && rm -rf -- "$bun_cwd"; [ -n "$work" ] && rm -rf -- "$work"' EXIT
trap 'exit 1' INT TERM HUP
errf="$(mktemp)"

# Compression avec 7z et vraie barre de progression. Remplit z (code zenity) et rc (code 7z, 0 pour un simple avertissement)
zip_7z() {
  local st pidf cmd
  for cmd in gawk 7z; do
    command -v "$cmd" >/dev/null && continue
    if [ -n "$bun_err" ]; then
      zenity --error --title="Échec de la création" --no-markup --width=500 --text="$(basename "$out") : Bun a échoué et $cmd, requis pour réessayer, est absent (sudo apt install gawk p7zip-full).

$bun_err"
    else
      zenity --error --title="Échec de la création" --no-markup --text="Bun 1.4.6 ou plus, ou $cmd, est requis (sudo apt install gawk p7zip-full)."
    fi
    exit 1
  done
  pidf="$(mktemp)"
  { echo "$BASHPID" > "$pidf"; exec 7z a -tzip -mx=5 -spd -bsp1 -bso1 -- "$tmp" "${names[@]}" 2>"$errf" < /dev/null; } \
  | stdbuf -oL tr '\r\b' '\n\n' \
  | NM="$(basename "$out")" gawk -v start="$(date +%s)" '
      function dur(s,   h, m) {
        h = int(s / 3600); m = int((s % 3600) / 60)
        if (h > 0) return sprintf("%d h %02d min", h, m)
        if (m > 0) return sprintf("%d min %02d s", m, s % 60)
        return sprintf("%d s", s)
      }
      BEGIN { nm = ENVIRON["NM"] }
      match($0, /^ *[0-9]+%/) {
        p = substr($0, RSTART, RLENGTH - 1) + 0
        if (p == last) next
        last = p
        if (p >= 100) next                                  # le 100 final est envoyé quand 7z a fini
        el = systime() - start
        rest = (p > 0 && el >= 2) ? "Restant : " dur(int(el * (100 - p) / p)) : "Restant : calcul…"
        printf "%d\n# %s\\n\\nCompression : %d %%       %s\n", p, nm, p, rest
        fflush()
      }
      END { print 100 }' \
  | { zenity --progress --no-markup --title="Création de l'archive" --text="Préparation…" --percentage=0 --auto-close --width=700 --height=200; z=$?; [ "$z" -eq 0 ] || stop7z "$pidf"; exit "$z"; }
  st=("${PIPESTATUS[@]}")
  rm -f -- "$pidf"
  z=${st[3]}
  # 7z code 1 = simple avertissement (accepté) ; au-delà, vraie erreur
  rc=$((st[0] > 1 ? st[0] : 0))
  engine=7z
}

bun_err=""
bun_bin="$(find_bun)"
if [ -n "$bun_bin" ]; then
  # Bun ne donne pas d'avancement : barre oscillante + temps écoulé
  (cd "$bun_cwd" && exec "$bun_bin" -e "$bun_zip" -- "$dir" "$tmp" "${names[@]}") </dev/null >/dev/null 2>"$errf" &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    printf '# %s\\n\\nCompression…       Écoulé : %s\n' "$(basename "$out")" "$(dur $((SECONDS - start)))"
    sleep 0.2
  done | zenity --progress --pulsate --no-markup --title="Création de l'archive" --text="Préparation…" --auto-close --width=700 --height=200
  z=$?
  if [ "$z" -ne 0 ]; then
    # Annulé ou zenity en échec : on arrête Bun et on attend sa fin avant de nettoyer
    kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
    rc=0
  else
    wait "$pid"; rc=$?
  fi
  engine=Bun
  if [ "$z" -eq 0 ] && [ "$rc" -ne 0 ]; then
    # Nom non UTF-8, fichier illisible… : 7z sait passer outre, il repart d'un dossier de travail vide
    bun_err="$(tail -n 3 "$errf")"
    echo "Bun n'a pas pu créer $(basename "$out") (code $rc), nouvel essai avec 7z : $bun_err" >&2
    find "$work" -mindepth 1 -delete
    zip_7z
  fi
else
  zip_7z
fi
if [ "$z" -gt 1 ]; then
  # zenity n'a pas pu s'afficher (pas d'écran, crash) : on ne le confond pas avec une annulation
  echo "zenity a échoué (code $z) pendant la création de $(basename "$out")" >&2
elif [ "$z" -eq 1 ]; then
  : # Annulé : le dossier de travail part au nettoyage
elif [ "$rc" -ne 0 ]; then
  zenity --error --title="Échec de la création" --no-markup --width=500 --text="$(basename "$out") : la compression avec $engine a échoué (code $rc).

$(tail -n 5 "$errf")"
else
  # Un fichier du même nom a pu apparaître pendant la compression
  while [ -e "$out" ]; do out="$dir/${name}_$n.zip"; n=$((n+1)); done
  if ! mv -n -- "$tmp" "$out" || [ -e "$tmp" ]; then
    zenity --error --title="Échec de la création" --no-markup --width=500 --text="$(basename "$out") : impossible de finaliser l'archive.
Le fichier temporaire est conservé : $tmp"
    work=""
  fi
fi
rm -f -- "$errf"
