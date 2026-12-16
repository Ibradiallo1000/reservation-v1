# Phase 1 — Sécurité et inventaire commercial

> [Suivi 1.2 du 14 décembre](PHASE-01.2-STABILISATION-FONCTIONNELLE.md) — Recherche corrigée, 34 refus maintenus. NO-GO pour la phase 2. Le compteur inclut toujours les demandes non encaissées.

> Suivi du 14 décembre 2026 — [Phase 1.1](PHASE-01.1-CORRECTIONS-P0.md). Les constats ci-dessous décrivent la version initiale. Après correction locale, les 32 refus sont maintenus, les deux incréments isolés sont refusés et l’activation vérifiée réussit sur émulateurs. La lecture publique passe par une projection. **NO-GO pour la phase 2** tant que la compatibilité historique et les parcours complets restent à démontrer.

13 décembre 2026 · `refactor/commercial-v2-restoration` · Base `4bbb15d6` · Modifications locales soumises à validation

**Décision NO-GO pour la phase 2.** Les règles corrigées refusent les 24 écritures excessives reproduites par la matrice de régression. Le contrôle de passage indépendant a toutefois retourné le code 2 avec trois blocages. Les données privées ne sont pas isolées, un incrément anonyme reste possible sans vente et un nouveau dirigeant ne peut terminer son activation.

Références de décision — [Plan directeur, sections 2, 4 et 5](PLAN-DIRECTEUR-RESTAURATION-V2.md) et [Audit de récupération, sections 1 à 7](../audits/AUDIT-RECUPERATION-MOTEUR-COMMERCIAL.md). Le périmètre se limite à P0.2 et P0.3. Aucun état distant n’est déduit des tests locaux.

## 1. Résultats bloquants sur les règles finales

| Critère | Résultat observé sur émulateurs | Condition de levée |
|---|---|---|
| Données privées protégées | Un visiteur lit `subscription.snapshot.priceMonthly` dans le document fictif `companies/p1-auth`. La sous-collection `subscription` est pourtant inaccessible au visiteur | Une vitrine accessible sans prix contractuel, dates privées ni cumuls financiers. Tester la lecture directe et la liste avec les consommateurs publics |
| Intégrité de l’usage | Un visiteur passe de 3 à 4 opérations sur le vrai mois UTC avec horodatage serveur, sans réservation associée | Démontrer que chaque incrément correspond à une opération admissible et unique, y compris en concurrence, tout en préservant le parcours anonyme |
| Activation du dirigeant | Après création du compte Auth, l’écriture de son profil `admin_compagnie` est refusée. L’invitation reste en attente. L’acceptation testée séparément réussit sans ce profil | Un compte neuf doit acquérir uniquement le rôle prévu, avec preuve d’identité et de rattachement, et reprendre après interruption sans auto-promotion |

Firestore autorise la lecture d’un document entier. La page publique lit actuellement la compagnie pour déterminer le quota. Le compteur ne porte aucune référence à la réservation à vérifier. Refuser intégralement ces accès casserait la transaction publique existante. Autoriser librement l’écriture du profil privilégié affaiblirait la sécurité. Ces trois arbitrages nécessitent une décision de conception avant de poursuivre. Aucun contournement, aucune migration et aucun nouveau contrat n’ont été introduits.

## 2. Méthode et résultats

Projet fictif unique `demo-teliya-local`. Auth sur `127.0.0.1:9099`, Firestore sur `127.0.0.1:8080`. Firebase CLI 14.27.0, Firestore 1.19.8, Java 21 et Node 22.24.0 temporaires, hors dépôt. Le CLI refuse Node 27 alpha et deux premières exécutions Node 27 se sont bloquées. Les comparaisons retenues ont été exécutées sous Node 22. Les processus de test et les émulateurs ont été arrêtés.

