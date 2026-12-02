#!/bin/sh
# Askpass pour sudo -A. Le texte vient de CLAUDE_SUDO_REASON (défini par Claude Code).
REASON="${CLAUDE_SUDO_REASON:-Commande non précisée}"
exec zenity --entry --hide-text \
  --title="Autorisation administrateur requise" \
  --window-icon=dialog-password \
  --width=560 \
  --text="Claude Code demande les droits administrateur pour exécuter :

$REASON

Saisis ton mot de passe pour autoriser, ou annule pour refuser."
