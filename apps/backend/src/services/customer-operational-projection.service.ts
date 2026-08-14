import { db } from '../repositories/base.repository.js';
import { env } from '../config/env.js';
import { desiredNetworkAccessState } from './billing-network-rule.logic.js';
import { networkAccessStatus } from './network-access.logic.js';
import * as sessions from './pppoe-session.service.js';
import { notFound } from '../utils/errors.js';

/** The only customer read-model returned by the customer list and detail APIs. */
export type CustomerOperationalView = {
  customer: { id:string; code:string; name:string; phone:string; email:string|null; address:string; latitude:number|null; longitude:number|null; status:string };
  package: { id:string; name:string; bandwidthProfile:{ id:string; name:string; downloadMbps:number; uploadMbps:number }|null }|null;
  pppoe: { id:string; username:string; operationalStatus:string }|null;
  network: { id:string; name:string; status:string }|null;
  session: { status:'ONLINE'; ip:string; uptime:string }|{ status:'UNAVAILABLE' }|null;
  billing: { status:string; latestInvoice:{ id:string; number:string; status:string; amount:unknown; dueDate:Date; paidAt:Date|null }|null; latestPayment:{ id:string; status:string; amount:unknown; paidAt:Date|null }|null }|null;
  access: { currentState:string; desiredState:string; warningState:string|null };
};

const customerSelect = () => ({
  id:true, code:true, name:true, phone:true, email:true, address:true, latitude:true, longitude:true, status:true,
  subscriptions:{ where:{ isActive:true, startedAt:{ lte:new Date() }, OR:[{ endedAt:null },{ endedAt:{ gt:new Date() } }], package:{ isActive:true } }, orderBy:{ startedAt:'desc' as const }, take:1, select:{ package:{ select:{ id:true,name:true,bandwidthProfile:{select:{id:true,name:true,downloadMbps:true,uploadMbps:true}} } } } },
  pppoeAccounts:{ orderBy:{ createdAt:'asc' as const }, take:1, select:{ id:true,username:true,status:true,network:{select:{id:true,name:true,status:true}} } },
  invoices:{ orderBy:{ dueDate:'desc' as const }, take:1, select:{ id:true,number:true,status:true,total:true,dueDate:true,paidAt:true,payments:{orderBy:{createdAt:'desc' as const},take:1,select:{id:true,status:true,amount:true,paidAt:true}} } },
});

export function mapCustomerOperational(row:any, activeSessions: Map<string,{ipAddress:string;uptime:string}>|null):CustomerOperationalView {
  const subscription=row.subscriptions[0];
  const account=row.pppoeAccounts[0];
  const invoice=row.invoices[0];
  const payment=invoice?.payments[0] ?? null;
  const currentState=account ? networkAccessStatus(account.status) : 'UNKNOWN';
  const desiredState=desiredNetworkAccessState({invoiceStatus:invoice?.status ?? 'UNKNOWN',dueDate:invoice?.dueDate,graceDays:env.NETWORK_AUTOMATION_GRACE_DAYS});
  const live=account && activeSessions?.get(account.id);
  const customer={id:row.id,code:row.code,name:row.name,phone:row.phone,email:row.email,address:row.address,latitude:row.latitude===null?null:Number(row.latitude),longitude:row.longitude===null?null:Number(row.longitude),status:row.status};
  return {
    // Safe legacy base fields keep existing Customer consumers working while
    // `customer` is the canonical operational-contract member.
    ...customer,
    customer,
    package:subscription ? {id:subscription.package.id,name:subscription.package.name,bandwidthProfile:subscription.package.bandwidthProfile} : null,
    pppoe:account ? {id:account.id,username:account.username,operationalStatus:account.status} : null,
    network:account?.network ? {id:account.network.id,name:account.network.name,status:account.network.status} : null,
    session:!account ? null : live ? {status:'ONLINE',ip:live.ipAddress,uptime:live.uptime} : activeSessions===null ? {status:'UNAVAILABLE'} : null,
    billing:invoice ? {status:invoice.status,latestInvoice:{id:invoice.id,number:invoice.number,status:invoice.status,amount:invoice.total,dueDate:invoice.dueDate,paidAt:invoice.paidAt},latestPayment:payment ? {id:payment.id,status:payment.status,amount:payment.amount,paidAt:payment.paidAt} : null} : null,
    access:{currentState,desiredState,warningState:desiredState==='REVIEW_REQUIRED'?'REVIEW_REQUIRED':null},
  };
}

async function sessionMap(){
  try { return new Map((await sessions.listSessions()).map(value=>[value.accountId,{ipAddress:value.ipAddress,uptime:value.uptime}])); }
  catch { return null; }
}

export async function getCustomerOperational(id:string){
  const row=await db.customer.findFirst({where:{id,deletedAt:null},select:customerSelect()});
  if(!row) throw notFound('Customer not found');
  return mapCustomerOperational(row,await sessionMap());
}

export async function listCustomerOperational(q:any){
  const where={deletedAt:null,...(q.search?{OR:[{name:{contains:q.search}},{code:{contains:q.search}},{phone:{contains:q.search}},{address:{contains:q.search}},{pppoeAccounts:{some:{username:{contains:q.search}}}}]}:{}),...(q.status?{status:q.status}:{})};
  const [rows,total,activeSessions]=await Promise.all([
    db.customer.findMany({where,skip:(q.page-1)*q.limit,take:q.limit,orderBy:{[q.sortBy]:q.sortOrder},select:customerSelect()}),
    db.customer.count({where}), sessionMap(),
  ]);
  return {data:rows.map(row=>mapCustomerOperational(row,activeSessions)),meta:{page:q.page,limit:q.limit,total,totalPages:Math.ceil(total/q.limit)}};
}
