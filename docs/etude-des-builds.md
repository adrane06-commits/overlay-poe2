# Étude des builds (24/12/2026, patch 1.0.1)

Demande du joueur : comprendre quels builds sont bons ou non, comment ils sont construits et selon quelle logique, dans toutes les classes. Aucun texte de ce fichier n'est affiché par l'overlay.

**Deux sources, à ne pas confondre :**
- **[Jeu]** : texte réel des passifs et des compétences (`data/patches/1.0.0/game.json`), ou formule de Path of Building 2 (`src/Data/Misc.lua`, `src/Modules/CalcDefence.lua`). Fiable.
- **[Avis]** : sites de guides. Leurs pages n'ont pas pu être ouvertes depuis cette session (réseau fermé) : seuls des **résumés de moteur de recherche** ont été lus. **Non vérifié.** Les guides d'avant la 1.0 sont signalés, car la 1.0 a beaucoup changé.

Les phrases « Logique » sont une déduction de Claude à partir des textes [Jeu]. Aucun build n'a été simulé ni joué.

## 1. Ce que fait un bon build

1. **Une boucle qui se nourrit seule.** Une compétence produit une ressource, une autre la dépense. Exemple [Jeu] : Engagement donne une Charge de frénésie contre un ennemi Paré, Éviscération les consomme. Un build est faible quand il manque une moitié de la boucle.
2. **Peu de types de dégâts, beaucoup de multiplicateurs.** « Augmentation » : tout s'additionne. « Davantage » : chaque ligne se multiplie. Avec déjà +200 % d'Augmentation, +20 % d'Augmentation ne donne que 6,7 % de dégâts en plus (320/300) ; 20 % Davantage donne 20 %. [Avis : [Mobalytics, dégâts](https://mobalytics.gg/poe-2/guides/scaling-damage)]
3. **Une ascendance qui supprime un défaut**, ou qui donne ce que l'équipement ne donne pas (limite en plus, règle changée), plutôt que quelques % de dégâts.
4. **Une réponse pour les groupes et une pour les boss.** Souvent deux compétences différentes.
5. **Des défenses qui se complètent** (partie 2).
6. **Un coût supportable au départ.** Un build très fort qui exige un unique cher est un mauvais premier build.

Signes d'un build fragile : il ne marche qu'avec un seul objet, il a trois types de dégâts sans lien, il n'a qu'une couche de défense, ou il prend des nœuds dont rien ne profite. L'onglet Théorie cherche déjà ce dernier défaut.

