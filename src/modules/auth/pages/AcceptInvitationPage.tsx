/**
 * AcceptInvitationPage — Spark-compatible invitation activation.
 *
 * Flow:
 *   1. Admin creates company → invitation doc with `token` is written to Firestore.
 *   2. Admin copies the activation link and shares it manually.
 *   3. CEO opens `/accept-invitation/:token`.
 *   4. This page reads `invitations/:token` directly.
 *   5. CEO sets a password.
 *   6. Create or resume the account and verify email ownership.
 *   7. Commit the profile and invitation acceptance together.
 *   8. CEO enters the company workspace after the atomic commit.
 *
 * No Cloud Function required. Works on Firebase Spark plan.
 */

import { useEffect, useId, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  doc,
  getDocFromServer,
  writeBatch,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  type User,
} from "firebase/auth";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { getDefaultRouteForRole } from "@/authorization/defaultRoute";
import { matchesInvitation, verifiedRecipient } from "./invitationIdentity";
import { auth, db, environmentInfo } from "@/firebaseConfig";
import { useOnlineStatus } from "@/shared/hooks/useOnlineStatus";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface InvitationData {
  id: string;
  email: string;
  role: string;
  activateTrial?: boolean;
  fullName?: string;
  companyId?: string;
  agencyId?: string;
  status: "pending" | "accepted";
  token: string;
}

/** Normalize invitation role to canonical role before writing user document. */
function normalizeInvitationRole(role: string, agencyId?: string): string {
  if (role === "company_ceo") return "admin_compagnie";
  if (role === "comptable" && agencyId) return "agency_accountant";
  if (role === "comptable") return "company_accountant";
  return role;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

function PasswordField({ label, value, onChange, existing = false }: {
  label: string; value: string; onChange: (value: string) => void; existing?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const Icon = visible ? EyeOff : Eye;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label} <span className="text-red-500">*</span>
      </label>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} value={value}
          autoComplete={existing ? "current-password" : "new-password"}
          onChange={e => onChange(e.target.value)} minLength={6} required
          className="w-full border border-gray-300 rounded-lg pl-3 pr-12 py-3 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20" />
        <button type="button" aria-controls={id}
          aria-label={(visible ? "Masquer" : "Afficher") + (label === "Mot de passe" ? " le mot de passe" : " la confirmation")}
          onMouseDown={event => event.preventDefault()} onClick={() => setVisible(show => !show)}
          className="absolute right-0 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center text-slate-500 rounded-lg focus-visible:ring-2 focus-visible:ring-orange-400">
          <Icon size={20} aria-hidden />
        </button>
      </div>
    </div>
  );
}

