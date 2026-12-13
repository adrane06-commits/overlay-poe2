// Titre de la fenêtre au premier plan : avant une copie de test, vérifier que le joueur n'est ni en jeu ni devant une vidéo.
// Usage : node scripts/dev/fg.ts
import { foregroundTitle, stopForeground } from '../../src/main/foreground.ts';
console.log(await foregroundTitle());
stopForeground();
