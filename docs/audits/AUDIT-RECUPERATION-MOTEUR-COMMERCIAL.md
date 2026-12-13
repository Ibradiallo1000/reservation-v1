# Teliya Staging — Audit de récupération du moteur commercial

13 décembre 2026 · Dépôt GitHub `Ibradiallo1000/reservation-v1` · Branche `refactor/phase-9-staging-production-readiness` · Révision `f14c56cf`

## Décision de reprise

**Le socle commercial récupéré permet de gérer deux offres, de saisir une compagnie avec un abonnement initial, de demander une montée en gamme et de compter des opérations. La chaîne V2 complète reste à rétablir.** Aucun parcours vérifié ne relie de bout en bout une offre versionnée, un contrat, les droits effectifs, une échéance et un paiement rapproché sous Spark.

Le premier risque est la divergence des données. Un administrateur peut changer le plan depuis trois écrans avec trois résultats différents. Le deuxième est le contrôle des écritures. Les règles locales permettent à un membre de la compagnie de modifier le document qui détermine ses droits. Le troisième est l’activation du dirigeant, dont la création de profil paraît incompatible avec les règles locales.

**À conserver** — les écrans routés, les calculs de quota, les contrôles de formulaire, la demande d’évolution et les tests ciblés. **À réconcilier avant extension** — le catalogue, les écritures de contrat, les autorisations et les preuves de paiement. Un pourcentage de récupération serait arbitraire sans référence V2 complète.

### Portée et niveau de preuve

- Les sept têtes publiées, lues avec `git ls-remote --heads origin`, correspondent aux références locales. La branche courante est à la même révision que son homologue GitHub. La branche `main` pointe sur `7ed12e21`. Les cinq autres branches sont `audit/agent-courrier` et quatre branches `infra/phase-1.*`. Aucun écart à récupérer sur ces têtes au moment du contrôle.
- Dépôt non superficiel, 406 commits accessibles par `git rev-list --count --all`, aucune entrée de stash. Recherche insensible à la casse dans l’arbre local, y compris les fichiers ignorés et les bundles disponibles, hors dépendances et métadonnées Git. Recherche dans les noms historiques et les différences Git des fichiers TS, TSX, MJS, CJS, règles et Markdown, toutes références locales confondues. Les modifications locales antérieures ont été conservées.
- **Aucune occurrence exacte des neuf identifiants** dans ces recherches. Cela ne permet pas de conclure à une suppression, ni d’exclure une copie locale non publiée, un autre dépôt ou une branche supprimée. Le tableau suivant distingue les équivalents par comportement.
- **Testé** signifie qu’une assertion locale a réussi. **Présent** indique que le code et son raccordement ont été retrouvés. **Partiel** indique un raccordement incomplet, concurrent ou dépendant d’un service. **Non retrouvé** se limite au périmètre inspecté. Aucun écran connecté, document distant, index déployé, tâche active ou paiement réel n’a été vérifié. Aucune écriture Firestore, aucun déploiement, aucune modification applicative ou de règles.

| Repère V2 recherché | Équivalent récupéré | Écart principal |
|---|---|---|
| `companySubscriptions` | `companies/{id}.subscription` et champs à la racine | Aucun historique contractuel unifié identifié |
| `companyAccess` | Plan de la compagnie, rôle et capacités calculées | Aucune projection commune vérifiée pour les écrans et les écritures |
| `entitlements` | Tables statiques de capacités, restrictions et quotas | Composition par contrat, service et extension non retrouvée |
| `commercialAddons` | Options incluses dans le plan, indicateurs de fonctionnalités | Aucun achat, rattachement ou retrait autonome retrouvé |
| `commercialPlanVersions` | `subscription.snapshot` à la création | Aucun registre de versions ni garantie d’immuabilité |
| `commercialServices` | Capacités produit, support, frais et options métier | Aucun catalogue de services tarifables indépendamment retrouvé |
| `companyCreationV2` | `AdminCompagnieAjouterPage`, `buildSubscription`, `createInvitationDoc` | Orchestration dans le formulaire |
| `companyCreationRequestsV2` | Invitation en attente et état de secours `pending_setup` | Aucun journal rejouable de la demande complète |
| `executeSubscriptionLifecycleClientV2` | Fonctions pures de transition et traitement planifié côté serveur | Exécuteur client durable et idempotent sous Spark non retrouvé |