La suite de règles utilise des identités simulées par `@firebase/rules-unit-testing`. Le contrôle Auth utilise des comptes créés par le SDK connecté à l’émulateur et des jetons locaux. Les écritures sans règles servent uniquement à installer ou réinitialiser les données fictives, notamment l’administrateur initial. Les opérations contrôlées passent par les SDK soumis aux règles. Les deux tests chargent explicitement le fichier local. Exécution séquentielle impérative, les suites partagent l’émulateur et réinitialisent leurs données.

| Vérification effectuée | Résultat |
|---|---|
| Matrice commerciale sur la copie des règles initiales, objet Git `323c1bdf465460a6e5889b5ff2f584f679c34401` vérifié contre HEAD | Sur 32 refus attendus, 8 effectifs et 24 autorisations inattendues. Échec attendu de la suite avant correction |
| Même matrice sur les règles finales | 32 refus effectifs et contrôles positifs réussis |
| `node scripts/run-firestore-rules-tests.mjs` | 10/10 suites réussies, code 0. Dépôt bancaire, dépense, compte caisse, validation de session, commerce, invitations, opérateur digital, contenu plateforme, réservations publiques et profils |
| `node tests/firestore/commercialPhase1.auth.cjs` | Invitation créée par la plateforme, lecture du lien en attente, mauvais courriel refusé, acceptation une seule fois, rejeu et lecture publique après acceptation refusés. **Code 2**, trois critères non satisfaits |
| Vitest ciblé avec configuration fictive | 25/25 sur 6 fichiers. Quota 2, capacités 6, tableau plateforme 2, garde-fous 6, migration pays sur données de test 4, interface 5 |
| `npm run typecheck` | Code 0 |
| `npm run build:staging` | Code 0, service worker pour `teliya-staging-36e37`, 39,65 s. Avertissements sur la taille des bundles et les données Browserslist |
| `git diff --check -- firestore.rules` | Aucun défaut d’espacement |

Les vérifications applicatives ont été effectuées avant la fin des changements de règles et de tests CJS. Aucun fichier applicatif n’a été modifié dans la phase. Le build inclut l’état local préexistant du pied de page. Le test de réservation couvre la transaction SDK et les règles du document public, pas une session navigateur complète, le stock réel ni un encaissement.

### Reproduction locale

Utiliser un environnement jetable avec Node 22, Java 21, Firebase CLI et les dépendances installées. Depuis la racine, démarrer seulement les deux émulateurs puis lancer les suites dans un second terminal. Utiliser les variables fictives de test pour Vitest et la configuration Staging validée pour le build. Aucun identifiant de Production. Ne pas exécuter ces suites sur un émulateur contenant des données à conserver.

~~~sh
firebase emulators:start --only auth,firestore --project demo-teliya-local
~~~

~~~sh
node scripts/run-firestore-rules-tests.mjs
node tests/firestore/commercialPhase1.auth.cjs
npm run test:unit -- --no-cache operationQuota.test.ts platformDashboardSelectors.test.ts src/authorization/capabilities.test.ts environmentSafety stagingCountryMigration uiFoundations
npm run typecheck
npm run build:staging
~~~

Le contrôle Auth est distinct du lanceur qui sélectionne uniquement les fichiers `*.rules.test.cjs`. Le code 2 signale les blocages observés, le code 1 une erreur ou une assertion inattendue. Conserver son résultat avant de poursuivre les autres vérifications. Le test attend le refus de l’auto-attribution du rôle. Il devra tester le parcours sécurisé complet lorsque celui-ci existera.

## 3. Accès contrôlés et corrections P0

