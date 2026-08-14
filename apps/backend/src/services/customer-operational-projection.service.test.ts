import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../repositories/base.repository.js';
import * as sessions from './pppoe-session.service.js';
import { getCustomerOperational, listCustomerOperational, mapCustomerOperational } from './customer-operational-projection.service.js';

const base = (overrides:any={}) => ({
  id:'cus_1',code:'CUS-001',name:'Ada Customer',phone:'0812345678',email:'ada@example.test',address:'Jl. Aman 1',latitude:{toString:()=>'-6.2'},longitude:{toString:()=> '106.8'},status:'ACTIVE',
  subscriptions:[{package:{id:'pkg_1',name:'Fiber 50',bandwidthProfile:{id:'bp_1',name:'50/25',downloadMbps:50,uploadMbps:25}}}],
  pppoeAccounts:[{id:'ppp_1',username:'ada.fiber',status:'ONLINE',network:{id:'net_1',name:'Core Router',status:'ONLINE'}}],
  invoices:[{id:'inv_1',number:'INV-001',status:'PENDING',total:'150000.00',dueDate:new Date('2026-08-20T00:00:00Z'),paidAt:null,payments:[{id:'pay_1',status:'VERIFIED',amount:'150000.00',paidAt:new Date('2026-08-14T00:00:00Z')}]}],
  ...overrides,
});

describe('Customer operational projection', () => {
  afterEach(() => vi.restoreAllMocks());
  it('aggregates active package bandwidth, PPPoE network, billing, access, and one safe live session', () => {
    const result=mapCustomerOperational(base(),new Map([['ppp_1',{ipAddress:'10.20.30.40',uptime:'2h 14m'}]]));
    expect(result).toMatchObject({customer:{id:'cus_1',latitude:-6.2,longitude:106.8},package:{id:'pkg_1',bandwidthProfile:{id:'bp_1',downloadMbps:50,uploadMbps:25}},pppoe:{id:'ppp_1',username:'ada.fiber',operationalStatus:'ONLINE'},network:{id:'net_1',name:'Core Router'},session:{status:'ONLINE',ip:'10.20.30.40',uptime:'2h 14m'},billing:{status:'PENDING',latestInvoice:{id:'inv_1'},latestPayment:{id:'pay_1'}},access:{currentState:'ACTIVE',desiredState:'ACCESS_ELIGIBLE',warningState:null}});
  });

  it('represents absent relationships as null and never invents session data', () => {
    const result=mapCustomerOperational(base({subscriptions:[],pppoeAccounts:[],invoices:[]}),null);
    expect(result.package).toBeNull(); expect(result.pppoe).toBeNull(); expect(result.network).toBeNull(); expect(result.session).toBeNull(); expect(result.billing).toBeNull(); expect(result.access).toEqual({currentState:'UNKNOWN',desiredState:'REVIEW_REQUIRED',warningState:'REVIEW_REQUIRED'});
  });

  it('uses the canonical unavailable state for a configured customer when the session connector is unavailable', () => {
    const result=mapCustomerOperational(base(),null);
    expect(result.session).toEqual({status:'UNAVAILABLE'});
    expect(JSON.stringify(result)).not.toMatch(/password|encryptedPassword|mikrotikPassword|oltPassword|genieacsPassword|token|secret/i);
    expect(JSON.stringify(result)).not.toMatch(/10\.20\.30\.40|2h 14m/);
  });

  it('does not manufacture network information when an account has no resolved network', () => {
    const result=mapCustomerOperational(base({pppoeAccounts:[{id:'ppp_1',username:'ada.fiber',status:'OFFLINE',network:null}]}),new Map());
    expect(result.network).toBeNull(); expect(result.session).toBeNull(); expect(result.access.currentState).toBe('AVAILABLE');
  });

  it('uses the same operational contract for the Customer detail query', async () => {
    vi.spyOn(db.customer,'findFirst').mockResolvedValue(base() as any);
    vi.spyOn(sessions,'listSessions').mockResolvedValue([]);
    const result=await getCustomerOperational('cus_1');
    expect(result).toMatchObject({id:'cus_1',customer:{id:'cus_1'},package:{id:'pkg_1'},pppoe:{id:'ppp_1'},billing:{status:'PENDING'},access:{currentState:'ACTIVE'}});
    expect(db.customer.findFirst).toHaveBeenCalledTimes(1);
  });

  it('uses paginated, database-filtered list reads with a constant query count', async () => {
    vi.spyOn(db.customer,'findMany').mockResolvedValue([base(),base({id:'cus_2',code:'CUS-002',name:'Budi Customer'})] as any);
    vi.spyOn(db.customer,'count').mockResolvedValue(2);
    vi.spyOn(sessions,'listSessions').mockResolvedValue([]);
    const result=await listCustomerOperational({page:2,limit:25,search:'Budi',status:'ACTIVE',sortBy:'name',sortOrder:'asc'});
    expect(result.data).toHaveLength(2); expect(result.meta).toEqual({page:2,limit:25,total:2,totalPages:1});
    expect(db.customer.findMany).toHaveBeenCalledTimes(1); expect(db.customer.count).toHaveBeenCalledTimes(1); expect(sessions.listSessions).toHaveBeenCalledTimes(1);
    expect(db.customer.findMany).toHaveBeenCalledWith(expect.objectContaining({skip:25,take:25,orderBy:{name:'asc'},where:expect.objectContaining({status:'ACTIVE',OR:expect.any(Array)})}));
  });
});
