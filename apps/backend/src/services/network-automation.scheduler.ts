import { env } from '../config/env.js';
import { db } from '../repositories/base.repository.js';
import { audit } from './audit.service.js';
import { desiredNetworkAccessState } from './billing-network-rule.logic.js';
import { networkAccessStatus, type NetworkAccessStatus } from './network-access.logic.js';
import { NetworkAutomationRunner, productionAutomationAudit } from './network-automation.runner.js';
import { control } from './pppoe-control.service.js';

const settingKey='network_automation_scheduler';
export type SchedulerStatus={enabled:boolean;intervalMs:number;running:boolean;lastExecutionAt?:string;lastExecutionResult?:{processed:number;executed:number;duplicates:number;failed:number}};
type Account={id:string;customerId:string;status:string};
type Invoice={status:string;dueDate:Date}|null;
type Dependencies={listAccounts:()=>Promise<Account[]>;latestInvoice:(customerId:string)=>Promise<Invoice>;execute:(accountId:string,action:'ENABLE'|'DISABLE')=>Promise<unknown>;writeAudit:(event:any)=>Promise<unknown>;persist:(value:SchedulerStatus)=>Promise<void>;now:()=>Date};

export class NetworkAutomationScheduler {
  private timer?:NodeJS.Timeout; private active=false; private state:SchedulerStatus;
  private runner:NetworkAutomationRunner;
  constructor(private readonly deps:Dependencies,enabled=false,intervalMs=300_000,private readonly graceDays=3){this.state={enabled,intervalMs,running:false};this.runner=new NetworkAutomationRunner(deps.execute,deps.writeAudit,intervalMs)}
  async status(){return this.state.lastExecutionAt?this.state:(await this.load())||this.state}
  private async load(){const value=await db.systemSetting.findUnique({where:{key:settingKey}});return value?.value as unknown as SchedulerStatus|undefined}
  private async save(){await this.deps.persist(this.state)}
  start(){if(!this.state.enabled||this.timer)return;void this.runOnce().catch(()=>undefined);this.timer=setInterval(()=>void this.runOnce().catch(()=>undefined),this.state.intervalMs);this.timer.unref()}
  stop(){if(this.timer)clearInterval(this.timer);this.timer=undefined}
  async runOnce(){if(this.active)return this.state.lastExecutionResult;this.active=true;this.state.running=true;let processed=0,executed=0,duplicates=0,failed=0;try{for(const account of await this.deps.listAccounts()){processed++;try{const invoice=await this.deps.latestInvoice(account.customerId);const desired=desiredNetworkAccessState({invoiceStatus:invoice?.status||'UNKNOWN',dueDate:invoice?.dueDate,graceDays:this.graceDays,now:this.deps.now()});const outcome=await this.runner.run({accountId:account.id,desired,current:networkAccessStatus(account.status) as NetworkAccessStatus});if(outcome.executed)executed++;if(outcome.duplicate)duplicates++}catch{failed++;try{await this.deps.writeAudit({action:'AUTOMATION_FAILURE',accountId:account.id,desired:'REVIEW_REQUIRED',current:'UNKNOWN',result:'NONE'})}catch{}}}}finally{this.active=false;this.state={...this.state,running:false,lastExecutionAt:this.deps.now().toISOString(),lastExecutionResult:{processed,executed,duplicates,failed}};try{await this.save()}catch{}}return this.state.lastExecutionResult}
}

const dependencies:Dependencies={
  listAccounts:()=>db.pppoeAccount.findMany({select:{id:true,customerId:true,status:true}}),
  latestInvoice:customerId=>db.invoice.findFirst({where:{customerId},orderBy:{dueDate:'desc'},select:{status:true,dueDate:true}}),
  execute:(accountId,action)=>control(accountId,action==='ENABLE'?'enable':'disable',{}),
  writeAudit:productionAutomationAudit({}),
  persist:value=>db.systemSetting.upsert({where:{key:settingKey},create:{key:settingKey,value:value as any},update:{value:value as any}}).then(()=>undefined),
  now:()=>new Date(),
};
export const networkAutomationScheduler=new NetworkAutomationScheduler(dependencies,env.NETWORK_AUTOMATION_ENABLED,env.NETWORK_AUTOMATION_INTERVAL_MS,env.NETWORK_AUTOMATION_GRACE_DAYS);
