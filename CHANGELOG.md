# Journal des changements

## v0.1.0-rc.2 — 17 décembre 2026

- Raccordement Staging opt-in du catalogue versionné et protection contre l’initialisation automatique des anciens prix.
- Archives des packs, extensions et services consultables en lecture seule. Modèles Standard et Premium inchangés.
- Simulation sur sauvegarde, publication et retour par archivage testés sur instance jetable.
- Lecture des conditions contractuelles figées et exclusion des essais versionnés des revenus mensuels estimés.
- Règles de confidentialité et de lecture historiques réconciliées. Configuration Hosting limitée à Staging.
- 12 suites de règles, 2 tests catalogue, 183 tests hors ligne, typecheck et build réussis. Recette Premium réussie sur Auth et Firestore isolés.
- Migration réservée à la session locale Staging explicitement activée. Simulation par défaut et double confirmation des opérations de reprise.
- Notification PWA Staging et maintenance Hosting vérifiées localement. [Ordre de publication et repli](docs/release/PLAN-VALIDATION-STAGING-PRODUCTION.md). Aucune publication Firebase dans cette version Git.

## v0.1.0-rc.1 — 16 décembre 2026

Point de sauvegarde pour préparer la recette Staging. Déploiement suspendu.

- Catalogue versionné sur émulateurs, conditions contractuelles conservées et essai à l’activation du dirigeant.
- Vérification d’adresse, reprise de l’invitation, connexion et contraste de navigation. Le bandeau précise que l’essai ne requiert aucun paiement d’abonnement.
- Recherche sans date, comparaison des départs et projections publiques des compagnies.
- Protections Firestore, retenues de places, compteurs et écritures métier à requalifier sur instance isolée.

La recette personnelle sur émulateurs a confirmé le catalogue, la création d’une compagnie, l’invitation et l’activation du CEO, la connexion au tableau de bord et les 30 jours affichés.

Le catalogue distant reste à raccorder aux deux interfaces. Règles, index, projections et offres distantes restent à vérifier. Voir le [plan de validation](docs/release/PLAN-VALIDATION-STAGING-PRODUCTION.md) pour les contrôles, limites et procédures de repli.
