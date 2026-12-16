import { describe, expect, it } from "vitest";
import { publicCompanyFields } from "./publicCompany";
import { filterPublicCompanies, validateMarketplaceSearch } from "@/modules/plateforme/public/marketplaceData";

describe("Public company projection", () => {
  it("drops private fields, including fields nested in presentation settings", () => {
    const view = publicCompanyFields({
      slug: "demo", plan: "premium", planId: "p", currentMonthOperations: 99,
      subscription: { snapshot: { price: 400 } }, email: "private@example.test",
      about: { description: "Demo", contract: { price: 40 } },
      footerConfig: { customLinks: [{ url: "/a", label: "Lien", token: "private" }] },
      services: ["wifi", { price: 500 }],
    });
    expect(view).toEqual({ slug: "demo", about: { description: "Demo" },
      footerConfig: { customLinks: [{ url: "/a", label: "Lien" }] }, services: ["wifi"] });
  });

  it("keeps the published company searchable with logo, country and route", () => {
    const view = publicCompanyFields({ nom: "Test", slug: "demo", logoUrl: "/brand.svg",
      countryCode: "ML", publicPageEnabled: true, onlineBookingEnabled: true, status: "actif" });
    const trips = [{ departure: "Bamako", arrival: "Kayes", companyId: "a" }];
    expect(filterPublicCompanies([{ ...view, id: "a" }], trips)[0]).toMatchObject({
      name: "Test", logoUrl: "/brand.svg", countryCode: "ML", tripCount: 1, slug: "demo",
    });
    expect(validateMarketplaceSearch("Bamako", "Kayes",
      ["Bamako", "Kayes"])).toEqual({});
  });
});
