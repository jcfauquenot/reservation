# Déploiement en production (Apache + CodeIgniter 4 + React)

Ce guide décrit un déploiement sur un serveur Debian ou Ubuntu avec Apache. Il suppose que le nom de domaine pointe déjà vers le serveur. Adaptez les chemins et le nom de domaine à votre hébergement.

## Architecture en production

Apache sert l'application React compilée et transmet les autres requêtes à CodeIgniter 4. Le document root doit être **uniquement** `backend/public` : le code source, `.env`, `vendor`, la base SQLite et les journaux ne doivent jamais être publiés directement.

Node.js et npm ne sont nécessaires que pour compiler React. Ils ne sont pas requis pour faire tourner l'application après le build. SQLite ne nécessite pas de serveur de base de données séparé.

## 1. Installer les prérequis

Sur Debian/Ubuntu :

```bash
sudo apt update
sudo apt install apache2 libapache2-mod-php php php-cli php-intl php-mbstring \
  php-sqlite3 php-xml php-curl unzip git composer certbot python3-certbot-apache
```

Le projet requiert PHP **8.2 ou ultérieur**. Vérifiez la version et les extensions :

```bash
php -v
php -m
```

Assurez-vous que `intl`, `mbstring`, `pdo_sqlite` et `sqlite3` sont disponibles pour PHP CLI et Apache. Si votre distribution fournit une version PHP antérieure à 8.2, configurez un dépôt PHP adapté avant de continuer.

Activez les modules Apache nécessaires :

```bash
sudo a2enmod rewrite headers
sudo systemctl restart apache2
```

Installez également Node.js 20 ou ultérieur et npm sur la machine qui effectuera le build (le serveur ou une machine de déploiement).

## 2. Déposer le projet et construire le formulaire React

Déposez le projet dans un répertoire non public, par exemple `/var/www/reservation`. Ne configurez pas Apache avec ce répertoire comme document root.

Depuis la racine du projet :

```bash
cd /var/www/reservation/frontend
npm ci
npm run build
```

Ce build est **obligatoire** pour publier le formulaire : il compile React/Tailwind et écrit `index.html` et les assets versionnés dans `backend/public`. Il faut le refaire après chaque changement du frontend. Le bundle de production n'inclut ni la page ni les composants Swagger de développement.

Vous pouvez compiler sur une machine de déploiement plutôt que sur le serveur. Dans ce cas, transférez aussi le contenu compilé de `backend/public` avec le backend.

Ne supprimez pas `backend/public/index.php` ni `backend/public/.htaccess` : Vite est configuré pour conserver les fichiers existants dans ce répertoire, et ils sont nécessaires à CI4 et aux règles de réécriture Apache.

## 3. Installer les dépendances PHP

```bash
cd /var/www/reservation/backend
composer install --no-dev --optimize-autoloader --no-interaction
```

## 4. Configurer l'environnement et SQLite

Créez `.env` sans écraser un fichier existant :

```bash
cd /var/www/reservation/backend
if [ ! -f .env ]; then cp .env.example .env; fi
```

Modifiez `.env` avec les valeurs de production, par exemple :

```ini
CI_ENVIRONMENT=production
API_DOCS_ENABLED=false
app.baseURL=https://example.com/
FRONTEND_URL=https://example.com
CI4_DATABASE_PATH=./writable/reservations.sqlite
```

Remplacez `example.com` par votre domaine. Configurez également les paramètres SMTP si l'application doit envoyer de vrais courriels. Ne publiez pas et ne versionnez jamais `.env`.

### Google Calendar (facultatif)

La synchronisation Google Calendar est désactivée tant que ces paramètres ne sont pas configurés et qu’un administrateur n’a pas connecté son compte depuis le back-office. L’application continue de fonctionner normalement si vous ne souhaitez pas l’activer.

Pour l’activer, configurez l’écran de consentement OAuth et un client OAuth de type **Application Web** dans Google Cloud Console, puis activez Google Calendar API. En production, ajoutez exactement `https://example.com/api/admin/google-calendar/callback` comme URI de redirection autorisée et définissez dans `.env` :

```ini
GOOGLE_CALENDAR_CLIENT_ID=votre-identifiant-oauth
GOOGLE_CALENDAR_CLIENT_SECRET=votre-secret-oauth
GOOGLE_CALENDAR_REDIRECT_URI=https://example.com/api/admin/google-calendar/callback
GOOGLE_CALENDAR_ID=primary
```

