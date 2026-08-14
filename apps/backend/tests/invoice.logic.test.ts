import { describe,expect,it } from 'vitest';
import { assertInvoiceCanCancel,assertInvoiceTransition,calculateInvoice,validateInvoiceDates } from '../src/services/invoice.logic.js';

describe('invoice business rules',()=>{
 it('calculates IDR totals using Decimal',()=>{const total=calculateInvoice([{quantity:1,unitPrice:'150000'},{quantity:2,unitPrice:'25000'}],'10000');expect(total.subtotal.toString()).toBe('200000');expect(total.total.toString()).toBe('190000')});
 it('rejects invalid money and dates',()=>{expect(()=>calculateInvoice([{quantity:1,unitPrice:'-1'}])).toThrow('cannot be negative');expect(()=>validateInvoiceDates(new Date('2026-08-31'),new Date('2026-08-01'),new Date('2026-09-01'))).toThrow('Billing period end')});
 it('enforces lifecycle transitions and cancellation',()=>{expect(()=>assertInvoiceTransition('CANCELLED','PAID')).toThrow('cannot transition');expect(()=>assertInvoiceCanCancel('PAID')).toThrow('already been paid');expect(()=>assertInvoiceCanCancel('PENDING')).not.toThrow()});
});