### Ce que la 1.0 a changé [Avis]
- L'essentiel des chances de critique de l'arbre a été retiré : le critique vient surtout de l'arme et de l'équipement ([startermeta](https://startermeta.com/guides/poe-2-1-0-patch-notes-buffs-nerfs), [poe2dex](https://poe2dex.com/guides/poe2-1-0-patch-notes-summary)). Les builds sans critique y gagnent en comparaison.
- Embrasement et Saignement modifiés. **Les sites se contredisent sur le Saignement** : renforcé pour les uns, durement touché pour les autres. À ne pas trancher sans les notes officielles.

## 2. Les défenses, en chiffres [Jeu, formules de Path of Building 2]

- **Armure** : réduction = armure ÷ (armure + 10 × dégâts physiques du coup), 90 % au plus. Très bonne contre les petits coups, faible contre les gros :

| Armure | coup de 500 | coup de 1 000 | coup de 3 000 |
|---|---|---|---|
| 2 000 | 29 % | 17 % | 6 % |
| 5 000 | 50 % | 33 % | 14 % |
| 10 000 | 67 % | 50 % | 25 % |
| 20 000 | 80 % | 67 % | 40 % |

- **Évasion** : chance d'éviter plafonnée à 95 %. Un coup qui passe fait tous ses dégâts : il faut une deuxième couche.
- **Déviation** : un coup dévié perd 40 % de ses dégâts.
- **Blocage** : 50 % au plus par défaut, 75 % pour Warbringer avec Charme de la tortue (mais 15 % des dégâts bloqués passent).
- **Résistances** : 75 % au plus par défaut. Passer de 75 à 80 % enlève un cinquième des dégâts élémentaires reçus (25 → 20) ; passer de 0 à 5 % n'en enlève qu'un vingtième.
- Le bon réflexe : résistances au plafond, puis **une couche qui évite** (évasion, blocage) **et une qui réduit ou absorbe** (armure, bouclier d'énergie, vie), puis de quoi se soigner. [Avis concordants : [Maxroll](https://maxroll.gg/poe2/getting-started/defence-guide), [Mobalytics](https://mobalytics.gg/poe-2/guides/defences-basics)]

## 3. Ce qui est joué, et ce que cela prouve

[Avis] Échange softcore, mi-décembre 2026 : Master at Arms environ 23 %, Acolyte of Chayula 14 %, Infiltrator 9 % ([poe-vault](https://www.poe-vault.com/poe2/news/the-most-played-classes-and-ascendancies-in-path-of-exile-2-1-0-after-the-first-week), [Kami-labs](https://kami-labs.fr/en/path-of-exile-2/ascendances-de-poe2-meta-premiere-semaine/), [Metabot](https://metabot.gg/en/path-of-exile-2/tier-list)).

**Populaire ne veut pas dire meilleur.** Le Duelist et le Shadow sont nouveaux, donc très joués. À l'inverse, Kami-labs relève Spirit Walker (3 %) et Warbringer (0,8 %), très bien classés par Maxroll mais peu joués ([liste croisée](https://kami-labs.fr/en/path-of-exile-2/tier-list-de-poe2-1-0-croisee/)).

**Les classements se contredisent** : Oracle et Pathfinder sont « S » chez [GamsGo](https://www.gamsgo.com/blog/poe2-tier-list), une liste écrite pour la sortie, et absents des « S » de [PaceStat](https://www.pacestat.com/poe2) (17/12). Ce sont des avis, pas des mesures. Les plus souvent cités en haut : Master at Arms, Infiltrator, Acolyte of Chayula, Gemling, Tactician, Deadeye, Infernalist.

## 4. Classe par classe

### Duelist
- **Master at Arms.** [Jeu] Choix entre bandes de guerre et maîtrises d'armes ; styles de défense au choix (Rage, débordement du drain, déviation). Logique : des bonus différents selon l'ensemble d'armes, donc on spécialise chaque ensemble. Build dominant [Avis] : Éviscération, nourrie par Engagement ; l'unique Greentusk dispense de la parade ([Conquest Capped](https://conquestcapped.com/guides/path-of-exile-2/eviscerate-master-at-arms-build/), [Overgear](https://overgear.com/guides/poe-2/eviscerate-master-at-arms/)). Faiblesse : sans Charge de frénésie, Éviscération ne part pas [Jeu].
- **Knight.** [Jeu] Un écuyer que l'on équipe, qui subit 80 % de dégâts en moins et inflige 20 % Davantage de dégâts par compétence différente utilisée récemment ; étendards, Gloire. Logique : c'est l'écuyer qui tue, le joueur l'alimente. Build cité [Avis] : toute la Force passée à l'écuyer ([Mobalytics](https://mobalytics.gg/poe-2/builds/strength-stacking-squire-knight), [Kami-labs](https://kami-labs.fr/en/path-of-exile-2/builds-path-of-exile-2/build-duelliste-squire-knight-saison-1-0/)). Faiblesse : deux personnages à équiper. Classé S par les uns, C par d'autres.

### Shadow
- **Infiltrator.** [Jeu] 20 % Davantage de dégâts pour ce qu'un détonateur fait exploser, empalements spectraux, pièges à fléchettes déclenchés. Logique : poser, puis tout faire sauter d'un coup. [Avis] Pièges Shrapnel ou Concussive ; faiblesses : temps de recharge, ordre des pièges, mana ([Conquest Capped](https://conquestcapped.com/guides/path-of-exile-2/shrapnel-trap-infiltrator-build/), [Overgear](https://overgear.com/guides/poe-2/trap-infiltrator/)).
- **Assassin.** [Jeu] Marché sinistre donne des Ténèbres à chaque critique ; gagner des Ténèbres charge Éclipse, qui fait compter chaque attaque comme venant de la Furtivité. Autre voie : le poison Necrotic. Logique : de courtes fenêtres d'énormes dégâts, à faire durer. Faiblesse : presque rien hors d'Éclipse, et il faut du critique, devenu rare ([Avis : Conquest Capped](https://conquestcapped.com/guides/path-of-exile-2/eclipse-assassin-build/)). GGG aurait annoncé des changements pour l'Assassin, sans date ([Avis](https://www.gamerfuzion.com/path-of-exile-2-1-0-best-endgame-builds-top-10-ranked-level-90-ladder/)).

### Monk
- **Acolyte of Chayula.** [Jeu] Résistance au chaos doublée et +10 % à son maximum ; le drain marche avec les dégâts de chaos ; au choix, le chaos embrase, gèle ou électrocute. Logique : tout passer en chaos, qui sert à la fois d'attaque et de soin. Faiblesse : peu de sources de chaos ailleurs, équipement précis.
- **Invoker.** [Jeu] Les critiques ignorent les résistances élémentaires ; Esprit tiré de l'armure de torse ; l'armure compte aussi l'évasion. Logique : élémentaire + critique, avec des sorts déclenchés. Faiblesse : dépend du critique, touché par la 1.0. Les avis divergent.
- **Martial Artist.** [Jeu] Runes tatouées sur le corps, gants changés en poings de pierre, cumuls d'Enchaînement. Logique : beaucoup de petits bonus de runes, combat à mains nues. Pas d'avis 1.0 solide trouvé.

### Mercenary
- **Tactician.** [Jeu] 50 % de Perte de Réservation pour les effets persistants, armure comptée à 200 %, Déviation égale à 20 % de l'armure, projectiles qui Verrouillent. Logique : deux fois plus d'auras que les autres dès le début ; c'est ce qui en fait un bon départ. [Avis] Stormblast Bolts, à faire détoner, très fort sur les boss mais fragile ([poe-vault](https://www.poe-vault.com/poe2/mercenary/tactician/tactician-stormblast-bolts-guide)).
- **Gemling Legionnaire.** [Jeu] La qualité donne un effet de plus, +2 niveaux aux compétences d'un attribut, résistances maximales par gemmes de soutien, attributs doublés. Logique : tout vient des gemmes, donc il marche avec presque n'importe quelle compétence. Faiblesse : complexe, demande des gemmes de qualité. [Avis : S au départ](https://conquestcapped.com/guides/path-of-exile-2/gemling-legionnaire-ascendancy/).
- **Witchhunter.** [Jeu] Jusqu'à 40 % Davantage de dégâts selon la Concentration perdue, ennemis qui explosent, 100 points d'ensembles d'armes. Logique : simple, bon contre les groupes et les boss. Faiblesse : l'Égide magique coûte la moitié de l'armure et de l'évasion.

### Ranger
- **Deadeye.** [Jeu] Un projectile de plus, 50 % de chances de doubler le gain et l'effet des Charges de frénésie, bonus de près ou de loin au choix. Logique : la vitesse et le nombre de projectiles. [Avis] Ice Shot pour les groupes, Snipe pour les boss ([Mobalytics](https://mobalytics.gg/poe-2/builds/ice-shot-deadeye)) ; [Jeu] Snipe consomme le Gel et demande un timing parfait. Faiblesse : presque aucune défense dans l'ascendance.
- **Pathfinder.** [Jeu] Deux fois plus de poisons mais 50 % de durée en moins, 60 % de l'évasion réduit aussi l'élémentaire, insensible aux ralentissements, départ d'une autre classe possible. Logique : solide et mobile ; le poison n'y gagne que si l'on empoisonne vite. Faiblesse : peu de dégâts directs.

### Huntress
- **Amazon.** [Jeu] La précision au-delà de 100 % devient du critique ; la précision de l'arme devient des dégâts physiques. Logique : **la précision sert trois fois**, et c'est une source de critique que la 1.0 n'a pas retirée de l'arbre. Piste intéressante, mais aucun avis 1.0 solide trouvé.
- **Spirit Walker.** [Jeu] Les compagnons gagnent 60 % des dégâts de l'arme principale ; bêtes uniques apprivoisées. Logique : une seule bonne arme sert au joueur et à ses compagnons. Bien classé, peu joué [Avis].
- **Ritualist.** [Jeu] Un anneau de plus, 25 % d'effet en plus pour bagues et amulette. Logique : la puissance vient des bijoux, donc du budget. Faiblesse : −20 % aux résistances et moins d'Esprit ou de Mana sur certains petits points.

### Sorceress
- **Stormweaver.** [Jeu] Deux Électrocutions ou deux Frigorifications à la fois (chacune 25 % moins forte), Tempête élémentaire sur critique. Logique : deux altérations à 75 % valent jusqu'à une fois et demie une seule. Faiblesse : une partie dépend du critique.
- **Chronomancer.** [Jeu] 30 % de Perte de Dégâts subis mais repayés 4 secondes après, temps arrêté, compétences rechargées. Logique : gagner du temps, puis se soigner avant de payer. Faiblesse : mortel sans récupération. Peu documenté.
- **Disciple of Varashta.** [Jeu] Les dégâts élémentaires subis retirent d'abord du Mana ; bâton **et** focus ; 60 % du bouclier d'énergie compte comme armure. Logique : le Mana et le bouclier font toute la défense. [Avis] Ses passifs valent mieux que ses djinns ([Mobalytics](https://mobalytics.gg/poe-2/builds/definitiv-guide-to-varashta-sorceress-the-perfect-allrounder), en partie d'avant la 1.0).

### Warrior
- **Titan.** [Jeu] 15 % Davantage de Vie, petits passifs 50 % plus forts, 50 % Davantage d'Armure du torse, répliques des Fracas. Logique : solide avec n'importe quel équipement ; les Fracas frappent plusieurs fois. Faiblesse : lent.
- **Warbringer.** [Jeu] Blocage maximal de 75 %, armure brisée sous 0, totem qui prend 30 % des coups. Logique : le bouclier sert d'arme et de défense. [Avis] Shield Wall, l'un des départs les plus sûrs ([RankedBoost](https://rankedboost.com/path-of-exile-2/builds/shield-wall-warbringer/), [Conquest Capped](https://conquestcapped.com/guides/path-of-exile-2/shield-wall-warbringer-build/)) ; il faut se placer, les boss mobiles gênent. Très peu joué.
- **Smith of Kitava.** [Jeu] La résistance au feu maximale donne aussi froid et foudre ; torse normal obligatoire, mais aucune altération de dégâts, armure appliquée à l'élémentaire et au chaos. Logique : le plus résistant sur le papier. Faiblesse : on renonce à un torse rare ou unique ; dégâts à trouver ailleurs.

### Witch
- **Infernalist.** [Jeu] Réserver un tiers de sa Vie contre de l'Esprit, du Mana ou du Bouclier ; molosses infernaux. Logique : la Vie devient de l'Esprit, donc des créatures. [Avis] Spectres, mais seulement à partir de trois ([Conquest Capped](https://conquestcapped.com/guides/path-of-exile-2/minion-infernalist-build/)). Faiblesse : moins de vie disponible, créatures parfois à la traîne.
- **Blood Mage.** [Jeu] Les sorts coûtent aussi de la Vie, 20 % des dégâts des sorts sont drainés, 15 % de critique de base. Logique : le critique de base remplace en partie ce que l'arbre a perdu. Faiblesse : on se tue si l'on ne touche rien. Mal classée [Avis] (D sur [pathofexile2guide](https://pathofexile2guide.com/builds/), 16/12).
- **Lich.** [Jeu] La Vie ne bouge pas tant qu'il reste du bouclier d'énergie ; une malédiction de plus, sans fin ; ennemis maudits qui explosent. Logique : tout dans le bouclier. Build cité [Avis] : Essence Drain + Contagion ([Maxroll](https://maxroll.gg/poe2/build-guides/essence-drain-lich-build-guide)) ; [Jeu] Contagion propage le Drain quand l'ennemi meurt. Faiblesse : boss seuls, ennemis rapides ; 10 % des dégâts passent le bouclier avec Sans âme.
- **Abyssal Lich.** Variante de la Lich. [Jeu] Les sorts consomment une Charge de pouvoir pour déclencher une Apparition abyssale ; les offrandes agissent sur soi au lieu des créatures ; les squelettes que l'on créerait deviennent des âmes. Logique : jouer les outils d'invocateur **sans créatures**, pour se renforcer soi-même. Faiblesse : il faut des offrandes et des Charges de pouvoir en continu. Aucun avis 1.0 trouvé.

### Druid
- **Oracle.** [Jeu] Accès à des voies cachées de l'arbre, passifs prenables autour des clés de voûte sans être reliés, coups ennemis « défavorables ». Logique : l'arbre lui-même est plus grand ; plus on connaît le jeu, plus elle est forte. Faiblesse : facile à mal construire.
- **Shaman.** [Jeu] La Rage augmente aussi les sorts, runes et idoles avec leurs bonus Liés, défense qui s'adapte à l'élément reçu, 40 d'Esprit par emplacement de charme vide. Logique : Rage + élémentaire, solide contre un seul élément à la fois. Peu d'avis 1.0.

## 5. En résumé, pour choisir

| But | Pistes | Pourquoi |
|---|---|---|
| Premier personnage, peu de budget | Tactician, Warbringer (Shield Wall), Lich (Essence Drain) | la force vient de l'ascendance ou d'une compétence, pas d'un unique |
| Tuer vite des groupes | Deadeye, Master at Arms (Éviscération) | boucle qui se relance en tuant |
| Survivre | Smith of Kitava, Titan, Warbringer | plusieurs couches données par l'ascendance |
| Boss | Infiltrator, Assassin, Tactician | gros dégâts préparés d'avance |
| Bricoler ses idées | Gemling, Oracle, Amazon | règles changées, plusieurs voies |

Ce tableau est un avis de Claude fondé sur les textes et les résumés ci-dessus, **pas une mesure**.

## 6. Seize guides lus en entier, huit calculés (25/12/2026)

Le joueur a ouvert l'accès à quatre sites, dont les règles (robots.txt) acceptent les lectures automatiques. Lus : 8 guides de [RaidDex](https://raiddex.com/en/path-of-exile-2/builds) et 8 de [RankedBoost](https://rankedboost.com/path-of-exile-2/builds/). Maxroll interdit la lecture par une IA : aucun de ses guides n'a été ouvert. Les 8 builds de RaidDex, étape de fin de jeu (niveau 90), ont été refaits et calculés par le moteur de Path of Building. Leur contenu n'est pas dans ce dépôt.

**À lire comme des ordres de grandeur, pas comme un classement** : objets d'exemple du guide, sans qualité, réglages par défaut de Path of Building, une seule cible, quelques gemmes et runes non reprises. Les récompenses de campagne (Esprit, résistances) ne sont pas comptées.

| Build | Compétence | Dégâts/s | Vie + bouclier | Plus gros coup physique encaissé |
|---|---|---|---|---|
| Deadeye | Ice Shot | 138 000 | 2 255 + 773 | 3 100 |
| Amazon | Lightning Spear | 123 000 | 1 586 + 0 | 1 600 |
| Master at Arms | Eviscerate | 105 000 | 2 537 + 0 | 2 900 |
| Deadeye | Lightning Arrow | 80 000 | 1 810 + 0 | 1 900 |
| Stormweaver | Snap (sur ennemi gelé) | 75 000 par utilisation | 1 648 + 5 466 | 7 100 |
| Lich | Essence Drain | 58 000 | 1 336 + 7 604 | 11 500 |
| Martial Artist | Falling Thunder | 36 000 | 1 830 + 1 442 | 3 300 |
| Infernalist | Skeletal Brute (une créature sur sept sortes) | 16 000 | 1 982 + 7 852 | 10 100 |

### Conclusions
1. **On paie ses dégâts en survie.** Les trois builds les plus forts encaissent un coup physique de 1 600 à 3 100. Les trois builds à bouclier d'énergie encaissent 7 100 à 11 500, avec moins de dégâts affichés.
2. **L'évasion seule ne protège pas d'un gros coup.** Les archers et l'Amazon ont 7 000 à 10 000 d'évasion et presque rien derrière. Leur vraie défense est de tuer ou de geler avant d'être touchés.
3. **Le critique n'est plus la base.** Cinq des huit guides calculés s'en passent et le disent ; trois builds restent à 5 % de critique, celui de l'arme. L'Amazon le récupère par la précision.
4. **Le mana est le défaut le plus cité**, dans une douzaine de guides sur seize. Les compétences principales coûtent 88 à 217 par usage. Réponses communes : drain de mana sur un gant ou une bague, mana à la mort d'un ennemi.
5. **Chaque bon build a une boucle** : produire, puis dépenser. Engagement puis Éviscération ; geler puis Claquement ; Charges de pouvoir puis Grondement de tonnerre ; Contagion puis Drain d'essence.
6. **L'arme passe avant tout le reste**, dans les huit guides de RaidDex : dégâts et niveaux de compétence sur l'arme, puis Vie et résistances ailleurs.
7. **Un unique est rarement obligatoire** : sept des huit guides de RankedBoost n'en demandent aucun. Exceptions : Éviscération (deux Défenseverte) et Exsanguination (deux ou trois uniques précis).

### Ce que cela a appris sur l'overlay
- Corrigé : un soutien qui enlève un effet (Focalisation élémentaire empêche de geler) ou qui prend de la Vie (Extraction) était conseillé sans avertissement.
- L'outil ne mesure qu'une cible : il propose d'enlever Ricochet ou Volt, qui servent à tuer les groupes. Le panneau le dit maintenant.
- Une armée de créatures est comptée sorte par sorte, jamais en entier.

## 7. Ce qui manque
- Les notes de patch officielles, et un guide complet pour les classes non lues.
- Comparer de vrais personnages (poe.ninja, bloqué aussi).
- Calculer de vrais personnages, avec leurs vrais objets, dans des classes autres que Titan.
