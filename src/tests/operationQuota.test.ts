import { describe, expect, it } from "vitest";
import { getOperationQuotaStatus } from "@/core/subscription/operationQuota";

function currentBillingMonth(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

describe("operation quota status", () => {
  it("keeps current usage when the stored month is current", () => {
    const status = getOperationQuotaStatus({
      plan: "standard",
      currentMonth: currentBillingMonth(),
      currentMonthOperations: 11,
    });

    expect(status.currentMonthOperations).toBe(11);
    expect(status.canPerform).toBe(true);
  });

  it("resets displayed usage when the stored month is stale", () => {
    const status = getOperationQuotaStatus({
      plan: "standard",
      currentMonth: "2020-01",
      currentOperationsMonth: "2020-01",
      currentMonthOperations: 11,
    });

    expect(status.currentMonthOperations).toBe(0);
    expect(status.usageRatio).toBe(0);
    expect(status.canPerform).toBe(true);
  });
});

describe("Conditions du catalogue versionné", () => {
  const usage = {currentMonth:currentBillingMonth(),currentMonthOperations:12000};
  const subscription = {versionId:"v1",status:"active",snapshot:{priceMonthly:100000,includedOperations:null,overage:null}};
  it("ne réapplique pas le plafond historique à une offre illimitée",()=>{
    const status=getOperationQuotaStatus({...usage,subscription});
    expect(status.canPerform).toBe(true);
    expect(status.isNearLimit).toBe(false);
  });
  it("maintient le plafond explicite et bloque un essai non activé",()=>{
    const capped={...subscription,snapshot:{...subscription.snapshot,includedOperations:12000,overage:0}};
    expect(getOperationQuotaStatus({...usage,subscription:capped}).canPerform).toBe(false);
    expect(getOperationQuotaStatus({...usage,subscription:{...subscription,status:"pending_activation"}}).canPerform).toBe(false);
  });
});