Les chemins abrégés des pages administrateur ci-dessous sont relatifs à `src/modules/plateforme/pages/`. Les numéros de ligne correspondent à l’état examiné.

## 1. Catalogue, packs, extensions et commissions — partiel

| Source | Utilisation constatée | Limite |
|---|---|---|
| `adminSettings/plans` | `PlansManager.tsx:303–320,366–375`, `systemPlansConfig.ts`, `ParametresPlan.tsx`, finances et quotas | Deux clés fixes. Chaque offre contient uniquement `price`, `includedOperations`, `overage` |
| `plans/{planId}` | `AdminCompagnieAjouterPage.tsx:165,225` et `AdminCompanyPlan.tsx:121` trient par `priceMonthly` | Identifiants libres, nom, essai, prix, support, frais et plafond d’agences. L’éditeur précédent n’alimente pas cette collection |
| `companies/{id}` | Conditions copiées à la souscription et plusieurs champs dénormalisés | Les lecteurs peuvent préférer le tarif courant aux conditions enregistrées |

Les valeurs **par défaut du code** sont Standard à 100 000 pour 3 000 opérations avec dépassement à 15 et Premium à 300 000 pour 10 000 opérations avec dépassement à 10. Aucune valeur distante n’est attestée. Comparer `systemPlansConfig.ts` et `src/core/subscription/operationQuota.ts:44–55`. L’ouverture de `PlansManager` peut initialiser ou remplacer un document absent ou incomplet. La sauvegarde d’un plan réécrit les deux offres. Risques de concurrence et de perte de champs lors d’une évolution du modèle.

**Conséquence concrète** — un tarif modifié dans Plans et tarifs peut modifier le revenu mensuel estimé et les quotas sans modifier les choix de création. Si seule la configuration système existe, le sélecteur historique peut rester vide. Un document sans `priceMonthly` échappe au tri Firestore. Aucune preuve que ces cas se produisent actuellement en Staging.

**Packs et services.** Les deux offres regroupent des capacités fixes. Les champs `supportLevel`, `maxAgences`, `publicPageEnabled`, `onlineBookingEnabled` et `guichetEnabled` couvrent des options historiques. Aucun assemblage dynamique de packs, extension à durée déterminée, prix par service ou version publiée avec dates d’effet n’a été retrouvé.

**Commissions.** `src/shared/subscription/revenue.ts:18–64` calcule des frais numériques arrondis, le net et une synthèse. `src/utils/plan.ts` et le formulaire copient `digitalFeePercent`, `feeGuichet` et `minimumMonthly`. `functions/src/index.ts:980–1005` expose `updateCompanyRevenue`, qui incrémente deux totaux à partir d’un montant et du taux courant. Aucun appel applicatif retrouvé dans `src`. Le corps vérifie l’authentification mais ne montre ni rapprochement avec une réservation unique ni contrôle explicite d’appartenance à la compagnie. Son déploiement est inconnu. `src/useAdminStats.ts:28` conserve un taux fixe de 10 % sans consommateur retrouvé. Ne pas l’assimiler au taux effectif. Aucun décompte complet et rapproché du minimum mensuel, des frais guichet et des dépassements n’a été établi.

## 2. Abonnements, échéances et changements — plusieurs parcours incompatibles

**Création.** `AdminCompagnieAjouterPage.tsx:359–408,425–475` construit un essai selon la durée du plan avec repli à 30 jours ou une période payante de 30 jours. Il copie le plan, son instantané, les dates, le statut et la prochaine échéance. Une souscription payante peut commencer en `active` sans validation de règlement dans ce parcours.