const AcceptInvitationPage = () => {
  const isOnline = useOnlineStatus();
  const { invitationId: token } = useParams<{ invitationId: string }>();
  const navigate = useNavigate();

  const [invitation, setInvitation] = useState<InvitationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const localAuth = environmentInfo.transport === "emulators";
  const [existing, setExisting] = useState(false);
  const [waitingUid, setWaitingUid] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [paused, setPaused] = useState(false);
  const busy = useRef(false);
  const finished = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Form fields
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");

  /* ── Load invitation by token ── */
  useEffect(() => {
    if (!token) {
      setError("Lien d'invitation invalide.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        await auth.authStateReady();
        const directRef = doc(db, "invitations", token);
        const docSnap = await getDocFromServer(directRef);
        if (cancelled) return;

        if (!docSnap.exists()) {
          setError("Invitation introuvable. Le lien est peut-être expiré ou invalide.");
          return;
        }

        const data = docSnap.data();

        const inv: InvitationData = {
          id: docSnap.id,
          email: data.email || "",
          activateTrial: data.activateTrial === true,
          role: data.role || "",
          fullName: data.fullName,
          companyId: data.companyId,
          agencyId: data.agencyId,
          status: data.status,
          token: data.token,
        };

        if (!matchesInvitation(inv, data, Date.now())) {
          setError("Invitation expirée, révoquée ou déjà utilisée.");
          return;
        }
        setInvitation(inv);
        const session = auth.currentUser;
        if (session && session.email === inv.email) {
          setWaitingUid(session.uid);
        }
        if (inv.fullName) setDisplayName(inv.fullName);
      } catch (err) {
        if (cancelled) return;
        setError("Erreur lors du chargement de l'invitation.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token, reloadKey]);

  async function ensureLive(inv: InvitationData) {
    const snap = await getDocFromServer(doc(db, "invitations", inv.id));
    if (!snap.exists() || !matchesInvitation(inv, snap.data(), Date.now())) {
      throw new Error("invitation-invalid");
    }
  }

  function showFailure(cause: unknown) {
    const code = (cause as {code?: string})?.code;
    if (code === "auth/too-many-requests") {
      setError("Trop de tentatives. Patientez avant de réessayer.");
    } else if (code === "auth/weak-password") {
      setError("Choisissez un mot de passe plus robuste.");
    } else if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
      setError("Connexion impossible. Vérifiez le mot de passe du compte invité.");
    } else if (code === "permission-denied" || (cause instanceof Error && cause.message === "invitation-invalid")) {
      setError("Activation refusée. Vérifiez que cette invitation est encore valide et destinée à votre compte.");
    } else if (code === "auth/user-disabled" || code === "auth/user-token-expired" || code === "auth/invalid-user-token") {
      setWaitingUid(null);
      setExisting(true);
      setError("Session expirée. Reconnectez-vous avec votre mot de passe.");
    } else {
      setError("Impossible de poursuivre pour le moment. Vérifiez votre connexion et réessayez.");
    }
  }

  async function sendVerification(user: User, inv: InvitationData) {
    await ensureLive(inv);
    if (auth.currentUser?.uid !== user.uid || user.email !== inv.email) throw new Error("invitation-invalid");
    await sendEmailVerification(user);
    setCooldown(60);
    setMessage(localAuth ? "Lien généré dans l’émulateur." : "Envoi du message demandé à Firebase.");
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invitation || busy.current) return;
    if (!existing && password !== confirmPassword) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    if (!displayName.trim()) {
      setError("Le nom complet est requis.");
      return;
    }
    busy.current = true;
    setSubmitting(true);
    setError(null);
    setMessage("");
    try {
      await ensureLive(invitation);
      let created = false;
      let user: User;
      if (existing) {
        user = (await signInWithEmailAndPassword(auth, invitation.email, password)).user;
      } else {
        try {
          user = (await createUserWithEmailAndPassword(auth, invitation.email, password)).user;
          created = true;
        } catch (cause) {
          if ((cause as {code?: string}).code !== "auth/email-already-in-use") throw cause;
          setExisting(true);
          user = (await signInWithEmailAndPassword(auth, invitation.email, password)).user;
        }
      }
      setPassword("");
      setConfirmPassword("");
      if (user.email !== invitation.email || user.uid !== auth.currentUser?.uid) throw new Error("invitation-invalid");
      setWaitingUid(user.uid);
      if (created && !user.emailVerified) await sendVerification(user, invitation);
    } catch (cause) {
      showFailure(cause);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  async function checkVerification(action: "auto" | "check" | "resend") {
    if (!invitation || !waitingUid || busy.current || finished.current) return;
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || firebaseUser.uid !== waitingUid || firebaseUser.email !== invitation.email) {
      setWaitingUid(null);
      setExisting(true);
      setError("La session a changé. Reconnectez-vous avec le compte invité.");
      return;
    }
    busy.current = true;
    if (action !== "auto") {
      setSubmitting(true);
      setError(null);
      setMessage("");
      setPaused(false);
    }
    try {
      await firebaseUser.reload();
      if (!mounted.current || auth.currentUser?.uid !== waitingUid) return;
      if (!firebaseUser.emailVerified) {
        if (action === "resend" && cooldown === 0) await sendVerification(firebaseUser, invitation);
        if (action === "check") setMessage("Adresse encore en attente de vérification.");
        return;
      }
      setSubmitting(true);
      const { claims } = await firebaseUser.getIdTokenResult(true);
      if (!verifiedRecipient(invitation, waitingUid, auth.currentUser, claims)) throw new Error("invitation-invalid");
      await ensureLive(invitation);
      const profileRef = doc(db, "users", firebaseUser.uid);
      if ((await getDocFromServer(profileRef)).exists()) {
        setPaused(true);
        setError("Ce compte possède déjà un profil. Contactez votre administrateur.");
        return;
      }
      if (!mounted.current || !verifiedRecipient(invitation, waitingUid, auth.currentUser, claims)) return;
      const canonicalRole = normalizeInvitationRole(
        invitation.role,
        invitation.agencyId
      );

      // 3. Create user document in Firestore (format attendu: agencyId, companyId, createdAt, email, invitationId, lastLogin, nom, role, uid)
      const nom = displayName.trim() || invitation.email || "";
      const userPayload = {
        uid: firebaseUser.uid,
        email: invitation.email,
        nom,
        role: canonicalRole,
        companyId: invitation.companyId || "",
        agencyId: invitation.agencyId || "",
        createdAt: serverTimestamp(),
        lastLogin: serverTimestamp(),
        invitationId: invitation.id,
      };
      const batch = writeBatch(db);
      batch.set(profileRef, userPayload);
      batch.update(doc(db, "invitations", invitation.id), {
        status: "accepted",
        acceptedAt: serverTimestamp(),
        uid: firebaseUser.uid,
      });
      if (invitation.activateTrial && invitation.role === "company_ceo" && invitation.companyId) {
        batch.update(doc(db, "companies", invitation.companyId), {
          subscriptionStatus: "trial",
          "subscription.status": "trial",
          "subscription.currentPeriodStart": serverTimestamp(),
        });
      }
      await batch.commit();

      // 5. Sync invitation pending in agency subcollection (ManagerTeamPage flow)
      if (invitation.companyId && invitation.agencyId) {
        const agencyUserRef = doc(
          db,
          "companies",
          invitation.companyId,
          "agences",
          invitation.agencyId,
          "users",
          invitation.id
        );
        try {
          await updateDoc(agencyUserRef, {
            invitationPending: false,
            invitationAccepted: true,
            active: true,
            uid: firebaseUser.uid,
          });
        } catch {
          // Doc may not exist (AgencePersonnelPage flow); ignore
        }
      }

      finished.current = true;
      if (invitation.role === "company_ceo" && invitation.companyId) {
        const destination = getDefaultRouteForRole("admin_compagnie", {companyId: invitation.companyId});
        if (destination.status === "ok" && auth.currentUser?.uid === firebaseUser.uid) {
          // Rehydrate AuthContext from the committed profile, not the pre-activation listener.
          window.location.replace(destination.route);
          return;
        }
      }
      await signOut(auth);
      setSuccess(true);
    } catch (cause) {
      setPaused(true);
      showFailure(cause);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(n => Math.max(0, n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!waitingUid || !invitation || paused || submitting || success) return;
    const check = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void checkVerification("auto");
    };
    const first = window.setTimeout(check, 100);
    const timer = window.setInterval(check, 10000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waitingUid, invitation, paused, submitting, success]);

  /* ── Render: Loading ── */
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500">Chargement de l'invitation…</p>
        </div>
      </div>
    );
  }

  /* ── Render: Error (no invitation) ── */
  if (error && !invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="bg-white border border-red-200 rounded-xl p-8 max-w-md w-full text-center">
          <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Invitation invalide</h2>
          <p className="text-sm text-red-600 mb-4">{error}</p>
          {!isOnline && (
            <p className="text-xs text-amber-700 mb-4">
              Connexion indisponible. Vérifiez le réseau puis réessayez.
            </p>
          )}
          <div className="flex items-center justify-center gap-2 mb-3">
            <button
              onClick={() => setReloadKey((v) => v + 1)}
              className="text-sm px-3 py-1.5 border rounded-lg hover:bg-gray-50"
            >
              Réessayer
            </button>
          </div>
          <button
            onClick={() => navigate("/login")}
            className="text-sm text-orange-600 hover:underline"
          >
            Aller à la page de connexion
          </button>
        </div>
      </div>
    );
  }

  /* ── Render: Success ── */
  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="bg-white border border-green-200 rounded-xl p-8 max-w-md w-full text-center">
          <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Compte créé avec succès !</h2>
          <p className="text-sm text-gray-600 mb-6">
            Votre compte a été activé. Vous pouvez maintenant vous connecter avec votre email et mot de passe.
          </p>
          <button
            onClick={() => navigate("/login")}
            className="w-full bg-orange-600 text-white py-2.5 rounded-lg font-medium hover:bg-orange-700 transition"
          >
            Se connecter
          </button>
        </div>
      </div>
    );
  }

  if (!invitation) return null;

  if (waitingUid) return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-8">
      <section className="w-full max-w-md space-y-4 rounded-xl border bg-white p-6 text-sm text-slate-700 shadow-sm">
        <MailCheck className="mx-auto text-orange-600" size={36} aria-hidden />
        <h1 className="text-center text-xl font-bold text-slate-900">Vérifiez votre adresse email</h1>
        <p className="break-all text-center font-medium">{invitation.email}</p>
        <p>{localAuth
          ? "En local, aucun email réel n’est envoyé. Ouvrez le lien de vérification de Firebase Authentication Emulator dans un autre onglet."
          : "Ouvrez le lien de vérification reçu par email dans un autre onglet. Pensez à vérifier les courriers indésirables."}</p>
        <p>Gardez cette page ouverte. À votre retour, l’activation se terminera automatiquement si votre session est toujours valide.</p>
        {invitation.activateTrial && <p>L’essai commencera après l’activation de votre profil dirigeant.</p>}
        {message && <p role="status">{message}</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button type="button" disabled={submitting} onClick={() => void checkVerification("check")}
          className="w-full rounded-lg bg-orange-600 py-3 font-medium text-white disabled:opacity-60">
          {submitting ? "Vérification…" : "J’ai vérifié mon adresse"}
        </button>
        <button type="button" disabled={submitting || cooldown > 0} onClick={() => void checkVerification("resend")}
          className="w-full rounded-lg border px-3 py-3 font-medium disabled:opacity-60">
          {localAuth ? "Générer un nouveau lien" : "Renvoyer l’email"}{cooldown > 0 && " (" + cooldown + " s)"}
        </button>
      </section>
    </main>
  );

  /* ── Render: Form ── */
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white p-8 rounded-xl shadow-sm border w-full max-w-md space-y-5"
      >
        {!isOnline && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
            <p className="text-xs text-amber-800">
              Connexion instable: la création de compte peut échouer.
            </p>
          </div>
        )}
        <div className="text-center">
          <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-orange-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Activer votre compte</h1>
          <p className="text-sm text-gray-500 mt-1">
            {existing ? "Saisissez le mot de passe de votre compte pour reprendre l’activation." : "Choisissez un mot de passe de 6 caractères minimum."}
          </p>
        </div>

        {/* Email (read-only) */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
          <input
            value={invitation.email}
            disabled
            className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-gray-50 text-gray-600 text-sm"
          />
        </div>

        {/* Full name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Nom complet <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
            placeholder="Votre nom complet"
            required
          />
        </div>

        <PasswordField key={String(existing)} label="Mot de passe" existing={existing} value={password} onChange={setPassword} />
        {!existing && <PasswordField label="Confirmer le mot de passe" value={confirmPassword} onChange={setConfirmPassword} />}
        <button type="button" disabled={submitting} className="text-sm font-medium text-orange-700 hover:underline"
          onClick={() => { setExisting(!existing); setPassword(""); setConfirmPassword(""); setError(null); }}>
          {existing ? "Créer un nouveau compte" : "J’ai déjà un compte"}
        </button>

        {/* Role info */}
        <div className="rounded-lg bg-orange-50 border border-orange-200 px-4 py-3">
          <p className="text-xs text-orange-800">
            <strong>Rôle attribué :</strong>{" "}
            {invitation.role === "company_ceo" ? "Administrateur Compagnie (CEO)" : invitation.role}
          </p>
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3">
            <p className="text-sm text-red-700">{error}</p>

          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-orange-600 text-white py-2.5 rounded-lg font-medium hover:bg-orange-700 transition disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Connexion…
            </span>
          ) : (
            existing ? "Reprendre l’activation" : "Créer mon compte"
          )}
        </button>
      </form>
    </div>
  );
};

export default AcceptInvitationPage;
