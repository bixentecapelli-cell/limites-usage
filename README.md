# limites-usage

Mod Claude Code qui affiche, au-dessus de la zone de saisie, le pourcentage
utilisé de la limite de 5 h et de la limite hebdomadaire, avec l'heure de
remise à zéro et le temps restant :

- Dans l'app (ordinateur, téléphone, VS Code) : une capsule fine et arrondie
  de 4 px, piste grise et remplissage aux couleurs système d'Apple.
- Au terminal, un trait fin :

```
5 h     ━━━━━━━━━━━━━━ 24 %  ↻ demain 00:30 · dans 2h15
Semaine ━━━━━━━━━━━━━━ 87 %  ↻ sam. 01:15 · dans 3j 3h
```

- Vert sous 50 %, orange de 50 à 79 %, rouge à partir de 80 % (le pourcentage
  passe aussi en rouge).
- Mis à jour après chaque réponse ; le temps restant avance toutes les 30 s.
- Les chiffres viennent de Claude Code (abonnements Pro, Max et Ultra), à
  partir de la première réponse de la session.
- Option `fuseau` (fuseau IANA, `Europe/Paris` par défaut) pour l'heure affichée.

Tests : `claude plugin test <dossier du mod>`.

## Installation

Dans Claude Code, au terminal :

```
/plugin install limites-usage --marketplace bixentecapelli-cell/limites-usage
```

Depuis un shell :

```bash
claude plugin install limites-usage --marketplace bixentecapelli-cell/limites-usage
```

Dans l'app Claude sur ordinateur, où `/plugin` ne marche pas : cliquez sur +
à côté de la zone de saisie, puis Plugins, Add marketplace avec
`bixentecapelli-cell/limites-usage`, puis Add plugin.

Le dépôt est privé : l'installation ne marche que pour qui peut le lire sur
GitHub, sur un ordinateur déjà connecté à GitHub (clé SSH, ou
`gh auth login` puis `gh auth setup-git`).