**Changements réellement câblés**

| Entrée | Écritures constatées | Données susceptibles de rester anciennes |
|---|---|---|
| Liste, `AdminCompagniesPage.tsx:134–145,282` | `plan`, `planId`, `subscriptionStatus=active` | Statut imbriqué, plan du contrat, dates, frais |
| Affectation, `AdminCompanyPlan.tsx:148–172` | ID et nom du catalogue historique, options forcées à vrai, frais, support, plafond et type | Contrat imbriqué, statut et échéances, même si le plan est un essai |
| Approbation, `AdminSubscriptionsManager.tsx:211–249` | Lot atomique sur compagnie et demande, deux champs de plan, deux statuts actifs, demande approuvée. Refus séparé | Plan imbriqué, instantané, échéances, compteurs et preuve de paiement |

`src/modules/compagnie/components/parametres/ParametresPlan.tsx:135–237` résout la compagnie depuis les propriétés, l’URL ou le profil, affiche la consommation et propose Standard vers Premium via `subscriptionRequests`. Aucune relecture transactionnelle garantissant qu’une demande est encore en attente à l’approbation. Les règles acceptent plusieurs changements de statut. Risque de réactivation involontaire, de double traitement ou d’écrasement d’une décision plus récente. Aucun parcours complet de rétrogradation différée, prorata, résiliation programmée ou historique des avenants retrouvé.

**Expiration et renouvellement.** `src/shared/subscription/lifecycle.ts` définit cinq états, 30 jours de période et 7 jours de grâce. `functions/src/index.ts:915–935,950–975` expose une tâche quotidienne et une validation manuelle réservée à l’administrateur plateforme. `functions/src/scheduled/checkSubscriptionExpiration.ts:53–203` bascule un essai expiré en grâce, prolonge un actif si le dernier paiement est récent, sinon le passe en grâce, puis restreint après `graceUntil`. Un paiement récent ne prouve pas à lui seul le règlement de la période visée. Le passage de restreint à suspendu figure dans les transitions théoriques sans traitement planifié correspondant identifié.

`functions/src/scheduled/validatePayment.ts:35–82` vérifie le paiement, le marque validé, réactive la compagnie et incrémente les encaissements par écritures successives. Une interruption après validation peut laisser le contrat inchangé et empêcher une reprise normale. Aucun appel à `validateCompanyPayment` retrouvé dans le client. **Sous Spark**, la présence de ces fichiers ne garantit aucune automatisation. Aucune exécution autonome quand tous les clients sont fermés ne doit être promise.

## 3. Droits, restrictions et quotas — contrôle distribué

- **Droits par rôle et plan.** `src/core/subscription/plans.ts:7–67` convertit Growth et Enterprise en Premium. Starter, les valeurs inconnues ou absentes deviennent Standard. `src/core/permissions/capabilityEngine.ts:16–28` croise rôle et plan, avec exception plateforme. `src/core/hooks/useCapabilities.ts` lit en priorité `plan`, puis `planId`. Un nom libre peut donc masquer un ID Premium valide. Consommateur direct retrouvé dans `src/modules/compagnie/pages/CompanyFinancesPage.tsx:162`.
- **Autres contrôles.** `src/core/subscription/capabilities.ts` propose six capacités produit dont une seule en Standard. `src/authorization/capabilities.ts` et `routeAuthorization.ts` traitent les permissions de navigation. Ces matrices ne démontrent pas un contrôle commercial uniforme. `src/shared/subscription/restrictions.ts` considère un statut absent comme actif. `CompagnieLayout.tsx:171–197` affiche une bannière. Aucun appel direct à `useSubscriptionGuard()` hors définition repéré. Le plafond `maxAgences` est affiché dans `PlanCard.tsx`, sans blocage transversal démontré.
- **Quota opérationnel.** `src/core/subscription/operationQuota.ts:80–146,192–238` calcule le mois, alerte à 80 %, bloque à la limite et incrémente le compteur dans la transaction métier. Appels dans `src/modules/agence/services/guichetReservationService.ts:662,733`, `src/modules/logistics/services/createShipment.ts:81,141` et `src/modules/compagnie/public/pages/ReservationClientPage.tsx:677,777`. Deux tests confirment la lecture du mois courant et la remise à zéro logique du mois passé. La concurrence réelle n’a pas été testée.
- **Incohérences.** Le tarif est chargé avant la transaction. En cas de refus ou d’erreur de lecture, le code utilise les défauts. Or `adminSettings/plans` exige une session. Un voyageur non authentifié peut donc être soumis à une limite différente du guichet. Le dépassement tarifé coexiste avec un blocage strict. `useCompanyPlan.ts:26–32` peut initialiser le compteur par écriture séparée. `operationUsage.ts` conserve un autre incrément sans appel direct retrouvé. Ni le quota client ni la bannière ne garantissent l’intégrité des documents commerciaux.

