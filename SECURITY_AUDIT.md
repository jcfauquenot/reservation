# Audit de sécurité

## Résumé

L'application possède déjà plusieurs protections utiles côté CodeIgniter 4 : contrôle d'accès au back-office, CSRF, validation serveur, requêtes via les modèles/Query Builder, limitation du débit, cookies de session renforcés et en-têtes de sécurité.

Pour un formulaire de réservation public, les améliorations les plus pertinentes sont :

1. Ajouter **Cloudflare Turnstile**, avec validation obligatoire du jeton par le backend.
2. Placer le domaine derrière **Cloudflare** pour ajouter une couche réseau (filtrage, protection DDoS et règles anti-robot disponibles selon le forfait).
3. Conserver et tester les protections applicatives existantes : **CSRF, validation serveur, requêtes paramétrées et Throttler CI4**. Ces protections se complètent et ne se remplacent pas.

Point d'attention prioritaire avant d'activer Cloudflare : `Config\App::$proxyIPs` est vide. Il faudra configurer les proxys Cloudflare de confiance et empêcher l'accès direct à l'origine; sinon les limites par IP et les journaux peuvent attribuer les requêtes à l'adresse du proxy plutôt qu'au visiteur.

## Portée et limites

Cet audit est une revue statique ciblée du code et de la documentation du dépôt. Il ne comprend pas de test d'intrusion, d'analyse dynamique, d'analyse des dépendances ni de vérification du DNS, du compte Cloudflare, du certificat, du pare-feu, des sauvegardes ou de la configuration réelle du serveur de production. Les éléments d'infrastructure non présents dans le dépôt sont donc indiqués comme **à vérifier**, et non comme absents.

## Protections déjà en place dans le code

### Accès et sessions d'administration

- L'auto-routage CodeIgniter est désactivé et les routes d'administration sont regroupées derrière `adminAuth`. Le filtre vérifie l'existence de l'administrateur et son rôle.
- Les mots de passe sont vérifiés avec `password_verify`; un hash factice est utilisé lorsque l'adresse n'existe pas, et les erreurs d'identification restent génériques.
- La session est renouvelée à la connexion et expire après 30 minutes. Les cookies sont configurés `HttpOnly`, `SameSite=Strict`, et `Secure` en production.
- La connexion verrouille un compte après cinq échecs pendant 15 minutes et est aussi soumise au limiteur d'API.

Références : [Routes.php](./backend/app/Config/Routes.php), [AdminAuthFilter.php](./backend/app/Filters/AdminAuthFilter.php), [AuthController.php](./backend/app/Controllers/Api/AuthController.php), [Session.php](./backend/app/Config/Session.php), [Cookie.php](./backend/app/Config/Cookie.php).

### CSRF

- Le filtre CSRF est enregistré globalement et utilise la protection par cookie de CodeIgniter.
- Le client récupère un jeton avant chaque requête mutante et l'envoie dans `X-CSRF-TOKEN`; il ne le conserve pas dans `localStorage`.
- Une requête rejetée reçoit une réponse `403`.

Le CSRF protège les sessions authentifiées contre des requêtes déclenchées depuis un autre site. Il ne détecte pas les robots qui soumettent directement le formulaire public et ne remplace donc pas Turnstile.

Références : [Filters.php](./backend/app/Config/Filters.php), [Security.php](./backend/app/Config/Security.php), [ApiCsrfFilter.php](./backend/app/Filters/ApiCsrfFilter.php), [api.js](./frontend/src/api.js).

### Validation, données et accès à la base

- Le contrôleur de réservation contrôle les champs autorisés, les types, les formats, les longueurs, le consentement, la date et la durée. Les règles côté React améliorent l'expérience, mais le serveur les réapplique indépendamment.
- Les modèles limitent les champs modifiables (`allowedFields`) et les requêtes utilisent les modèles ou le Query Builder CodeIgniter.
- Le service vérifie que le créneau est encore disponible au moment de la réservation; la base protège aussi contre les chevauchements.
- Le jeton d'annulation est aléatoire (256 bits) et seul son hash SHA-256 est stocké.
- Le contrôleur d'administration échappe les cellules du CSV contre l'injection de formules.

Références : [BookingController.php](./backend/app/Controllers/Api/BookingController.php), [ReservationService.php](./backend/app/Services/ReservationService.php), [BookingModel.php](./backend/app/Models/BookingModel.php), [CancellationController.php](./backend/app/Controllers/Api/CancellationController.php), [AdminController.php](./backend/app/Controllers/Api/AdminController.php).

### Limitation du débit et taille des requêtes

