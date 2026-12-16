import { changeHoldTotal } from "./onlineReservationHolds";
import { assertAndIncrementOperationInTransaction, loadOperationPlanSettings } from "@/core/subscription/operationQuota";
import {
  arrayUnion,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  type DocumentReference,
} from "firebase/firestore";
import { db } from "@/firebaseConfig";
import {
  buildStatutTransitionPayload,
  isValidOnlineTicketActivityLog,
  recordOnlineReservationCommercialActivityInTransaction,
} from "@/modules/agence/services/reservationStatutService";
import {
  activityLogDocIdOnline,
  activityLogRef,
} from "@/modules/compagnie/activity/activityLogsService";
import { dailyStatsTimezoneFromAgencyData } from "@/modules/agence/aggregates/dailyStats";
import {
  bookSeatsOnTripInstanceInTransaction,
  tripInstanceRef,
} from "./tripInstanceService";

type OperatorCommitParams = {
  reservationRef: DocumentReference;
  companyId: string;
  paymentId: string;
  uid: string;
  userRole: string;
};

const PENDING_ONLINE_STATUSES = new Set(["preuve_recue", "verification"]);

const SKIP_TRIP_INSTANCE_BOOKING_DEBUG = false;

function hasOwnField(data: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(data, key);
}

export async function commitOperatorValidatedOnlineReservation({
  reservationRef,
  companyId,
  paymentId,
  uid,
  userRole,
}: OperatorCommitParams): Promise<void> {
  let publicToken = "";

  const plans = await loadOperationPlanSettings();
  await runTransaction(db, async (tx) => {
    const paymentRef = doc(db, "companies", companyId, "payments", paymentId);
    const [reservationSnap, paymentSnap] = await Promise.all([
      tx.get(reservationRef),
      tx.get(paymentRef),
    ]);

    if (!reservationSnap.exists()) throw new Error("Réservation introuvable.");
    if (!paymentSnap.exists()) throw new Error("Paiement introuvable.");

    const reservation = reservationSnap.data() as Record<string, unknown>;
    const payment = paymentSnap.data() as Record<string, unknown>;

    const reservationCompanyId = String(reservation.companyId ?? "");
    const agencyId = String(reservation.agencyId ?? "").trim();
    const channel = String(reservation.paymentChannel ?? reservation.canal ?? "").toLowerCase();
    const status = String(reservation.status ?? "").toLowerCase();
    const statut = String(reservation.statut ?? "").toLowerCase();

    publicToken = String(reservation.publicToken ?? payment.publicToken ?? "").trim();

    if (!publicToken) {
      const publicPointerSnap = await tx.get(doc(db, "publicReservations", reservationRef.id));
      const publicPointer = publicPointerSnap.data() as Record<string, unknown> | undefined;
      publicToken = String(publicPointer?.token ?? publicPointer?.publicToken ?? "").trim();
    }

    if (reservationCompanyId !== companyId) {
      throw new Error("La réservation ne correspond pas à la compagnie du paiement.");
    }

    if (!agencyId) {
      throw new Error("La reservation online n'est rattachee a aucune agence.");
    }

    if (channel !== "online" && channel !== "en_ligne") {
      throw new Error("La réservation n'est pas une réservation online.");
    }

    if ((payment.status !== "pending" && payment.status !== "validated") || payment.channel !== "online" || payment.currency !== "XOF" ||
        paymentId !== reservationRef.id || payment.reservationId !== reservationRef.id ||
        payment.companyId !== companyId || payment.agencyId !== agencyId || payment.amount !== reservation.montant) {
      throw new Error("Paiement incompatible avec la réservation.");
    }

    const alreadyConfirmedWithSeatsCommitted =
      status === "confirme" && statut === "confirme" && reservation.seatsCommittedAt != null;

    if (payment.status !== (alreadyConfirmedWithSeatsCommitted ? "validated" : "pending")) {
      throw new Error("Paiement et réservation à rapprocher avant confirmation.");
    }
    if (!alreadyConfirmedWithSeatsCommitted && !PENDING_ONLINE_STATUSES.has(status) && !PENDING_ONLINE_STATUSES.has(statut)) {
      throw new Error(`Réservation non confirmable : status=${status}, statut=${statut}.`);
    }

    const seatHoldOnly = reservation.seatHoldOnly === true;
    const seatsAlreadyCommitted = reservation.seatsCommittedAt != null;

    const agencySnap = await tx.get(doc(db, "companies", companyId, "agences", agencyId));

    const onlineLogSnap = await tx.get(activityLogRef(companyId, activityLogDocIdOnline(reservationRef.id)));

    if (!alreadyConfirmedWithSeatsCommitted && (!seatHoldOnly || seatsAlreadyCommitted || !reservation.holdId)) {
      throw new Error("Rapprochement de la réservation historique requis.");
    }
    if (seatHoldOnly && !seatsAlreadyCommitted) {
      const tripInstanceId = String(reservation.tripInstanceId ?? "").trim();
      const heldSeats = Number(reservation.seatsHeld ?? 0) || 0;
      const seats = Math.max(
        0,
        heldSeats > 0 ? heldSeats : Number(reservation.seatsGo ?? 0) || 0
      );

      if (!tripInstanceId || seats <= 0) {
        throw new Error("Impossible de confirmer les sièges : trajet ou nombre de sièges manquant.");
      }

      const tiRef = tripInstanceRef(companyId, tripInstanceId);
      const tiSnap = await tx.get(tiRef);

      await assertAndIncrementOperationInTransaction(tx, doc(db, "companies", companyId),
        { kind: "online", agencyId, id: reservationRef.id }, plans);
      tx.update(paymentRef, { status: "validated", validatedBy: uid, validatedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      changeHoldTotal(tx, companyId, tripInstanceId, String(reservation.holdId), -seats);
      tx.delete(doc(db, "companies", companyId, "publicHolds", String(reservation.holdId)));
      console.log("[DEBUG_TRIP_INSTANCE_BOOKING_ATTEMPT]", {
        path: tiRef.path,
        seats,
        keys: ["reservedSeats", "remainingSeats", "passengerCount", "segments", "updatedAt"],
        skipped: SKIP_TRIP_INSTANCE_BOOKING_DEBUG,
      });

      if (SKIP_TRIP_INSTANCE_BOOKING_DEBUG) {
        console.warn("[DEBUG_SKIP_TRIP_INSTANCE_BOOKING]", {
          path: tiRef.path,
          seats,
        });
      } else {
        bookSeatsOnTripInstanceInTransaction(tx, tiRef, tiSnap, seats, {
          originStopOrder:
            reservation.originStopOrder != null ? Number(reservation.originStopOrder) : undefined,
          destinationStopOrder:
            reservation.destinationStopOrder != null
              ? Number(reservation.destinationStopOrder)
              : undefined,
          depart: String(reservation.depart ?? ""),
          arrivee: String(reservation.arrivee ?? ""),
        });
      }
    }

    const existingPayment =
      typeof reservation.payment === "object" && reservation.payment !== null
        ? (reservation.payment as Record<string, unknown>)
        : {};

    const existingReservation =
      typeof reservation.reservation === "object" && reservation.reservation !== null
        ? (reservation.reservation as Record<string, unknown>)
        : {};

    const currentBoardingStatus = String(reservation.boardingStatus ?? "").toLowerCase();
    const currentStatutEmbarquement = String(reservation.statutEmbarquement ?? "").toLowerCase();

    const alreadyBoardingProcessed =
      currentBoardingStatus === "boarded" ||
      currentBoardingStatus === "checked_in" ||
      currentStatutEmbarquement === "embarqué" ||
      currentStatutEmbarquement === "embarque" ||
      reservation.checkInTime != null ||
      reservation.controleurId != null;

    const boardingDefaultsPatch: Record<string, unknown> = {};

    if (!alreadyBoardingProcessed) {
      if (!hasOwnField(reservation, "boardingStatus")) {
        boardingDefaultsPatch.boardingStatus = "pending";
      }

      if (!hasOwnField(reservation, "statutEmbarquement")) {
        boardingDefaultsPatch.statutEmbarquement = "en_attente";
      }

      if (!hasOwnField(reservation, "checkInTime")) {
        boardingDefaultsPatch.checkInTime = null;
      }

      if (!hasOwnField(reservation, "controleurId")) {
        boardingDefaultsPatch.controleurId = null;
      }
    }

    const auditEntry = buildStatutTransitionPayload(
      PENDING_ONLINE_STATUSES.has(statut) ? statut : status,
      "confirme",
      { userId: uid, userRole }
    );

    const commercialActivityPatch = recordOnlineReservationCommercialActivityInTransaction({
      tx,
      reservationRef,
      data: reservation,
      agencyTimezone: dailyStatsTimezoneFromAgencyData(
        agencySnap.data() as { timezone?: string | null } | undefined
      ),
      activityLogAlreadyValid: isValidOnlineTicketActivityLog(
        onlineLogSnap.data() as Record<string, unknown> | undefined
      ),
    });

    if (alreadyConfirmedWithSeatsCommitted) {
      if (Object.keys(commercialActivityPatch).length > 0) {
        tx.update(reservationRef, {
          ...commercialActivityPatch,
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }

    const updatePayload = {
      status: "confirme",
      statut: "confirme",
      paymentStatus: "paid",
      payment: {
        ...existingPayment,
        status: "validated",
      },
      reservation: {
        ...existingReservation,
        status: "confirme",
      },
      ...boardingDefaultsPatch,
      ticketValidatedAt: serverTimestamp(),
      validatedBy: uid,
      auditLog: arrayUnion(auditEntry),
      seatHoldOnly: false,
      seatsHeld: 0,
      ...(!seatsAlreadyCommitted && { seatsCommittedAt: serverTimestamp() }),
      ...commercialActivityPatch,
      updatedAt: serverTimestamp(),
    };

    console.log("[DEBUG_RESERVATION_UPDATE_ATTEMPT]", {
      path: reservationRef.path,
      keys: Object.keys(updatePayload),
      status: updatePayload.status,
      statut: updatePayload.statut,
      paymentStatus: updatePayload.paymentStatus,
    });

    tx.update(reservationRef, updatePayload);
  });

  if (publicToken) {
    try {
      console.log("[PUBLIC SYNC TOKEN]", publicToken);
      console.log("[PUBLIC SYNC PATH]", `publicReservations/${publicToken}`);

      await setDoc(
        doc(db, "publicReservations", publicToken),
        {
          status: "confirme",
          statut: "confirme",
          paymentStatus: "paid",
          payment: {
            status: "validated",
          },
          ticketValidatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      console.log("[PUBLIC_SYNC_SUCCESS]", {
        path: `publicReservations/${publicToken}`,
      });
    } catch (error) {
      console.warn("[PUBLIC_SYNC_FAILED_NON_BLOCKING]", {
        path: `publicReservations/${publicToken}`,
        error,
      });
    }
  }
}
