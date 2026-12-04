#!/usr/bin/env bash
# SessionStart : prépare la machine pour les hooks Claude Code (Linux, macOS, Windows avec Git Bash).
# Rend les scripts de ~/.claude/hooks exécutables et installe rtk s'il manque.
# Jamais bloquant : toujours exit 0, un échec est seulement signalé sur stderr.
# la synchro peut recopier les scripts sans leur droit d'exécution
chmod +x "$HOME/.claude/hooks"/*.sh 2>/dev/null

# sous Windows le binaire s'appelle rtk.exe, les tests de fichier de Git Bash l'acceptent sans l'extension
if [ ! -x "$HOME/.local/bin/rtk" ]; then
  echo "bootstrap : rtk est absent, installation avec le script officiel (https://github.com/rtk-ai/rtk)" >&2
  if command -v curl >/dev/null 2>&1; then
    # le script vérifie lui-même la somme SHA-256 de l'archive avant de l'installer
    curl -fsSL --max-time 60 https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh | timeout 120 sh >&2 || echo "bootstrap : l'installation de rtk a échoué, les hooks rtk seront ignorés" >&2
  else
    echo "bootstrap : curl est absent, rtk n'est pas installé" >&2
  fi
fi
exit 0
