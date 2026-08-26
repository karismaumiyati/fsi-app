import { describe, expect, it } from "vitest";
import { connectionClass, relatedTopology, serverNetwork } from "./map-model";
const points:any[]=[{id:"s",type:"SERVER"},{id:"d",type:"ODC"},{id:"p",type:"ODP"},{id:"o",type:"ODP"},{id:"j",type:"JOIN_CLOSURE"}];
const mappings:any[]=[{id:"a",sourcePointType:"SERVER",sourcePointId:"s",destinationPointType:"ODC",destinationPointId:"d",connectionType:"ODC_PATH"},{id:"b",sourcePointType:"ODC",sourcePointId:"d",destinationPointType:"ODP",destinationPointId:"p",connectionType:"ODP_PATH"},{id:"c",sourcePointType:"ODP",sourcePointId:"p",destinationPointType:"JOIN_CLOSURE",destinationPointId:"j",connectionType:"DEVICE_PATH"}];
describe("map topology model",()=>{
 it("filters only the selected server's stored network",()=>{const model=serverNetwork("s",points,mappings);expect(model.points.map(x=>x.id)).toEqual(["s","d","p","j"]);expect(model.mappings).toHaveLength(3);expect(model.orphans.map(x=>x.id)).toEqual(["o"])});
 it("filters from a selected ODC and its related ODP topology",()=>{const model=relatedTopology("ODC","d",points,mappings);expect(model.points.map(x=>x.id)).toEqual(["s","d","p","j"]);expect(model.mappings).toHaveLength(3)});
 it("filters from a selected ODP and its related topology",()=>{const model=relatedTopology("ODP","p",points,mappings);expect(model.points.map(x=>x.id)).toEqual(["s","d","p","j"]);expect(model.mappings).toHaveLength(3)});
 it("does not render a path without a stored mapping",()=>expect(serverNetwork("s",points,[]).mappings).toEqual([]));
 it("keeps connection treatments distinct",()=>expect([connectionClass("ODC_PATH"),connectionClass("ODP_PATH"),connectionClass("DEVICE_PATH")]).toEqual(["odc","odp","device"]));
});
