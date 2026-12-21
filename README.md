# Application de réservation (React + CodeIgniter 4 + SQLite)

Le formulaire React est une application monopage (SPA), stylée avec Tailwind CSS. Le backend CodeIgniter 4 expose l'API JSON, gère l'authentification du back-office et stocke les données dans SQLite. En développement, Vite et CodeIgniter tournent séparément; en production, le build React est servi depuis `backend/public` par CodeIgniter.

## Prérequis

- PHP 8.2 ou supérieur avec `pdo_sqlite`, `intl` et `mbstring`
- Composer
- Node.js 20 ou supérieur et npm

## Installation locale

### 1. Installer et configurer le backend

```bash
cd backend
composer install
```

Depuis `backend`, créez `.env` uniquement s'il n'existe pas :

```bash
if [ ! -f .env ]; then cp .env.example .env; fi
```

S'il existe déjà, ne le remplacez pas : ajoutez-y les paramètres nécessaires, notamment `CI_ENVIRONMENT=development`, `API_DOCS_ENABLED=true` et `CI4_DATABASE_PATH=./data.db`. Configurez SMTP si vous voulez envoyer de vrais courriels; sans SMTP, l'envoi est simulé dans les logs.

Initialisez la base, puis créez le compte administrateur depuis `backend` :

```bash
php spark migrate
php spark admin:create admin@example.com
```

La migration crée uniquement les tables manquantes et conserve les données SQLite présentes. La commande de création du compte est interactive : le mot de passe n'est pas affiché et n'est jamais stocké en clair.

### 2. Démarrer le backend

Dans un premier terminal, depuis `backend` :
```bash
php spark serve --host 127.0.0.1 --port 8080
```

### 3. Installer et démarrer le formulaire

Dans un second terminal :
```bash
cd frontend
npm ci
npm run dev
```

- Formulaire : http://localhost:5173
- Back-office : http://localhost:5173/admin
- Documentation interactive de l'API : http://localhost:5173/api-docs
- API CI4 : http://localhost:8080/api

Swagger UI est disponible uniquement avec `CI_ENVIRONMENT=development` et `API_DOCS_ENABLED=true` (valeur par défaut en développement). La page documente les routes et leurs méthodes de contrôleur, et récupère automatiquement un jeton CSRF frais avant chaque requête d'écriture. Connectez-vous via `POST /api/auth/login` pour essayer les routes d'administration; la session doit rester sur la même origine.

Sans SMTP configuré, les emails sont simulés dans les logs CI4. En environnement local, le lien d'annulation est aussi retourné à l'interface après réservation.
Les modèles HTML des e-mails se trouvent dans `backend/app/Views/emails/` ; leur feuille de style modifiable est `backend/app/Views/emails/email.css`. Le CSS est intégré au message pour rester disponible dans les clients mail qui bloquent les feuilles de style externes.

## Synchronisation facultative avec Google Calendar

Cette intégration est **désactivée par défaut** : sans configuration Google, les réservations et le back-office fonctionnent normalement. Elle ne s’active qu’après configuration serveur puis connexion volontaire d’un compte Google depuis l’onglet **Calendrier** du back-office.

Pour l’activer :

1. Dans Google Cloud Console, créez un projet, activez **Google Calendar API** et configurez l’écran de consentement OAuth. Ajoutez le compte administrateur comme utilisateur de test si l’application est en mode test.
2. Créez un identifiant OAuth de type **Application Web**. Ajoutez comme URI de redirection autorisée l’adresse exacte `https://votre-domaine/api/admin/google-calendar/callback` (en local : `http://localhost:8080/api/admin/google-calendar/callback`).
3. Dans le `.env` du backend, renseignez `GOOGLE_CALENDAR_CLIENT_ID` et `GOOGLE_CALENDAR_CLIENT_SECRET`. L’URI de redirection est dérivée de `app.baseURL` par défaut ; `GOOGLE_CALENDAR_REDIRECT_URI` permet de la préciser si nécessaire. `GOOGLE_CALENDAR_ID` est facultatif et vaut `primary` par défaut.
4. Configurez une clé `encryption.key` dédiée et stable dans le `.env` du backend afin que les jetons OAuth soient chiffrés dans la base. Si aucune clé d’application n’existe déjà, `php spark key:generate` peut en générer une. Ne la publiez pas et ne la changez pas sans migrer les jetons existants.
5. Appliquez les migrations (`php spark migrate`), connectez-vous au back-office, ouvrez **Calendrier**, puis cliquez sur **Connecter Google Calendar** et autorisez l’accès.

