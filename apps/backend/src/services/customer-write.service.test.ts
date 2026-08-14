import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../repositories/base.repository.js';
import * as sessions from './pppoe-session.service.js';
import { createCustomerOperational, updateCustomerOperational } from './customer-write.service.js';

const projectionRow=(id='cus_1')=>({id,code:'CUS-001',name:'Ada',phone:'0812345678',email:null,address:'Jl. Aman 1',latitude:null,longitude:null,status:'ACTIVE',subscriptions:[],pppoeAccounts:[],invoices:[]});
const baseInput={code:'CUS-001',name:'Ada',phone:'0812345678',address:'Jl. Aman 1',status:'ACTIVE'};

describe('customer transactional write orchestration',()=>{
  afterEach(()=>vi.restoreAllMocks());
  const operationalRead=()=>{vi.spyOn(db.customer,'findFirst').mockResolvedValue(projectionRow() as any);vi.spyOn(sessions,'listSessions').mockResolvedValue([])};
  it('creates customer, active package, and PPPoE account atomically, then returns the operational contract',async()=>{
    const calls:any[]=[];
    const tx:any={customer:{create:vi.fn(async({data}:any)=>{calls.push(['customer',data]);return {id:'cus_1',code:data.code}})},customerPackage:{findFirst:vi.fn(),create:vi.fn(async(v:any)=>{calls.push(['package',v])})},pppoeAccount:{findFirst:vi.fn(),create:vi.fn(async(v:any)=>{calls.push(['pppoe',v])})},package:{findUnique:vi.fn(async()=>({id:'pkg_1',isActive:true,price:'150000'}))},networkNode:{findUnique:vi.fn(async()=>({id:'net_1',type:'MIKROTIK'}))},auditLog:{create:vi.fn()}};
    vi.spyOn(db,'$transaction').mockImplementation(async(fn:any)=>fn(tx)); operationalRead();
    const result=await createCustomerOperational({...baseInput,packageId:'pkg_1',pppoe:{username:'ada.fiber',password:'write-only',networkId:'net_1'}},{});
    expect(calls.map(x=>x[0])).toEqual(['customer','package','pppoe']); expect(calls[2][1].data.encryptedPassword).not.toBe('write-only');
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain('write-only'); expect(result).toMatchObject({customer:{id:'cus_1'},package:null,pppoe:null,network:null,session:null,billing:null,access:expect.any(Object)});
  });
  it('rolls back a failed create without committing customer, package, or PPPoE state',async()=>{
    const committed:any[]=[]; const staged:any[]=[];
    const tx:any={customer:{create:vi.fn(async(v:any)=>{staged.push(['customer',v]);return {id:'cus_1',code:v.data.code}})},customerPackage:{findFirst:vi.fn(),create:vi.fn(async(v:any)=>staged.push(['package',v]))},pppoeAccount:{findFirst:vi.fn(),create:vi.fn(async()=>{staged.push(['pppoe']);throw new Error('simulated PPPoE failure')})},package:{findUnique:vi.fn(async()=>({id:'pkg_1',isActive:true,price:'150000'}))},networkNode:{findUnique:vi.fn(async()=>({id:'net_1',type:'MIKROTIK'}))},auditLog:{create:vi.fn()}};
    vi.spyOn(db,'$transaction').mockImplementation(async(fn:any)=>{try{const value=await fn(tx);committed.push(...staged);return value}catch(error){staged.length=0;throw error}});
    await expect(createCustomerOperational({...baseInput,packageId:'pkg_1',pppoe:{username:'ada.fiber',password:'write-only',networkId:'net_1'}},{})).rejects.toThrow('simulated PPPoE failure');
    expect(committed).toEqual([]); expect(staged).toEqual([]);
  });
  it('rejects an invalid network before updating existing package or PPPoE values',async()=>{
    const tx:any={customer:{findFirst:vi.fn(async()=>({id:'cus_1',code:'CUS-001'})),update:vi.fn()},customerPackage:{findFirst:vi.fn(async()=>({id:'cp_1',packageId:'pkg_1'})),update:vi.fn(),create:vi.fn()},pppoeAccount:{findFirst:vi.fn(async()=>({id:'ppp_1',username:'old.user',networkId:'net_1',packageId:'pkg_1',status:'ONLINE'})),update:vi.fn(),create:vi.fn(),deleteMany:vi.fn()},package:{findUnique:vi.fn(async()=>({id:'pkg_2',isActive:true,price:'200000'}))},networkNode:{findUnique:vi.fn(async()=>null)},auditLog:{create:vi.fn()}};
    vi.spyOn(db,'$transaction').mockImplementation(async(fn:any)=>fn(tx));
    await expect(updateCustomerOperational('cus_1',{name:'Changed',packageId:'pkg_2',pppoe:{username:'new.user',networkId:'bad_net'}},{})).rejects.toThrow('MikroTik network is required');
    expect(tx.customer.update).not.toHaveBeenCalled(); expect(tx.customerPackage.update).not.toHaveBeenCalled(); expect(tx.pppoeAccount.update).not.toHaveBeenCalled();
  });
});
