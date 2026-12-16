import { describe, expect, it } from "vitest";
import { matchesInvitation, verifiedRecipient } from "./invitationIdentity";

const now = 1000000;
const invitation = { id:"inv", companyId:"a", role:"company_ceo", email:"test@example.test", activateTrial:true };
const record = { ...invitation, status:"pending", platformIssued:true, token:"inv",
  createdAt:{toMillis:()=>now-100}, expiresAt:{toMillis:()=>now+100} };
const user = { uid:"test", email:invitation.email, emailVerified:true };
const claims = { sub:user.uid, email:user.email, email_verified:true };

describe("Activation du dirigeant", () => {
  it("accepte uniquement la même invitation active pour le destinataire vérifié", () => {
    expect(matchesInvitation(invitation,record,now)).toBe(true);
    expect(verifiedRecipient(invitation,user.uid,user,claims)).toBe(true);
  });
  it.each([
    {status:"accepted"}, {status:"revoked"}, {status:"cancelled"}, {token:"other"},
    {role:"admin_platforme"}, {companyId:"b"}, {agencyId:"x"}, {platformIssued:false},
    {activateTrial:false}, {email:"another@example.test"}, {expiresAt:{toMillis:()=>now}},
    {createdAt:{toMillis:()=>now-7*86400000}}
  ])("refuse la modification %j", patch => {
    expect(matchesInvitation(invitation,{...record,...patch},now)).toBe(false);
  });
  it("refuse les sessions absentes ou différentes et les jetons non actualisés", () => {
    expect(verifiedRecipient(invitation,user.uid,null,claims)).toBe(false);
    expect(verifiedRecipient(invitation,user.uid,{...user,emailVerified:false},claims)).toBe(false);
    expect(verifiedRecipient(invitation,"other",user,claims)).toBe(false);
    for(const patch of [{sub:"other"},{email:"another@example.test"},{email_verified:false}])
      expect(verifiedRecipient(invitation,user.uid,user,{...claims,...patch})).toBe(false);
  });
});
