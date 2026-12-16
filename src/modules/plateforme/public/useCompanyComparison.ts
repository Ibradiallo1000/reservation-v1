import { useEffect, useState } from "react";
import { loadMarketplaceOffers } from "./useMarketplaceData";
import { aggregateCompanyComparisons, ComparisonCriteria, CompanyComparisonResult } from "./companyComparison";

export async function compareMarketplace(criteria: ComparisonCriteria) {
  const offers = await loadMarketplaceOffers(criteria.date, criteria.country);
  const results = aggregateCompanyComparisons({
    criteria, weeklyTrips: [],
    companies: offers.companies.map(c => ({ ...c, id: c.companyId, active: true, published: true })),
    instances: offers.trips,
  });
  return { results, partial: offers.partial };
}

export function useCompanyComparison(criteria: ComparisonCriteria, enabled: boolean) {
  const [state, setState] = useState<{ loading: boolean; error: boolean; partial: boolean; results: CompanyComparisonResult[] }>({ loading: enabled, error: false, partial: false, results: [] });
  useEffect(() => {
    if (!enabled) { setState({ loading: false, error: false, partial: false, results: [] }); return; }
    let cancelled = false;
    const load = async () => {
      setState({ loading: true, error: false, partial: false, results: [] });
      try {
        const {results, partial} = await compareMarketplace(criteria);
        if (!cancelled) setState({ loading: false, error: false, partial, results });
      } catch { if (!cancelled) setState({ loading: false, error: true, partial: false, results: [] }); }
    };
    void load();
    return () => { cancelled = true; };
  }, [criteria, enabled]);
  return state;
}
