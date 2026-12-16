# Audit de conformité — Marketplace Teliya et pages publiques des compagnies

14 décembre 2026 · Branche `refactor/commercial-v2-restoration` · Base Git `4bbb15d6` et modifications locales présentes au moment de l’audit.

**Conformité partielle.** L’agrégation multi-compagnies et le transfert direct vers les départs du partenaire existent. En revanche, la lecture publique Staging échoue, et une offre visible ne garantit ni des places restantes ni l’autorisation de réserver en ligne.

## 1. Origine du trajet observé

Le serveur local sur le port 5190 indique le mode `staging`, le projet `teliya-staging-36e37` et les émulateurs désactivés. Ces valeurs concordent avec la configuration locale. Les deux lectures de l’accueil ont été reproduites séparément avec le SDK Web, sans utilisateur connecté, en exigeant une réponse serveur via `getDocsFromServer`.

| Requête publique sur Staging | Résultat observé |
|---|---|
| `collectionGroup("weeklyTrips")`, limite 300 | 0 document |
| `publicCompanies`, filtre `publicPageEnabled == true`, limite 100 | `permission-denied`. Nombre de documents inconnu |

**Le trajet signalé n’est pas reproductible depuis ces sources Staging lors de l’audit.** Dans `useMarketplaceData.ts:25–55`, les deux lectures sont regroupées par `Promise.all`. Un seul refus vide les listes et déclenche l’état d’erreur. L’accueil affiche alors « Destinations temporairement indisponibles ». Même avec une lecture des compagnies autorisée, zéro modèle hebdomadaire ne produirait aucune destination. Le refus ne prouve ni une collection vide ni la cause exacte de la politique distante. Les règles locales autorisent cette lecture. Aucun déploiement n’a été effectué pour aligner les environnements.

**Origine vérifiable de Bamako → Kayes dans les validations précédentes.** Dans `tests/firestore/commercialP0.rules.test.cjs`, le projet fictif `demo-teliya-local` reçoit le modèle actif `companies/p11/agences/gare/weeklyTrips/weekly` à 2 000 FCFA, la projection `publicCompanies/p11` de « Compagnie test » et l’instance `companies/p11/tripInstances/trip`. Le [rapport 1.2](../commercial/PHASE-01.2-STABILISATION-FONCTIONNELLE.md) attribue l’essai du 14 décembre à 12 h au navigateur connecté aux émulateurs. Le modèle et la projection expliquent la tuile de cet essai. L’instance n’intervient pas dans le calcul de l’accueil. Aucun élément ne démontre une copie sur Staging.

Pour attribuer un autre affichage, relever dans l’onglet concerné l’URL, l’heure, le projet et le mode, puis les chemins des documents retournés pour ces deux requêtes, sans conserver de jetons. Vérifier aussi la version du client et l’état de la page avant rechargement. L’accueil charge à l’ouverture et à la relance explicite, sans abonnement temps réel. Une page déjà ouverte peut conserver son état React. `src/firebaseConfig.ts:103–104` indique un cache Firestore mémoire. Aucun de ces scénarios historiques n’est confirmé.

## 2. Architecture et données de l’accueil

Les chemins applicatifs ci-dessous sont relatifs à `src/`. Le domaine principal utilise `AppRoutes.tsx:216–232,278–292`. La racine rend `modules/plateforme/public/MarketplaceHomePage.tsx` ou, sur sous-domaine partenaire, le routeur compagnie. La page de présentation `/landing` et les anciens composants de recherche ne déterminent pas les offres de cette racine.

| Élément | Source et critère |
|---|---|
| Partenaires | `modules/plateforme/public/useMarketplaceData.ts` et `marketplaceData.ts:77–102`. Projection avec ID, nom ou name, slug, statut normalisé actif et publication vraie. Une compagnie sans trajet peut être présente dans le carrousel. |
| Trajets de l’accueil | Groupe `weeklyTrips`, normalement sous `companies/{companyId}/agences/{agencyId}/weeklyTrips/{id}`. L’ID compagnie vient du deuxième segment du chemin. Exclusion si active ou isActive vaut faux, ou disabled vaut vrai. Les indicateurs absents sont tolérés. Départ et arrivée non vides obligatoires. |
| Destinations | `derivePublicCities` extrait les deux extrémités des modèles éligibles après filtrage pays. `derivePopularRoutes` regroupe les couples orientés normalisés et conserve les huit premiers par nombre de modèles. Ce nombre ne mesure ni les ventes, ni les voyageurs, ni les départs datés. |
| Pays | `filterMarketplaceByCountry` dans `marketplaceData.ts` et le hook appliquent le pays sélectionné aux compagnies et trajets de l’accueil. La préférence est locale. Le catalogue de pays dans `config/supportedCountries.ts` et les textes promotionnels sont statiques. |
| Tarifs et horaires | Absents du calcul des tuiles d’accueil. La comparaison lit les horaires hebdomadaires et les instances datées. Les résultats du partenaire recalculent les départs et places. |

