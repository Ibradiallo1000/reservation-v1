# Teliya — Plan directeur de restauration commerciale V2

13 décembre 2026 · Phase 0 · Branche `refactor/commercial-v2-restoration` · Base Git `f14c56cf`

Document de décision fondé sur l’[audit de récupération](../audits/AUDIT-RECUPERATION-MOTEUR-COMMERCIAL.md). La phase 0 sauvegarde la configuration Staging et les documents. Les chemins V2 ci-dessous sont des propositions de conception. Aucun schéma, traitement, droit ou déploiement Firebase n’est introduit par ce document.

## 1. État de départ et ordre de reprise

La version récupérée sait proposer deux offres, créer une compagnie, traiter une demande de montée en gamme et compter des opérations. L’audit a retrouvé des équivalents partiels des neuf repères V2. La chaîne complète reste à démontrer. Les dix tests de l’audit couvrent des calculs et permissions isolés. Les données distantes, les règles déployées et l’activation réelle restent inconnues.

| Constat dans le dépôt | Conséquence pour la reprise |
|---|---|
| `PlansManager` écrit dans `adminSettings/plans`, y compris à l’ouverture si le document est incomplet. La création et `AdminCompanyPlan` lisent `plans` | Geler les initialisations implicites avant comparaison. Distinguer prix proposé et prix souscrit |
| `AdminCompagniesPage`, `AdminCompanyPlan` et `AdminSubscriptionsManager` modifient des champs différents | Faire converger les trois actions vers une seule transition contractuelle. Un changement d’offre ne justifie aucune réactivation |
| `companies/{id}` mêle vitrine, contrat, compteurs et encaissements. Les règles locales cumulent lecture publique et écriture large par le tenant | Séparer la vitrine et les données privées avant de confier de nouveaux droits au modèle. Le risque actuel demeure ouvert |
| L’invité crée son compte Auth avant un profil dont la création paraît réservée aux administrateurs | Reproduire le refus sur émulateurs et prévoir la reprise d’un compte sans profil |
| Les capacités, les restrictions et les quotas utilisent plusieurs matrices. Un visiteur peut recevoir les limites par défaut | Rejouer les mêmes opérations pour le public, le guichet et le courrier, y compris sans connexion ou configuration lisible |
| L’expiration historique repose sur une tâche serveur. Le chemin des paiements est partagé avec les voyageurs | Faire respecter l’échéance à chaque opération et isoler les preuves de règlement SaaS |
| Finances estime le revenu au tarif actuel et Revenus agrège les ventes et colis | Séparer volume brut, engagement récurrent, facturation, commissions et encaissements |

**Premier jalon fonctionnel futur** — reproduire sur données fictives la création, l’invitation, l’activation et le changement de plan, avec refus et interruptions. Les extensions attendront la validation du contrat de base.

## 2. Invariants et limites de Spark

1. Staging cible uniquement `teliya-staging-36e37`. Les suites locales utilisent `demo-teliya-local` et des émulateurs isolés. Tout projet absent, inattendu ou de Production bloque l’opération avant initialisation. Aucun secret local dans Git, les journaux, les jeux de test ou les rapports. Aucun changement de Production ni déploiement Firebase dans ce plan.
2. Chaque fait commercial possède une autorité unique et un propriétaire d’écriture. Les vues sont recalculables. Aucun écran, ancien champ, cache ou rôle déclaré par le navigateur ne peut accorder un droit. Aucun effacement de document ou d’historique, y compris en cas d’erreur.
3. Les règles Firestore doivent contrôler identité, compagnie, rôle, champs modifiés, révision, dates serveur et relations entre documents après transaction. Examiner toutes les permissions qui se cumulent. Une validation impossible à garantir dans les règles impose un traitement manuel par un administrateur habilité avec preuve vérifiable, ou le refus de l’action. Aucune ouverture générale pour réparer un parcours.
4. Aucune dépendance obligatoire aux Cloud Functions, à un ordonnanceur ou à un service payant. Aucun traitement garanti lorsque les clients sont fermés. Contrôler l’accès au moment de l’opération avec `request.time`. Les rapprochements administratifs sont bornés, paginés et reprenables. Mesurer lectures, écritures, index et accès des règles par scénario avant toute bascule. Si le budget Spark documenté pour le scénario est dépassé, bloquer la phase.

### Invariants des parcours publics

