import { describe, expect, it } from "vitest";
import { invitationPath } from "./invitationPath";

const origin = "http://127.0.0.1:5199";
describe("Reprise après vérification", () => {
  it("conserve uniquement la route de l’invitation locale", () => {
    expect(invitationPath(origin + "/accept-invitation/id-123/", origin)).toBe("/accept-invitation/id-123");
  });
  it.each(["http://127.0.0.1:9099/emulator/action?mode=verifyEmail", "https://other.test/accept-invitation/id",
    "//other.test/accept-invitation/id", "/login", "/accept-invitation/id%2Fother", "/accept-invitation/id?next=/admin",
    "/accept-invitation/", "javascript:alert(1)"])("rejette %s", value => {
    expect(invitationPath(value, origin)).toBeNull();
  });
});
