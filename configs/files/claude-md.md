@RTK.md

# graphify

- **graphify** (`~/.claude/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`

When the user types `/graphify`, invoke the Skill tool with `skill: "graphify"` before doing anything else.

# Asking questions

Always ask me **one question at a time**, never a batch. Each question must have :

1. an ELI10 paragraph explaining it in detail (what it means, why it matters, what changes per answer),
2. several numbered pre-made answers, with your recommendation marked,
3. always an explicit free-text option so I can answer something else.

Wait for my answer before asking the next one.

# Commandes sudo

`sudo` n'a pas de terminal dans Claude Code. Utilise toujours le helper graphique `~/.local/bin/zenity-askpass` :

```bash
CLAUDE_SUDO_REASON="<la commande exacte, lisible>" SUDO_ASKPASS=$HOME/.local/bin/zenity-askpass sudo -A <commande>
```

- `CLAUDE_SUDO_REASON` est affiché dans la fenêtre de mot de passe : y mettre la commande réelle, jamais un texte vague.
- Ne jamais demander le mot de passe dans la conversation, ne jamais utiliser `sudo -S`, ne jamais le stocker.
- Pour enchaîner plusieurs commandes root, un seul `sudo -A sh -c '...'` (une seule fenêtre).
- Pas de règle `NOPASSWD` dans sudoers sans demande explicite.
