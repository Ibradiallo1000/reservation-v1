import { describe, expect, it, vi } from "vitest";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { collection, doc, getDocFromServer, writeBatch, setDoc, updateDoc, serverTimestamp, getDocs, type Firestore } from "firebase/firestore";
import { db } from "@/firebaseConfig";
import { changeHoldTotal } from "@/modules/compagnie/tripInstances/onlineReservationHolds";
import { publicCompanyFields } from "@/shared/publicCompany";
import { loadMarketplaceOffers } from "./useMarketplaceData";
import { compareMarketplace } from "./useCompanyComparison";
import { buildCompanyResultsRoute, buildLegacyCompanyResultsRoute, buildMarketplaceResultsRoute } from "./publicRoutes";
import { buildBookingHandoff, selectCompanyDepartures } from "@/modules/compagnie/public/companyDepartures";
import { buildValidTripsFromWeeklyTrips, getPublicScheduleDatesLocal } from "@/modules/compagnie/tripInstances/publicValidTripsService";

const session = vi.hoisted(() => ({ operator: null as Firestore | null }));
vi.mock("@/firebaseConfig", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore, connectFirestoreEmulator } = await import("firebase/firestore");
  const db = getFirestore(initializeApp({ projectId: "demo-teliya-local" }, "marketplace-test"));
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  return { get db() { return session.operator ?? db; }, auth: {currentUser:null} };
});