Aucun trajet de démonstration, import des fixtures P0 ou repli vers Bamako–Kayes identifié dans les composants actifs inspectés. Les pictogrammes de remplacement, textes, couleurs, pays et caches de suggestions ne créent pas de trajet. En revanche, les valeurs par défaut de capacité et de tarif décrites plus bas peuvent donner une impression de disponibilité injustifiée. Les tests de données fictives doivent rester sur projet démo et émulateurs.

## 3. Parcours depuis Teliya

| Étape | Chemin et constat |
|---|---|
| Recherche | `MarketplaceHomePage.tsx:28–51` et `PublicCityCombobox.tsx` valident villes et date. La recherche ouvre `/resultats?from=…&to=…&date=…`. Une suggestion sans date préremplit les villes. |
| Comparaison | `modules/plateforme/pages/PlatformSearchResultsPage.tsx` utilise `public/useCompanyComparison.ts` et `companyComparison.ts`. Jusqu’à 100 projections actives publiées, 500 modèles hebdomadaires et 300 instances par compagnie pour la date. Les instances sont lues sous `companies/{id}/tripInstances`. |
| Regroupement | Trajet orienté, jour de semaine, horaires et date sont rapprochés par compagnie. Une instance associée remplace le créneau modèle, une annulation reconnue le retire. Le groupe affiche prix positif minimum, prochain horaire et nombre de créneaux. Le prix minimum peut correspondre à un autre départ que le prochain. |
| Sélection | « Voir les départs » utilise `public/publicRoutes.ts:23–42` vers `/compagnie/{slug}/resultats?from=…&to=…&date=…`. `PublicCompanyResultsAlias` traduit from/to en departure/arrival, conserve date et les autres paramètres déjà présents, puis remplace l’URL par `/{slug}/resultats`. |
| Résultats du partenaire | `modules/compagnie/public/router/RouteResolver.tsx:335` rend `pages/ResultatsAgencePage.tsx`. Les deux conventions de paramètres sont acceptées. La sélection ne repasse pas par la vitrine. Le clic sur une carte du carrousel des partenaires ouvre volontairement la vitrine, parcours distinct. |
| Réservation | `companyDepartures.ts:38–51` transmet departure, arrival, date et time vers `/{slug}/booking` ou `/booking` sur sous-domaine. L’état React transporte les données du départ, de l’agence et de la compagnie. `utils/bookingSelection.ts` et `pages/ReservationClientPage.tsx` restaurent la sélection. |

Le transfert principal est conforme dans le code. Le pays choisi n’est pas transmis à la comparaison. Les constructeurs initiaux ne propagent que les villes et la date. L’agence et l’ID d’instance ne sont pas garantis par l’URL en cas de rechargement. Deux départs homonymes à la même heure exigent un test spécifique. Le parcours complet par clic n’a pas été rejoué sur Staging.

## 4. Parcours autonome et séparation des compagnies

- `RouteResolver.tsx:140–222,304–335` cherche le slug dans `publicCompanies`, à défaut le document par ID, puis s’abonne à la projection. Le premier résultat est retenu. Un slug dupliqué ou un ID précédent réutilisé lors d’un changement de slug constitue un risque à vérifier. Le routeur exige statut actif et publication vraie.
- `pages/PublicCompanyPage.tsx:103–222,244–304` parcourt les agences de la compagnie résolue puis leurs modèles. Les suggestions sont mises en cache par ID et limitées à 100. La fusion des deux sens peut associer des tarifs différents. `components/HeroCompanySection.tsx` utilise ces villes. Une recherche directe ouvre booking avec les villes, puis le voyageur choisit date et départ sans dépendre de la marketplace.
- `pages/ResultatsAgencePage.tsx` fournit explicitement `company.id` à `modules/compagnie/tripInstances/publicValidTripsService.ts`. Les modèles et instances sont lus sous cet ID. `companyDepartures.ts` filtre villes et date sur la liste déjà restreinte. Il ne revérifie pas le tenant. La clé de dédoublonnage omet l’agence. L’isolation repose sur le chemin source et la résolution du bon ID.
- `publicValidTripsService.ts:174–215,239–337` utilise les modèles avec les instances correspondantes, ou les instances seules en l’absence de modèles. Le prix positif de l’instance prime. Sans instance, la capacité vient de places ou seats, sinon **30 places par défaut**. Un tarif manquant peut devenir zéro. Le résultat partenaire qualifie une capacité finie positive de confirmée, même lorsqu’elle est estimée. La réservation peut créer une instance à la demande. Aucune création n’a été déclenchée par cet audit.
- Les départs complets sont filtrés par le service. Les retenues temporaires reposent sur `onlineReservationHolds.ts`. Le visiteur ne peut pas lire le groupe privé reservations. Les retenues peuvent manquer à l’affichage. Le [test de phase 1.2](../commercial/PHASE-01.2-STABILISATION-FONCTIONNELLE.md) démontre le décrément après confirmation, sans garantie de capacité cumulée des retenues.

