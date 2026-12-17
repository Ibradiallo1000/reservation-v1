import { confirmedDigitalFee } from "@/shared/subscription/revenue";
import { describe, expect, it } from "vitest";
import { assertSafeFirebaseEnvironment } from "@/config/environmentSafety";
import { catalogEnabled, blankPack, validatePack, initialContract } from "./packDraft";
const draft = () => blankPack("standard");

describe("Brouillons locaux des packs", () => {
  it("réserve la simulation au projet de démonstration local", () => {
    const local = assertSafeFirebaseEnvironment({
      hostname: "127.0.0.1", projectId: "demo-teliya-local", useEmulators: true
    });
    expect(catalogEnabled(local)).toBe(true);
    expect(catalogEnabled({ ...local, transport: "cloud" })).toBe(false);
    expect(catalogEnabled({ ...local, isLocalHost: false })).toBe(false);
    expect(catalogEnabled({ ...local, projectId: "teliya-staging-36e37" })).toBe(false);
  });

  it("exige le mode, le projet et l’activation explicite du catalogue Staging", () => {
    const env = assertSafeFirebaseEnvironment({
      hostname: "staging.example.test", mode: "staging", projectId: "teliya-staging-36e37",
    });
    expect(catalogEnabled(env, "staging", "true")).toBe(true);
    for (const value of ["", "false", "1", "TRUE"]) {
      expect(catalogEnabled(env, "staging", value)).toBe(false);
    }
    expect(catalogEnabled(env, "development", "true")).toBe(false);
    expect(catalogEnabled(env, "production", "true")).toBe(false);
    expect(catalogEnabled({...env, projectId:"other"}, "staging", "true")).toBe(false);
    expect(catalogEnabled({...env, isProductionProject:true}, "staging", "true")).toBe(false);
    expect(catalogEnabled({...env, environment:"production"}, "staging", "true")).toBe(false);
    expect(catalogEnabled({...env, transport:"emulators"}, "staging", "true")).toBe(false);
  });

  it("conserve le pourcentage et distingue les opérations des réservations", () => {
    const p = draft();
    expect(p).toMatchObject({priceMonthly:100000, digitalFeePercent:2, feeGuichet:0,
      includedOperations:null,overage:null,isTrial:true,trialDurationDays:30});
    expect(p).not.toHaveProperty("quotaReservations");
    const premium=blankPack("premium");
    expect(premium).toMatchObject({priceMonthly:200000,supportLevel:"priority",digitalFeePercent:2,
      feeGuichet:0,trialDurationDays:30,includedOperations:null});
    expect(Object.values(premium.features).every(Boolean)).toBe(true);
    expect(validatePack({...p,includedOperations:500,overage:10})).toBeNull();
    expect(initialContract({id:"v",packId:"p",version:1,pack:p},false).status).toBe("active");
  });

  it("calcule les frais uniquement sur le paiement en ligne rapproché et confirmé", () => {
    const contract = initialContract({id:"v",packId:"p",version:1,pack:draft()},false);
    const payment = {channel:"online",status:"validated",amount:2500};
    const sale = {confirmed:true,paid:true,amount:2500};
    expect(confirmedDigitalFee(payment,sale,contract)?.digitalFeeAmount).toBe(50);
    expect(confirmedDigitalFee(payment,sale,undefined)).toBeNull();
    for(const change of [{channel:"guichet"},{status:"pending"},{amount:500}])
      expect(confirmedDigitalFee({...payment,...change},sale,contract)).toBeNull();
    for(const change of [{confirmed:false},{paid:false}])
      expect(confirmedDigitalFee(payment,{...sale,...change},contract)).toBeNull();
  });

  it.each([
    { digitalFeePercent: 101 }, { digitalFeePercent: -1 }, { digitalFeePercent: null },
    { includedOperations: 1.5 }, { includedOperations: null, overage:5 }, { priceMonthly: -1 },
    { overage: NaN }, { maxAgences: -1 }, { isTrial: true, trialDurationDays: 0 },
    { isTrial: true, trialDurationDays: 2.5 }, { supportLevel: "" }, { name: " " },
    { features: { ...draft().features, publicPage: false, onlineBooking: true, guichet: false } }
  ])("refuse les paramètres incohérents %j", patch => {
    expect(validatePack({ ...draft(), ...patch })).toBeTruthy();
  });
});
