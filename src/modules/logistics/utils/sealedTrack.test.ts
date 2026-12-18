import { expect, it } from "vitest";
import { generateTrackingToken, buildPublicTrackUrl } from "./shipmentTrackingCrypto";
import { sealTrack, openTrack } from "./sealedTrack";
import { Bytes } from "firebase/firestore";

it("limite le suivi au lien individuel et ne sérialise aucune donnée client",async()=>{
  const id="Qwerty234567",token=generateTrackingToken();
  const url=new URL(buildPublicTrackUrl("https://example.test",id,token));
  expect(url.search).toBe("");
  expect(url.hash).toBe("#token="+token);
  const content={currentAgencyName:"Départ",destinationAgencyName:"Arrivée",clientStatusLabel:"En transit",
    timelineLines:[{text:"Départ",done:true}],receiverName:"secret",phone:"private",amount:123};
  const row={...await sealTrack(id,"a",token,content),updatedAt:null};
  expect(Object.keys(row).sort()).toEqual(["ciphertext","companyId","iv","updatedAt","version"]);
  expect(await openTrack(id,row,token)).toEqual({currentAgencyName:"Départ",destinationAgencyName:"Arrivée",
    clientStatusLabel:"En transit",timelineLines:[{text:"Départ",done:true}]});
  await expect(openTrack(id,row,"1234")).rejects.toThrow();
  await expect(openTrack(id,row,generateTrackingToken())).rejects.toThrow();
  await expect(openTrack(id,{...row,companyId:"b"},token)).rejects.toThrow();
  await expect(openTrack("other",row,token)).rejects.toThrow();
  const changed=row.ciphertext.toUint8Array().slice();
  changed[0]^=1;
  await expect(openTrack(id,{...row,ciphertext:Bytes.fromUint8Array(changed)},token)).rejects.toThrow();
});