## 4. Création de compagnie et invitation — fonctionnement partiel, activation à vérifier en priorité

1. `AdminCompagnieAjouterPage.tsx:263–354` requiert les données de base, un plan, le nom et le courriel du dirigeant. Les vérifications de disponibilité du slug et du courriel précèdent l’écriture. Deux soumissions concurrentes peuvent passer ces contrôles.
2. Le formulaire construit le contrat puis crée `companies/{id}` avec un ID généré. `src/shared/invitations/createInvitationDoc.ts:101–124` écrit séparément une invitation avec jeton comme ID et retourne un lien `/accept-invitation/{token}`. Cela établit la génération du lien, pas la livraison d’un courriel. Sur échec, le formulaire tente la suppression de la compagnie puis un marquage `pending_setup` si la suppression échoue. Aucun identifiant commun d’idempotence retrouvé.
3. `src/modules/auth/pages/AcceptInvitationPage.tsx:51,146–188` crée le compte Auth, traduit `company_ceo` en `admin_compagnie`, tente de créer `users/{uid}` puis d’accepter l’invitation. **Blocage probable** — `firestore.rules:490–499,4429–4434` réserve la création du profil aux administrateurs déjà habilités. Le nouveau compte ne dispose normalement pas encore de ce rôle. La permission d’accepter l’invitation à la ligne 2092 n’autorise pas la création du profil. Risque de compte Auth sans profil et de lien toujours en attente. À reproduire avec un compte neuf sur émulateurs avant toute conclusion sur le service réel.
4. `functions/src/createCompanyAndAdmin.ts` constitue une autre implémentation historique. Aucun appel à ce nom retrouvé dans le formulaire actif. La route de modification utilise `AdminModifierCompagniePage.tsx`, malgré la présence d’une branche d’édition dans le formulaire d’ajout. Aucun orchestrateur client unique avec reprise de toutes les étapes n’a été retrouvé.

## 5. Firestore — sources de vérité et intégrité

Cartographie du schéma déduit des lecteurs, des écritures et de `firestore.rules`. Elle ne constitue pas un inventaire de données distantes.

