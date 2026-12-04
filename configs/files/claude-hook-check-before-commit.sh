#!/usr/bin/env bash
# PreToolUse (Bash) : lance `pnpm check` avant `git commit` / `git push`.
# Actif seulement si le dossier courant a un package.json avec un script "check".
# Exit 2 = bloque la commande et renvoie l'erreur à Claude.
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')

# Seulement git commit / git push (y compris via rtk)
printf '%s' "$cmd" | grep -Eq '(^|[;&|[:space:]])(rtk[[:space:]]+)?git[[:space:]]+(-C[[:space:]]+[^[:space:]]+[[:space:]]+)?(commit|push)([[:space:]]|$)' || exit 0

[ -n "$cwd" ] && cd "$cwd" 2>/dev/null
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$root" || exit 0
grep -q '"check"' package.json 2>/dev/null || exit 0

if out=$(pnpm check 2>&1); then
  exit 0
fi
{
  echo "pnpm check a échoué : commit/push bloqué. Corrige puis relance."
  printf '%s\n' "$out" | tail -n 40
} >&2
exit 2