- Teliya agrège les offres des partenaires. Chaque compagnie et ses agences restent responsables de leurs villes, horaires, tarifs et stocks. Aucun catalogue d’offres fictives en secours. Sans offre éligible, afficher un état vide. Distinguer un échec de lecture.
- Utiliser exclusivement la projection publique pour les attributs de compagnie. Exiger le statut actif, la publication et la réservation en ligne explicites. Les contrats, compteurs et conditions financières restent privés. Les règles vérifient les droits à l’écriture.
- Partager le calcul des départs entre accueil, comparaison, vitrine, résultats et réservation. La fenêtre historique du guichet va de J à J+6 inclus. Toute évolution doit être vérifiée sur les cinq écrans. Une instance complète ou annulée ne doit jamais être remplacée par la capacité du modèle.
- La recherche initiale prend les villes de départ et d’arrivée, sans date explicite ou implicite. Conserver le pays applicable. Comparer les offres sur J à J+6 inclus, même si aucun départ n’existe aujourd’hui. Calculer le minimum parmi les offres disponibles et trier les prochains départs par date puis heure.
- Ouvrir directement les résultats de la compagnie avec les villes orientées et le pays. Afficher les jours et horaires disponibles. Le voyageur choisit son départ à cette étape. Transmettre alors sa date, son heure et son identité à la réservation. Conserver les anciens liens explicitement datés. La recherche autonome reste limitée à la compagnie résolue. Ne pas substituer un départ homonyme après rechargement.
- Avant toute évolution, rejouer la [validation Marketplace](VALIDATION-MARKETPLACE-PAGES-PUBLIQUES.md) sur émulateur isolé avec trois partenaires sur un même axe, des témoins exclus, les bornes calendaires, les stocks invalides, le cas vide et la réservation indépendante. Contrôler également les refus intercompagnies et les compteurs.

## 3. Architecture cible et sources de vérité

Les interfaces envoient une intention avec identifiant unique et révision attendue. Le service client commun prépare une transaction Firestore. Les règles autorisent ou refusent l’ensemble. Une relecture de la même intention retourne le résultat acquis. Deux intentions incompatibles sur la même révision ne peuvent réussir ensemble.

| Domaine | Autorité proposée | Écriture et lecture |
|---|---|---|
| Identité et appartenance | Firebase Auth pour l’UID, `users/{uid}` pour le rôle et le rattachement | Administration habilitée. Aucun choix autonome du rôle. La vitrine ne contient aucune condition privée |
| Identité compagnie | `companies/{id}` pour l’identité interne, vue publique limitée aux champs publiables | La vue publique est reconstruite depuis l’identité. Interdire la lecture publique du document mixte après migration des consommateurs |
| Services et extensions | `commercialServices/{id}` pour la définition, `commercialAddons/{versionId}` pour les conditions d’extension | Publication plateforme, identifiants stables et versions publiées immuables. Un service décrit une capacité, son existence ne vaut pas souscription |
| Packs, prix et commissions | `commercialPlanVersions/{versionId}` | Une version publiée fixe devise, montants, période, essai, services inclus, quotas, dépassement, frais numériques, guichet, minimum et arrondis. Les modifications créent une nouvelle version |
| Contrat | `companySubscriptions/{companyId}` | Une seule révision courante avec références de versions, extensions datées, période, échéances et suspension explicite. Historique des décisions conservé en appendice immuable. Aucun prix relu depuis le catalogue courant pour recalculer une ancienne période |
| Demande de changement | `subscriptionRequests/{id}` | Intention, cible versionnée, révision attendue et décision. Approbation et modification du contrat dans une transaction. La demande ne confère aucun droit |
| Création et activation | `companyCreationRequestsV2/{id}` pour la progression, `invitations/{token}` pour l’invitation | Réserver l’identité et le slug une seule fois. Le profil accepté est l’autorité d’appartenance. Le journal ne contient aucun mot de passe |
| Droits effectifs | Fonction déterministe du rôle, du contrat, des versions référencées, de la date serveur et de l’usage | `entitlements` désigne le résultat. `companyAccess` est une vue éventuelle dérivée, jamais modifiable séparément ni suffisante pour autoriser une opération |
| Usage | `companySubscriptions/{companyId}/usage/{periodId}` pour le solde consommé | Unicité par référence d’opération. Contrôler atomiquement opération, compteur et période. Toute correction est tracée. Aucune remise à zéro par le client à l’ouverture |
| Factures, paiements et commissions | `commercialInvoices/{id}` pour la créance, `commercialPayments/{id}` pour le règlement confirmé, `commercialCommissions/{operationId}` pour la ligne de frais | Lien vérifiable entre compagnie, période, facture et preuve de règlement. Affectation unique. Une correction donne lieu à une écriture compensatrice. Les paiements voyageurs restent hors du circuit SaaS |
| Indicateurs | Réservations et colis pour le volume brut, contrats éligibles pour le récurrent, factures pour le facturé, paiements affectés pour l’encaissé | Totaux et tableaux de bord dérivés, datés et rapprochables. Une requête refusée ou incomplète est signalée au lieu d’afficher un zéro trompeur |

