/**
 * Offre publique : même logique que le guichet — créneaux issus des weeklyTrips sur la fenêtre
 * calendaire, enrichis par les tripInstances existantes (places, prix, annulation).
 * Les instances manquantes peuvent être créées à la réservation (getOrCreateTripInstanceForSlot).
 */

import { collection, getDocsFromServer, query, where, type DocumentData } from "firebase/firestore";
import { db } from "@/firebaseConfig";
import { buildTripInstanceId } from "./tripInstanceService";
import { normalizeSearchToken } from "@/modules/plateforme/public/marketplaceData";
import { fetchPendingOnlineHoldSeatsMap } from "./onlineReservationHolds";

/** Aligné guichet : 7 jours calendaires à partir d’aujourd’hui (inclus). */
export const PUBLIC_RESERVATION_SCHEDULE_DAYS = 7;

export function publicScheduleLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Prochains `dayCount` jours calendaires locaux (YYYY-MM-DD), en commençant aujourd’hui. */
export function getPublicScheduleDatesLocal(dayCount: number = PUBLIC_RESERVATION_SCHEDULE_DAYS): string[] {
  const today = new Date();
  const n = Math.max(1, Math.floor(dayCount));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(today);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i);
    out.push(publicScheduleLocalYmd(d));
  }
  return out;
}

export const PUBLIC_SCHEDULE_FALLBACK_TIMEZONE = "Africa/Bamako";

export function publicDepartureHasPassed(date: string, time: string, timeZone = PUBLIC_SCHEDULE_FALLBACK_TIMEZONE, now = new Date()): boolean {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
    const nowLocal = `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
    return `${date}T${time}` <= nowLocal;
  } catch {
    return `${date}T${time}` <= `${publicScheduleLocalYmd(now)}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
}

function active(data: DocumentData) {
  return (data.active == null || data.active === true) && (data.isActive == null || data.isActive === true) &&
    (data.disabled == null || data.disabled === false) &&
    !["inactive", "inactif", "disabled", "cancelled", "annule"].includes(normalizeSearchToken(String(data.status ?? "")));
}

