const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const {
  collection, collectionGroup, doc, getDoc, getDocs, increment, limit, query,
  runTransaction, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch,
} = require("firebase/firestore");
setLogLevel("error");

const cid = "p11", aid = "gare", root = "companies/" + cid;
const agency = root + "/agences/" + aid;
const view = "publicCompanies/" + cid;
const month = new Date().toISOString().slice(0, 7);
const denied = promise => assert.rejects(promise, { code: "permission-denied" });
const storefront = {
  nom: "Compagnie test", slug: "p11-test", logoUrl: "/p11.svg", countryCode: "ML",
  status: "actif", publicPageEnabled: true, onlineBookingEnabled: true,
};
const route = { departureCity: "Bamako", arrivalCity: "Kayes", active: true, price: 2000 };
const online = {
  date: "2030-01-01", heure: "12:00", expiresAt: Date.now() + 900000,
  companyId: cid, agencyId: aid, canal: "en_ligne", paymentChannel: "online",
  status: "en_attente", statut: "en_attente", seatHoldOnly: true, seatsHeld: 1,
  seatsGo: 1, publicToken: "test", publicUrl: "/ticket/test", montant: 2000,
  payment: { status: "pending" }, tripInstanceId: "trip",
};

async function run(env) {
  await env.clearFirestore();
  const anon = env.unauthenticatedContext().firestore();
  const as = uid => env.authenticatedContext(uid).firestore();
  const admin = as("platform"), ceo = as("ceo"), agent = as("agent"), courier = as("courier");
  const other = as("other");
  const seed = {
    "users/platform": { role: "admin_platforme" },
    "users/ceo": { role: "admin_compagnie", companyId: cid },
    "users/other": { role: "admin_compagnie", companyId: "other" },
    "users/agent": { role: "guichetier", companyId: cid, agencyId: aid },
    "users/courier": { role: "agentCourrier", companyId: cid, agencyId: aid },
    [root]: { ...storefront, subscription: { snapshot: { priceMonthly: 100 } }, plan: "standard",
      currentMonth: month, currentMonthOperations: 0 },
    [agency]: { companyId: cid, nom: "Gare" },
    [agency + "/weeklyTrips/weekly"]: route,
    [root + "/accounts/agency_gare_cash"]: {companyId:cid,agencyId:aid,type:"cash",currency:"XOF",balance:0,includeInLiquidity:true},
    "users/accountant": { role: "agency_accountant", companyId: cid, agencyId: aid },
    "users/outsideOperator": {role:"operator_digital",companyId:"other"},
    "users/operator": { role: "operator_digital", companyId: cid },
    "users/receiver": { role: "agentCourrier", companyId: cid, agencyId: "b" },
    [root + "/tripInstances/trip"]: { ...route, agencyId: aid, remainingSeats: 10, status: "scheduled",
      date: online.date, departureTime: online.heure },
  };
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await Promise.all(Object.entries(seed).map(([path, data]) => setDoc(doc(db, path), data)));
  });
  await denied(getDoc(doc(anon, root)));
  await denied(getDocs(collection(anon, "companies")));
  await denied(getDoc(doc(other, root)));
  assert.equal((await getDoc(doc(ceo, root))).data().plan, "standard");
  await denied(setDoc(doc(admin, view), seed[root]));
  await setDoc(doc(admin, view), storefront);
  await denied(updateDoc(doc(other, view), { logoUrl: "/other" }));
  await denied(updateDoc(doc(agent, view), { plan: "premium" }));
  const edit = writeBatch(ceo);
  edit.update(doc(ceo, root), { logoUrl: "/new.svg" });
  edit.update(doc(ceo, view), { logoUrl: "/new.svg" });
  await edit.commit();
  const companies = collection(anon, "publicCompanies");
  const result = await getDocs(query(companies, where("publicPageEnabled", "==", true), limit(100)));
  assert.deepEqual(result.docs.map(d => d.id), [cid]);
  const page = await getDocs(query(companies, where("slug", "==", storefront.slug)));
  assert.deepEqual(page.docs[0].data(), { ...storefront, logoUrl: "/new.svg" });
  assert.equal((await getDoc(doc(anon, view))).data().slug, storefront.slug);
  assert.equal((await getDocs(collection(anon, root, "agences"))).size, 1);
  assert.equal((await getDocs(query(collectionGroup(anon, "weeklyTrips"), limit(300)))).docs[0].data().arrivalCity, "Kayes");
  assert.equal((await getDocs(collection(anon, root, "tripInstances"))).size, 1);
  console.log("OK private isolation, projection, marketplace, slug, logo, agencies and trips");

  const { projectCompanies } = await import("../../scripts/project-public-companies.mjs");
  const updatePublishedCompany = async (ref, patch) => {
    const batch = writeBatch(admin);
    batch.update(ref, patch);
    batch.update(doc(admin, "publicCompanies", ref.id), patch);
    await batch.commit();
  };
  const legacy = doc(admin, "companies/old");
  const publicLegacy = doc(anon, "publicCompanies/old");
  await setDoc(legacy, { ...storefront, slug:"historique", plan:"standard", commission:90,
    about:{description:"Hello", price:100}, subscription:{amount:30} });
  assert.deepEqual((await projectCompanies(admin)).changes.sort(), ["old"]);
  assert.equal((await getDoc(publicLegacy)).exists(), false);
  assert.equal((await projectCompanies(admin,true)).written,1);
  assert.deepEqual((await getDoc(publicLegacy)).data(), {...storefront,slug:"historique",about:{description:"Hello"}});
  assert.equal((await projectCompanies(admin,true)).written,0);
  await updatePublishedCompany(legacy,{logoUrl:"/changed.svg",status:"inactif"});
  assert.equal((await getDoc(publicLegacy)).get("status"),"inactif");
  assert.equal((await getDoc(publicLegacy)).get("logoUrl"),"/changed.svg");
  await updateDoc(legacy,{slug:storefront.slug});
  assert.equal((await projectCompanies(admin,true)).written,0);
  await updatePublishedCompany(legacy,{slug:"historique"});
  await denied(getDocs(query(collectionGroup(anon, "tripInstances"),where("date","==",online.date),limit(300))));
  const eligible = await getDocs(query(companies,where("publicPageEnabled","==",true),where("status","==","actif"),limit(100)));
  assert.deepEqual(eligible.docs.map(d=>d.id),[cid]);
  const trips = await getDocs(query(collection(anon, "companies", eligible.docs[0].id, "tripInstances"),where("date","==",online.date),limit(300)));
  assert.equal(trips.docs[0].get("remainingSeats"),10);
  console.log("OK historical migration, conflict, deactivation and scoped search");

  function submit(db, kind, id, data, options = {}) {
    const proof = { id, kind, agencyId: aid };
    const operationPath = kind === "shipment" ? root + "/logistics/data/shipments/" : agency + "/reservations/";
    const stage = (writer, count) => {
      writer.update(doc(db, root), { operationProof: proof, currentMonth: month, currentOperationsMonth: month,
        currentMonthOperations: options.count ?? count, operationsUpdatedAt: serverTimestamp() });
      if (!options.noReceipt) writer.set(doc(db, root, "operationReceipts", id), proof);
      if (!options.noOperation) writer.set(doc(db, operationPath + id), data);
      if (kind === "guichet") writer.set(doc(db, agency, "guichetSaleLocks", data.idempotencyKey),
        { reservationId: id, agentId: data.agentId, sessionId: data.sessionId, createdAt: serverTimestamp() });
    };
    if (kind === "online") {
      const batch = writeBatch(db);
      stage(batch, increment(1));
      return batch.commit();
    }
    return runTransaction(db, async tx => {
      const snap = await tx.get(doc(db, root));
      stage(tx, snap.data().currentMonthOperations + 1);
    });
  }
  const book = (id, patch = {}, options) => {
    if (options) return submit(anon, "online", id, { ...online, ...patch }, options);
    const batch = writeBatch(anon);
    const hold = doc(collection(anon,root,"publicHolds"));
    const sale = { ...online, ...patch, holdId:hold.id };
    batch.set(doc(anon,root,"holdTotals",sale.tripInstanceId),{seats:increment(sale.seatsHeld),lastHold:hold.id,updatedAt:serverTimestamp()},{merge:true});
    batch.set(hold,{tripInstanceId:sale.tripInstanceId,seats:sale.seatsHeld,expiresAt:sale.expiresAt});
    batch.set(doc(anon,root,"holdLinks",hold.id),{id,agencyId:aid});
    batch.set(doc(anon,agency,"reservations",id),sale);
    return batch.commit();
  };
  const count = async () => (await getDoc(doc(admin, root))).data().currentMonthOperations;
  await denied(book("missing", {}, { noOperation: true }));
  await denied(book("receipt", {}, { noReceipt: true }));
  await denied(book("wrong", { companyId: "other" }));
  await denied(book("fake", { tripInstanceId: "missing" }));
  await denied(book("sold", { status: "paye" }));
  await denied(book("empty", { seatsHeld: 0 }));
  await denied(book("price", { montant: 1 }));
  await denied(book("expired", { expiresAt: 0 }));
  await denied(book("double", {}, { count: 2 }));
  await denied(setDoc(doc(anon, agency, "reservations", "orphan"), online));
  assert.equal(await count(), 0);
  const race = await Promise.allSettled([book("same"), book("same")]);
  assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(race.find(r => r.status === "rejected").reason.code, "permission-denied");
  await denied(book("same"));
  await Promise.all([book("parallel1"), book("parallel2")]);
  assert.equal(await count(), 0);
  assert.equal((await getDocs(collection(anon,root,"publicHolds"))).size,3);
  await denied(getDocs(collection(anon,root,"holdLinks")));
  await denied(book("fakeAmount",{payment:{status:"pending",amount:1}}));
  await denied(book("fakePaid",{paymentStatus:"paid"}));
  await denied(book("forever",{expiresAt:Date.now()+86400000}));
  await denied(updateDoc(doc(anon,agency,"reservations/same"),{statut:"preuve_recue",montant:1}));
  await denied(updateDoc(doc(anon,agency,"reservations/same"),{status:"preuve_recue",statut:"preuve_recue",payment:{status:"validated"},updatedAt:serverTimestamp()}));
  console.log("OK atomic booking, concurrent distinct operations, replay and invalid payloads");

  await denied(book("excess",{seatsHeld:11,seatsGo:11,montant:22000}));
  const operator = as("operator"), accountant = as("accountant");
  const payment = (db,id) => doc(db,root,"payments",id);
  const pay = (channel,reservationId,amount) => ({channel,reservationId,amount,companyId:cid,
    agencyId:aid,currency:"XOF",provider:"cash",status:"pending",createdAt:serverTimestamp()});
  const validate = uid => ({status:"validated",validatedBy:uid,validatedAt:serverTimestamp(),updatedAt:serverTimestamp()});
  await denied(setDoc(payment(anon,"same"),pay("online","same",1)));
  await denied(setDoc(payment(anon,"unknown"),pay("online","unknown",2000)));
  await setDoc(payment(anon,"same"),pay("online","same",2000));
  await denied(updateDoc(payment(anon,"same"),validate("operator")));

  const ticket = db => doc(db,"publicReservations/test");
  await setDoc(ticket(anon),{reservationId:"same",companyId:cid,agencyId:aid,slug:storefront.slug,publicToken:"test",
    nomClient:"Fictif",telephone:"+22370000000",depart:"Bamako",arrivee:"Kayes",date:online.date,heure:online.heure,
    montant:2000,seatsGo:1,status:"en_attente",canal:"en_ligne",referenceCode:"BIL-001",
    createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  const proof = {status:"preuve_recue",paymentReference:"SIM-0001",updatedAt:serverTimestamp()};
  await updateDoc(ticket(anon),proof);
  await updateDoc(doc(anon,agency,"reservations/same"),{...proof,statut:"preuve_recue"});

  const tripRef = db => doc(db,root,"tripInstances/trip");
  await denied(updateDoc(ticket(operator),{status:"confirme",statut:"confirme",paymentStatus:"paid",
    payment:{status:"validated"},ticketValidatedAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  await denied(updateDoc(tripRef(operator),{remainingSeats:9,reservedSeats:1}));
  await denied(updateDoc(tripRef(as("outsideOperator")),{remainingSeats:9}));
  const confirm = (withPayment = true) => runTransaction(operator,async tx=>{
    const ref = doc(operator,agency,"reservations/same");
    const reservation = await tx.get(ref);
    await tx.get(payment(operator,"same"));
    const trip = await tx.get(tripRef(operator));
    const company = await tx.get(doc(operator,root));
    if (reservation.get("seatsCommittedAt")) return;
    assert.equal(reservation.get("status"),"preuve_recue");
    assert.ok(trip.get("remainingSeats")>0);
    const receipt = {kind:"online",agencyId:aid,id:"same"};
    if (withPayment) tx.update(payment(operator,"same"),validate("operator"));
    tx.set(doc(operator,root,"operationReceipts/same"),receipt);
    tx.update(doc(operator,root),{operationProof:receipt,currentMonth:month,currentOperationsMonth:month,
      currentMonthOperations:company.get("currentMonthOperations")+1,operationsUpdatedAt:serverTimestamp()});
    tx.update(doc(operator,root,"holdTotals/trip"),{seats:increment(-1),lastHold:reservation.get("holdId"),updatedAt:serverTimestamp()});
    tx.delete(doc(operator,root,"publicHolds",reservation.get("holdId")));
    tx.update(tripRef(operator),{remainingSeats:increment(-1),reservedSeats:increment(1),
      passengerCount:increment(1),updatedAt:serverTimestamp()});
    tx.update(ref,{status:"confirme",statut:"confirme",paymentStatus:"paid",validatedBy:"operator",
      payment:{status:"validated"},ticketValidatedAt:serverTimestamp(),auditLog:[{action:"confirmation"}],
      seatsCommittedAt:serverTimestamp(),seatHoldOnly:false,seatsHeld:0,updatedAt:serverTimestamp()});
  });
  await denied(confirm(false));
  assert.equal(await count(),0);
  await denied(updateDoc(payment(operator,"same"),validate("operator")));
  const confirmations = await Promise.allSettled([confirm(),confirm()]);
  assert.ok(confirmations.some(r=>r.status==="fulfilled"), JSON.stringify(confirmations));
  for (const result of confirmations) {
    if (result.status==="rejected") assert.equal(result.reason.code,"permission-denied");
  }
  await confirm();
  assert.equal((await getDocs(collection(anon,root,"publicHolds"))).size,2);
  assert.equal((await getDoc(tripRef(anon))).get("remainingSeats"),9);
  await updateDoc(ticket(operator),{status:"confirme",statut:"confirme",paymentStatus:"paid",
    payment:{status:"validated"},ticketValidatedAt:serverTimestamp(),updatedAt:serverTimestamp()});
  assert.equal((await getDoc(ticket(anon))).get("status"),"confirme");
  assert.equal(await count(),1);
  // Two pending holds are not settled sales.
  const stock = (await getDoc(doc(anon,root,"tripInstances/trip"))).get("remainingSeats");
  console.log("Stock after three holds, one simulated payment:", stock);
  await denied(getDocs(query(collectionGroup(anon,"reservations"),where("status","==","en_attente"),limit(100))));
  await denied(updateDoc(doc(anon,root,"holdTotals/trip"),{seats:0,updatedAt:serverTimestamp()}));
  await book("six",{seatsGo:6,seatsHeld:6,montant:12000});
  const lastSeat = await Promise.allSettled([book("seat1"),book("seat2")]);
  assert.equal(lastSeat.filter(r=>r.status==="fulfilled").length,1);
  await denied(book("full"));
  await denied(updateDoc(tripRef(agent),{reservedSeats:2,remainingSeats:8,passengerCount:2,updatedAt:serverTimestamp()}));
  assert.equal(await count(),1);
  const expiredHold = doc(anon,root,"publicHolds/expired");
  const expiredTotal = doc(anon,root,"holdTotals/expiredTrip");
  await env.withSecurityRulesDisabled(async ctx=>{
    const fixture = ctx.firestore();
    await setDoc(doc(fixture,expiredHold.path),{tripInstanceId:"expiredTrip",seats:1,expiresAt:1});
    await setDoc(doc(fixture,expiredTotal.path),{seats:1});
  });
  const release = () => {
    const batch = writeBatch(anon);
    batch.delete(expiredHold);
    batch.update(expiredTotal,{seats:increment(-1),lastHold:"expired",updatedAt:serverTimestamp()});
    return batch.commit();
  };
  await release();
  await denied(release());
  console.log("OK simulated payment, readable ticket, last-seat race and isolated reset denied");
  const shift = db => doc(db,agency,"shifts/s");
  await setDoc(shift(agent),{userId:"agent",companyId:cid,agencyId:aid,status:"active"});
  const sale = { companyId: cid, agencyId: aid, paymentChannel: "guichet", status: "paye",
    montant: 2000, seatsGo: 1, agentId: "agent", createdBy: "agent", sessionId: "s", idempotencyKey: "key" };
  await submit(agent, "guichet", "sale", sale);
  await denied(submit(agent, "guichet", "new-sale", sale));
  await denied(submit(agent, "guichet", "closed", { ...sale, idempotencyKey: "other", sessionId: "unknown" }));
  assert.equal(await count(), 2);
  await setDoc(payment(agent,"sale"),pay("guichet","sale",2000));
  await updateDoc(payment(agent,"sale"),validate("agent"));
  await updateDoc(shift(agent),{status:"closed"});
  await updateDoc(shift(accountant),{status:"validated_agency",validatedAt:serverTimestamp()});
  assert.equal((await getDoc(shift(accountant))).get("status"),"validated_agency");
  assert.equal((await getDoc(doc(agent,agency,"reservations/sale"))).get("status"),"paye");
  console.log("OK counter payment, closure and accountant validation");
  const courierShift = db => doc(db,agency,"courierSessions/cs");
  await setDoc(courierShift(courier),{companyId:cid,agencyId:aid,status:"PENDING",agentId:"courier"});
  await updateDoc(courierShift(accountant),{status:"ACTIVE"});
  const shipment = { shipmentId: "parcel", originAgencyId: aid, destinationAgencyId: "b",
    paymentType: "ORIGIN", paymentStatus: "PAID_ORIGIN",
    currentStatus: "CREATED", transportFee: 500 };
  await denied(submit(agent, "shipment", "parcel", shipment));
  await submit(courier, "shipment", "parcel", shipment);
  await denied(submit(courier, "shipment", "parcel", shipment));
  await setDoc(payment(courier,"parcel"),{...pay("courrier","parcel",500),status:"validated",
    validatedBy:"courier",validatedAt:serverTimestamp()});
  const parcel = db => doc(db,root,"logistics/data/shipments/parcel");
  await denied(updateDoc(parcel(other),{currentStatus:"DELIVERED"}));
  await updateDoc(parcel(courier),{currentStatus:"IN_TRANSIT"});
  const receiver = as("receiver");
  for (const currentStatus of ["ARRIVED","READY_FOR_PICKUP","DELIVERED"]) {
    await updateDoc(parcel(receiver),{currentStatus});
  }
  assert.equal((await getDoc(parcel(accountant))).get("currentStatus"),"DELIVERED");
  assert.equal((await getDoc(payment(accountant,"parcel"))).get("amount"),500);
  await updateDoc(courierShift(courier),{status:"CLOSED"});
  const cash = doc(accountant, root,"accounts/agency_gare_cash");
  const receipt = doc(accountant,agency,"comptaEncaissements/courier_cs");
  const remit = () => runTransaction(accountant,async tx=>{
    const current = await tx.get(courierShift(accountant));
    if (current.get("status") !== "CLOSED") throw new Error("already validated");
    const balance = (await tx.get(cash)).get("balance");
    tx.update(cash,{balance:balance+500,updatedAt:serverTimestamp()});
    tx.update(courierShift(accountant),{status:"VALIDATED_AGENCY",validatedAt:serverTimestamp(),
      validatedBy:{id:"accountant"},validatedAmount:500,difference:0,updatedAt:serverTimestamp()});
    tx.set(receipt,{type:"encaissement",sessionId:"cs",source:"courrier",companyId:cid,
      agencyId:aid,montant:500,createdAt:serverTimestamp()});
  });
  await remit();
  await assert.rejects(remit(),/already validated/);
  assert.equal((await getDoc(cash)).get("balance"),500);
  assert.equal((await getDoc(receipt)).get("montant"),500);
  assert.equal(await count(), 3);
  console.log("OK counter sale lock, active shift, courier role and shipment uniqueness");
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await updateDoc(doc(db, root), { currentMonth: "2020-01", currentOperationsMonth: "2020-01" });
    await setDoc(doc(db, "adminSettings/plans"), { standard: { includedOperations: 2 } });
  });
  await setDoc(doc(agent,agency,"shifts/new"),{userId:"agent",companyId:cid,agencyId:aid,status:"active"});
  const sell = (id,options) => submit(agent,"guichet",id,{...sale,sessionId:"new",idempotencyKey:id},options);
  await denied(sell("rollover"));
  await sell("rollover",{count:1});
  await denied(sell("reset",{count:1}));
  const last = await Promise.allSettled([sell("last1"),sell("last2")]);
  assert.equal(last.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(last.find(r => r.status === "rejected").reason.code, "permission-denied");
  assert.equal(await count(), 2);
  console.log("OK period rollover and concurrent last credit");
}

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-teliya-local",
    firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync("firestore.rules", "utf8") } });
  try { await run(env); } finally { await env.cleanup(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
