import { collection, doc, runTransaction, serverTimestamp, type Firestore } from "firebase/firestore";
import { validatePack, type Pack, type Head } from "./packDraft";

export const catalogPath = "commercialPlanVersions";
type Action = {type:"save"; pack:Pack} | {type:"publish"|"archive"};

export async function changePack(db:Firestore, head:Head|undefined, action:Action) {
  const root=collection(db,catalogPath);
  const ref=head ? doc(root,head.id) : doc(root);
  const version=doc(root);
  await runTransaction(db, async tx=>{
    const snap=await tx.get(ref);
    const old=snap.data();
    if (old?.sequence!==head?.sequence || old?.archived || (head && !old))
      throw Error("Ce pack a changé. Rechargez sa dernière version.");
    const updatedAt=serverTimestamp();
    const sequence=(old?.sequence ?? 0)+1;
    if(action.type==="save"){
      const draft={...action.pack,name:action.pack.name.trim(),description:action.pack.description.trim()};
      const problem=validatePack(draft);
      if(problem) throw Error(problem);
      tx.set(ref,{kind:"head",version:old?.version??0,publishedId:old?.publishedId??null,
        draft,archived:false,updatedAt,sequence});
    } else if(action.type==="archive"){
      tx.update(ref,{archived:true,updatedAt,sequence});
    } else {
      if(!old?.draft || validatePack(old.draft)) throw Error("Brouillon invalide.");
      tx.set(version,{kind:"version",packId:ref.id,version:old.version+1,pack:old.draft,publishedAt:updatedAt});
      tx.update(ref,{draft:null,publishedId:version.id,version:old.version+1,updatedAt,sequence});
    }
  });
  return ref.id;
}
