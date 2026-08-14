import { beforeEach,describe,expect,it,vi } from 'vitest';
const mocked=vi.hoisted(()=>({db:{networkNode:{findFirst:vi.fn(),count:vi.fn(),delete:vi.fn()},olt:{findUnique:vi.fn(),delete:vi.fn()},topologyMapping:{count:vi.fn()}}}));
const db:any=mocked.db;
vi.mock('../repositories/base.repository.js',()=>({db:mocked.db}));
vi.mock('./audit.service.js',()=>({audit:vi.fn()}));
import { topology } from './topology.service.js';
import { remove as removeOlt } from './olt.service.js';
const point={id:'point-1',code:'POINT',name:'Point',latitude:null,longitude:null,status:'UNKNOWN'};
beforeEach(()=>{vi.clearAllMocks();db.networkNode.findFirst.mockResolvedValue(point);db.networkNode.count.mockResolvedValue(0);db.networkNode.delete.mockResolvedValue(point);db.olt.findUnique.mockResolvedValue({...point,name:'OLT'});db.olt.delete.mockResolvedValue(point);db.topologyMapping.count.mockResolvedValue(1)});
describe('topology mapping delete integrity',()=>{
  it.each(['server','odc','odp','join_closure'] as const)('blocks deletion of a mapped %s',async kind=>{await expect(topology(kind).delete('point-1',{})).rejects.toMatchObject({status:409});expect(db.networkNode.delete).not.toHaveBeenCalled()});
  it('blocks deletion of a mapped OLT after preserving its ODC protection',async()=>{await expect(removeOlt('point-1',{})).rejects.toMatchObject({status:409});expect(db.olt.delete).not.toHaveBeenCalled()});
});
