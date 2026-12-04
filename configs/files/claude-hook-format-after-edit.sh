#!/usr/bin/env bash
# PostToolUse (Edit|Write) : formate le fichier édité avec oxfmt.
# Actif seulement si le package.json du repo a un script "lint:format:fix".
# Silencieux et jamais bloquant (toujours exit 0).
input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
[ -n "$file" ] && [ -f "$file" ] || exit 0

root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
grep -q '"lint:format:fix"' "$root/package.json" 2>/dev/null || exit 0

cd "$root" || exit 0
pnpm exec oxfmt --write --no-error-on-unmatched-pattern "$file" >/dev/null 2>&1 || true
exit 0