function label(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function positive(value: unknown) {
  const n = typeof value === "string" && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

function timeOf(value: unknown) {
  const time = label(value);
  return /^([01]?\d|2[0-3]):[0-5]\d$/.test(time) ? time.padStart(5, "0") : "";
}

export function publicSeats(data: DocumentData): number {
  const cap = positive(data.capacity ?? data.seatCapacity ?? data.capacitySeats);
  if (!Number.isSafeInteger(cap) || cap <= 0) return 0;
  const reserved = data.reservedSeats;
  if (reserved != null && (!Number.isSafeInteger(reserved) || reserved < 0)) return 0;
  const left = data.remainingSeats ?? (reserved != null ? cap - reserved : 0);
  if (!Number.isSafeInteger(left) || left <= 0 || left > cap) return 0;
  let available = Math.min(left, cap - (reserved ?? 0));
  if (data.segments != null && !Array.isArray(data.segments)) return 0;
  for (const segment of data.segments ?? []) {
    if (!Number.isSafeInteger(segment?.remaining) || segment.remaining < 0 || segment.remaining > cap) return 0;
    available = Math.min(available, segment.remaining);
  }
  return Math.max(0, available);
}

function startAfterIndex(
  items: ValidTrip[],
  cursor: { date: string; time: string; id: string } | null
): number {
  if (!cursor) return 0;
  const idx = items.findIndex(
    (t) =>
      t.date > cursor.date ||
      (t.date === cursor.date &&
        (t.time > cursor.time || (t.time === cursor.time && t.id.localeCompare(cursor.id) > 0)))
  );
  return idx === -1 ? items.length : idx;
}

export interface ValidTrip {
  id: string;
  date: string;
  time: string;
  departure: string;
  arrival: string;
  price: number;
  remainingSeats: number;
  agencyId: string;
  /** Pour segments / bookSeats (aligné guichet). */
  routeId?: string;
  /** Document weeklyTrips source ; permet getOrCreate si l’instance n’existe pas encore. */
  weeklyTripId?: string;
  /** Capacité modèle (si pas d’instance). */
  seatCapacity?: number;
}

export interface BuildValidTripsParams {
  companyId: string;
  depNorm?: string;
  arrNorm?: string;
  date?: string;
  /** Conservé pour compatibilité des appelants ; non utilisé. */
  normalize?: (s: string) => string;
  limitCount?: number;
  /** Curseur pour charger la page suivante. */
  startAfterCursor?: { date: string; time: string; id: string } | null;
}

/**
 * Construit l’offre à partir des weeklyTrips (toutes les agences) + tripInstances, comme le guichet.
 * Si aucun weeklyTrip ne correspond au couple villes, repli sur les seules instances (comportement historique).
 */
export async function buildValidTripsFromWeeklyTrips(
  params: BuildValidTripsParams
): Promise<{
  validTrips: ValidTrip[];
  dates: string[];
  hasMore: boolean;
  nextCursor: { date: string; time: string; id: string } | null;
}> {
  const { companyId, date, depNorm, arrNorm, startAfterCursor = null, limitCount = Infinity } = params;
  const datesToRead = getPublicScheduleDatesLocal().filter(d => !date || d === date);
  if (!datesToRead.length || !companyId || companyId.includes("/")) {
    return { validTrips: [], dates: [], hasMore: false, nextCursor: null };
  }
  const [agencies, instances, holds] = await Promise.all([
    getDocsFromServer(collection(db, "companies", companyId, "agences")),
    getDocsFromServer(query(collection(db, "companies", companyId, "tripInstances"), where("date", "in", datesToRead))),
    fetchPendingOnlineHoldSeatsMap(companyId),
  ]);
  const matches = (data: DocumentData, agencyId: string) =>
    active(data) && (data.companyId == null || data.companyId === companyId) &&
    (data.agencyId == null || data.agencyId === agencyId);
  const slots = new Map<string, ValidTrip>();
  const blocked = new Set<string>();
  const templates = new Map<string, boolean>();
  const zones = new Map<string, string>();
  const cities = (data: DocumentData) => ({
    departure: label(data.departureCity ?? data.departure ?? data.depart),
    arrival: label(data.arrivalCity ?? data.arrival ?? data.arrivee),
  });
  await Promise.all(agencies.docs.map(async agency => {
    if (!matches(agency.data(), agency.id)) return;
    const zone = label(agency.data().timezone) || PUBLIC_SCHEDULE_FALLBACK_TIMEZONE;
    zones.set(agency.id, zone);
    const weekly = await getDocsFromServer(collection(agency.ref, "weeklyTrips"));
    for (const template of weekly.docs) {
      const data = template.data();
      const enabled = matches(data, agency.id);
      templates.set(agency.id + "/" + template.id, enabled);
      if (!enabled) continue;
      const price = positive(data.price ?? data.prix);
      const cap = positive(data.places ?? data.seats ?? data.seatCapacity ?? data.capacity ?? data.capacitySeats);
      for (const day of datesToRead) {
        const weekday = new Date(day + "T12:00:00Z").toLocaleDateString("fr-FR", {weekday:"long", timeZone:"UTC"});
        const times = data.horaires?.[weekday];
        if (!Array.isArray(times)) continue;
        for (const raw of times) {
          const time = timeOf(raw);
          if (!time || publicDepartureHasPassed(day, time, zone)) continue;
          const id = buildTripInstanceId(template.id, day, time);
          if (slots.has(id) && slots.get(id)?.agencyId !== agency.id) blocked.add(id);
          slots.set(id, { id, ...cities(data), date: day, time, agencyId: agency.id, weeklyTripId: template.id,
            seatCapacity: cap, remainingSeats: cap, routeId: label(data.routeId), price });
        }
      }
    }
  }));

  // An existing instance wins even when cancelled, full or malformed.
  // Some historical instances have no template ID. Suppress the matching
  // weekly slot even when that instance is full or cancelled.
  const routeKey = (agency: string, date: string, time: string, route: ReturnType<typeof cities>) =>
    JSON.stringify([agency, date, time, normalizeSearchToken(route.departure), normalizeSearchToken(route.arrival)]);
  const byRoute = new Map<string, string[]>();
  for (const [key, slot] of slots) {
    const k = routeKey(slot.agencyId, slot.date, slot.time, slot);
    byRoute.set(k, [...(byRoute.get(k) ?? []), key]);
  }
  const seen = new Set<string>();
  for (const instance of instances.docs) {
    const data = instance.data();
    const agencyId = label(data.agencyId);
    const time = timeOf(data.departureTime ?? data.time);
    const weeklyTripId = label(data.weeklyTripId);
    const key = weeklyTripId && time ? buildTripInstanceId(weeklyTripId, data.date, time) : instance.id;
    const model = slots.get(key);
    if (!weeklyTripId && !model) {
      for (const match of byRoute.get(routeKey(agencyId, data.date, time, cities(data))) ?? []) {
        if (!seen.has(match)) slots.delete(match);
      }
    }
    slots.delete(key);
    slots.delete(instance.id);
    if (seen.has(key)) blocked.add(key);
    seen.add(key);
    const zone = zones.get(agencyId);
    if (!zone || !matches(data, agencyId) || !time || publicDepartureHasPassed(data.date, time, zone) ||
        !["scheduled","SCHEDULED","boarding","BOARDING"].includes(data.status) ||
        templates.get(agencyId + "/" + weeklyTripId) === false ||
        (model && model.agencyId !== agencyId)) continue;
    const route = cities(data);
    const price = positive(data.price ?? data.prix);
    slots.set(key, { id: instance.id, ...route, date: data.date, time, agencyId, price,
      weeklyTripId, routeId: label(data.routeId), remainingSeats: publicSeats(data) });
  }
  const withSeats: ValidTrip[] = [];
  for (const [key, trip] of slots) {
    const from = normalizeSearchToken(trip.departure), to = normalizeSearchToken(trip.arrival);
    if (blocked.has(key) || !from || !to || from === to || !trip.price ||
        (depNorm != null && normalizeSearchToken(depNorm) !== from) ||
        (arrNorm != null && normalizeSearchToken(arrNorm) !== to)) continue;
    const held = holds.get(trip.id) ?? 0;
    const remainingSeats = trip.remainingSeats - held;
    if (Number.isSafeInteger(remainingSeats) && remainingSeats > 0) withSeats.push({ ...trip, remainingSeats });
  }
  withSeats.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));

  const from = startAfterIndex(withSeats, startAfterCursor);
  const page = withSeats.slice(from, from + limitCount);
  const hasMore = from + limitCount < withSeats.length;
  const last = page[page.length - 1];
  const nextCursor = hasMore && last
    ? { date: last.date, time: last.time, id: last.id }
    : null;

  const dates = [...new Set(page.map((t) => t.date))];

  if (import.meta.env?.DEV) {
    console.log("validTrips (weekly + instances):", page.length, "dates:", dates);
  }

  return { validTrips: page, dates, hasMore, nextCursor };
}
