import { FIREBASE_PROJECTS } from "@/config/environmentSafety";
import { collection, doc, getDocsFromServer, runTransaction, serverTimestamp, type Firestore } from "firebase/firestore";
import { blankPack, validatePack } from "./packDraft";
import { catalogPath } from "./packStore";

type Row = { id:string; kind:string; [key:string]:any };
type Mode = "simulate" | "prepare" | "publish" | "rollback";
const models = ["standard","premium"] as const;
const normalize=(v:unknown)=>JSON.stringify(v,(_,item)=>item && typeof item==="object" && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])) : item);

// New offers are independent of all historical prices. Never infer a mapping by amount.
export function migrationPlan(rows:Row[]) {
  if(rows.some(r=>!["commercial_plan_version","head","version"].includes(r.kind)))
    throw Error("Schéma de catalogue inconnu.");
  return models.map(model=>{
    const id="rc1-"+model, versionId=id+"-v1", pack=blankPack(model);
    if(validatePack(pack)) throw Error("Modèle invalide.");
    const head=rows.find(r=>r.id===id), v=rows.find(r=>r.id===versionId);
    const conflict=rows.some(r=>r.id!==id && r.id!==versionId &&
      [r.name,r.draft?.name,r.pack?.name].some(n=>typeof n==="string" && n.trim().toLowerCase()===model));
    if(conflict) throw Error("Offre homonyme à vérifier : "+model);
    const same=(other:unknown)=>normalize(pack)===normalize(other);
    const draft=head?.kind==="head" && head.version===0 && head.publishedId===null && same(head.draft) && !v;
    const published=head?.kind==="head" && head.version===1 && head.publishedId===versionId &&
      head.draft===null && v?.kind==="version" && v.packId===id && v.version===1 && same(v.pack);
    if(head || v) {
      if(!head || !(draft||published) || typeof head.archived!=="boolean" ||
        head.sequence!==(draft?1:2)+(head.archived?1:0)) throw Error("Conflit de version : "+model);
    }
    const state=!head?"absent":head.archived?"archived":draft?"draft":"published";
    return {id,versionId,pack,state};
  });
}

// Invoke with an authenticated client under Firestore rules. No Admin SDK or automatic startup.
export async function migrateCatalog(db:Firestore, mode:Mode="simulate"):Promise<ReturnType<typeof migrationPlan>> {
  const project=db.app.options.projectId;
  const staging=project===FIREBASE_PROJECTS.staging && import.meta.env.MODE==="staging" &&
    import.meta.env.DEV && import.meta.env.VITE_STAGING_PACK_CATALOG==="true" &&
    import.meta.env.VITE_STAGING_CATALOG_MIGRATION==="true" &&
    typeof window!=="undefined" && ["localhost","127.0.0.1"].includes(window.location.hostname);
  if(project!=="demo-rc1-catalog" && !staging) throw Error("Cible de reprise interdite.");
  const root=collection(db,catalogPath);
  const rows=(await getDocsFromServer(root)).docs.map(d=>({...d.data(),id:d.id,kind:d.get("kind")}));
  const plan=migrationPlan(rows);
  if(mode==="simulate") return plan;
  if(staging){
    const summary=plan.map(p=>p.pack.name+" "+p.pack.priceMonthly+" FCFA ("+p.state+")").join("\n");
    const expected=mode+" "+project;
    if(window.prompt(summary+"\nConfirmer en saisissant "+expected)!==expected) throw Error("Opération annulée.");
  }
  await runTransaction(db,async tx=>{
    const refs=plan.flatMap(p=>[doc(root,p.id),doc(root,p.versionId)]);
    const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
    const current=migrationPlan(snapshots.filter(s=>s.exists()).map(s=>({...s.data(),id:s.id,kind:s.get("kind")})));
    if(current.some((item,i)=>item.state!==plan[i].state)) throw Error("Catalogue modifié. Relancer la simulation.");
    const updatedAt=serverTimestamp();
    for(const p of current){
      const h=doc(root,p.id);
      if(mode==="rollback"){
        if(p.state==="published"||p.state==="draft")
          tx.update(h,{archived:true,sequence:p.state==="draft"?2:3,updatedAt});
        continue;
      }
      if(p.state==="archived") throw Error("Retour arrière enregistré.");
      if(mode==="prepare" && p.state==="absent")
        tx.set(h,{kind:"head",version:0,publishedId:null,draft:p.pack,sequence:1,archived:false,updatedAt});
      if(mode==="publish" && p.state==="absent") throw Error("Préparation requise.");
      if(mode==="publish" && p.state==="draft"){
        tx.set(doc(root,p.versionId),{kind:"version",packId:p.id,version:1,pack:p.pack,publishedAt:updatedAt});
        tx.update(h,{version:1,publishedId:p.versionId,draft:null,sequence:2,updatedAt});
      }
    }
  });
  return migrateCatalog(db);
}
