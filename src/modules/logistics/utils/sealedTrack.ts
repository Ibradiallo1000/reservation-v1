import { Bytes } from "firebase/firestore";
import type { ClientTrackPayload, PublicShipmentTrackDoc } from "../domain/publicShipmentTrack.types";

const utf8 = new TextEncoder();
async function trackingKey(token:string) {
  if(!/^[a-f0-9]{48}$/.test(token)) throw Error("Code de suivi incorrect.");
  const key = await crypto.subtle.digest("SHA-256",utf8.encode("teliya/track/v3/"+token));
  return crypto.subtle.importKey("raw",key,"AES-GCM",false,["encrypt","decrypt"]);
}

function binding(id:string, companyId:string){
  return utf8.encode(JSON.stringify([3,id,companyId]));
}

export async function sealTrack(id:string,companyId:string,token:string,details:ClientTrackPayload){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const payload:ClientTrackPayload={
    clientStatusLabel:details.clientStatusLabel,
    currentAgencyName:details.currentAgencyName,
    destinationAgencyName:details.destinationAgencyName,
    timelineLines:details.timelineLines.map(({text,sub,done})=>({text,sub,done})),
  };
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:binding(id,companyId)},
    await trackingKey(token),utf8.encode(JSON.stringify(payload)));
  return {companyId,version:3 as const,iv:Bytes.fromUint8Array(iv),ciphertext:Bytes.fromUint8Array(new Uint8Array(ciphertext))};
}

export async function openTrack(id:string,row:PublicShipmentTrackDoc,token:string):Promise<ClientTrackPayload>{
  if(row.version!==3) throw Error("Suivi à renouveler.");
  const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(row.iv.toUint8Array()),
    additionalData:binding(id,row.companyId)},await trackingKey(token),new Uint8Array(row.ciphertext.toUint8Array()));
  const data=JSON.parse(new TextDecoder().decode(bytes));
  if(!Array.isArray(data.timelineLines)) throw Error("Suivi invalide.");
  return data;
}
