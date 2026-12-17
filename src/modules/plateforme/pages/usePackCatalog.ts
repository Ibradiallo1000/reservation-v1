import { historicalItem, type Source } from "./catalogHistory";
import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/firebaseConfig";
import { catalogPath } from "./packStore";
import { activeOffers, type Head, type Revision } from "./packDraft";

export function usePackCatalog(enabled=true) {
  const [heads,setHeads]=useState<Head[]>([]);
  const [versions,setVersions]=useState<Revision[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(enabled);
  useEffect(()=>{
    if(!enabled) return;
    return onSnapshot(collection(db,catalogPath), snapshot=>{
      const rows=snapshot.docs.map(d=>({...d.data(),id:d.id,kind:d.get("kind")}));
      setHeads(rows.filter(r=>r.kind==="head") as unknown as Head[]);
      setVersions((rows.filter(r=>r.kind==="version") as unknown as Revision[]).sort((a,b)=>b.version-a.version));
      setLoading(false);
    },()=>{
      setError("Lecture du catalogue impossible. Vérifiez les droits plateforme.");
      setHeads([]); setVersions([]); setLoading(false);
    });
  },[enabled]);
  return {heads,versions,offers:activeOffers(heads,versions),error,loading};
}

export function useCommercialHistory(source?:Source) {
  const [result,setResult]=useState<{source:Source; items:ReturnType<typeof historicalItem>[]; failed:boolean}>();
  useEffect(()=>{
    if(!source) return;
    setResult(undefined);
    return onSnapshot(collection(db,source),snapshot=>{
      const rows=snapshot.docs.filter(d=>source!=="commercialPlanVersions" || d.get("kind")==="commercial_plan_version");
      setResult({source,items:rows.map(d=>historicalItem(d.id,d.data())),failed:false});
    },()=>setResult({source,items:[],failed:true}));
  },[source]);
  return result?.source===source?result:undefined;
}
