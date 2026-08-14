// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './app/auth';
import { api } from './services/api/client';
import { ToastProvider } from './components/ui/Toast';
import { demoRepo, resetDemo } from './repositories/demo';

vi.mock('./repositories/demo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./repositories/demo')>()),
  demoMode: true,
}));

vi.mock('./components/topology/map-picker',()=>({MapPicker:()=> <div data-testid="customer-map">Saved map</div>,validCoordinates:(value:any)=>typeof value?.latitude==='number'&&typeof value?.longitude==='number'}));
import { CustomerActions, CustomerForm, Customers, CustomerDetail, Reports, demoCustomerForUi } from './main';

const wrap=(node:React.ReactNode,initialEntries?:string[])=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><AuthProvider><ToastProvider><MemoryRouter initialEntries={initialEntries}>{node}</MemoryRouter></ToastProvider></AuthProvider></QueryClientProvider>);

describe('Customer operational UI',()=>{
  afterEach(()=>{cleanup();vi.restoreAllMocks()});
  beforeEach(()=>{localStorage.clear();resetDemo()});
  it('renders paginated operational customer rows and supports search, filters, sorting, and page size',async()=>{
    Array.from({length:30},(_,i)=>demoRepo.saveCustomer({id:`test-${i}`,code:`TEST-${i}`,name:`Paged ${i}`,phone:'0812345678',address:'Jl. Test'}));
    wrap(<Customers/>);
    expect(await screen.findByText('Andi Pratama')).toBeTruthy();
    expect(screen.getByText(/Showing 1/).textContent).toContain('of 36');
    fireEvent.change(screen.getByPlaceholderText(/Search customer/i),{target:{value:'Paged 2'}});
    await waitFor(()=>expect(screen.getByText('Paged 2')).toBeTruthy());
    fireEvent.change(screen.getByDisplayValue('All statuses'),{target:{value:'ACTIVE'}});
    await waitFor(()=>expect(screen.getByText('Clear filters')).toBeTruthy());
    fireEvent.change(screen.getByDisplayValue('25 / page'),{target:{value:'50'}});
    expect(screen.getByDisplayValue('50 / page')).toBeTruthy();
  });

  it('maps online, offline, and unavailable sessions distinctly without credentials',()=>{
    const customer=demoRepo.get('customers','c1')!;
    const account=demoRepo.savePppoe({username:'online.customer',password:'write-only',customerId:'c1',networkId:'net1',packageId:'p2',status:'ONLINE'});
    demoRepo.setPppoeSession({accountId:account.id,networkId:'net1',ipAddress:'10.20.30.10',uptime:'1h'});
    expect(demoCustomerForUi(customer).operational.session).toEqual({status:'ONLINE',ip:'10.20.30.10',uptime:'1h'});
    demoRepo.controlPppoe(account.id,'disconnect');
    expect(demoCustomerForUi(customer).operational.session).toEqual({status:'OFFLINE'});
    demoRepo.saveCustomer({id:'c1',billing:'OVERDUE'} as any);
    const value=demoCustomerForUi(customer);
    expect(JSON.stringify(value)).not.toMatch(/password|encrypted|token|secret/i);
  });

  it('renders Customer Detail from the operational projection, including safe missing values and map',async()=>{
    wrap(<Routes><Route path="/customers/:id" element={<CustomerDetail/>}/></Routes>,['/customers/c1']);
    await waitFor(()=>expect(screen.getAllByText('Andi Pratama').length).toBeGreaterThan(0));
    expect(screen.getByText('Service & connection')).toBeTruthy();
    expect(screen.getByText('Billing & access')).toBeTruthy();
    expect(screen.getByTestId('customer-map')).toBeTruthy();
  });

  it('submits the existing create and edit form with package and optional PPPoE fields',async()=>{
    const create=vi.fn();
    wrap(<CustomerForm value={{}} packages={demoRepo.list('packages') as any} close={()=>undefined} save={create}/>);
    fireEvent.change(screen.getByLabelText('Customer Code'),{target:{value:'FSI-TEST'}});
    fireEvent.change(screen.getByLabelText('Full Name'),{target:{value:'Test Customer'}});
    fireEvent.change(screen.getByLabelText('Phone'),{target:{value:'0812345678'}});
    fireEvent.change(screen.getByLabelText('Address'),{target:{value:'Jl. Test Address'}});
    fireEvent.change(screen.getByLabelText('Package'),{target:{value:'p2'}});
    fireEvent.change(screen.getByLabelText('PPPoE username'),{target:{value:'test.customer'}});
    await waitFor(()=>expect(screen.getAllByText('FSI NOC Bandung').length).toBeGreaterThan(0));
    fireEvent.change(screen.getByLabelText('MikroTik network'),{target:{value:'net1'}});
    fireEvent.change(screen.getByLabelText('PPPoE password'),{target:{value:'write-only'}});
    fireEvent.submit(screen.getByText('Save Customer').closest('form')!);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({code:'FSI-TEST',packageId:'p2',pppoe:expect.objectContaining({username:'test.customer',networkId:'net1',password:'write-only'})}));
  });

  it('hides operational actions without permissions and exposes their existing dialogs when permitted',async()=>{
    const customer=demoRepo.get('customers','c1')!;
    wrap(<CustomerActions customer={customer} currentPackage={demoRepo.get('packages','p2') as any}/>);
    expect(screen.queryByText('Cash Payment')).toBeNull();
    vi.spyOn(api,'post').mockResolvedValue({data:{data:{accessToken:'test-token',user:{id:'test',email:'test@example.test',username:'test',roles:[],permissions:['customer.payment','customer.package_update','customer.password_update','customer.traffic_view']}}}} as any);
    cleanup();
    wrap(<CustomerActions customer={customer} currentPackage={demoRepo.get('packages','p2') as any}/>);
    expect(await screen.findByText('Cash Payment')).toBeTruthy();
    fireEvent.click(screen.getByText('Change Package')); expect(screen.getByText('New package')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel')); fireEvent.click(screen.getByText('Set Password')); expect(screen.getByLabelText('New password').getAttribute('type')).toBe('password');
    fireEvent.click(screen.getByText('Cancel')); fireEvent.click(screen.getByText('View Traffic')); expect(await screen.findByRole('dialog',{name:'Traffic and Session'})).toBeTruthy();
  });

  it('filters the reporting summary using the selected customer status',async()=>{
    wrap(<Reports/>);
    expect(await screen.findByText('Total Customers')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Customer status'),{target:{value:'SUSPENDED'}});
    await waitFor(()=>expect(screen.getAllByText('1').length).toBeGreaterThan(0));
    expect(screen.getByText('Suspended Customers')).toBeTruthy();
  });
});
