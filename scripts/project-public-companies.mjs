// Node 22.18+. Local emulator only. Never use ambient Firebase credentials.
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { publicCompanyFields } from "../src/shared/publicCompany.ts";

// Use the same SDK instance as the CommonJS rules test fixtures.
const require = createRequire(import.meta.url);
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const { collection, doc, getDocs, runTransaction } = require("firebase/firestore");

export async function projectCompanies(db, apply = false) {
  const sources = await getDocs(collection(db, "companies"));
  const views = await getDocs(collection(db, "publicCompanies"));
  const pending = [];
  const conflicts = [];
  const slugs = new Set();
  const domains = new Set();
  const existing = new Map(views.docs.map(d => [d.id, d.data()]));
  for (const source of sources.docs) {
    const data = source.data();
    const view = publicCompanyFields(data);
    const slug = String(view.slug ?? "").trim().toLowerCase();
    const domain = String(view.customDomain ?? "").trim().toLowerCase();
    if (!slug || slug !== data.slug || slugs.has(slug) || (domain && domains.has(domain))
      || [data.id, data.companyId, data.compagnieId].some(id => id != null && id !== source.id)
      || !["actif", "inactif"].includes(view.status) || typeof view.publicPageEnabled !== "boolean"
      || !(view.nom || view.name) || (data.logo && !view.logoUrl)
      || (data.logoUrl != null && typeof view.logoUrl !== "string")) conflicts.push(source.id);
    slugs.add(slug);
    if (domain) domains.add(domain);
    if (!isDeepStrictEqual(existing.get(source.id), view)) pending.push(source);
    existing.delete(source.id);
  }
  conflicts.push(...existing.keys());
  const report = { total: sources.size, changes: pending.map(d => d.id), conflicts, written: 0 };
  if (!apply || conflicts.length) return report;
  for (const source of pending) {
    await runTransaction(db, async tx => {
      const current = await tx.get(source.ref);
      const target = doc(db, "publicCompanies", source.id);
      const previous = await tx.get(target);
      if (!current.exists() || !isDeepStrictEqual(publicCompanyFields(current.data()), publicCompanyFields(source.data()))
        || !isDeepStrictEqual(previous.data(), views.docs.find(v => v.id === source.id)?.data())) {
        throw new Error("Projection changed during review: " + source.id);
      }
      tx.set(target, publicCompanyFields(current.data()));
    });
    report.written++;
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--apply-emulator")) throw new Error("Unknown argument");
  const env = await initializeTestEnvironment({ projectId: "demo-teliya-local",
    firestore: { host: "127.0.0.1", port: 8080 } });
  try {
    const result = await projectCompanies(env.authenticatedContext("platform").firestore(), args.length === 1);
    console.log(JSON.stringify(result));
    if (result.conflicts.length) process.exitCode = 2;
  } finally { await env.cleanup(); }
}
