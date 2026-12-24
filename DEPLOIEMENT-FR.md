# Hollow Meridian — déploiement en ligne

## Configuration
- Application Node.js (version 22 ou supérieure)
- Serveur HTTP + WebSocket
- Commande de démarrage : `npm start`
- Port : fourni automatiquement par la plateforme via `PORT`

## Déployer sur Render
1. Créer un compte sur https://render.com/.
2. Créer un dépôt GitHub et y téléverser le contenu de ce dossier (les fichiers `package.json`, `render.yaml`, `server/`, `public/`, `shared/` et `test/` doivent être à la racine du dépôt).
3. Dans Render, choisir **New +** puis **Blueprint** et connecter le dépôt GitHub.
4. Render détectera `render.yaml`. Valider la création du service `hollow-meridian`.
5. Attendre la fin du déploiement, puis ouvrir l'URL `https://...onrender.com` affichée par Render.
6. Partager cette URL avec le deuxième joueur. Chacun ouvre le lien dans son navigateur. Un joueur crée une salle privée et transmet le code à l'autre, qui le saisit pour rejoindre.

## Important
- Le plan gratuit peut mettre le service en veille après une période sans activité. Le premier démarrage peut alors prendre un peu de temps.
- Le système de profils et de sauvegardes écrit dans `data/db.json`. Le système de fichiers du plan gratuit n'est pas persistant : les profils et sauvegardes peuvent être perdus lors d'un redémarrage ou d'un redéploiement. Pour conserver durablement les données, il faudra un disque persistant sur une offre payante ou adapter le stockage à une base de données.
- Le jeu est un prototype destiné aux tests entre amis, pas encore renforcé pour un lancement public.
