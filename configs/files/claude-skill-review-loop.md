---
name: review-loop
description: Review the current branch against its default branch with /code-review, fix the important findings, run pnpm check, repeat at most 3 passes, then make one fix commit. Never pushes, never opens a PR (the user runs /ship). Use whenever the user types /review-loop or asks to review and fix the branch until clean, even if they don't name the skill.
---

# review-loop

Relire la branche, corriger ce qui compte, vérifier avec `pnpm check`, et finir sur un seul commit de fix. **Jamais de push, jamais de PR, jamais de CI** : l'utilisateur lance `/ship` lui-même.

## Règles

- 3 passes maximum.
- Ne corriger que les findings `important`. Ne jamais corriger les nits automatiquement.
- Ne jamais `git stash`, `git reset` ni revert le travail de l'utilisateur.
- Ne jamais contourner le hook `pnpm check` du commit (pas de `--no-verify`).
- Ne jamais pousser.

## Étapes

1. **Départ.** Détecter la branche par défaut (`git symbolic-ref refs/remotes/origin/HEAD`, sinon `master`). Si l'utilisateur est sur la branche par défaut, s'arrêter et le dire.
2. **Dossier sale.** Si `git status --short` n'est pas vide, commiter d'abord ces changements dans un commit séparé : Conventional Commits strict (`type(scope): sujet`, minuscules, impératif), message écrit d'après le diff réel, jamais générique. Si ce commit est bloqué par le hook (`pnpm check` rouge), s'arrêter et montrer l'erreur.
3. **Passe de review (1 à 3).**
   - Lancer `/code-review high` sur la branche contre la branche par défaut (commits et non commité).
   - Corriger uniquement les findings `important`.
   - Si aucun finding `important` : arrêter la boucle.
4. **Vérification.** Après les corrections de chaque passe, lancer `pnpm check` si le `package.json` a un script `check`. Si c'est rouge à cause des corrections, les réparer avant la passe suivante.
5. **Fin de boucle, `pnpm check` vert.** S'il y a des corrections non commitées, faire **un seul commit** de fix : Conventional Commits strict, message tiré du diff réel (lire `git diff --stat` puis le diff). Mettre à jour `CHANGELOG.md` sous `## [Unreleased]` si le projet en a un et si la correction le justifie. Lire `git show --stat` après le commit.
6. **Fin de boucle, `pnpm check` rouge après 3 passes.** Ne rien commiter. Laisser les corrections dans le dossier. Montrer les dernières lignes de l'erreur et dire si elle vient des corrections ou existait déjà. L'utilisateur décide.
7. **Rapport final.**
   - Passes faites, findings corrigés, commits créés.
   - Nits restants listés. Demander avant de continuer, sans les corriger.
   - Rappeler que rien n'est poussé : `/ship` pour publier.
