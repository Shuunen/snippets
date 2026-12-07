#!/bin/bash
# Extrait des archives : Bun pour les .zip (multi-thread, barre oscillante + temps écoulé),
# 7z pour les autres formats ou si Bun échoue (vraie barre de progression + temps restant).
# Les .tar et .tar.gz restent à 7z : Bun les charge entiers en mémoire, 7z les lit en flux.
command -v zenity >/dev/null || { echo "zenity est requis (sudo apt install zenity)" >&2; exit 1; }

# Bun lit le bunfig.toml (preload) et le .env du dossier courant : on le lance toujours depuis ce dossier vide
bun_cwd="$(mktemp -d)" || exit 1
trap 'rm -rf -- "$bun_cwd"' EXIT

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
bun_bin="$(find_bun)"

# Durée lisible. $1=secondes
dur() {
  if [ "$1" -ge 3600 ]; then printf '%d h %02d min' $(($1 / 3600)) $(($1 % 3600 / 60))
  elif [ "$1" -ge 60 ]; then printf '%d min %02d s' $(($1 / 60)) $(($1 % 60))
  else printf '%d s' "$1"; fi
}

# Une passe d'extraction avec Bun, barre oscillante + temps écoulé (Bun ne donne pas d'avancement).
# $1=archive $2=dossier de sortie $3=nom affiché
# Retour : 0 = ok, 1 = échec (on retente avec 7z), 2 = annulé, 3 = zenity en échec
extract_bun() {
  local pid z rc errf start=$SECONDS
  errf="$(mktemp)"
  # Bun démarre dans $bun_cwd puis rejoint le dossier d'appel, pour que les chemins relatifs restent valables
  (cd "$bun_cwd" && exec "$bun_bin" -e '
    const [cwd, archive, dest] = Bun.argv.slice(1)
    try {
      process.chdir(cwd)
      await new Bun.Archive(Bun.file(archive)).extract(dest)
    } catch (error) {
      console.error(`${error?.code ?? ""} ${error?.message ?? String(error)}`.trim())
      process.exit(1)
    }' -- "$PWD" "$1" "$2") </dev/null >/dev/null 2>"$errf" &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    printf '# %s\\n\\nExtraction…       Écoulé : %s\n' "$3" "$(dur $((SECONDS - start)))"
    sleep 0.2
  done | zenity --progress --pulsate --no-markup --title="Extraction en cours" --text="Préparation…" --auto-close --width=700 --height=200
  z=$?
  if [ "$z" -ne 0 ]; then
    # Annulé ou zenity en échec : on arrête Bun et on attend sa fin avant de nettoyer
    kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
    rm -f -- "$errf"
    [ "$z" -eq 1 ] && return 2
    echo "zenity a échoué (code $z) pendant l'extraction de $3" >&2
    return 3
  fi
  wait "$pid"; rc=$?
  if [ "$rc" -ne 0 ]; then
    bun_err="$(tail -n 3 "$errf")"
    echo "Bun n'a pas pu extraire $3 (code $rc), nouvel essai avec 7z : $bun_err" >&2
  fi
  rm -f -- "$errf"
  [ "$rc" -eq 0 ] || return 1
  return 0
}

# Arrête 7z (PID écrit dans $1) ; attend que le PID soit connu puis qu'il se termine
stop7z() {
  local pid
  for _ in $(seq 20); do pid="$(cat "$1" 2>/dev/null)"; [ -n "$pid" ] && break; sleep 0.1; done
  [ -n "$pid" ] || return 0
  kill "$pid" 2>/dev/null
  for _ in $(seq 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
}

# Une passe d'extraction avec 7z et barre de progression. $1=archive $2=dossier de sortie $3=nom affiché
# Retour : 0 = ok, 1 = erreur (déjà affichée), 2 = annulé par l'utilisateur
extract_stage() {
  local st pidf errf cmd
  for cmd in gawk 7z; do
    command -v "$cmd" >/dev/null && continue
    if [ -n "$bun_err" ]; then
      zenity --error --title="Échec de l'extraction" --no-markup --width=500 --text="$3 : Bun a échoué et $cmd, requis pour réessayer, est absent (sudo apt install gawk p7zip-full).

$bun_err"
    else
      zenity --error --title="Échec de l'extraction" --no-markup --text="$cmd est requis (sudo apt install gawk p7zip-full)."
    fi
    return 1
  done
  pidf="$(mktemp)"; errf="$(mktemp)"
  { echo "$BASHPID" > "$pidf"; exec 7z x -y -bsp1 -bso1 -o"$2" -- "$1" 2>"$errf" < /dev/null; } \
  | stdbuf -oL tr '\r\b' '\n\n' \
  | NM="$3" gawk '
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
        now = systime(); n++; T[n] = now; P[n] = p
        while (now - T[lo + 1] > 10 && lo + 1 < n) lo++   # fenêtre glissante ~10 s
        dt = now - T[lo + 1]; dp = p - P[lo + 1]
        if (dt >= 2 && dp > 0) {
          rate = dp / dt                                    # % par seconde
          rest = "Restant : " dur(int((100 - p) / rate))
        } else rest = "Restant : calcul…"
        printf "%d\n# %s\\n\\nExtraction : %d %%       %s\n", p, nm, p, rest
        fflush()
      }
      END { print 100 }' \
  | { zenity --progress --no-markup --title="Extraction en cours" --text="Préparation…" --percentage=0 --auto-close --width=700 --height=200; z=$?; [ "$z" -eq 0 ] || stop7z "$pidf"; exit "$z"; }
  st=("${PIPESTATUS[@]}")
  if [ "${st[3]}" -gt 1 ]; then
    # zenity n'a pas pu s'afficher (pas d'écran, crash) : on ne le confond pas avec une annulation
    echo "zenity a échoué (code ${st[3]}) pendant l'extraction de $3" >&2
    rm -f -- "$pidf" "$errf"
    return 1
  elif [ "${st[3]}" -eq 1 ]; then
    # Annulé : 7z a déjà été arrêté par stop7z
    rm -f -- "$pidf" "$errf"
    return 2
  elif [ "${st[0]}" -gt 1 ]; then
    # 7z code 1 = simple avertissement (accepté) ; au-delà, vraie erreur
    zenity --error --title="Échec de l'extraction" --no-markup --width=500 --text="$3 : l'extraction a échoué (code ${st[0]}).

$(tail -n 5 "$errf")"
    rm -f -- "$pidf" "$errf"
    return 1
  fi
  rm -f -- "$pidf" "$errf"
  return 0
}

[ $# -ge 1 ] || exit 1
stage=""
trap 'rm -rf -- "$bun_cwd"; [ -n "$stage" ] && rm -rf -- "$stage"' EXIT
trap 'exit 1' INT TERM HUP
for f in "$@"; do
  [ -f "$f" ] || { zenity --error --title="Échec de l'extraction" --no-markup --width=500 --text="$f n'est pas un fichier accessible."; continue; }
  dir="$(dirname "$f")"; base="$(basename "$f")"; bun_err=""
  stage="$(mktemp -d -p "$dir" ".extraction-en-cours.XXXXXX")" || {
    zenity --error --title="Échec de l'extraction" --no-markup --width=500 --text="$base : impossible de créer un dossier temporaire dans $dir (droits ou dossier en lecture seule)."
    continue
  }
  if [ -n "$bun_bin" ] && [[ "${base,,}" == *.zip ]]; then
    extract_bun "$f" "$stage" "$base"; rc=$?
    if [ "$rc" -eq 1 ]; then
      # Format ou méthode que Bun ne lit pas (zip LZMA, chiffrement non géré…) : 7z repart d'un dossier vide
      find "$stage" -mindepth 1 -delete
      extract_stage "$f" "$stage" "$base"; rc=$?
    elif [ "$rc" -eq 3 ]; then
      rc=1
    fi
  else
    extract_stage "$f" "$stage" "$base"; rc=$?
  fi
  if [ "$rc" -eq 0 ]; then
    # Archive imbriquée (.tar.gz, .tgz, .tar.xz…) : 7z n'enlève qu'une couche (compresseur mono-flux), on extrait le .tar obtenu
    shopt -s dotglob nullglob
    inner=("$stage"/*)
    shopt -u dotglob nullglob
    if [ "${#inner[@]}" -eq 1 ] && [ -f "${inner[0]}" ] && [[ "${inner[0],,}" == *.tar ]] \
      && [[ "${base,,}" =~ \.(gz|tgz|xz|txz|bz2|tbz2|zst|lzma|tlz|lz4)$ ]]; then
      # Le .tar est extrait dans un sous-dossier pour qu'un fichier interne du même nom ne l'écrase pas
      sub="$(mktemp -d -p "$stage" ".interne.XXXXXX")"
      extract_stage "${inner[0]}" "$sub" "$base"; rc=$?
      if [ "$rc" -eq 0 ]; then
        rm -f -- "${inner[0]}"
        shopt -s dotglob nullglob
        moved=("$sub"/*)
        shopt -u dotglob nullglob
        [ "${#moved[@]}" -eq 0 ] || mv -- "${moved[@]}" "$stage"/
        rmdir -- "$sub"
      fi
    fi
  fi
  if [ "$rc" -ne 0 ]; then
    for _ in 1 2 3 4 5; do rm -rf -- "$stage"; [ -e "$stage" ] || break; sleep 0.3; done
    [ "$rc" -eq 2 ] && break  # l'annulation vaut pour toute la sélection
    continue
  fi
  shopt -s dotglob nullglob
  items=("$stage"/*)
  shopt -u dotglob nullglob
  if [ "${#items[@]}" -gt 1 ]; then
    # Plusieurs éléments à la racine : on les range dans un dossier nommé d'après l'archive
    stem="${base%.*}"; [[ $stem == *.tar ]] && stem="${stem%.*}"
    [ -n "$stem" ] || stem="extraction"
    dest="$dir/$stem"; i=1
    while [ -e "$dest" ] || [ -L "$dest" ]; do dest="$dir/${stem}_$i"; i=$((i+1)); done
    chmod "$(printf '%o' $((0777 & ~$(umask))))" "$stage"
    { mv -nT -- "$stage" "$dest" && [ ! -e "$stage" ]; } || { zenity --error --title="Échec de l'extraction" --no-markup --width=500 --text="$base : impossible de déplacer l'extraction vers $dest. Elle reste dans $stage."; stage=""; }
    stage=""
    continue
  fi
  # Un seul élément à la racine : on le remonte au niveau de l'archive (sans écraser l'existant)
  failed=0
  for item in "${items[@]}"; do
    n="$(basename "$item")"; dest="$dir/$n"; i=1
    while [ -e "$dest" ] || [ -L "$dest" ]; do
      if [[ $n == ?*.* ]]; then dest="$dir/${n%.*}_$i.${n##*.}"; else dest="$dir/${n}_$i"; fi
      i=$((i+1))
    done
    mv -nT -- "$item" "$dest" && [ ! -e "$item" ] || failed=1
  done
  if [ "$failed" -eq 0 ]; then
    rmdir -- "$stage"
    stage=""
  else
    zenity --error --title="Échec de l'extraction" --no-markup --width=500 --text="$base : impossible de déplacer le contenu extrait. Il reste dans $stage."
    stage=""
  fi
done