## 5. Compatibilité phase 1 et actions recommandées

| Priorité | Écart et action recommandée |
|---|---|
| P0 | **Lecture Staging bloquée.** Comparer ultérieurement les règles effectivement publiées, le projet, les éventuels contrôles App Check et les projections présentes. Ne jamais réouvrir la lecture des racines privées. Le refus observé seul ne permet pas d’identifier le mécanisme distant. |
| P0 | **Offres non réservables.** Ni l’accueil ni la comparaison n’exigent onlineBookingEnabled. Le routeur bloque booking si ce droit manque, mais pas resultats. La route distincte `/:slug/reserver` monte directement ReservationClientPage. Uniformiser les contrôles sur toutes les entrées, conserver les contrôles serveur et distinguer visibilité institutionnelle et vente en ligne. |
| P0 | **Disponibilité estimée.** La comparaison assimile l’existence d’une instance à une confirmation sans examiner remainingSeats. Un modèle sans stock peut suffire. Cesser d’afficher 30 places fictives comme confirmées, isoler les tarifs absents et vérifier les départs complets, annulés et les retenues concurrentes sans exposer les réservations. |
| P1 | **Éligibilité divergente.** L’accueil accepte depart/arrivee, la comparaison utilise surtout departureCity/departure et arrivalCity/arrival. La vitrine accepte prix mais le service utilise price. Le service des modèles ne contrôle que active. Harmoniser les alias, indicateurs, fuseaux, agences et statuts, puis conserver le filtre pays à la comparaison. |
| P1 | **Sélection et pagination.** Les résultats visent jusqu’à 60 jours, la réservation utilise par défaut sept jours. Le plafond de 100 départs peut être atteint avant le jour cible. Tester J+7, J+59, deux agences à horaire identique, retour arrière et rechargement. Préserver l’identifiant stable de départ dans le transfert existant. |
| P1 | **Projection et confidentialité.** Les règles locales `firestore.rules:2308–2340` séparent les racines privées des vues publiables. Les documents de vitrine inactifs restent techniquement lisibles. Les règles des modèles et instances autorisent des lectures publiques de documents entiers. Vérifier leur contenu et les champs imbriqués avant publication. Ne pas confondre filtrage des écrans et cloisonnement des lectures. |
| P1 | **Synchronisation.** `src/shared/publicCompany.ts`, les écrans AdminCompagnieAjouterPage, AdminModifierCompagniePage, AdminCompanyPlan et les paramètres de vitrine synchronisent les écritures prévues. La création passe par pending_setup. Une édition externe de la racine ne synchronise pas automatiquement la projection. Contrôler par ID, slug et domaine les vues manquantes ou obsolètes. Le script `scripts/project-public-companies.mjs` est réservé aux émulateurs. |
| P2 | **Exhaustivité et coût Spark.** Les limites différentes de lecture et les requêtes par compagnie peuvent produire des listes divergentes ou incomplètes. Mesurer le coût et vérifier la pagination avec plusieurs partenaires avant d’augmenter les limites. |

### Vérifications à reproduire lors d’une intervention autorisée

Sur émulateur, utiliser deux compagnies aux trajets communs et distincts, deux agences partageant un horaire, une compagnie inactive et une vitrine sans vente en ligne. Comparer accueil, résultats, vitrine directe, réservation, rechargement et sous-domaine. Contrôler les IDs de départ et compagnie jusqu’à la réservation. Reprendre les tests existants marketplaceData, marketplaceCountry, companyComparison, publicRoutes, companyDepartures, bookingSelection, publicCompany et commercialP0 avant d’envisager des changements.

**Périmètre de preuve.** Inspection du code et des tests existants, vérification du mode local et lectures publiques Staging uniquement. Aucun test avec réinitialisation, aucune écriture, migration ou réservation, aucun accès Production, aucun déploiement ni changement de la phase 1.3. Le seul fichier ajouté est ce rapport. Le parcours existant peut être conservé.
