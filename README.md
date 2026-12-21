# Application de réservation (React + CodeIgniter 4 + SQLite)

Une application de prise de rendez-vous complète : formulaire React (SPA, Tailwind CSS) côté client, et API JSON CodeIgniter 4 côté serveur avec authentification back-office, stockage SQLite et synchronisation facultative avec Google Calendar.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![PHP](https://img.shields.io/badge/PHP-8.2+-blue.svg)](https://php.net)
[![CodeIgniter 4](https://img.shields.io/badge/CodeIgniter-4-red.svg)](https://codeigniter.com)
[![React](https://img.shields.io/badge/React-18-blue.svg)](https://react.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-38bdf8.svg)](https://tailwindcss.com)

---

## Sommaire

- [Démarrage rapide](#démarrage-rapide)
- [Prérequis](#prérequis)
- [Installation locale](#installation-locale)
- [Utilisation](#utilisation)
- [Synchronisation Google Calendar (optionnelle)](#synchronisation-google-calendar-optionnelle)
- [Build pour la production](#build-pour-la-production)
- [Déploiement](#déploiement)
- [Tests](#tests)
- [Sécurité](#sécurité)
- [Licence](#licence)

---

## Démarrage rapide

```bash
# 1. Cloner le dépôt
git clone https://github.com/jcfauquenot/reservation.git
cd reservation

# 2. Backend (CodeIgniter 4)
cd backend
composer install
cp .env.example .env   # adaptez si besoin
php spark migrate
php spark admin:create admin@example.com
php spark serve --host 127.0.0.1 --port 8080

# 3. Frontend (React + Vite), dans un autre terminal
cd ../frontend
npm ci
npm run dev
```

- **Formulaire** : http://localhost:5173
- **Back-office** : http://localhost:5173/admin
- **API CI4** : http://localhost:8080/api
- **Documentation API** : http://localhost:5173/api-docs (uniquement en développement)

---

## Prérequis

- **PHP 8.2+** avec les extensions `pdo_sqlite`, `intl` et `mbstring`
- **Composer**
- **Node.js 20+** et `npm`

---

## Installation locale

### Backend

Depuis le dossier `backend` :

```bash
composer install
```

Créez le fichier `.env` uniquement s'il n'existe pas :

```bash
if [ ! -f .env ]; then cp .env.example .env; fi
```

Adaptez les paramètres nécessaires : `CI_ENVIRONMENT=development`, `app.baseURL`, `FRONTEND_URL`, et configurez SMTP si vous voulez envoyer de vrais courriels (sinon l'envoi est simulé dans les logs).

Initialisez la base de données et créez le compte administrateur :

```bash
php spark migrate
php spark admin:create admin@example.com
```

> La migration crée uniquement les tables manquantes et conserve les données SQLite existantes. La création du compte est interactive : le mot de passe n'est jamais affiché ni stocké en clair.

Démarrez le serveur :

```bash
php spark serve --host 127.0.0.1 --port 8080
```

### Frontend

Dans un second terminal :

```bash
cd frontend
npm ci
npm run dev
```

---

## Utilisation

| Fonctionnalité | URL (développement) |
|---|---|
| Formulaire de réservation | http://localhost:5173 |
| Back-office (admin) | http://localhost:5173/admin |
| Documentation de l'API | http://localhost:5173/api-docs |
| API backend | http://localhost:8080/api |

La documentation Swagger est disponible uniquement avec `CI_ENVIRONMENT=development` et `API_DOCS_ENABLED=true`.

Les modèles d'e-mails se trouvent dans `backend/app/Views/emails/` ; leur feuille de style est `backend/app/Views/emails/email.css`.

---

## Synchronisation Google Calendar (optionnelle)

Cette intégration est **désactivée par défaut**. Elle ne s'active qu'après configuration serveur puis connexion volontaire d'un compte Google depuis l'onglet **Calendrier** du back-office.

Pour l'activer :

1. Dans **Google Cloud Console**, créez un projet, activez **Google Calendar API** et configurez l'écran de consentement OAuth.
2. Créez un identifiant OAuth de type **Application Web** avec comme URI de redirection : `https://votre-domaine/api/admin/google-calendar/callback` (en local : `http://localhost:8080/api/admin/google-calendar/callback`).
3. Dans le `.env` du backend, renseignez `GOOGLE_CALENDAR_CLIENT_ID` et `GOOGLE_CALENDAR_CLIENT_SECRET`.
4. Configurez une clé `encryption.key` dédiée et stable dans le `.env` (générable avec `php spark key:generate`). Ne la publiez pas.
5. Appliquez les migrations (`php spark migrate`), connectez-vous au back-office, ouvrez **Calendrier**, puis cliquez sur **Connecter Google Calendar**.

Les événements créés sont marqués comme privés et contiennent uniquement le nom du client et la durée du rendez-vous.

---

## Build pour la production

```bash
cd frontend
npm ci
npm run build
```

Le build Vite compile le formulaire React et écrit les fichiers dans `backend/public`. C'est cette version compilée qu'Apache sert en production.

Configurez le serveur web avec **uniquement** `backend/public` comme racine web. Le frontend et l'API partagent ainsi une seule origine (cookies de session `SameSite=Strict`).

Voir le [guide de déploiement Apache](./DEPLOYMENT.md) pour les prérequis PHP, le VirtualHost, les permissions SQLite, HTTPS et la création du compte admin.

En production :

- Définissez `CI_ENVIRONMENT=production`, `app.baseURL` et `FRONTEND_URL` avec l'URL HTTPS publique.
- Désactivez `API_DOCS_ENABLED=false`.
- Configurez SMTP si les emails doivent être réellement envoyés.
- Ajoutez un CAPTCHA (ex: Turnstile) si le formulaire est exposé publiquement.
- Ne publiez jamais `backend/` comme racine web : seule `backend/public` doit être accessible.

---

## Tests

```bash
cd backend
composer test
```

---

## Sécurité

- Validation stricte côté serveur, requêtes préparées, trigger anti-chevauchement des créneaux.
- Mots de passe hachés (`password_hash`), session admin `HttpOnly`/`SameSite=Strict`, verrouillage après 5 échecs.
- Protection CSRF CI4 avec jeton récupéré dynamiquement (non persisté en `localStorage`).
- En-têtes de sécurité, honeypot, limites de taille de requêtes, journal d'audit.

Consultez [l'audit de sécurité](./SECURITY_AUDIT.md) pour le détail des protections et les recommandations (Turnstile, Cloudflare, CodeIgniter).

---

## Licence

Ce projet est sous licence **MIT**. Vous êtes libre de l'utiliser, de le copier, de le modifier, de le diffuser et de le vendre, sous réserve d'inclure la notice de copyright et la permission dans toutes les copies ou parties substantielles du logiciel.

Voir le fichier [LICENSE](./LICENSE) pour le texte complet.

---

Développé par **jcfauquenot** — 2026
