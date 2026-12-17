import React, { useState } from "react";
import { usePackCatalog, useCommercialHistory } from "./usePackCatalog";
import { Layers, Plus, Save, SlidersHorizontal, Ticket, Wallet } from "lucide-react";
import { db } from "@/firebaseConfig";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { changePack } from "./packStore";
import { amounts, blankPack, features, support, type Head, type Amount, type Pack, type Revision } from "./packDraft";

const field="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:bg-slate-100 dark:bg-slate-900 dark:border-slate-600";
const grid="grid gap-3 sm:grid-cols-2";
const number=(n:number|null)=>n===null ? "—" : n.toLocaleString("fr-FR",{maximumFractionDigits:12});
const money=(n:number|null)=>n===null ? "—" : number(n)+" FCFA";
const title="mb-3 flex items-center gap-2 font-semibold text-base";
const label="text-xs font-medium text-slate-600 dark:text-slate-300";

export function PackSummary({pack:p}:{pack:Pack}) {
  const rows=[
    ["Opérations / mois",p.includedOperations===null?"Illimité":number(p.includedOperations)],["Dépassement / opération",money(p.overage)],
    ["Agences",p.maxAgences===0?"Illimité":number(p.maxAgences)],
    ["Commission digitale",p.features.onlineBooking ? (p.digitalFeePercent===null?"—":String(p.digitalFeePercent).replace(".",",")+" %"):"Sans objet"],
    ["Guichet / billet",p.features.guichet?money(p.feeGuichet):"Sans objet"],
    ["Minimum / mois",money(p.minimumMonthly)],["Support",support[p.supportLevel as keyof typeof support] ?? "—"],
    ["Essai gratuit",p.isTrial?number(p.trialDurationDays)+" j":"Désactivé"]
  ];
  return <Card className="min-w-0 overflow-hidden shadow-sm">
    <div className="bg-slate-900 p-5 text-white">
      <div className="text-xs font-medium uppercase tracking-widest text-orange-300">Pack commercial</div>
      <h2 className="mt-2 break-words text-xl font-semibold">{p.name || "Nouveau pack"}</h2>
      <p className="mt-1 break-words text-sm text-slate-300">{p.description}</p>
      <p className="mt-4 text-xl font-bold">{money(p.priceMonthly)} <span className="text-xs font-normal text-slate-300">/ mois</span></p>
    </div>
    <dl className="divide-y divide-slate-100 px-5 py-2 text-sm dark:divide-slate-700">
      {rows.map(([k,v])=><div key={k} className="flex flex-wrap justify-between gap-1 py-2">
        <dt className="text-slate-500 dark:text-slate-300">{k}</dt><dd className="font-medium tabular-nums">{v}</dd>
      </div>)}
    </dl>
    <div className="flex flex-wrap gap-1 px-5 pb-4">
      {Object.entries(features).filter(([k])=>p.features[k as keyof typeof features]).map(([k,v])=>
        <span key={k} className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">{v}</span>)}
    </div>
  </Card>;
}

const tabs=["Packs","Extensions","Services","Historique"] as const;

export default function PackStudio(){
  const {heads,versions,error:loadError,loading}=usePackCatalog();
  const [tab,setTab]=useState<typeof tabs[number]>("Packs");
  const archive=useCommercialHistory(tab==="Historique"?"commercialPlanVersions":
    tab==="Extensions"?"commercialAddons":tab==="Services"?"commercialServices":undefined);
  const historyView=<Card className="space-y-3 p-4 text-sm">
    <b>Catalogue historique · consultation uniquement</b>
    {!archive?<p>Chargement…</p>:archive.failed?<p role="alert">Lecture de l’historique impossible.</p>:
      !archive.items.length?<p>Aucun élément historique.</p>:archive.items.map(item=>
        <div key={item.id} className="border-t pt-2">
          <strong>{item.name}{item.version!==null && " · v"+item.version}</strong>
          <p>{item.published?"Publié à l’origine":"Non publié"}
            {item.amount!==null && " · "+item.amount.toLocaleString("fr-FR")+" FCFA/mois"}
            {item.trial!==null && " · Essai de "+item.trial+" jours"}</p>
          {item.modules.length>0 && <p className="break-words">{item.modules.join(" · ")}</p>}
        </div>)}
  </Card>;
  const [current,setCurrent]=useState<Head>();
  const [draft,setDraft]=useState(()=>blankPack());
  const [limited,setLimited]=useState(false);
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [detail,setDetail]=useState<Revision>();
  async function runMigration(){
    if(busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const {migrateCatalog}=await import("./catalogMigration");
      const preview=await migrateCatalog(db);
      const summary=preview.map(p=>p.pack.name+" : "+p.state).join(" · ");
      const action=window.prompt(summary+"\nAction (simulate, prepare, publish ou rollback)", "simulate");
      if(!action || action==="simulate"){setNotice(summary);return;}
      if(action!=="prepare" && action!=="publish" && action!=="rollback") throw Error("Action inconnue.");
      const result=await migrateCatalog(db,action);
      setNotice(result.map(p=>p.pack.name+" : "+p.state).join(" · "));
    } catch(err){setError(err instanceof Error?err.message:"Reprise impossible.");}
    finally{setBusy(false);}
  }
  function change(patch:Partial<Pack>){setDraft(old=>({...old,...patch}));setError("");}
  function open(pack:Pack,head?:Head){
    setCurrent(head); setLimited(pack.includedOperations!==null); setDraft(pack); setEditing(true); setError(""); setNotice("");
  }
  async function act(head:Head|undefined,action:Parameters<typeof changePack>[2]){
    if(busy) return;
    if(action.type==="archive" && !window.confirm("Retirer ce pack des nouvelles souscriptions ? Les contrats existants seront conservés."))return;
    if(action.type==="publish" && !window.confirm("Publier cette version pour les nouvelles compagnies ?"))return;
    setBusy(true); setError(""); setNotice("");
    try{
      await changePack(db,head,action);
      setEditing(false);
      setNotice(action.type==="save"?"Brouillon enregistré.":action.type==="publish"?"Nouvelle version publiée.":"Pack archivé.");
    } catch(err){setError(err instanceof Error?err.message:"Enregistrement impossible.");}
    finally{setBusy(false);}
  }
  function save(e:React.FormEvent){ e.preventDefault(); void act(current,{type:"save",pack:draft}); }

  if(!editing) return <main className="mx-auto max-w-6xl space-y-5 p-4 pb-24 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      {import.meta.env.DEV && import.meta.env.MODE==="staging" &&
        import.meta.env.VITE_STAGING_CATALOG_MIGRATION==="true" &&
        <Button disabled={busy||loading||!!loadError} onClick={runMigration}>Simulation et reprise Staging</Button>}
      <h1 className="text-2xl font-bold">Plans et tarifs</h1>
      {tab==="Packs"&&<Button disabled={busy||!!loadError||loading} onClick={()=>open(blankPack())}><Plus size={16}/>Nouveau pack</Button>}
    </header>
    <nav aria-label="Catalogue" className="flex gap-2 overflow-x-auto border-b">
      {tabs.map(t=><button key={t} aria-current={tab===t?"page":undefined}
        className={"border-b-2 px-2 py-3 text-sm font-semibold "+(tab===t?"border-orange-500 text-orange-700":"border-transparent text-slate-500")}
        onClick={()=>{setTab(t);setDetail(undefined);setNotice("");setError("");}}>{t}</button>)}
    </nav>
    {(loadError||error)&&<p role="alert" className="text-red-700">{loadError||error}</p>}
    {notice&&<p role="status" className="text-emerald-700">{notice}</p>}
    {loading?<p>Chargement…</p>:tab==="Packs"?<>
      <div className="grid gap-4 lg:grid-cols-2">
        {heads.filter(h=>!h.archived).map(h=>{
          const live=versions.find(v=>v.id===h.publishedId);
          const p=h.draft??live?.pack;
          if(!p)return null;
          return <section key={h.id} className="min-w-0 space-y-2">
            <div className="flex flex-wrap gap-2 text-sm font-medium">
              {live&&<span className="text-emerald-700">Publié · v{h.version}</span>}
              {h.draft&&<span className="text-amber-700">Aperçu du brouillon · v{h.version+1}</span>}
            </div>
            <PackSummary pack={p}/>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={busy} onClick={()=>open(p,h)}>Modifier</Button>
              {h.draft&&<Button size="sm" disabled={busy} onClick={()=>act(h,{type:"publish"})}>Publier</Button>}
              <Button size="sm" variant="ghost" disabled={busy} onClick={()=>act(h,{type:"archive"})}>Archiver</Button>
            </div>
          </section>;
        })}
      </div>
      {!heads.some(h=>!h.archived)&&!loadError&&<p>Aucun pack actif. Choisissez un modèle ou créez un pack.</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        Modèles
        {(["standard","premium"] as const).map(k=><Button key={k} size="sm" variant="secondary" disabled={busy||!!loadError}
          onClick={()=>open(blankPack(k))}>{blankPack(k).name}</Button>)}
      </div>
    </>:tab==="Historique"?<div className={grid}>
      <div className="min-w-0 space-y-2">
        {!versions.length&&<p>Aucune version du nouveau catalogue.</p>}
        {versions.map(v=>{
          const head=heads.find(h=>h.id===v.packId);
          return <button key={v.id} className="flex w-full flex-wrap justify-between gap-2 rounded-xl border p-3 text-left text-sm"
            onClick={()=>setDetail(v)}><b className="break-all">{v.pack.name} · v{v.version}</b>
            {head?.archived?"Archivé":head?.publishedId===v.id?"En vigueur":"Ancienne version"}</button>;
        })}
        {heads.filter(h=>h.archived&&h.draft).map(h=><p key={h.id}>Brouillon archivé · {h.draft?.name}</p>)}
      </div>
      {historyView}
      {detail&&<PackSummary pack={detail.pack}/>}
    </div>:historyView}
  </main>;

  function numeric(k:Amount){
    const disabled=(k==="digitalFeePercent"&&!draft.features.onlineBooking)||(k==="feeGuichet"&&!draft.features.guichet);
    return <label key={k} className={label}>{amounts[k]}
      <input className={field} type="number" min={k==="includedOperations"?1:0} step={k==="digitalFeePercent"?"any":"1"}
        max={k==="digitalFeePercent"?100:undefined} disabled={disabled} required={!disabled}
        placeholder={disabled?"Sans objet":"À définir"} value={disabled?"":draft[k]??""}
        onChange={e=>change({[k]:e.target.value===""?null:e.target.valueAsNumber})}/>
    </label>;
  }
  return <main className="mx-auto max-w-6xl space-y-4 px-3 pt-3 pb-24 text-slate-900 dark:text-white sm:px-6 sm:pt-6">
    <h1 className="text-2xl font-bold">{current?"Modifier le pack":"Nouveau pack"}</h1>
    <form onSubmit={save} className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <Card className="space-y-3 p-4 shadow-sm sm:p-5">
          <h2 className={title}><Layers size={18} className="text-orange-500"/>Offre et conditions</h2>
          <div className={grid}>
            <label className={label}>Nom du pack<input maxLength={100} required className={field} value={draft.name} onChange={e=>change({name:e.target.value})}/></label>
            <label className={label}>Niveau de support<select required className={field} value={draft.supportLevel} onChange={e=>change({supportLevel:e.target.value})}>
              <option value="">Choisir le support</option>
              {Object.entries(support).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select></label>
          </div>
          <label className={label+" block"}>Description<textarea maxLength={1000} rows={2} className={field} value={draft.description} onChange={e=>change({description:e.target.value})}/></label>
          <div className={grid}>{numeric("priceMonthly")}{numeric("maxAgences")}</div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-orange-500"
            checked={!limited}
            onChange={e=>{setLimited(!e.target.checked);change({includedOperations:null,overage:e.target.checked?null:0});}}/>Opérations illimitées</label>
          {limited&&<div className={grid}>{numeric("includedOperations")}{numeric("overage")}</div>}
        </Card>
        <Card className="space-y-3 p-4 shadow-sm sm:p-5">
          <h2 className={title}><SlidersHorizontal size={18} className="text-orange-500"/>Fonctionnalités incluses</h2>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(features) as (keyof typeof features)[]).map(k=>
              <label key={k} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input type="checkbox" className="accent-orange-500" checked={draft.features[k]}
                  onChange={e=>change({features:{...draft.features,[k]:e.target.checked}})}/>{features[k]}
              </label>)}
          </div>
          {draft.features.onlineBooking&&!draft.features.publicPage&&<p role="alert" className="text-sm text-red-600">Activez la page publique pour la réservation en ligne.</p>}
          <h2 className={title+" pt-2"}><Wallet size={18} className="text-orange-500"/>Commissions et frais</h2>
          <div className={grid}>{numeric("digitalFeePercent")}{numeric("feeGuichet")}{numeric("minimumMonthly")}</div>
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4 shadow-sm sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Ticket size={18} className="text-orange-500"/>Essai gratuit</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-orange-500" checked={draft.isTrial}
            onChange={e=>change({isTrial:e.target.checked,trialDurationDays:e.target.checked?30:null})}/>Proposer un essai</label>
          {draft.isTrial&&<label className={label}>Durée en jours<input required min="1" step="1" type="number" className={field}
            value={draft.trialDurationDays??""} onChange={e=>change({trialDurationDays:e.target.value?e.target.valueAsNumber:null})}/></label>}
        </Card>
      </div>
      <aside className="min-w-0 space-y-3 xl:sticky xl:top-20">
        <PackSummary pack={draft}/>
        {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
        <Button className="w-full" type="submit" disabled={busy}><Save size={16}/>Enregistrer le brouillon</Button>
        <Button type="button" className="w-full" variant="secondary" disabled={busy} onClick={()=>{setEditing(false);setError("");}}>Annuler</Button>
      </aside>
    </form>
  </main>;
}
