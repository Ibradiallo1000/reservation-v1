export function contractTerms(subscription:unknown) {
  const sub=subscription as {versionId?:string; snapshot?:{
    name:string;priceMonthly:number;includedOperations:number|null;overage:number|null
  }}|undefined;
  if(!sub?.versionId) return undefined;
  const pack=sub.snapshot;
  const amount=(n:unknown)=>typeof n==="number" && Number.isSafeInteger(n) && n>=0;
  if(!pack || typeof pack.name!=="string" || !amount(pack.priceMonthly) ||
    !(pack.includedOperations===null && pack.overage===null ||
      amount(pack.includedOperations) && pack.includedOperations>0 && amount(pack.overage))) return null;
  return {name:pack.name,price:pack.priceMonthly,includedOperations:pack.includedOperations??0,
    overage:pack.overage??0,unlimited:pack.includedOperations===null};
}
