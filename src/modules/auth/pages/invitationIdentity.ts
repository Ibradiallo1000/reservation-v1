export type InvitationIdentity = {
  id: string;
  email: string;
  role: string;
  companyId?: string;
  agencyId?: string;
  activateTrial?: boolean;
};

export function matchesInvitation(invitation: InvitationIdentity, data: Record<string, any>, now: number) {
  const created = data.createdAt?.toMillis?.();
  return data.token === invitation.id && data.status === "pending" &&
    data.email === invitation.email && !!invitation.email && data.role === invitation.role &&
    data.companyId === invitation.companyId && data.agencyId === invitation.agencyId &&
    (data.activateTrial === true) === !!invitation.activateTrial &&
    Number.isFinite(created) && created <= now && now < created + 7 * 86400000 &&
    (data.expiresAt === undefined || data.expiresAt?.toMillis?.() > now) &&
    (invitation.role !== "company_ceo" ||
      (data.platformIssued === true && !!invitation.companyId && !invitation.agencyId));
}

export function verifiedRecipient(
  invitation: InvitationIdentity, uid: string,
  user: { uid: string; email: string | null; emailVerified: boolean } | null,
  claims: { [key: string]: unknown },
) {
  return !!user && user.uid === uid && user.email === invitation.email && user.emailVerified &&
    claims.sub === uid && claims.email === invitation.email && claims.email_verified === true;
}
