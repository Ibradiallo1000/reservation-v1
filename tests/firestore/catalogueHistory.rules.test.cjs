const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { doc, getDoc, setDoc, deleteDoc, setLogLevel, getDocs, collectionGroup } = require("firebase/firestore");
const { readFileSync } = require("node:fs");
async function main() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (host !== "127.0.0.1:18761") throw Error("Isolated emulator required");
  setLogLevel("error");
  const env = await initializeTestEnvironment({ projectId:"demo-rc1-history",
    firestore:{ host:"127.0.0.1", port:18761, rules:readFileSync("firestore.rules","utf8") } });
  try {
    const actor = (role, companyId="a") => env.authenticatedContext(role+companyId, {role,companyId}).firestore();
    const admin=actor("admin_platforme"), ceo=actor("admin_compagnie"), other=actor("admin_compagnie","b");
    const agent=actor("guichetier"), anon=env.unauthenticatedContext().firestore();
    const privatePaths=["companyAccess/a","companySubscriptions/a","companySubscriptions/a/entitlements/e"];
    const paths=[...privatePaths,"companyAccess/a/history/e","companySubscriptions/a/history/e",
      ...["commercialPlanVersions","commercialAddons","commercialServices","productModules","productServices",
        "planVersions","subscriptionAccessDivergences"].map(c=>c+"/legacy")];
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      for(const path of paths) await setDoc(doc(db,path),{kind:"commercial_plan_version",status:"published"});
    });
    for(const path of paths){
      const ref=doc(admin,path);
      await assertSucceeds(getDoc(ref));
      for(const client of [anon,other,agent]) await assertFails(getDoc(doc(client,path)));
      await (privatePaths.includes(path)?assertSucceeds:assertFails)(getDoc(doc(ceo,path)));
      await assertFails(setDoc(ref,{kind:"head"}));
      await assertFails(deleteDoc(ref));
    }
    await assertSucceeds(getDocs(collectionGroup(admin,"shipments")));
    await assertFails(getDocs(collectionGroup(agent,"shipments")));
    console.log("OK historical access, tenant isolation, immutable history, shipments");
  } finally {await env.cleanup();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