### Parcours sensibles

- **Création.** Le futur service `companyCreationV2` associe une demande stable à une seule compagnie, un contrat et une invitation. Auth et Firestore restent deux étapes distinctes. Après interruption, reprendre avec l’UID vérifié. Contrôler courriel vérifié, cible, expiration et usage unique. Si l’invité ne peut écrire un profil privilégié en sécurité, réserver la finalisation à la plateforme. Conserver les objets incomplets en attente de reprise.
- **Cycle.** Le futur `executeSubscriptionLifecycleClientV2` propose une régularisation contrôlée, sans autorité propre. Utiliser des intervalles UTC à début inclus et fin exclue. À échéance, appliquer la grâce prévue puis la restriction, même si le statut affiché est ancien. La suspension explicite prévaut. Un renouvellement exige une preuve affectée à la bonne période. Ni une demande approuvée ni un paiement récent quelconque ne suffisent.
- **Quotas.** L’opération publique doit pouvoir être validée sans exposer le contrat. Vérifier sur émulateur une écriture atomique limitée à une opération admissible et à son incrément, sans lecture publique de données privées. Si le modèle ne permet pas cette preuve sous Spark, suspendre la bascule et conserver le parcours compatible. Aucune limite par défaut ne doit ouvrir un accès supplémentaire.
- **Décisions à valider avant publication d’une offre.** Durées d’essai et de grâce, période calendaire ou contractuelle, effet immédiat ou différé des changements, prorata, blocage ou dépassement facturé, annulations et assiette des commissions. Les valeurs historiques 30 et 7 jours sont des données de comparaison. En cas d’ambiguïté, bloquer la nouvelle offre et conserver les conditions existantes vérifiées.

## 4. Compatibilité Firestore et retrait des mécanismes concurrents

La migration future se fait par compagnie et domaine. Une seule autorité est habilitée à écrire à chaque étape. Un indicateur de migration protégé détermine le lecteur actif, sans contenir de prix ni de droits.

1. **Inventorier hors ligne.** Constituer des exemples synthétiques avec schéma, source et révision. Représenter les champs plats, `subscription.snapshot`, la sous-collection `subscription`, les dates manquantes, les offres personnalisées et les demandes anciennes. Toute observation distante ou écriture de migration nécessitera une intervention distincte.
2. **Comparer sans écrire.** Rapprocher `plans` et `adminSettings/plans` par identifiants et conditions. Starter vers Standard et Growth ou Enterprise vers Premium sont des hypothèses héritées. Un nom libre, un tarif différent, une date incohérente ou deux statuts contradictoires imposent une revue. Ne jamais attribuer automatiquement Standard à un inconnu. Préserver un tarif souscrit démontré via une version historique dédiée.
3. **Préparer la reprise.** Produire un manifeste par lot avec références, révisions, compteurs, totaux par devise et anomalies. Avant toute future écriture autorisée, disposer d’une sauvegarde privée vérifiée hors Git et tester la restauration sur données fictives. Préparer des candidats inactifs et comparer les décisions en lecture seule. Aucun double calcul ne doit produire deux écritures métier.
4. **Basculer sous contrôle.** Vérifier la révision d’origine, les contrats, échéances, usages et preuves. Refuser une source modifiée depuis la comparaison. Désactiver l’ancien écrivain et activer l’autorité V2 de façon indivisible. Après bascule, un contrat V2 absent ou illisible déclenche une anomalie et bloque toute élévation de droit. Aucun retour automatique aux anciens champs.
5. **Retirer progressivement.** Remplacer les trois changements de plan par le même parcours. Unifier l’éditeur et la sélection d’offre. Classer les anciennes demandes `upgradeRequests`, `planRequests` et `billingRequests` sans les rejouer. Neutraliser les écritures implicites, les compteurs parallèles et les tâches historiques sur les compagnies migrées. Vérifier les tâches réellement actives avant bascule. Retirer les lecteurs après preuve d’absence d’usage et conserver les données historiques en lecture restreinte.