| Chemin | Autorité de fait et schéma | Contrat des règles locales et conséquences |
|---|---|---|
| `plans/{id}`, `_meta/{id}` | Offres historiques et métadonnées potentielles | L. 2127–2138, lecture publique, écriture plateforme. La règle sur les métadonnées ne démontre aucune synchronisation |
| `adminSettings/plans` | Prix et limites courants des deux offres | L. 30–46, 2140–2145, lecture directe authentifiée, écriture plateforme, valeurs numériques non négatives, liste et suppression refusées. Aucun espace prévu pour une troisième offre |
| `companies/{id}` | Identité, coordonnées, `status`, plan, frais, `subscription`, `subscriptionStatus`, dates, compteurs et cumuls financiers cohabitent | L. 2196–2199, lecture et liste publiques du document entier. Création, modification et suppression autorisées au membre du même tenant ou à la plateforme. Aucune protection champ par champ dans cette autorisation générale |
| `companies/{id}.currentMonthOperations` | Compteur partagé, `currentMonth`, `currentOperationsMonth`, `operationsUpdatedAt` | L. 47 et suivantes, 2199, autorisation additionnelle pour un incrément ou un changement de mois. Aucun contrôle explicite du plafond, de la période calendaire réelle ou du lien avec une opération dans cette fonction. La permission générale précédente reste valable |
| `companies/{id}/subscription/{docId}` | Sous-collection historique distincte de la propriété imbriquée | L. 4300–4304, lecture interne ou plateforme, écriture administrateurs autorisés. `src/core/subscription/types.ts:17` pointe vers le document compagnie. Aucun lecteur principal de cette sous-collection établi |
| `subscriptionRequests/{id}` | Compagnie, plan actuel, plan demandé, date, état | L. 2147–2177, création dans le périmètre de la compagnie ou par la plateforme, lecture et décision plateforme. Valeurs de plan de type chaîne, sans vérification de version, de transition unique ou de paiement |
| `upgradeRequests/{id}`, `companies/{id}/planRequests/{id}`, `companies/{id}/billingRequests/{id}` | Autres schémas de demandes | L. 2179 et suivantes, 4153–4161. Les deux sous-collections permettent les mutations du même tenant ou de la plateforme. Aucun raccordement établi à la file active de validation |
| `invitations/{token}`, `users/{uid}` | Invitation puis profil d’accès | L. 1995–2118, 4429–4434. Lecture directe d’une invitation en attente sous conditions, confirmation liée au courriel et à l’UID. La création du profil suit une autorisation distincte |
| `companies/{id}/payments/{paymentId}` | Paiements en ligne des voyageurs et chemin lu par la validation historique d’abonnement | L. 4230 et suivantes, création publique conditionnelle pour réservation. Le validateur serveur examiné ne vérifie pas une référence de contrat ou une nature de paiement d’abonnement avant réactivation. Risque de confusion entre flux |
| `companies/{id}/revenue/…` | Règles d’événements à partir de la ligne 4422 | Ce chemin ne constitue pas la source du tableau de revenus observé |

**Priorité de sécurité.** Les autorisations Firestore se cumulent. Une permission spécialisée et restrictive sur le compteur ne réduit pas la permission générale de modification de la compagnie. L’exposition porte sur les champs effectivement stockés, y compris les conditions commerciales copiées par le formulaire. Le contenu réel et les règles déployées restent inconnus. Aucune tentative d’accès effectuée.

**Index et coût Spark.** `firestore.indexes.json` ne contient pas les combinaisons de `subscriptionStatus` avec `trialEndsAt`, `nextBillingDate` ou `graceUntil` des requêtes planifiées. Vérifier les index requis avant toute reprise de ces requêtes. Les règles de réservations comportent un chemin récursif à la ligne 4344. Celles des colis ciblent la logistique d’une compagnie aux lignes 4400–4415. L’autorisation de la requête globale `collectionGroup("shipments")` reste à confirmer sur émulateur. Une permission de lecture par compagnie ne garantit pas celle de la requête globale.

## 6. Interfaces administrateur — écrans présents, facturation incomplète

`src/AppRoutes.tsx:327–353` monte les pages sous `PrivateRoute` et `routePermissions.adminLayout`. Le routage est vérifié dans le code. La visibilité pour une session réelle reste à tester.

