// Local Firestore only. Run separately from the Auth integration scenario.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, runTransaction, setLogLevel, writeBatch, collection, increment } = require("firebase/firestore");
setLogLevel("error");

const projectId = "demo-teliya-local";
const company = "companies/p1-a";
const payment = company + "/payments/p1";
const contract = company + "/subscription/current";
const month = new Date().toISOString().slice(0, 7);
const counter = (n, period = month) => ({
  currentMonth: period, currentOperationsMonth: period,
  currentMonthOperations: n, operationsUpdatedAt: serverTimestamp(),
});
const record = { companyId: "p1-a", role: "guichetier" };
const failures = [];
async function deny(label, action) {
  try {
    await action;
    failures.push(label);
    console.log("UNEXPECTED ALLOW", label);
  } catch (err) {
    if (err.code !== "permission-denied") throw err;
    console.log("DENIED", label);
  }
}

async function run(env) {
  await env.clearFirestore();
  const dbFor = uid => env.authenticatedContext(uid).firestore();
  const visitor = env.unauthenticatedContext().firestore();
  const agent = dbFor("p1-agent"), ceo = dbFor("p1-ceo"), other = dbFor("p1-other");
  const admin = dbFor("p1-admin"), operator = dbFor("p1-op");
  const localOperator = dbFor("p1-local-op");
  const seed = {
    "users/p1-agent": record,
    "users/p1-ceo": { ...record, role: "admin_compagnie" },
    "users/p1-admin": { role: "admin_platforme" },
    "users/p1-other": { ...record, companyId: "p1-b" },
    "users/p1-op": { role: "operator_digital", companyId: "p1-b" },
    "users/p1-local-op": { role: "operator_digital", companyId: "p1-a" },
    [company]: { nom: "Test", status: "actif", publicPageEnabled: true, onlineBookingEnabled: true, plan: "standard", subscription: { status: "active" }, ...counter(5) },
    [company + "/tripInstances/p1-trip"]: { agencyId: "p1-ag", status: "scheduled", remainingSeats: 5,
      date: "2030-01-01", departureTime: "12:00", price: 1000 },
    [contract]: { plan: "standard" },
    [payment]: { companyId: "p1-a", amount: 1000, channel: "guichet", status: "pending" },
    [payment + "-online"]: { companyId: "p1-a", amount: 1000, channel: "online", status: "pending" },
  };
  async function reset() {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await Promise.all(Object.entries(seed).map(([path, data]) => setDoc(doc(db, path), data)));
    });
  }
  await reset();
  const change = (db, path, data) => updateDoc(doc(db, path), data);
  await deny("visitor price", change(visitor, company, { priceMonthly: 1 }));
  await deny("other tenant plan", change(other, company, { plan: "premium" }));
  await deny("agent catalog", setDoc(doc(agent, "plans/p1"), { priceMonthly: 1 }));
  await deny("agent role", change(agent, "users/p1-agent", { role: "admin_platforme" }));
  await deny("CEO cross-tenant reassignment", change(ceo, "users/p1-other", record));
  await reset();
  await deny("CEO privileged alias", setDoc(doc(ceo, "users/p1-alias"), { ...record, role: "company_ceo" }));
  await deny("other contract read", getDoc(doc(other, contract)));
  await deny("visitor contract read", getDoc(doc(visitor, contract)));
  await deny("CEO contract", change(ceo, contract, { plan: "premium" }));
  await deny("agent payment validation", change(agent, payment, { status: "validated" }));
  await deny("agent online rejection", change(agent, payment + "-online", { status: "rejected" }));
  await reset();
  await change(localOperator, payment + "-online", {
    status: "rejected", rejectionReason: "test", updatedAt: serverTimestamp(),
  });
  await deny("other operator payment", change(operator, payment, { status: "rejected" }));
  await deny("agent payment amount", change(agent, payment, { amount: 1 }));
  await deny("agent payment deletion", deleteDoc(doc(agent, payment)));
  await deny("agent company replacement", setDoc(doc(agent, company), { plan: "premium" }));
  await reset();
  for (const [field, value] of Object.entries({
    plan: "premium", priceMonthly: 1, digitalFeePercent: 0, subscriptionStatus: "trial",
    "subscription.snapshot.priceMonthly": 1, includedOperations: 999999,
    currentMonthOperations: 0, totalPaymentsReceived: 123, maxAgences: 999,
  })) await deny("agent " + field, change(agent, company, { [field]: value }));
  await deny("CEO plan", change(ceo, company, { planId: "premium" }));
  await deny("agent company deletion", deleteDoc(doc(agent, company)));
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), company)));
  await deny("agent company creation", setDoc(doc(agent, company), { plan: "premium" }));
  await reset();
  await deny("visitor false period", change(visitor, company, counter(1, "2099-01")));
  await reset();
  await deny("agent false period", change(agent, company, counter(1, "2099-01")));
  await reset();
  await deny("visitor counter overwrite", change(visitor, company, counter(0)));
  await deny("other tenant standalone increment", change(other, company, counter(6)));
  await reset();
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), company), { nom: "Legacy" }));
  await change(ceo, company, counter(0));
  await deny("standalone first increment", change(agent, company, counter(1)));
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), company), counter(1)));
  await deny("CEO counter reset", change(ceo, company, counter(0)));
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), company), counter(50, "2020-01")));
  await deny("standalone rollover", change(agent, company, counter(1)));
  await reset();
  await change(admin, company, { plan: "premium" });
  await change(admin, contract, { plan: "premium" });
  await change(ceo, company, { nom: "Test 2" });
  assert.equal((await getDoc(doc(agent, contract))).data().plan, "premium");
  const reservation = company + "/agences/p1-ag/reservations/p1-public";
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), reservation)));
  {
    const tx = writeBatch(visitor);
    const ref = doc(visitor, company);
    const hold = doc(collection(ref,"publicHolds"));
    const expiresAt = Date.now() + 900000;
    tx.set(doc(ref,"holdTotals/p1-trip"),{seats:increment(1),lastHold:hold.id,updatedAt:serverTimestamp()},{merge:true});
    tx.set(hold,{tripInstanceId:"p1-trip",seats:1,expiresAt});
    tx.set(doc(ref,"holdLinks",hold.id),{agencyId:"p1-ag",id:"p1-public"});
    tx.set(doc(visitor, reservation), {holdId:hold.id,
      montant: 1000, tripInstanceId: "p1-trip", seatsGo: 1, payment: { status: "pending" },
      date: "2030-01-01", heure: "12:00", expiresAt,
      companyId: "p1-a", agencyId: "p1-ag", amount: 1000, paymentChannel: "online",
      canal: "en_ligne", status: "en_attente", statut: "en_attente", seatsHeld: 1,
      seatHoldOnly: true, publicToken: "P1TEST", publicUrl: "/ticket/P1TEST",
    });
    await tx.commit();
  }
  await runTransaction(admin, async tx => {
    assert.equal((await tx.get(doc(admin, company))).data().currentMonthOperations, 5);
    assert.equal((await tx.get(doc(admin, reservation))).data().seatsHeld, 1);
  });
  console.log("OK platform, CEO, agent and public reservation without premature quota debit");
  assert.deepEqual(failures, []);
}

(async () => {
  const env = await initializeTestEnvironment({ projectId, firestore: {
    host: "127.0.0.1", port: 8080, rules: fs.readFileSync("firestore.rules", "utf8"),
  } });
  try { await run(env); } finally { await env.cleanup(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
