# Phase 1.2 — Stabilisation fonctionnelle

> **Suivi du 15 décembre 2026.** Le diagnostic ci-dessous décrit la version 1.2. Dans le candidat suivant, trois demandes impayées consomment zéro opération. Une confirmation rejouée consomme une opération. Les limites restantes et les preuves de la reprise figurent dans le [plan de recette](../release/PLAN-VALIDATION-STAGING-PRODUCTION.md#reprise-locale-du-15-décembre-2026). Le rapport de clôture 1.3 d’origine reste introuvable.

14 décembre 2026 · `refactor/commercial-v2-restoration` · Travaux locaux sur la base de la phase 1.1.

**NO-GO pour la phase 2.** La recherche fonctionne sur le jeu fictif. Trois réservations distinctes consomment trois opérations avant paiement. Après une confirmation et son rejeu, une seule place est engagée et le compteur reste à trois. Les tests de documents et transactions ne couvrent pas toutes les étapes des interfaces, des services et de la comptabilité.

## Projections historiques

`scripts/project-public-companies.mjs` réutilise la liste positive de `src/shared/publicCompany.ts`. Le document public garde l’ID Firestore source. Le contrôle compare la totalité du contenu filtré, détecte les alias d’ID incohérents, les slugs absents ou concurrents, les domaines dupliqués, les statuts inconnus, les logos non reconnus et les vues orphelines. Une anomalie bloque le lot. La transaction relit source et cible avant remplacement de la vue. Une interruption impose de relancer la simulation. Le contrôle des collisions exige un inventaire stable pendant le lot.

Le programme utilise exclusivement le projet fictif local et le profil de test `platform`. La commande sans argument simule. Seul `--apply-emulator` permet d’écrire sur cet émulateur. Aucun mode distant. Le test crée une ancienne compagnie fictive contenant notamment plan, commission, abonnement et prix imbriqué. La projection attendue exclut ces éléments. Une création, zéro écriture au deuxième passage, modification du logo, désactivation et blocage sur collision sont vérifiés. Les champs libres restent à contrôler humainement. Les règles limitent les clés de premier niveau, sans garantir le sens des textes ni tous les contenus imbriqués soumis directement par un éditeur autorisé.

Dans `AdminCompagnieAjouterPage.tsx`, la compagnie reste en `pending_setup` jusqu’au lot atomique qui fixe son statut et publie la vue. L’invitation demeure séparée. Après interruption, rapprocher compagnie, invitation et projection avant reprise. Les éditions utilisent `updatePublishedCompany`. Les tests rejouent les écritures par lot au SDK. `RouteResolver.tsx` exige désormais le statut actif et la publication explicite, avec le type déclaré dans `src/types/companyTypes.ts`. Une vitrine désactivée sort des résultats. Sa projection reste techniquement lisible et doit toujours rester publique par nature.

## Recherche, réservation et limites du stock

La requête globale `collectionGroup("tripInstances")` est refusée sur émulateur. Elle pouvait viser des chemins hors des collections autorisées. `useCompanyComparison.ts` charge les instances datées sous chaque compagnie publiée et active. Une lecture défaillante reste signalée. Aucun accès global ajouté. Coût à mesurer sous Spark, jusqu’à 100 compagnies et 300 instances par compagnie, plus 500 horaires hebdomadaires.

Chrome isolé, émulateurs confirmés, accès externes bloqués. Sur le jeu Bamako–Kayes du 14 décembre, accueil et résultats sans avertissement, une compagnie, logo de 48 px, vitrine /p11-test, départ à 12 h, 2 000 FCFA et dix places. Le formulaire atteint le paiement. Aucun moyen configuré sur cette fixture. La suite au SDK utilise une réservation fictive distincte.

Le scénario SDK crée la demande, refuse la validation anonyme, enregistre une preuve fictive, valide le paiement par l’opérateur, confirme la réservation et les sièges puis publie un billet confirmé lisible. Le rejeu conserve neuf places. Un achat de onze places est refusé. Dans `firestore.rules`, le rôle opérateur digital seul ne permet plus la modification des places d’une autre compagnie. Le refus intercompagnies et la confirmation légitime sont testés. Le rendu final du billet, son QR et la chaîne complète de `onlinePaymentOperatorService.ts` ne sont pas démontrés.

Le verrou technique protège le même ID et le dernier crédit concurrent. Deux ID différents restent deux opérations admissibles. Les deux demandes non réglées ne constituent aucune recette. Le compteur historique les inclut. `onlineReservationHolds.ts` ne peut soustraire les retenues privées au visiteur, car la lecture globale des réservations est refusée. Le contrôle par demande ne garantit donc pas la capacité cumulée des retenues. Ne pas rendre les réservations lisibles. Une décision métier préalable est nécessaire sur le moment du décompte, l’expiration des retenues et la réconciliation des paiements. Aucun changement du quota ou du tarif effectué.

## Guichet et courrier

| Parcours | Écritures autorisées et vérifications sur émulateur | Limites |
|---|---|---|
| Guichet | Poste actif, vente payée, verrou de vente, paiement en attente puis validé, lecture de la réservation, clôture et validation agence. Compteur de 3 à 4. Réutilisation du verrou et session inconnue refusées. La suite agencySessionAccountantValidation contrôle aussi compte, remise et journal sur une fixture séparée. | Impression du billet, exécution intégrale de guichetReservationService et rapprochement du même billet avec le journal à vérifier. |
| Courrier | Session en attente puis active, création, paiement origine de 500 XOF, transit, arrivée, mise à disposition et remise. Autre compagnie refusée. Clôture puis transaction du comptable avec solde de 0 à 500 et pièce comptaEncaissements. Deuxième remise rejetée par la garde transactionnelle. Compteur de 4 à 5. | La garde du client ne prouve pas une interdiction universelle par les règles. Les transitions logistiques restent largement accessibles au sein du tenant. Statistiques, journal complet, validation siège et cas hors ligne à rejouer. |

## Invitations et reprise

Le format courant associe ID et jeton, courriel vérifié, companyId, rôle imposé et createdAt serveur. Les rôles company_ceo et admin_compagnie exigent la provenance plateforme. Les liens ID distinct du jeton, les alias compagnieId seuls, les rôles en liste et les dossiers sans date ou provenance sont à isoler. Les sept jours provisoires sont plafonnés par les règles depuis createdAt, même sans expiresAt. Une échéance explicite plus courte prévaut.

Le test Auth couvre le retour après vérification sans profil, le mauvais courriel, la substitution de rôle ou compagnie, l’absence de provenance valide, le jeton divergent, l’expiration, l’annulation, la révocation par la plateforme et la consommation unique. Pour renouveler, contrôler le destinataire et l’absence de profil concurrent, révoquer l’ancien document en attente, vérifier sa non-consommabilité puis créer une invitation neuve via `createInvitationDoc` avec un autre jeton. En cas d’interruption, rechercher une invitation active avant de recommencer. Aucun renvoi automatique ni réactivation d’un jeton consommé.

## Protection complémentaire Spark

[Firebase App Check](https://firebase.google.com/docs/app-check) protège Firestore avec une attestation client. Le [fournisseur Web reCAPTCHA](https://firebase.google.com/docs/app-check/web/recaptcha-provider) peut fonctionner sans fonction serveur obligatoire, dans les limites gratuites applicables. Vérifier quotas et coûts avant activation. Sur une future intervention autorisée, enregistrer les domaines Staging, observer les métriques des navigateurs et PWA puis décider de l’application stricte. Aucune activation ici. Un client attesté peut répéter des demandes. Les limites locales par navigateur sont contournables. Conserver les reçus uniques, les contrôles serveur et la distinction entre demande, paiement validé et opération comptabilisée.

## Reproduction et décision

| Contrôle exécuté | Résultat |
|---|---|
| Règles Firestore et Auth | 11/11 suites, 34 refus de la matrice initiale étendue, Auth code 0. Nouvelle exécution isolée de commercialP0 réussie. |
| Simulation autonome après synchronisation fictive | 2 sources, 0 changement, 0 conflit, 0 écriture. Code 0. |
| Vitest avec configuration fictive | 25/25 ciblés et 40/40 complémentaires. Exécution globale `npm run test:unit -- --no-cache src` réussie, 123 tests découverts dans 25 fichiers. Les sélections se recoupent. |
| Compilation | `npm run typecheck` et `npm run build:staging` terminés avec le code 0. |
| Git | `git diff --check` réussi avec avertissements LF/CRLF. MarketplaceHomePage.tsx préexistant laissé intact. Aucun ajout à l’index, commit ou push. |

Utiliser Node 22.24, Java 21 et une instance jetable Auth 127.0.0.1:9099 et Firestore 127.0.0.1:8080 sur `demo-teliya-local`. Les suites réinitialisent ces données fictives. Pour la simulation autonome, exécuter commercialP0 en dernier afin de disposer du profil plateforme.

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
node scripts/run-firestore-rules-tests.mjs
node tests/firestore/commercialPhase1.auth.cjs
node tests/firestore/commercialP0.rules.test.cjs
node scripts/project-public-companies.mjs
```

Les ajouts se trouvent dans `tests/firestore/commercialP0.rules.test.cjs` et `commercialPhase1.auth.cjs`. Les assertions testent des écritures représentatives avec le SDK. Les tests de refus peuvent aussi rencontrer le plafond d’expressions des règles. Les contrôles positifs sont indispensables.

**Intervention Staging future, sous autorisation séparée.** Sauvegarder les sources privées, contrôler le manifeste et les champs libres, préparer un outil distant distinct, vérifier les index et le budget de lecture, puis rapprocher les projections avant toute bascule. Tester des profils réels autorisés et des moyens de paiement de test. Aucun accès Production, déploiement, transfert de données, changement tarifaire ni migration distante pendant cette phase.

**Conditions de clôture.** Démontrer la résistance aux demandes non payées répétées, le stock temporaire concurrent, les parcours applicatifs complets avec billets et rapprochement comptable, ainsi que l’innocuité des contenus historiques. La phase 2 reste suspendue.
