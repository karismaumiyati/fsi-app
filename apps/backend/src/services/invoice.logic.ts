import { Prisma } from '@prisma/client';
import { AppError, conflict } from '../utils/errors.js';

export const invoiceStatuses = ['DRAFT','PENDING','PAID','OVERDUE','CANCELLED','EXPIRED'] as const;
export type InvoiceStatus = typeof invoiceStatuses[number];
const decimal=(value:string|number|Prisma.Decimal)=>new Prisma.Decimal(value);

export function calculateInvoice(items:{quantity:number;unitPrice:string|number}[],discountAmount:string|number='0',adminFee:string|number='0'){
  if(!items.length)throw new AppError(400,'At least one invoice item is required');
  const subtotal=items.reduce((sum,item)=>{
    if(!Number.isInteger(item.quantity)||item.quantity<=0)throw new AppError(400,'Invoice item quantity must be a positive integer');
    const price=decimal(item.unitPrice); if(price.isNegative())throw new AppError(400,'Invoice item price cannot be negative');
    return sum.plus(price.times(item.quantity));
  },new Prisma.Decimal(0));
  const discount=decimal(discountAmount),admin=decimal(adminFee);
  if(discount.isNegative()||admin.isNegative())throw new AppError(400,'Discount and admin fee cannot be negative');
  if(discount.greaterThan(subtotal))throw new AppError(400,'Discount exceeds subtotal');
  return {subtotal,discountAmount:discount,adminFee:admin,total:subtotal.minus(discount).plus(admin)};
}

export function validateInvoiceDates(periodStart:Date,periodEnd:Date,dueDate:Date){
  if([periodStart,periodEnd,dueDate].some(value=>Number.isNaN(value.getTime())))throw new AppError(400,'Invoice dates must be valid');
  if(periodEnd < periodStart)throw new AppError(400,'Billing period end must be on or after its start');
  if(dueDate < periodStart)throw new AppError(400,'Due date cannot be before the billing period');
}

const transitions:Record<InvoiceStatus,InvoiceStatus[]>={DRAFT:['PENDING','CANCELLED'],PENDING:['PAID','OVERDUE','CANCELLED'],OVERDUE:['PAID','CANCELLED'],PAID:[],CANCELLED:[],EXPIRED:[]};
export function assertInvoiceTransition(from:InvoiceStatus,to:InvoiceStatus){if(!transitions[from].includes(to))throw conflict(`Invoice cannot transition from ${from} to ${to}`)}
export function assertInvoiceCanCancel(status:InvoiceStatus){if(!['DRAFT','PENDING','OVERDUE'].includes(status))throw conflict(status==='PAID'?'Invoice cannot be cancelled because it has already been paid':'Invoice cannot be cancelled')}