Configurez aussi une clé `encryption.key` stable pour chiffrer les jetons Google stockés dans SQLite. Si aucune clé d’application n’existe, générez-en une avec `php spark key:generate` avant de verrouiller les permissions de `.env`. Gardez cette clé privée et sauvegardez-la de façon sécurisée avec la base : la perdre empêchera de déchiffrer les jetons. N’ajoutez pas les identifiants OAuth au dépôt.

Appliquez ensuite les migrations avec `php spark migrate`, puis connectez le compte Google choisi depuis l’onglet **Calendrier** du back-office. Seuls les rendez-vous confirmés sont synchronisés ; l’annulation ou le déplacement vers un rendez-vous en attente retire l’événement. Déconnecter Google arrête les mises à jour automatiques, mais ne supprime pas les événements déjà créés dans le calendrier.

La documentation Swagger est réservée au développement. Gardez `CI_ENVIRONMENT=production` et `API_DOCS_ENABLED=false` en production : le backend n'enregistre alors pas `/api/openapi.json`, et le build de production n'inclut ni la page `/api-docs` ni Swagger UI. Même si `API_DOCS_ENABLED` est mis à `true` par erreur, la condition `CI_ENVIRONMENT=development` empêche l'accès en production.

Le chemin SQLite ci-dessus place la base dans `backend/writable`, hors du document root. Si vous migrez une base existante, sauvegardez-la, transférez-la dans ce répertoire et configurez `CI4_DATABASE_PATH` pour pointer vers ce fichier **avant** d'exécuter les migrations. Cela évite de démarrer par erreur sur une nouvelle base vide.

## 5. Donner les permissions d'écriture nécessaires

Apache doit pouvoir écrire dans `writable` et dans le fichier SQLite. Il n'a pas besoin de pouvoir modifier les fichiers du code :

```bash
sudo chown -R www-data:www-data /var/www/reservation/backend/writable
sudo chmod -R u+rwX,go-rwx /var/www/reservation/backend/writable
```

Ces commandes supposent que le processus Apache s'exécute sous `www-data`, comme c'est habituel sur Debian/Ubuntu. N'utilisez pas `chmod 777`.

## 6. Exécuter les migrations et créer le compte admin

Depuis le répertoire backend, exécutez les commandes avec l'utilisateur Apache afin que la base et ses fichiers restent accessibles à l'application :

```bash
cd /var/www/reservation/backend
sudo -u www-data -- php spark migrate
sudo -u www-data -- php spark admin:create admin@example.com
```

Choisissez votre propre adresse. Le terminal vous demandera le mot de passe sans l'afficher. Cette commande crée un compte ; elle ne remplace pas un compte qui existe déjà.

## 7. Configurer le VirtualHost Apache

Créez par exemple `/etc/apache2/sites-available/reservation.conf` :

```apache
<VirtualHost *:80>
    ServerName example.com
    DocumentRoot /var/www/reservation/backend/public

    <Directory /var/www/reservation/backend/public>
        Options -Indexes +FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>

    ErrorLog ${APACHE_LOG_DIR}/reservation-error.log
    CustomLog ${APACHE_LOG_DIR}/reservation-access.log combined
</VirtualHost>
```

Activez le site et vérifiez la configuration :

```bash
sudo a2ensite reservation.conf
sudo apachectl configtest
sudo systemctl reload apache2
```

`AllowOverride All` permet à Apache d'appliquer le `.htaccess` de CI4, qui redirige les URL vers son point d'entrée.

## 8. Activer HTTPS

Une fois le DNS du domaine configuré et le VirtualHost HTTP accessible :

```bash
sudo certbot --apache -d example.com
```

Suivez les instructions de Certbot pour installer le certificat et rediriger le trafic HTTP vers HTTPS. L'application doit rester configurée avec les URL `https://` dans `.env`.

## 9. Vérifier le déploiement

- Ouvrez `https://example.com/` et vérifiez que le formulaire s'affiche.
- Ouvrez `https://example.com/admin` et connectez-vous avec le compte créé.
- Vérifiez que les requêtes vers `/api/...` fonctionnent depuis l'application.
- Consultez les journaux Apache et `backend/writable/logs` si une erreur survient.

En production, n'utilisez pas `php spark serve` : c'est un serveur de développement. Apache doit servir `backend/public`.

## Mises à jour et sauvegardes

Avant une mise à jour, sauvegardez la base SQLite et `.env`. Pour déployer une nouvelle version, mettez à jour le code, reconstruisez React, exécutez `composer install --no-dev --optimize-autoloader`, puis appliquez les nouvelles migrations avec `php spark migrate`. Ne remplacez pas la base de production par celle de développement.
