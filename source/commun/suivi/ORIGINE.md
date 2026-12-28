# Suivi des modifications

Copie de `@handlewithcare/prosemirror-suggest-changes` 0.1.8 (licence MIT, fichier `LICENSE`), adaptée ainsi :

- `replaceStep.js` : une révision voisine n'est prolongée que si elle vient du même auteur ;
- `replaceStep.js` : la suppression d'une insertion en attente se borne au document courant ;
- `commands.js` : accepter ou refuser une révision ne touche que ses propres changements de style, et un refus remet le type et les attributs d'origine ;
- `attrStep.js`, `replaceAroundStep.js` : un style changé deux fois garde la valeur d'origine, et y revenir efface la marque ; un bloc ajouté dont le style change reste un ajout ;
- `commands.js` : un ajout placé à la toute fin du livre se refuse aussi ;
- `schema.js` : un identifiant illisible dans un collage est ignoré au lieu de faire échouer le collage.

Les identifiants de révision ont la forme `a.<date>.<n>` (auteur) ou `c.<date>.<n>` (Claude).
