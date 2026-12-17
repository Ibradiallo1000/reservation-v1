import { migrateCatalog } from "./catalogMigration";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertFails, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, deleteDoc, getDocFromServer, setDoc, updateDoc, serverTimestamp, type Firestore } from "firebase/firestore";
import { blankPack, activeOffers, initialContract, type Head, type Revision } from "./packDraft";
import { catalogPath, changePack } from "./packStore";

describe.skipIf(process.env.TELIYA_CATALOG_TEST !== "1")("Catalogue sur émulateur",()=>{
  it("simule, publie et retire les packs sans doublons ni suppression",async()=>{
    const env=await initializeTestEnvironment({projectId:"demo-rc1-catalog",
      firestore:{host:"127.0.0.1",port:18761,rules:readFileSync("firestore.rules","utf8")}});
    try{
      const db=env.authenticatedContext("platform",{role:"admin_platforme"}).firestore() as unknown as Firestore;
      const legacy=doc(db,catalogPath,"legacy");
      await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore() as unknown as Firestore,catalogPath,"legacy"),
        {kind:"commercial_plan_version",name:"Ancien",status:"published"}));
      expect((await migrateCatalog(db)).map(p=>p.state)).toEqual(["absent","absent"]);
      expect((await getDocFromServer(doc(db,catalogPath,"rc1-standard"))).exists()).toBe(false);
      for(const action of ["prepare","publish","rollback"] as const){
        const first=await migrateCatalog(db,action);
        expect(await migrateCatalog(db,action)).toEqual(first);
        const state={prepare:"draft",publish:"published",rollback:"archived"}[action];
        expect(first.map(p=>p.state)).toEqual([state,state]);
      }
      await expect(migrateCatalog(db,"prepare")).rejects.toThrow();
      expect((await getDocFromServer(legacy)).get("name")).toBe("Ancien");
      for(const model of ["standard","premium"] as const)
        expect((await getDocFromServer(doc(db,catalogPath,"rc1-"+model+"-v1"))).get("pack")).toEqual(blankPack(model));
    } finally {await env.cleanup();}
  },90000);

  it("protège les versions, la sélection, les accès et les changements simultanés",async()=>{
    const env=await initializeTestEnvironment({projectId:"demo-teliya-catalog-test",
      firestore:{host:"127.0.0.1",port:18761,rules:readFileSync("firestore.rules","utf8")}});
    try{
      await env.withSecurityRulesDisabled(async ctx=>{
        const seed=ctx.firestore();
        await setDoc(doc(seed,"users/admin"),{role:"admin_platforme"});
        await setDoc(doc(seed,"users/agent"),{role:"guichetier"});
      });
      const db=env.authenticatedContext("admin").firestore() as unknown as Firestore;
      const read=async<T>(id:string)=>({...(await getDocFromServer(doc(db,catalogPath,id))).data(),id} as T);
      const pack=blankPack("standard");
      const id=await changePack(db,undefined,{type:"save",pack});
      const head=()=>read<Head>(id);
      const first=await head();
      expect(first.draft).toEqual(pack);
      const ref=doc(db,catalogPath,id);
      for(const ctx of [env.unauthenticatedContext(),env.authenticatedContext("agent")]){
        const client=ctx.firestore();
        const target=doc(client,catalogPath,id);
        await assertFails(getDocFromServer(target));
        await assertFails(updateDoc(target,{archived:true,sequence:2,updatedAt:serverTimestamp()}));
        await assertFails(setDoc(doc(client,catalogPath,"bad"),{kind:"head",version:0,draft:pack,sequence:1,archived:false,publishedId:null,updatedAt:serverTimestamp()}));
      }
      for(const bad of [{digitalFeePercent:101},{priceMonthly:-1},{includedOperations:-1,overage:0},
        {trialDurationDays:0},{features:{...pack.features,publicPage:false}}]){
        await assertFails(updateDoc(ref,{draft:{...pack,...bad},sequence:2,updatedAt:serverTimestamp()}));
      }
      await assertFails(updateDoc(ref,{publishedId:"unknown",version:1,draft:null,sequence:2,updatedAt:serverTimestamp()}));
      await changePack(db,first,{type:"publish"});
      const published=await head();
      const old=await read<Revision>(published.publishedId!);
      expect(activeOffers([published],[old])).toEqual([old]);
      const contract=initialContract(old,true);
      expect(contract.status).toBe("pending_activation");
      expect(contract).not.toHaveProperty("currentPeriodStart");
      await assertFails(updateDoc(doc(db,catalogPath,old.id),{"pack.priceMonthly":0}));
      await assertFails(deleteDoc(doc(db,catalogPath,old.id)));
      const edit={type:"save" as const,pack:{...pack,description:"Révision"}};
      const writes=await Promise.allSettled([changePack(db,published,edit),changePack(db,published,edit)]);
      expect(writes.filter(w=>w.status==="fulfilled")).toHaveLength(1);
      expect(activeOffers([await head()],[old])).toEqual([old]);
      await changePack(db,await head(),{type:"publish"});
      const latest=await head();
      const next=await read<Revision>(latest.publishedId!);
      expect(next.version).toBe(2);
      expect(activeOffers([latest],[old,next])).toEqual([next]);
      expect((await read<Revision>(old.id)).pack).toEqual(contract.snapshot);
      await changePack(db,latest,{type:"archive"});
      expect(activeOffers([await head()],[old,next])).toEqual([]);
      await assertFails(deleteDoc(ref));
      await assertFails(updateDoc(ref,{archived:false,sequence:6,updatedAt:serverTimestamp()}));
    } finally {await env.cleanup();}
  },90000);
});
