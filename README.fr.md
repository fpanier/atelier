# Atelier

**Écris avec Claude dans le même texte, sur ton ordinateur.**

[English version](README.md)

Atelier est un traitement de texte qui s'ouvre dans ton navigateur, avec Claude dedans. Tu écris. Tu sélectionnes une phrase et tu commentes « trop long ». Claude la raccourcit dans le texte, et un clic remet l'ancienne phrase. Pendant que tu écris, il corrige les fautes de frappe, signale ce qui n'est pas clair et t'avertit quand un chiffre contredit tes propres notes.

Il est fait pour les textes longs qui comptent : un rapport, une prise de position, un mémoire, un livre. Il existe en français et en anglais.

![Atelier en français : le texte au milieu, l'échange avec Claude à droite](images/atelier-fr.png)

*Écran d'exemple : un commentaire, le changement fait dans le texte, et le bouton qui remet l'ancien texte.*

## Ce qui le rend différent

**Claude écrit dans ton texte, pas à côté.** Plus besoin de copier depuis une fenêtre de discussion et de recoller. Claude et toi travaillez sur le même document vivant. Si tu changes une phrase pendant que Claude répond, ta version est gardée et Claude repart d'elle.

**Un commentaire est une consigne.** Écris « plus clair », « efface cette section » ou « déplace ça après l'introduction » sur un passage, et c'est fait. Tu préfères décider d'abord ? Appuie sur « Revoir avant d'appliquer les changements » : le changement attend alors, marqué, que tu l'acceptes ou le refuses.

**Tu choisis la présence de Claude.** Quatre niveaux :

| Niveau | Ce que Claude fait pendant que tu écris |
|---|---|
| Discret | Corrige les fautes évidentes et signale les erreurs de fait. Rien d'autre. |
| Attentif | Signale aussi ce qui arrêterait un lecteur. |
| Présent | Propose aussi des améliorations, là où tu travailles. |
| Actif | Des suggestions en direct, quelques secondes après ta dernière frappe. |

Tu choisis aussi les types de suggestions : clarté, style, argument, preuve, cohérence, idées. Tu prends ou tu écartes chacune, et Claude tient compte de tes refus.

**Pas d'alerte sans preuve.** Quand Claude dit qu'une phrase est fausse, il doit citer sa source. Le programme cherche alors cette citation dans la source, mot pour mot. Si elle n'y est pas, tu ne vois jamais l'alerte. Une page en ligne qui n'a pas pu être lue est clairement marquée « à vérifier toi-même ». Si tu n'es pas d'accord, clique sur « Overruled » (objection rejetée) : la remarque ne revient plus.

**Tes notes servent de référence.** Donne à Atelier un dossier de notes ou d'études. Claude compare chaque paragraphe avec elles et te prévient quand le texte dit autre chose, ou en dit plus que tes sources.

**Les corrections en direct restent prudentes.** Claude repère la faute, mais des règles fixes décident si elle peut être corrigée sans te demander. Elles ne touchent jamais à un chiffre ni à une citation, n'ajoutent ni ne retirent jamais une négation, et laissent les deux orthographes admises (avant et après 1990). Chaque correction peut être annulée.

**C'est un vrai traitement de texte.** Affichage en pages, table des matières, figures et tableaux numérotés, renvois qui se mettent à jour seuls, notes de bas de page, versions auxquelles revenir, suivi des modifications, export Word, PDF par l'impression.

## Installer

Il te faut :

- [Claude Code](https://code.claude.com/docs), connecté avec ton propre compte. Atelier s'en sert pour tout ce que fait Claude.
- [Node.js](https://nodejs.org) 20 ou plus récent.
- [pandoc](https://pandoc.org/installing.html), seulement pour l'export Word.

### Dans Claude Code

Tape ces deux lignes, l'une après l'autre :

```
/plugin marketplace add fpanier/atelier
```

```
/plugin install atelier@atelier
```

Ouvre une nouvelle session, puis demande : « Ouvre un nouveau document Atelier appelé Mon rapport ». Claude démarre l'éditeur et ton navigateur s'ouvre.

### Sans le plugin

```bash
git clone https://github.com/fpanier/atelier.git
```

```bash
node atelier/plugins/atelier/skills/atelier/start.mjs --lang fr --title "Mon rapport"
```

Rien à compiler, aucun autre paquet à installer.

## Les commandes de tous les jours

Demande à Claude avec tes mots, ou emploie la commande :

| Pour | Ajoute à `node …/start.mjs` |
|---|---|
| Créer un document | `--title "Mon rapport"` |
| Le rouvrir | `--name mon-rapport` |
| Choisir les pages | `--format document` (A4) ou `--format book` (livre, 16 × 24 cm) |
| Choisir la langue | `--lang fr` ou `--lang en` |
| Donner tes notes à Claude | `--sources ~/Documents/mes-notes` |
| Voir tous tes documents | `--list` |
| En fermer un, ou tous | `--stop mon-rapport`, `--stop all` |

## Où va ton texte

- Tes documents sont des dossiers ordinaires dans `Atelier`, dans ton dossier personnel. Retirer le plugin ne les efface pas.
- L'éditeur ne répond que sur ton ordinateur (adresse 127.0.0.1), et seulement à un navigateur ouvert par la commande de démarrage.
- Pour te répondre, Claude reçoit le passage visé, le chapitre autour, le plan et les extraits les plus proches de tes notes. Ils sont envoyés par Claude Code, avec ton compte et selon ses conditions. Vérifier un fait peut aussi lancer une recherche en ligne.
- Atelier n'a ni serveur, ni compte, ni mesure d'usage à lui.

## Ce qu'il consomme de ton abonnement Claude

Atelier fait ses propres appels à Claude : ils comptent dans les limites de ton abonnement. La correction en direct et le détecteur d'erreurs sont en marche quand tu crées un document. Tu peux arrêter l'un ou l'autre dans l'onglet Claude, baisser le niveau ou choisir un modèle plus léger. Tout passe par Sonnet, sauf si tu choisis un autre modèle pour les réponses. Si ton terminal contient une clé `ANTHROPIC_API_KEY`, Atelier l'ignore, sauf si tu ajoutes `--use-api-key` : pas de facture surprise.

## Limites

- Une seule personne à la fois par document. Ce n'est pas un outil de travail à plusieurs en ligne.
- Il n'ouvre pas directement un fichier Word : colle ton texte dans la page. Les titres, les listes, les tableaux et les notes sont gardés ; ajoute les images toi-même.
- Il emploie le compte connecté à Claude Code, ou une clé d'API. L'accès par Amazon Bedrock ou Google Vertex AI n'est pas prévu.
- Il a été essayé sur macOS. Linux et Windows n'ont pas encore été essayés.
- Claude peut se tromper. Les contrôles réduisent le risque, ils ne remplacent pas ta relecture.

## Pour les développeurs

Les sources sont dans [`source/`](source/README.md). Le programme du plugin est assemblé à partir d'elles.

## Licence

[MIT](LICENSE). Les composants de tiers sont listés dans [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Atelier est un projet indépendant. Il n'est ni réalisé ni approuvé par Anthropic ; Claude est une marque d'Anthropic.