| Route sous `/admin` | Preuve d’utilisation | Limite ou régression possible |
|---|---|---|
| `dashboard` | `AdminDashboard.tsx`, `../dashboard/platformDashboardSelectors.ts`, compteurs, activité et demandes | Deux tests des sélecteurs. Aucun rapprochement comptable démontré |
| `compagnies`, `compagnies/ajouter`, `compagnies/:id/modifier` | Liste en temps réel, activation par invitation, création et édition dans les trois pages identifiées plus haut | La liste change directement le plan et le statut. L’ordre par `nom` peut omettre des documents historiques sans ce champ |
| `compagnies/:companyId/plan` | `AdminCompanyPlan.tsx`, affectation depuis `plans` | `AdminCompanyDetail.tsx` contient aussi des modifications de tarifs, sans route directe retrouvée dans cette arborescence |
| `plans` | `PlansManager.tsx`, édition des tarifs, opérations incluses et dépassement | Aucun éditeur versionné ou mécanisme de publication commun au formulaire |
| `subscriptions` | `AdminSubscriptionsManager.tsx:114–166,211–249`, suivi des compagnies, approbation et refus | Aucun échéancier de factures, règlement rapproché ou exécution du cycle complet dans ce gestionnaire |
| `finances` | `AdminFinancesPage.tsx:55–111`, somme des prix courants et cumul `totalPaymentsReceived` | `adminBusinessUtils.ts:141–145` exclut uniquement les compagnies inactives ou suspendues. Un essai gratuit, une grâce ou une restriction peuvent contribuer au revenu mensuel estimé |
| `revenus` | `AdminRevenueDashboard.tsx:70–169` et `adminBusinessUtils.ts:175–235`, réservations retenues et colis payés | Volume brut des transactions, sans calcul du revenu net de la plateforme. Écoutes globales non bornées avant classement local. Risque de coût en lectures et de résultats partiels si une requête échoue |
| `payment-methods` | `AdminPaymentMethodsPage.tsx`, configuration de moyens de paiement | Ne démontre ni émission de factures SaaS ni lettrage des règlements |

**Trois grandeurs à séparer.** Le volume des ventes voyageurs et colis, le montant mensuel théorique des abonnements et les sommes effectivement encaissées répondent à trois questions différentes. Aucun registre de factures plateforme avec lignes de service, période, taxes éventuelles, corrections et solde rapproché n’a été établi. Les factures fournisseurs et les paiements de réservation ne suffisent pas à le constituer.

## 7. Documentation et tests — preuves disponibles

- `TELIYA_PLATFORM_DASHBOARD_REFERENCE.md` décrit les compagnies actives, alertes de quota et demandes. `TELIYA_DATA_MODEL_MAP.md`, `TELIYA_DASHBOARD_DATA_SOURCE_MAP.md` et `TELIYA_ROLE_CAPABILITY_MATRIX.md` servent de repères pour les sources et rôles. Ils ne prouvent pas une exécution du cycle V2.
- `src/modules/compagnie/commandCenter/COMPARAISON_PLAN_ABONNEMENT_VS_CEO.md:15,26,36` décrit une lecture de `plans` et des comptages. Le composant actuel `ParametresPlan.tsx:153` utilise `adminSettings/plans`. Ce décalage illustre la nécessité de dater les schémas documentés.
- Aucun dossier de spécifications, jeu de migrations et suite d’acceptation réunissant les neuf repères V2 n’a été identifié dans les références recherchées.

**Exécution locale, 10 tests Vitest réussis sur 10**, sans cache, avec configuration fictive `demo-teliya-local`. Commande de sélection des suites exécutée dans cet environnement isolé

~~~sh
npm run test:unit -- --no-cache operationQuota.test.ts platformDashboardSelectors.test.ts src/authorization/capabilities.test.ts
~~~

| Suite | Résultat | Portée réelle |
|---|---|---|
| `src/tests/operationQuota.test.ts` | 2/2 | Usage courant et mois périmé, sans transaction Firestore |
| `src/modules/plateforme/dashboard/platformDashboardSelectors.test.ts` | 2/2 | Totaux, demande en attente, absence de champs personnels dans la synthèse, état vide |
| `src/authorization/capabilities.test.ts` | 6/6 | Séparation de droits par rôle, sans vérification de la combinaison contrat × plan × état |

