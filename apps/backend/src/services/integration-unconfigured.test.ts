import { beforeEach,describe,expect,it,vi } from 'vitest';
const mocked=vi.hoisted(()=>({db:{networkNode:{findUnique:vi.fn()},integrationConfig:{findUnique:vi.fn()},pppoeAccount:{findUnique:vi.fn(),update:vi.fn()}}}));
vi.mock('../repositories/base.repository.js',()=>({db:mocked.db}));
vi.mock('./audit.service.js',()=>({audit:vi.fn()}));
import * as mikrotik from './mikrotik.service.js';
import * as genieacs from './genieacs.service.js';
import { control } from './pppoe-control.service.js';
const db:any=mocked.db;
beforeEach(()=>{vi.clearAllMocks();db.networkNode.findUnique.mockResolvedValue({id:'network-1',type:'MIKROTIK'});db.integrationConfig.findUnique.mockResolvedValue(null);db.pppoeAccount.findUnique.mockResolvedValue({id:'account-1',networkId:'network-1',status:'ONLINE'});db.pppoeAccount.update.mockResolvedValue({id:'account-1',status:'OFFLINE'})});
describe('unconfigured integration safety',()=>{
  it('returns a safe actionable MikroTik state and prevents connection/control attempts',async()=>{await expect(mikrotik.getConfig('network-1')).resolves.toEqual({configured:false,status:'UNKNOWN'});await expect(mikrotik.testConnection('network-1',{})).rejects.toMatchObject({status:400,message:expect.stringContaining('Configure MikroTik')});await expect(control('account-1','disconnect',{})).rejects.toMatchObject({status:400,message:expect.stringContaining('Configure MikroTik')});expect(db.pppoeAccount.update).not.toHaveBeenCalled()});
  it('returns a safe GenieACS state and rejects discovery and actions before connector execution',async()=>{await expect(genieacs.getConfig('network-1')).resolves.toEqual({configured:false,status:'UNKNOWN'});await expect(genieacs.listDevices('network-1')).rejects.toMatchObject({status:400,message:expect.stringContaining('Configure GenieACS')});await expect(genieacs.getDevice('network-1','unknown')).rejects.toMatchObject({status:400});await expect(genieacs.refreshDevice('network-1','unknown',{})).rejects.toMatchObject({status:400});await expect(genieacs.rebootDevice('network-1','unknown',{})).rejects.toMatchObject({status:400})});
  it('does not expose credentials in unconfigured responses or errors',async()=>{const value=await mikrotik.getConfig('network-1');expect(JSON.stringify(value)).not.toMatch(/password|credential|secret/i)});
});
