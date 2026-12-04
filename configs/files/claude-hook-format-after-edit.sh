#!/usr/bin/env bash
# PostToolUse (Edit|Write) : formate le fichier édité avec oxfmt.
# Actif seulement si le package.json du repo a un script "lint:format:fix".
# Silencieux et jamais bloquant (toujours exit 0).
# lit un champ du JSON reçu sur stdin : jq n'existe pas sur toutes les machines, node si
json_field() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let v;try{v=JSON.parse(s||"{}")}catch{v={}}for(const k of process.argv[1].split("."))v=v?.[k];process.stdout.write(v==null?"":String(v))})' "$1"; }
input=$(cat)
file=$(printf '%s' "$input" | json_field tool_input.file_path)
[ -n "$file" ] && [ -f "$file" ] || exit 0

root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
grep -q '"lint:format:fix"' "$root/package.json" 2>/dev/null || exit 0

cd "$root" || exit 0
pnpm exec oxfmt --write --no-error-on-unmatched-pattern "$file" >/dev/null 2>&1 || true
exit 0
