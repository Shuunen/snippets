#!/usr/bin/env bash
set -euo pipefail

BASE_SKILL="$HOME/.claude/skills/gstack/ship/SKILL.md"
OVERRIDE_DIR="$HOME/.gstack/overrides/ship"
OVERRIDE_SKILL="$OVERRIDE_DIR/SKILL.md"
LINK_PATH="$HOME/.claude/skills/ship/SKILL.md"

[ -f "$BASE_SKILL" ] || exit 0

mkdir -p "$OVERRIDE_DIR"
mkdir -p "$(dirname "$LINK_PATH")"

awk '
BEGIN { in_step19 = 0 }
{
  if ($0 ~ /^## Step 19: Create PR\/MR/) {
    in_step19 = 1
    print "## Step 19: Create PR/MR (disabled)"
    print ""
    print "PR/MR creation is disabled by local override. Skip this step and continue to Step 20."
    print ""
    next
  }
  if (in_step19 == 1 && $0 ~ /^## Step 20: Persist ship metrics/) {
    in_step19 = 0
    print $0
    next
  }
  if (in_step19 == 0) {
    print $0
  }
}
' "$BASE_SKILL" \
  | sed 's/output the PR URL at the end/output the ship summary at the end/g' \
  | sed 's/review + PR URL + auto-synced docs/complete review and shipped branch/g' \
  > "$OVERRIDE_SKILL.tmp"

mv "$OVERRIDE_SKILL.tmp" "$OVERRIDE_SKILL"
ln -sfn "$OVERRIDE_SKILL" "$LINK_PATH"
