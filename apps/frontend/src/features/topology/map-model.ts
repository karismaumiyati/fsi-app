import type { MappingPoint, TopologyMapping, TopologyPointType } from "../../repositories/demo";

export const pointKey = (type: string, id: string) => `${type}:${id}`;
export function relatedTopology(rootType: string, rootId: string, points: MappingPoint[], mappings: TopologyMapping[]) {
  const included = new Set([pointKey(rootType, rootId)]);
  const visibleMappings: TopologyMapping[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const mapping of mappings) {
      const source = pointKey(mapping.sourcePointType, mapping.sourcePointId);
      const destination = pointKey(mapping.destinationPointType, mapping.destinationPointId);
      if (included.has(source) && !included.has(destination)) { included.add(destination); visibleMappings.push(mapping); changed = true; }
      else if (included.has(destination) && !included.has(source)) { included.add(source); visibleMappings.push(mapping); changed = true; }
      else if (included.has(source) && included.has(destination) && !visibleMappings.includes(mapping)) visibleMappings.push(mapping);
    }
  }
  const selected = points.filter(point => included.has(pointKey(point.type, point.id)));
  const orphanTypes: TopologyPointType[] = ["ODC", "ODP", "JOIN_CLOSURE", "CLIENT"];
  const orphans = points.filter(point => orphanTypes.includes(point.type) && !included.has(pointKey(point.type, point.id)));
  return { points: selected, mappings: visibleMappings, orphans };
}

export const serverNetwork = (serverId: string, points: MappingPoint[], mappings: TopologyMapping[]) =>
  relatedTopology("SERVER", serverId, points, mappings);

export const isMappable = (point: MappingPoint) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude);
export const connectionClass = (type: string) => /ODC|FEEDER/i.test(type) ? "odc" : /ODP|DISTRIBUTION/i.test(type) ? "odp" : "device";
