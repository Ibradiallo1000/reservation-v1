# Validation de la marketplace et des pages publiques

## Revalidation locale du 15 décembre 2026

Le scénario `src/modules/plateforme/public/marketplaceEmulator.test.ts` garde la recherche sans date, les jours distincts à J+1, J+3 et J+6 et la sélection du partenaire. La disponibilité de B passe de 10 à 9 après la demande. Son quota reste à zéro. Le test appelle aussi la création différée de départ depuis un modèle hebdomadaire. Un prix modifié ou une heure absente du modèle échouent. Deux appels du service opérateur aboutissent à neuf places restantes, un seul débit du quota, un billet confirmé, une pièce de caisse et une écriture au journal de 2 500 XOF. Ce test utilise des données fictives et une preuve déclarée. Il ne vérifie aucun transfert d’argent.

`commercialP0.rules.test.cjs` couvre deux demandes concurrentes pour la dernière place et la libération unique après expiration. Le public voit uniquement l’instance, le nombre de places et l’échéance dans `publicHolds`. Le lien vers le dossier reste privé. Ne pas reprendre un ancien client qui débite le quota à la demande. Voir les [limites et conditions de publication](../release/PLAN-VALIDATION-STAGING-PRODUCTION.md#reprise-locale-du-15-décembre-2026).

## Validation historique du 14 décembre

14 décembre 2026 · `refactor/commercial-v2-restoration` · Corrections locales, sans déploiement.

**Les deux parcours sont validés sur émulateurs pour les scénarios ci-dessous. La disponibilité distante reste à vérifier.** Les réservations provisoires concurrentes demeurent une limite de phase 1. Cette validation ne clôture pas la phase commerciale et n’ouvre pas la phase 2.

Références utilisées pour les corrections et les limites de validation

- [Audit des pages publiques](../audits/AUDIT-MARKETPLACE-PAGES-PUBLIQUES.md)
- [Plan directeur, invariants des parcours publics](PLAN-DIRECTEUR-RESTAURATION-V2.md)
- [Inventaire de phase 1](PHASE-01-SECURITE-INVENTAIRE.md), [protections 1.1](PHASE-01.1-CORRECTIONS-P0.md) et [stabilisation 1.2](PHASE-01.2-STABILISATION-FONCTIONNELLE.md)

## Recherche initiale sans date — validation du 14 décembre 2026

La vitrine autonome transmet déjà les deux villes via `HeroCompanySection` et `PublicCompanyPage`. Sans date, `buildValidTripsFromWeeklyTrips` parcourt les sept jours calendaires de J à J+6 et écarte les départs indisponibles. La marketplace reprend ce comportement. La date du jour sert à borner la fenêtre, jamais à présélectionner un départ.

- `MarketplaceHomePage.tsx` et `marketplaceData.ts` demandent uniquement les villes. Les suggestions lancent la même recherche. Le filtre pays reste distinct du formulaire lorsqu’il est disponible.
- `useMarketplaceData.ts` interroge les projections actives, publiées et autorisées à vendre en ligne. La limite des 100 premières projections a été retirée pour éviter d’omettre des partenaires éligibles. `companyComparison.ts` et `PlatformSearchResultsPage.tsx` regroupent les horaires par date et compagnie. Le tarif minimum utilise toute la fenêtre et le prochain départ tient compte du jour avant l’heure.
- `ResultatsAgencePage.tsx` et `companyDepartures.ts` présentent les départs de la seule compagnie sélectionnée. Chaque choix associe un jour à une heure. Les liens déjà datés restent filtrés. Le parcours autonome des vitrines et les règles Firestore restent inchangés.

### Scénario rejoué sur émulateur

Le jeu de test de `marketplaceEmulator.test.ts` utilise des dates relatives au jour d’exécution. Aucun des trois partenaires n’a de départ le 14 décembre. La recherche sans date Bamako → Ségou retourne les trois offres suivantes.

| Partenaire fictif | Date observée | Heure | Prix fictif |
|---|---|---|---|
| Transport a | 15 décembre, J+1 | 08 h | 2 000 FCFA |
| Transport b | 17 décembre, J+3 | 09 h | 2 500 FCFA |
| Transport c | 20 décembre, J+6 | 10 h | 3 000 FCFA |

La recherche explicitement limitée à J retourne zéro compagnie. Celle limitée à J+3 retourne B. Les contrôles des trajets invalides, du pays, du stock, des compagnies exclues, de la confidentialité et du compteur restent dans le test. Les tests unitaires vérifient également plusieurs jours et plusieurs horaires pour une même compagnie, le tarif minimum et le tri chronologique.

Chrome isolé a exécuté la saisie des deux villes, la recherche, le clic sur B puis la sélection du départ. Les champs mesurent chacun 326 px et sont empilés à 390 px. Ils mesurent chacun 315 px et sont côte à côte à 1 440 px. Aucun débordement horizontal observé sur les deux écrans de résultats. Les URL obtenues aux deux largeurs montrent quand le choix du départ est transmis.

1. `/resultats?from=Bamako&to=S%C3%A9gou&country=ML`
2. `/bus-b/resultats?country=ML&departure=Bamako&arrival=S%C3%A9gou`
3. `/bus-b/booking?departure=Bamako&arrival=S%C3%A9gou&date=2026-12-17&time=09%3A00&country=ML`

Le contrôle navigateur s’arrête au formulaire de réservation. La transaction fictive de réservation est vérifiée séparément par le test sur émulateur. Aucun paiement réel.

**Résultats de cette mise à jour.** Vitest a validé 126 tests dans 25 fichiers. Le scénario Firestore activé séparément a réussi (1/1). Typecheck, build Staging et `git diff --check` ont terminé avec le code 0. Les tests de sécurité de la validation antérieure figurent plus bas. Aucun changement de règles, de tarifs ou de comptabilité dans cette mise à jour.

## Origine du trajet antérieur

Le trajet Bamako–Kayes de l’essai documenté en phase 1.2 provenait du jeu fictif P11 de `tests/firestore/commercialP0.rules.test.cjs`, sous `companies/p11/agences/gare/weeklyTrips/weekly` avec la vue `publicCompanies/p11`. L’essai avait lieu sur `demo-teliya-local`. Aucun de ces enregistrements n’est incorporé à l’application.

L’affichage signalé séparément sur Staging n’a pas été reproduit lors de l’audit. Celui-ci avait observé zéro weeklyTrip et un refus de lecture de publicCompanies sur le projet Staging. Aucun élément ne permet d’attribuer cette observation historique à un service worker, à un cache ou à une donnée distante. Aucune nouvelle interrogation distante dans cette intervention. Les listes publiques de l’application corrigée exigent une lecture serveur. Les anciens caches de suggestions et de résolution par slug ne fournissent plus d’offres. La préférence de pays et la sélection de réservation ne constituent pas des sources de stock.

## Corrections et fichiers

Les chemins suivants sont relatifs à `src/modules`, sauf indication contraire.

| Domaine | Comportement et fichiers |
|---|---|
| Stock et calendrier | `compagnie/tripInstances/publicValidTripsService.ts` centralise les lectures par compagnie et agence. La fenêtre de sept jours calendaires, J à J+6 inclus, reprend PUBLIC_RESERVATION_SCHEDULE_DAYS et la grille historique de `agence/guichet/pages/AgenceGuichetPage.tsx`. Le plafond technique de 60 jours ne pilote plus les résultats. |
| Offre réelle | Les modèles exigent des villes, un horaire, un prix et une capacité explicites. L’instance existante remplace le créneau, y compris si elle l’invalide. Une instance doit comporter une capacité exploitable et des places restantes ou un nombre de places réservées. Le segment le plus contraignant limite les places. Les départs passés, désactivés, complets, incohérents ou sans prix positif sont écartés. Aucun remplacement par 30 places ou par une place à la création. Le mécanisme historique de création à la réservation subsiste pour les créneaux définis par un modèle complet. |
| Agrégation | `plateforme/public/marketplaceData.ts`, `useMarketplaceData.ts`, `useCompanyComparison.ts`, `companyComparison.ts` partagent les offres filtrées. Seules les projections actives avec publication et réservation en ligne explicitement autorisées et au moins un départ admissible apparaissent. Le nombre de trajets reflète les départs retenus dans la fenêtre. |
| Navigation | `plateforme/public/MarketplaceHomePage.tsx`, `publicRoutes.ts`, `plateforme/pages/PlatformSearchResultsPage.tsx`, `compagnie/public/companyDepartures.ts` et `pages/ResultatsAgencePage.tsx` transmettent le pays, les villes, la date puis l’heure. L’alias existant conserve la transition directe vers les résultats de la compagnie. |
| Isolation | `compagnie/public/router/RouteResolver.tsx`, `pages/PublicCompanyPage.tsx`, `pages/ReservationClientPage.tsx` et `utils/bookingSelection.ts` résolvent la projection, vérifient la portée de compagnie et d’agence et évitent une substitution silencieuse sur un horaire ambigu. La réservation relit l’offre avant soumission. Les identifiants internes restent dans l’état de navigation. |
| Sécurité | À la racine, `firestore.rules` exige désormais l’autorisation en ligne explicite de la compagnie et refuse une instance désactivée à la création de la réservation. La fixture positive `tests/firestore/commercialPhase1.rules.test.cjs` déclare ce droit. Les 34 refus sont maintenus. Aucun accès anonyme à la racine privée ajouté. |

## Preuves de la validation antérieure avec une date explicite

Vitest utilise le client de lecture réel avec une connexion explicite à Firestore local. La préparation des données et le contrôle final des compteurs utilisent le contexte de test privilégié. Le voyageur reste anonyme. Le test séparé `src/modules/plateforme/public/marketplaceEmulator.test.ts` vérifie d’abord la base vide puis installe trois partenaires et trois témoins non éligibles.

| Bamako → Ségou, 20 décembre 2026, pays ML | Départ | Prix fictif | Places visibles |
|---|---|---|---|
| Transport a | 08 h | 2 000 FCFA | 10 |
| Transport b | 09 h | 2 500 FCFA | 10 |
| Transport c | 10 h | 3 000 FCFA | 10 |

- Trois partenaires et une seule offre par partenaire. Témoins inactif, non publié et sans vente en ligne exclus. Aucun résultat avec le pays SN. J+6 accepté, J+7 exclu.
- Départ complet de 16 h exclu malgré le modèle hebdomadaire. Modèle de 18 h sans capacité exclu. Prix nul, absence de stock ou de capacité, segment plein, annulation, heure invalide, désactivation et mauvais companyId exclus.
- Lecture de la racine privée refusée. Écriture atomique d’une réservation directe de B avec preuve et reçu. Compteurs A, B et C respectivement à 0, 1 et 0 après la transaction de test.
- Chrome isolé sur le port 5271, connexions externes bloquées et connexion aux émulateurs vérifiée. L’accueil regroupe trois départs. Le clic sur B ouvre directement `/bus-b/resultats?country=ML&date=2026-12-20&departure=Bamako&arrival=S%C3%A9gou`. Une seule offre à 09 h. Le clic suivant ouvre booking avec les mêmes filtres et l’heure. Depuis la vitrine A, sélection autonome de 08 h et envoi du formulaire jusqu’à la page de paiement. Aucun encaissement. Le 19 décembre, le navigateur affiche « Aucune compagnie ne propose ce trajet à cette date. » La vitrine sans vente en ligne ne présente pas le formulaire.

| Vérification | Résultat |
|---|---|
| Vitest sur src | 124/124 dans 25 fichiers. Le test d’intégration est volontairement isolé et exécuté séparément. |
| Marketplace avec Firestore local | 1/1 scénario avec plusieurs assertions, dont projection, routage et compteur |
| Règles de phase 1 | 11/11 suites, dont 34 refus de la matrice commerciale |
| Auth local | Code 0, acceptation unique et rejeu refusé |
| TypeScript et build Staging | Codes 0. Avertissements Vite de taille de bundles et données Browserslist anciennes. |
| Git | `git diff --check` réussi. Avertissements de conversion LF/CRLF. Aucun commit ni push. |

Pour reproduire, utiliser Node 22, les émulateurs locaux Auth 9099 et Firestore 8080 et une configuration cliente fictive. Les tests effacent la base **jetable** de `demo-teliya-local`. Exécuter les suites successivement. Dans Node, le test d’intégration connecte explicitement le SDK à la boucle locale. Le drapeau navigateur VITE_USE_EMULATORS est réservé au serveur Vite local.

```powershell
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
node scripts/run-firestore-rules-tests.mjs
node tests/firestore/commercialPhase1.auth.cjs
npm run test:unit -- --no-cache src
$env:TELIYA_MARKETPLACE_EMULATOR = '1'
npm run test:unit -- --no-cache marketplaceEmulator.test.ts
Remove-Item Env:TELIYA_MARKETPLACE_EMULATOR
```

## Limites et prérequis avant une intervention distante

1. **Projection et règles.** Vérifier séparément sur Staging les autorisations effectives, l’état de publicCompanies, les slugs uniques et la synchronisation avec les compagnies. Contrôler aussi les anciens droits en ligne absents et les capacités historiques incomplètes. Une projection sans autorisation explicite reste exclue. Préparer toute reprise avec sauvegarde et simulation. Aucun lecteur public de secours sur companies.
2. **Disponibilité.** Les places visibles correspondent au stock enregistré, au modèle complet lorsqu’aucune instance n’existe et aux retenues accessibles. Les réservations privées en attente restent illisibles pour le visiteur. Une relecture ne garantit pas une place exclusive face à deux soumissions simultanées. La gestion des retenues et du quota des demandes impayées reste celle de la phase 1.
3. **Spark.** Mesurer les lectures à l’échelle des compagnies et agences. La recherche sans date interroge toutes les projections éligibles puis les agences, les modèles et les instances dans la fenêtre. La suppression du plafond initial peut accroître les lectures. Tester la volumétrie, les index et les erreurs de réseau avant ouverture. Aucune Cloud Function obligatoire.
4. **Origine Staging.** Si une offre inattendue réapparaît, relever projet, hôte, heure, version du client, source serveur ou cache et chemins Firestore sans secret. Aucun déploiement, accès Production, changement de prix ni migration réelle réalisé.

## Complément du 15 décembre 2026

Dans Chrome sur émulateurs, recherche sans date le 15 décembre et redirection directe vers `/recette-baobab/resultats?departure=Bamako&arrival=Segou`. Offre du 16 à 09 h, 22 places au départ et tarif de 2 500 FCFA. Réservation, preuve simulée, attente puis validation opérateur. Après déconnexion, le billet RB-GB-WEB-0003 affiche « Paiement validé ». Aucun paiement externe. Le test séparé à trois partenaires couvre aussi les interruptions journal et caisse et le refus de reprise sans retenue. Voir le [bilan de recette](../release/PLAN-VALIDATION-STAGING-PRODUCTION.md#recette-chrome-et-reprise-comptable).
