// Run with both emulators. No app config, credentials or remote host are loaded.
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { initializeApp, deleteApp } = require("firebase/app");
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signOut,
  sendEmailVerification, applyActionCode, signInWithEmailAndPassword } = require("firebase/auth");
const { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, setDoc, updateDoc, serverTimestamp, setLogLevel, writeBatch, Timestamp } = require("firebase/firestore");
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const projectId = "demo-teliya-local";
const host = "127.0.0.1";
const apps = [];
setLogLevel("error");

async function account(email) {
  const app = initializeApp({ projectId, apiKey: "demo-local" }, randomUUID());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, 8080);
  const password = randomUUID();
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  return { db, uid: user.uid, auth, password, email };
}

async function verifyAndResume({ auth, password, email, uid }) {
  await sendEmailVerification(auth.currentUser);
  await signOut(auth);
  const response = await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${projectId}/oobCodes`);
  const code = (await response.json()).oobCodes.find(item => item.email === email);
  await applyActionCode(auth, code.oobCode);
  const {user} = await signInWithEmailAndPassword(auth, email, password);
  assert.equal(user.uid, uid);
  assert.equal(user.emailVerified, true);
  await user.getIdToken(true);
}

async function run(env) {
  const token = randomUUID();
  const email = token + "@example.test";
  const path = "invitations/" + token;
  const platform = await account("admin-" + email);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", platform.uid), {
    role: "admin_platforme",
  }));
  const companyId = "p1-auth-" + token;
  const companyPath = "companies/" + companyId;
  const month = new Date().toISOString().slice(0, 7);
  const planId = "standard";
  const plan = doc(platform.db,"plans",planId);
  await setDoc(plan,{name:"Standard",priceMonthly:123});
  const selected = (await getDoc(plan)).data();
  const storefront = {nom:"Test Auth",slug:"test-"+token,countryCode:"ML",status:"actif",
    publicPageEnabled:true,onlineBookingEnabled:true};
  await setDoc(doc(platform.db,companyPath),{...storefront,status:"pending_setup",planId,plan:selected.name,
    subscription:{planId,snapshot:{priceMonthly:selected.priceMonthly}},
    currentMonth:month,currentOperationsMonth:month,currentMonthOperations:3});
  await setDoc(doc(platform.db, path), {
    companyId, email, token, role: "company_ceo", status: "pending",
    createdBy: platform.uid, createdAt: serverTimestamp(), platformIssued: true,
  });
  const publication = writeBatch(platform.db);
  publication.update(doc(platform.db,companyPath),{status:storefront.status});
  publication.set(doc(platform.db,"publicCompanies",companyId),storefront);
  await publication.commit();
  const anon = env.unauthenticatedContext().firestore();
  // Separate phase acceptance checks from the regression suite. Exit 2 for a known gap.
  const blockers = [];
  try {
    const snap = await getDoc(doc(anon, companyPath));
    if (snap.get("subscription") !== undefined) blockers.push("public contract in company");
  } catch (err) { if (err.code !== deniedCode) throw err; }
  try {
    await updateDoc(doc(anon, companyPath), {
      currentMonthOperations: 4, currentMonth: month, currentOperationsMonth: month,
      operationsUpdatedAt: serverTimestamp(),
    });
    blockers.push("anonymous increment without reservation");
  } catch (err) { if (err.code !== deniedCode) throw err; }
  assert.equal((await getDoc(doc(anon, path))).data().status, "pending");
  const accept = ({db, uid}) => updateDoc(doc(db, path), {
    uid, status: "accepted", acceptedAt: serverTimestamp(),
  });
  const stranger = await account("other-" + email);
  const denied = { code: "permission-denied" };
  await assert.rejects(accept(stranger), denied);
  const invited = await account(email);
  const profile = { companyId, email, uid: invited.uid, role: "admin_compagnie",
    invitationId: token, agencyId: "", nom: "CEO test", createdAt: serverTimestamp(),
    lastLogin: serverTimestamp() };
  const profilePath = "users/" + invited.uid;
  const activate = (actor, patch = {}, id = token) => {
    const batch = writeBatch(actor.db);
    batch.set(doc(actor.db, "users", actor.uid), { ...profile, uid: actor.uid,
      email: actor.email, invitationId: id, ...patch });
    batch.update(doc(actor.db, "invitations", id), {
      status: "accepted", uid: actor.uid, acceptedAt: serverTimestamp(),
    });
    return batch.commit();
  };
  await assert.rejects(activate(invited), denied);
  await verifyAndResume(stranger);
  await assert.rejects(activate(stranger), denied);
  await verifyAndResume(invited);
  await assert.rejects(activate(invited, { role: "admin_platforme" }), denied);
  await assert.rejects(activate(invited, { companyId: "other" }), denied);
  await assert.rejects(activate(invited, { roles: ["admin_platforme"] }), denied);
  const expired = randomUUID();
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "invitations", expired), {
    companyId, email, token: expired, role: "company_ceo", status: "pending",
    platformIssued: true, createdAt: Timestamp.fromMillis(Date.now() - 9 * 86400000),
  }));
  await assert.rejects(activate(invited, {}, expired), denied);
  for (const patch of [{ platformIssued: false }, { token: "legacy-token" },
    { status: "accepted" }, { status: "cancelled" }, { expiresAt: Timestamp.fromMillis(Date.now()-1000) }, {}]) {
    const id = randomUUID();
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "invitations", id), {
      companyId, email, token: id, role: "company_ceo", status: "pending",
      platformIssued: true, createdAt: serverTimestamp(), ...patch,
    }));
    if (!Object.keys(patch).length) {
      await updateDoc(doc(platform.db, "invitations", id), {status:"revoked",updatedAt:serverTimestamp()});
    }
    await assert.rejects(activate(invited, {}, id), denied);
  }
  await assert.rejects(setDoc(doc(invited.db, profilePath), profile), denied);
  await assert.rejects(accept(invited), denied);
  assert.equal((await getDoc(doc(invited.db, profilePath))).exists(), false);
  assert.equal((await getDoc(doc(platform.db, path))).data().status, "pending");
  await activate(invited);
  assert.equal((await getDoc(doc(invited.db, profilePath))).data().role, "admin_compagnie");
  await assert.rejects(activate(invited), denied);
  await assert.rejects(accept(invited), denied);
  await assert.rejects(getDoc(doc(anon, path)), denied);
  assert.equal((await getDoc(doc(platform.db, path))).data().uid, invited.uid);
  console.log("OK invitation created, wrong email denied, acceptance once, replay denied");
  assert.deepEqual((await getDoc(doc(anon,"publicCompanies",companyId))).data(),storefront);
  assert.equal((await getDoc(doc(invited.db,companyPath))).get("subscription.snapshot.priceMonthly"),123);
  const agency = companyPath+"/agences/gare";
  for (const [id,city] of [["gare","Bamako"],["arrivee","Segou"]]) {
    await setDoc(doc(invited.db,companyPath,"agences",id),{companyId,city,nom:city,timezone:"Africa/Bamako"});
  }
  assert.equal((await getDocs(collection(invited.db,companyPath,"agences"))).size,2);
  const onboard = async (issuer, role) => {
    const key = randomUUID();
    const address = key+"@example.test";
    await setDoc(doc(issuer.db,"invitations",key),{companyId,agencyId:"gare",email:address,
      token:key,role,status:"pending",createdAt:serverTimestamp(),createdBy:issuer.uid,
      expiresAt:Timestamp.fromMillis(Date.now()+7*86400000)});
    const staff = await account(address);
    await verifyAndResume(staff);
    await activate(staff,{role,agencyId:"gare"},key);
    assert.equal((await getDoc(doc(staff.db,"users",staff.uid))).get("role"),role);
    return staff;
  };
  const manager = await onboard(invited,"chefAgence");
  const seller = await onboard(manager,"guichetier");
  await onboard(manager,"agentCourrier");
  const route = doc(invited.db,companyPath,"routes","line");
  await setDoc(route,{companyId,startCity:"Bamako",endCity:"Segou",active:true});
  const weekly = {agencyId:"gare",routeId:"line",departureCity:"Bamako",arrivalCity:"Segou",
    active:true,price:2000,places:20,horaires:{lundi:["08:00"]}};
  await setDoc(doc(manager.db,agency,"weeklyTrips","weekly"),weekly);
  await assert.rejects(setDoc(doc(seller.db,agency,"weeklyTrips","forged"),weekly),denied);
  assert.equal((await getDoc(doc(anon,agency,"weeklyTrips","weekly"))).get("price"),2000);
  console.log("OK company, existing subscription, storefront, agencies, verified manager and agents, route and weekly schedule");
  for (const gap of blockers) console.log("NO-GO", gap);
  if (blockers.length) process.exitCode = 2;
}

const deniedCode = "permission-denied";
(async () => {
  const env = await initializeTestEnvironment({ projectId, firestore: {
    host, port: 8080, rules: readFileSync("firestore.rules", "utf8"),
  } });
  try { await run(env); } finally {
    await Promise.all(apps.map(app => deleteApp(app)));
    await env.cleanup();
  }
})().catch(err => { console.error(err.code || err.message); process.exitCode = 1; });
