import { db } from '../repositories/base.repository.js';
import { AppError, conflict, notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';
import { encryptPppoePassword } from './pppoe.service.js';
import { getCustomerOperational } from './customer-operational-projection.service.js';

const identity = (input:any) => { const { packageId,pppoe,...customer }=input; return customer; };
const accountSelect={id:true,username:true,networkId:true,packageId:true,status:true};

async function write(id:string|undefined,input:any,meta:any){
  const customerId=await db.$transaction(async(tx:any)=>{
    const existing=id ? await tx.customer.findFirst({where:{id,deletedAt:null},select:{id:true,code:true}}) : null;
    if(id&&!existing) throw notFound('Customer not found');
    const [active,currentAccount]=id ? await Promise.all([
      tx.customerPackage.findFirst({where:{customerId:id,isActive:true},orderBy:{startedAt:'desc'}}),
      tx.pppoeAccount.findFirst({where:{customerId:id},orderBy:{createdAt:'asc'},select:accountSelect}),
    ]) : [null,null];
    const requestedAccount=input.pppoe;
    const packageId=input.packageId===undefined ? (requestedAccount?.packageId ?? active?.packageId ?? null) : input.packageId;
    const accountPackageId=requestedAccount?.packageId ?? packageId;
    const [pkg,network,duplicate]=await Promise.all([
      packageId ? tx.package.findUnique({where:{id:packageId}}) : null,
      requestedAccount && requestedAccount!==null ? tx.networkNode.findUnique({where:{id:requestedAccount.networkId}}) : null,
      requestedAccount?.username ? tx.pppoeAccount.findFirst({where:{username:requestedAccount.username,NOT:currentAccount?{id:currentAccount.id}:undefined},select:{id:true}}) : null,
    ]);
    if(packageId && !pkg?.isActive) throw new AppError(400,'An active package is required');
    if(requestedAccount?.packageId && input.packageId!==undefined && input.packageId!==requestedAccount.packageId) throw new AppError(400,'PPPoE package must match the customer package');
    if(requestedAccount && (!network || network.type!=='MIKROTIK')) throw new AppError(400,'A MikroTik network is required');
    if(requestedAccount && !accountPackageId) throw new AppError(400,'A package is required for a PPPoE account');
    if(duplicate) throw conflict('PPPoE username already exists');
    if(input.packageId===null && requestedAccount===undefined && currentAccount) throw new AppError(400,'Remove the PPPoE account before removing its package');
    if(requestedAccount && !currentAccount && !requestedAccount.password) throw new AppError(400,'A PPPoE password is required for a new account');
    const customer=existing ? await tx.customer.update({where:{id},data:identity(input)}) : await tx.customer.create({data:identity(input)});
    if(packageId!==active?.packageId){
      if(active) await tx.customerPackage.update({where:{id:active.id},data:{isActive:false,endedAt:new Date()}});
      if(packageId) await tx.customerPackage.create({data:{customerId:customer.id,packageId,price:pkg.price,isActive:true}});
    }
    if(requestedAccount===null){ await tx.pppoeAccount.deleteMany({where:{customerId:customer.id}}); }
    else if(requestedAccount){
      const data={username:requestedAccount.username,networkId:requestedAccount.networkId,packageId:accountPackageId,status:requestedAccount.status||currentAccount?.status||'UNKNOWN',encryptedPassword:requestedAccount.password?encryptPppoePassword(requestedAccount.password):undefined};
      if(currentAccount) await tx.pppoeAccount.update({where:{id:currentAccount.id},data});
      else await tx.pppoeAccount.create({data:{...data,encryptedPassword:encryptPppoePassword(requestedAccount.password),customerId:customer.id}});
    } else if(packageId!==active?.packageId && currentAccount) {
      await tx.pppoeAccount.update({where:{id:currentAccount.id},data:{packageId}});
    }
    await audit({...meta,module:'customer',action:existing?'UPDATE':'CREATE',recordId:customer.id,oldValue:existing?{customerId:existing.id,code:existing.code,packageId:active?.packageId||null,pppoeUsername:currentAccount?.username||null,networkId:currentAccount?.networkId||null}:undefined,newValue:{customerId:customer.id,code:customer.code,packageId,pppoeUsername:requestedAccount?.username??currentAccount?.username??null,networkId:requestedAccount?.networkId??currentAccount?.networkId??null}},tx);
    return customer.id;
  }).catch((error:any)=>{if(error?.code==='P2002') throw conflict(error?.meta?.target?.includes('username')?'PPPoE username already exists':'Customer code or NIK already exists');throw error});
  return getCustomerOperational(customerId);
}
export const createCustomerOperational=(input:any,meta:any)=>write(undefined,input,meta);
export const updateCustomerOperational=(id:string,input:any,meta:any)=>write(id,input,meta);
