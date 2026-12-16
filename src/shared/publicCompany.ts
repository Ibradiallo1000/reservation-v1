import { doc, writeBatch, type DocumentData, type DocumentReference } from "firebase/firestore";

// Keep in sync with publicCompanies in firestore.rules. Do not spread a private
// document here, including inside presentation maps from legacy records.
const scalarFields = [
  "nom", "name", "code", "slug", "customDomain", "status", "publicPageEnabled",
  "onlineBookingEnabled", "countryCode", "pays", "country", "countryName", "devise",
  "currency", "deviseSymbol", "logoUrl", "banniereUrl", "faviconUrl", "accroche",
  "instructionRecherche", "couleurPrimaire", "couleurSecondaire", "couleurAccent",
  "couleurTertiaire", "primaryColor", "secondaryColor", "themeStyle", "templateId",
  "description", "descriptionCourte", "adresse", "telephone", "telephonePrincipal",
  "emailVitrine", "mentionsLegales", "conditionsUtilisation", "politiqueConfidentialite",
  "politiqueCookies",
];

function pick(data: DocumentData, fields: string[]) {
  return Object.fromEntries(fields
    .filter(key => data[key] === null || ["string", "boolean", "number"].includes(typeof data[key]))
    .map(key => [key, data[key]]));
}

export function publicCompanyFields(data: DocumentData): DocumentData {
  const view = pick(data, scalarFields);
  for (const key of ["imagesSlider", "services"]) {
    if (Array.isArray(data[key])) view[key] = data[key].filter((v: unknown) => typeof v === "string");
  }
  if (data.about) view.about = pick(data.about, [
    "description", "descriptionEn", "yearsExperience", "destinationsCount", "satisfactionRate", "support24h",
  ]);
  if (data.socialMedia) view.socialMedia = pick(data.socialMedia, [
    "facebook", "instagram", "twitter", "linkedin", "youtube", "tiktok", "whatsapp",
  ]);
  if (data.footerConfig) {
    view.footerConfig = pick(data.footerConfig, ["showSocialMedia"]);
    if (Array.isArray(data.footerConfig.customLinks)) {
      view.footerConfig.customLinks = data.footerConfig.customLinks
        .filter(Boolean).map((link: DocumentData) => pick(link, ["label", "url", "external"]));
    }
  }
  return view;
}

/** Update an already published storefront together with its private source. */
export function updatePublishedCompany(ref: DocumentReference, patch: DocumentData, merge = false) {
  const batch = writeBatch(ref.firestore);
  const view = doc(ref.firestore, "publicCompanies", ref.id);
  const fields = publicCompanyFields(patch);
  if (merge) {
    batch.set(ref, patch, { merge: true });
    batch.set(view, fields, { merge: true });
  } else {
    batch.update(ref, patch);
    if (Object.keys(fields).length) batch.update(view, fields);
  }
  return batch.commit();
}
