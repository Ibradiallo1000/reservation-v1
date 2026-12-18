const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, Bytes, collection, collectionGroup,
  query, where, serverTimestamp, setLogLevel } = require("firebase/firestore");
const { readFileSync } = require("node:fs");
async function test() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18761") throw Error("Isolated only");
  setLogLevel("error");
  const env=await initializeTestEnvironment({projectId:"demo-track-isolation",
    firestore:{host:"127.0.0.1",port:18761,rules:readFileSync("firestore.rules","utf8")}});
  try {
    const actor=(companyId,role="admin_compagnie")=>env.authenticatedContext(role+companyId,{role,companyId,agencyId:"shared"}).firestore();
    const a=actor("a"), b=actor("b"), anon=env.unauthenticatedContext().firestore();
    const counter="companies/a/counters/byTrip/trips/example";
    const seq=lastSeq=>({lastSeq,updatedAt:serverTimestamp()});
    await assertFails(setDoc(doc(anon,counter),seq(900)));
    await assertSucceeds(setDoc(doc(anon,counter),seq(1)));
    await assertFails(updateDoc(doc(b,counter),seq(2)));
    await assertSucceeds(updateDoc(doc(anon,counter),seq(2)));
    await assertFails(updateDoc(doc(anon,counter),seq(1)));
    await assertFails(updateDoc(doc(a,counter),seq(1)));
    await assertFails(updateDoc(doc(anon,counter),seq(4)));
    await assertSucceeds(updateDoc(doc(a,counter),seq(3)));
    const path="publicShipmentTrack/Qwerty234567";
    const row={companyId:"a",version:3,iv:Bytes.fromUint8Array(new Uint8Array(12)),
      ciphertext:Bytes.fromUint8Array(new Uint8Array(96)),updatedAt:serverTimestamp()};
    await assertFails(setDoc(doc(anon,path),row));
    await assertFails(setDoc(doc(b,path),row));
    await assertFails(setDoc(doc(a,path),{...row,receiverName:"private"}));
    await assertSucceeds(setDoc(doc(a,path),row));
    await assertSucceeds(getDoc(doc(anon,path)));
    await assertSucceeds(setDoc(doc(a,path),row));
    for(const db of [a,b,anon]){
      await assertFails(getDocs(collection(db,"publicShipmentTrack")));
      await assertFails(deleteDoc(doc(db,path)));
      await assertFails(updateDoc(doc(db,path),{...row,companyId:"b"}));
    }
    await assertFails(setDoc(doc(b,path),row));
    for(const field of ["trackingToken","phoneHintLast2","phoneGateHash","receiverName","amount","timelineLines","shipmentNumber"])
      await assertFails(updateDoc(doc(a,path),{[field]:"private",updatedAt:serverTimestamp()}));
    const agency="companies/a/agences/shared", legacy="publicShipmentTrack/Legacy234567";
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      await setDoc(doc(db,legacy),{companyId:"a",receiverName:"private"});
      await setDoc(doc(db,agency),{companyId:"a"});
      for(const p of ["reservations/r","dailyStats/today"])
        await setDoc(doc(db,agency+"/"+p),{companyId:"a",agencyId:"shared"});
      await setDoc(doc(db,"companies/a/personnel/one"),{companyId:"a"});
    });
    await assertFails(getDoc(doc(anon,legacy)));
    await assertFails(setDoc(doc(b,legacy),{...row,companyId:"b"}));
    await assertSucceeds(setDoc(doc(a,legacy),row));
    await assertFails(getDoc(doc(b,agency+"/reservations/r")));
    await assertFails(setDoc(doc(b,agency+"/users/agent"),{role:"guichetier"}));
    const accountant=actor("b","agency_accountant"),escale=actor("b","escale_manager");
    // A generic financial key must not bypass the atomic transaction checks.
    for (const key of ["agency_transfer_forged", "remittance_forged", "payment_received_forged"]) {
      await assertFails(setDoc(doc(accountant, "companies/b/financialTransactionIdempotency/"+key),
        {transactionId:"unlinked", createdAt:serverTimestamp()}));
      await assertFails(setDoc(doc(actor("a","agency_accountant"), "companies/a/financialTransactionIdempotency/"+key),
        {transactionId:"unlinked", createdAt:serverTimestamp()}));
    }
    for(const path of ["shifts","courierSessions"]){
      await assertFails(getDocs(collection(accountant,agency+"/"+path)));
      await assertFails(getDocs(collection(escale,agency+"/"+path)));
      await assertSucceeds(getDocs(collection(a,agency+"/"+path)));
    }
    await assertFails(setDoc(doc(escale,agency+"/shifts/fraud"),{companyId:"a",agencyId:"shared",userId:"fraud",status:"active"}));
    await assertFails(getDocs(collection(b,"companies/a/personnel")));
    await assertFails(getDoc(doc(b,"companies/a/vehicleLiveState/one")));
    await assertSucceeds(getDocs(collection(a,"companies/a/personnel")));
    for(const key of ["reservations","dailyStats"]){
      await assertFails(getDocs(collectionGroup(b,key)));
      await assertFails(getDocs(query(collectionGroup(b,key),where("companyId","==","a"))));
      await assertSucceeds(getDocs(query(collectionGroup(a,key),where("companyId","==","a"))));
    }
    console.log("OK tracking privacy and tenant isolation");
  } finally {await env.cleanup();}
}
test().catch(e=>{console.error(e);process.exitCode=1});