Le filtre API limite les corps de requête à 10 Ko et configure les quotas suivants :

| Route / catégorie | Limite configurée |
| --- | ---: |
| Connexion | 10 requêtes par 15 minutes |
| Création d'une réservation | 10 par heure |
| Annulation / modification par jeton | 20 par 15 minutes |
| Autres routes API | 120 par minute |

Les limites sont calculées par adresse IP. Le cache CI4 est actuellement configuré avec le pilote fichier : cela convient à une instance unique, mais une installation répartie sur plusieurs serveurs devra utiliser un stockage partagé (par exemple Redis) pour avoir des quotas cohérents.

Références : [ApiThrottleFilter.php](./backend/app/Filters/ApiThrottleFilter.php), [Cache.php](./backend/app/Config/Cache.php).

### En-têtes et déploiement

- Le filtre `SecureHeaders` est requis globalement et la CSP est activée avec des sources restrictives; les scripts sont limités à l'origine, les cadres et objets embarqués sont interdits par défaut.
- HTTPS est forcé en production par la configuration CodeIgniter.
- Le guide de déploiement recommande de servir uniquement `backend/public`, de placer la base SQLite dans `writable` et de garder `.env` hors du dépôt. Le `.htaccess` de `public` désactive l'indexation des répertoires.
- Les réponses API reçoivent `Cache-Control: no-store`; les erreurs serveur API retournent un message générique au client.

Références : [App.php](./backend/app/Config/App.php), [ContentSecurityPolicy.php](./backend/app/Config/ContentSecurityPolicy.php), [ApiThrottleFilter.php](./backend/app/Filters/ApiThrottleFilter.php), [public/.htaccess](./backend/public/.htaccess), [DEPLOYMENT.md](./DEPLOYMENT.md), [backend/.gitignore](./backend/.gitignore).

## Améliorations recommandées

### Priorité 1 — Turnstile sur la réservation publique

**Constat :** un honeypot existe, mais aucune intégration Turnstile ni vérification CAPTCHA côté serveur n'a été trouvée.

**Mise en place recommandée :**

1. Afficher le widget Turnstile dans le formulaire et transmettre son jeton avec la réservation.
2. Conserver la clé secrète uniquement dans la configuration privée du backend (par exemple `.env`); la clé de site publique peut être utilisée par React.
3. Dans `BookingController`, vérifier le jeton auprès du service officiel de vérification côté serveur avant de créer la réservation. Refuser un jeton absent, invalide, expiré ou déjà utilisé, et vérifier le nom d'hôte et l'action attendus lorsque ces contrôles sont configurés.
4. En cas d'indisponibilité du service de vérification, ne pas créer la réservation sans contrôle. Retourner une erreur générique et journaliser l'incident sans enregistrer le jeton secret.
5. Ajouter à la CSP les seules origines Turnstile nécessaires, notamment pour le script et le cadre de défi, puis vérifier le formulaire en production.

**Pourquoi :** le formulaire est public et peut être soumis automatiquement. Turnstile ajoute un coût aux soumissions automatisées et réduit le spam. Le contrôle serveur est indispensable : un contrôle uniquement dans React peut être contourné. Turnstile n'est cependant pas une preuve d'identité ni une raison de retirer CSRF, validation ou Throttler.

### Priorité 1 — Cloudflare devant le domaine

**Constat :** le dépôt ne permet pas de confirmer si le DNS ou le trafic de production passe déjà par Cloudflare.

**Mise en place recommandée :**

- Activer le proxy Cloudflare pour les enregistrements web concernés et configurer le chiffrement **Full (strict)** entre Cloudflare et le serveur d'origine. Ne pas utiliser le mode Flexible.
- Activer les protections réseau et les règles WAF/anti-robot disponibles dans le forfait choisi. Envisager des règles de limitation supplémentaires pour la connexion et `POST /api/bookings`.
- Ne pas mettre en cache `/api/*`, les pages d'administration ou les réponses contenant des jetons.
- Restreindre le pare-feu du serveur d'origine aux adresses Cloudflare nécessaires, afin que le domaine ne puisse pas être contourné en appelant directement l'IP du serveur.
- Configurer `Config\App::$proxyIPs` avec les plages Cloudflare officielles et un en-tête client vérifié, puis confirmer que `getIPAddress()` renvoie bien l'adresse du visiteur. Ne jamais faire confiance à un en-tête transféré sans vérifier que la requête provient d'un proxy de confiance.
- Tester HTTPS, les redirections et les cookies après activation; conserver `CI_ENVIRONMENT=production`.

