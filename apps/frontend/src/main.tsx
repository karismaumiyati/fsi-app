import React, { useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./osm.css";
import { MapPicker, validCoordinates } from "./components/topology/map-picker";
import { createRoot } from "react-dom/client";
import { jsPDF } from "jspdf";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AuthProvider, useAuth, type SessionUser } from "./app/auth";
import { usePermission } from "./app/permissions";
import { ToastProvider, useToast } from "./components/ui/Toast";
import { ConfirmDialog } from "./components/ui/ConfirmDialog";
import { connectionClass, isMappable, pointKey, relatedTopology, serverNetwork } from "./features/topology/map-model";
import { api } from "./services/api/client";
import { data, demoMode, demoRepo, desiredNetworkAccessState, resetDemo } from "./repositories/demo";
import type {
  BandwidthProfile,
  Customer,
  Employee,
  FieldTask,
  Finance,
  GenieacsDevice,
  Invoice,
  MikrotikConnection,
  Network,
  Olt,
  Package,
  Payment,
  PppoeAccount,
  TopologyCollection,
  MappingPoint,
  TopologyMapping,
  TopologyPoint,
} from "./repositories/demo";
import "./style.css";
import "./topology.css";
const qc = new QueryClient(),
  rupiah = (n: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(n),
  title = (s: string) =>
    s.replace(/([A-Z])/g, " $1").replace(/^./, (x) => x.toUpperCase());
type Theme = "light" | "dark";
const ThemeContext = React.createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({ theme: "light", setTheme: () => undefined });
const useTheme = () => React.useContext(ThemeContext);
function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem("fsi_theme") === "dark" ? "dark" : "light");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("fsi_theme", theme);
  }, [theme]);
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}
// The API now owns the customer operational graph; this adapter leaves the
// existing Customer screens and Demo records untouched.
const customerForUi = (value:any) => !value?.customer ? value : ({...value.customer,packageId:value.package?.id,billing:value.billing?.status,lastPayment:value.billing?.latestPayment?.paidAt||null,invoices:value.billing?.latestInvoice?[value.billing.latestInvoice]:[],operational:value});
const numberValue=(value:any)=>Number(value||0);
const dateOnly=(value:any)=>value?String(value).slice(0,10):'';
const invoiceForUi=(value:any):Invoice=>({
  ...value,
  customer:value.customer?.name||value.customer||'Unknown customer',
  customerCode:value.customer?.code||value.customerCode||'',
  customerAddress:value.customer?.address||value.customerAddress||'',
  period:value.period||`${dateOnly(value.periodStart)} - ${dateOnly(value.periodEnd)}`,
  dueDate:dateOnly(value.dueDate),
  total:numberValue(value.total),
  subtotal:numberValue(value.subtotal),
  discountAmount:numberValue(value.discountAmount),
  adminFee:numberValue(value.adminFee),
  items:(value.items||[]).map((item:any)=>({...item,unitPrice:numberValue(item.unitPrice)}),),
  payments:value.payments||[],
});
const pdfText=(value:any)=>String(value??'').replace(/[-]/g,'-').replace(/[^\x20-\x7E]/g,'');
const downloadInvoicePdf=(invoice:any)=>{
  const pdf=new jsPDF({unit:'mm',format:'a4'}), left=18, right=192, width=right-left;
  const subtotal=numberValue(invoice.subtotal)||invoice.items.reduce((sum:any,item:any)=>sum+numberValue(item.quantity)*numberValue(item.unitPrice),0);
  const discount=numberValue(invoice.discountAmount), adminFee=numberValue(invoice.adminFee);
  let y=20;
  const line=(text:string,size=10,color:[number,number,number]=[52,65,90])=>{pdf.setFontSize(size);pdf.setTextColor(...color);pdf.text(pdfText(text),left,y);y+=size===10?6:8;};
  pdf.setFillColor(20,33,61);pdf.rect(0,0,210,38,'F');
  pdf.setFont('helvetica','bold');pdf.setTextColor(255,255,255);pdf.setFontSize(22);pdf.text('FiberSync',left,19);
  pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.text('INTERNET SERVICE PROVIDER',left,27);
  pdf.setFont('helvetica','bold');pdf.setFontSize(16);pdf.text('INVOICE',right,19,{align:'right'});
  pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.text(pdfText(invoice.number),right,27,{align:'right'});
  y=52;pdf.setFont('helvetica','bold');line('BILL TO',9,[66,116,217]);pdf.setFont('helvetica','normal');
  line(invoice.customer,12);if(invoice.customerCode)line(`Customer ID: ${invoice.customerCode}`);if(invoice.customerAddress)line(invoice.customerAddress);
  const detailY=52;pdf.setFont('helvetica','bold');pdf.setTextColor(66,116,217);pdf.setFontSize(9);pdf.text('INVOICE DETAILS',right,detailY,{align:'right'});pdf.setFont('helvetica','normal');pdf.setTextColor(52,65,90);pdf.setFontSize(10);
  [['Billing period',invoice.period],['Due date',invoice.dueDate],['Status',invoice.status]].forEach(([label,value],index)=>{const rowY=detailY+7+(index*6);pdf.text(`${label}:`,right-50,rowY);pdf.text(pdfText(value),right,rowY,{align:'right'});});
  y=Math.max(y,78);pdf.setFillColor(244,247,252);pdf.rect(left,y,width,9,'F');pdf.setFont('helvetica','bold');pdf.setTextColor(52,65,90);pdf.setFontSize(9);pdf.text('DESCRIPTION',left+3,y+5.7);pdf.text('QTY',130,y+5.7,{align:'right'});pdf.text('RATE',160,y+5.7,{align:'right'});pdf.text('AMOUNT',right-3,y+5.7,{align:'right'});y+=15;
  pdf.setFont('helvetica','normal');pdf.setFontSize(9);
  invoice.items.forEach((item:any)=>{const description=pdf.splitTextToSize(pdfText(item.description),100);const rowHeight=Math.max(7,description.length*4.5);if(y+rowHeight>245){pdf.addPage();y=20;}pdf.setTextColor(52,65,90);pdf.text(description,left+3,y);pdf.text(String(item.quantity),130,y,{align:'right'});pdf.text(rupiah(numberValue(item.unitPrice)),160,y,{align:'right'});pdf.text(rupiah(numberValue(item.quantity)*numberValue(item.unitPrice)),right-3,y,{align:'right'});pdf.setDrawColor(231,235,241);pdf.line(left,y+rowHeight-2,right,y+rowHeight-2);y+=rowHeight+4;});
  y=Math.max(y+3,150);const totals=[['Subtotal',subtotal],['Discount',-discount],['Admin fee',adminFee],['Total due',numberValue(invoice.total)]];
  totals.forEach(([label,value],index)=>{const rowY=y+index*8;if(index===totals.length-1){pdf.setDrawColor(66,116,217);pdf.line(130,rowY-5,right,rowY-5);pdf.setFont('helvetica','bold');pdf.setFontSize(12);}else{pdf.setFont('helvetica','normal');pdf.setFontSize(9);}pdf.setTextColor(52,65,90);pdf.text(String(label),130,rowY);pdf.text(rupiah(Number(value)),right,rowY,{align:'right'});});
  pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor(125,139,162);pdf.text('Thank you for choosing FiberSync. Please retain this invoice as your billing record.',left,278);pdf.text(`Generated ${new Date().toLocaleDateString('id-ID')}`,right,278,{align:'right'});
  pdf.save(`${pdfText(invoice.number)||'invoice'}.pdf`);
};
const paymentForUi=(value:any):Payment=>({
  ...value,
  invoice:value.invoice?.number||value.invoice||'Unknown invoice',
  customer:value.invoice?.customer?.name||value.customer||'Unknown customer',
  method:value.method?.name||value.method||'Unknown method',
  date:dateOnly(value.paidAt||value.createdAt||value.date),
  amount:numberValue(value.amount),
  reference:value.externalId||value.reference||'-',
});
const financeForUi=(value:any):Finance=>({...value,date:dateOnly(value.occurredAt||value.date),amount:numberValue(value.amount),reference:value.reference||''});
// Temporary compatibility export for legacy unit tests. Runtime screens use
// customerForUi and real API responses.
export const demoCustomerForUi=(customer:any)=>{if(!customer)return customer;const account=(demoRepo.list('pppoeAccounts')as any[]).find(x=>x.customerId===customer.id),pkg=demoRepo.get('packages',customer.packageId)as any,network=account&&demoRepo.get('networks',account.networkId)as any,live=account&&(demoRepo.listPppoeSessions()as any[]).find(x=>x.accountId===account.id);return {...customer,operational:{customer,package:pkg?{id:pkg.id,name:pkg.name,bandwidthProfile:pkg.bandwidthProfileId?(demoRepo.get('bandwidthProfiles',pkg.bandwidthProfileId)as any):null}:null,pppoe:account?{id:account.id,username:account.username,operationalStatus:account.status}:null,network:network?{id:network.id,name:network.name,status:network.status}:null,session:live?{status:'ONLINE',ip:live.ipAddress,uptime:live.uptime}:account?.status==='OFFLINE'?{status:'OFFLINE'}:{status:'UNAVAILABLE'},billing:customer.billing?{status:customer.billing,latestInvoice:null,latestPayment:null}:null,access:{currentState:account?demoRepo.accessStatus(account):'UNKNOWN',desiredState:desiredNetworkAccessState({invoiceStatus:customer.billing||'UNKNOWN',graceDays:3}),warningState:null}}}}
function useCustomerList(params:{page:number;limit:number;search:string;status:string;sortBy:string;sortOrder:string}){const key=['customers-operational',params];return useQuery({queryKey:key,placeholderData:(previous:any)=>previous,queryFn:async()=>{if(demoMode){const all=(demoRepo.list('customers') as Customer[]).filter(x=>(!params.search||`${x.name} ${x.code} ${x.phone} ${x.address}`.toLowerCase().includes(params.search.toLowerCase()))&&(!params.status||x.status===params.status)).sort((a:any,b:any)=>String(a[params.sortBy]||'').localeCompare(String(b[params.sortBy]||''))*(params.sortOrder==='asc'?1:-1));return {data:all.slice((params.page-1)*params.limit,params.page*params.limit).map(demoCustomerForUi),meta:{page:params.page,limit:params.limit,total:all.length,totalPages:Math.max(1,Math.ceil(all.length/params.limit))}}}const result=(await api.get('/customers',{params})).data;return {data:(result.data||[]).map(customerForUi),meta:result.meta}}})}
function useList(kind: any) {
  return useQuery({
    queryKey: [kind],
    queryFn: async () => {
      if (demoMode) return demoRepo.list(kind);
      const path = kind === "income" ? "incomes" : kind === "expenses" ? "expenses" : kind === "joinClosures" ? "join-closures" : kind;
      const data=(await api.get("/" + path)).data.data;
      if(kind === "customers") return data.map(customerForUi);
      if(kind === "invoices") return data.map(invoiceForUi);
      if(kind === "payments") return data.map(paymentForUi);
      if(kind === "income" || kind === "expenses") return data.map(financeForUi);
      return data;
    },
  });
}
function Badge({ value }: { value: string }) {
  return (
    <span className={"badge " + value.toLowerCase()}>
      {value.replace("_", " ")}
    </span>
  );
}
function Skeleton({ lines = 5 }: { lines?: number }) {
  return (
    <div className="skeleton">
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}
function Empty({ label, action }: { label: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <b>No {label} found</b>
      <span>Try adjusting your filters or add the first record.</span>
      {action}
    </div>
  );
}
function Guard({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready)
    return (
      <div className="app-loader">
        <Skeleton lines={7} />
      </div>
    );
  return user ? (user.roles.includes("TEKNISI") ? <FieldWorkerShell /> : <>{children}</>) : <Navigate to="/login" replace />;
}
type NavigationItem = { label: string; path: string; icon: string; permission?: string };

const primaryNavigation: NavigationItem[] = [
  { label: "Dashboard", path: "/dashboard", icon: "D", permission: "dashboard.view" },
  { label: "Network", path: "/networks", icon: "N", permission: "network.view" },
  { label: "Customers", path: "/customers", icon: "C", permission: "customer.view" },
  { label: "Invoices", path: "/invoices", icon: "I", permission: "invoice.view" },
  { label: "Payments", path: "/payments", icon: "PAY", permission: "payment.view" },
  { label: "Tickets", path: "/tickets", icon: "T", permission: "ticket.view" },
  { label: "Employees", path: "/employees", icon: "E", permission: "employee.view" },
  { label: "Reports", path: "/reports", icon: "R", permission: "report.view" },
  { label: "Settings / Access Control", path: "/settings/profile", icon: "SET" },
];

const networkNavigation: NavigationItem[] = [
  { label: "Server", path: "/networks", icon: "N", permission: "network.view" },
  { label: "OLTs", path: "/olts", icon: "O", permission: "olt.view" },
  { label: "Topology Points", path: "/topology/servers", icon: "T", permission: "server.view|odc.view|odp.view|join_closure.view" },
  { label: "Topology Map", path: "/topology-map", icon: "M", permission: "topology_mapping.view" },
];

const customerNavigation: NavigationItem[] = [
  { label: "Daftar Pelanggan", path: "/customers", icon: "C", permission: "customer.view" },
  { label: "Planning Pemasangan", path: "/installation-planning", icon: "LOC", permission: "customer.view" },
  { label: "Packages", path: "/packages", icon: "PKG", permission: "package.view" },
  { label: "PPPoE Accounts", path: "/pppoe-accounts", icon: "P", permission: "pppoe.view" },
];

const secondaryNavigation: NavigationItem[] = [
  { label: "Income", path: "/income", icon: "UP", permission: "income.view" },
  { label: "Audit Logs", path: "/audit-logs", icon: "A", permission: "audit.view" },
  { label: "My Service Tickets", path: "/customer/tickets", icon: "C", permission: "customer.portal_view" },
];

const canViewNavigationItem = (item: NavigationItem, permissions: string[] = []) =>
  !item.permission || permissions.includes("*") || item.permission.split("|").some((permission) => permissions.includes(permission));
const isNavigationItemActive = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

function Shell() {
  const { user, logout } = useAuth(),
    loc = useLocation(),
    [open, setOpen] = useState(false),
    [search, setSearch] = useState(false),
    [profile, setProfile] = useState(false),
    [networkOpen, setNetworkOpen] = useState(false),
    [customerOpen, setCustomerOpen] = useState(false);
  const renderChildren = (items: NavigationItem[]) => items.filter((item) => canViewNavigationItem(item, user?.permissions)).map((item) => (
    <Link className={isNavigationItemActive(loc.pathname, item.path) ? "nav-child active" : "nav-child"} key={item.path} to={item.path} onClick={() => setOpen(false)}>
      <i>{item.icon}</i>
      <span>{item.label}</span>
    </Link>
  ));
  const networkExpanded = networkOpen || networkNavigation.some((item) => isNavigationItemActive(loc.pathname, item.path));
  const customerExpanded = customerOpen || customerNavigation.some((item) => isNavigationItemActive(loc.pathname, item.path));
  return (
    <div className="app">
      <aside className={open ? "open" : ""}>
        <div className="brand">
          <span>F</span>
          <div>
            <b>FiberSync</b>
            <small>ISP Management</small>
          </div>
          <button className="mobile-close" onClick={() => setOpen(false)}>
            x
          </button>
        </div>
        <nav aria-label="Main navigation">
          <p className="nav-group">MAIN MENU</p>
          {primaryNavigation.filter((item) => canViewNavigationItem(item, user?.permissions)).map((item) => {
            const children = item.path === "/networks" ? networkNavigation : item.path === "/customers" ? customerNavigation : [];
            const expanded = item.path === "/networks" ? networkExpanded : customerExpanded;
            const toggle = item.path === "/networks" ? () => setNetworkOpen((value) => !value) : () => setCustomerOpen((value) => !value);
            const parentActive = children.some((child) => isNavigationItemActive(loc.pathname, child.path));
            return <React.Fragment key={item.path}>
              <div className={children.length ? "nav-parent" : ""}>
                {children.length > 0 ? <button type="button" className={parentActive ? "nav-parent-button active" : "nav-parent-button"} aria-expanded={expanded} onClick={toggle}>
                  <i>{item.icon}</i>
                  <span>{item.label}</span>
                  <b aria-hidden="true">v</b>
                </button> : <Link className={parentActive ? "active" : ""} to={item.path} onClick={() => setOpen(false)}>
                  <i>{item.icon}</i>
                  <span>{item.label}</span>
                </Link>}
              </div>
              {children.length > 0 && expanded && <div className="nav-children">{renderChildren(children)}</div>}
            </React.Fragment>;
          })}
          {secondaryNavigation.some((item) => canViewNavigationItem(item, user?.permissions)) && <p className="nav-group nav-group-secondary">OTHER TOOLS</p>}
          {secondaryNavigation.filter((item) => canViewNavigationItem(item, user?.permissions)).map((item) => (
            <Link className={isNavigationItemActive(loc.pathname, item.path) ? "nav-secondary active" : "nav-secondary"} key={item.path} to={item.path} onClick={() => setOpen(false)}>
              <i>{item.icon}</i>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="side-user">
          <span>{user?.username.slice(0, 1)}</span>
          <div>
            <b>{user?.username}</b>
            <small>{user?.roles[0]}</small>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          {" "}
          <button
            className="icon-button menu"
            aria-label="Open navigation"
            onClick={() => setOpen(true)}
          >
            Menu
          </button>
          <div className="crumb">
            <small>
              Operations /{" "}
              {loc.pathname.split("/").filter(Boolean).map(title).join(" / ")}
            </small>
            <b>
              {loc.pathname === "/dashboard"
                ? "Dashboard"
                : title(loc.pathname.split("/")[1] || "Dashboard")}
            </b>
          </div>
          <div className="top-actions">
            <button
              className="icon-button"
              aria-label="Search"
              onClick={() => setSearch(true)}
            >
              Search
            </button>
            <button className="icon-button notice" aria-label="Notifications">
              N
            </button>
            <button
              className="profile-button"
              onClick={() => setProfile(!profile)}
            >
              <span>{user?.username.slice(0, 1)}</span>
              <div>
                <b>{user?.username}</b>
                <small>{user?.roles[0]}</small>
              </div>
              v
            </button>
            {profile && (
              <div className="user-menu">
                <Link to="/settings/profile">Profile & settings</Link>
                <button onClick={() => logout()}>Sign out</button>
              </div>
            )}
          </div>
        </header>
        {demoMode && (
          <div className="demo-banner">
            DEMO MODE <span> -  Data shown here is local preview data.</span>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/customers/:id" element={<CustomerDetail />} />
          <Route path="/installation-planning" element={<InstallationPlanning />} />
          <Route path="/packages" element={<OperationalPackages />} />
          <Route path="/packages/:id" element={<PackageDetail />} />
          <Route path="/networks" element={<Networks />} />
          <Route path="/networks/:id" element={<NetworkDetail />} />
          <Route path="/olts" element={<OltsV2 />} />
          <Route path="/topology/:kind" element={<TopologyPointsV4 />} />
          <Route path="/topology-map" element={<TopologyMapV2 />} />
          <Route path="/pppoe-accounts" element={<PppoeAccounts />} />
          <Route path="/employees" element={<Employees />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/invoices/:id" element={<InvoiceDetail />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/tickets" element={<ReliableTickets />} />
          <Route path="/tickets/:id" element={<OperationalTicketDetail />} />
          <Route path="/customer/tickets" element={<CustomerTickets />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/income" element={<FinancePage kind="income" />} />
          <Route path="/expenses" element={<FinancePage kind="expenses" />} />
          <Route path="/audit-logs" element={<Audit />} />
          <Route path="/settings/profile" element={<Settings />} />
          <Route path="/403" element={<Forbidden />} />
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" />} />
        </Routes>
      </main>
      {search && <Search close={() => setSearch(false)} />}
    </div>
  );
}
function Page({
  heading,
  sub,
  action,
  children,
}: {
  heading: string;
  sub: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>{heading}</h1>
          <p>{sub}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
function Dashboard() {
  const c = useList("customers"),
    i = useList("invoices"),
    income = useList("payments"),
    expense = useList("expenses");
  if (c.isLoading || i.isLoading)
    return (
      <Page
        heading="Dashboard"
        sub="Overview of your ISP operations and financial activity."
      >
        <Skeleton lines={12} />
      </Page>
    );
  const customers = (c.data || []) as Customer[],
    invoices = (i.data || []) as Invoice[],
    inc = ((income.data || []) as Payment[]).filter(payment => payment.status === "VERIFIED").map(payment => ({ date: payment.date, amount: payment.amount })) as Finance[],
    exp = (expense.data || []) as Finance[],
    sum = (x: any[]) => x.reduce((s, n) => s + n.amount, 0),
    currentMonth = new Date().toISOString().slice(0, 7),
    invoiceCounts = ["PAID", "PENDING", "OVERDUE", "CANCELLED"].reduce((counts: Record<string, number>, status) => ({ ...counts, [status]: invoices.filter((invoice) => invoice.status === status).length }), {}),
    monthlyFinance = Array.from({ length: 6 }, (_, index) => {
      const date = new Date();
      date.setMonth(date.getMonth() - 5 + index);
      const month = date.toISOString().slice(0, 7);
      return [new Intl.DateTimeFormat("en", { month: "short" }).format(date), sum(inc.filter((entry) => entry.date.startsWith(month))), sum(exp.filter((entry) => entry.date.startsWith(month)))];
    }),
    outstanding = invoices
      .filter((x) => ["PENDING", "OVERDUE"].includes(x.status))
      .reduce((s, x) => s + x.total, 0),
    metrics = [
      ["P", "Total Customers", customers.length, "Current customer records"],
      [
        "OK",
        "Active Customers",
        customers.filter((x) => x.status === "ACTIVE").length,
        "Active customer records",
      ],
      [
        "!",
        "Overdue Customers",
        customers.filter((x) => x.billing === "OVERDUE").length,
        "Requires billing follow-up",
      ],
      [
        "I",
        "Outstanding Amount",
        rupiah(outstanding),
        "Across pending invoices",
      ],
    ];
  return (
    <Page
      heading="Dashboard"
      sub="Overview of your ISP operations and financial activity."
    >
      <div className="metric-grid">
        {metrics.map(([icon, label, value, hint]) => (
          <article className="metric" key={String(label)}>
            <i>{icon}</i>
            <small>{label}</small>
            <b>{value}</b>
            <span>{hint}</span>
          </article>
        ))}
      </div>
      {c.error || i.error ? <article className="card"><p className="error">Customer or invoice data is unavailable.</p><button onClick={()=>{c.refetch();i.refetch()}}>Retry</button></article> : null}
      <NetworkDashboard />
      {income.isLoading || expense.isLoading ? <article className="card"><h3>Financial activity</h3><Skeleton lines={3} /></article> : income.error || expense.error ? <article className="card"><h3>Financial activity</h3><p className="error">Income or expense data is unavailable.</p><button onClick={() => { income.refetch(); expense.refetch(); }}>Retry</button></article> : <>
      <div className="metric-grid financial">
        <article className="metric">
          <i>UP</i>
          <small>Income This Month</small>
          <b>{rupiah(sum(inc.filter((x) => x.date.startsWith(currentMonth))))}</b>
          <span>Recorded revenue</span>
        </article>
        <article className="metric">
          <i className="coral">DN</i>
          <small>Expense This Month</small>
          <b>{rupiah(sum(exp.filter((x) => x.date.startsWith(currentMonth))))}</b>
          <span>Operational expense</span>
        </article>
        <article className="metric">
          <i className="purple">PKG</i>
          <small>Net Income</small>
          <b>{rupiah(sum(inc) - sum(exp))}</b>
          <span>All operational records</span>
        </article>
      </div>
      <div className="dashboard-grid">
        <article className="card chart-card">
          <div className="card-title">
            <div>
              <h3>Income vs Expense</h3>
              <p>Last 6 months</p>
            </div>
            <span className="legend">
              <i /> Income <i className="expense" /> Expense
            </span>
          </div>
          <div className="bar-chart">
            {monthlyFinance.map(([m, incomeAmount, expenseAmount]) => {
              const maximum = Math.max(...monthlyFinance.flatMap((entry) => [Number(entry[1]), Number(entry[2])]), 1);
              const a = (Number(incomeAmount) / maximum) * 100, b = (Number(expenseAmount) / maximum) * 100;
              return (
              <div className="bars" key={String(m)}>
                <div style={{ height: `${a}%` }} />
                <div className="expense" style={{ height: `${b}%` }} />
                <small>{m}</small>
              </div>
              );
            })}
          </div>
        </article>
        <article className="card">
          <div className="card-title">
            <div>
              <h3>Invoice Status</h3>
              <p>Current billing cycle</p>
            </div>
          </div>
          <div className="donut">
            <div>
              <b>{invoices.length}</b>
              <small>Invoices</small>
            </div>
          </div>
          <div className="status-legend">
            <span>
              <i className="blue" /> Paid <b>{invoiceCounts.PAID || 0}</b>
            </span>
            <span>
              <i className="orange" /> Pending <b>{invoiceCounts.PENDING || 0}</b>
            </span>
            <span>
              <i className="red" /> Overdue <b>{invoiceCounts.OVERDUE || 0}</b>
            </span>
            <span>
              <i className="grey" /> Cancelled <b>{invoiceCounts.CANCELLED || 0}</b>
            </span>
          </div>
        </article>
      </div>
      </>}
      <div className="dashboard-grid lower">
        <article className="card">
          <div className="card-title">
            <div>
              <h3>Recent Activity</h3>
              <p>Latest updates across the system</p>
            </div>
            <Link to="/audit-logs">View all</Link>
          </div>
          <Empty label="recent activity" />
        </article>
        <article className="card quick">
          <div className="card-title">
            <div>
              <h3>Quick Actions</h3>
              <p>Frequently used operational tasks</p>
            </div>
          </div>
          <Link to="/customers" className="quick-action">
            + <span>Add Customer</span> 
          </Link>
          <Link to="/invoices" className="quick-action">
            I <span>Create Invoice</span> 
          </Link>
          <Link to="/payments" className="quick-action">
            PAY <span>Record Payment</span> 
          </Link>
          <Link to="/income" className="quick-action">
            UP <span>Add Income</span> 
          </Link>
        </article>
      </div>
    </Page>
  );
}
function NetworkDashboard() {
  const perm = usePermission(), networks = useList("networks"), accounts = useList("pppoeAccounts"), sessions = useQuery({queryKey:["pppoeSessions"],queryFn:async()=> (await api.get("/pppoe-sessions")).data.data});
  if (!perm.hasPermission("network.view") || !perm.hasPermission("pppoe.view")) return null;
  if (networks.isLoading || accounts.isLoading || sessions.isLoading) return <article className="card network-dashboard"><div className="card-title"><div><h3>Network Operations</h3><p>Current network and PPPoE status.</p></div></div><Skeleton lines={5}/></article>;
  if (networks.error || accounts.error || sessions.error) return <article className="card network-dashboard"><div className="card-title"><div><h3>Network Operations</h3><p>Current network and PPPoE status.</p></div></div><p className="error">Network status is unavailable. Please try again.</p><button onClick={()=>{networks.refetch();accounts.refetch();sessions.refetch()}}>Retry</button></article>;
  const nodes=(networks.data||[]) as Network[], rows=(accounts.data||[]) as PppoeAccount[], active=(sessions.data||[]) as any[], statusLabel=(status:string)=>({MAINTENANCE:"Under maintenance",OFFLINE:"Offline",UNKNOWN:"Status unknown"}[status]||status), networkWarnings=nodes.filter(x=>x.status!=="ONLINE").map(x=>({label:x.name,detail:`Status: ${statusLabel(x.status)}`,to:"/networks"})), accountWarnings=rows.filter(x=>x.status==="MAINTENANCE").map(x=>({label:x.username,detail:"Account is disabled",to:"/pppoe-accounts"}));
  const metrics=[
    {label:"Total Networks",value:nodes.length,to:"/networks"},
    {label:"Available Networks",value:nodes.filter(x=>x.status==="ONLINE").length,to:"/networks"},
    {label:"Total PPPoE Accounts",value:rows.length,to:"/pppoe-accounts"},
    {label:"Online Sessions",value:active.length,to:"/pppoe-accounts"},
    {label:"Offline Accounts",value:rows.filter(x=>x.status==="OFFLINE").length,to:"/pppoe-accounts"},
    {label:"Disabled Accounts",value:rows.filter(x=>x.status==="MAINTENANCE").length,to:"/pppoe-accounts"},
  ];
  return <section className="card network-dashboard"><div className="card-title"><div><h3>Network Operations</h3><p>Current infrastructure and PPPoE access status.</p></div></div>{!nodes.length&&!rows.length?<Empty label="network and PPPoE records" action={<Link className="button" to="/networks">View Networks</Link>}/>:<><div className="network-kpi-grid">{metrics.map(metric=><Link className="network-kpi" to={metric.to} key={metric.label}><small>{metric.label}</small><b>{metric.value}</b><span>View details</span></Link>)}</div>{networkWarnings.length||accountWarnings.length?<div className="warning-grid">{networkWarnings.length?<article className="warning-list"><h3>Network Warnings</h3>{networkWarnings.slice(0,3).map(warning=><Link to={warning.to} key={warning.label}><b>{warning.label}</b><span>{warning.detail}</span></Link>)}</article>:null}{accountWarnings.length?<article className="warning-list"><h3>Account Warnings</h3>{accountWarnings.slice(0,3).map(warning=><Link to={warning.to} key={warning.label}><b>{warning.label}</b><span>{warning.detail}</span></Link>)}</article>:null}</div>:<div className="dashboard-clear"><b>No current operational warnings.</b><span>Networks and PPPoE accounts are in their expected states.</span></div>}</>}</section>;
}
export function Reports() {
  const toast = useToast(), packs = useList("packages"), [filters, setFilters] = useState({ from: "", to: "", customerStatus: "", packageId: "", billingStatus: "" });
  const params = useMemo(() => ({ ...(filters.from ? { from: new Date(filters.from).toISOString() } : {}), ...(filters.to ? { to: new Date(`${filters.to}T23:59:59`).toISOString() } : {}), ...(filters.customerStatus ? { customerStatus: filters.customerStatus } : {}), ...(filters.packageId ? { packageId: filters.packageId } : {}), ...(filters.billingStatus ? { billingStatus: filters.billingStatus } : {}) }), [filters]);
  const report = useQuery({ queryKey: ["operational-report", params], queryFn: async () => {
    if (!demoMode) return (await api.get("/reports/operational", { params })).data.data;
    const customers = (demoRepo.list("customers") as any[]).filter(customer => (!filters.customerStatus || customer.status === filters.customerStatus) && (!filters.packageId || customer.packageId === filters.packageId) && (!filters.from || new Date(customer.createdAt || 0) >= new Date(filters.from)) && (!filters.to || new Date(customer.createdAt || 0) <= new Date(`${filters.to}T23:59:59`)));
    const invoices = (demoRepo.list("invoices") as any[]).filter(invoice => (!filters.billingStatus || invoice.status === filters.billingStatus) && (!filters.from || new Date(invoice.createdAt || invoice.dueDate) >= new Date(filters.from)) && (!filters.to || new Date(invoice.createdAt || invoice.dueDate) <= new Date(`${filters.to}T23:59:59`)));
    const payments = (demoRepo.list("payments") as any[]).filter(payment => payment.status === "VERIFIED");
    const byStatus = Object.fromEntries(customers.reduce((result, customer) => result.set(customer.status, (result.get(customer.status) || 0) + 1), new Map()));
    const byPackage = (demoRepo.list("packages") as any[]).map(pkg => ({ id: pkg.id, name: pkg.name, count: customers.filter(customer => customer.packageId === pkg.id).length })).filter(item => item.count);
    const invoiceStatuses = Object.entries(invoices.reduce((result, invoice) => ({ ...result, [invoice.status]: (result[invoice.status] || 0) + 1 }), {} as any)).map(([status, count]) => ({ status, count, total: invoices.filter(invoice => invoice.status === status).reduce((sum, invoice) => sum + Number(invoice.total || 0), 0) }));
    return { customers: { total: customers.length, byStatus, byPackage }, billing: { invoices: invoiceStatuses, payments: { count: payments.length, total: payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0) } } };
  }});
  const exportCsv = async () => { try {
    if (demoMode) {
      const rows = (demoRepo.list("customers") as any[]).filter(customer => (!filters.customerStatus || customer.status === filters.customerStatus) && (!filters.packageId || customer.packageId === filters.packageId)).map(customer => [customer.code, customer.name, customer.phone, customer.status, (demoRepo.get("packages", customer.packageId) as any)?.name || "", customer.billing || ""]);
      const csv = [["Customer Code", "Customer Name", "Phone", "Status", "Package", "Billing Status"], ...rows].map(row => row.map(value => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
      const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); link.download = "customers-report.csv"; link.click(); URL.revokeObjectURL(link.href);
    } else { const response = await api.get("/reports/customers.csv", { params, responseType: "blob" }); const link = document.createElement("a"); link.href = URL.createObjectURL(response.data); link.download = "customers-report.csv"; link.click(); URL.revokeObjectURL(link.href); }
    toast.push("success", "CSV report exported successfully.");
  } catch { toast.push("error", "Unable to export the CSV report. Please try again."); } };
  const summary = report.data;
  return <Page heading="Reports" sub="Customer, billing, and operational summaries from current data." action={<button onClick={exportCsv} disabled={report.isLoading}>Export CSV</button>}>
    <div className="filters"><input aria-label="Report start date" type="date" value={filters.from} onChange={event => setFilters(value => ({ ...value, from: event.target.value }))}/><input aria-label="Report end date" type="date" value={filters.to} onChange={event => setFilters(value => ({ ...value, to: event.target.value }))}/><select aria-label="Customer status" value={filters.customerStatus} onChange={event => setFilters(value => ({ ...value, customerStatus: event.target.value }))}><option value="">All customer statuses</option>{["PROSPECT", "PLANNED", "ACTIVE", "SUSPENDED", "ISOLATED", "TERMINATED"].map(status => <option key={status}>{status}</option>)}</select><select aria-label="Package" value={filters.packageId} onChange={event => setFilters(value => ({ ...value, packageId: event.target.value }))}><option value="">All packages</option>{(packs.data || []).map((pkg:any) => <option value={pkg.id} key={pkg.id}>{pkg.name}</option>)}</select><select aria-label="Billing status" value={filters.billingStatus} onChange={event => setFilters(value => ({ ...value, billingStatus: event.target.value }))}><option value="">All billing statuses</option>{["DRAFT", "PENDING", "PAID", "OVERDUE", "CANCELLED", "EXPIRED"].map(status => <option key={status}>{status}</option>)}</select></div>
    {report.isLoading ? <Skeleton lines={8}/> : report.error ? <div className="card dashboard-error"><h3>Report data is unavailable</h3><p className="error">We could not load this report. Please try again.</p><button onClick={() => report.refetch()}>Retry</button></div> : !summary?.customers.total ? <Empty label="report data"/> : <><div className="metric-grid"><article className="metric"><small>Total Customers</small><b>{summary.customers.total}</b><span>Matching active filters</span></article><article className="metric"><small>Active Customers</small><b>{summary.customers.byStatus.ACTIVE || 0}</b><span>Customer status: ACTIVE</span></article><article className="metric"><small>Suspended Customers</small><b>{summary.customers.byStatus.SUSPENDED || 0}</b><span>Customer status: SUSPENDED</span></article><article className="metric"><small>Verified Payments</small><b>{rupiah(Number(summary.billing.payments.total || 0))}</b><span>{summary.billing.payments.count} verified payments</span></article></div><div className="dashboard-grid"><article className="card"><h3>Customers by package</h3>{summary.customers.byPackage.length ? <div className="status-legend">{summary.customers.byPackage.map((item:any) => <span key={item.id}><i/> {item.name}<b>{item.count}</b></span>)}</div> : <Empty label="package assignments"/>}</article><article className="card"><h3>Invoice summary</h3>{summary.billing.invoices.length ? <div className="status-legend">{summary.billing.invoices.map((item:any) => <span key={item.status}><i/> {item.status}<b>{item.count}</b></span>)}</div> : <Empty label="invoices"/>}</article></div></>}
  </Page>;
}
function Tickets(){const toast=useToast(),customers=useList('customers'),[form,setForm]=useState<any>(null),[status,setStatus]=useState('');const tickets=useQuery({queryKey:['tickets',status],queryFn:async()=>demoMode?[]:(await api.get('/tickets',{params:{page:1,limit:100,...(status?{status}:{})}})).data.data});const create=async(event:any)=>{event.preventDefault();try{if(demoMode)throw new Error('Ticketing requires the API connection.');await api.post('/tickets',form);setForm(null);await tickets.refetch();toast.push('success','Ticket created.')}catch(error:any){toast.push('error',error?.response?.data?.message||error.message||'Ticket could not be created.')}};return <Page heading="Tickets" sub="Customer service and field-work tickets." action={<button onClick={()=>setForm({customerId:'',category:'GANGGUAN',priority:'MEDIUM',title:'',description:''})}>Create Ticket</button>}>{form&&<form className="card form-grid" onSubmit={create}><h3>Create Ticket</h3><Field label="Customer"><select required value={form.customerId} onChange={e=>setForm({...form,customerId:e.target.value})}><option value="">Select customer</option>{(customers.data||[]).map((c:any)=><option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</select></Field><Field label="Category"><select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{['GANGGUAN','PEMINDAHAN','QUALITY_CHECK'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Priority"><select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{['LOW','MEDIUM','HIGH','CRITICAL'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Title"><input required minLength={3} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></Field><Field label="Description"><textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" onClick={()=>setForm(null)}>Cancel</button><button>Create</button></div></form>}<div className="filters"><select aria-label="Ticket status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'].map(x=><option key={x}>{x}</option>)}</select></div>{tickets.isLoading?<Skeleton lines={6}/>:tickets.error?<div className="card"><p className="error">Ticket data is unavailable.</p><button onClick={()=>tickets.refetch()}>Retry</button></div>:!tickets.data?.length?<Empty label="tickets"/>:<div className="table-wrap"><table><thead><tr><th>Ticket</th><th>Customer</th><th>Priority</th><th>Status</th></tr></thead><tbody>{tickets.data.map((ticket:any)=><tr key={ticket.id}><td><Link className="table-link" to={`/tickets/${ticket.id}`}>{ticket.number}<small>{ticket.title}</small></Link></td><td>{ticket.customer?.name}</td><td><Badge value={ticket.priority}/></td><td><Badge value={ticket.status}/></td></tr>)}</tbody></table></div>}</Page>}
function ReliableTickets(){const toast=useToast(),nav=useNavigate(),perm=usePermission(),customers=useList('customers'),employees=useList('employees'),[form,setForm]=useState<any>(null),[saving,setSaving]=useState(false),[status,setStatus]=useState(''),[search,setSearch]=useState(''),tickets=useQuery({queryKey:['tickets',status,search],queryFn:async()=>{if(demoMode)throw new Error('Connect the backend to create and save tickets.');const r=(await api.get('/tickets',{params:{page:1,limit:100,sortBy:'updatedAt',sortOrder:'desc',...(status?{status}:{}),...(search?{search}:{})}})).data;return r.data}});const open=()=>setForm({customerId:'',category:'GANGGUAN',priority:'MEDIUM',title:'',description:'',employeeUserId:''});const save=async(e:any)=>{e.preventDefault();if(saving)return;if(!form.customerId||form.title.trim().length<3){toast.push('error','Select a customer and enter a title of at least 3 characters.');return}setSaving(true);try{const {employeeUserId,...payload}=form,created=(await api.post('/tickets',{...payload,description:payload.description?.trim()||undefined})).data.data;toast.push('success','Ticket saved.');if(employeeUserId){try{await api.put(`/tickets/${created.id}/assign`,{userId:employeeUserId});toast.push('success','Employee assigned.')}catch(error:any){toast.push('error',`Ticket saved, but assignment was not completed: ${error?.response?.data?.message||'check ticket update permission.'}`)}}nav(`/tickets/${created.id}`)}catch(error:any){toast.push('error',error?.response?.data?.message||'Ticket could not be saved. Check your ticket.create permission and backend connection.')}finally{setSaving(false)}};const rows=tickets.data||[];return <Page heading="Tickets" sub="Customer service and field-work tickets." action={perm.hasPermission('ticket.create')?<button onClick={open}>Create Ticket</button>:undefined}>{form&&<form className="card form-grid" onSubmit={save}><h3>Create Ticket</h3><Field label="Customer"><select required disabled={saving||customers.isLoading} value={form.customerId} onChange={e=>setForm({...form,customerId:e.target.value})}><option value="">{customers.isLoading?'Loading customers...':'Select customer'}</option>{(customers.data||[]).map((c:any)=><option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</select></Field>{customers.error&&<p className="error">Customers could not be loaded. Ticket creation requires customer.view access.</p>}<Field label="Category"><select disabled={saving} value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{['GANGGUAN','PEMINDAHAN','QUALITY_CHECK'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Priority"><select disabled={saving} value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{['LOW','MEDIUM','HIGH','CRITICAL'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Assign to employee/technician"><select disabled={saving||employees.isLoading||!!employees.error} value={form.employeeUserId} onChange={e=>setForm({...form,employeeUserId:e.target.value})}><option value="">{employees.error?'Employee list unavailable':'Unassigned'}</option>{(employees.data||[]).filter((x:any)=>x.status==='ACTIVE'&&x.userId).map((x:any)=><option key={x.id} value={x.userId}>{x.name} - {x.role}</option>)}</select></Field><Field label="Title"><input required disabled={saving} minLength={3} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></Field><Field label="Description"><textarea disabled={saving} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" disabled={saving} onClick={()=>setForm(null)}>Cancel</button><button disabled={saving||customers.isLoading||!!customers.error}>{saving?'Saving...':'Save Ticket'}</button></div></form>}<div className="filters"><input aria-label="Search tickets" placeholder="Search ticket or customer" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Ticket status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'].map(x=><option key={x}>{x}</option>)}</select><button className="secondary" disabled={tickets.isFetching} onClick={()=>tickets.refetch()}>Refresh</button></div>{tickets.isLoading?<Skeleton lines={6}/>:tickets.error?<div className="card"><p className="error">Ticket data is unavailable.</p><button onClick={()=>tickets.refetch()}>Retry</button></div>:!rows.length?<Empty label="tickets"/>:<div className="table-wrap"><table><thead><tr><th>Ticket ID</th><th>Customer</th><th>Category</th><th>Priority</th><th>Status</th><th>Assigned employee</th><th>Created</th><th>Updated</th></tr></thead><tbody>{rows.map((x:any)=><tr key={x.id}><td><Link className="table-link" to={`/tickets/${x.id}`}>{x.number}<small>{x.title}</small></Link></td><td>{x.customer?.name}</td><td>{x.category}</td><td><Badge value={x.priority}/></td><td><Badge value={x.status}/></td><td>{x.assignedEmployee?.name||'Unassigned'}</td><td>{new Date(x.createdAt).toLocaleString()}</td><td>{new Date(x.updatedAt).toLocaleString()}</td></tr>)}</tbody></table></div>}</Page>}
function OperationalTickets(){const toast=useToast(),nav=useNavigate(),perm=usePermission(),customers=useList('customers'),employees=useList('employees'),[form,setForm]=useState<any>(null),[status,setStatus]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[saving,setSaving]=useState(false),tickets=useQuery({queryKey:['tickets',{status,search,page}],placeholderData:(v:any)=>v,queryFn:async()=>{if(demoMode)throw new Error('Ticketing requires an API connection.');const r=(await api.get('/tickets',{params:{page,limit:20,sortBy:'updatedAt',sortOrder:'desc',...(status&&{status}),...(search&&{search})}})).data;return {rows:r.data,meta:r.meta}}});const create=async(e:any)=>{e.preventDefault();if(saving||!form.customerId||form.title.trim().length<3)return;setSaving(true);try{const {employeeUserId,...body}=form,created=(await api.post('/tickets',body)).data.data;if(employeeUserId)await api.put(`/tickets/${created.id}/assign`,{userId:employeeUserId});toast.push('success','Ticket created.');nav(`/tickets/${created.id}`)}catch(error:any){toast.push('error',error?.response?.data?.message||'Ticket could not be created.')}finally{setSaving(false)}};const rows=tickets.data?.rows||[],meta=tickets.data?.meta||{};return <Page heading="Tickets" sub="Customer service and field-work tickets." action={perm.hasPermission('ticket.create')?<button onClick={()=>setForm({customerId:'',category:'GANGGUAN',priority:'MEDIUM',title:'',description:'',employeeUserId:''})}>Create Ticket</button>:undefined}>{form&&<form className="card form-grid" onSubmit={create}><h3>Create Ticket</h3><Field label="Customer"><select required disabled={saving} value={form.customerId} onChange={e=>setForm({...form,customerId:e.target.value})}><option value="">Select customer</option>{(customers.data||[]).map((c:any)=><option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}</select></Field><Field label="Category"><select disabled={saving} value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{['GANGGUAN','PEMINDAHAN','QUALITY_CHECK'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Priority"><select disabled={saving} value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{['LOW','MEDIUM','HIGH','CRITICAL'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Assign to employee/technician"><select disabled={saving} value={form.employeeUserId} onChange={e=>setForm({...form,employeeUserId:e.target.value})}><option value="">Unassigned</option>{(employees.data||[]).filter((x:any)=>x.status==='ACTIVE'&&x.userId).map((x:any)=><option key={x.id} value={x.userId}>{x.name} - {x.role}</option>)}</select></Field><Field label="Title"><input required disabled={saving} minLength={3} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></Field><Field label="Description"><textarea disabled={saving} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" disabled={saving} type="button" onClick={()=>setForm(null)}>Cancel</button><button disabled={saving||customers.isLoading}>{saving?'Creating...':'Create Ticket'}</button></div></form>}<div className="filters"><input aria-label="Search tickets" placeholder="Search ticket or customer" value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/><select aria-label="Ticket status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">All statuses</option>{['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'].map(x=><option key={x}>{x}</option>)}</select><button className="secondary" disabled={tickets.isFetching} onClick={()=>tickets.refetch()}>Refresh</button></div>{tickets.isLoading?<Skeleton lines={6}/>:tickets.error?<div className="card"><p className="error">Ticket data is unavailable.</p><button onClick={()=>tickets.refetch()}>Retry</button></div>:!rows.length?<Empty label="tickets"/>:<div className="table-wrap"><table><thead><tr><th>Ticket ID</th><th>Customer</th><th>Category</th><th>Priority</th><th>Status</th><th>Assigned employee</th><th>Created</th><th>Updated</th></tr></thead><tbody>{rows.map((x:any)=><tr key={x.id}><td><Link className="table-link" to={`/tickets/${x.id}`}>{x.number}<small>{x.title}</small></Link></td><td><Link to={`/customers/${x.customer?.id}`}>{x.customer?.name}</Link></td><td>{x.category}</td><td><Badge value={x.priority}/></td><td><Badge value={x.status}/></td><td>{x.assignedEmployee?.name||'Unassigned'}</td><td>{new Date(x.createdAt).toLocaleString()}</td><td>{new Date(x.updatedAt).toLocaleString()}</td></tr>)}</tbody></table><div className="pagination"><span>Page {meta.page||page} of {meta.totalPages||1}  -  {meta.total||0} tickets</span><button className="secondary" disabled={page<=1||tickets.isFetching} onClick={()=>setPage(page-1)}>Previous</button><button className="secondary" disabled={page>=(meta.totalPages||1)||tickets.isFetching} onClick={()=>setPage(page+1)}>Next</button></div></div>}</Page>}
function OperationalTicketDetail(){const{id=''}=useParams(),toast=useToast(),perm=usePermission(),employees=useList('employees'),query=useQueryClient(),[note,setNote]=useState(''),[comment,setComment]=useState(''),[assignee,setAssignee]=useState(''),[busy,setBusy]=useState(false),ticket=useQuery({queryKey:['ticket',id],queryFn:async()=>{if(demoMode)throw new Error('Ticketing requires an API connection.');return (await api.get(`/tickets/${id}`)).data.data}});const run=async(work:()=>Promise<any>,message:string)=>{if(busy)return;setBusy(true);try{await work();await Promise.all([ticket.refetch(),query.invalidateQueries({queryKey:['tickets']})]);toast.push('success',message)}catch(error:any){toast.push('error',error?.response?.data?.message||'Ticket could not be updated.')}finally{setBusy(false)}};const openDocument=async(documentId:string,fileName:string)=>{try{const response=await api.get(`/tickets/${id}/documents/${documentId}`,{responseType:'blob'}),url=URL.createObjectURL(response.data),link=document.createElement('a');link.href=url;link.download=fileName;link.click();URL.revokeObjectURL(url)}catch{toast.push('error','Documentation file is unavailable.')}};if(ticket.isLoading)return <Page heading="Ticket" sub="Ticket detail"><Skeleton lines={6}/></Page>;if(ticket.error)return <Page heading="Ticket" sub="Ticket detail"><p className="error">Ticket data is unavailable.</p><button onClick={()=>ticket.refetch()}>Retry</button></Page>;const v=ticket.data,next=({OPEN:['CLOSED'],ASSIGNED:['IN_PROGRESS','CLOSED'],IN_PROGRESS:['RESOLVED'],RESOLVED:['CLOSED']} as any)[v.status]||[];return <Page heading={v.number} sub={v.title} action={<Link className="button secondary" to="/tickets">Back to Tickets</Link>}><article className="card info-list"><p><span>Customer</span><Link to={`/customers/${v.customer.id}`}>{v.customer.name}</Link></p><p><span>Category</span>{v.category}</p><p><span>Status</span><Badge value={v.status}/></p><p><span>Priority</span><Badge value={v.priority}/></p><p><span>Assigned</span>{v.assignedEmployee?.name||'Unassigned'}</p><p><span>Description</span>{v.description||'No description provided'}</p><p><span>Created</span>{new Date(v.createdAt).toLocaleString()}</p><p><span>Updated</span>{new Date(v.updatedAt).toLocaleString()}</p>{v.resolvedAt&&<p><span>Resolved</span>{new Date(v.resolvedAt).toLocaleString()}</p>}</article>{perm.hasPermission('ticket.update')&&<article className="card form-grid" style={{marginTop:16}}><h3>Manage ticket</h3><Field label="Assign to employee/technician"><select disabled={busy} value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Select active employee</option>{(employees.data||[]).filter((x:any)=>x.status==='ACTIVE'&&x.userId).map((x:any)=><option key={x.id} value={x.userId}>{x.name} - {x.role}</option>)}</select></Field><button disabled={busy||!assignee} onClick={()=>run(()=>api.put(`/tickets/${id}/assign`,{userId:assignee}),'Employee assigned.')}>{busy?'Saving...':'Assign / Reassign'}</button>{next.map((s:string)=>s==='RESOLVED'?<React.Fragment key={s}><Field label="Resolution note"><textarea disabled={busy} value={note} onChange={e=>setNote(e.target.value)}/></Field><button disabled={busy||!note.trim()} onClick={()=>run(()=>api.put(`/tickets/${id}/status`,{status:s,resolutionNote:note}),'Ticket resolved.')}>Resolve Ticket</button></React.Fragment>:<button key={s} className="secondary" disabled={busy} onClick={()=>run(()=>api.put(`/tickets/${id}/status`,{status:s}),`Ticket marked ${s}.`)}>Mark {s.replace('_',' ')}</button>)}</article>}<article className="card" style={{marginTop:16}}><h3>History & comments</h3>{v.comments?.length?v.comments.map((x:any)=><p key={x.id}><b>{x.author?.name||'System'}</b>  -  {new Date(x.createdAt).toLocaleString()}<br/>{x.message}</p>):<Empty label="comments"/>}{perm.hasPermission('ticket.update')&&<div className="form-grid"><Field label="Add comment"><textarea disabled={busy} value={comment} onChange={e=>setComment(e.target.value)}/></Field><button disabled={busy||!comment.trim()} onClick={()=>run(async()=>{await api.post(`/tickets/${id}/comments`,{message:comment});setComment('')},'Comment added.')}>Add Comment</button></div>}</article>{v.documents?.length?<article className="card" style={{marginTop:16}}><h3>Documentation</h3>{v.documents.map((d:any)=><p key={d.id}><button className="secondary" onClick={()=>openDocument(d.id,d.fileName)}>{d.fileName}</button>  -  {new Date(d.createdAt).toLocaleString()}  -  {d.uploader?.name||'Unknown uploader'}</p>)}</article>:null}</Page>}
function CustomerTickets(){const [status,setStatus]=useState(''),tickets=useQuery({queryKey:['customer-portal-tickets',status],queryFn:async()=>{if(demoMode)throw new Error('Customer portal needs an authenticated API session.');return (await api.get('/customer-portal/tickets',{params:{page:1,limit:20,...(status?{status}:{})}})).data}});return <Page heading="My Service Tickets" sub="Read-only status for your service requests and field work."><div className="filters"><select aria-label="My ticket status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'].map(value=><option key={value}>{value}</option>)}</select></div>{tickets.isLoading?<Skeleton lines={6}/>:tickets.error?<div className="card"><h3>Access unavailable</h3><p className="error">Your service tickets could not be loaded. Verify that this account is linked to your customer profile.</p><button onClick={()=>tickets.refetch()}>Retry</button></div>:!tickets.data?.data.length?<Empty label="service tickets"/>:<div className="table-wrap"><table><thead><tr><th>Ticket</th><th>Status</th><th>Scheduled</th><th>Resolution</th><th>Documentation</th></tr></thead><tbody>{tickets.data.data.map((ticket:any)=><tr key={ticket.id}><td><b>{ticket.number}</b><small>{ticket.title}</small></td><td><Badge value={ticket.status}/></td><td>{ticket.scheduledAt?new Date(ticket.scheduledAt).toLocaleString():"Not scheduled"}</td><td>{ticket.resolution||"Work in progress"}</td><td>{ticket.documentation?.length?ticket.documentation.map((doc:any)=><button className="secondary" key={doc.id} onClick={async()=>{const response=await api.get(`/customer-portal/tickets/${ticket.id}/documents/${doc.id}`,{responseType:'blob'});const url=URL.createObjectURL(response.data),link=document.createElement('a');link.href=url;link.download=doc.fileName;link.click();URL.revokeObjectURL(url)}}>{doc.fileName}</button>):'None'}</td></tr>)}</tbody></table></div>}</Page>}
function TicketDetail(){const{id=''}=useParams(),toast=useToast(),perm=usePermission(),[note,setNote]=useState(''),[qcNote,setQcNote]=useState(''),[qcSaving,setQcSaving]=useState(false),ticket=useQuery({queryKey:['ticket',id],queryFn:async()=>{if(demoMode)throw new Error('Ticketing requires the API connection.');return (await api.get(`/tickets/${id}`)).data.data}}),qc=useQuery({queryKey:['ticket-qc',id],enabled:!!id&&!demoMode,queryFn:async()=> (await api.get(`/tickets/${id}/quality-check`)).data.data});const resolve=async()=>{try{await api.put(`/tickets/${id}/status`,{status:'RESOLVED',resolutionNote:note});await ticket.refetch();toast.push('success','Ticket resolved.')}catch(error:any){toast.push('error',error?.response?.data?.message||'Ticket could not be updated.')}};const review=async(status:string)=>{if(qcSaving||!qcNote.trim()){toast.push('error','QC notes are required.');return}setQcSaving(true);try{await api.put(`/tickets/${id}/quality-check`,{status,notes:qcNote});await Promise.all([qc.refetch(),ticket.refetch()]);toast.push('success',status==='PASSED'?'QC passed.':'QC failed; task returned for correction.')}catch(error:any){toast.push('error',error?.response?.data?.message||'QC could not be saved.')}finally{setQcSaving(false)}};if(ticket.isLoading)return <Page heading="Ticket" sub="Ticket detail"><Skeleton lines={6}/></Page>;if(ticket.error)return <Page heading="Ticket" sub="Ticket detail"><p className="error">Ticket data is unavailable.</p></Page>;const value=ticket.data;return <Page heading={value.number} sub={value.title}><article className="card info-list"><p><span>Customer</span>{value.customer.name}</p><p><span>Status</span><Badge value={value.status}/></p><p><span>Priority</span><Badge value={value.priority}/></p><p><span>Assigned</span>{value.assignedEmployee?.name||'Unassigned'}</p><p><span>Description</span>{value.description}</p></article>{value.status==='IN_PROGRESS'&&<article className="card" style={{marginTop:16}}><Field label="Resolution note"><textarea value={note} onChange={e=>setNote(e.target.value)}/></Field><button disabled={!note.trim()} onClick={resolve}>Resolve ticket</button></article>}<article className="card" style={{marginTop:16}}><h3>Quality check</h3>{qc.isLoading?<Skeleton lines={2}/>:qc.error?<p className="error">QC data is unavailable.</p>:qc.data?<><Badge value={qc.data.status}/><p>{qc.data.notes||'No notes'}</p><p>{qc.data.reviewer?.name||'Not reviewed'} {qc.data.reviewedAt&&` -  ${new Date(qc.data.reviewedAt).toLocaleString()}`}</p></>:<p className="muted">Pending after resolution.</p>}{perm.hasPermission('ticket.quality_review')&&value.status==='RESOLVED'&&<><Field label="QC notes"><textarea value={qcNote} onChange={e=>setQcNote(e.target.value)}/></Field><div className="row-actions"><button disabled={qcSaving||!qcNote.trim()} onClick={()=>review('PASSED')}>{qcSaving?'Saving...':'Pass QC'}</button><button className="secondary" disabled={qcSaving||!qcNote.trim()} onClick={()=>review('FAILED')}>Fail QC</button></div></>}</article><article className="card" style={{marginTop:16}}><h3>History & comments</h3>{value.comments?.length?value.comments.map((comment:any)=><p key={comment.id}>{comment.message}</p>):<Empty label="comments"/>}</article></Page>}
export function Customers() { /* operational list implementation */
  const packs = useList("packages"), perm=usePermission(),
    [searchInput,setSearchInput]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[page,setPage]=useState(1),[limit,setLimit]=useState(25),[sortBy,setSortBy]=useState('name'),[sortOrder,setSortOrder]=useState('asc'),
    [edit, setEdit] = useState<Partial<Customer> | null>(null),
    [remove, setRemove] = useState<Customer | null>(null),
    toast = useToast(),
    query = useQueryClient();
  useEffect(()=>{const timer=setTimeout(()=>{setSearch(searchInput);setPage(1)},300);return()=>clearTimeout(timer)},[searchInput]);
  const q=useCustomerList({page,limit,search,status,sortBy,sortOrder}),list=(q.data?.data||[])as any[],meta=q.data?.meta||{page,limit,total:0,totalPages:1};
  const save = async (v: Partial<Customer>) => {try{if(demoMode)demoRepo.saveCustomer(v);else{const rawPppoe=(v as any).pppoe,username=rawPppoe?.username?.trim();if(username&&(!rawPppoe.networkId||!v.packageId||(!v.id&&!rawPppoe.password)))throw new Error('PPPoE requires a MikroTik network, a package, and a password for a new account.');const pppoe=username?{...rawPppoe,username}:undefined,body={code:v.code,name:v.name,phone:v.phone,email:v.email||undefined,address:v.address,latitude:v.latitude,longitude:v.longitude,status:v.status,billingDay:v.billingDay,packageId:v.packageId||null,pppoe};if(v.id)await api.put(`/customers/${v.id}`,body);else {await api.post('/customers',body);setPage(1);setSortBy('createdAt');setSortOrder('desc')}}await query.invalidateQueries({queryKey:["customers"]});await query.invalidateQueries({queryKey:['customers-operational']});toast.push("success",`Customer ${v.id ? "updated" : "created"} successfully.`);setEdit(null)}catch(error:any){toast.push('error',error?.response?.data?.message||error?.message||'Unable to save customer.')}};
  return (
    <Page
      heading="Customers"
      sub="Manage ISP customers, packages, billing status, and account information."
      action={perm.hasPermission('customer.create')?<button onClick={() => setEdit({})}>+ Add Customer</button>:undefined}
    >
      <div className="stat-strip">
        <span>
          Total matching <b>{meta.total}</b>
        </span>
        <span>
          Page{" "}
          <b>
            {meta.page} / {meta.totalPages}
          </b>
        </span>
        <span>
          Page size{" "}
          <b>
            {limit} per page
          </b>
        </span>
        <span>
          Filters{" "}
          <b>
            {(search||status)?<button className="link-button" onClick={()=>{setSearchInput('');setSearch('');setStatus('');setPage(1)}}>Clear filters</button>:'Operational view'}
          </b>
        </span>
      </div>
      <div className="filters">
        <input
          placeholder="Search customer, code, phone, or internet number..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select value={status} onChange={(e) => {setStatus(e.target.value);setPage(1)}}>
          <option value="">All statuses</option>
          <option>PROSPECT</option><option>PLANNED</option><option>ACTIVE</option><option>SUSPENDED</option><option>ISOLATED</option><option>TERMINATED</option>
        </select>
        <select value={sortBy} onChange={e=>{setSortBy(e.target.value);setPage(1)}}><option value="createdAt">Sort: Newest</option><option value="name">Sort: Name</option><option value="code">Sort: Code</option><option value="status">Sort: Status</option></select>
        <select value={sortOrder} onChange={e=>{setSortOrder(e.target.value);setPage(1)}}><option value="asc">Ascending</option><option value="desc">Descending</option></select>
        <select value={limit} onChange={e=>{setLimit(Number(e.target.value));setPage(1)}}><option value="25">25 / page</option><option value="50">50 / page</option><option value="100">100 / page</option></select>
      </div>
      <Table
        loading={q.isLoading}
        empty={!list.length}
        headers={[
          "Customer",
          "Phone",
          "Internet No.",
          "Status",
          "",
        ]}
      >
        <tbody>
          {list.map((x) => { const op=(x as any).operational;
            return (
              <tr key={x.id}>
                <td><Link className="table-link" to={"/customers/" + x.id}>{x.name}<small>{x.code}</small></Link></td>
                <td>{x.phone}</td>
                <td>{op?.pppoe?.username||'Not assigned'}<small>{op?.network?.name||''}</small></td>
                <td><Badge value={x.status} /></td>
                <td className="row-actions">
                  <Link to={"/customers/" + x.id}>View</Link>
                  {perm.hasPermission('customer.update')&&<button onClick={() => setEdit(x)}>Edit</button>}
                  {perm.hasPermission('customer.delete')&&<button className="danger-text" onClick={() => setRemove(x)}>Delete</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <div className="row-actions" style={{justifyContent:'space-between',marginTop:12}}><small>Showing {meta.total?((meta.page-1)*meta.limit)+1:0}-{Math.min(meta.page*meta.limit,meta.total)} of {meta.total}</small><span><button className="secondary" disabled={meta.page<=1||q.isFetching} onClick={()=>setPage(meta.page-1)}>Previous</button><button disabled={meta.page>=meta.totalPages||q.isFetching} onClick={()=>setPage(meta.page+1)}>Next</button></span></div>
      {edit && (
        <CustomerForm
          value={edit}
          packages={(packs.data || []) as Package[]}
          close={() => setEdit(null)}
          save={save}
        />
      )}
      <ConfirmDialog
        open={!!remove}
        title="Delete customer?"
        detail="This action cannot be undone."
        onCancel={() => setRemove(null)}
        onConfirm={async() => {try{if(demoMode)demoRepo.removeCustomer(remove!.id);else await api.delete(`/customers/${remove!.id}`);query.invalidateQueries({queryKey:["customers"]});query.invalidateQueries({queryKey:['customers-operational']});toast.push("success", "Customer deleted successfully.");setRemove(null)}catch(error:any){toast.push('error',error?.response?.data?.message||'Unable to delete customer.')}}}
      />
    </Page>
  );
}
export function CustomerForm({
  value,
  packages,
  close,
  save,
}: {
  value: Partial<Customer>;
  packages: Package[];
  close: () => void;
  save: (v: Partial<Customer>) => void;
}) {
  const [v, setV] = useState(value as any), networks=useList('networks');
  const set = (k: keyof Customer, x: any) => setV({ ...v, [k]: x });
  return (
    <Modal title={v.id ? "Edit Customer" : "Add Customer"} close={close}>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          save(v);
        }}
      >
        <h3>Basic Information</h3>
        <Field label="Customer Code">
          <input
            required
            value={v.code || ""}
            onChange={(e) => set("code", e.target.value)}
            placeholder="FSI-000007"
          />
        </Field>
        <Field label="Full Name">
          <input
            required
            value={v.name || ""}
            onChange={(e) => set("name", e.target.value)}
          />
        </Field>
        <Field label="Phone">
          <input
            required
            value={v.phone || ""}
            onChange={(e) => set("phone", e.target.value)}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            value={v.email || ""}
            onChange={(e) => set("email", e.target.value)}
          />
        </Field>
        <h3>Address</h3>
        <Field label="Address">
          <input
            required
            value={v.address || ""}
            onChange={(e) => set("address", e.target.value)}
          />
        </Field>
        <Field label="City">
          <input
            value={v.city || ""}
            onChange={(e) => set("city", e.target.value)}
          />
        </Field>
        <Field label="Postal Code">
          <input
            value={v.postalCode || ""}
            onChange={(e) => set("postalCode", e.target.value)}
          />
        </Field>
        <h3>Subscription</h3>
        <Field label="Package">
          <select
            value={v.packageId || ""}
            onChange={(e) => set("packageId", e.target.value||undefined)}
          >
            <option value="">Not assigned</option>
            {packages.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <h3>PPPoE (optional)</h3>
        <Field label="PPPoE username"><input value={v.pppoe?.username||''} onChange={e=>setV({...v,pppoe:{...v.pppoe,username:e.target.value}})} placeholder="customer.username"/></Field>
        <Field label="MikroTik network"><select value={v.pppoe?.networkId||''} onChange={e=>setV({...v,pppoe:{...v.pppoe,networkId:e.target.value}})}><option value="">Not assigned</option>{((networks.data||[])as any[]).filter(x=>x.type==='MIKROTIK').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        {v.pppoe?.username&&<Field label="PPPoE password"><input type="password" value={v.pppoe?.password||''} onChange={e=>setV({...v,pppoe:{...v.pppoe,password:e.target.value}})} placeholder={v.id?'Leave blank to keep existing password':'Required for a new PPPoE account'}/></Field>}
        <Field label="Installation Date">
          <input
            type="date"
            value={v.installationDate || "2026-08-12"}
            onChange={(e) => set("installationDate", e.target.value)}
          />
        </Field>
        <Field label="Status">
          <select
            value={v.status || "ACTIVE"}
            onChange={(e) => set("status", e.target.value)}
          >
            {['PROSPECT','PLANNED','ACTIVE','SUSPENDED','ISOLATED','TERMINATED'].map(status => <option key={status}>{status}</option>)}
          </select>
        </Field>
        <Field label="Billing Day">
          <input
            type="number"
            min="1"
            max="31"
            value={v.billingDay || 10}
            onChange={(e) => set("billingDay", +e.target.value)}
          />
        </Field>
        <div style={{gridColumn:'1/-1'}}><MapPicker value={{latitude:v.latitude,longitude:v.longitude}} onChange={(location)=>setV({...v,...location})}/></div>
        <div className="form-actions">
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
          <button>Save Customer</button>
        </div>
      </form>
    </Modal>
  );
}
export function CustomerDetail() {
  const { id = "" } = useParams(), detail=useQuery({queryKey:['customer',id],queryFn:async()=>demoMode?demoCustomerForUi(demoRepo.get("customers",id)):customerForUi((await api.get(`/customers/${id}`)).data.data)}),
    c = detail.data as any as Customer | undefined,
    packs = demoRepo.list("packages") as Package[],
    invoices = demoRepo.list("invoices") as Invoice[];
  if(detail.isLoading)return <Page heading="Customer" sub="Loading customer profile"><Skeleton lines={6}/></Page>;
  if (!c) return <NotFound />;
  const op=(c as any).operational, p = op?.package || packs.find((x) => x.id === c.packageId) || (c as any).subscriptions?.[0]?.package || {name:'Unassigned',price:0};
  return (
    <Page
      heading={c.name}
      sub={c.code}
      action={
        <Link className="button" to="/customers">
          Back to Customers
        </Link>
      }
    >
      <div className="detail-hero">
        <div className="avatar big">{c.name[0]}</div>
        <div>
          <h2>
            {c.name} <Badge value={c.status} />
          </h2>
          <p>
            {c.address}, {c.city}  -  {c.phone}
          </p>
        </div>
        <Link className="button secondary" to="/customers">
          Edit Customer
        </Link>
      </div>
      <div className="metric-grid four">
        <article className="metric">
          <small>Monthly Fee</small>
          <b>{rupiah(p.price)}</b>
          <span>{p.name}</span>
        </article>
        <article className="metric">
          <small>Current Billing</small>
          <b>{op?.billing?.status||c.billing||'No billing record'}</b>
          <span>Billing day {c.billingDay}</span>
        </article>
        <article className="metric">
          <small>Last Payment</small>
          <b>{op?.billing?.latestPayment?.paidAt||c.lastPayment||'No payment record'}</b>
          <span>Bank Transfer</span>
        </article>
        <article className="metric">
          <small>Outstanding</small>
          <b>{op?.billing?.status === "OVERDUE" && op?.billing?.latestInvoice?.amount ? rupiah(Number(op.billing.latestInvoice.amount)) : '-'}</b>
          <span>Current balance</span>
        </article>
      </div>
      <div className="dashboard-grid lower">
        <article className="card info-list">
          <h3>Customer Information</h3>
          <p>
            <span>Email</span>
            {c.email}
          </p>
          <p>
            <span>Phone</span>
            {c.phone}
          </p>
          <p>
            <span>Address</span>
            {c.address}, {c.city} {c.postalCode}
          </p>
          {validCoordinates(c)&&<div style={{marginTop:12}}><small>Saved location</small><MapPicker value={{latitude:c.latitude,longitude:c.longitude}} onChange={()=>undefined}/></div>}
          <h3>Subscription</h3>
          <p>
            <span>Package</span>
            {p.name}
          </p>
          <p>
            <span>Installation</span>
            {c.installationDate}
          </p>
        </article>
        <article className="card">
          <h3>Payment History</h3>
          {invoices
            .filter((x) => x.customerId === c.id)
            .map((x) => (
              <div className="activity" key={x.id}>
                <i>I</i>
                <div>
                  <b>{x.number}</b>
                  <small>
                    {x.period}  -  {rupiah(x.total)}
                  </small>
                </div>
                <Badge value={x.status} />
              </div>
            )) || <Empty label="payment history" />}
        </article>
      </div>
      {op&&<div className="dashboard-grid lower"><article className="card info-list"><h3>Service & connection</h3><p><span>Package</span>{op.package?.name||'Not assigned'}</p><p><span>Bandwidth</span>{op.package?.bandwidthProfile?`${op.package.bandwidthProfile.downloadMbps}/${op.package.bandwidthProfile.uploadMbps} Mbps`:'Not assigned'}</p><p><span>PPPoE</span>{op.pppoe?.username||'Not assigned'}</p><p><span>Network</span>{op.network?.name||'Not assigned'}</p><p><span>Session</span><Badge value={op.session?.status||'UNAVAILABLE'}/></p>{op.session?.status==='ONLINE'&&<><p><span>IP</span>{op.session.ip}</p><p><span>Uptime</span>{op.session.uptime}</p></>}</article><article className="card info-list"><h3>Billing & access</h3><p><span>Billing</span><Badge value={op.billing?.status||'UNKNOWN'}/></p><p><span>Invoice</span>{op.billing?.latestInvoice?.number||'No invoice'}</p><p><span>Due date</span>{op.billing?.latestInvoice?.dueDate||'-'}</p><p><span>Current access</span><Badge value={op.access?.currentState||'UNKNOWN'}/></p><p><span>Desired access</span><Badge value={op.access?.desiredState||'REVIEW_REQUIRED'}/></p>{op.access?.warningState&&<p className="error">Review required</p>}</article></div>}
      {!op&&<CustomerNetworkDetail customer={c} />}
      <CustomerActions customer={c as any} currentPackage={p as Package} />
      <CustomerTicketsForDetail customer={c as any}/>
    </Page>
  );
}
function CustomerTicketsForDetail({customer}:{customer:any}){const perm=usePermission(),tickets=useQuery({queryKey:['customer-tickets',customer.id],enabled:perm.hasPermission('ticket.view')&&!demoMode,queryFn:async()=>{const r=(await api.get('/tickets',{params:{page:1,limit:100,search:customer.code}})).data.data;return r.filter((x:any)=>x.customer?.id===customer.id)}});if(!perm.hasPermission('ticket.view'))return null;return <article className="card" style={{marginTop:16}}><div className="card-title"><div><h3>Service Tickets</h3><p>Tickets linked to this customer.</p></div>{perm.hasPermission('ticket.create')&&<Link className="button" to="/tickets">Create Ticket</Link>}</div>{demoMode?<p className="muted">Ticket records require the connected API.</p>:tickets.isLoading?<Skeleton lines={3}/>:tickets.error?<><p className="error">Customer tickets are unavailable.</p><button onClick={()=>tickets.refetch()}>Retry</button></>:!tickets.data?.length?<Empty label="tickets for this customer"/>:<div className="info-list">{tickets.data.map((x:any)=><p key={x.id}><span><Link to={`/tickets/${x.id}`}>{x.number}</Link></span><Badge value={x.status}/>  -  {x.title}</p>)}</div>}</article>}
function CustomerNetworkDetail({ customer }: { customer: Customer }) {
  const perm=usePermission(), accounts=useList("pppoeAccounts"), networks=useList("networks"), profiles=useList("bandwidthProfiles"), sessions=useQuery({queryKey:["pppoeSessions"],queryFn:async()=>demoMode?demoRepo.listPppoeSessions():(await api.get("/pppoe-sessions")).data.data});
  if(!perm.hasPermission("pppoe.view")||!perm.hasPermission("network.view"))return null;
  if(accounts.isLoading||networks.isLoading||profiles.isLoading||sessions.isLoading)return <article className="card"><h3>Network</h3><Skeleton lines={4}/></article>;
  if(accounts.error||networks.error||profiles.error||sessions.error)return <article className="card"><h3>Network</h3><p className="error">Unable to load customer network details.</p></article>;
  const account=((accounts.data||[]) as PppoeAccount[]).find(x=>x.customerId===customer.id); if(!account)return <article className="card"><h3>Network</h3><Empty label="assigned PPPoE accounts"/></article>;
  const network=((networks.data||[]) as Network[]).find(x=>x.id===account.networkId),pkg=demoRepo.get("packages",account.packageId) as Package|undefined,profile=((profiles.data||[]) as BandwidthProfile[]).find(x=>x.id===account.bandwidthProfileId||x.id===pkg?.bandwidthProfileId),session=(sessions.data||[]).find((x:any)=>x.accountId===account.id),access=demoRepo.accessStatus(account),desired=desiredNetworkAccessState({invoiceStatus:customer.billing,graceDays:3}),warnings=[account.status==="MAINTENANCE"?"Account is disabled.":"",desired==="SUSPENSION_REQUIRED"?"Billing policy requires suspension.":"",desired==="REVIEW_REQUIRED"?"Billing state requires review.":""].filter(Boolean);
  return <article className="card info-list" style={{marginTop:16}}><h3>Network</h3><p><span>Router</span>{network?.name||"Unassigned"}</p><p><span>PPPoE account</span>{account.username} <Badge value={account.status}/></p><p><span>Session</span>{session?<>{session.ipAddress} - {session.uptime}</>:"Offline"}</p><p><span>Package</span>{pkg?.name||"Unassigned"}</p><p><span>Bandwidth profile</span>{profile?`${profile.name} (${profile.downloadMbps}/${profile.uploadMbps} Mbps)`:"Unassigned"}</p><p><span>Network access</span><Badge value={access}/></p><p><span>Desired billing access</span><Badge value={desired}/></p>{warnings.map(x=><p key={x}><span>Warning</span>{x}</p>)}</article>;
}
export function CustomerActions({customer,currentPackage}:{customer:any;currentPackage:Package}){const perm=usePermission(),toast=useToast(),query=useQueryClient(),packs=useList('packages'),[mode,setMode]=useState<'cash'|'package'|'password'|'traffic'|null>(null),[packageId,setPackageId]=useState(''),[password,setPassword]=useState(''),[amount,setAmount]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false);const invoices=(customer.invoices||((demoRepo.list('invoices') as Invoice[]).filter(invoice=>invoice.customerId===customer.id))) as any[];const refresh=async()=>{await Promise.all([query.invalidateQueries({queryKey:['customer',customer.id]}),query.invalidateQueries({queryKey:['customers']}),query.invalidateQueries({queryKey:['invoices']}),query.invalidateQueries({queryKey:['payments']}),query.invalidateQueries({queryKey:['pppoeAccounts']})])};const run=async()=>{setBusy(true);try{if(mode==='package'){if(demoMode)demoRepo.saveCustomer({...customer,packageId});else await api.put(`/customers/${customer.id}/package`,{packageId});toast.push('success','Package changed successfully.')}if(mode==='password'){if(demoMode){const account=(demoRepo.list('pppoeAccounts') as PppoeAccount[]).find(value=>value.customerId===customer.id);if(!account)throw new Error('No PPPoE account is assigned.');demoRepo.savePppoe({...account,password})}else await api.post(`/customers/${customer.id}/password`,{password});toast.push('success','PPPoE password updated.')}if(mode==='cash'){const invoice=invoices.find(value=>value.status==='PENDING'||value.status==='OVERDUE');if(!invoice)throw new Error('No payable invoice is available.');if(demoMode)demoRepo.recordPayment({invoiceId:invoice.id,methodId:'pm-cash',amount:Number(amount),date:new Date().toISOString().slice(0,10),reference:'',notes:note||undefined});else await api.post(`/customers/${customer.id}/cash-payment`,{invoiceId:invoice.id,amount,paidAt:new Date().toISOString(),notes:note||undefined});toast.push('success','Cash payment recorded.')}await refresh();setMode(null);setPassword('');setNote('')}catch(error:any){toast.push('error',error?.response?.data?.message||error?.message||'Action could not be completed.')}finally{setBusy(false)}};const traffic=useQuery({queryKey:['customer-traffic',customer.id],enabled:mode==='traffic',queryFn:async()=>{if(!demoMode)return (await api.get(`/customers/${customer.id}/traffic`)).data.data;const account=(demoRepo.list('pppoeAccounts') as PppoeAccount[]).find(value=>value.customerId===customer.id),session=account&&demoRepo.listPppoeSessions().find(value=>value.accountId===account.id);return session?{available:true,session:{ipAddress:session.ipAddress,uptime:session.uptime,state:'ONLINE',network:demoRepo.get('networks',session.networkId)?.name}}:{available:false,message:'Traffic is unavailable; no active session is connected.'}}});return <article className="card" style={{marginTop:16}}><h3>Customer Actions</h3><div className="row-actions" style={{marginTop:12}}>{perm.hasPermission('customer.payment')&&<button onClick={()=>{setAmount('');setMode('cash')}}>Cash Payment</button>}{perm.hasPermission('customer.package_update')&&<button onClick={()=>{setPackageId(customer.packageId||'');setMode('package')}}>Change Package</button>}{perm.hasPermission('customer.password_update')&&<button onClick={()=>setMode('password')}>Set Password</button>}{perm.hasPermission('customer.traffic_view')&&<button className="secondary" onClick={()=>setMode('traffic')}>View Traffic</button>}</div>{mode==='cash'&&<Modal title="Record Cash Payment" close={()=>setMode(null)}><p className="muted">Customer: {customer.name}  -  Method: CASH</p><Field label="Amount"><input required type="number" min="1" value={amount} onChange={event=>setAmount(event.target.value)}/></Field><Field label="Notes"><textarea value={note} onChange={event=>setNote(event.target.value)}/></Field><div className="form-actions"><button className="secondary" onClick={()=>setMode(null)}>Cancel</button><button disabled={busy||!amount} onClick={run}>Confirm Cash Payment</button></div></Modal>}{mode==='package'&&<Modal title="Change Package" close={()=>setMode(null)}><p className="muted">Current package: {currentPackage.name}</p><Field label="New package"><select value={packageId} onChange={event=>setPackageId(event.target.value)}>{(packs.data||[]).filter((item:any)=>item.isActive!==false).map((item:any)=><option key={item.id} value={item.id}>{item.name}  -  {item.downloadMbps}/{item.uploadMbps} Mbps</option>)}</select></Field><div className="form-actions"><button className="secondary" onClick={()=>setMode(null)}>Cancel</button><button disabled={busy||!packageId||packageId===customer.packageId} onClick={run}>Confirm Change</button></div></Modal>}{mode==='password'&&<Modal title="Set PPPoE Password" close={()=>setMode(null)}><p className="muted">The existing password is never shown or returned.</p><Field label="New password"><input type="password" value={password} onChange={event=>setPassword(event.target.value)}/></Field><div className="form-actions"><button className="secondary" onClick={()=>setMode(null)}>Cancel</button><button disabled={busy||!password} onClick={run}>Update Password</button></div></Modal>}{mode==='traffic'&&<Modal title="Traffic and Session" close={()=>setMode(null)}>{traffic.isLoading?<Skeleton lines={3}/>:traffic.data?.available?<div className="info-list"><p><span>State</span>{traffic.data.session.state}</p><p><span>IP</span>{traffic.data.session.ipAddress}</p><p><span>Uptime</span>{traffic.data.session.uptime}</p><p><span>Network</span>{traffic.data.session.network}</p></div>:<p className="muted">{traffic.data?.message||'Traffic is currently unavailable.'}</p>}</Modal>}</article>}
function OperationalPackages(){const perm=usePermission(),toast=useToast(),query=useQueryClient(),packages=useList('packages'),[form,setForm]=useState<any>(null),[saving,setSaving]=useState(false);const save=async(e:any)=>{e.preventDefault();if(saving)return;setSaving(true);try{await api.post('/packages',{...form,downloadMbps:Number(form.downloadMbps),uploadMbps:Number(form.uploadMbps),price:String(form.price),isActive:true});await query.invalidateQueries({queryKey:['packages']});toast.push('success','Package saved.');setForm(null)}catch(error:any){toast.push('error',error?.response?.data?.message||'Package could not be saved.')}finally{setSaving(false)}};const rows=packages.data||[];return <Page heading="Packages" sub="Internet plans stored in the operational database." action={perm.hasPermission('package.create')?<button onClick={()=>setForm({name:'',downloadMbps:'',uploadMbps:'',price:'',billingCycle:'MONTHLY',description:''})}>Add Package</button>:undefined}>{form&&<form className="card form-grid" onSubmit={save}><h3>Add Package</h3><Field label="Package name"><input required disabled={saving} minLength={2} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></Field><Field label="Download Mbps"><input required disabled={saving} min="1" type="number" value={form.downloadMbps} onChange={e=>setForm({...form,downloadMbps:e.target.value})}/></Field><Field label="Upload Mbps"><input required disabled={saving} min="1" type="number" value={form.uploadMbps} onChange={e=>setForm({...form,uploadMbps:e.target.value})}/></Field><Field label="Monthly price"><input required disabled={saving} min="0" step="0.01" type="number" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></Field><Field label="Billing cycle"><select disabled={saving} value={form.billingCycle} onChange={e=>setForm({...form,billingCycle:e.target.value})}><option value="MONTHLY">Monthly</option><option value="CUSTOM">Custom</option></select></Field><Field label="Description"><textarea disabled={saving} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" disabled={saving} onClick={()=>setForm(null)}>Cancel</button><button disabled={saving}>{saving?'Saving...':'Save Package'}</button></div></form>}{packages.isLoading?<Skeleton lines={6}/>:packages.error?<div className="card"><p className="error">Package data is unavailable.</p><button onClick={()=>packages.refetch()}>Retry</button></div>:!rows.length?<Empty label="packages" action={perm.hasPermission('package.create')?<button onClick={()=>setForm({name:'',downloadMbps:'',uploadMbps:'',price:'',billingCycle:'MONTHLY',description:''})}>Add Package</button>:undefined}/>:<div className="package-grid">{rows.map((p:any)=><article className="package-card" key={p.id}><Badge value={p.isActive?'ACTIVE':'INACTIVE'}/><h2>{p.name}</h2><p>{p.description||'No description'}</p><div className="speed"><b>{p.downloadMbps}</b> Mbps <span>download</span><b>{p.uploadMbps}</b> Mbps <span>upload</span></div><strong>{rupiah(Number(p.price))}<small>/ month</small></strong></article>)}</div>}</Page>}
function Packages() {
  const q = useList("packages"),
    profiles = useList("bandwidthProfiles"),
    [search, setSearch] = useState(""),
    [profileEdit, setProfileEdit] = useState<Partial<BandwidthProfile> | null>(
      null,
    ),
    [packageEdit, setPackageEdit] = useState<Package | null>(null),
    toast = useToast(),
    query = useQueryClient(),
    perm = usePermission(),
    list = ((q.data || []) as Package[]).filter((x) =>
      x.name.toLowerCase().includes(search.toLowerCase()),
    );
  const saveProfile = async (v: Partial<BandwidthProfile>) => {
      try {
        if (demoMode) demoRepo.saveBandwidthProfile(v);
        else if (v.id) await api.put(`/bandwidth-profiles/${v.id}`, v);
        else await api.post("/bandwidth-profiles", v);
        query.invalidateQueries({ queryKey: ["bandwidthProfiles"] });
        toast.push(
          "success",
          `Bandwidth profile ${v.id ? "updated" : "created"} successfully.`,
        );
        setProfileEdit(null);
      } catch (e: any) {
        toast.push(
          "error",
          e?.response?.data?.message ||
            e?.message ||
            "Unable to save bandwidth profile.",
        );
      }
    },
    assign = async (profileId: string) => {
      if (!packageEdit) return;
      try {
        if (demoMode)
          demoRepo.assignBandwidthProfile(
            packageEdit.id,
            profileId || undefined,
          );
        else
          await api.put(`/packages/${packageEdit.id}`, {
            bandwidthProfileId: profileId || null,
          });
        query.invalidateQueries({ queryKey: ["packages"] });
        query.invalidateQueries({ queryKey: ["pppoeAccounts"] });
        toast.push("success", "Package bandwidth profile updated.");
        setPackageEdit(null);
      } catch (e: any) {
        toast.push(
          "error",
          e?.response?.data?.message ||
            e?.message ||
            "Unable to assign bandwidth profile.",
        );
      }
    };
  return (
    <Page
      heading="Packages"
      sub="Manage internet plans, pricing, and availability."
      action={
        perm.hasPermission("bandwidth_profile.create") ? (
          <button onClick={() => setProfileEdit({ status: "ONLINE" })}>
            Manage Bandwidth Profiles
          </button>
        ) : undefined
      }
    >
      <div className="filters">
        <input
          placeholder="Search packages..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select>
          <option>All statuses</option>
          <option>Active</option>
          <option>Inactive</option>
        </select>
      </div>
      {q.isLoading ? (
        <Skeleton lines={8} />
      ) : (
        <div className="package-grid">
          {list.map((p) => {
            const profile = (profiles.data || []).find(
              (x: any) => x.id === p.bandwidthProfileId,
            );
            return (
              <article className="package-card" key={p.id}>
                <div>
                  <Badge value={p.isActive ? "ACTIVE" : "INACTIVE"} />
                </div>
                <h2>{p.name}</h2>
                <p>{p.description}</p>
                <div className="speed">
                  <b>{p.downloadMbps}</b> Mbps <span>download</span>
                  <b>{p.uploadMbps}</b> Mbps <span>upload</span>
                </div>
                <p>
                  <b>Profile:</b>{" "}
                  {profile
                    ? `${profile.name} (${profile.downloadMbps}/${profile.uploadMbps} Mbps)`
                    : "Not assigned"}
                </p>
                <strong>
                  {rupiah(p.price)}
                  <small>/ month</small>
                </strong>
                <footer>
                  <span>{p.customers} customers</span>
                  <span>
                    {perm.hasPermission("package.update") && (
                      <button
                        className="secondary"
                        onClick={() => setPackageEdit(p)}
                      >
                        Assign profile
                      </button>
                    )}{" "}
                    <Link to={"/packages/" + p.id}>View details</Link>
                  </span>
                </footer>
              </article>
            );
          })}
        </div>
      )}
      {profileEdit && (
        <Modal
          title={`${profileEdit.id ? "Edit" : "Create"} Bandwidth Profile`}
          close={() => setProfileEdit(null)}
        >
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              saveProfile(profileEdit);
            }}
          >
            <Field label="Profile name">
              <input
                required
                value={profileEdit.name || ""}
                onChange={(e) =>
                  setProfileEdit({ ...profileEdit, name: e.target.value })
                }
              />
            </Field>
            <Field label="Download Mbps">
              <input
                required
                min="1"
                type="number"
                value={profileEdit.downloadMbps || ""}
                onChange={(e) =>
                  setProfileEdit({
                    ...profileEdit,
                    downloadMbps: +e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Upload Mbps">
              <input
                required
                min="1"
                type="number"
                value={profileEdit.uploadMbps || ""}
                onChange={(e) =>
                  setProfileEdit({
                    ...profileEdit,
                    uploadMbps: +e.target.value,
                  })
                }
              />
            </Field>
            <Field label="Status">
              <select
                value={profileEdit.status || "ONLINE"}
                onChange={(e) =>
                  setProfileEdit({ ...profileEdit, status: e.target.value })
                }
              >
                {["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <div className="form-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setProfileEdit(null)}
              >
                Cancel
              </button>
              <button>Save Profile</button>
            </div>
          </form>
        </Modal>
      )}
      {packageEdit && (
        <Modal
          title={`Assign profile to ${packageEdit.name}`}
          close={() => setPackageEdit(null)}
        >
          <div className="form-grid">
            <Field label="Bandwidth Profile">
              <select
                defaultValue={packageEdit.bandwidthProfileId || ""}
                onChange={(e) => assign(e.target.value)}
              >
                <option value="">No profile</option>
                {(profiles.data || []).map((x: any) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({x.downloadMbps}/{x.uploadMbps} Mbps)
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setPackageEdit(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}
      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <div>
            <h3>Bandwidth Profiles</h3>
            <p>Reusable profiles for package and PPPoE provisioning.</p>
          </div>
          {perm.hasPermission("bandwidth_profile.create") && (
            <button onClick={() => setProfileEdit({ status: "ONLINE" })}>
              Add Profile
            </button>
          )}
        </div>
        <Table
          loading={profiles.isLoading}
          empty={!(profiles.data || []).length}
          headers={["Profile", "Download", "Upload", "Status", ""]}
        >
          <tbody>
            {(profiles.data || []).map((x: any) => (
              <tr key={x.id}>
                <td>
                  <b>{x.name}</b>
                </td>
                <td>{x.downloadMbps} Mbps</td>
                <td>{x.uploadMbps} Mbps</td>
                <td>
                  <Badge value={x.status} />
                </td>
                <td>
                  {perm.hasPermission("bandwidth_profile.update") && (
                    <button onClick={() => setProfileEdit(x)}>Edit</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>
    </Page>
  );
}
function PackageDetail() {
  const { id = "" } = useParams(),
    p = demoRepo.get("packages", id) as Package | undefined;
  if (!p) return <NotFound />;
  return (
    <Page
      heading={p.name}
      sub="Package configuration and customer allocation"
      action={
        <Link className="button" to="/packages">
          Back to Packages
        </Link>
      }
    >
      <div className="detail-hero">
        <div className="package-icon">PKG</div>
        <div>
          <h2>
            {p.name} <Badge value={p.isActive ? "ACTIVE" : "INACTIVE"} />
          </h2>
          <p>{p.description}</p>
        </div>
        <button>Edit Package</button>
      </div>
      <div className="metric-grid four">
        <article className="metric">
          <small>Download Speed</small>
          <b>{p.downloadMbps} Mbps</b>
          <span>Maximum downstream</span>
        </article>
        <article className="metric">
          <small>Upload Speed</small>
          <b>{p.uploadMbps} Mbps</b>
          <span>Maximum upstream</span>
        </article>
        <article className="metric">
          <small>Monthly Price</small>
          <b>{rupiah(p.price)}</b>
          <span>Per {p.billingCycle.toLowerCase()}</span>
        </article>
        <article className="metric">
          <small>Customers</small>
          <b>{p.customers}</b>
          <span>Active subscription count</span>
        </article>
      </div>
      <article className="card">
        <h3>Package Details</h3>
        <div className="info-list">
          <p>
            <span>Billing cycle</span>
            {p.billingCycle}
          </p>
          <p>
            <span>Status</span>
            <Badge value={p.isActive ? "ACTIVE" : "INACTIVE"} />
          </p>
          <p>
            <span>Description</span>
            {p.description}
          </p>
        </div>
      </article>
    </Page>
  );
}
function Invoices() {
  const q = useList("invoices"),
    customerQuery = useList("customers"),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [customer, setCustomer] = useState(""),
    [from, setFrom] = useState(""),
    [create, setCreate] = useState(false);
  const rows = (q.data || []) as Invoice[],
    customers = (customerQuery.data || []) as Customer[],
    list = rows.filter(
      (x) =>
        (!status || x.status === status) &&
        (!customer || x.customerId === customer) &&
        (!from || x.dueDate >= from) &&
        (!search ||
          `${x.number} ${x.customer}`
            .toLowerCase()
            .includes(search.toLowerCase())),
    );
  return (
    <Page
      heading="Invoices"
      sub="Manage customer billing and invoice status."
      action={
        <button onClick={() => setCreate(true)}>+ Create Invoice</button>
      }
    >
      <div className="stat-strip">
        <span>
          Total Invoices <b>{rows.length}</b>
        </span>
        <span>
          Pending <b>{rows.filter((x) => x.status === "PENDING").length}</b>
        </span>
        <span>
          Paid <b>{rows.filter((x) => x.status === "PAID").length}</b>
        </span>
        <span>
          Overdue <b>{rows.filter((x) => x.status === "OVERDUE").length}</b>
        </span>
      </div>
      <div className="filters">
        <input
          placeholder="Search invoices..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option>PAID</option>
          <option>PENDING</option>
          <option>OVERDUE</option>
          <option>CANCELLED</option>
        </select>
        <select value={customer} onChange={(e) => setCustomer(e.target.value)}>
          <option value="">All customers</option>
          {customers.map((x) => (
            <option value={x.id} key={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="Due date from"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </div>
      <Table
        loading={q.isLoading}
        empty={!list.length}
        headers={[
          "Invoice Number",
          "Customer",
          "Billing Period",
          "Amount",
          "Due Date",
          "Status",
          "",
        ]}
      >
        <tbody>
          {list.map((x) => (
            <tr key={x.id}>
              <td>
                <b>{x.number}</b>
              </td>
              <td>{x.customer}</td>
              <td>{x.period}</td>
              <td>{rupiah(x.total)}</td>
              <td>{x.dueDate}</td>
              <td>
                <Badge value={x.status} />
              </td>
              <td>
                <Link className="table-link" to={"/invoices/" + x.id}>
                  View invoice
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {create && <InvoiceForm close={() => setCreate(false)} />}
    </Page>
  );
}
function InvoiceForm({ close }: { close: () => void }) {
  const now = new Date(), periodStartDefault = new Date(now.getFullYear(), now.getMonth(), 1), periodEndDefault = new Date(now.getFullYear(), now.getMonth() + 1, 0), dueDateDefault = new Date(now.getFullYear(), now.getMonth(), Math.min(now.getDate(), periodEndDefault.getDate())), toInputDate = (value: Date) => value.toISOString().slice(0, 10),
    customerQuery=useList('customers'), packsQuery=useList('packages'),
    customers = (customerQuery.data || []) as Customer[],
    packs = (packsQuery.data || []) as Package[],
    [customerId, setCustomer] = useState(''),
    [period, setPeriod] = useState(() => new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(now)),
    [periodStart, setStart] = useState(() => toInputDate(periodStartDefault)),
    [periodEnd, setEnd] = useState(() => toInputDate(periodEndDefault)),
    [dueDate, setDue] = useState(() => toInputDate(dueDateDefault)),
    [discount, setDiscount] = useState(0),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    q = useQueryClient(),
    toast = useToast();
  useEffect(()=>{if(!customerId&&customers[0])setCustomer(customers[0].id)},[customerId,customers]);
  const c = customers.find((x) => x.id === customerId),
    p = packs.find((x) => x.id === c?.packageId),
    total = Math.max(0, numberValue(p?.price) - discount);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!c || !p) { setError('Customer and package data must be available before creating an invoice.'); return; }
    if (periodEnd < periodStart || dueDate < periodStart) {
      setError("Check the billing period and due date.");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post("/invoices", {
          customerId,
          periodStart: new Date(periodStart).toISOString(),
          periodEnd: new Date(periodEnd).toISOString(),
          dueDate: new Date(dueDate).toISOString(),
          discountAmount: String(discount),
          items: [
            {
              description: `${p.name} - ${period}`,
              quantity: 1,
              unitPrice: String(p.price),
            },
          ],
        });
      q.invalidateQueries({ queryKey: ["invoices"] });
      q.invalidateQueries({ queryKey: ["payments"] });
      toast.push("success", "Invoice created. Open the invoice to download the PDF if needed.");
      close();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Unable to create invoice.",
      );
    } finally {
      setSaving(false);
    }
  };
  if (customerQuery.isLoading || packsQuery.isLoading)
    return <Modal title="Create Invoice" close={close}><Skeleton lines={6} /></Modal>;
  if (customerQuery.error || packsQuery.error)
    return <Modal title="Create Invoice" close={close}><p className="error">Customer or package data is unavailable.</p><button onClick={() => { customerQuery.refetch(); packsQuery.refetch(); }}>Retry</button></Modal>;
  if (!c || !p)
    return <Modal title="Create Invoice" close={close}><p className="error">No billable customer package is available.</p></Modal>;
  return (
    <Modal title="Create Invoice" close={close}>
      <form className="invoice-form" onSubmit={submit}>
        <div>
          <Field label="Customer">
            <select
              value={customerId}
              onChange={(e) => setCustomer(e.target.value)}
            >
              {customers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}  -  {x.code}
                </option>
              ))}
            </select>
          </Field>
          <p className="muted">
            {c.code}  -  {p.name}  -  {rupiah(p.price)}/month
          </p>
          <Field label="Billing Period">
            <input value={period} onChange={(e) => setPeriod(e.target.value)} />
          </Field>
          <Field label="Period Start">
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setStart(e.target.value)}
            />
          </Field>
          <Field label="Period End">
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
          <Field label="Due Date">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDue(e.target.value)}
            />
          </Field>
          <Field label="Discount">
            <input
              min="0"
              max={p.price}
              type="number"
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value))}
            />
          </Field>
          {error && <p className="error">{error}</p>}
        </div>
        <aside className="invoice-summary">
          <h3>Invoice Summary</h3>
          <p>
            <span>Customer</span>
            {c.name}
          </p>
          <p>
            <span>Billing Period</span>
            {period}
          </p>
          <p>
            <span>Package</span>
            {p.name}
          </p>
          <hr />
          <p>
            <span>Subtotal</span>
            {rupiah(p.price)}
          </p>
          <p>
            <span>Discount</span>
            {rupiah(discount)}
          </p>
          <p className="total">
            <span>Total</span>
            {rupiah(total)}
          </p>
          <button disabled={saving}>
            {saving ? "Creating..." : "Create Invoice"}
          </button>
        </aside>
      </form>
    </Modal>
  );
}
function InvoiceDetail() {
  const { id = "" } = useParams(),
    invoice = useQuery({queryKey:['invoice',id],enabled:!!id,queryFn:async()=>invoiceForUi((await api.get(`/invoices/${id}`)).data.data)}),
    [confirm, setConfirm] = useState(false),
    q = useQueryClient(),
    toast = useToast();
  if(invoice.isLoading)return <Page heading="Invoice" sub="Invoice detail"><Skeleton lines={6}/></Page>;
  if(invoice.error)return <Page heading="Invoice" sub="Invoice detail"><p className="error">Invoice data is unavailable.</p><button onClick={()=>invoice.refetch()}>Retry</button></Page>;
  const i=invoice.data;
  if (!i) return <NotFound />;
  return (
    <Page
      heading={i.number}
      sub={`Invoice for ${i.customer}`}
      action={
        <span className="invoice-actions">
          <button className="secondary" onClick={() => downloadInvoicePdf(i)}>
            Download PDF
          </button>
        <Link className="button" to="/invoices">
          Back to Invoices
        </Link>
        </span>
      }
    >
      <div className="invoice-header">
        <div>
          <b>STATUS</b>
          <Badge value={i.status} />
        </div>
        <div>
          <b>BILLING PERIOD</b>
          <span>{i.period}</span>
        </div>
        <div>
          <b>DUE DATE</b>
          <span>{i.dueDate}</span>
        </div>
        <div>
          <b>TOTAL DUE</b>
          <strong>{rupiah(i.total)}</strong>
        </div>
      </div>
      <div className="dashboard-grid lower">
        <article className="card">
          <h3>Bill To</h3>
          <p className="muted">
            {i.customer}
            <br />
            FiberSync customer account
            <br />
            Bandung, West Java
          </p>
          <table>
            <thead>
              <tr>
                <th>Invoice Item</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {i.items.map((x) => (
                <tr key={x.description}>
                  <td>{x.description}</td>
                  <td>{x.quantity}</td>
                  <td>{rupiah(x.unitPrice)}</td>
                  <td>{rupiah(x.quantity * x.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="totals">
            <p>
              <span>Subtotal</span>
              {rupiah(i.total)}
            </p>
            <p>
              <span>Discount</span>
              {rupiah(0)}
            </p>
            <p className="total">
              <span>Total</span>
              {rupiah(i.total)}
            </p>
          </div>
        </article>
        <aside className="card">
          <h3>Payment History</h3>
          {i.payments.length ? (
            i.payments.map((p) => (
              <div className="activity" key={p.id}>
                <i>OK</i>
                <div>
                  <b>{rupiah(p.amount)}</b>
                  <small>
                    {p.method}  -  {p.date}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <Empty label="payments" />
          )}
          <div className="stack-actions">
            {!["PAID", "CANCELLED"].includes(i.status) && (
              <Link className="button" to={"/payments?invoice=" + i.id}>
                Record Payment
              </Link>
            )}
            {!["PAID", "CANCELLED"].includes(i.status) && (
              <button
                className="secondary danger-text"
                onClick={() => setConfirm(true)}
              >
                Cancel Invoice
              </button>
            )}
          </div>
        </aside>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Cancel invoice?"
        detail="Are you sure you want to cancel this invoice?"
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {try{await api.post(`/invoices/${i.id}/cancel`);q.invalidateQueries({queryKey:["invoices"]});invoice.refetch();toast.push("success","Invoice cancelled successfully.");setConfirm(false)}catch(error:any){toast.push("error",error?.response?.data?.message||"Invoice could not be cancelled.")}}}
      />
    </Page>
  );
}
function Payments() {
  const invoiceQuery = useQuery({queryKey:["payment-monthly-invoices"],queryFn:async()=>{if(demoMode)return demoRepo.list("invoices");const first=(await api.get("/invoices",{params:{page:1,limit:100}})).data,pages=first.meta?.totalPages||1,rest=await Promise.all(Array.from({length:pages-1},(_,index)=>api.get("/invoices",{params:{page:index+2,limit:100}})));return [first,...rest.map(response=>response.data)].flatMap(response=>response.data).map(invoiceForUi)}}),
    customerQuery = useQuery({queryKey:["payment-monthly-customers"],queryFn:async()=>{if(demoMode)return demoRepo.list("customers");const first=(await api.get("/customers",{params:{page:1,limit:100}})).data,pages=first.meta?.totalPages||1,rest=await Promise.all(Array.from({length:pages-1},(_,index)=>api.get("/customers",{params:{page:index+2,limit:100}})));return [first,...rest.map(response=>response.data)].flatMap(response=>response.data).map(customerForUi)}}),
    methods = useQuery({queryKey:["payment-methods"],queryFn:async()=> (await api.get("/payment-methods")).data.data}),
    [create,setCreate]=useState(false),
    [invoiceId,setInvoice]=useState(new URLSearchParams(useLocation().search).get("invoice")||""),
    [search,setSearch]=useState(""),
    now=new Date(),
    [month,setMonth]=useState(String(now.getMonth()+1).padStart(2,"0")),
    [year,setYear]=useState(String(now.getFullYear()));
  const invoices=(invoiceQuery.data||[]) as Invoice[], customers=(customerQuery.data||[]) as Customer[], selectedPeriod=`${year}-${month}`,
    years=Array.from(new Set([String(now.getFullYear()),...invoices.map(x=>dateOnly(x.periodStart||x.dueDate).slice(0,4)).filter(Boolean)])).sort((a,b)=>Number(b)-Number(a)),
    billingRows=customers.map(customer=>{const invoice=invoices.find(item=>item.customerId===customer.id&&dateOnly(item.periodStart||item.dueDate).startsWith(selectedPeriod)),payment=invoice?.payments?.find((item:any)=>item.status==="VERIFIED")||invoice?.payments?.[0],status=invoice?.status==="PAID"||payment?.status==="VERIFIED"?"PAID":invoice?(invoice.status==="CANCELLED"?"CANCELLED":"UNPAID"):"NO INVOICE";return {customer,invoice,payment,status}}).filter(row=>!search||`${row.customer.code} ${row.customer.name} ${row.invoice?.number||""}`.toLowerCase().includes(search.toLowerCase())),
    paidRows=billingRows.filter(row=>row.status==="PAID"), unpaidRows=billingRows.filter(row=>row.status==="UNPAID"||row.status==="NO INVOICE"),
    totalBilled=billingRows.reduce((sum,row)=>sum+(row.invoice?.status==="CANCELLED"?0:numberValue(row.invoice?.total)),0), totalPaid=paidRows.reduce((sum,row)=>sum+numberValue(row.invoice?.total),0),
    monthOptions=["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  return <Page heading="Payments" sub="Monitor payment status for every customer by billing month." action={<button onClick={()=>setCreate(true)}>+ Record Payment</button>}>
    <div className="stat-strip"><span>Customers <b>{billingRows.length}</b></span><span>Paid <b>{paidRows.length}</b></span><span>Unpaid <b>{unpaidRows.length}</b></span><span>Collected <b>{rupiah(totalPaid)} / {rupiah(totalBilled)}</b></span></div>
    <div className="filters"><input placeholder="Search customer or invoice..." value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Billing month" value={month} onChange={e=>setMonth(e.target.value)}>{monthOptions.map((name,index)=><option key={name} value={String(index+1).padStart(2,"0")}>{name}</option>)}</select><select aria-label="Billing year" value={year} onChange={e=>setYear(e.target.value)}>{years.map(value=><option key={value} value={value}>{value}</option>)}</select></div>
    <Table loading={invoiceQuery.isLoading||customerQuery.isLoading||methods.isLoading} empty={!billingRows.length} headers={["Customer","Customer ID","Invoice","Billing Period","Bill Amount","Payment Date","Status",""]}><tbody>{billingRows.map(({customer,invoice,payment,status})=><tr key={customer.id}><td><b>{customer.name}</b></td><td>{customer.code}</td><td>{invoice?.number||"-"}</td><td>{invoice?.period||"-"}</td><td>{invoice?rupiah(invoice.total):"-"}</td><td>{payment?dateOnly(payment.paidAt||payment.createdAt):"-"}</td><td><Badge value={status}/></td><td>{invoice&&status==="UNPAID"?<Link className="table-link" to={"/payments?invoice="+invoice.id}>Record payment</Link>:invoice?<Link className="table-link" to={"/invoices/"+invoice.id}>View invoice</Link>:"-"}</td></tr>)}</tbody></Table>
    {create&&<PaymentForm invoiceId={invoiceId} invoices={invoices} methods={(methods.data||[]) as any[]} close={()=>setCreate(false)} setInvoice={setInvoice}/>}</Page>;
}
function LegacyPayments() {
  const q = useList("payments"),
    inv = useList("invoices"),
    methods = useQuery({
      queryKey: ["payment-methods"],
      queryFn: async () => (await api.get("/payment-methods")).data.data,
    }),
    [create, setCreate] = useState(false),
    [invoiceId, setInvoice] = useState(
      new URLSearchParams(useLocation().search).get("invoice") || "",
    ),
    [search, setSearch] = useState(""),
    [method, setMethod] = useState(""),
    [from, setFrom] = useState(""),
    today = new Date().toISOString().slice(0, 10),
    currentMonth = today.slice(0, 7);
  const list = ((q.data || []) as Payment[]).filter(
    (p) =>
      (!search ||
        `${p.reference} ${p.customer} ${p.invoice}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!method || p.method === method) &&
      (!from || p.date >= from),
  );
  return (
    <Page
      heading="Payments"
      sub="Track customer payments and manual payment records."
      action={
        <button onClick={() => setCreate(true)}>+ Record Payment</button>
      }
    >
      <div className="stat-strip">
        <span>
          Total Payments <b>{list.length}</b>
        </span>
        <span>
          Today <b>{list.filter((x) => x.date === today).length}</b>
        </span>
        <span>
          This Month{" "}
          <b>{list.filter((x) => x.date.startsWith(currentMonth)).length}</b>
        </span>
        <span>
          Verified <b>{list.filter((x) => x.status === "VERIFIED").length}</b>
        </span>
      </div>
      <div className="filters">
        <input
          placeholder="Search payment, customer, or invoice..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">All payment methods</option>
          {(methods.data || []).map((m: any) => (
            <option key={m.id} value={m.name}>
              {m.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="Payment date from"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </div>
      <Table
        loading={q.isLoading || methods.isLoading}
        empty={!list.length}
        headers={[
          "Payment Reference",
          "Invoice",
          "Customer",
          "Amount",
          "Method",
          "Payment Date",
          "Status",
          "",
        ]}
      >
        <tbody>
          {list.map((p) => (
            <tr key={p.id}>
              <td>
                <b>{p.reference}</b>
              </td>
              <td>{p.invoice}</td>
              <td>{p.customer}</td>
              <td>{rupiah(p.amount)}</td>
              <td>{p.method}</td>
              <td>{p.date}</td>
              <td>
                <Badge value={p.status} />
              </td>
              <td>
                <Link className="table-link" to={"/payments/" + p.id}>
                  View
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {create && (
        <PaymentForm
          invoiceId={invoiceId}
          invoices={(inv.data || []) as Invoice[]}
          methods={(methods.data || []) as any[]}
          close={() => setCreate(false)}
          setInvoice={setInvoice}
        />
      )}
    </Page>
  );
}
function PaymentForm({
  invoiceId,
  invoices,
  methods,
  close,
  setInvoice,
}: {
  invoiceId: string;
  invoices: Invoice[];
  methods: any[];
  close: () => void;
  setInvoice: (x: string) => void;
}) {
  const payable = invoices.filter((x) =>
      ["PENDING", "OVERDUE"].includes(x.status),
    ),
    initial = invoiceId || payable[0]?.id || "",
    [selected, setSelected] = useState(initial),
    [methodId, setMethod] = useState(""),
    [reference, setRef] = useState(""),
    [notes, setNotes] = useState(""),
    [date, setDate] = useState(() => new Date().toISOString().slice(0, 10)),
    [amount, setAmount] = useState(
      invoices.find((x) => x.id === initial)?.total || 0,
    ),
    [error, setError] = useState(""),
    q = useQueryClient(),
    toast = useToast(),
    i = invoices.find((x) => x.id === selected),
    due = i?.total || 0;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!i || !methodId) {
      setError("Invoice and payment method are required.");
      return;
    }
    try {
      await api.post("/payments", {
          invoiceId: i.id,
          methodId,
          amount: String(amount),
          paidAt: new Date(date).toISOString(),
          reference,
          notes,
        });
      q.invalidateQueries({ queryKey: ["payments"] });
      q.invalidateQueries({ queryKey: ["invoices"] });
      q.invalidateQueries({ queryKey: ["invoice", i.id] });
      q.invalidateQueries({ queryKey: ["dashboard"] });
      toast.push("success", "Payment recorded successfully.");
      close();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Payment could not be recorded.",
      );
    }
  };
  return (
    <Modal title="Record Manual Payment" close={close}>
      <form className="form-grid" onSubmit={submit}>
        <Field label="Invoice">
          <select
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setInvoice(e.target.value);
              setAmount(
                invoices.find((x) => x.id === e.target.value)?.total || 0,
              );
            }}
          >
            {payable.map((x) => (
              <option key={x.id} value={x.id}>
                {x.number}  -  {x.customer}
              </option>
            ))}
          </select>
        </Field>
        {i && (
          <div className="payment-preview">
            <span>
              Customer <b>{i.customer}</b>
            </span>
            <span>
              Invoice <b>{i.number}</b>
            </span>
            <span>
              Billing period <b>{i.period}</b>
            </span>
            <span>
              Outstanding amount <b>{rupiah(due)}</b>
            </span>
          </div>
        )}
        <Field label="Amount">
          <input
            required
            type="number"
            min="1"
            value={amount}
            onChange={(e) => setAmount(+e.target.value)}
          />
          <small>
            Must equal the outstanding amount; partial payments are not
            supported.
          </small>
        </Field>
        <Field label="Payment Method">
          <select
            required
            value={methodId}
            onChange={(e) => setMethod(e.target.value)}
          >
            <option value="">Select a method</option>
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Payment Date">
          <input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Reference">
          <input
            value={reference}
            onChange={(e) => setRef(e.target.value)}
            placeholder="Transfer or receipt reference"
          />
        </Field>
        <Field label="Notes">
          <input
            value={notes}
            maxLength={5000}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Manual verification note"
          />
        </Field>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
          <button disabled={!i}>Record Payment</button>
        </div>
      </form>
    </Modal>
  );
}
const employeePermissionGroups=[['Network',['network.view','network.create','network.update','network.delete','network.test_connection']],['PPPoE',['pppoe.view','pppoe.create','pppoe.update','pppoe.delete']],['Bandwidth Profile',['bandwidth_profile.view','bandwidth_profile.create','bandwidth_profile.update','bandwidth_profile.delete']],['GenieACS',['genieacs.view','genieacs.update']],['OLT',['olt.view','olt.create','olt.update','olt.delete']],['Server',['server.view','server.create','server.update','server.delete']],['ODC',['odc.view','odc.create','odc.update','odc.delete']],['ODP',['odp.view','odp.create','odp.update','odp.delete']],['Join Closure',['join_closure.view','join_closure.create','join_closure.update','join_closure.delete']],['Topology Mapping',['topology_mapping.view','topology_mapping.create','topology_mapping.update','topology_mapping.delete']],['Tasks',['ticket.view','ticket.update']],['Other application access',['dashboard.view','customer.view','customer.create','customer.update','customer.delete','package.view','package.create','package.update','package.delete','invoice.view','invoice.create','invoice.update','invoice.delete','payment.view','payment.create','payment.update','payment.delete','income.view','income.create','income.update','income.delete','expense.view','expense.create','expense.update','expense.delete','audit.view','employee.view','employee.create','employee.update','employee.delete']]] as const;
const employeeRoles=['SUPER_ADMIN','ADMIN','OPERATOR','FINANCE','TEKNISI','CUSTOMER'];
function EmployeeHistory({employee,close}:{employee:Employee;close:()=>void}){const history=useQuery({queryKey:['employee-history',employee.id],queryFn:async()=>{if(demoMode)throw new Error('Employee history requires backend audit logs.');return (await api.get(`/audit-history/employee/${employee.id}`,{params:{page:1,limit:50}})).data.data}});return <Modal title={`History for ${employee.name}`} close={close}>{history.isLoading?<Skeleton lines={4}/>:history.error?<p className="error">Employee history is unavailable.</p>:!history.data?.length?<Empty label="employee history"/>:<div className="info-list">{history.data.map((item:any)=><p key={item.id}><span>{new Date(item.createdAt).toLocaleString()}</span><b>{item.action}</b>  -  {item.actor||'System'}</p>)}</div>}</Modal>}
function Employees(){const perm=usePermission(),toast=useToast(),query=useQueryClient(),[edit,setEdit]=useState<(Partial<Employee>&{password?:string})|null>(null),[reset,setReset]=useState<Employee|null>(null),[history,setHistory]=useState<Employee|null>(null),[nextPassword,setNextPassword]=useState(''),[toggle,setToggle]=useState<Employee|null>(null),q=useQuery({queryKey:['employees'],queryFn:async()=>demoMode?demoRepo.list('employees'):(await api.get('/employees')).data.data}),roles=useQuery({queryKey:['employee-roles'],enabled:!demoMode,queryFn:async()=> (await api.get('/employees/roles')).data.data}),rows=(q.data||[])as Employee[];const refresh=()=>query.invalidateQueries({queryKey:['employees']});const save=async()=>{if(!edit)return;try{const payload={...edit,roleCode:(edit as any).roleCode||(edit as any).role};if(demoMode)demoRepo.saveEmployee(edit);else if(edit.id)await api.put(`/employees/${edit.id}`,payload);else await api.post('/employees',payload);refresh();setEdit(null);toast.push('success','Employee saved.')}catch(error:any){toast.push('error',error?.response?.data?.message||'Unable to save employee.')}};const changeStatus=async()=>{if(!toggle)return;try{const body:{status:Employee['status']}={status:toggle.status==='ACTIVE'?'INACTIVE':'ACTIVE'};if(demoMode)demoRepo.saveEmployee({...toggle,...body});else await api.put(`/employees/${toggle.id}`,body);refresh();setToggle(null);toast.push('success','Employee status updated.')}catch{toast.push('error','Unable to update employee status.')}};const resetPassword=async()=>{if(!reset||!nextPassword)return;try{if(demoMode)demoRepo.saveEmployee({...reset,password:nextPassword});else await api.post(`/employees/${reset.id}/reset-password`,{password:nextPassword});setReset(null);setNextPassword('');toast.push('success','Password reset.')}catch{toast.push('error','Unable to reset password.')}};if(!perm.hasPermission('employee.view'))return <Forbidden/>;return <Page heading="Employees" sub="Manage employee accounts, roles, and access to existing application modules." action={perm.hasPermission('employee.create')?<button onClick={()=>setEdit({status:'ACTIVE',role:'OPERATOR',permissions:[],customPermissions:true})}>Add Employee</button>:undefined}>{q.isLoading?<Skeleton lines={6}/>:q.error?<p className="error">Employee data is unavailable. Please try again.</p>:!rows.length?<Empty label="employees"/>:<Table headers={['Employee','Phone','Role','Status','Permissions','']}><tbody>{rows.map(employee=><tr key={employee.id}><td><b>{employee.name}</b><small>{employee.email}</small></td><td>{employee.phone}</td><td>{employee.role}</td><td><Badge value={employee.status}/></td><td>{employee.permissions.includes('*')?'All application access':`${employee.permissions.length} selected`}</td><td className="row-actions"><button onClick={()=>setHistory(employee)}>History</button>{perm.hasPermission('employee.update')&&<><button onClick={()=>setEdit({...employee,password:''})}>Edit</button><button onClick={()=>setToggle(employee)}>{employee.status==='ACTIVE'?'Deactivate':'Activate'}</button><button onClick={()=>setReset(employee)}>Reset password</button></>}</td></tr>)}</tbody></Table>}{history&&<EmployeeHistory employee={history} close={()=>setHistory(null)}/>} {edit&&<Modal title={edit.id?'Edit Employee':'Add Employee'} close={()=>setEdit(null)}><form className="form-grid employee-form" onSubmit={event=>{event.preventDefault();save()}}><Field label="Name"><input required value={edit.name||''} onChange={event=>setEdit({...edit,name:event.target.value})}/></Field><Field label="Phone number"><input required value={edit.phone||''} onChange={event=>setEdit({...edit,phone:event.target.value})}/></Field><Field label="Login email"><input required type="email" value={edit.email||''} onChange={event=>setEdit({...edit,email:event.target.value})}/></Field><Field label="Role"><select value={(edit as any).roleCode||edit.role||'OPERATOR'} onChange={event=>setEdit({...edit,role:event.target.value,roleCode:event.target.value} as any)}>{(demoMode?employeeRoles:(roles.data||[]).map((role:any)=>role.code)).map((role:string)=><option key={role}>{role}</option>)}</select></Field><Field label="Account status"><select value={edit.status||'ACTIVE'} onChange={event=>setEdit({...edit,status:event.target.value as Employee['status']})}><option>ACTIVE</option><option>INACTIVE</option></select></Field>{!edit.id&&<Field label="New password"><input required type="password" value={edit.password||''} onChange={event=>setEdit({...edit,password:event.target.value})}/></Field>}<section className="permission-panel"><h3>Menu Access and Permissions</h3><p className="muted">Choose the exact existing application actions this employee can access.</p>{employeePermissionGroups.map(([module,codes])=><fieldset key={module}><legend>{module}</legend>{codes.map(code=><label key={code}><input type="checkbox" checked={(edit.permissions||[]).includes(code)} onChange={event=>setEdit({...edit,permissions:event.target.checked?[...(edit.permissions||[]),code]:(edit.permissions||[]).filter(value=>value!==code),customPermissions:true})}/>{code.split('.')[1].replace('_',' ')}</label>)}</fieldset>)}</section><div className="form-actions"><button type="button" className="secondary" onClick={()=>setEdit(null)}>Cancel</button><button>{edit.id?'Save Employee':'Create Employee'}</button></div></form></Modal>}{reset&&<Modal title={`Reset password for ${reset.name}`} close={()=>setReset(null)}><form className="form-grid" onSubmit={event=>{event.preventDefault();resetPassword()}}><Field label="New password"><input required type="password" value={nextPassword} onChange={event=>setNextPassword(event.target.value)}/></Field><p className="muted">The current password is never shown. Existing sessions will be ended.</p><div className="form-actions"><button type="button" className="secondary" onClick={()=>setReset(null)}>Cancel</button><button disabled={!nextPassword}>Reset Password</button></div></form></Modal>}<ConfirmDialog open={!!toggle} title={toggle?.status==='ACTIVE'?'Deactivate employee?':'Activate employee?'} detail={toggle?.status==='ACTIVE'?'This employee will no longer be able to sign in or use protected application functionality.':'This employee will be able to sign in again.'} onCancel={()=>setToggle(null)} onConfirm={changeStatus}/></Page>}
function PppoeAccounts() {
  const q = useList("pppoeAccounts"),
    sessions = useQuery({
      queryKey: ["pppoeSessions"],
      queryFn: async () =>
        demoMode
          ? demoRepo.listPppoeSessions()
          : (await api.get("/pppoe-sessions")).data.data,
    }),
    customers = useList("customers"),
    networks = useList("networks"),
    packages = useList("packages"),
    [edit, setEdit] = useState<Partial<PppoeAccount> | null>(null),
    [confirm, setConfirm] = useState<{
      account: PppoeAccount;
      action: "disable" | "disconnect";
    } | null>(null),
    [running, setRunning] = useState<string | null>(null),
    toast = useToast(),
    query = useQueryClient(),
    perm = usePermission(),
    list = (q.data || []) as PppoeAccount[];
  const refresh = () => {
      query.invalidateQueries({ queryKey: ["pppoeAccounts"] });
      query.invalidateQueries({ queryKey: ["pppoeSessions"] });
    },
    save = async (v: any) => {
      try {
        if (demoMode) demoRepo.savePppoe(v);
        else if (v.id) await api.put(`/pppoe-accounts/${v.id}`, v);
        else await api.post("/pppoe-accounts", v);
        refresh();
        toast.push(
          "success",
          `PPPoE account ${v.id ? "updated" : "created"} successfully.`,
        );
        setEdit(null);
      } catch (e: any) {
        toast.push(
          "error",
          e?.response?.data?.message ||
            e?.message ||
            "Unable to save PPPoE account.",
        );
      }
    },
    control = async (
      account: PppoeAccount,
      action: "enable" | "disable" | "disconnect",
    ) => {
      try {
        setRunning(`${account.id}:${action}`);
        if (demoMode) demoRepo.controlPppoe(account.id, action);
        else
          await api.post(`/pppoe-accounts/${account.id}/control`, { action });
        refresh();
        toast.push(
          "success",
          `PPPoE account ${action === "disconnect" ? "disconnected" : action === "enable" ? "enabled" : "disabled"} successfully.`,
        );
        setConfirm(null);
      } catch (e: any) {
        toast.push(
          "error",
          e?.response?.data?.message ||
            e?.message ||
            `Unable to ${action} PPPoE account.`,
        );
      } finally {
        setRunning(null);
      }
    };
  return (
    <Page
      heading="PPPoE Accounts"
      sub="Manage customer PPPoE credentials and assigned service profiles."
      action={
        <button
          onClick={() =>
            setEdit({
              networkId: "net1",
              customerId: "c1",
              packageId: "p2",
              status: "UNKNOWN",
            })
          }
        >
          Add PPPoE Account
        </button>
      }
    >
      <Table
        loading={q.isLoading}
        empty={!list.length}
        headers={[
          "Username",
          "Customer",
          "MikroTik Network",
          "Package",
          "Status",
          "Session",
          "",
        ]}
      >
        <tbody>
          {list.map((x) => {
            const c = (customers.data || []).find(
                (z: any) => z.id === x.customerId,
              ),
              n = (networks.data || []).find((z: any) => z.id === x.networkId),
              p = (packages.data || []).find((z: any) => z.id === x.packageId),
              session = (sessions.data || []).find(
                (s: any) => s.accountId === x.id,
              ),
              busy = !!running;
            return (
              <tr key={x.id}>
                <td>
                  <b>{x.username}</b>
                </td>
                <td>{c?.name}</td>
                <td>{n?.name}</td>
                <td>{p?.name}</td>
                <td>
                  <Badge value={x.status} />
                </td>
                <td>
                  {session ? (
                    <small>
                      {session.ipAddress} {"  -  "} {session.uptime}
                    </small>
                  ) : (
                    "Offline"
                  )}
                </td>
                <td className="row-actions">
                  <button onClick={() => setEdit(x)}>Edit</button>
                  {perm.hasPermission("pppoe.update") && (
                    <>
                      {x.status === "MAINTENANCE" ? (
                        <button
                          disabled={busy}
                          onClick={() => control(x, "enable")}
                        >
                          {running === `${x.id}:enable`
                            ? "Enabling-"
                            : "Enable"}
                        </button>
                      ) : (
                        <button
                          className="danger-text"
                          disabled={busy}
                          onClick={() =>
                            setConfirm({ account: x, action: "disable" })
                          }
                        >
                          Disable
                        </button>
                      )}
                      {session && (
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            setConfirm({ account: x, action: "disconnect" })
                          }
                        >
                          Disconnect
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {edit && (
        <Modal
          title={`${edit.id ? "Edit" : "Add"} PPPoE Account`}
          close={() => setEdit(null)}
        >
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              save(edit);
            }}
          >
            <Field label="PPPoE Username">
              <input
                required
                value={edit.username || ""}
                onChange={(e) => setEdit({ ...edit, username: e.target.value })}
              />
            </Field>
            <Field label="Password">
              <input
                required={!edit.id}
                type="password"
                value={(edit as any).password || ""}
                onChange={(e) =>
                  setEdit({ ...edit, password: e.target.value } as any)
                }
                placeholder={
                  edit.id ? "Leave blank to keep current password" : ""
                }
              />
            </Field>
            <Field label="Customer">
              <select
                value={edit.customerId || ""}
                onChange={(e) =>
                  setEdit({ ...edit, customerId: e.target.value })
                }
              >
                {(customers.data || []).map((x: any) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="MikroTik Network">
              <select
                value={edit.networkId || ""}
                onChange={(e) =>
                  setEdit({ ...edit, networkId: e.target.value })
                }
              >
                {(networks.data || [])
                  .filter((x: any) => x.type === "MIKROTIK")
                  .map((x: any) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Package">
              <select
                value={edit.packageId || ""}
                onChange={(e) =>
                  setEdit({ ...edit, packageId: e.target.value })
                }
              >
                {(packages.data || []).map((x: any) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={edit.status || "UNKNOWN"}
                onChange={(e) => setEdit({ ...edit, status: e.target.value })}
              >
                {["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <div className="form-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
              <button>Save PPPoE Account</button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm?.action === "disable"
            ? "Disable PPPoE account?"
            : "Disconnect active PPPoE session?"
        }
        detail={
          confirm?.action === "disable"
            ? "This disables the account and ends any active session."
            : "This ends the active PPPoE session; the account remains enabled."
        }
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && control(confirm.account, confirm.action)}
        busy={
          !!confirm && running === `${confirm.account.id}:${confirm.action}`
        }
      />
    </Page>
  );
}
function TopologyPointsV4(){const {kind='servers'}=useParams(),cfg:any={servers:{collection:'servers',label:'Server',perm:'server'},odcs:{collection:'odcs',label:'ODC',perm:'odc'},odps:{collection:'odps',label:'ODP',perm:'odp'},'join-closures':{collection:'joinClosures',label:'Join Closure',perm:'join_closure'}}[kind]||{collection:'servers',label:'Server',perm:'server'},q=useList(cfg.collection),olts=useList('olts'),odcs=useList('odcs'),nets=useList('networks'),perm=usePermission(),toast=useToast(),query=useQueryClient(),[edit,setEdit]=useState<Partial<TopologyPoint>|null>(null),[remove,setRemove]=useState<TopologyPoint|null>(null),rows=(q.data||[])as TopologyPoint[],save=async()=>{try{if(!validCoordinates(edit||{}))throw new Error('Silakan pilih lokasi pada peta.');const path=kind==='join-closures'?'join-closures':kind,payload=cfg.collection==='odps'&&!edit?.id?(({code,...rest}:any)=>rest)(edit):edit;if(demoMode)demoRepo.saveTopology(cfg.collection,edit!);else if(edit?.id)await api.put(`/${path}/${edit.id}`,payload);else await api.post(`/${path}`,payload);query.invalidateQueries({queryKey:[cfg.collection]});setEdit(null);toast.push('success',`${cfg.label} saved.`)}catch(e:any){toast.push('error',e?.response?.data?.message||e.message)}},del=async()=>{try{const path=kind==='join-closures'?'join-closures':kind;if(demoMode)demoRepo.removeTopology(cfg.collection,remove!.id);else await api.delete(`/${path}/${remove!.id}`);query.invalidateQueries({queryKey:[cfg.collection]});setRemove(null);toast.push('success',`${cfg.label} deleted.`)}catch(e:any){toast.push('error',e?.response?.data?.message||e.message)}};return <Page heading={`${cfg.label} List`} sub="Network topology inventory with stored parent relationships." action={perm.hasPermission(`${cfg.perm}.create`)?<button onClick={()=>setEdit({status:'UNKNOWN',capacityPorts:0} as any)}>+ Tambah {cfg.label}</button>:undefined}><div className="tabs"><Link to="/topology/servers">Server List</Link><Link to="/topology/odcs">ODC List</Link><Link to="/topology/odps">ODP List</Link><Link to="/topology/join-closures">Join Closure</Link><Link to="/topology-map">Mapping All Point</Link></div><Table loading={q.isLoading} empty={!rows.length} headers={['Code','Name','Coordinates','Status','']}><tbody>{rows.map(x=><tr key={x.id}><td><b>{x.code}</b></td><td>{x.name}<small>{x.address}</small></td><td>{x.latitude??'-'}, {x.longitude??'-'}</td><td><Badge value={x.status}/></td><td className="row-actions">{perm.hasPermission(`${cfg.perm}.update`)&&<button onClick={()=>setEdit(x)}>Edit</button>}{perm.hasPermission(`${cfg.perm}.delete`)&&<button className="danger-text" onClick={()=>setRemove(x)}>Delete</button>}</td></tr>)}</tbody></Table>{edit&&<Modal title={`${edit.id?'Edit':'Tambah'} ${cfg.label}`} close={()=>setEdit(null)}><form className="form-grid" onSubmit={e=>{e.preventDefault();save()}}>{cfg.collection==='odcs'&&<Field label="Pilih OLT"><select required value={edit.oltId||''} onChange={e=>setEdit({...edit,oltId:e.target.value})}><option value="">Pilih OLT</option>{(olts.data||[]).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}{cfg.collection==='odps'&&<Field label="Pilih ODC"><select required value={edit.odcId||''} onChange={e=>setEdit({...edit,odcId:e.target.value})}><option value="">Pilih ODC</option>{(odcs.data||[]).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}{cfg.collection==='servers'&&<Field label="Connect to MikroTik"><select value={edit.mikrotikNetworkId||''} onChange={e=>setEdit({...edit,mikrotikNetworkId:e.target.value||undefined})}><option value="">Tidak ada MikroTik</option>{(nets.data||[]).filter((x:any)=>x.type==='MIKROTIK').map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}{['odcs','odps'].includes(cfg.collection)&&<Field label="Kapasitas Port"><input required type="number" min="0" value={(edit as any).capacityPorts??0} onChange={e=>setEdit({...edit,capacityPorts:Number(e.target.value)} as any)}/></Field>}{!(cfg.collection==='odps'&&!edit.id)&&<Field label="Code"><input required readOnly={cfg.collection==='odps'} value={edit.code||''} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field>}<Field label={`Nama ${cfg.label}`}><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field><Field label="Alamat"><input value={edit.address||''} onChange={e=>setEdit({...edit,address:e.target.value})}/></Field><MapPicker value={edit} onChange={coordinates=>setEdit({...edit,...coordinates})}/><Field label="Keterangan"><input value={edit.description||''} onChange={e=>setEdit({...edit,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" onClick={()=>setEdit(null)}>Cancel</button><button>Save</button></div></form></Modal>}<ConfirmDialog open={!!remove} title={`Delete ${cfg.label}?`} detail="Dependent topology records must be resolved first." onCancel={()=>setRemove(null)} onConfirm={del}/></Page>}
function InstallationPlanning(){const toast=useToast(),query=useQueryClient(),plans=useQuery({queryKey:['installation-plans'],queryFn:async()=> (await api.get('/installation-plans')).data.data}),candidates=useQuery({queryKey:['installation-plan-candidates'],queryFn:async()=> (await api.get('/installation-plans/candidates')).data.data}),technicians=useList('employees'),points=useQuery({queryKey:['topologyMappingPoints'],queryFn:async()=> (await api.get('/topology-mappings/points')).data.data}),mappings=useQuery({queryKey:['topologyMappings'],queryFn:async()=> (await api.get('/topology-mappings')).data.data}),[draft,setDraft]=useState<any>(null);const options=candidates.data||{customers:[],odps:[]},eligibleOdps=options.odps.filter((odp:any)=>odp.availablePorts>0),save=async()=>{try{await api.post('/installation-plans',{...draft,scheduledAt:draft.scheduledAt?new Date(`${draft.scheduledAt}T00:00:00`).toISOString():undefined});await Promise.all([query.invalidateQueries({queryKey:['installation-plans']}),query.invalidateQueries({queryKey:['installation-plan-candidates']})]);setDraft(null);toast.push('success','Planning pemasangan dibuat dan tugas teknisi ditugaskan.')}catch(error:any){toast.push('error',error?.response?.data?.message||'Planning pemasangan tidak dapat dibuat.')}};return <Page heading="Planning Pemasangan" sub="Pilih pelanggan dan ODP aktif dengan port tersedia; tugas akan muncul langsung pada aplikasi teknisi." action={<button onClick={()=>setDraft({customerId:'',odpId:'',technicianUserId:'',scheduledAt:'',notes:''})}>+ Buat Planning</button>}><div className="stat-strip"><span>Calon pelanggan<b>{options.customers.length}</b></span><span>ODP siap pasang<b>{eligibleOdps.length}</b></span><span>Planning aktif<b>{(plans.data||[]).filter((plan:any)=>['OPEN','ASSIGNED','IN_PROGRESS'].includes(plan.ticket?.status)).length}</b></span></div>{points.isLoading||mappings.isLoading?<Skeleton lines={6}/>:<div className="card" style={{marginBottom:16}}><h3>Peta kesiapan ODP</h3><p className="muted">Marker hijau adalah ODP online. Pilih ODP pada formulir untuk membuat reservasi port.</p><OsmTopologyMap nodes={(points.data||[])as any} mappings={(mappings.data||[])as any} visible={(points.data||[]).filter((point:any)=>['ODC','ODP'].includes(point.type)&&point.latitude!==undefined&&point.longitude!==undefined)} onSelect={(point:any)=>point.type==='ODP'&&draft&&eligibleOdps.some((odp:any)=>odp.id===point.id)&&setDraft({...draft,odpId:point.id})}/></div>}<Table loading={plans.isLoading} empty={!(plans.data||[]).length} headers={['Customer','ODC / ODP','Port','Technician','Schedule','Task status']}><tbody>{(plans.data||[]).map((plan:any)=><tr key={plan.id}><td><b>{plan.customer?.code||'-'}</b><small>{plan.customer?.name||'Customer deleted'}</small></td><td>{plan.odp?.name||'ODP deleted'}<small>{plan.odp?.code}</small></td><td>{plan.odp?`${plan.odp.capacityPorts} total`:'-'}</td><td>{plan.technician?.employee?.name||plan.technician?.username||'Belum ditugaskan'}</td><td>{plan.scheduledAt?dateOnly(plan.scheduledAt):'Belum dijadwalkan'}</td><td><Badge value={plan.ticket?.status||'UNKNOWN'}/></td></tr>)}</tbody></Table>{draft&&<Modal title="Buat Planning Pemasangan" close={()=>setDraft(null)}><form className="form-grid" onSubmit={event=>{event.preventDefault();save()}}><Field label="Calon pelanggan"><select required value={draft.customerId} onChange={e=>setDraft({...draft,customerId:e.target.value})}><option value="">Pilih pelanggan PROSPECT / PLANNED</option>{options.customers.map((customer:any)=><option key={customer.id} value={customer.id}>{customer.code} - {customer.name}</option>)}</select></Field><Field label="ODP siap pasang"><select required value={draft.odpId} onChange={e=>setDraft({...draft,odpId:e.target.value})}><option value="">Pilih ODP dengan port tersedia</option>{eligibleOdps.map((odp:any)=><option key={odp.id} value={odp.id}>{odp.code} - {odp.name}  -  tersedia {odp.availablePorts}/{odp.capacityPorts}</option>)}</select></Field><Field label="Teknisi"><select value={draft.technicianUserId} onChange={e=>setDraft({...draft,technicianUserId:e.target.value})}><option value="">Belum ditugaskan</option>{(technicians.data||[]).filter((employee:any)=>employee.status==='ACTIVE'&&employee.role==='TEKNISI').map((employee:any)=><option key={employee.userId} value={employee.userId}>{employee.name}</option>)}</select></Field><Field label="Tanggal pemasangan"><input type="date" value={draft.scheduledAt} onChange={e=>setDraft({...draft,scheduledAt:e.target.value})}/></Field><Field label="Catatan planning"><textarea value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" onClick={()=>setDraft(null)}>Cancel</button><button disabled={!draft.customerId||!draft.odpId}>Buat & Tugaskan</button></div></form></Modal>}</Page>}
function TopologyPointsV3(){
  const {kind='servers'}=useParams(), cfg:any={servers:{collection:'servers',label:'Server',perm:'server'},odcs:{collection:'odcs',label:'ODC',perm:'odc'},odps:{collection:'odps',label:'ODP',perm:'odp'},'join-closures':{collection:'joinClosures',label:'Join Closure',perm:'join_closure'}}[kind]||{collection:'servers',label:'Server',perm:'server'};
  const q=useList(cfg.collection),olts=useList('olts'),odcs=useList('odcs'),nets=useList('networks'),perm=usePermission(),toast=useToast(),query=useQueryClient(),[edit,setEdit]=useState<Partial<TopologyPoint>|null>(null),[remove,setRemove]=useState<TopologyPoint|null>(null),rows=(q.data||[])as TopologyPoint[];
  const parent=(x:TopologyPoint)=>cfg.collection==='odcs'?(olts.data||[]).find((z:any)=>z.id===x.oltId)?.name:cfg.collection==='odps'?(odcs.data||[]).find((z:any)=>z.id===x.odcId)?.name:cfg.collection==='servers'?(nets.data||[]).find((z:any)=>z.id===x.mikrotikNetworkId)?.name:'-';
  const save=async()=>{try{if(!validCoordinates(edit||{}))throw new Error('Masukkan latitude -90 hingga 90 dan longitude -180 hingga 180.');const path=kind==='join-closures'?'join-closures':kind;if(demoMode)demoRepo.saveTopology(cfg.collection,edit!);else if(edit?.id)await api.put(`/${path}/${edit.id}`,edit);else await api.post(`/${path}`,edit);query.invalidateQueries({queryKey:[cfg.collection]});toast.push('success',`${cfg.label} saved.`);setEdit(null)}catch(e:any){toast.push('error',e?.response?.data?.message||e.message)}};
  const del=async()=>{try{const path=kind==='join-closures'?'join-closures':kind;if(demoMode)demoRepo.removeTopology(cfg.collection,remove!.id);else await api.delete(`/${path}/${remove!.id}`);query.invalidateQueries({queryKey:[cfg.collection]});setRemove(null);toast.push('success',`${cfg.label} deleted.`)}catch(e:any){toast.push('error',e?.response?.data?.message||e.message)}};
  return <Page heading={`${cfg.label} List`} sub="Network topology inventory with stored parent relationships." action={perm.hasPermission(`${cfg.perm}.create`)?<button onClick={()=>setEdit({status:'UNKNOWN'})}>+ Tambah {cfg.label}</button>:undefined}><div className="tabs"><Link to="/topology/servers">Server List</Link><Link to="/topology/odcs">ODC List</Link><Link to="/topology/odps">ODP List</Link><Link to="/topology/join-closures">Join Closure</Link><Link to="/topology-map">Mapping All Point</Link></div><Table loading={q.isLoading} empty={!rows.length} headers={['Code','Name',cfg.collection==='odcs'?'OLT':cfg.collection==='odps'?'ODC':cfg.collection==='servers'?'MikroTik':'Location','Coordinates','Status','']}><tbody>{rows.map(x=><tr key={x.id}><td><b>{x.code}</b></td><td>{x.name}<small>{x.description}</small></td><td>{parent(x)}</td><td>{x.latitude??'-'}, {x.longitude??'-'}</td><td><Badge value={x.status}/></td><td className="row-actions">{perm.hasPermission(`${cfg.perm}.update`)&&<button onClick={()=>setEdit(x)}>Edit</button>}{perm.hasPermission(`${cfg.perm}.delete`)&&<button className="danger-text" onClick={()=>setRemove(x)}>Delete</button>}</td></tr>)}</tbody></Table>{edit&&<Modal title={`${edit.id?'Edit':'Tambah'} ${cfg.label}`} close={()=>setEdit(null)}><form className="form-grid" onSubmit={e=>{e.preventDefault();save()}}>{cfg.collection==='odcs'&&<Field label="Pilih OLT"><select required value={edit.oltId||''} onChange={e=>setEdit({...edit,oltId:e.target.value})}><option value="">Pilih OLT</option>{(olts.data||[]).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}{cfg.collection==='odps'&&<Field label="Pilih ODC"><select required value={edit.odcId||''} onChange={e=>setEdit({...edit,odcId:e.target.value})}><option value="">Pilih ODC</option>{(odcs.data||[]).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}{cfg.collection==='servers'&&<Field label="Connect to MikroTik"><select value={edit.mikrotikNetworkId||''} onChange={e=>setEdit({...edit,mikrotikNetworkId:e.target.value||undefined})}><option value="">Tidak ada MikroTik</option>{(nets.data||[]).filter((x:any)=>x.type==='MIKROTIK').map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}<Field label="Code"><input required value={edit.code||''} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field><Field label={`Nama ${cfg.label}`}><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field><Field label="Alamat"><input value={edit.address||''} onChange={e=>setEdit({...edit,address:e.target.value})}/></Field><Field label="Latitude"><input required type="number" min="-90" max="90" step="any" value={edit.latitude??''} onChange={e=>setEdit({...edit,latitude:e.target.value===''?undefined:Number(e.target.value)})}/></Field><Field label="Longitude"><input required type="number" min="-180" max="180" step="any" value={edit.longitude??''} onChange={e=>setEdit({...edit,longitude:e.target.value===''?undefined:Number(e.target.value)})}/></Field><MapPicker value={edit} onChange={coordinates=>setEdit({...edit,...coordinates})}/><Field label="Keterangan"><input value={edit.description||''} onChange={e=>setEdit({...edit,description:e.target.value})}/></Field><div className="form-actions"><button type="button" className="secondary" onClick={()=>setEdit(null)}>Cancel</button><button>Save</button></div></form></Modal>}<ConfirmDialog open={!!remove} title={`Delete ${cfg.label}?`} detail="Dependent topology records must be resolved first." onCancel={()=>setRemove(null)} onConfirm={del}/></Page>}
function OltsV2(){const q=useList('olts'),nets=useList('networks'),perm=usePermission(),toast=useToast(),query=useQueryClient(),[edit,setEdit]=useState<(Partial<Olt>&{password?:string})|null>(null),[remove,setRemove]=useState<Olt|null>(null),rows=(q.data||[])as Olt[],save=async()=>{try{if(demoMode)demoRepo.saveOlt(edit!);else if(edit?.id)await api.put(`/olts/${edit.id}`,edit);else await api.post('/olts',edit);query.invalidateQueries({queryKey:['olts']});setEdit(null);toast.push('success','OLT saved.')}catch(e:any){toast.push('error',e?.response?.data?.message||e.message)}},del=async()=>{try{if(demoMode)demoRepo.removeOlt(remove!.id);else await api.delete(`/olts/${remove!.id}`);query.invalidateQueries({queryKey:['olts']});setRemove(null);toast.push('success','OLT deleted.')}catch(e:any){toast.push('error',e?.response?.data?.message||e.message)}};return <Page heading="List OLT" sub="Secure OLT inventory. Connectivity is not performed from this module." action={perm.hasPermission('olt.create')?<button onClick={()=>setEdit({ipMode:'GLOBAL_PUBLIC',port:80,status:'UNKNOWN'})}>+ Tambah OLT</button>:undefined}><Table loading={q.isLoading} empty={!rows.length} headers={['Server / OLT','Local IP','Hardware / Technology','MikroTik','Status','']}><tbody>{rows.map(x=><tr key={x.id}><td><b>{x.name}</b><small>{x.ipMode==='OWN_PUBLIC_IP'?`Own public IP: ${x.publicIp||'-'}`:'Global Public IP'}</small></td><td>{x.ipAddress}:{x.port||80}</td><td>{x.vendor} {x.model||''}<small>{x.technology||'-'}</small></td><td>{(nets.data||[]).find((n:any)=>n.id===x.mikrotikNetworkId)?.name||'Tidak ada MikroTik'}</td><td><Badge value={x.status}/></td><td className="row-actions">{perm.hasPermission('olt.update')&&<button onClick={()=>setEdit(x)}>Edit</button>}{perm.hasPermission('olt.delete')&&<button className="danger-text" onClick={()=>setRemove(x)}>Delete</button>}</td></tr>)}</tbody></Table>{edit&&<Modal title={`${edit.id?'Edit':'Tambah'} OLT`} close={()=>setEdit(null)}><form className="form-grid" onSubmit={e=>{e.preventDefault();save()}}><Field label="IP Public Mode"><select value={edit.ipMode||'GLOBAL_PUBLIC'} onChange={e=>setEdit({...edit,ipMode:e.target.value as any})}><option value="GLOBAL_PUBLIC">Use Global Public IP</option><option value="OWN_PUBLIC_IP">Use Own Public IP</option></select></Field>{edit.ipMode==='OWN_PUBLIC_IP'&&<Field label="Own Public IP"><input required value={edit.publicIp||''} onChange={e=>setEdit({...edit,publicIp:e.target.value})}/></Field>}<Field label="Vendor / Hardware"><input required value={edit.vendor||''} onChange={e=>setEdit({...edit,vendor:e.target.value})}/></Field><Field label="Technology"><input value={edit.technology||''} placeholder="GPON" onChange={e=>setEdit({...edit,technology:e.target.value})}/></Field><Field label="Server Name"><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field><Field label="Connect with MikroTik"><select value={edit.mikrotikNetworkId||''} onChange={e=>setEdit({...edit,mikrotikNetworkId:e.target.value||undefined})}><option value="">Tidak ada MikroTik</option>{(nets.data||[]).filter((n:any)=>n.type==='MIKROTIK').map((n:any)=><option key={n.id} value={n.id}>{n.name}</option>)}</select></Field><Field label="Local OLT IP"><input required value={edit.ipAddress||''} onChange={e=>setEdit({...edit,ipAddress:e.target.value})}/></Field><Field label="Web Port"><input type="number" value={edit.port||80} onChange={e=>setEdit({...edit,port:Number(e.target.value)})}/></Field><Field label="OLT Username"><input value={edit.username||''} onChange={e=>setEdit({...edit,username:e.target.value})}/></Field><Field label="OLT Password"><input type="password" placeholder={edit.id?'Leave blank to keep existing password':'Password'} onChange={e=>setEdit({...edit,password:e.target.value})}/></Field><Field label="Status"><select value={edit.status||'UNKNOWN'} onChange={e=>setEdit({...edit,status:e.target.value})}>{['ONLINE','OFFLINE','UNKNOWN','MAINTENANCE'].map(x=><option key={x}>{x}</option>)}</select></Field><div className="form-actions"><button type="button" className="secondary" onClick={()=>setEdit(null)}>Cancel</button><button>Save OLT</button></div></form></Modal>}<ConfirmDialog open={!!remove} title="Delete OLT?" detail="OLT deletion is blocked while ODC records are assigned." onCancel={()=>setRemove(null)} onConfirm={del}/></Page>}
function OsmTopologyMap({nodes,mappings,visible,onSelect}:{nodes:MappingPoint[];mappings:TopologyMapping[];visible:MappingPoint[];onSelect:(point:MappingPoint)=>void}){const host=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),layers=useRef<L.LayerGroup|null>(null);useEffect(()=>{if(!host.current||map.current)return;map.current=L.map(host.current,{zoomControl:true}).setView([-6.9147,107.6098],13);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map.current);return()=>{map.current?.remove();map.current=null}},[]);useEffect(()=>{if(!map.current)return;layers.current?.remove();const group=L.layerGroup().addTo(map.current);layers.current=group;const point=(type:string,id:string)=>nodes.find(x=>x.type===type&&x.id===id);mappings.forEach(m=>{const a=point(m.sourcePointType,m.sourcePointId),b=point(m.destinationPointType,m.destinationPointId);if(!a||!b||!isMappable(a)||!isMappable(b))return;const style=connectionClass(m.connectionType)==='odc'?{color:'#7057d7',weight:4}:connectionClass(m.connectionType)==='odp'?{color:'#2786ca',weight:3,dashArray:'7 6'}:{color:'#ea8d45',weight:3,dashArray:'3 6'};L.polyline([[a.latitude!,a.longitude!],[b.latitude!,b.longitude!]],style).addTo(group)});visible.forEach(p=>{const color:Record<string,string>={SERVER:'#456ed0',OLT:'#7057d7',ODC:'#785acb',ODP:'#16816f',JOIN_CLOSURE:'#e08943',CLIENT:'#61718b'},label:Record<string,string>={SERVER:'S',OLT:'O',ODC:'D',ODP:'P',JOIN_CLOSURE:'J',CLIENT:'C'};L.marker([p.latitude!,p.longitude!],{icon:L.divIcon({className:'osm-point-icon',html:`<span style="background:${color[p.type]||'#61718b'}">${label[p.type]||'*'}</span>`,iconSize:[30,30],iconAnchor:[15,15]})}).on('click',()=>onSelect(p)).addTo(group)});const bounds=visible.map(p=>[p.latitude!,p.longitude!] as L.LatLngExpression);if(bounds.length)map.current.fitBounds(bounds,{padding:[38,38],maxZoom:16})},[nodes,mappings,visible,onSelect]);return <div ref={host} className="osm-topology-map" aria-label="OpenStreetMap topology map"/>}
function TopologyMapV2(){
 const perm=usePermission(), maps=useQuery({queryKey:['topologyMappings'],queryFn:async()=>demoMode?demoRepo.list('topologyMappings'):(await api.get('/topology-mappings')).data.data}), points=useQuery({queryKey:['topologyMappingPoints'],queryFn:async()=>demoMode?demoRepo.topologyPoints():(await api.get('/topology-mappings/points')).data.data});
 const [serverId,setServerId]=useState(''),[odcId,setOdcId]=useState(''),[odpId,setOdpId]=useState(''),[selected,setSelected]=useState<MappingPoint|null>(null),[zoom,setZoom]=useState(1),[layer,setLayer]=useState('Street'),[full,setFull]=useState(false); const osmMap=useRef<L.Map|null>(null),osmLayers=useRef<L.LayerGroup|null>(null);
 const nodes=(points.data||[])as MappingPoint[], rows=(maps.data||[])as TopologyMapping[], servers=nodes.filter(x=>x.type==='SERVER'), allOdcs=nodes.filter(x=>x.type==='ODC'), allOdps=nodes.filter(x=>x.type==='ODP'), root=odpId?{type:'ODP',id:odpId}:odcId?{type:'ODC',id:odcId}:serverId?{type:'SERVER',id:serverId}:null, model=useMemo(()=>root?relatedTopology(root.type,root.id,nodes,rows):{points:[],mappings:[],orphans:[]},[root?.type,root?.id,nodes,rows]);
 const odcs=serverId?serverNetwork(serverId,nodes,rows).points.filter(x=>x.type==='ODC'):allOdcs, odps=odcId?relatedTopology('ODC',odcId,nodes,rows).points.filter(x=>x.type==='ODP'):serverId?model.points.filter(x=>x.type==='ODP'):allOdps, filtered=model.points;
 const visible=[...filtered,...model.orphans].filter(isMappable), bounds=visible.length?{minLat:Math.min(...visible.map(x=>x.latitude!)),maxLat:Math.max(...visible.map(x=>x.latitude!)),minLng:Math.min(...visible.map(x=>x.longitude!)),maxLng:Math.max(...visible.map(x=>x.longitude!))}:null;
 useEffect(()=>{const host=document.querySelector<HTMLDivElement>('.geo-map');if(!root||!host)return;if(!osmMap.current){osmMap.current=L.map(host).setView([-6.9147,107.6098],13);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(osmMap.current);host.classList.add('osm-connected')}osmLayers.current?.remove();const group=L.layerGroup().addTo(osmMap.current);osmLayers.current=group;const find=(type:string,id:string)=>nodes.find(x=>x.type===type&&x.id===id);model.mappings.forEach(m=>{const a=find(m.sourcePointType,m.sourcePointId),b=find(m.destinationPointType,m.destinationPointId);if(!a||!b||!isMappable(a)||!isMappable(b))return;const c=connectionClass(m.connectionType),style=c==='odc'?{color:'#7057d7',weight:4}:c==='odp'?{color:'#2786ca',weight:3,dashArray:'7 6'}:{color:'#ea8d45',weight:3,dashArray:'3 6'};L.polyline([[a.latitude!,a.longitude!],[b.latitude!,b.longitude!]],style).addTo(group)});visible.forEach(p=>L.marker([p.latitude!,p.longitude!],{icon:L.divIcon({className:'osm-point-icon',html:`<span>${p.type.slice(0,1)}</span>`,iconSize:[30,30],iconAnchor:[15,15]})}).on('click',()=>setSelected(p)).addTo(group));if(visible.length)osmMap.current.fitBounds(visible.map(p=>[p.latitude!,p.longitude!] as L.LatLngExpression),{padding:[38,38],maxZoom:16});setTimeout(()=>osmMap.current?.invalidateSize(),0)},[root?.type,root?.id,nodes,model.mappings,visible]);
 const pos=(p:MappingPoint)=>{if(!bounds)return{x:50,y:50};const dx=Math.max(bounds.maxLng-bounds.minLng,.008),dy=Math.max(bounds.maxLat-bounds.minLat,.008);return{x:8+84*(p.longitude!-bounds.minLng)/dx,y:88-76*(p.latitude!-bounds.minLat)/dy}};
 const icon:Record<string,string>={SERVER:'S',ODC:'O',ODP:'P',JOIN_CLOSURE:'J',CLIENT:'H'};
 const locate=()=>navigator.geolocation?.getCurrentPosition(()=>{},()=>{});
 return <Page heading="Mapping All Point" sub="Visualisasi jaringan fiber optik dengan deteksi gangguan otomatis" action={<div className="map-page-actions"><button className="secondary" onClick={locate}>LOC Lokasi Saya</button><button className="secondary" onClick={()=>setFull(!full)}>Fullscreen</button><select value={layer} onChange={e=>setLayer(e.target.value)} aria-label="Map layer"><option>Street</option><option>Satellite</option><option>Light</option></select></div>}><div className={full?'map-fullscreen':''}><section className="map-filter-card"><Field label="SERVER"><select value={serverId} onChange={e=>{setServerId(e.target.value);setOdcId('');setOdpId('');setSelected(null)}}><option value="">Pilih Server</option>{servers.map(x=><option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}</select></Field><Field label="ODC"><select value={odcId} onChange={e=>{setOdcId(e.target.value);setOdpId('')}}><option value="">Semua ODC</option>{odcs.map(x=><option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}</select>{perm.hasPermission('odc.create')&&<Link to="/topology/odcs" className="inline-add">+ Tambah ODC</Link>}</Field><Field label="ODP"><select value={odpId} onChange={e=>setOdpId(e.target.value)}><option value="">Semua ODP</option>{odps.map(x=><option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}</select>{perm.hasPermission('odp.create')&&<Link to="/topology/odps" className="inline-add">+ Tambah ODP</Link>}</Field></section>{root&&<div className="map-stat-grid">{(['SERVER','ODC','ODP','CLIENT','JOIN_CLOSURE'] as const).map(type=><span key={type}>{type.replace('_',' ')}<b>{model.points.filter(x=>x.type===type).length}</b></span>)}<span>ONLINE<b>{model.points.filter(x=>x.status==='ONLINE').length}</b></span><span>OFFLINE<b>{model.points.filter(x=>x.status==='OFFLINE').length}</b></span></div>}{maps.isLoading||points.isLoading?<Skeleton lines={7}/>:!root?<div className="map-empty"><b>Pilih Server, ODC, atau ODP untuk Memulai</b><span>Pilih salah satu titik untuk menampilkan topology yang telah dipetakan.</span></div>:<div className={'geo-map '+layer.toLowerCase()}><div className="map-controls"><button onClick={()=>setZoom(Math.min(1.6,zoom+.15))}>+</button><button onClick={()=>setZoom(Math.max(.7,zoom-.15))}>-</button></div><div className="map-legend"><i className="odc"/> Jalur ODC <i className="odp"/> Jalur ODP <i className="device"/> Perangkat / Client</div>{!model.mappings.length&&<div className="map-no-path">Belum ada mapping tersimpan untuk titik ini.</div>}<div className="map-world" style={{transform:`scale(${zoom})`}}>{model.mappings.map(m=>{const a=nodes.find(x=>pointKey(x.type,x.id)===pointKey(m.sourcePointType,m.sourcePointId)),b=nodes.find(x=>pointKey(x.type,x.id)===pointKey(m.destinationPointType,m.destinationPointId));if(!a||!b||!isMappable(a)||!isMappable(b))return null;const pa=pos(a),pb=pos(b);return <svg className="fiber-line" key={m.id} viewBox="0 0 100 100" preserveAspectRatio="none"><line className={connectionClass(m.connectionType)} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y}/></svg>})}{visible.map(p=>{const xy=pos(p);const orphan=model.orphans.some(x=>x.id===p.id&&x.type===p.type);return <button title={p.name} key={pointKey(p.type,p.id)} className={'geo-marker '+p.type.toLowerCase().replace('_','-')+(selected?.id===p.id?' selected':'')+(orphan?' orphan':'')} style={{left:`${xy.x}%`,top:`${xy.y}%`}} onClick={()=>setSelected(p)}><i>{icon[p.type]}</i><span>{p.code}</span></button>})}</div>{selected&&<aside className="point-detail"><button onClick={()=>setSelected(null)} aria-label="Close">x</button><b>{selected.name}</b><small>{selected.type.replace('_',' ')}</small><p>{selected.address||'Alamat belum tersedia'}</p><Badge value={selected.status}/><dl><dt>Koordinat</dt><dd>{selected.latitude??'-'}, {selected.longitude??'-'}</dd><dt>Terhubung</dt><dd>{model.mappings.filter(m=>m.sourcePointId===selected.id||m.destinationPointId===selected.id).length} jalur</dd><dt>Catatan</dt><dd>{selected.description||'-'}</dd></dl></aside>}</div>}</div></Page>}
function TopologyPoints(){const {kind='servers'}=useParams(),configs:{[key:string]:{collection:TopologyCollection;label:string;permission:string;api:string}}={servers:{collection:'servers',label:'Servers',permission:'server',api:'servers'},odcs:{collection:'odcs',label:'ODCs',permission:'odc',api:'odcs'},odps:{collection:'odps',label:'ODPs',permission:'odp',api:'odps'},'join-closures':{collection:'joinClosures',label:'Join Closures',permission:'join_closure',api:'join-closures'}},config=configs[kind]||configs.servers,q=useList(config.collection),[edit,setEdit]=useState<Partial<TopologyPoint>|null>(null),[remove,setRemove]=useState<TopologyPoint|null>(null),toast=useToast(),query=useQueryClient(),perm=usePermission(),rows=(q.data||[])as TopologyPoint[];const refresh=()=>query.invalidateQueries({queryKey:[config.collection]}),save=async(v:Partial<TopologyPoint>)=>{try{if(demoMode)demoRepo.saveTopology(config.collection,v);else if(v.id)await api.put(`/${config.api}/${v.id}`,v);else await api.post(`/${config.api}`,v);refresh();toast.push('success',`${config.label.slice(0,-1)} ${v.id?'updated':'created'} successfully.`);setEdit(null)}catch(e:any){toast.push('error',e?.response?.data?.message||e?.message||'Unable to save topology point.')}},removeRow=async()=>{if(!remove)return;try{if(demoMode)demoRepo.removeTopology(config.collection,remove.id);else await api.delete(`/${config.api}/${remove.id}`);refresh();toast.push('success','Topology point deleted successfully.');setRemove(null)}catch(e:any){toast.push('error',e?.response?.data?.message||'Unable to delete topology point.')}};return <Page heading={config.label} sub="Topology inventory only. Mapping and connection management are not included." action={perm.hasPermission(`${config.permission}.create`)?<button onClick={()=>setEdit({status:'UNKNOWN'})}>Add {config.label.slice(0,-1)}</button>:undefined}><div className="tabs">{Object.entries(configs).map(([path,item])=><Link key={path} className={path===kind?'active':''} to={`/topology/${path}`}>{item.label}</Link>)}</div><Table loading={q.isLoading} empty={!rows.length} headers={['Code','Name','Location','Coordinates','Status','']}><tbody>{rows.map(x=><tr key={x.id}><td><b>{x.code}</b></td><td>{x.name}<small>{x.description}</small></td><td>{x.address||'-'}</td><td>{x.latitude===undefined||x.longitude===undefined?'-':`${x.latitude}, ${x.longitude}`}</td><td><Badge value={x.status}/></td><td className="row-actions">{perm.hasPermission(`${config.permission}.update`)&&<button onClick={()=>setEdit(x)}>Edit</button>}{perm.hasPermission(`${config.permission}.delete`)&&<button className="danger-text" onClick={()=>setRemove(x)}>Delete</button>}</td></tr>)}</tbody></Table>{edit&&<Modal title={`${edit.id?'Edit':'Add'} ${config.label.slice(0,-1)}`} close={()=>setEdit(null)}><form className="form-grid" onSubmit={e=>{e.preventDefault();save(edit)}}><Field label="Code"><input required value={edit.code||''} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field><Field label="Name"><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field><Field label="Location"><input value={edit.address||''} onChange={e=>setEdit({...edit,address:e.target.value})}/></Field><Field label="Latitude"><input type="number" step="any" value={edit.latitude??''} onChange={e=>setEdit({...edit,latitude:e.target.value===''?undefined:Number(e.target.value)})}/></Field><Field label="Longitude"><input type="number" step="any" value={edit.longitude??''} onChange={e=>setEdit({...edit,longitude:e.target.value===''?undefined:Number(e.target.value)})}/></Field><Field label="Status"><select value={edit.status||'UNKNOWN'} onChange={e=>setEdit({...edit,status:e.target.value})}>{['ONLINE','OFFLINE','UNKNOWN','MAINTENANCE'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Notes"><input value={edit.description||''} onChange={e=>setEdit({...edit,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" onClick={()=>setEdit(null)}>Cancel</button><button>Save</button></div></form></Modal>}<ConfirmDialog open={!!remove} title="Delete topology point?" detail="This removes the inventory point only; no topology mapping is changed." onCancel={()=>setRemove(null)} onConfirm={removeRow}/></Page>}
function Olts(){const q=useList('olts'),[edit,setEdit]=useState<Partial<Olt>|null>(null),[remove,setRemove]=useState<Olt|null>(null),toast=useToast(),query=useQueryClient(),perm=usePermission(),rows=(q.data||[])as Olt[];const refresh=()=>query.invalidateQueries({queryKey:['olts']}),save=async(v:Partial<Olt>)=>{try{if(demoMode)demoRepo.saveOlt(v);else if(v.id)await api.put(`/olts/${v.id}`,v);else await api.post('/olts',v);refresh();toast.push('success',`OLT ${v.id?'updated':'created'} successfully.`);setEdit(null)}catch(e:any){toast.push('error',e?.response?.data?.message||e?.message||'Unable to save OLT.')}},removeRow=async()=>{if(!remove)return;try{if(demoMode)demoRepo.removeOlt(remove.id);else await api.delete(`/olts/${remove.id}`);refresh();toast.push('success','OLT deleted successfully.');setRemove(null)}catch(e:any){toast.push('error',e?.response?.data?.message||'Unable to delete OLT.')}};return <Page heading="OLTs" sub="Manage optical line terminal inventory. Connection and provisioning are not included." action={perm.hasPermission('olt.create')?<button onClick={()=>setEdit({status:'UNKNOWN'})}>Add OLT</button>:undefined}><Table loading={q.isLoading} empty={!rows.length} headers={['Name','IP / Host','Vendor','Model','Status','']}><tbody>{rows.map(x=><tr key={x.id}><td><b>{x.name}</b><small>{x.description}</small></td><td>{x.ipAddress}</td><td>{x.vendor}</td><td>{x.model||'-'}</td><td><Badge value={x.status}/></td><td className="row-actions">{perm.hasPermission('olt.update')&&<button onClick={()=>setEdit(x)}>Edit</button>}{perm.hasPermission('olt.delete')&&<button className="danger-text" onClick={()=>setRemove(x)}>Delete</button>}</td></tr>)}</tbody></Table>{edit&&<Modal title={`${edit.id?'Edit':'Add'} OLT`} close={()=>setEdit(null)}><form className="form-grid" onSubmit={e=>{e.preventDefault();save(edit)}}><Field label="Name"><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field><Field label="IP / Host"><input required value={edit.ipAddress||''} onChange={e=>setEdit({...edit,ipAddress:e.target.value})}/></Field><Field label="Vendor"><input required value={edit.vendor||''} onChange={e=>setEdit({...edit,vendor:e.target.value})}/></Field><Field label="Model"><input value={edit.model||''} onChange={e=>setEdit({...edit,model:e.target.value})}/></Field><Field label="Status"><select value={edit.status||'UNKNOWN'} onChange={e=>setEdit({...edit,status:e.target.value})}>{['ONLINE','OFFLINE','UNKNOWN','MAINTENANCE'].map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Notes"><input value={edit.description||''} onChange={e=>setEdit({...edit,description:e.target.value})}/></Field><div className="form-actions"><button className="secondary" type="button" onClick={()=>setEdit(null)}>Cancel</button><button>Save OLT</button></div></form></Modal>}<ConfirmDialog open={!!remove} title="Delete OLT?" detail="This removes the OLT inventory record only." onCancel={()=>setRemove(null)} onConfirm={removeRow}/></Page>}
function Networks() {
  const q = useList("networks"),
    [edit, setEdit] = useState<Partial<Network> | null>(null),
    [remove, setRemove] = useState<Network | null>(null),
    [search, setSearch] = useState(""),
    toast = useToast(),
    perm = usePermission(),
    query = useQueryClient(),
    list = ((q.data || []) as Network[]).filter(
      (x) =>
        !search ||
        `${x.name} ${x.type} ${x.address || ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ),
    refresh = () => query.invalidateQueries({ queryKey: ["networks"] }),
    save = async (v: Partial<Network>) => {
      try {
        if (!v.name?.trim() || !v.type)
          throw new Error("Network name and type are required.");
        if (demoMode) demoRepo.saveNetwork(v);
        else {
          if (v.id) await api.put(`/networks/${v.id}`, v);
          else await api.post("/networks", v);
        }
        refresh();
        toast.push(
          "success",
          `Network ${v.id ? "updated" : "created"} successfully.`,
        );
        setEdit(null);
      } catch (err: any) {
        toast.push(
          "error",
          err?.response?.data?.message ||
            err?.message ||
            "Unable to save network.",
        );
      }
    },
    removeRow = async () => {
      if (!remove) return;
      try {
        if (demoMode) demoRepo.removeNetwork(remove.id);
        else await api.delete(`/networks/${remove.id}`);
        refresh();
        toast.push("success", "Network deleted successfully.");
        setRemove(null);
      } catch {
        toast.push("error", "Unable to delete network.");
      }
    };
  return (
    <Page
      heading="Networks"
      sub="Manage network nodes for future infrastructure integrations."
      action={
        perm.hasPermission("network.create") ?
        <button
          onClick={() => setEdit({ type: "MIKROTIK", status: "UNKNOWN" })}
        >
          + Add Network
        </button> : undefined
      }
    >
      <div className="stat-strip">
        <span>
          Total Nodes <b>{list.length}</b>
        </span>
        <span>
          Online <b>{list.filter((x) => x.status === "ONLINE").length}</b>
        </span>
        <span>
          Maintenance{" "}
          <b>{list.filter((x) => x.status === "MAINTENANCE").length}</b>
        </span>
      </div>
      <div className="filters">
        <input
          placeholder="Search network nodes..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <Table
        loading={q.isLoading}
        empty={!list.length}
        headers={["Name", "Type", "Address", "Status", ""]}
      >
        <tbody>
          {list.map((x) => (
            <tr key={x.id}>
              <td>
                <Link className="table-link" to={"/networks/" + x.id}>
                  {x.name}
                </Link>
              </td>
              <td>
                <Badge value={x.type} />
              </td>
              <td>{x.address || "-"}</td>
              <td>
                <Badge value={x.status} />
              </td>
              <td className="row-actions">
                {perm.hasPermission("network.update")&&<button onClick={() => setEdit(x)}>Edit</button>}
                {perm.hasPermission("network.delete")&&<button className="danger-text" onClick={() => setRemove(x)}>
                  Delete
                </button>}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <Modal
          title={`${edit.id ? "Edit" : "Add"} Network`}
          close={() => setEdit(null)}
        >
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              save(edit);
            }}
          >
            <Field label="Name">
              <input
                required
                value={edit.name || ""}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </Field>
            <Field label="Node Type">
              <select
                value={edit.type || "MIKROTIK"}
                onChange={(e) => setEdit({ ...edit, type: e.target.value })}
              >
                {[
                  "SERVER",
                  "MIKROTIK",
                  "OLT",
                  "ODC",
                  "ODP",
                  "JOINT_CLOSURE",
                  "CUSTOMER",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={edit.status || "UNKNOWN"}
                onChange={(e) => setEdit({ ...edit, status: e.target.value })}
              >
                {["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Address">
              <input
                value={edit.address || ""}
                onChange={(e) => setEdit({ ...edit, address: e.target.value })}
              />
            </Field>
            <Field label="Description">
              <input
                value={edit.description || ""}
                onChange={(e) =>
                  setEdit({ ...edit, description: e.target.value })
                }
              />
            </Field>
            <div className="form-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
              <button>Save Network</button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={!!remove}
        title="Delete network?"
        detail="This action cannot be undone."
        onCancel={() => setRemove(null)}
        onConfirm={removeRow}
      />
    </Page>
  );
}
function NetworkDetail() {
  const { id = "" } = useParams(),
    q = useList("networks"),
    network = (q.data as Network[] | undefined)?.find((x) => x.id === id),
    query = useQueryClient(),
    toast = useToast(),
    [edit, setEdit] = useState(false),
    [testing, setTesting] = useState(false),
    connection = useQuery({
      queryKey: ["mikrotik-connection", id],
      enabled: !!id && network?.type === "MIKROTIK",
      queryFn: async () =>
        demoMode
          ? demoRepo.getMikrotikConfig(id)
          : (await api.get(`/networks/${id}/mikrotik-connection`)).data.data,
    }),
    genieacsDevices = useQuery({queryKey:["genieacs-devices",id],enabled:!!id,queryFn:async()=>demoMode?demoRepo.listGenieacsDevices(id):(await api.get(`/networks/${id}/genieacs-devices`)).data.data}),[device,setDevice]=useState<GenieacsDevice|null>(null),[rebooting,setRebooting]=useState(false),[confirmReboot,setConfirmReboot]=useState(false),perm=usePermission(),deviceDetail=useQuery({queryKey:['genieacs-device',id,device?.id],enabled:!!device,queryFn:async()=>demoMode?demoRepo.getGenieacsDevice(id,device!.id):(await api.get(`/networks/${id}/genieacs-devices/${device!.id}`)).data.data}),refreshDevice=async()=>{if(!device)return;try{if(demoMode)demoRepo.refreshGenieacsDevice(id,device.id);else await api.post(`/networks/${id}/genieacs-devices/${device.id}/refresh`);query.invalidateQueries({queryKey:['genieacs-devices',id]});query.invalidateQueries({queryKey:['genieacs-device',id,device.id]});toast.push('success','Device refresh requested.')}catch(e:any){toast.push('error',e?.response?.data?.message||'Unable to refresh device.')}},rebootDevice=async()=>{if(!device)return;try{setRebooting(true);if(demoMode)demoRepo.rebootGenieacsDevice(id,device.id);else await api.post(`/networks/${id}/genieacs-devices/${device.id}/reboot`);query.invalidateQueries({queryKey:['genieacs-devices',id]});query.invalidateQueries({queryKey:['genieacs-device',id,device.id]});toast.push('success','Device reboot requested.');setConfirmReboot(false)}catch(e:any){toast.push('error',e?.response?.data?.message||'Unable to reboot device.')}finally{setRebooting(false)}};
  if (q.isLoading)
    return (
      <Page heading="Network" sub="Network node details">
        <Skeleton />
      </Page>
    );
  if (!network) return <NotFound />;
  const test = async () => {
    try {
      setTesting(true);
      const result = demoMode
        ? demoRepo.testMikrotikConnection(id)
        : (await api.post(`/networks/${id}/mikrotik-connection/test`)).data
            .data;
      query.invalidateQueries({ queryKey: ["networks"] });
      query.invalidateQueries({ queryKey: ["mikrotik-connection", id] });
      toast.push("success", result.message || "Connection test successful.");
    } catch (err: any) {
      toast.push(
        "error",
        err?.response?.data?.message ||
          err?.message ||
          "Connection test failed.",
      );
    } finally {
      setTesting(false);
    }
  };
  return (
    <Page
      heading={network.name}
      sub="Network node details"
      action={
        <Link className="button" to="/networks">
          Back to Networks
        </Link>
      }
    >
      <div className="invoice-header">
        <div>
          <b>TYPE</b>
          <Badge value={network.type} />
        </div>
        <div>
          <b>STATUS</b>
          <Badge value={network.status} />
        </div>
        <div>
          <b>ADDRESS</b>
          <span>{network.address || "-"}</span>
        </div>
      </div>
      <article className="card info-list">
        <h3>Network Details</h3>
        <p>
          <span>Name</span>
          {network.name}
        </p>
        <p>
          <span>Type</span>
          {network.type}
        </p>
        <p>
          <span>Description</span>
          {network.description || "-"}
        </p>
        {network.type === "MIKROTIK" ? (
          <>
            <h3>MikroTik Connection</h3>
            {connection.data?.configured ? (
              <>
                <p>
                  <span>Host</span>
                  {(connection.data as MikrotikConnection).host}
                </p>
                <p>
                  <span>API Port</span>
                  {(connection.data as MikrotikConnection).port}
                </p>
                <p>
                  <span>Username</span>
                  {(connection.data as MikrotikConnection).username}
                </p>
                <p>
                  <span>Connection Status</span>
                  <Badge
                    value={(connection.data as MikrotikConnection).status}
                  />
                </p>
              </>
            ) : (
              <p>
                <span>Status</span>Not configured
              </p>
            )}
            <div className="stack-actions">
              <button onClick={() => setEdit(true)}>
                {connection.data?.configured ? "Update" : "Configure"} MikroTik
              </button>
              <button
                className="secondary"
                disabled={testing || !connection.data?.configured}
                onClick={test}
              >
                {testing ? "Testing..." : "Test Connection"}
              </button>
            </div>
          </>
        ) : (
          <p>
            <span>Integration</span>MikroTik connection settings are available
            only for MikroTik nodes.
          </p>
        )}
      </article>
      <article className="card" style={{marginTop:16}}>
        <div className="card-title"><div><h3>GenieACS Devices</h3><p>Discovered devices only; no configuration actions are available.</p></div></div>
        {genieacsDevices.isLoading?<Skeleton lines={3}/>:genieacsDevices.error?<p className="error">Unable to retrieve GenieACS devices. Configure the connection first.</p>:!(genieacsDevices.data||[]).length?<Empty label="discovered GenieACS devices"/>:<Table headers={['Device identifier','Customer / PPPoE','Status','Manufacturer / Model','Last seen','']}><tbody>{(genieacsDevices.data as GenieacsDevice[]).map(device=><tr key={device.id}><td><b>{device.identifier}</b></td><td>{device.customerId||device.pppoeAccountId||'Unassociated'}</td><td><Badge value={device.status}/></td><td>{[device.manufacturer,device.model].filter(Boolean).join(' - ')||'-'}</td><td>{device.lastSeen||'-'}</td><td><button onClick={()=>setDevice(device)}>View</button></td></tr>)}</tbody></Table>}
      </article>
      {device&&<Modal title="GenieACS Device" close={()=>setDevice(null)}>{deviceDetail.isLoading?<Skeleton lines={4}/>:deviceDetail.error?<p className="error">Unable to retrieve device details.</p>:<><DeviceDetail device={deviceDetail.data||device}/>{perm.hasPermission('genieacs.update')&&<div className="form-actions"><button className="secondary" onClick={refreshDevice}>Refresh</button><button className="danger-text" disabled={rebooting} onClick={()=>setConfirmReboot(true)}>{rebooting?'Rebooting-':'Reboot'}</button></div>}</>}</Modal>}<ConfirmDialog open={confirmReboot} title="Reboot GenieACS device?" detail="This will restart the device and may interrupt the customer connection." onCancel={()=>setConfirmReboot(false)} onConfirm={rebootDevice} busy={rebooting}/>
      {edit && (
        <MikrotikForm
          networkId={id}
          value={connection.data as MikrotikConnection | undefined}
          close={() => setEdit(false)}
          onSaved={() => {
            query.invalidateQueries({ queryKey: ["mikrotik-connection", id] });
            toast.push("success", "MikroTik configuration saved securely.");
            setEdit(false);
          }}
        />
      )}
    </Page>
  );
}
function DeviceDetail({device}:{device:GenieacsDevice}){return <div className="info-list"><p><span>Identifier</span>{device.identifier}</p><p><span>Status</span><Badge value={device.status}/></p><p><span>Manufacturer / Model</span>{[device.manufacturer,device.model].filter(Boolean).join('  -  ')||'-'}</p><p><span>Serial number</span>{device.serialNumber||'-'}</p><p><span>Last seen</span>{device.lastSeen||'-'}</p><p><span>WAN IP</span>{device.wanIpAddress||'-'}</p><p><span>WAN type</span>{device.wanConnectionType||'-'}</p><p><span>Software version</span>{device.softwareVersion||'-'}</p><p><span>Hardware version</span>{device.hardwareVersion||'-'}</p></div>}
function MikrotikForm({
  networkId,
  value,
  close,
  onSaved,
}: {
  networkId: string;
  value?: MikrotikConnection;
  close: () => void;
  onSaved: () => void;
}) {
  const [host, setHost] = useState(value?.host || ""),
    [port, setPort] = useState(value?.port || 8728),
    [username, setUsername] = useState(value?.username || ""),
    [password, setPassword] = useState(""),
    [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (
        !host.trim() ||
        !username.trim() ||
        !password ||
        port < 1 ||
        port > 65535
      )
        throw new Error("Host, API port, username, and password are required.");
      if (demoMode)
        demoRepo.saveMikrotikConfig({
          networkId,
          host,
          port,
          username,
          password,
        });
      else
        await api.put(`/networks/${networkId}/mikrotik-connection`, {
          host,
          port,
          username,
          password,
        });
      onSaved();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Unable to save MikroTik configuration.",
      );
    }
  };
  return (
    <Modal title="Configure MikroTik Connection" close={close}>
      <form className="form-grid" onSubmit={save}>
        <Field label="Host / IP Address">
          <input
            required
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="192.168.88.1"
          />
        </Field>
        <Field label="API Port">
          <input
            required
            type="number"
            min="1"
            max="65535"
            value={port}
            onChange={(e) => setPort(+e.target.value)}
          />
        </Field>
        <Field label="Username">
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <small>
            Password is encrypted by the backend and is never shown again.
          </small>
        </Field>
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button className="secondary" type="button" onClick={close}>
            Cancel
          </button>
          <button>Save Connection</button>
        </div>
      </form>
    </Modal>
  );
}
function FinancePage({ kind }: { kind: "income" | "expenses" }) {
  const q = useList(kind),
    [edit, setEdit] = useState<Partial<Finance> | null>(null),
    [remove, setRemove] = useState<Finance | null>(null),
    [search, setSearch] = useState(""),
    toast = useToast(),
    query = useQueryClient(),
    label = kind === "income" ? "Income" : "Expenses",
    singular = kind === "income" ? "Income" : "Expense",
    list = ((q.data || []) as Finance[]).filter(
      (x) =>
        !search ||
        `${x.category} ${x.description} ${x.reference}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ),
    total = list.reduce((s, x) => s + x.amount, 0),
    path = kind === "income" ? "incomes" : "expenses";
  const refresh = () => {
    query.invalidateQueries({ queryKey: [kind] });
    query.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const save = async (v: Partial<Finance>) => {
    try {
      if (
        !v.category ||
        !v.description ||
        !v.date ||
        !v.amount ||
        v.amount <= 0
      )
        throw new Error(
          "Complete all required finance fields with a positive amount.",
        );
      if (demoMode) demoRepo.saveFinance(kind, v);
      else {
        const body = {
          category: v.category,
          amount: String(v.amount),
          occurredAt: new Date(v.date).toISOString(),
          description: v.description,
          source: v.source,
        };
        if (v.id) await api.put(`/${path}/${v.id}`, body);
        else await api.post(`/${path}`, body);
      }
      refresh();
      toast.push(
        "success",
        `${singular} ${v.id ? "updated" : "added"} successfully.`,
      );
      setEdit(null);
    } catch (err: any) {
      toast.push(
        "error",
        err?.response?.data?.message ||
          err?.message ||
          `Unable to save ${label.toLowerCase()}.`,
      );
    }
  };
  const removeRow = async () => {
    if (!remove) return;
    try {
      if (demoMode) demoRepo.removeFinance(kind, remove.id);
      else await api.delete(`/${path}/${remove.id}`);
      refresh();
      toast.push("success", `${singular} deleted successfully.`);
      setRemove(null);
    } catch {
      toast.push("error", `Unable to delete ${label.toLowerCase()}.`);
    }
  };
  return (
    <Page
      heading={label}
      sub={
        kind === "income"
          ? "Track money received by the business."
          : "Track operational and business expenses."
      }
      action={
        <button onClick={() => setEdit({ date: "2026-08-12" })}>
          + Add {singular}
        </button>
      }
    >
      <div className="stat-strip">
        <span>
          This Month{" "}
          <b>
            {rupiah(
              list
                .filter((x) => x.date.startsWith("2026-08"))
                .reduce((s, x) => s + x.amount, 0),
            )}
          </b>
        </span>
        <span>
          This Year <b>{rupiah(total)}</b>
        </span>
        <span>
          Total <b>{rupiah(total)}</b>
        </span>
      </div>
      <div className="filters">
        <input
          placeholder={`Search ${label.toLowerCase()}...`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <Table
        loading={q.isLoading}
        empty={!list.length}
        headers={
          kind === "income"
            ? [
                "Date",
                "Source",
                "Category",
                "Description",
                "Amount",
                "Reference",
                "",
              ]
            : ["Date", "Category", "Description", "Amount", "Reference", ""]
        }
      >
        <tbody>
          {list.map((x) => (
            <tr key={x.id}>
              <td>{x.date}</td>
              {kind === "income" && <td>{x.source}</td>}
              <td>
                <Badge value={x.category.toUpperCase()} />
              </td>
              <td>{x.description}</td>
              <td>
                <b>{rupiah(x.amount)}</b>
              </td>
              <td>{x.reference}</td>
              <td className="row-actions">
                <button onClick={() => setEdit(x)}>Edit</button>
                <button className="danger-text" onClick={() => setRemove(x)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {edit && (
        <Modal
          title={`${edit.id ? "Edit" : "Add"} ${singular}`}
          close={() => setEdit(null)}
        >
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              save(edit);
            }}
          >
            <Field label="Date">
              <input
                required
                type="date"
                value={edit.date || "2026-08-12"}
                onChange={(e) => setEdit({ ...edit, date: e.target.value })}
              />
            </Field>
            {kind === "income" && (
              <Field label="Source">
                <input
                  value={edit.source || ""}
                  onChange={(e) => setEdit({ ...edit, source: e.target.value })}
                />
              </Field>
            )}
            <Field label="Category">
              <input
                required
                value={edit.category || ""}
                onChange={(e) => setEdit({ ...edit, category: e.target.value })}
              />
            </Field>
            <Field label="Description">
              <input
                required
                value={edit.description || ""}
                onChange={(e) =>
                  setEdit({ ...edit, description: e.target.value })
                }
              />
            </Field>
            <Field label="Amount">
              <input
                required
                min="1"
                type="number"
                value={edit.amount || ""}
                onChange={(e) => setEdit({ ...edit, amount: +e.target.value })}
              />
            </Field>
            <Field label="Reference">
              <input
                value={edit.reference || ""}
                onChange={(e) =>
                  setEdit({ ...edit, reference: e.target.value })
                }
              />
            </Field>
            <div className="form-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
              <button>Save {singular}</button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={!!remove}
        title={`Delete ${singular.toLowerCase()}?`}
        detail="This action cannot be undone."
        onCancel={() => setRemove(null)}
        onConfirm={removeRow}
      />
    </Page>
  );
}
function Audit() {
  const [module,setModule]=useState(''),[action,setAction]=useState(''),[page,setPage]=useState(1),logs=useQuery({queryKey:['audit-logs',{module,action,page}],queryFn:async()=>{if(demoMode)throw new Error('Audit logs require the backend database.');const r=(await api.get('/audit-logs',{params:{page,limit:25}})).data;return {rows:(r.data||[]).filter((row:any)=>(!module||row.module===module)&&(!action||row.action===action)),meta:r.meta}}});
  const rows=logs.data?.rows||[], modules=[...new Set(rows.map((row:any)=>row.module))], actions=[...new Set(rows.map((row:any)=>row.action))], today=new Date().toISOString().slice(0,10), weekAgo=Date.now()-7*24*60*60*1000;
  return (
    <Page
      heading="Audit Logs"
      sub="Track important activity across the system from stored audit records."
    >
      <div className="stat-strip">
        <span>
          Today's Events <b>{rows.filter((row:any)=>String(row.createdAt).startsWith(today)).length}</b>
        </span>
        <span>
          This Week <b>{rows.filter((row:any)=>new Date(row.createdAt).getTime()>=weekAgo).length}</b>
        </span>
        <span>
          Authentication Events <b>{rows.filter((row:any)=>row.module==='auth').length}</b>
        </span>
        <span>
          Data Changes <b>{rows.length}</b>
        </span>
      </div>
      <div className="filters">
        <select value={action} onChange={event=>setAction(event.target.value)}>
          <option value="">All actions</option>
          {actions.map((value:any)=><option key={value}>{value}</option>)}
        </select>
        <select value={module} onChange={event=>setModule(event.target.value)}>
          <option value="">All modules</option>
          {modules.map((value:any)=><option key={value}>{value}</option>)}
        </select>
        <button className="secondary" disabled={logs.isFetching} onClick={()=>logs.refetch()}>Refresh</button>
      </div>
      {logs.isLoading?<Skeleton lines={6}/>:logs.error?<div className="card"><p className="error">Audit logs are unavailable.</p><button onClick={()=>logs.refetch()}>Retry</button></div>:!rows.length?<Empty label="audit logs"/>:<Table
        headers={[
          "Timestamp",
          "User",
          "Action",
          "Module",
          "Entity",
          "Description",
        ]}
      >
        <tbody>
          {rows.map((row:any) => (
            <tr key={row.id}>
              <td>{new Date(row.createdAt).toLocaleString()}</td>
              <td>{row.user?.employee?.name||row.user?.username||row.user?.email||'System'}</td>
              <td><Badge value={row.action} /></td>
              <td>{row.module}</td>
              <td>{row.recordId||'-'}</td>
              <td>{row.requestId||'-'}</td>
            </tr>
          ))}
        </tbody>
      </Table>}
      {logs.data?.meta&&<div className="pagination"><span>Page {logs.data.meta.page} of {logs.data.meta.totalPages||1}</span><button className="secondary" disabled={page<=1||logs.isFetching} onClick={()=>setPage(page-1)}>Previous</button><button className="secondary" disabled={page>=(logs.data.meta.totalPages||1)||logs.isFetching} onClick={()=>setPage(page+1)}>Next</button></div>}
    </Page>
  );
}
function Settings() {
  const { user } = useAuth(),
    toast = useToast(),
    { theme, setTheme } = useTheme(),
    [confirm, setConfirm] = useState(false);
  return (
    <Page
      heading="Profile Settings"
      sub="Manage your profile, account access, and development preview."
    >
      <div className="settings-grid">
        <article className="card profile-card">
          <div className="avatar big">{user?.username[0]}</div>
          <h2>{user?.username}</h2>
          <p>{user?.email}</p>
          <Badge value={user?.roles[0] || "ADMINISTRATOR"} />
        </article>
        <article className="card">
          <h3>Profile Information</h3>
          <div className="form-grid">
            <Field label="Full Name">
              <input defaultValue={user?.username} />
            </Field>
            <Field label="Email">
              <input defaultValue={user?.email} />
            </Field>
            <Field label="Role">
              <input readOnly value={user?.roles[0]} />
            </Field>
            <div className="form-actions">
              <button
                onClick={() => toast.push("success", "Profile details saved.")}
              >
                Save Profile
              </button>
            </div>
          </div>
          <h3>Security</h3>
          <p className="muted">
            Change your password using the production security endpoint when
            available.
          </p>
          <button className="secondary">Change Password</button>
          <h3>Appearance</h3>
          <label className="theme-choice">
            <span>
              <b>Dark mode</b>
              <small>Use a darker interface across the application.</small>
            </span>
            <input aria-label="Dark mode" type="checkbox" checked={theme === "dark"} onChange={(event) => setTheme(event.target.checked ? "dark" : "light")} />
          </label>
          {demoMode && (
            <>
              <h3>Development Preview</h3>
              <p className="muted">
                Resetting restores the initial local demo dataset.
              </p>
              <button
                className="secondary danger-text"
                onClick={() => setConfirm(true)}
              >
                Reset Demo Data
              </button>
            </>
          )}
        </article>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Reset all demo data?"
        detail="This restores the initial local preview dataset."
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          resetDemo();
          qc.clear();
          toast.push("success", "Demo data reset.");
          setConfirm(false);
        }}
      />
    </Page>
  );
}
function Search({ close }: { close: () => void }) {
  const [term, setTerm] = useState(""),
    nav = useNavigate(),
    results = useMemo(() => {
      if (!term) return [];
      if (!demoMode) return [];
      return [
        ...(demoRepo.list("customers") as Customer[])
          .filter((x) => x.name.toLowerCase().includes(term.toLowerCase()))
          .map((x) => ({
            label: x.name,
            detail: x.code,
            path: "/customers/" + x.id,
          })),
        ...(demoRepo.list("invoices") as Invoice[])
          .filter((x) => x.number.includes(term))
          .map((x) => ({
            label: x.number,
            detail: x.customer,
            path: "/invoices/" + x.id,
          })),
      ];
    }, [term]);
  return (
    <div className="dialog-backdrop">
      <div className="search-panel">
        <input
          autoFocus
          placeholder="Search customers and invoices..."
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        {results.map((x) => (
          <button
            key={x.path}
            onClick={() => {
              nav(x.path);
              close();
            }}
          >
            <b>{x.label}</b>
            <small>{x.detail}</small>
          </button>
        ))}
        {term && !results.length && <Empty label="results" />}
      </div>
    </div>
  );
}
function Table({
  headers,
  children,
  loading,
  empty,
}: {
  headers: string[];
  children: React.ReactNode;
  loading?: boolean;
  empty?: boolean;
}) {
  return (
    <div className="table-wrap">
      {loading ? (
        <Skeleton lines={7} />
      ) : empty ? (
        <Empty label="records" />
      ) : (
        <table>
          <thead>
            <tr>
              {headers.map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          {children}
        </table>
      )}
      <div className="pagination">
        <span>Showing page 1 of 1</span>
        <button className="secondary" disabled>
          Previous
        </button>
        <button className="secondary" disabled>
          Next
        </button>
      </div>
    </div>
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon-button" type="button" aria-label={`Close ${title}`} onClick={close}>
            x
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
type FieldTaskView=FieldTask&{customer:Customer&{package?:Package;network?:Network;pppoe?:{username:string;status:string}}};
const fieldStatus=(status:string)=>status==='IN_PROGRESS'?'SEDANG DIKERJAKAN':status==='RESOLVED'||status==='CLOSED'?'SELESAI':'BELUM DIKERJAKAN';
function useFieldTasks(){const{user}=useAuth();return useQuery<FieldTaskView[]>({queryKey:['field-tasks',user?.id],enabled:!!user,queryFn:async()=> (await api.get('/field-tasks')).data.data as FieldTaskView[]})}
function useFieldCustomerList(params:{search:string;status:string;page:number}){return useQuery({queryKey:['field-customers',params],placeholderData:(previous:any)=>previous,queryFn:async()=>{const result=(await api.get('/field-customers',{params:{page:params.page,limit:20,sortBy:'name',sortOrder:'asc',...(params.search?{search:params.search}:{}),...(params.status?{status:params.status}:{})}})).data;return {rows:result.data||[],meta:result.meta||{page:params.page,limit:20,total:0,totalPages:1}}}})}
function FieldWorkerShell(){const{user,logout}=useAuth(),loc=useLocation(),perm=usePermission();const items=[{label:'Dashboard',path:'/field',permission:'ticket.view'},{label:'Network',path:'/field/network',permission:'network.view|odc.view|odp.view|topology_mapping.view'},{label:'Customer',path:'/field/customers',permission:'ticket.view'},{label:'Ticket',path:'/field/tasks',permission:'ticket.view'},{label:'Planning',path:'/field/planning',permission:'ticket.view'}].filter(item=>canViewNavigationItem(item as NavigationItem,user?.permissions));return <div className="field-app"><header className="field-header"><div><small>FIELD OPERATIONS</small><b>Halo, {user?.username.split(' ')[0]}</b></div><div className="field-header-actions"><span>{user?.roles[0]}</span><button className="secondary" onClick={()=>logout()}>Keluar</button></div></header><nav className="field-nav" aria-label="Employee navigation">{items.map(item=><Link key={`${item.label}-${item.path}`} to={item.path} className={(loc.pathname===item.path||(item.path==='/field/tasks'&&loc.pathname.startsWith('/field/tasks/')))?'active':''}>{item.label}</Link>)}</nav><main className="field-main"><Routes><Route path="/" element={<Navigate to="/field" replace/>}/><Route path="/field" element={perm.hasPermission('ticket.view')?<FieldHome/>:<Forbidden/>}/><Route path="/field/network" element={perm.hasAnyPermission('network.view','odc.view','odp.view','topology_mapping.view')?<FieldNetwork/>:<Forbidden/>}/><Route path="/field/tasks" element={perm.hasPermission('ticket.view')?<FieldTasks/>:<Forbidden/>}/><Route path="/field/planning" element={perm.hasPermission('ticket.view')?<FieldTasks/>:<Forbidden/>}/><Route path="/field/tasks/:id" element={perm.hasPermission('ticket.view')?<FieldTaskDetail/>:<Forbidden/>}/><Route path="/field/customers" element={perm.hasPermission('ticket.view')?<FieldCustomersV2/>:<Forbidden/>}/><Route path="/field/profile" element={<Navigate to="/field" replace/>}/><Route path="*" element={<Navigate to="/field" replace/>}/></Routes></main></div>}
function FieldTaskCard({task}:{task:FieldTaskView}){return <Link className="field-task-card" to={`/field/tasks/${task.id}`}><div><Badge value={fieldStatus(task.status).replaceAll(' ','_')}/><small>{task.type}</small></div><b>{task.title}</b><span>{task.customer.name}</span><small>{task.customer.address}</small></Link>}
function FieldHome(){const tasks=useFieldTasks();if(tasks.isLoading)return <section className="field-screen"><Skeleton lines={5}/></section>;if(tasks.error)return <section className="field-screen"><p className="error">Tugas tidak dapat dimuat. Silakan coba lagi.</p></section>;const rows=tasks.data||[],open=rows.filter(task=>task.status==='OPEN').length,progress=rows.filter(task=>task.status==='IN_PROGRESS').length,done=rows.filter(task=>task.status==='RESOLVED').length;return <section className="field-screen"><p className="field-kicker">HARI INI</p><h1>Tugas saya</h1><div className="field-summary"><Link to="/field/tasks"><b>{rows.length}</b><span>Tugas Saya</span></Link><Link to="/field/tasks"><b>{open}</b><span>Belum dikerjakan</span></Link><Link to="/field/tasks"><b>{progress}</b><span>Sedang dikerjakan</span></Link><Link to="/field/tasks"><b>{done}</b><span>Selesai</span></Link></div><div className="field-section-head"><h2>Prioritas berikutnya</h2><Link to="/field/tasks">Semua tugas</Link></div>{rows.filter(task=>task.status!=='RESOLVED').slice(0,3).map(task=><FieldTaskCard key={task.id} task={task}/>)||<Empty label="assigned tasks"/>}</section>}
function FieldTasks(){const tasks=useFieldTasks();return <section className="field-screen"><p className="field-kicker">TUGAS</p><h1>Daftar tugas</h1>{tasks.isLoading?<Skeleton lines={5}/>:tasks.error?<p className="error">Tugas tidak dapat dimuat. Silakan coba lagi.</p>:!(tasks.data||[]).length?<div className="field-empty"><b>Belum ada tugas ditugaskan</b><span>Tugas baru akan muncul di sini.</span></div>:(tasks.data||[]).map(task=><FieldTaskCard key={task.id} task={task}/>)}</section>}
function FieldLocationMap({latitude,longitude}:{latitude?:number;longitude?:number}){const host=useRef<HTMLDivElement>(null);useEffect(()=>{if(!host.current||!validCoordinates({latitude,longitude}))return;const map=L.map(host.current).setView([latitude!,longitude!],16);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'(c) OpenStreetMap contributors'}).addTo(map);L.circleMarker([latitude!,longitude!],{radius:10,color:'#315eb5',fillColor:'#4274d9',fillOpacity:1}).addTo(map);return()=>{map.remove()}},[latitude,longitude]);return validCoordinates({latitude,longitude})?<div className="field-map" ref={host}/>:<p className="field-location-missing">Koordinat lokasi belum tersedia.</p>}
function FieldTaskDetail(){const{id=''}=useParams(),tasks=useFieldTasks(),toast=useToast(),query=useQueryClient(),perm=usePermission(),[note,setNote]=useState(''),[saving,setSaving]=useState(false),[file,setFile]=useState<File|null>(null),[uploading,setUploading]=useState(false);const task=(tasks.data||[]).find(item=>item.id===id),docs=useQuery({queryKey:['field-documents',id],enabled:!!task&&!demoMode,queryFn:async()=> (await api.get(`/field-tasks/${id}/documents`)).data.data});if(tasks.isLoading)return <section className="field-screen"><Skeleton lines={6}/></section>;if(!task)return <section className="field-screen"><p className="error">Tugas tidak ditemukan atau tidak ditugaskan kepada Anda.</p><Link className="button" to="/field/tasks">Kembali ke tugas</Link></section>;const update=async(status:FieldTask['status'])=>{if(saving)return;setSaving(true);try{if(status==='RESOLVED'&&!note.trim())throw new Error('Catatan penyelesaian wajib diisi.');if(demoMode)demoRepo.updateFieldTask(task.id,{status,notes:note});else await api.put(`/field-tasks/${task.id}`,{status,note:note||undefined});setNote('');await query.invalidateQueries({queryKey:['field-tasks']});toast.push('success',status==='RESOLVED'?'Tugas ditandai selesai.':'Status tugas diperbarui.')}catch(error:any){toast.push('error',error?.response?.data?.message||error?.message||'Tugas tidak dapat diperbarui.')}finally{setSaving(false)}};const upload=async()=>{if(!file||uploading)return;if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)||file.size>5*1024*1024){toast.push('error','Pilih JPEG, PNG, WEBP, atau PDF maksimal 5 MB.');return}setUploading(true);try{const contentBase64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)});await api.post(`/field-tasks/${id}/documents`,{fileName:file.name,mimeType:file.type,contentBase64});setFile(null);await docs.refetch();toast.push('success','Dokumentasi berhasil diunggah.')}catch{toast.push('error','Dokumentasi tidak dapat diunggah.')}finally{setUploading(false)}};return <section className="field-screen"><Link className="field-back" to="/field/tasks">Semua tugas</Link><Badge value={fieldStatus(task.status).replaceAll(' ','_')}/><h1>{task.title}</h1><p className="field-description">{task.description}</p><article className="field-info"><small>CUSTOMER</small><b>{task.customer.name}</b><span>{task.customer.address}</span>{task.customer.package&&<p>Paket <b>{task.customer.package.name}</b></p>}</article><h2>Lihat Lokasi</h2><FieldLocationMap latitude={task.customer.latitude} longitude={task.customer.longitude}/>{perm.hasPermission('ticket.update')&&<div className="field-actions"><label>Catatan pekerjaan<textarea value={note} onChange={event=>setNote(event.target.value)} placeholder="Catatan penyelesaian wajib saat selesai"/></label>{task.status==='ASSIGNED'&&<button disabled={saving} onClick={()=>update('IN_PROGRESS')}>Mulai tugas</button>}<button className="secondary" disabled={saving||task.status!=='IN_PROGRESS'} onClick={()=>update('RESOLVED')}>Tandai selesai</button><label>Dokumentasi pekerjaan<input aria-label="Dokumentasi pekerjaan" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={uploading} onChange={e=>setFile(e.target.files?.[0]||null)}/></label><button disabled={!file||uploading} onClick={upload}>{uploading?'Mengunggah...':'Unggah dokumentasi'}</button>{docs.isLoading?<Skeleton lines={2}/>:docs.error?<p className="error">Dokumentasi tidak dapat dimuat.</p>:docs.data?.length?<div className="field-info">{docs.data.map((doc:any)=><span key={doc.id}>{doc.fileName}</span>)}</div>:<div className="field-empty">Belum ada dokumentasi.</div>}</div>}</section>}
function FieldCustomers(){const tasks=useFieldTasks();const customers=[...new Map<string,FieldTaskView['customer']>((tasks.data||[]).map(task=>[task.customer.id,task.customer])).values()];return <section className="field-screen"><p className="field-kicker">CUSTOMER</p><h1>Customer pada tugas saya</h1>{tasks.isLoading?<Skeleton lines={4}/>:!customers.length?<div className="field-empty">Belum ada customer untuk ditampilkan.</div>:customers.map(customer=><article className="field-customer" key={customer.id}><b>{customer.name}</b><span>{customer.address}</span>{customer.package&&<small>{customer.package.name}</small>}<Link to={`/field/tasks/${(tasks.data||[]).find(task=>task.customer.id===customer.id)?.id}`}>Lihat tugas</Link></article>)}</section>}
function FieldCustomersV2(){const toast=useToast(),query=useQueryClient(),[searchInput,setSearchInput]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[page,setPage]=useState(1),customers=useFieldCustomerList({search,status,page}),[edit,setEdit]=useState<any>(null),[selected,setSelected]=useState<any>(null);useEffect(()=>{const timer=setTimeout(()=>{setSearch(searchInput);setPage(1)},300);return()=>clearTimeout(timer)},[searchInput]);const rows=customers.data?.rows||[],meta=customers.data?.meta||{page,limit:20,total:0,totalPages:1},save=async()=>{try{const body={...edit,latitude:Number(edit.latitude),longitude:Number(edit.longitude),billingDay:Number(edit.billingDay),packageId:edit.packageId||null};if(edit.id)await api.put(`/field-customers/${edit.id}`,body);else await api.post('/field-customers',body);await query.invalidateQueries({queryKey:['field-customers']});setEdit(null);toast.push('success','Data pelanggan disimpan.')}catch(error:any){toast.push('error',error?.response?.data?.message||'Data pelanggan tidak dapat disimpan.')}};return <section className="field-screen"><p className="field-kicker">CUSTOMER</p><div className="field-section-head"><h1>Pelanggan</h1><button onClick={()=>setEdit({code:'',name:'',phone:'',email:'',address:'',latitude:'',longitude:'',status:'PROSPECT',billingDay:10})}>+ Tambah</button></div><div className="field-filters"><input aria-label="Cari pelanggan" placeholder="Cari nama, kode, nomor internet" value={searchInput} onChange={e=>setSearchInput(e.target.value)}/><select aria-label="Status pelanggan" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">Semua status</option>{['PROSPECT','PLANNED','ACTIVE','SUSPENDED','ISOLATED','TERMINATED'].map(value=><option key={value}>{value}</option>)}</select></div>{customers.isLoading?<Skeleton lines={4}/>:customers.error?<p className="error">Data pelanggan tidak dapat dimuat.</p>:!rows.length?<div className="field-empty">Belum ada pelanggan.</div>:rows.map((customer:any)=><article className="field-customer" key={customer.id}><b>{customer.code}  -  {customer.name}</b><span>{customer.phone}</span><small>{customer.address}</small><div className="field-actions compact"><button className="secondary" onClick={()=>setSelected(customer)}>Detail</button><button className="secondary" onClick={()=>setEdit(customer)}>Edit</button></div></article>)}<div className="field-pager"><small>{meta.total} pelanggan</small><button className="secondary" disabled={meta.page<=1||customers.isFetching} onClick={()=>setPage(meta.page-1)}>Sebelumnya</button><button className="secondary" disabled={meta.page>=meta.totalPages||customers.isFetching} onClick={()=>setPage(meta.page+1)}>Berikutnya</button></div>{selected&&<Modal title={selected.name} close={()=>setSelected(null)}><article className="field-info"><small>{selected.code}</small><b>{selected.name}</b><span>{selected.phone}</span><span>{selected.address}</span><Badge value={selected.status}/></article><FieldLocationMap latitude={selected.latitude} longitude={selected.longitude}/></Modal>}{edit&&<Modal title={edit.id?'Edit Pelanggan':'Tambah Pelanggan'} close={()=>setEdit(null)}><form className="form-grid" onSubmit={event=>{event.preventDefault();save()}}><Field label="Kode pelanggan"><input required value={edit.code||''} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field><Field label="Nama pelanggan"><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field><Field label="Nomor telepon"><input required value={edit.phone||''} onChange={e=>setEdit({...edit,phone:e.target.value})}/></Field><Field label="Email"><input type="email" value={edit.email||''} onChange={e=>setEdit({...edit,email:e.target.value})}/></Field><Field label="Alamat"><input required value={edit.address||''} onChange={e=>setEdit({...edit,address:e.target.value})}/></Field><Field label="Latitude"><input required type="number" step="any" value={edit.latitude??''} onChange={e=>setEdit({...edit,latitude:e.target.value})}/></Field><Field label="Longitude"><input required type="number" step="any" value={edit.longitude??''} onChange={e=>setEdit({...edit,longitude:e.target.value})}/></Field><Field label="Status"><select value={edit.status||'PROSPECT'} onChange={e=>setEdit({...edit,status:e.target.value})}>{['PROSPECT','PLANNED','ACTIVE','SUSPENDED','ISOLATED','TERMINATED'].map(status=><option key={status}>{status}</option>)}</select></Field><Field label="Hari tagihan"><input required type="number" min="1" max="31" value={edit.billingDay??10} onChange={e=>setEdit({...edit,billingDay:e.target.value})}/></Field><div className="form-actions"><button type="button" className="secondary" onClick={()=>setEdit(null)}>Cancel</button><button>Save</button></div></form></Modal>}</section>}
function useTopologyList(apiPath:string,query:string,status:string){return useQuery({queryKey:[apiPath,{query,status}],queryFn:async()=>{const result=(await api.get(`/${apiPath}`,{params:{page:1,limit:50,sortBy:'name',sortOrder:'asc',...(query?{search:query}:{}),...(status?{status}:{})}})).data;return result.data||[]}})}
function FieldNetwork(){const perm=usePermission(),toast=useToast(),qc=useQueryClient(),[tab,setTab]=useState<'odc'|'odp'>('odc'),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[edit,setEdit]=useState<any>(null),odcs=useTopologyList('odcs',search,status),parentOdcs=useTopologyList('odcs','',''),odps=useTopologyList('odps',search,status),olts=useList('olts'),rows=(tab==='odc'?odcs.data:odps.data)||[],canAddOdc=perm.hasPermission('odc.create'),canAddOdp=perm.hasPermission('odp.create'),canEdit=perm.hasPermission(`${tab}.update`),save=async(e:any)=>{e.preventDefault();try{const endpoint=edit.kind==='odc'?'odcs':'odps',body={...(edit.kind==='odp'&&!edit.id?{}:{code:edit.code}),name:edit.name,address:edit.address||undefined,latitude:edit.latitude===''?undefined:Number(edit.latitude),longitude:edit.longitude===''?undefined:Number(edit.longitude),status:edit.status||'UNKNOWN',description:edit.description||undefined,capacityPorts:edit.capacityPorts===''?undefined:Number(edit.capacityPorts),...(edit.kind==='odc'?{oltId:edit.oltId}:{odcId:edit.odcId})};if(edit.id)await api.put(`/${endpoint}/${edit.id}`,body);else await api.post(`/${endpoint}`,body);await Promise.all([qc.invalidateQueries({queryKey:['odcs']}),qc.invalidateQueries({queryKey:['odps']}),qc.invalidateQueries({queryKey:['topologyMappingPoints']})]);setEdit(null);toast.push('success',`${edit.kind.toUpperCase()} disimpan.`)}catch(error:any){toast.push('error',error?.response?.data?.message||'Node jaringan tidak dapat disimpan.')}};return <section className="field-screen"><p className="field-kicker">NETWORK</p><div className="field-section-head"><h1>ODC / ODP</h1><div className="row-actions">{canAddOdc&&<button onClick={()=>{setTab('odc');setEdit({kind:'odc',code:'',name:'',oltId:'',address:'',latitude:'',longitude:'',capacityPorts:'',status:'UNKNOWN'})}}>Add ODC</button>}{canAddOdp&&<button onClick={()=>{setTab('odp');setEdit({kind:'odp',name:'',odcId:'',address:'',latitude:'',longitude:'',capacityPorts:'',status:'UNKNOWN'})}}>Add ODP</button>}</div></div><div className="tabs"><button className={tab==='odc'?'active':''} onClick={()=>setTab('odc')}>ODC</button><button className={tab==='odp'?'active':''} onClick={()=>setTab('odp')}>ODP</button></div><div className="field-filters"><input aria-label="Cari node jaringan" placeholder="Cari kode, nama, lokasi" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Status node" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Semua status</option>{['ONLINE','OFFLINE','UNKNOWN','MAINTENANCE'].map(value=><option key={value}>{value}</option>)}</select></div>{(tab==='odc'?odcs:odps).isLoading?<Skeleton lines={5}/>:((tab==='odc'?odcs:odps).error)?<p className="error">Data {tab.toUpperCase()} tidak dapat dimuat.</p>:!rows.length?<div className="field-empty">Belum ada {tab.toUpperCase()}.</div>:rows.map((node:any)=><article className="field-customer" key={node.id}><b>{node.code}  -  {node.name}</b><span>{node.address||'Lokasi belum diisi'}</span><small>{tab==='odc'?`OLT: ${node.olt?.name||'-'}`:`ODC: ${node.odc?.name||'-'}`}</small><div className="field-actions compact"><Badge value={node.status}/>{canEdit&&<button className="secondary" onClick={()=>setEdit({...node,kind:tab,latitude:node.latitude??'',longitude:node.longitude??'',capacityPorts:node.capacityPorts??''})}>Edit</button>}</div></article>)}{edit&&<Modal title={`${edit.id?'Edit':'Add'} ${edit.kind.toUpperCase()}`} close={()=>setEdit(null)}><form className="form-grid" onSubmit={save}>{!(edit.kind==='odp'&&!edit.id)&&<Field label="Code"><input required readOnly={edit.kind==='odp'} value={edit.code||''} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field>}<Field label="Name"><input required value={edit.name||''} onChange={e=>setEdit({...edit,name:e.target.value})}/></Field>{edit.kind==='odc'?<Field label="OLT"><select required value={edit.oltId||''} onChange={e=>setEdit({...edit,oltId:e.target.value})}><option value="">{olts.isLoading?'Loading OLT':'Select OLT'}</option>{(olts.data||[]).map((olt:any)=><option key={olt.id} value={olt.id}>{olt.name}</option>)}</select></Field>:<Field label="ODC"><select required value={edit.odcId||''} onChange={e=>setEdit({...edit,odcId:e.target.value})}><option value="">{parentOdcs.isLoading?'Loading ODC':'Select ODC'}</option>{(parentOdcs.data||[]).map((odc:any)=><option key={odc.id} value={odc.id}>{odc.code}  -  {odc.name}</option>)}</select></Field>}<Field label="Address"><input value={edit.address||''} onChange={e=>setEdit({...edit,address:e.target.value})}/></Field><Field label="Latitude"><input type="number" step="any" value={edit.latitude??''} onChange={e=>setEdit({...edit,latitude:e.target.value})}/></Field><Field label="Longitude"><input type="number" step="any" value={edit.longitude??''} onChange={e=>setEdit({...edit,longitude:e.target.value})}/></Field><Field label="Ports"><input type="number" min="0" value={edit.capacityPorts??''} onChange={e=>setEdit({...edit,capacityPorts:e.target.value})}/></Field><Field label="Status"><select value={edit.status||'UNKNOWN'} onChange={e=>setEdit({...edit,status:e.target.value})}>{['ONLINE','OFFLINE','UNKNOWN','MAINTENANCE'].map(value=><option key={value}>{value}</option>)}</select></Field><Field label="Notes"><input value={edit.description||''} onChange={e=>setEdit({...edit,description:e.target.value})}/></Field><div className="form-actions"><button type="button" className="secondary" onClick={()=>setEdit(null)}>Cancel</button><button>Save {edit.kind.toUpperCase()}</button></div></form></Modal>}</section>}
function Login() {
  const { user, setSession } = useAuth(),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    nav = useNavigate(),
    toast = useToast();
  if (user) return <Navigate to="/dashboard" />;
  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.post("/auth/login", { email, password });
      setSession(r.data.data.user, r.data.data.accessToken);
      nav("/dashboard");
    } catch (err: any) {
      const message =
        err?.response?.data?.message ||
        "Unable to sign in. Check your credentials and try again.";
      setError(message);
      toast.push("error", message);
    }
  };
  return (
    <div className="login">
      <div className="login-intro">
        <div className="brand">
          <span>F</span>
          <div>
            <b>FiberSync</b>
            <small>ISP Management</small>
          </div>
        </div>
        <h1>Operate your network with clarity.</h1>
        <p>
          Customer, billing, and financial operations in one focused workspace.
        </p>
        <div className="login-points">
          <span>OK Customer lifecycle tracking</span>
          <span>OK Billing and payment visibility</span>
          <span>OK Operational financial insights</span>
        </div>
      </div>
      <form className="login-card" onSubmit={signIn}>
        <h1>Welcome back</h1>
        <p>Sign in to your ISP operations workspace.</p>
        <Field label="Email">
          <input
            required
            type="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <input
            required
            type="password"
            placeholder="********"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {error && <p className="error">{error}</p>}
        <label className="remember">
          <input type="checkbox" /> Remember session
        </label>
        <button>Sign In</button>
        <a href="#forgot">Forgot password?</a>
      </form>
    </div>
  );
}
function NotFound() {
  return (
    <div className="state-page">
      <b>404</b>
      <h1>Page not found.</h1>
      <p>The page you're looking for doesn't exist.</p>
      <Link className="button" to="/dashboard">
        Back to Dashboard
      </Link>
    </div>
  );
}
function Forbidden() {
  return (
    <div className="state-page">
      <b>403</b>
      <h1>Access denied.</h1>
      <p>You don't have permission to access this page.</p>
      <Link className="button" to="/dashboard">
        Back to Dashboard
      </Link>
    </div>
  );
}
function PaymentDetail() {
  const { id = "" } = useParams(),
    detail = useQuery({queryKey:['payment',id],enabled:!!id,queryFn:async()=>paymentForUi((await api.get(`/payments/${id}`)).data.data)}),
    payment=detail.data;
  if(detail.isLoading)return <Page heading="Payment" sub="Manual payment record"><Skeleton lines={6}/></Page>;
  if(detail.error)return <Page heading="Payment" sub="Manual payment record"><p className="error">Payment data is unavailable.</p><button onClick={()=>detail.refetch()}>Retry</button></Page>;
  if (!payment) return <NotFound />;
  return (
    <Page
      heading={payment.reference}
      sub="Manual payment record"
      action={
        <Link className="button" to="/payments">
          Back to Payments
        </Link>
      }
    >
      <div className="invoice-header">
        <div>
          <b>STATUS</b>
          <Badge value={payment.status} />
        </div>
        <div>
          <b>AMOUNT</b>
          <strong>{rupiah(payment.amount)}</strong>
        </div>
        <div>
          <b>PAYMENT DATE</b>
          <span>{payment.date}</span>
        </div>
        <div>
          <b>METHOD</b>
          <span>{payment.method}</span>
        </div>
      </div>
      <article className="card info-list">
        <h3>Payment Details</h3>
        <p>
          <span>Invoice</span>
          <Link className="table-link" to={"/invoices/" + payment.invoiceId}>
            {payment.invoice}
          </Link>
        </p>
        <p>
          <span>Customer</span>
          {payment.customer}
        </p>
        <p>
          <span>Reference</span>
          {payment.reference}
        </p>
        <p>
          <span>Notes</span>
          {payment.notes || "-"}
        </p>
        <p>
          <span>Created by</span>-
        </p>
      </article>
    </Page>
  );
}
function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/payments/:id"
          element={
            <Guard>
              <PaymentDetail />
            </Guard>
          }
        />
        <Route
          path="/*"
          element={
            <Guard>
              <Shell />
            </Guard>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
const rootElement=document.getElementById("root");
if(rootElement)createRoot(rootElement).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <ToastProvider>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