describe.runIf(process.env.TELIYA_MARKETPLACE_EMULATOR === "1")("Marketplace sur émulateur jetable", () => {
  it("compare trois partenaires, isole les départs et réserve en direct", async () => {
    const env = await initializeTestEnvironment({ projectId: "demo-teliya-local",
      firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync("firestore.rules", "utf8") } });
    try {
      await env.clearFirestore();
      const dates = getPublicScheduleDatesLocal();
      expect(dates).toHaveLength(7);
      const days = [dates[1], dates[3], dates[6]];
      const from = "Bamako", to = "Ségou";
      const criteria = { from, to, country: "ML" };
      expect((await loadMarketplaceOffers()).trips).toHaveLength(0);
      const month = new Date().toISOString().slice(0, 7);
      await env.withSecurityRulesDisabled(async ctx => {
        const store = ctx.firestore();
        for (const [index,id] of ["a","b","c","offline","hidden","inactive"].entries()) {
          const date = days[index % days.length];
          const day = new Date(date + "T12:00Z").toLocaleDateString("fr-FR",{weekday:"long",timeZone:"UTC"});
          const source = { nom: "Transport " + id, slug:"bus-"+id, countryCode:"ML", plan:"standard",
            status:id === "inactive" ? "inactif" : "actif", publicPageEnabled:id !== "hidden",
            onlineBookingEnabled:id !== "offline", currentMonth:month, currentMonthOperations:0 };
          const root = store.doc("companies/"+id);
          await root.set(source);
          await store.doc("publicCompanies/"+id).set(publicCompanyFields(source));
          const agency = root.collection("agences").doc("gare");
          await agency.set({companyId:id, timezone:"Africa/Bamako"});
          const route = {companyId:id,agencyId:"gare",departureCity:from,arrivalCity:to,active:true,price:2000+500*index};
          const time = String(index+8).padStart(2,"0")+":00";
          await agency.collection("weeklyTrips").doc("weekly").set({...route, places:20, horaires:{[day]:[time,"16:00"]}});
          const instance = {...route, date, departureTime:time, status:"scheduled",capacity:20,remainingSeats:10,weeklyTripId:"weekly"};
          await root.collection("tripInstances").doc("trip").set(instance);
          await root.collection("tripInstances").doc("sold").set({...instance,departureTime:"16:00",remainingSeats:0});
          await agency.collection("weeklyTrips").doc("unknown").set({...route,horaires:{[day]:["18:00"]}});
          for (const [name,patch] of Object.entries({bad:{price:0},empty:{remainingSeats:null},
            noCap:{capacity:null},segment:{segments:[{remaining:0}]},wrong:{companyId:"foreign"},disabled:{disabled:true},cancelled:{status:"cancelled"},invalid:{departureTime:"25:00"}})) {
            await root.collection("tripInstances").doc(name).set({...instance,weeklyTripId:name,...patch});
          }
        }
      });
      const offers = await loadMarketplaceOffers();
      expect(offers.companies.map(c=>c.companyId)).toEqual(["a","b","c"]);
      expect(offers.trips).toHaveLength(3);
      expect((await compareMarketplace({...criteria,country:"SN"})).results).toEqual([]);
      const next = new Date(dates[6]+"T12:00Z");
      next.setUTCDate(next.getUTCDate()+1);
      expect((await loadMarketplaceOffers(next.toISOString().slice(0,10))).trips).toEqual([]);
      const {results,partial} = await compareMarketplace(criteria);
      expect(partial).toBe(false);
      expect(results.map(r=>[r.slug,r.minimumPrice,r.nextDepartureTime]).sort()).toEqual([
        ["bus-a",2000,"08:00"],["bus-b",2500,"09:00"],["bus-c",3000,"10:00"]]);
      expect(results.map(r=>r.schedule[0].date).sort()).toEqual(days);
      expect((await compareMarketplace({...criteria,date:dates[0]})).results).toHaveLength(0);
      expect((await compareMarketplace({...criteria,date:days[1]})).results.map(r=>r.slug)).toEqual(["bus-b"]);
      const search = { departure:from, arrival:to, country:"ML" };
      const url = (path:string) => new URL(path,"http://localhost");
      expect(Object.fromEntries(url(buildMarketplaceResultsRoute(search)).searchParams)).toEqual(criteria);
      const alias = url(buildCompanyResultsRoute("bus-b",search));
      const target = url(buildLegacyCompanyResultsRoute("bus-b",alias.search));
      expect(target.pathname).toBe("/bus-b/resultats");
      expect(Object.fromEntries(target.searchParams)).toEqual(search);
      const direct = await buildValidTripsFromWeeklyTrips({companyId:"b",depNorm:from,arrNorm:to});
      const rows = selectCompanyDepartures(direct.validTrips,criteria);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({time:"09:00",price:2500,remainingSeats:10});
      const handoff = buildBookingHandoff({slug:"bus-b",pathBase:"bus-b",company:{id:"b",nom:"Transport b"},
        departure:rows[0],country:"ML"});
      expect(Object.fromEntries(url(handoff.route).searchParams)).toEqual({...search,date:days[1],time:"09:00"});
      expect(handoff.state.tripData.companyId).toBe("b");
      await expect(getDocFromServer(doc(db,"companies/b"))).rejects.toMatchObject({code:"permission-denied"});
      const {getOrCreateTripInstanceForSlot} = await import("@/modules/compagnie/tripInstances/tripInstanceService");
      const slot = {agencyId:"gare",weeklyTripId:"weekly",date:days[1],departureTime:"09:00",
        departureCity:from,arrivalCity:to,seatCapacity:20,price:2500,createdBy:"public_reservation"};
      await expect(getOrCreateTripInstanceForSlot("b",{...slot,price:1})).rejects.toMatchObject({code:"permission-denied"});
      await expect(getOrCreateTripInstanceForSlot("b",{...slot,departureTime:"10:00"})).rejects.toMatchObject({code:"permission-denied"});

      const batch = writeBatch(db);
      const hold = doc(collection(db,"companies/b/publicHolds"));
      const expiresAt = Date.now()+900000;
      changeHoldTotal(batch,"b","trip",hold.id,1);
      batch.set(hold,{tripInstanceId:"trip",seats:1,expiresAt});
      batch.set(doc(db,"companies/b/holdLinks",hold.id),{agencyId:"gare",id:"direct"});
      batch.set(doc(db,"companies/b/agences/gare/reservations/direct"),{holdId:hold.id,companyId:"b",agencyId:"gare",
        depart:from,arrivee:to,referenceCode:"TEST",date:rows[0].date,heure:rows[0].time,montant:rows[0].price,canal:"en_ligne",paymentChannel:"online",
        status:"en_attente",statut:"en_attente",seatHoldOnly:true,seatsHeld:1,seatsGo:1,
        publicToken:"demo",publicUrl:"/ticket/demo",payment:{status:"pending"},tripInstanceId:"trip",
        expiresAt});
      await batch.commit();
      await setDoc(doc(db,"publicReservations/demo"),{companyId:"b",agencyId:"gare",slug:"bus-b",reservationId:"direct",
        publicToken:"demo",nomClient:"Voyageur test",telephone:"+22370000000",depart:from,arrivee:to,
        date:rows[0].date,heure:rows[0].time,montant:2500,seatsGo:1,status:"en_attente",canal:"en_ligne",
        referenceCode:"TEST",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      const pending = await buildValidTripsFromWeeklyTrips({companyId:"b",depNorm:from,arrNorm:to});
      expect(selectCompanyDepartures(pending.validTrips,criteria)[0].remainingSeats).toBe(9);
      await env.withSecurityRulesDisabled(async ctx => {
        const store = ctx.firestore();
        for (const id of ["a","b","c"]) expect((await store.doc("companies/"+id).get())
          .get("currentMonthOperations")).toBe(0);
      });
      await env.withSecurityRulesDisabled(async ctx => {
        await ctx.firestore().doc("users/op").set({role:"operator_digital",companyId:"b"});
      });
      const payment = {id:"direct",companyId:"b",reservationId:"direct",agencyId:"gare",amount:2500,
        currency:"XOF",provider:"wave",channel:"online",status:"pending",createdAt:serverTimestamp()} as const;
      const {id,...payload} = payment;
      await setDoc(doc(db,"companies/b/payments",id),{...payload,validatedAt:null,validatedBy:null});
      await updateDoc(doc(db,"companies/b/agences/gare/reservations",id),{status:"preuve_recue",statut:"preuve_recue",
        payment:{status:"declared_paid",totalAmount:2500},updatedAt:serverTimestamp()});
      const instance = await getOrCreateTripInstanceForSlot("b",slot);
      expect(instance.remainingSeats).toBe(20);
      session.operator = env.authenticatedContext("op").firestore() as unknown as Firestore;
      const {validatePendingOnlinePaymentAndSyncReservation} = await import("@/services/onlinePaymentOperatorService");
      const settle = () => validatePendingOnlinePaymentAndSyncReservation(payment,"b",{uid:"op",role:"operator_digital"});
      const ledgerModule = await import("@/modules/compagnie/treasury/financialTransactions");
      const cashModule = await import("@/modules/compagnie/cash/cashService");
      vi.spyOn(ledgerModule,"createFinancialTransaction").mockRejectedValueOnce(new Error("interruption journal"));
      await expect(settle()).rejects.toThrow("interruption journal");
      expect((await getDocFromServer(doc(db,"companies/b/payments/direct"))).get("status")).toBe("validated");
      vi.spyOn(cashModule,"createCashTransaction").mockRejectedValueOnce(new Error("interruption caisse"));
      await expect(settle()).rejects.toThrow("interruption caisse");
      expect((await getDocs(collection(db,"companies/b/cashTransactions"))).empty).toBe(true);
      await expect(validatePendingOnlinePaymentAndSyncReservation({...payment,amount:1},"b",{uid:"op"})).rejects.toThrow();
      await settle();
      await settle();
      expect((await getDocFromServer(doc(db,"companies/b"))).get("currentMonthOperations")).toBe(1);
      expect((await getDocFromServer(doc(db,"companies/b/tripInstances/trip"))).get("remainingSeats")).toBe(9);
      expect((await getDocFromServer(doc(db,"publicReservations/demo"))).get("status")).toBe("confirme");
      expect((await getDocs(collection(db,"companies/b/cashTransactions"))).size).toBe(1);
      await env.withSecurityRulesDisabled(async ctx => {
        const store = ctx.firestore();
        const legacy = store.doc("companies/b/agences/gare/reservations/direct");
        const { holdId, ...historical } = (await legacy.get()).data()!;
        expect(holdId).toBeTruthy();
        await legacy.set(historical);
      });
      await expect(settle()).rejects.toThrow(/historique/);
      expect((await getDocs(collection(db,"companies/b/cashTransactions"))).size).toBe(1);
      await env.withSecurityRulesDisabled(async ctx => {
        const store = ctx.firestore();
        const ledger = await store.collection("companies/b/financialTransactions").get();
        expect((await store.doc("companies/b/accounts/company_clearing").get()).get("balance")).toBe(-2500);
        expect((await store.doc("companies/b/accounts/company_mobile_money").get()).get("balance")).toBe(2500);
        expect(ledger.size).toBe(1);
        expect(ledger.docs[0].get("amount")).toBe(2500);
      });
    } finally { vi.restoreAllMocks(); session.operator=null; await env.cleanup(); }
  }, 120000);
});
