import { useEffect, useState, type FormEvent } from "react";
import { doc, getDocFromServer } from "firebase/firestore";
import { useNavigate } from "react-router-dom";
import { auth, db, environmentInfo } from "@/firebaseConfig";
import { invitationPath } from "./invitationPath";

export function ResumeActivation({ uid, onBack }: { uid: string; onBack: () => void }) {
  const navigate = useNavigate();
  const [verified, setVerified] = useState(auth.currentUser?.emailVerified === true);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    async function check() {
      const current = auth.currentUser;
      if (current?.uid !== uid || stopped) return;
      try {
        await current.reload();
        if (!stopped && auth.currentUser?.uid === uid) setVerified(current.emailVerified);
      } catch {
        if (!stopped) setProblem("Impossible d’actualiser la session. Réessayez la connexion.");
      }
    }
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      window.removeEventListener("focus", check);
    };
  }, [uid]);

  async function resume(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const path = invitationPath(String(new FormData(event.currentTarget).get("invitation")), window.location.origin);
    if (!path) {
      setProblem("Utilisez le lien d’invitation Teliya de cet environnement, pas le lien de vérification Firebase.");
      return;
    }
    const current = auth.currentUser;
    if (current?.uid !== uid || !current.email) {
      setProblem("Votre session a changé. Reconnectez-vous avec le compte invité.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await current.reload();
      const snap = await getDocFromServer(doc(db, "invitations", path.split("/")[2]));
      if (!snap.exists() || snap.get("email") !== current.email || snap.get("status") !== "pending" ||
          auth.currentUser?.uid !== uid) {
        setProblem("Cette invitation n’est plus disponible pour votre compte.");
        return;
      }
      // The invitation page revalidates the identity and performs the single atomic acceptance.
      navigate(path, { replace: true });
    } catch {
      setProblem("Invitation inaccessible. Vérifiez votre connexion, le lien et le compte utilisé.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 text-sm text-slate-700">
    <h2 className="text-lg font-semibold">Activation à terminer</h2>
    <p role="status" className="text-amber-900">{verified
      ? "Adresse vérifiée. Votre profil reste à activer. Le lien de vérification Firebase n’est plus nécessaire."
      : "Adresse non vérifiée. Reprenez votre invitation pour terminer la vérification."}</p>
    {!verified && environmentInfo.transport === "emulators" &&
      <p>En local, le lien de vérification est généré par l’émulateur Auth. Aucun email réel n’est envoyé.</p>}
    <form onSubmit={resume} className="space-y-3">
      <label className="block font-medium" htmlFor="resume-invitation">Lien d’invitation Teliya</label>
      <input id="resume-invitation" name="invitation" autoComplete="off" required
        className="w-full rounded-lg border px-3 py-2.5" placeholder="…/accept-invitation/…" />
      {problem && <p role="alert" className="text-red-700">{problem}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-orange-600 py-3 font-medium text-white disabled:opacity-60">
        {busy ? "Vérification…" : "Reprendre l’activation"}
      </button>
    </form>
    <button type="button" disabled={busy} className="font-medium text-orange-700 underline" onClick={onBack}>
      Retour à la connexion
    </button>
  </section>;
}
