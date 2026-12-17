export const historySources = ["commercialPlanVersions", "commercialAddons", "commercialServices"] as const;
export type Source = typeof historySources[number];

export function historicalItem(id:string, data:Record<string, any>) {
  const terms=data.commercialTerms;
  const config=data.commercialConfiguration;
  const price=terms?.price;
  const modules=Array.isArray(data.moduleIds) ? data.moduleIds.filter((k:unknown)=>typeof k==="string") : [];
  return {
    id,
    name:typeof data.name==="string"?data.name:"Document historique",
    version:Number.isSafeInteger(data.version)?data.version:null,
    published:data.status==="published",
    amount:price?.explicitlyValidated===true && Number.isSafeInteger(price.amount) &&
      terms.currency==="XOF" && terms.billingCycle==="monthly" ? price.amount : null,
    trial:config?.trial?.enabled && Number.isSafeInteger(config.trial.durationDays)?config.trial.durationDays:null,
    modules,
  };
}