Seuls les rendez-vous confirmés sont créés ou mis à jour. Une annulation ou un déplacement qui remet le rendez-vous en attente retire l’événement ; en cas d’échec temporaire, l’administrateur peut relancer la synchronisation depuis l’agenda. Déconnecter Google arrête les futures synchronisations, révoque le jeton lorsque possible et **laisse les événements déjà présents** dans le calendrier. Les événements créés par l’application sont marqués comme privés et ne contiennent que le nom du client et la durée du rendez-vous.

## Build du formulaire pour la production

```bash
cd frontend
npm ci
npm run build
```

Le build est nécessaire après chaque modification du frontend. Vite compile le formulaire React et écrit `index.html` ainsi que les fichiers versionnés dans `backend/public`. C'est cette version compilée qu'Apache sert en production; `npm run dev` est réservé au développement.

Pour le déploiement, configurez le serveur web avec **uniquement** `backend/public` comme racine, désactivez l'accès HTTP direct aux fichiers cachés et conservez `backend/public/index.php` et `backend/public/.htaccess`. Le frontend et l'API partagent ainsi une origine, ce qui permet des cookies de session `SameSite=Strict`.

Voir le [guide de déploiement Apache](./DEPLOYMENT.md) pour les prérequis PHP, le VirtualHost, les permissions SQLite, HTTPS, les migrations et la création du compte admin.

En production, définissez `CI_ENVIRONMENT=production` et `API_DOCS_ENABLED=false`. Les routes et la page Swagger ne sont alors pas enregistrées/compilées; la spécification OpenAPI est inaccessible. La condition d'environnement côté backend désactive Swagger même si le drapeau est accidentellement laissé à `true`.

En production :

- définissez `CI_ENVIRONMENT=production`, `app.baseURL` et `FRONTEND_URL` avec l'URL HTTPS publique, et configurez HTTPS de bout en bout;
- renseignez SMTP si les emails doivent être réellement envoyés;
- ajoutez un CAPTCHA (par exemple Turnstile) si le formulaire est exposé publiquement;
- protégez les sauvegardes SQLite et `writable/`, surveillez les logs et appliquez les mises à jour Composer/npm;
- ne publiez jamais `backend/` comme racine web : seule `backend/public` doit être accessible.

## Tests

```bash
cd backend
composer test
```

## Protections mises en place

- Validation stricte côté serveur, champs inattendus refusés et champs texte nettoyés.
- Requêtes préparées via Query Builder/Models CI4 et contraintes SQLite, y compris un trigger anti-chevauchement pour les créneaux.
- Mots de passe hachés avec `password_hash`, session admin HttpOnly/SameSite=Strict, renouvelée à la connexion, expiration après 30 minutes.
- Protection CSRF CI4 en mode cookie; avant chaque requête mutante, le frontend récupère le jeton via `/api/csrf`, le conserve temporairement en mémoire puis l’envoie dans l’en-tête `X-CSRF-TOKEN`. Il n’est pas persisté dans `localStorage`.
- Verrouillage après cinq échecs de connexion et limitation du débit des routes sensibles.
- En-têtes de sécurité, limites de taille des requêtes, honeypot, et erreurs JSON génériques côté client.
- Jeton d'annulation aléatoire de 256 bits; seul son hash SHA-256 est stocké.
- Routes admin protégées par filtre d'authentification, journal d'audit, et échappement anti-injection de formules dans le CSV.

Voir [l'audit de sécurité](./SECURITY_AUDIT.md) pour l'état détaillé des protections et les recommandations Turnstile, Cloudflare et CodeIgniter.

## Licence

Ce projet est sous licence [MIT](./LICENSE). Vous êtes libre de l'utiliser, de le copier, de le modifier, de le diffuser et de le vendre, sous réserve d'inclure la notice de copyright et la permission dans toutes les copies ou parties substantielles du logiciel.

Une application peut être hébergée comme webapp sur un serveur PHP; le développement local nécessite simplement les deux processus ci-dessus. Ces mesures réduisent les risques mais ne remplacent pas HTTPS, les sauvegardes, la gestion des secrets ni les mises à jour régulières.