`tests/firestore/platformContent.rules.test.cjs` couvre notamment les accès au catalogue historique. `tests/firestore/invitations.rules.test.cjs` contient des cas d’accès et d’acceptation. Ces suites avec écritures sur émulateur n’ont pas été lancées pendant cet audit. `src/tests/e2e/adminPlatform.e2e.test.ts:13–15` se limite à `expect(true).toBe(true)` et `vitest.config.ts` exclut les dossiers E2E. Aucune validation intégrée de la création CEO, des trois mutations concurrentes, des échéances, du dernier crédit disponible ou de l’unicité d’un règlement n’est établie.

## Feuille de route priorisée sous Spark

Les travaux suivants sont proposés pour une intervention ultérieure. Ils ne nécessitent aucune Cloud Function obligatoire.

| Rang | Chantier | Critère de sortie |
|---|---|---|
| **P0.1** | Préserver le socle et rechercher la référence V2 dans les sauvegardes locales, anciens postes, archives et éventuels autres dépôts disponibles. Comparer par comportement avant récupération | Inventaire des versions et provenance de chaque composant. À défaut, spécification minimale approuvée, sans remplacement global des sources |
| **P0.2** | Construire des scénarios hors ligne avec données fictives pour les règles, l’invitation et les paiements. Séparer données publiques et autorité commerciale, limiter les mutations par rôle et champ | Un nouveau CEO autorisé termine son activation une seule fois. Aucun membre ordinaire ne peut modifier forfait, compteurs arbitraires, cumuls ou contrat. La réservation publique reste possible |
| **P0.3** | Fixer la source de vérité et les invariants. Cartographier les ID historiques, les noms libres, l’ordre de priorité des champs et les périodes. Préparer une comparaison sans écriture | Pour chaque fixture ancienne ou contradictoire, un seul contrat et une seule décision de droits sont explicables. Les cas ambigus sont signalés |
| **P1.1** | Unifier catalogue et affectation. Versionner les conditions, conserver le prix souscrit et faire converger les trois parcours de changement de plan | Même résultat contractuel depuis chaque écran. Une hausse du catalogue ne réécrit pas le passé. Une demande déjà traitée ne réactive pas la compagnie |
| **P1.2** | Rendre la création rejouable avec identifiant de demande stable, écritures Firestore cohérentes et reprise explicite des étapes Auth | Double clic, interruption et invitation expirée ne créent ni seconde compagnie ni second contrat. Les étapes externes restent récupérables |
| **P1.3** | Définir le cycle Spark. Calculer les droits à la consultation et avant action, faire respecter les échéances sensibles dans les règles avec le temps serveur, prévoir une réconciliation administrative paginée et idempotente | Tests aux bornes de l’essai, du renouvellement, de la grâce, de la suspension et du paiement répété. Une fermeture prolongée des clients ne prolonge pas les droits |
| **P1.4** | Unifier capacités, quotas et restrictions. Décider explicitement entre blocage et dépassement payant | Même décision pour voyageur, guichet et courrier. Deux opérations simultanées sur le dernier crédit ne le consomment qu’une fois. Régression contrôlée sur changement de mois et tarif personnalisé |
| **P2.1** | Séparer paiements voyageurs, factures SaaS, commissions et encaissements. Baser chaque ligne sur une référence unique, un tarif daté et une période | Recalcul reproductible, rejet des doublons, annulation traçable et concordance entre factures, règlements et indicateurs |
| **P2.2** | Introduire les extensions et services après stabilisation du contrat. Borner les lectures, documenter les index et automatiser les scénarios de régression locaux | Ajout et retrait d’une option sans perte des droits de base, historique conservé, tableaux paginés et budget de lectures mesuré sous Spark |

**Premier jalon recommandé** — reproduire sur émulateurs le parcours création → invitation → activation → changement de plan, avec les cas de refus et de reprise. Ce parcours donne une preuve commune aux équipes produit, sécurité et facturation avant de reconstruire les modules V2 manquants.