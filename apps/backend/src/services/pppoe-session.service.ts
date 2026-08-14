import { db } from '../repositories/base.repository.js'; import { RealMikrotikPppoeConnector } from './mikrotik-pppoe.connector.js';
export type ActivePppoeSession={accountId:string;username:string;ipAddress:string;uptime:string;networkId:string};
export interface PppoeSessionConnector { listActive(networkId?:string):Promise<ActivePppoeSession[]> }
export class FutureMikrotikSessionConnector implements PppoeSessionConnector { async listActive(_networkId?:string){return [] as ActivePppoeSession[]} }
export let sessionConnector:PppoeSessionConnector=new RealMikrotikPppoeConnector(); export const setSessionConnector=(value:PppoeSessionConnector)=>{sessionConnector=value};
export async function listSessions(networkId?:string){const sessions=await sessionConnector.listActive(networkId),accounts=await db.pppoeAccount.findMany({where:{id:{in:sessions.map(x=>x.accountId)}},include:{network:true}});const known=new Map(accounts.map(x=>[x.id,x]));return sessions.filter(x=>known.has(x.accountId)).map(x=>({...x,network:known.get(x.accountId)!.network.name,status:'ONLINE'}))}
