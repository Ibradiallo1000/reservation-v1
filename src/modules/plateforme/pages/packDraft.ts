import { FIREBASE_PROJECTS, type EnvironmentSafetyResult } from "@/config/environmentSafety";

// Select the data source only. Firestore rules enforce platform admin access.
export function catalogEnabled(
  env: EnvironmentSafetyResult,
  mode = import.meta.env.MODE,
  stagingOptIn = import.meta.env.VITE_STAGING_PACK_CATALOG,
) {
  if (env.isProductionProject || env.environment === "production" || mode === "production") return false;
  if (env.transport === "emulators") {
    return env.isLocalHost && env.projectId === FIREBASE_PROJECTS.local;
  }
  return mode === "staging" && stagingOptIn === "true" &&
    env.transport === "cloud" && env.environment === "staging" &&
    env.projectId === FIREBASE_PROJECTS.staging;
}

export const support = { basic:"Basic", standard:"Standard", priority:"Prioritaire", premium:"Premium", enterprise:"Enterprise" };
export const features = {
  publicPage:"Vitrine publique et marketplace", onlineBooking:"Réservation en ligne", guichet:"Guichet",
  agencies:"Agences et personnel", departures:"Trajets et départs", boarding:"Embarquement",
  sessions:"Sessions de caisse", accounting:"Comptabilité opérationnelle", reports:"Rapports essentiels",
  finance:"Pilotage financier avancé", treasury:"Trésorerie consolidée", performance:"Analyse des performances",
  anomalies:"Détection des écarts et anomalies", advancedReports:"Rapports avancés"
};
export type Feature = keyof typeof features;
export const featureKeys = Object.keys(features) as Feature[];
export const amounts = {
  priceMonthly:"Prix mensuel (FCFA)", includedOperations:"Opérations par mois",
  overage:"Dépassement (FCFA / opération)", maxAgences:"Agences maximum (0 = illimité)",
  digitalFeePercent:"Commission digitale (%)", feeGuichet:"Guichet (FCFA / billet)",
  minimumMonthly:"Minimum mensuel (FCFA)"
};
export type Amount = keyof typeof amounts;
export type Pack = {
  name:string; description:string; supportLevel:string;
  features:Record<Feature,boolean>;
  isTrial:boolean; trialDurationDays:number|null;
} & Record<Amount,number|null>;

export function blankPack(model?: "standard"|"premium"): Pack {
  const premium = model === "premium";
  return {
    name:model ? (premium ? "Premium" : "Standard") : "", description:"",
    priceMonthly:model ? (premium ? 200000 : 100000) : null,
    includedOperations:null, overage:null, maxAgences:0, minimumMonthly:0,
    digitalFeePercent:2, feeGuichet:0, supportLevel:premium ? "priority" : "basic",
    features:{ publicPage:true,onlineBooking:true,guichet:true,agencies:true,departures:true,
      boarding:true,sessions:true,accounting:true,reports:true,finance:premium,treasury:premium,
      performance:premium,anomalies:premium,advancedReports:premium },
    isTrial:true, trialDurationDays:30
  };
}

export function validatePack(p:Pack): string | null {
  if (!p.name.trim() || p.name.length>100 || p.description.length>1000) return "Vérifiez le nom et la description.";
  if (!p.features || featureKeys.some(k=>typeof p.features[k]!=="boolean")) return "Fonctionnalités incomplètes.";
  if (p.features.onlineBooking && !p.features.publicPage) return "La réservation en ligne exige une page publique.";
  for (const key of Object.keys(amounts) as Amount[]) {
    const value=p[key];
    if ((key==="includedOperations" || key==="overage") && p.includedOperations===null && p.overage===null) continue;
    if (value===null || !Number.isFinite(value) || value<0 ||
        (key==="digitalFeePercent" ? value>100 : !Number.isSafeInteger(value)) ||
        (key==="includedOperations" && value===0)) return "Vérifiez le champ « "+amounts[key]+" ».";
  }
  if (!Object.prototype.hasOwnProperty.call(support,p.supportLevel)) return "Sélectionnez le niveau de support.";
  if (p.isTrial ? (!Number.isSafeInteger(p.trialDurationDays) || Number(p.trialDurationDays)<1) : p.trialDurationDays!==null)
    return "Vérifiez la durée de l’essai.";
  return null;
}

export type Revision = { id:string; packId:string; version:number; pack:Pack };
export type Head = { id:string; draft:Pack|null; publishedId:string|null; version:number; archived:boolean; sequence:number };

export function activeOffers(heads:Head[], versions:Revision[]) {
  return versions.filter(v=>heads.some(h=>!h.archived && h.id===v.packId && h.publishedId===v.id && h.version===v.version));
}

export function initialContract(v:Revision, trial:boolean) {
  if (validatePack(v.pack) || (trial && !v.pack.isTrial)) throw Error("Conditions du pack invalides.");
  return {planId:v.packId, versionId:v.id, planName:v.pack.name, snapshot:v.pack,
    status:trial ? "pending_activation" : "active", planType:trial ? "trial" : "paid",
    isFree:v.pack.priceMonthly===0};
}
