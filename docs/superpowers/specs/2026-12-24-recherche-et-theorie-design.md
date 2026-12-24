# Recherche dans tout le jeu et onglet Théorie : conception (24/12/2026)

## Demande du joueur (24/12/2026, ses mots)
« oui construis la recherche sur tout le jeu. Je veux aussi que tu crée un onglet théoriecraft ou tu proposera des idée de synergie entre différents objet, spell, attaque, rune, gemme et tout ce qui peu ce combiner et plus encore »

## Ce qu'il voit
- **Chercher** : une case. Il tape un nom, un effet ou un mot-clé, en français ou en anglais. Fiche : textes du jeu, supports conseillés par le jeu, bouton « Idées avec ça ».
- **Théorie** : il part d'une chose du jeu ou d'un thème (gel, rage…), ou demande une idée au hasard. L'overlay propose un assemblage (compétence, soutien, unique, passif, rune) et, pièce par pièce, dit **pourquoi** : « A donne X, B en profite », avec les deux lignes du jeu.

## Règles
- Aucune synergie inventée : un lien n'existe que si un texte du jeu donne une chose et qu'un autre en profite (`src/engine/synergy.ts`). Les deux textes sont montrés.
- Écarté : une arme que la compétence n'accepte pas, un soutien que le jeu refuse à cette compétence, deux ascendances différentes.
- La force n'est pas calculée : « idée non testée » reste affiché.
- Rien n'est demandé à Internet, rien n'est envoyé au jeu.

## Façons de faire examinées
1. **Règles sur les textes du jeu (retenue)** : hors ligne, vérifiable, gratuite. Limite : ne juge pas la puissance.
2. IA en ligne : clé à payer (règle 5), et elle invente des mécaniques (règle 4).
3. Listes écrites à la main : justes, mais périmées à chaque patch.

## Données
`scripts/fetch-game.ts` écrit `data/patches/1.0.0/game.json` : RePoE (gemmes, passifs, runes, monnaies, mods, textes français) et Path of Building 2 (licence MIT, lignes des uniques, absentes de RePoE).

## À partir du build importé (demande du joueur, 24/12/2026)
- Départ par défaut quand un build est suivi : la compétence principale de l'étape choisie ; une liste permet d'en prendre une autre. « Au hasard » et « Idées avec ça » restent.
- Pièces du build : gemmes, objets avec leurs vraies lignes, passifs notables. Écartés : ce que le build a déjà, les autres ascendances, les armes d'une autre classe, les soutiens que la compétence refuse, les runes d'un objet non porté.
- Un unique dit de quel objet il prendrait la place. « Ce que ton build donne et utilise » montre aussi ce qui ne sert à rien et ce qui manque.
