import { getCompanyPlanConfig, isCompanyBillable, mergeAdminPlansConfig, normalizeCompanyRecord } from "./adminBusinessUtils";
import { expect, it } from "vitest";
import { migrationPlan } from "./catalogMigration";
import { historicalItem } from "./catalogHistory";
import { blankPack, activeOffers } from "./packDraft";

it("conserve les offres historiques sans les rendre souscriptibles",()=>{
  const history={id:"old",name:"Pack Réseau",kind:"commercial_plan_version",status:"published",
    commercialTerms:{price:{amount:100000,explicitlyValidated:true},currency:"XOF",billingCycle:"monthly"}};
  expect(historicalItem(history.id,history).amount).toBe(100000);
  expect(historicalItem("draft",{name:"Service"}).amount).toBeNull();
  const targets=migrationPlan([history]);
  expect(targets.map(t=>t.pack.priceMonthly)).toEqual([100000,200000]);
  expect(targets.every(t=>t.state==="absent" && t.pack.includedOperations===null &&
    t.pack.digitalFeePercent===2 && t.pack.feeGuichet===0 && t.pack.trialDurationDays===30)).toBe(true);
  expect(activeOffers([],[])).toEqual([]);
});
it("interrompt la reprise en cas de collision ou de format inconnu",()=>{
  expect(()=>migrationPlan([{id:"old",kind:"head",draft:blankPack("standard")}])).toThrow();
  expect(()=>migrationPlan([{id:"rc1-premium",kind:"commercial_plan_version"}])).toThrow();
  expect(()=>migrationPlan([{id:"new",kind:"unexpected"}])).toThrow();
});

it("utilise les conditions figées et exclut l’essai des revenus récurrents",()=>{
  const plans=mergeAdminPlansConfig({premium:{price:300000,includedOperations:10000,overage:10}});
  const trial=normalizeCompanyRecord("test",{plan:"Premium",subscriptionStatus:"trial",
    subscription:{versionId:"rev",snapshot:blankPack("premium")}});
  expect(getCompanyPlanConfig(plans,trial.plan,trial.contract)).toMatchObject({
    price:200000,includedOperations:0,overage:0
  });
  expect(trial.contract?.unlimited).toBe(true);
  expect(isCompanyBillable(trial)).toBe(false);
  expect(isCompanyBillable({...trial,subscriptionStatus:"pending_activation"})).toBe(false);
  expect(isCompanyBillable({...trial,subscriptionStatus:"active"})).toBe(true);
  expect(getCompanyPlanConfig(plans,"premium").price).toBe(300000);
});