| Domaine et emplacement dans `firestore.rules` | Comportement initial démontré | Modification et contrôles positifs |
|---|---|---|
| Compagnies, lignes 2206 et suivantes | Agent autorisé à créer, remplacer ou supprimer sa compagnie, changer le plan, le prix mensuel, le pourcentage, le statut, l’instantané, les opérations incluses, le plafond d’agences et les encaissements. Le CEO peut changer `planId` | Création et suppression réservées à la plateforme. Protection des champs commerciaux identifiés par différence de clés, y compris une modification imbriquée. Nom modifiable par le CEO et plan modifiable par la plateforme |
| Contrat historique, ligne 4327 | Le CEO écrit directement le plan de la sous-collection | Écritures réservées à la plateforme. Lecture interne vérifiée pour l’agent. Visiteur et autre compagnie refusés |
| Usage, lignes 47 et 2206 | Écrasement par l’agent, remise à zéro par le CEO, faux mois par visiteur et agent, incrément par un autre tenant connecté | Comparaison de la période avec le mois UTC de `request.time`, contrôle du rattachement connecté et exclusion des compteurs des paramètres ordinaires. Initialisation à zéro uniquement si compteur absent pour le tenant, incrément et renouvellement après mois ancien testés. La plateforme conserve son droit administratif |
| Paiements, ligne 4253 | Rejet par opérateur d’une autre compagnie ou guichetier local, montant modifiable et suppression par agent | Retrait de l’exception intercompagnies, protection des références et du montant dans la branche de mise à jour staff, rejet opérateur limité à l’en ligne en attente et suppression réservée à la plateforme. Rejet par opérateur local testé, suites de validation rejouées |
| Profils, lignes 495 et 4455 | Un dirigeant peut réaffecter le profil d’un autre tenant à son entreprise et créer un profil avec l’alias privilégié `company_ceo` | Vérification de l’ancien rattachement et des privilèges existants, protection des alias historiques. Création de personnel local et administration plateforme couvertes par `usersPrivilegeEscalation.rules.test.cjs` |
| Invitations, ligne 2006 | Permissions de création et d’acceptation distinctes de celles du profil | Règles inchangées. Les cas d’invitation légitime, d’autre tenant, de rôle interdit, de mauvais courriel et de rejeu ont été vérifiés. Un compte Auth neuf avec courriel correspondant peut accepter sans profil. Cette preuve ne vaut pas vérification de propriété de la boîte |

Les huit refus déjà présents portaient sur le prix par le visiteur, le plan par un autre tenant, l’écriture du catalogue et l’auto-promotion par l’agent, les deux lectures externes de la sous-collection, la validation du paiement par l’agent et l’écrasement du compteur par le visiteur. Certaines requêtes négatives ont déclenché la limite de 1 000 expressions dans les journaux de l’émulateur. Un refus SDK confirme l’effet observé, sans garantir que chaque branche complexe s’est terminée sur le prédicat attendu. Vérifier les rôles légitimes complémentaires avant publication.

**Réservation publique.** La transaction anonyme lit la compagnie, incrémente son usage de 5 à 6 et crée une réservation en ligne en attente avec une place retenue. Relecture des deux documents réussie. La suite existante `publicReservations.rules.test.cjs` contrôle le billet public. La règle de création anonyme des réservations reste large et la lecture globale des réservations doit faire l’objet d’un test d’isolation distinct. Un compte connecté à une autre compagnie est maintenant refusé sur l’incrément seul. Une réservation voyageur avec une telle session doit être qualifiée avant déploiement.

## 4. Inventaire et comparaison sans migration

Les exemples ci-dessous sont synthétiques. Aucun document distant n’a été inventorié. Le volume de compagnies concernées est inconnu.