**Pourquoi :** Cloudflare peut filtrer du trafic avant qu'il n'atteigne PHP et aider contre les attaques réseau, les robots et les pics de requêtes. En revanche, il ne protège pas contre une logique métier défectueuse, ne remplace pas CSRF ou la validation serveur, et ne bloque pas l'accès à l'origine si celui-ci reste directement joignable.

**Dépendance importante :** `App::$proxyIPs` est actuellement vide. Sans configuration correcte, le limiteur par IP peut traiter tous les visiteurs comme une seule adresse Cloudflare; les journaux d'audit auront également une IP incorrecte. Une configuration trop permissive peut au contraire permettre de falsifier l'IP.

### Priorité 2 — Garder et tester les protections CodeIgniter

- Ne pas retirer le filtre CSRF après l'ajout de Turnstile ou de Cloudflare.
- Garder la validation côté serveur et les requêtes paramétrées; ne jamais considérer la validation React comme une frontière de sécurité.
- Ajuster les quotas à partir du trafic réel et surveiller les réponses `429`. Après mise en place d'un proxy, tester explicitement que deux visiteurs ont bien des compteurs distincts.
- Si plusieurs instances applicatives sont utilisées, remplacer le cache fichier du limiteur par un backend partagé.
- Ajouter des tests ciblés : jeton CSRF absent/invalide, validation invalide côté serveur, route admin sans session, limites `429`, réservation sans jeton Turnstile et jeton Turnstile refusé.

**Pourquoi :** ces contrôles protègent des risques différents : CSRF contre les requêtes inter-sites, validation contre les données inattendues, requêtes paramétrées contre l'injection SQL, et Throttler contre l'abus de volume.

### Priorité 2 — Réduire les risques pour le compte administrateur

- Ajouter une authentification multifacteur, ou à défaut restreindre l'accès au back-office par une couche d'accès réseau appropriée.
- Réexaminer le verrouillage fixe après cinq échecs : il protège contre les essais répétés, mais peut aussi rendre temporairement inaccessible un compte admin en cas d'échecs ciblés. Ajouter des alertes et un mécanisme de récupération sûr; éviter une politique qui permettrait de bloquer durablement un compte.

### Priorité 2 — Rétention, sauvegardes et journalisation

- Le formulaire annonce une conservation des données de 12 mois, mais aucun processus automatique de purge n'a été identifié dans le code examiné. Mettre en place une suppression planifiée après la durée annoncée, ou aligner le texte d'information sur la politique réellement appliquée.
- Sauvegarder la base SQLite et les fichiers nécessaires, chiffrer les sauvegardes, limiter leur accès et tester régulièrement leur restauration.
- Protéger les journaux, qui contiennent notamment les adresses IP et certaines informations d'identification; définir une durée de conservation et limiter les accès.

### Priorité 3 — Vérifications de production et maintenance

- Vérifier sur le domaine réel les réponses HTTPS, les attributs des cookies (`Secure`, `HttpOnly`, `SameSite`), la CSP et les en-têtes de sécurité. N'activer une politique HSTS longue qu'après confirmation que tout le domaine est servi en HTTPS.
- Maintenir PHP, CodeIgniter et les dépendances npm/Composer à jour; exécuter périodiquement les outils d'audit de dépendances dans la chaîne de déploiement.
- Surveiller les erreurs 4xx/5xx, les refus CSRF, les `429`, les échecs de connexion et les indisponibilités de Turnstile, sans journaliser les mots de passe, les secrets ou les jetons complets.

## Ordre de mise en œuvre proposé

1. **Avant l'exposition publique :** confirmer HTTPS, `CI_ENVIRONMENT=production`, racine web `backend/public`, base hors de la racine publique, `.env` protégé et sauvegardes restaurables.
2. **Lors de l'activation Cloudflare :** activer TLS strict, règles réseau/WAF appropriées, restriction de l'origine et configuration/test de `proxyIPs`.
3. **Pour le formulaire public :** intégrer Turnstile dans React et vérifier son jeton dans le backend, puis mettre à jour et tester la CSP.
4. **Après mise en service :** exécuter les tests de sécurité ciblés, surveiller les limites et les erreurs, puis traiter MFA, rétention et contrôles périodiques.

## Conclusion

La base applicative comporte déjà des défenses importantes et adaptées à une petite application de réservation. La combinaison recommandée est bien **Turnstile + Cloudflare + protections CI4**, à condition que Turnstile soit vérifié côté serveur et que l'adresse IP réelle soit transmise à CodeIgniter via des proxys strictement approuvés. L'audit ne confirme pas l'état de l'infrastructure de production; ces réglages doivent être vérifiés sur le serveur et le domaine réels.
