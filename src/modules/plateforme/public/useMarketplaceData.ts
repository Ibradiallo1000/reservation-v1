import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocsFromServer, query, where } from "firebase/firestore";
import { db } from "@/firebaseConfig";
import { getSupportedCountry, isSupportedCountryCode, type SupportedCountryCode } from "@/config/supportedCountries";
import { deriveMarketplaceCountries, derivePopularRoutes, derivePublicCities, filterMarketplaceByCountry, filterPublicCompanies, type PublicPartnerCompany, type PublicTripRecord } from "./marketplaceData";

import { buildValidTripsFromWeeklyTrips, type ValidTrip } from "@/modules/compagnie/tripInstances/publicValidTripsService";

export async function loadMarketplaceOffers(date?: string, country?: string) {
  const snapshot = await getDocsFromServer(query(collection(db, "publicCompanies"),
    where("publicPageEnabled", "==", true), where("status", "==", "actif"), where("onlineBookingEnabled", "==", true)));
  const raw: Record<string, unknown>[] = snapshot.docs.map(d => ({ ...d.data(), id: d.id }));
  const partners = filterPublicCompanies(raw, [], raw.length).filter(c =>
    (!country || c.countryCode === country) && raw.filter(r => r.slug === c.slug).length === 1);
  const trips: (ValidTrip & { companyId: string })[] = [];
  const results = await Promise.allSettled(partners.map(async ({ companyId }) => {
    const { validTrips } = await buildValidTripsFromWeeklyTrips({companyId, date});
    for (const trip of validTrips) trips.push({ ...trip, companyId });
  }));
  const failed = results.filter(result => result.status === "rejected").length;
  if (failed && failed === partners.length) throw new Error("Schedule unavailable");
  const companies = filterPublicCompanies(raw, trips, raw.length).filter(c => c.tripCount > 0);
  return { companies, trips, partial: failed > 0 };
}

const COUNTRY_STORAGE_KEY = "teliya.marketplace.countryCode";

export function useMarketplaceData(initialCountry?: string | null) {
  const [allTrips, setAllTrips] = useState<PublicTripRecord[]>([]);
  const [allCompanies, setAllCompanies] = useState<PublicPartnerCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selectedCountryCode, setSelectedCountryCodeState] = useState<SupportedCountryCode | null>(() => {
    try {
      const stored = initialCountry ?? localStorage.getItem(COUNTRY_STORAGE_KEY);
      return isSupportedCountryCode(stored) ? stored.toUpperCase() as SupportedCountryCode : null;
    } catch { return null; }
  });
  const retry = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(false);
      try {
        const { companies, trips, partial } = await loadMarketplaceOffers();
        if (partial) throw new Error("Incomplete public schedule");
        if (!cancelled) {
          setAllTrips(trips);
          setAllCompanies(companies);
          setLoading(false);
        }
      } catch {
        if (!cancelled) { setAllTrips([]); setAllCompanies([]); setLoading(false); setError(true); }
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [revision]);

  const countryCodes = useMemo(() => deriveMarketplaceCountries(allCompanies), [allCompanies]);
  const effectiveCountryCode = selectedCountryCode && countryCodes.includes(selectedCountryCode) ? selectedCountryCode : null;
  const filtered = useMemo(() => filterMarketplaceByCountry(allCompanies, allTrips, effectiveCountryCode), [allCompanies, allTrips, effectiveCountryCode]);
  const publicCities = useMemo(() => derivePublicCities(filtered.trips), [filtered.trips]);

  const setSelectedCountryCode = useCallback((code: SupportedCountryCode | null) => {
    setSelectedCountryCodeState(code);
    try {
      if (code) localStorage.setItem(COUNTRY_STORAGE_KEY, code);
      else localStorage.removeItem(COUNTRY_STORAGE_KEY);
    } catch { /* Storage may be disabled; filtering still works for this session. */ }
  }, []);

  return {
    cities: { data: publicCities, loading, error },
    routes: { data: derivePopularRoutes(filtered.trips), loading, error },
    companies: { data: filtered.companies, loading, error },
    countries: countryCodes.map(getSupportedCountry),
    selectedCountryCode: effectiveCountryCode,
    setSelectedCountryCode,
    diagnostics: { companiesLoaded: allCompanies.length, eligiblePartners: filtered.companies.length, activeTrips: filtered.trips.length, publicCities: publicCities.length },
    retry,
  };
}
