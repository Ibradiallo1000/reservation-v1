import React, {useEffect, useState} from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { getDocFromServer } from "firebase/firestore";
import { db } from "@/firebaseConfig";
import type { ClientTrackPayload, PublicShipmentTrackDoc } from "../domain/publicShipmentTrack.types";
import { publicShipmentTrackRef } from "../domain/firestorePaths";
import { openTrack } from "../utils/sealedTrack";

export default function TrackShipmentPage(){
  const { trackingPublicId="" }=useParams<{trackingPublicId:string}>();
  const location=useLocation();
  const token=new URLSearchParams(location.hash.slice(1)).get("token") ||
    new URLSearchParams(location.search).get("token") || "";
  return <ShipmentDetails key={location.key} id={trackingPublicId} token={token}/>;
}

function ShipmentDetails({id,token}:{id:string;token:string}){
  const [display,setDisplay]=useState<ClientTrackPayload|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    async function read(){
      if(!/^[A-Za-z0-9_-]{12,128}$/.test(id)||!token) throw Error();
      const snap=await getDocFromServer(publicShipmentTrackRef(db,id));
      if(!snap.exists()) throw Error();
      const details=await openTrack(id,snap.data() as PublicShipmentTrackDoc,token);
      if(active) setDisplay(details);
    }
    void read().catch(()=>{if(active) setFailed(true);});
    return ()=>{active=false;};
  },[id,token]);
  if(!display) return <div className="mx-auto max-w-md px-4 py-8">
    <h1 className="text-xl font-bold">Suivi d’envoi</h1>
    <p className="my-4" role="status">{failed
      ? "Suivi indisponible. Scannez le QR du reçu ou demandez un nouveau lien sécurisé à votre agence."
      : "Chargement du suivi…"}</p>
    <Link className="text-orange-700 underline" to="/track">Suivre un autre envoi</Link>
  </div>;

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Suivi d&apos;envoi</h1>
      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <p className="text-xs font-semibold uppercase text-gray-500">Statut</p>
        <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{display.clientStatusLabel}</p>
        <p className="mt-4 text-xs font-semibold uppercase text-gray-500">Agence actuelle</p>
        <p className="mt-1 text-sm text-gray-800 dark:text-gray-200">{display.currentAgencyName}</p>
        <p className="mt-4 text-xs font-semibold uppercase text-gray-500">Destination prévue</p>
        <p className="mt-1 text-sm text-gray-800 dark:text-gray-200">{display.destinationAgencyName}</p>
      </div>

      <div className="mt-6">
        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Parcours</h2>
        <ul className="mt-2 space-y-2">
          {display.timelineLines.length === 0 ? (
            <li className="text-sm text-gray-500">Aucun événement enregistré pour le moment.</li>
          ) : (
            [...display.timelineLines].reverse().map((e, i) => (
              <li
                key={`${e.sub ?? ""}-${i}`}
                className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-sm dark:border-gray-800 dark:bg-gray-950"
              >
                <div className="flex items-start gap-2">
                  <span className="shrink-0 text-base leading-none text-green-600 dark:text-green-400" aria-hidden>
                    {e.done ? "✓" : "○"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-gray-900 dark:text-gray-100">{e.text}</div>
                    {e.sub ? <div className="text-xs text-gray-600 dark:text-gray-400">{e.sub}</div> : null}
                  </div>
                </div>
              </li>
            ))
          )}
        </ul>
      </div>

      <Link to="/track" className="mt-8 inline-block text-sm text-orange-600 underline dark:text-orange-400">
        Suivre un autre envoi
      </Link>
    </div>
  );
}
