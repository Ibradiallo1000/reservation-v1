import {it,expect} from "vitest";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {initializeApp,deleteApp} from "firebase/app";
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,signOut,signInWithEmailAndPassword,sendEmailVerification,applyActionCode} from "firebase/auth";
import {getFirestore,connectFirestoreEmulator,doc,setDoc,getDocFromServer,writeBatch,serverTimestamp,Timestamp,type Firestore} from "firebase/firestore";
import {migrateCatalog} from "./catalogMigration";
import {initialContract,blankPack} from "./packDraft";
import {resolveCapabilities} from "@/core/permissions/capabilityEngine";
import {needsPaymentAttention} from "@/shared/subscription/restrictions";
import {getOperationQuotaStatus} from "@/core/subscription/operationQuota";

it.skipIf(process.env.TELIYA_RC_AUTH!=="1")("Premium du catalogue à la reconnexion du dirigeant vérifié",async()=>{
  const projectId="demo-rc1-catalog", host="127.0.0.1", port=18761;
  if(process.env.FIRESTORE_EMULATOR_HOST!==host+":"+port || process.env.FIREBASE_AUTH_EMULATOR_HOST!==host+":19099")
    throw Error("Instance isolée obligatoire");
  const env=await initializeTestEnvironment({projectId,firestore:{host,port,rules:readFileSync("firestore.rules","utf8")}});
  const app=initializeApp({projectId,apiKey:"demo-local"},randomUUID());
  try {
    const admin=env.authenticatedContext("platform",{role:"admin_platforme"}).firestore() as unknown as Firestore;
    await migrateCatalog(admin,"prepare");
    const [,premium]=await migrateCatalog(admin,"publish");
    const v=(await getDocFromServer(doc(admin,"commercialPlanVersions",premium.versionId))).data()!;
    const sub=initialContract({id:premium.versionId,packId:v.packId,version:v.version,pack:v.pack},true);
    expect(sub.snapshot).toEqual(blankPack("premium"));
    const token=randomUUID(), companyId="fixture-"+token, email=token+"@example.test";
    const path="companies/"+companyId, invitation="invitations/"+token;
    const pack=sub.snapshot;
    const company={nom:"Fixture",status:"pending_setup",plan:sub.planName,planId:sub.planId,subscription:sub,
      subscriptionStatus:sub.status,planType:sub.planType,digitalFeePercent:pack.digitalFeePercent,
      feeGuichet:pack.feeGuichet,minimumMonthly:pack.minimumMonthly,maxAgences:pack.maxAgences,
      supportLevel:pack.supportLevel,publicPageEnabled:true,onlineBookingEnabled:true,guichetEnabled:true};
    await assertFails(setDoc(doc(admin,path),{...company,digitalFeePercent:0}));
    await setDoc(doc(admin,path),company);
    await setDoc(doc(admin,invitation),{companyId,email,token,role:"company_ceo",status:"pending",
      createdBy:"platform",createdAt:serverTimestamp(),platformIssued:true,activateTrial:true,
      expiresAt:Timestamp.fromMillis(Date.now()+7*86400000)});
    const publish=writeBatch(admin);
    publish.update(doc(admin,path),{status:"actif"});
    publish.set(doc(admin,"publicCompanies",companyId),{nom:"Fixture",status:"actif",publicPageEnabled:true,onlineBookingEnabled:true});
    await publish.commit();
    expect((await getDocFromServer(doc(admin,path))).get("subscription.status")).toBe("pending_activation");
    const auth=getAuth(app);
    connectAuthEmulator(auth,"http://127.0.0.1:19099",{disableWarnings:true});
    const db=getFirestore(app);
    connectFirestoreEmulator(db,host,port);
    const password=randomUUID();
    const {user}=await createUserWithEmailAndPassword(auth,email,password);
    const profile=doc(db,"users",user.uid);
    function activate(){
      const batch=writeBatch(db);
      batch.set(profile,{companyId,email,uid:user.uid,role:"admin_compagnie",invitationId:token,
        agencyId:"",nom:"Fixture",createdAt:serverTimestamp(),lastLogin:serverTimestamp()});
      batch.update(doc(db,invitation),{status:"accepted",uid:user.uid,acceptedAt:serverTimestamp()});
      batch.update(doc(db,path),{subscriptionStatus:"trial","subscription.status":"trial","subscription.currentPeriodStart":serverTimestamp()});
      return batch.commit();
    }
    await assertFails(activate());
    await sendEmailVerification(user);
    await signOut(auth);
    const codes=await (await fetch("http://127.0.0.1:19099/emulator/v1/projects/"+projectId+"/oobCodes")).json();
    await applyActionCode(auth,codes.oobCodes.find((x:{email:string})=>x.email===email).oobCode);
    await signInWithEmailAndPassword(auth,email,password);
    await activate();
    await assertFails(activate());
    await signOut(auth);
    const login=await signInWithEmailAndPassword(auth,email,password);
    expect(login.user.emailVerified).toBe(true);
    const u=(await getDocFromServer(profile)).data()!;
    expect(u).toMatchObject({role:"admin_compagnie",companyId});
    const c=(await getDocFromServer(doc(db,path))).data()!;
    const consumed=(await getDocFromServer(doc(admin,invitation))).data()!;
    expect(consumed).toMatchObject({status:"accepted",uid:user.uid});
    expect(c.subscription.currentPeriodStart.isEqual(consumed.acceptedAt)).toBe(true);
    expect(c.subscription.snapshot.trialDurationDays).toBe(30);
    expect(c.subscriptionStatus).toBe("trial");
    expect(needsPaymentAttention(c.subscriptionStatus)).toBe(false);
    expect(getOperationQuotaStatus(c).canPerform).toBe(true);
    expect(getOperationQuotaStatus(c).includedOperations).toBe(Infinity);
    const rights=resolveCapabilities(u.role,"premium");
    for(const key of ["manage_personnel","manage_reservations","manage_treasury","view_advanced_reports","view_anomaly_engine"] as const)
      expect(rights.has(key)).toBe(true);
    await assertFails(setDoc(doc(db,path),{plan:"standard"},{merge:true}));
  } finally {await deleteApp(app);await env.cleanup();}
},120000);
