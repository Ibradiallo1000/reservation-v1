import { doc, increment, serverTimestamp, writeBatch, type DocumentReference, type DocumentData, type SetOptions, getDocFromServer, collection, getDocsFromServer, query, where } from "firebase/firestore";
import { db } from "@/firebaseConfig";

// Only the opaque hold, trip instance, quantity and deadline are public.
// Reading from the server avoids advertising seats from an obsolete offline cache.
export async function fetchPendingOnlineHoldSeatsMap(companyId: string): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const snap = await getDocsFromServer(query(collection(db, "companies", companyId, "publicHolds"),
    where("expiresAt", ">", Date.now())));
  for (const row of snap.docs) {
    const { tripInstanceId, seats } = row.data();
    map.set(tripInstanceId, (map.get(tripInstanceId) ?? 0) + seats);
  }
  return map;
}

export function changeHoldTotal(writer: {
  set(ref: DocumentReference, data: DocumentData, options: SetOptions): unknown;
}, companyId: string,
  tripId: string, key: string, delta: number) {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new Error("Retenue invalide.");
  writer.set(doc(db, "companies", companyId, "holdTotals", tripId),
    { seats: increment(delta), lastHold: key, updatedAt: serverTimestamp() }, { merge: true });
}

// No scheduler required. Only release expired holds for the selected departure.
// If another browser wins, re-read the exact hold before ignoring a conflict.
export async function releaseExpiredHolds(companyId: string, tripId: string) {
  const rows = await getDocsFromServer(query(collection(db, "companies", companyId, "publicHolds"),
    where("tripInstanceId", "==", tripId)));
  for (const row of rows.docs) {
    const { expiresAt, seats } = row.data();
    if (expiresAt > Date.now()) continue;
    const batch = writeBatch(db);
    changeHoldTotal(batch, companyId, tripId, row.id, -seats);
    batch.delete(row.ref);
    try {
      await batch.commit();
    } catch (error) {
      if ((await getDocFromServer(row.ref)).exists()) throw error;
    }
  }
}
