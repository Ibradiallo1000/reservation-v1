// src/contexts/AuthContext.tsx
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import {
  onIdTokenChanged,
  signOut,
  setPersistence,
  browserLocalPersistence,
  User as FirebaseUser,
} from "firebase/auth";
import {
  doc,
  getDoc,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { auth, db } from "@/firebaseConfig";
import { Role, permissionsByRole } from "@/roles-permissions";
import { Company } from "@/types/companyTypes";
import { CustomUser } from "@/types/auth";
import { resolveAgencyTimezone } from "@/shared/date/dateUtilsTz";
import { normalizeRole as normalizeCanonicalRole } from "@/authorization/roles";
import { getDefaultRouteForRole } from "@/authorization/defaultRoute";

/* =========================
   Types
========================= */
interface AuthContextType {
  user: CustomUser | null;
  loading: boolean;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  companyId: string | null;
  company: Company | null;
  isPlatformAdmin: boolean;
  isLoggingOut: boolean;
}

export const AuthContext = createContext<AuthContextType>(null as any);

/* =========================
   Utils
========================= */
const normalizeRole = (r?: string): Role => {
  return normalizeCanonicalRole(r) ?? "unauthenticated";
};

const toDate = (v: any): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (v instanceof Timestamp) return v.toDate();
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

/* =========================
   Fonction de redirection par rôle (EXPORTÉE)
========================= */
const asArray = (x: unknown) => (Array.isArray(x) ? x : [x].filter(Boolean));
export const landingTargetForRoles = (roles: unknown): string => {
  const rolesArray = asArray(roles).map(normalizeCanonicalRole).filter(Boolean);
  const role = rolesArray[0];
  if (!role) return "/login";
  const result = getDefaultRouteForRole(role, {});
  if (result.status === "ok") return result.route;

  return "/role-landing";
};

/* =========================
   Provider
========================= */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<CustomUser | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const subscribedRef = useRef(false);

  // Invitation activation is explicit and atomic in AcceptInvitationPage.
  /* =========================
     Charger utilisateur
  ========================= */
  const fetchUserDoc = useCallback(
    async (firebaseUser: FirebaseUser) => {
      if (isLoggingOut) return;

      const userRef = doc(db, "users", firebaseUser.uid);
      const snap = await getDoc(userRef);
      if (auth.currentUser?.uid !== firebaseUser.uid) return;

      if (!snap.exists()) {
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email || "",
          role: "unauthenticated",
          companyId: "",
          nom: "",
        } as CustomUser);
        setCompany(null);
        return;
      }

      const data: any = snap.data();
      // Legacy: resolve "comptable" from Firestore before normalization (until migration runs)
      let rawRole = data.role;
      const resolvedRole =
        rawRole === "comptable" && data.agencyId
          ? "agency_accountant"
          : rawRole === "comptable"
            ? "company_accountant"
            : rawRole;
      // Migrate chef_garage → responsable_logistique (once; then use new role)
      if (resolvedRole === "chef_garage") {
        try {
          await updateDoc(userRef, { role: "responsable_logistique" });
        } catch (_) {
          /* non-blocking */
        }
      }
      const role = normalizeRole(resolvedRole === "chef_garage" ? "responsable_logistique" : resolvedRole);

      const permissions = Array.from(
        new Set([
          ...(data.permissions || []),
          ...(permissionsByRole[role] || []),
        ])
      );

      const resolvedCompanyId =
        data.companyId || (data.compagnieId ? data.compagnieId : "") || "";

      const customUser: CustomUser = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || data.email || "",
        displayName: firebaseUser.displayName || data.nom || "",
        companyId: resolvedCompanyId,
        role,
        nom: data.nom || "",
        ville: data.ville || "",
        agencyId: data.agencyId || "",
        agencyName: data.agencyName,
        lastLogin: toDate(data.lastLogin),
        permissions,
        companyLogo: data.companyLogo,
        companyColor: data.companyColor,
        agencyTelephone: data.agencyTelephone,
        agencyNom: data.agenceNom,
        agencyLogoUrl: data.agencyLogoUrl,
      };

      if (customUser.companyId && customUser.agencyId) {
        try {
          const agSnap = await getDoc(
            doc(db, "companies", customUser.companyId, "agences", customUser.agencyId)
          );
          if (agSnap.exists()) {
            customUser.agencyTimezone = resolveAgencyTimezone(
              agSnap.data() as { timezone?: string | null }
            );
          }
        } catch {
          /* non-blocking : KPI utiliseront le fuseau par défaut */
        }
      }

      if (auth.currentUser?.uid !== firebaseUser.uid) return;
      setUser(customUser);

      if (customUser.companyId) {
        const companySnap = await getDoc(
          doc(db, "companies", customUser.companyId)
        );
        if (auth.currentUser?.uid !== firebaseUser.uid) return;
        setCompany(
          companySnap.exists()
            ? ({ ...(companySnap.data() as Company), id: companySnap.id })
            : null
        );
      } else {
        setCompany(null);
      }
    },
    [isLoggingOut]
  );

  const refreshUser = useCallback(async () => {
    if (auth.currentUser && !isLoggingOut) {
      await fetchUserDoc(auth.currentUser);
    }
  }, [fetchUserDoc, isLoggingOut]);

  /* =========================
     LOGOUT SAFE
  ========================= */
  const logout = useCallback(async () => {
    setIsLoggingOut(true);

    // Nettoyage immédiat (UI + hooks)
    setUser(null);
    setCompany(null);

    try {
      await signOut(auth);
    } finally {
      setIsLoggingOut(false);
    }
  }, []);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      const role = normalizeRole(user.role);
      if (role === "unauthenticated") return false;
      if (role === "admin_platforme") return true;
      return !!user.permissions?.includes(permission);
    },
    [user]
  );

  /* =========================
     Auth listener
  ========================= */
  useEffect(() => {
    if (subscribedRef.current) return;
    subscribedRef.current = true;

    setPersistence(auth, browserLocalPersistence).then(() => {
      onIdTokenChanged(auth, async (fbUser) => {
        if (isLoggingOut) return;

        setLoading(true);

        if (!fbUser) {
          setUser(null);
          setCompany(null);
          setLoading(false);
          return;
        }

        setUser(previous => previous?.uid === fbUser.uid ? previous : null);
        setCompany(null);
        try {
          await fetchUserDoc(fbUser);
        } catch (e: any) {
          if (auth.currentUser?.uid !== fbUser.uid) return;
          setUser(null);
          setCompany(null);
          if (e?.code !== "permission-denied") {
            console.error("❌ AuthContext error:", e);
          }
        } finally {
          if (auth.currentUser?.uid === fbUser.uid) setLoading(false);
        }
      });
    });
  }, [fetchUserDoc, isLoggingOut]);

  const isPlatformAdmin = useMemo(
    () => normalizeRole(user?.role) === "admin_platforme",
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        logout,
        refreshUser,
        hasPermission,
        companyId: user?.companyId || null,
        company,
        isPlatformAdmin,
        isLoggingOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
