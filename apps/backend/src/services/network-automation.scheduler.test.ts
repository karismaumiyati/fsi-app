import { describe,expect,it,vi } from 'vitest';
import { NetworkAutomationScheduler } from './network-automation.scheduler.js';

const account={id:'account-1',customerId:'customer-1',status:'MAINTENANCE'};
const setup=(overrides:any={})=>{const execute=vi.fn(async()=>undefined),writeAudit=vi.fn(async()=>undefined),persist=vi.fn(async()=>undefined);const scheduler=new NetworkAutomationScheduler({listAccounts:async()=>[account],latestInvoice:async()=>({status:'PAID',dueDate:new Date('2026-08-01')}),execute,writeAudit,persist,now:()=>new Date('2026-08-14T00:00:00.000Z'),...overrides},true,60_000,3);return {scheduler,execute,writeAudit,persist}};
describe('network automation scheduler',()=>{
  it('executes ENABLE only for an eligible disabled account and persists status',async()=>{const {scheduler,execute,persist}=setup();const result=await scheduler.runOnce();expect(execute).toHaveBeenCalledWith('account-1','ENABLE');expect(result).toMatchObject({processed:1,executed:1,failed:0});expect(persist).toHaveBeenCalledWith(expect.objectContaining({lastExecutionAt:expect.any(String)}))});
  it('executes DISABLE only when suspension is required',async()=>{const {scheduler,execute}=setup({listAccounts:async()=>[{...account,status:'OFFLINE'}],latestInvoice:async()=>({status:'OVERDUE',dueDate:new Date('2026-08-01')})});await scheduler.runOnce();expect(execute).toHaveBeenCalledWith('account-1','DISABLE')});
  it('never acts on REVIEW_REQUIRED decisions',async()=>{const {scheduler,execute}=setup({latestInvoice:async()=>({status:'CANCELLED',dueDate:new Date('2026-08-01')})});await scheduler.runOnce();expect(execute).not.toHaveBeenCalled()});
  it('prevents duplicate actions inside the interval',async()=>{const {scheduler,execute,writeAudit}=setup();await scheduler.runOnce();await scheduler.runOnce();expect(execute).toHaveBeenCalledTimes(1);expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({action:'AUTOMATION_SKIPPED_DUPLICATE'}))});
  it('contains execution failures and records a safe failure audit',async()=>{const {scheduler,writeAudit}=setup({execute:async()=>{throw new Error('router credential must not be retained') }});const result=await scheduler.runOnce();expect(result).toMatchObject({processed:1,executed:0,failed:1});expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({action:'AUTOMATION_FAILURE',result:'NONE'}))});
});
