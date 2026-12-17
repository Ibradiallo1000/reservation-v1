// Offline only. Run with vite-node against the private REST snapshot directory.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {migrationPlan} from "../src/modules/plateforme/pages/catalogMigration";
const folder=process.env.TELIYA_CATALOG_BACKUP;
if(!folder) throw Error("TELIYA_CATALOG_BACKUP requis");
const data=readFileSync(join(folder,"catalogue.json"));
const hashes=JSON.parse(readFileSync(join(folder,"sha256.json"),"utf8"));
if(createHash("sha256").update(data).digest("hex")!==hashes["catalogue.json"]) throw Error("Empreinte invalide");
const backup=JSON.parse(data.toString("utf8"));
if(backup.project!=="teliya-staging-36e37") throw Error("Projet incorrect");
function decode(v:any):any {
  if(v.mapValue) return Object.fromEntries(Object.entries(v.mapValue.fields??{}).map(([k,x])=>[k,decode(x)]));
  if(v.arrayValue) return (v.arrayValue.values??[]).map(decode);
  if("integerValue" in v) return Number(v.integerValue);
  return Object.values(v)[0];
}
const rows=backup.collections.commercialPlanVersions.map((d:any)=>({...decode({mapValue:d}),id:d.name.split("/").pop()}));
console.log("Simulation locale. Documents conservés",rows.length);
for(const item of migrationPlan(rows)) console.log(item.id,item.state,item.pack.priceMonthly);
