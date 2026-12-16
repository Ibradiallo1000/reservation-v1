import { updatePublishedCompany } from "@/shared/publicCompany";
// src/pages/AdminModifierCompagniePage.tsx
import React, { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/firebaseConfig";
import { Button } from "@/shared/ui/button";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";
import { PageLoadingState, PageOfflineState } from "@/shared/ui/PageStates";
import { getSupportedCountry, resolveCompanyCountryCode, SUPPORTED_COUNTRIES, type SupportedCountryCode } from "@/config/supportedCountries";

// Secondary app (pour envoyer le reset sans toucher la session courante)
import { getApp, initializeApp, deleteApp, FirebaseApp } from "firebase/app";
import { getAuth, sendPasswordResetEmail } from "firebase/auth";

type Company = {
  nom: string;
  slug?: string;
  email?: string;
  telephone?: string;
  pays?: string;
  countryCode?: SupportedCountryCode;
  status?: "actif" | "inactif";
};

type AdminUser = {
  uid: string;
  displayName?: string;
  email: string;
  phone?: string;
  role: string;
  companyId: string;
};

function slugify(input: string) {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

const AdminModifierCompagniePage: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  // Champs compagnie
  const [nom, setNom] = useState("");
  const [slug, setSlug] = useState("");
  const [email, setEmail] = useState("");
  const [telephone, setTelephone] = useState("");
  const [pays, setPays] = useState("");
  const [countryCode, setCountryCode] = useState<SupportedCountryCode | "">("");
  const [status, setStatus] = useState<"actif" | "inactif">("actif");

  // Admin principal (affichage + reset password)
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [adminFullName, setAdminFullName] = useState("");
  const [adminPhone, setAdminPhone] = useState("");
  const [resetSending, setResetSending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const canSave = useMemo(() => {
    return nom.trim().length >= 2 && slug.trim().length >= 2 && Boolean(countryCode) && !saving;
  }, [nom, slug, countryCode, saving]);

  useEffect(() => {
    (async () => {
      try {
        if (!id) return;

        // Compagnie
        const snap = await getDoc(doc(db, "companies", id));
        if (snap.exists()) {
          const d = (snap.data() || {}) as Company;
          setNom(d.nom || "");
          setSlug(d.slug || "");
          setEmail(d.email || "");
          setTelephone(d.telephone || "");
          const resolvedCountryCode = resolveCompanyCountryCode(d);
          setCountryCode(resolvedCountryCode ?? "");
          setPays(resolvedCountryCode ? getSupportedCountry(resolvedCountryCode).name : (d.pays || ""));
          setStatus(d.status === "inactif" ? "inactif" : "actif");
        }

        // Admin principal (users: role=admin_compagnie & companyId=id)
        const q = query(
          collection(db, "users"),
          where("companyId", "==", id),
          where("role", "==", "admin_compagnie"),
          limit(1)
        );
        const us = await getDocs(q);
        if (!us.empty) {
          const u = { uid: us.docs[0].id, ...us.docs[0].data() } as AdminUser;
          setAdmin(u);
          setAdminFullName(u.displayName || "");
          setAdminPhone(u.phone || "");
        } else {
          setAdmin(null);
        }
      } catch (err) {
        console.error(err);
        setMessage("Erreur lors du chargement.");
      } finally {
        setLoading(false);
      }
    })();
  }, [id, reloadKey]);

  // garder un slug propre si l’utilisateur ne le force pas
  useEffect(() => {
    if (!nom) return;
    setSlug((prev) => {
      const auto = slugify(nom);
      if (!prev || prev === slugify(prev)) return auto;
      return prev;
    });
  }, [nom]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !canSave) return;
    setSaving(true);
    setMessage("");
    try {
      // Compagnie
      await updatePublishedCompany(doc(db, "companies", id), {
        nom: nom.trim(),
        slug: slug.trim(),
        email: email.trim() || null,
        telephone: telephone.trim() || null,
        countryCode,
        pays: pays.trim() || null,
        status,
        updatedAt: serverTimestamp(),
      });

      // Admin (FireStore uniquement : nom + téléphone)
      if (admin) {
        await updateDoc(doc(db, "users", admin.uid), {
          displayName: adminFullName.trim() || null,
          phone: adminPhone.trim() || null,
          updatedAt: serverTimestamp(),
        });
      }

      setMessage("✅ Modifications enregistrées.");
      setTimeout(() => navigate("/admin/compagnies"), 900);
    } catch (err) {
      console.error(err);
      setMessage("❌ Erreur lors de l’enregistrement.");
    } finally {
      setSaving(false);
    }
  }

  // Envoi / renvoi du lien de réinitialisation de mot de passe à l’admin
  async function handleSendAdminReset() {
    if (!admin?.email) {
      setMessage("Email admin introuvable.");
      return;
    }
    setResetSending(true);
    setMessage("");

    let secondary: FirebaseApp | null = null;
    try {
      const primary = getApp();
      secondary = initializeApp(primary.options, "admin-modifier-secondary");
      const auth2 = getAuth(secondary);

      await sendPasswordResetEmail(auth2, admin.email);
      setMessage(`✉️ Lien de réinitialisation envoyé à ${admin.email}.`);
    } catch (err) {
      console.error(err);
      setMessage("❌ Échec de l’envoi du lien de réinitialisation.");
    } finally {
      setResetSending(false);
      if (secondary) await deleteApp(secondary);
    }
  }

  if (loading) {
    return <PageLoadingState />;
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {!isOnline && (
        <div className="mb-4">
          <PageOfflineState message="Connexion instable: certaines opérations peuvent échouer." />
        </div>
      )}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-orange-700 dark:text-orange-400">Modifier la compagnie</h1>
        <button
          className="px-3 py-2 rounded bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600 text-gray-700 dark:text-slate-200"
          onClick={() => navigate("/admin/compagnies")}
        >
          ← Retour
        </button>
      </div>

      {message && (
        <div className="mb-4 text-sm text-blue-800 dark:text-blue-200 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded p-3 flex items-center justify-between gap-3">
          <span>{message}</span>
          {message.includes("Erreur") && (
            <button
              type="button"
              onClick={() => setReloadKey((v) => v + 1)}
              className="px-2 py-1 text-xs rounded border border-blue-300 hover:bg-blue-100"
            >
              Réessayer
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="grid md:grid-cols-2 gap-5">
        {/* Bloc compagnie */}
        <section className="bg-white border rounded-xl p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-orange-700 mb-3">Infos compagnie</h2>

          <label className="block mb-3">
            <span className="text-sm text-gray-700">Nom *</span>
            <input
              className="mt-1 w-full border rounded px-3 py-2"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              required
            />
          </label>

          <label className="block mb-3">
            <span className="text-sm text-gray-700">Slug *</span>
            <input
              className="mt-1 w-full border rounded px-3 py-2"
              value={slug}
              onChange={(e) => setSlug(slugify(e.target.value))}
              required
            />
          </label>

          <label className="block mb-3">
            <span className="text-sm text-gray-700">Email</span>
            <input
              className="mt-1 w-full border rounded px-3 py-2"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="block mb-3">
            <span className="text-sm text-gray-700">Téléphone</span>
            <input
              className="mt-1 w-full border rounded px-3 py-2"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
            />
          </label>

          <label className="block mb-3">
            <span className="text-sm text-gray-700">Pays</span>
            <select
              className="mt-1 w-full border rounded px-3 py-2"
              value={countryCode}
              onChange={(e) => {
                const code = e.target.value as SupportedCountryCode | "";
                setCountryCode(code);
                setPays(code ? getSupportedCountry(code).name : "");
              }}
              required
            >
              <option value="">— Sélectionner un pays —</option>
              {SUPPORTED_COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.name} ({country.code})</option>)}
            </select>
            <span className="mt-1 block text-xs text-amber-700">Changer le pays ne migre ni les agences, ni les villes, trajets, devises, fuseaux ou moyens de paiement. Vérifiez ces données séparément.</span>
          </label>

          <label className="block">
            <span className="text-sm text-gray-700">Statut</span>
            <select
              className="mt-1 w-full border rounded px-3 py-2"
              value={status}
              onChange={(e) => setStatus(e.target.value === "inactif" ? "inactif" : "actif")}
            >
              <option value="actif">Actif</option>
              <option value="inactif">Inactif</option>
            </select>
          </label>
        </section>

        {/* Bloc admin principal */}
        <section className="bg-white border rounded-xl p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-orange-700 mb-3">Admin principal</h2>

          {admin ? (
            <>
              <label className="block mb-3">
                <span className="text-sm text-gray-700">Nom complet</span>
                <input
                  className="mt-1 w-full border rounded px-3 py-2"
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                />
              </label>

              <label className="block mb-3">
                <span className="text-sm text-gray-700">Téléphone</span>
                <input
                  className="mt-1 w-full border rounded px-3 py-2"
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                />
              </label>

              <label className="block mb-4">
                <span className="text-sm text-gray-700">Email (lecture seule)</span>
                <input
                  className="mt-1 w-full border rounded px-3 py-2 bg-gray-100"
                  value={admin.email}
                  readOnly
                />
                <p className="text-xs text-gray-500 mt-1">
                  Pour changer l’email, passer par la console Firebase (ou une Cloud Function d’admin).
                </p>
              </label>

              <Button
                type="button"
                onClick={handleSendAdminReset}
                disabled={resetSending}
                variant="primary"
              >
                {resetSending ? "Envoi en cours…" : "Envoyer le lien de réinitialisation"}
              </Button>
            </>
          ) : (
            <p className="text-sm text-gray-600">
              Aucun admin principal trouvé pour cette compagnie.
            </p>
          )}
        </section>

        <div className="md:col-span-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate("/admin/compagnies")}
            className="px-4 py-2 rounded bg-gray-100 hover:bg-gray-200"
          >
            Annuler
          </button>
          <Button
            type="submit"
            disabled={!canSave}
            variant="primary"
          >
            {saving ? "Enregistrement…" : "Sauvegarder"}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default AdminModifierCompagniePage;