| Domaine | Formes et lecteurs concurrents | Incompatibilité et éléments à isoler pour revue future |
|---|---|---|
| Plans | `plans/{id}` avec `name`, `priceMonthly`, essai, frais et support dans `AdminCompagnieAjouterPage` et `AdminCompanyPlan`. `adminSettings/plans` avec Standard et Premium, `price`, `includedOperations`, `overage` dans `PlansManager` | ID libre, nom et prix courant différents. Repérer les offres personnalisées, tarifs incomplets, frais et devises sans équivalent. Ne pas initialiser les valeurs par ouverture de l’éditeur |
| Abonnements | `companies/{id}.plan`, `planId`, `subscriptionStatus`, dates à plat, `subscription.planId/status/snapshot` et `companies/{id}/subscription/{docId}` | Contradictions après changements depuis liste, affectation et approbation. Séparer état de compagnie et état de contrat, comparer période, essai, grâce, paiement et conditions réellement souscrites. Ne pas réactiver par défaut |
| Demandes | `subscriptionRequests` avec `currentPlan/requestedPlan`, `upgradeRequests` avec `fromPlan/toPlan`, sous-collections `planRequests` et `billingRequests` | Identifiants et décisions non uniformes. Vérifier les doublons et décisions concurrentes sans les rejouer. Les deux anciennes sous-collections restent modifiables par le tenant. Les règles de la file active ne prouvent pas qu’un paiement a eu lieu |
| Invitations et utilisateurs | `invitations/{token}` et anciennes références ID/jeton, `company_ceo` vers `admin_compagnie`, `companyId` ou `compagnieId`, rôle simple ou liste | Liens historiques non résolus, compte Auth sans profil, profil sans invitation acceptée, alias incohérents. Isoler les dossiers incomplets sans supprimer de compte, attribuer de privilège ni renvoyer un lien |
| Compteurs | `currentMonth`, `currentOperationsMonth`, `currentMonthOperations`, `operationsUpdatedAt`. `operationQuota.ts`, `operationUsage.ts`, `useCompanyPlan.ts` et `adminBusinessUtils.ts` | Absence, types invalides, mois contradictoires, compteur non nul sans période, tarif par défaut côté visiteur. Le tableau peut lire la valeur brute alors que le quota affiche zéro après changement de mois. Ne pas écraser les valeurs historiques |
| Paiements | `companies/{id}/payments/{id}` avec réservation, canal, agence et devise ou période couverte et méthode d’abonnement. Champs cumulés sur compagnie et événements `revenue` | Même chemin pour deux natures de flux. Isoler les paiements sans preuve de période, doublons et paiements voyageurs. Ne pas convertir le volume brut de réservations et colis en revenu SaaS. L’accès public direct à certains paiements en ligne et les mises à jour de métadonnées restent à qualifier |

**Comparaison exécutée en mémoire** avec `normalizePlan` de `src/core/subscription/plans.ts` et l’ordre `plan ?? planId` des lecteurs actuels. Starter donne Standard, Growth et Enterprise donnent Premium. Un libellé personnalisé associé à un ID Premium donne Standard. Une racine Standard avec contrat imbriqué Premium donne Standard. Un dossier sans plan donne également Standard. Ces trois derniers cas doivent être isolés, car la valeur calculée ne constitue pas une preuve contractuelle. Les tests de quota confirment séparément la différence entre mois courant et mois périmé.

## 5. Livrables et limites

- `firestore.rules` — restrictions locales ciblées, sans déploiement.
- `tests/firestore/commercialPhase1.rules.test.cjs` — matrice de refus et parcours autorisés sur Firestore.
- `tests/firestore/commercialPhase1.auth.cjs` — contrôle de passage avec Auth et Firestore locaux.
- `docs/commercial/PHASE-01-SECURITE-INVENTAIRE.md` — présent rapport.

Le travail indépendant de `MarketplaceHomePage.tsx` est conservé hors périmètre. Aucun accès à Production, aucune écriture Firebase distante, aucune migration, modification de tarif ou de contrat existant, aucun recours aux Cloud Functions, déploiement, commit ou push. Les règles locales restent à examiner. La liste de champs protégés ne couvre pas automatiquement de futurs alias commerciaux.

**NO-GO.** Maintenir la phase 1 ouverte. Exiger la levée des trois blocages sur émulateurs, vérifier les cas de compatibilité identifiés et rejouer les contrôles avant toute décision de passage. Aucune phase suivante n’est engagée.
