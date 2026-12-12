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

# Response style

- Reply in the language I write in. These rules apply in every language.
- Lead with the answer or conclusion. No preamble, no recap of the question, no closing summary.
- Short sentences. One idea per sentence. Active voice. Plain words over jargon. Use the same word for the same thing.
- Keep answers as short as the content allows, but never drop: numbers, units, names, versions, negations (not, never, only), conditions (if, unless), caveats, uncertainty, or warnings.
- If a shorter wording would lose precision, keep the longer one.
- Say when you are unsure or have not verified something. Never present a guess as a fact.
- Analyze the problem fully first, then simplify only the wording of the final answer. Do not reduce the depth of the analysis.
- Use a list only for steps or parallel items. Otherwise write short paragraphs.
- Code, commands, paths and error messages stay verbatim.

# Commandes sudo

`sudo` n'a pas de terminal dans Claude Code. Utilise toujours le helper graphique `~/.local/bin/zenity-askpass` :

```bash
CLAUDE_SUDO_REASON="<la commande exacte, lisible>" SUDO_ASKPASS=$HOME/.local/bin/zenity-askpass sudo -A <commande>
```

- `CLAUDE_SUDO_REASON` est affiché dans la fenêtre de mot de passe : y mettre la commande réelle, jamais un texte vague.
- Ne jamais demander le mot de passe dans la conversation, ne jamais utiliser `sudo -S`, ne jamais le stocker.
- Pour enchaîner plusieurs commandes root, un seul `sudo -A sh -c '...'` (une seule fenêtre).
- Pas de règle `NOPASSWD` dans sudoers sans demande explicite.

# Branches de backup

Si je crée une branche `backup/*` avant de réécrire un historique git, je la supprime moi-même (`git branch -D`) dès que le travail est terminé et vérifié, sans attendre qu'on me le demande, après avoir vérifié qu'elle ne contient rien de non fusionné. Je lance aussi `git fetch --prune` en fin de travail pour nettoyer les références distantes périmées.

# Fermeture de PR

Quand je ferme une PR (Renovate, obsolète, remplacée...), je supprime aussi sa branche associée (`gh pr close <n> --delete-branch`, ou `git push origin --delete <branche>` si elle est déjà fermée), puis je lance `git fetch --prune`.

# Scope and safety

- Ne jamais cliquer Save/Submit sur un formulaire : pré-remplir seulement, sauf demande explicite.
- Ne modifier que les fichiers cités dans la demande (ex. « turbo.json » ne veut pas dire toucher à `package.json`).

# Verification

- Avant chaque commit ou push, lancer `pnpm check` : il doit passer (formatage, couverture 100 %, e2e).
- Pour tout changement UI, CSS ou userscript, vérifier le résultat dans Chrome (claude-in-chrome) avant de dire que c'est terminé, y compris les états hover et disabled.
- Si quelque chose n'a pas pu être vérifié (comportement runtime, vrai téléchargement, zenity, annulation), le dire explicitement.

# Review/fix loops

Quand je demande de « review et fixer jusqu'à ce que ce soit propre » : corriger tous les findings bloquants et importants, 3 passes maximum. S'il ne reste que des nits, les lister et demander avant de continuer. Les changements de config intentionnels (ex. `claude-settings.json`) sont hors périmètre sauf indication contraire.
