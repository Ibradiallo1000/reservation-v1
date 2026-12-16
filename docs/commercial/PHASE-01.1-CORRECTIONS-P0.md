# Phase 1.1 — Corrections P0

> [Suivi 1.2 du 14 décembre](PHASE-01.2-STABILISATION-FONCTIONNELLE.md) — La requête par compagnie résout l’avertissement. Projections historiques, confirmation des places, remises et révocation testées localement. Les limites sur les demandes anonymes et les parcours complets maintiennent le NO-GO.

14 décembre 2026 · `refactor/commercial-v2-restoration` · Base `4bbb15d6` avec les travaux locaux de [phase 1](PHASE-01-SECURITE-INVENTAIRE.md).

**NO-GO pour la phase 2.** Les trois corrections passent les scénarios locaux décrits ci-dessous. Une bascule immédiate rendrait invisibles les compagnies dépourvues de projection et pourrait bloquer leurs éditions. La disponibilité complète et les parcours historiques restent à valider.

## Confidentialité et inventaire des lecteurs

Le document racine mélangeait vitrine et conditions commerciales. Dans `firestore.rules`, la lecture de `companies/{id}` exige désormais l’appartenance à la compagnie ou le statut plateforme. Les membres restent lecteurs du document entier. Les sous-collections conservent leurs chemins et leurs autorisations propres.

La recherche textuelle et l’examen des appels Firestore dans `src` distinguent les consommateurs suivants.

| Usage | Fichiers et décision |
|---|---|
| Résolution et catalogue | `lib/tenantResolver.ts`, `modules/plateforme/components/PartnersSection.tsx`, `public/useMarketplaceData.ts`, `public/useCompanyComparison.ts` utilisent `publicCompanies/{id}`. |
| Vitrine et voyageurs | Sous `modules/compagnie/public`, `router/RouteResolver.tsx` change la clé de cache, `utils/loadPublicCompanyInfo.ts` et les pages ClientMesBilletsPage, ClientMesReservationsPage, ConditionsPage, ConfidentialitePage, CookiesPage, MentionsPage, PaymentMethodPage, PublicCompanyPage et ReservationClientPage lisent la projection. Le voyageur ne lit plus le quota ni les offres de montée en gamme. |
| Lecteurs internes conservés | AuthContext, useCapabilities, useCompanyPlan, useOperationQuotaStatus, operationQuota, operationUsage, guichet, reçus, historique, comptabilité, garage, paramètres, tableaux de bord, finances, statistiques, administration plateforme et utilitaires de migration. Les requêtes multi-compagnies doivent être réservées à la plateforme. Inventaire statique, sans exécution exhaustive des écrans. |
| Publication | Sous `modules/plateforme/pages`, AdminCompagnieAjouterPage, AdminModifierCompagniePage et AdminCompanyPlan. Sous `modules/compagnie/components/parametres`, ParametresVitrine, ParametresLegauxPage, ParametresReseauxPage et ParametresServices. Fichiers TSX. |

La liste exhaustive figure dans `src/shared/publicCompany.ts` et dans le bloc `publicCompanies` des règles. Elle couvre identité, domaine, visibilité, pays, devise, présentation, contacts publics et mentions légales. Le sérialiseur filtre les scalaires, les chaînes de services et d’images et les sous-champs de about, socialMedia et footerConfig. Les règles bornent les clés de premier niveau. Vérifier les contenus imbriqués avant publication, le filtrage client seul ne garantit pas leur innocuité. Aucun contrat, compteur ou plan à copier. Seule la plateforme initialise la vue. Les modifications du dirigeant sont limitées aux champs de présentation contrôlés contre le document après écriture.

Les éditions synchronisées utilisent un lot. À la création, compagnie, invitation et publication restent séquentielles. Une interruption peut laisser une compagnie non publiée. Avant toute bascule, préparer hors ligne un inventaire par ID des vues manquantes, champs anciens, slugs et domaines en conflit. Tester sur copies synthétiques la génération, la reprise idempotente et la comparaison des vues avec les sources. Prévoir sauvegarde, validation par compagnie et restauration des vues avant toute migration autorisée séparément. Aucun repli anonyme vers les documents privés.

## Intégrité des opérations

Les incréments indépendants permettaient de consommer un quota sans opération. Les règles lient désormais le compteur, une preuve `operationProof` (type, agence, ID), un reçu immuable `companies/{id}/operationReceipts/{operationId}` et la création métier dans la même écriture atomique. Les contrôles avant écriture et `getAfter()` imposent la nouveauté, la cohérence des chemins et la progression mensuelle selon le temps serveur UTC. Le plafond existant reste applicable. Les anciens appels isolés de remise à zéro ou d’incrément ne sont plus admissibles.