**Arrêt immédiat** en cas de surautorisation, perte de réservation, écart financier inexpliqué, doublon ou accès croisé entre compagnies. Chaque lot doit justifier toutes ses lignes par une correspondance vérifiée ou une anomalie isolée.

## 5. Tableau de suivi et critères de passage

Chaque ligne est un chantier distinct. Inscrire dans la dernière colonne la révision validée et les preuves de test à la clôture. Les identifiants de la deuxième colonne renvoient aux priorités de l’audit. L’ordre place les preuves de paiement avant le renouvellement payant.

| Phase et état initial | Audit et dépendances | Tests obligatoires | Acceptation et preuve attendue |
|---|---|---|---|
| 0 · Sauvegarde en cours à la rédaction | P0.1, base `f14c56cf` | Comparer les références Git, contrôler les fichiers ignorés, les ajouts et les secrets, vérifier les garde-fous Staging et le diff | Commit limité aux corrections Staging, audit et plan. SHA local identique à la nouvelle référence GitHub, `main` inchangée. Consigner le SHA dans le rapport de livraison |
| 1 · Sécurité et inventaire, clôture suspendue | P0.2 et P0.3, après 0 | [Inventaire et matrice initiale](PHASE-01-SECURITE-INVENTAIRE.md) | Refus rejoués. Compatibilité historique à démontrer |
| 1.1 · [Corrections P0](PHASE-01.1-CORRECTIONS-P0.md), NO-GO au 14/12/2026 | Avant 2 | 11 suites de règles, Auth, concurrence, réservation navigateur, tests unitaires et build validés localement | Valider les projections historiques, la disponibilité, les ventes complètes et la reprise des invitations avant toute ouverture de 2 |
| 1.2 · [Stabilisation](PHASE-01.2-STABILISATION-FONCTIONNELLE.md), NO-GO au 14/12/2026 | Avant 2 | Projection fictive, recherche Chrome, stock confirmé, paiements et remises simulés, reprise Auth | Clôture suspendue pour les demandes non payées, la capacité temporaire et la preuve de bout en bout des flux réels |
| 1.3 · [Reprise du 15/12](../release/PLAN-VALIDATION-STAGING-PRODUCTION.md#reprise-locale-du-15-décembre-2026), clôture suspendue | Après 1.2 | Retenues simultanées, validation du paiement avec stock et quota, unicité du journal, invitations et ouverture des routes depuis le siège | Reprise journal et caisse testée. NO-GO avant rapprochement historique, contrôle du paiement et recette complète des interfaces |
| 2 · Catalogue et contrat, à ouvrir | P1.1, après 1 | Tester publication concurrente, hausse tarifaire, ID inconnu, trois entrées de changement, décision rejouée, contrat suspendu et refus de modification directe | Une seule révision gagnante, même contrat pour chaque entrée, aucune réactivation implicite. Preuve de stabilité des anciennes conditions |
| 3 · Création et invitation, à ouvrir | P1.2, après 2 | Double clic, conflit de slug, panne après Auth, compte sans profil, invitation expirée, vol de rôle, autre courriel et second usage | Un seul dossier, un contrat, un profil autorisé et une activation. Journal de reprise sans effacement |
| 4 · Facturation de base, à ouvrir | Socle P2.1, après 2 et 3 | Paiement voyageur, autre compagnie, période incorrecte, mauvaise devise, règlement partiel, preuve dupliquée, interruption puis reprise | Aucune activation sans preuve suffisante. Rapprochement par facture et période, sans double affectation |
| 5 · Cycle et droits, à ouvrir | P1.3 et P1.4, après 4 | Tester juste avant, à et après chaque échéance, horloge cliente fausse, absence prolongée de client, suspension, dernier crédit concurrent, passage de mois et refus de lecture. Rejouer public, guichet et courrier | Même décision contractuelle à contexte égal. Aucune prolongation indue, un seul dernier crédit consommé. Résultats des règles et des tests de parcours concordants |
| 6 · Commissions et revenus, à ouvrir | Fin P2.1, après 5 | Frais numériques, guichet, minimum, arrondis, remboursement, annulation, doublon, période sans activité et requête refusée | Écart inexpliqué nul par devise entre écritures et synthèses. Volume, récurrent, facturé et encaissé distingués |
| 7 · Extensions et retrait, à ouvrir | P2.2, après 6 | Ajout, retrait, expiration d’extension, concurrence, migration répétée, retour arrière, pagination et consommation Spark sur volumes représentatifs | Aucun droit de base perdu, aucun ancien écrivain actif, budget validé, historique conservé et exercice de reprise documenté |

Pour chaque phase fonctionnelle, rejouer les suites de quota, capacités et tableau plateforme de l’audit, les tests de règles concernés et le parcours voyageur sur données fictives. Vérifier les refus par accès direct au SDK sur émulateur. Un test simulé qui retourne toujours vrai ne valide aucun parcours. Conserver les résultats expurgés, les cas non couverts et la décision de passage. Une phase ne vaut jamais autorisation de déployer.

## 6. Sauvegarde Git et retour arrière

### Avant et après chaque lot

1. Vérifier `git status -sb -uall`, `git branch --show-current`, `git rev-parse HEAD`, le dépôt de destination et les références distantes. Noter le dernier SHA vérifié. Arrêter en cas de divergence ou de branche inattendue. Ne jamais basculer, fusionner ou publier sur `main`.
2. Sélectionner des chemins explicites avec `git add -- <chemins>`. Exclure environnements locaux, identifiants, clés, journaux, sauvegardes, exports et fichiers générés. Vérifier `git check-ignore -v .env.staging.local public/firebase-messaging-sw.js`, l’absence de ces chemins dans l’index, puis `git diff --cached --name-status`, le contenu ajouté et `git diff --cached --check`. Ne pas intégrer les travaux indépendants.
3. Après les tests, créer un commit descriptif. Vérifier son parent et sa liste de fichiers. Publier uniquement la référence explicite depuis la branche dédiée, sans tags ni publication forcée. En cas de rejet, conserver le commit et examiner l’écart. Ne jamais écraser la référence distante.

~~~sh
git push --no-follow-tags origin HEAD:refs/heads/refactor/commercial-v2-restoration
git rev-parse HEAD
git ls-remote --heads origin refs/heads/refactor/commercial-v2-restoration refs/heads/main
~~~

La première sauvegarde part de `f14c56cfa0af1fc5b5f373c73f1b10995fdf6242`. La référence distante de contrôle de `main` avant publication est `7ed12e2198ec86c6e1b1dd7064767f9a210442d6`. Un SHA distant identique au SHA local constitue la preuve de publication. Git ne sauvegarde ni les données Firestore ni les environnements locaux.

### Procédure en cas de régression

1. Suspendre le lot concerné, conserver les preuves sans données sensibles et identifier le dernier commit compatible avec les schémas déjà actifs. Examiner les différences dans un répertoire de travail isolé. Préserver les changements locaux sans les écraser.
2. Pour un changement de code indépendant, préparer `git revert --no-commit <sha>` sur la branche de travail propre. Inspecter le diff inverse et rejouer les tests avant un commit compensateur. Si l’inversion réintroduit un ancien identifiant Firebase, des permissions trop larges ou un lecteur incompatible, préférer une correction ciblée. Ne jamais annuler en bloc la sauvegarde Staging, réécrire l’historique ou forcer un push.
3. Pour une future bascule de données, garder la dernière autorité valide. Avant bascule, laisser les candidats inactifs. Après bascule, geler les nouvelles mutations affectées, rapprocher les écritures postérieures et privilégier une version applicative compatible V2. Un retour à l’ancien lecteur exige une équivalence démontrée des contrats, droits, compteurs et paiements et une seule autorité active. Sinon maintenir le blocage ciblé et corriger en avant.
4. Vérifier de nouveau les refus intercompagnies, le parcours voyageur, l’activation, les échéances et les montants par devise. Consigner les SHA avant et après, les révisions concernées, les écarts et la décision de reprise. Un retour Git ne restaure aucune donnée et ne déclenche aucun déploiement Firebase.

## Catalogue validé le 16 décembre 2026

La recette locale sur émulateurs ne clôture pas la phase 1. La phase 2 reste à valider séparément. La politique ci-dessous vise les nouvelles souscriptions. Elle ne modifie aucun contrat antérieur.

| Paramètre configurable | Standard | Premium |
|---|---|---|
| Prix mensuel en FCFA | 100 000 | 200 000 |
| Commission digitale en pourcentage | 2 | 2 |
| Frais guichet en FCFA | 0 | 0 |
| Opérations par défaut | Illimitées | Illimitées |
| Essai gratuit à partir de l’activation du dirigeant | 30 jours | 30 jours |
| Support | Basic par défaut historique | Prioritaire |

Les modèles conservent les valeurs historiques de départ pour les paramètres non précisés, soit zéro minimum mensuel et aucune limite d’agences. Vérifier ces choix avant publication distante. Une offre illimitée a deux valeurs nulles pour includedOperations et overage. Un contrat personnalisé peut préciser un quota positif entier et son prix de dépassement par opération. Le contrôle existant bloque au plafond. Aucune autorisation automatique de dépassement ni facturation supplémentaire sans politique validée. Ne pas convertir quotaReservations.

Standard inclut la vitrine et la marketplace, la réservation en ligne, le guichet, les agences et le personnel, les trajets et départs, l’embarquement, les sessions de caisse, la comptabilité opérationnelle et les rapports essentiels. Premium y ajoute le pilotage financier avancé, la trésorerie consolidée, l’analyse des performances, la détection des écarts et anomalies, les rapports avancés et le support prioritaire. Les écrans existants de finances, trésorerie, performance agence et trajet, rapports et diagnostics justifient ces libellés. Ils ne prouvent pas un droit effectif par module. Les diagnostics obligatoires, le contrôle des rôles et l’intégrité des écritures restent indépendants des packs.

### Mise en œuvre locale et limites

- Dans commercialPlanVersions, un document de type head garde le brouillon et la référence de la version publiée. Une transaction compare la séquence, crée une version immuable et avance la référence. L’archivage retire le pack des nouvelles sélections. Les utilisateurs hors plateforme ne peuvent pas lire ni écrire le registre. Les anciens plans et adminSettings/plans restent propres aux parcours historiques.
- Pour une nouvelle compagnie, le formulaire embarque la référence et la copie des conditions dans subscription. Les règles comparent la copie à l’offre publiée. Aucun recalcul des anciens contrats. Cette compatibilité transitoire devra converger vers le contrat unique prévu par le plan, sans double édition.
- Un essai attend l’activation. La validation du courriel et l’acceptation de l’invitation initiale du dirigeant doivent écrire profil, invitation et début de période dans le même lot. L’échéance est calculée depuis le timestamp serveur et la durée souscrite. Valider séparément la reprise, le renouvellement des invitations et l’expiration sous Spark.
- Le taux est exprimé en points de pourcentage. Sur le parcours opérateur, le calcul est limité aux paiements en ligne validés et rapprochés d’une réservation payée et confirmée. Le montant arrondi est informatif dans les métadonnées du journal. Le rapprochement et la facturation des commissions restent à valider. Les onglets Extensions et Services sont vides.
- Le projet demo-teliya-local sert la recette sur 127.0.0.1:5199. Les données Firestore survivent au rechargement du navigateur. Exporter les émulateurs localement avant arrêt puis importer cette sauvegarde au redémarrage. Ne jamais envoyer ces données sur un projet distant.

### Prérequis de bascule Staging

1. Authentifier la CLI pour teliya-staging-36e37 et inventorier en lecture seule les versions, les deux anciens catalogues, les règles, les index, les domaines Auth et le site Hosting. Vérifier les éventuels conflits de schéma et les comptes admin_platforme. Sauvegarder la révision active et le repli compatible. Le catalogue local lit la collection sans requête composite.
2. Vérifier les conditions non précisées et la correspondance des droits. Prouver sur une compagnie créée par le responsable de recette le parcours initial, la reprise, le changement de version, l’activation unique, les échéances, les plafonds et les ventes réconciliées. Rejouer les suites de sécurité qui créent des compagnies uniquement après autorisation.
3. Conserver le verrou catalogEnabled jusqu’à autorisation de bascule. Préparer une activation coordonnée de la console et du formulaire pour le seul projet Staging. Interdire les doubles modifications depuis les anciennes pages, vérifier les projections publiques et les parcours historiques. Obtenir une autorisation distincte avant toute publication distante.
4. Après validation, appliquer les règles compatibles avant l’interface, publier les offres validées via la console et contrôler les accès. En cas d’échec, suspendre les nouvelles souscriptions et revenir à une interface compatible en gardant les versions, les contrats et les protections. Ne supprimer aucun historique.
