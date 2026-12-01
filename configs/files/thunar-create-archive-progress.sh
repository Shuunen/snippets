#!/bin/bash
# Crée une archive .7z à côté des éléments sélectionnés, avec barre de progression (zenity).
[ $# -ge 1 ] || exit 1
command -v zenity >/dev/null || { echo "zenity est requis (sudo apt install zenity)" >&2; exit 1; }
for cmd in gawk 7z; do
  command -v "$cmd" >/dev/null || { zenity --error --title="Échec de la création" --no-markup --text="$cmd est requis (sudo apt install gawk p7zip-full)."; exit 1; }
done
# Arrête 7z (PID écrit dans $1) ; attend que le PID soit connu puis qu'il se termine
stop7z() {
  local pid
  for _ in $(seq 20); do pid="$(cat "$1" 2>/dev/null)"; [ -n "$pid" ] && break; sleep 0.1; done
  [ -n "$pid" ] || return 0
  kill "$pid" 2>/dev/null
  for _ in $(seq 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
}

first="${1%/}"; dir="$(cd "$(dirname "$first")" && pwd)" || exit 1
if [ $# -eq 1 ]; then
  b="$(basename "$first")"; [ -d "$first" ] && name="$b" || { name="${b%.*}"; [[ $name == *.tar ]] && name="${name%.*}"; }
else
  name="$(basename "$dir")"
fi
{ [ -n "$name" ] && [ "$name" != "/" ]; } || name="archive"
out="$dir/$name.7z"; n=1
while [ -e "$out" ]; do out="$dir/${name}_$n.7z"; n=$((n+1)); done
tmp="$dir/.$(basename "$out").$$.partial"
names=()
for a in "$@"; do
  a="${a%/}"
  if [ "$(cd "$(dirname "$a")" 2>/dev/null && pwd)" != "$dir" ]; then
    zenity --error --title="Échec de la création" --no-markup --width=500 --text="Les éléments sélectionnés ne sont pas tous dans le même dossier."
    exit 1
  fi
  names+=("./$(basename "$a")")
done
start=$(date +%s)
cd "$dir" || exit 1
rm -f -- "$tmp"
trap '[ -n "$tmp" ] && rm -f -- "$tmp"' EXIT
trap 'exit 1' INT TERM HUP
pidf="$(mktemp)"; errf="$(mktemp)"
{ echo "$BASHPID" > "$pidf"; exec 7z a -t7z -mx=5 -spd -bsp1 -bso1 -- "$tmp" "${names[@]}" 2>"$errf" < /dev/null; } \
| stdbuf -oL tr '\r\b' '\n\n' \
| NM="$(basename "$out")" gawk -v start="$start" '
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
if [ "${st[3]}" -gt 1 ]; then
  # zenity n'a pas pu s'afficher (pas d'écran, crash) : on ne le confond pas avec une annulation
  echo "zenity a échoué (code ${st[3]}) pendant la création de $(basename "$out")" >&2
  rm -f -- "$tmp"
elif [ "${st[3]}" -eq 1 ]; then
  # Annulé : on arrête 7z, on attend sa fin, puis on supprime
  rm -f -- "$tmp"
elif [ "${st[0]}" -gt 1 ]; then
  # 7z code 1 = simple avertissement (accepté) ; au-delà, vraie erreur
  rm -f -- "$tmp"
  zenity --error --title="Échec de la création" --no-markup --width=500 --text="$(basename "$out") : la compression a échoué (code ${st[0]}).

$(tail -n 5 "$errf")"
else
  # Un fichier du même nom a pu apparaître pendant la compression
  while [ -e "$out" ]; do out="$dir/${name}_$n.7z"; n=$((n+1)); done
  if ! mv -n -- "$tmp" "$out" || [ -e "$tmp" ]; then
    zenity --error --title="Échec de la création" --no-markup --width=500 --text="$(basename "$out") : impossible de finaliser l'archive.
Le fichier temporaire est conservé : $tmp"
    tmp=""
  fi
fi
rm -f -- "$pidf" "$errf"