- `src/modules/compagnie/public/pages/ReservationClientPage.tsx` écrit sans lecture du contrat. Un nouvel essai avec le même ID et un compteur à un ne peut réussir que si les règles autorisent cette initialisation. Vérifications du trajet, horaire, places, état, échéance et montant, avec comparaison au tarif positif disponible.
- `src/core/subscription/operationQuota.ts`, `src/modules/agence/services/guichetReservationService.ts` et `src/modules/logistics/services/createShipment.ts` rattachent les preuves aux transactions. Le guichet exige session et verrou correspondants. Le courrier contrôle acteur et agence.

Sur Spark, un même ID ne peut compter deux fois dans la compagnie. Des ID distincts peuvent toutefois représenter la même intention humaine. Une réservation anonyme admissible ne prouve pas un paiement. La création publique d’instances de trajet et le risque de consommation abusive par nouvelles demandes doivent encore être examinés. Tester aussi les anciennes périodes et les ventes complètes avec écritures comptables annexes avant clôture.

## Activation du dirigeant

L’ancien rattachement par courriel dans `src/contexts/AuthContext.tsx` a été retiré. `src/shared/invitations/createInvitationDoc.ts` fixe une validité de **sept jours**, choix local à valider, et marque les invitations dirigeant émises par la plateforme. Les anciennes invitations dépourvues de preuve d’émission ou de validité nécessitent contrôle et, si nécessaire, réémission autorisée.

`src/modules/auth/pages/AcceptInvitationPage.tsx` permet la connexion à un compte existant sans profil. La vérification du courriel puis le renouvellement du jeton précèdent l’acceptation. Les règles exigent identité vérifiée, destinataire, invitation en attente valide, profil absent, UID, rôle, compagnie et agence imposés. Profil et consommation sont vérifiés réciproquement dans un lot Firestore. La création Auth et la synchronisation annexe d’agence restent hors de ce lot. Vérifier en navigateur la reprise après interruption et les anciens formats avant diffusion.

## Preuves locales

Émulateurs Auth et Firestore sur 127.0.0.1, ports 9099 et 8080, projet fictif `demo-teliya-local`. Données synthétiques. Aucun accès Production, aucune écriture distante, migration, publication Firebase ou modification tarifaire. Aucune Function requise.

| Vérification | Résultat |
|---|---|
| `scripts/run-firestore-rules-tests.mjs` | 11/11, dont les 10 suites historiques adaptées. Dans `tests/firestore/commercialPhase1.rules.test.cjs`, 34 refus, dont 32 initiaux et deux incréments isolés. Visiteur, agent, dirigeant, autre compagnie et plateforme. |
| `tests/firestore/commercialP0.rules.test.cjs` | Lecture privée interdite, projection, liste, slug, logo, horaires, trajets, réservation, guichet et courrier. Refus des incohérences, remise à zéro, rejeu et accès croisés. Deux tentatives sur le même ID donnent un succès, deux ID distincts donnent deux succès, une dernière unité disponible donne un seul succès. |
| `tests/firestore/invitations.rules.test.cjs` et `commercialPhase1.auth.cjs` | Ancienne acceptation isolée refusée. Acceptation atomique vérifiée réussie. Mauvaise identité, expiration, rôle ou compagnie imposés contournés, profil préexistant et rejeu refusés. Script Auth terminé avec code 0. |
| Chrome local connecté aux émulateurs | Recherche Bamako–Kayes du 14/12/2026, une compagnie, départ à 12 h, 2 000 FCFA. Logos chargés, vitrine /p11-test, 10 places, formulaire soumis, écran de paiement atteint. Une réservation en attente et compteur +1. Aucun paiement exécuté. |
| Vitest | 25/25 ciblés sur six fichiers. 40/40 complémentaires sur huit fichiers couvrant marketplace, comparaison, projection (`src/shared/publicCompany.test.ts`), routes, départs, sélection et fondations publiques. |
| `npm run typecheck`, `npm run build:staging`, `git diff --check` | Réussis. Avertissement de fins de ligne sur le travail indépendant MarketplaceHomePage.tsx, laissé intact. |

## Conditions de clôture

Le navigateur a signalé une disponibilité partielle malgré le résultat issu des horaires hebdomadaires. Isoler les requêtes de groupe tripInstances et reservations et vérifier le stock réel sur plusieurs agences sans élargir les lectures. Rejouer les parcours complets guichet, courrier, invitations et compagnies historiques avec et sans projection, y compris les échecs intermédiaires. Valider le traitement des demandes anonymes distinctes et le contenu imbriqué publié. Tant que ces preuves manquent, conserver le **NO-GO** et ne pas engager la phase 2.
