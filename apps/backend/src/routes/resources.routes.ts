import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, checkPermission } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";
import { crud } from "../controllers/resource.controller.js";
import {
  customers,
  packages,
  finances,
  networks,
  dashboard,
} from "../services/resource.service.js";
import * as mikrotik from "../services/mikrotik.service.js";
import * as genieacs from "../services/genieacs.service.js";
import * as olt from "../services/olt.service.js";
import { topology } from "../services/topology.service.js";
import * as topologyMappings from "../services/topology-mapping.service.js";
import * as pppoe from "../services/pppoe.service.js";
import * as pppoeControl from "../services/pppoe-control.service.js";
import * as bandwidthProfiles from "../services/bandwidth-profile.service.js";
import * as sessions from "../services/pppoe-session.service.js";
import * as billing from "../services/billing.service.js";
import { networkAutomationScheduler } from "../services/network-automation.scheduler.js";
import { created, ok } from "../utils/http.js";
import { db } from "../repositories/base.repository.js";
import * as employees from "../services/employee.service.js";
import * as fieldTasks from "../services/field-worker.service.js";
import * as installationPlanning from "../services/installation-planning.service.js";
import * as customerOperations from "../services/customer-operations.service.js";
import * as tickets from "../services/ticket.service.js";
import * as ticketDocuments from "../services/ticket-documentation.service.js";
import * as ticketQuality from "../services/ticket-quality.service.js";
import * as customerPortal from "../services/customer-portal.service.js";
import * as reports from "../services/report.service.js";
import * as auditRead from "../services/audit-read.service.js";
const q = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  sortBy: z.string().default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  status: z.string().optional(),
  customerId: z.string().optional(),
  category: z.string().optional(),
  source: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  isActive: z.coerce.boolean().optional(),
  invoiceId: z.string().optional(),
  methodId: z.string().optional(),
});
const id = z.object({ id: z.string().cuid() });
const auditHistoryParams = z.object({ resourceType: z.enum(['customer','ticket','employee']), resourceId: z.string().min(1).max(191) });
const auditHistoryQuery = z.object({ page: z.coerce.number().int().positive().default(1), limit: z.coerce.number().int().min(1).max(100).default(20) });
const reportQuery = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  customerStatus: z.enum(["PROSPECT", "PLANNED", "ACTIVE", "SUSPENDED", "ISOLATED", "TERMINATED"]).optional(),
  packageId: z.string().cuid().optional(),
  billingStatus: z.enum(["DRAFT", "PENDING", "PAID", "OVERDUE", "CANCELLED", "EXPIRED"]).optional(),
});
const customer = z.object({
  code: z.string().min(2).max(50),
  name: z.string().min(2),
  nik: z.string().max(40).optional(),
  phone: z.string().regex(/^\+?[0-9 -]{8,30}$/),
  whatsapp: z.string().max(30).optional(),
  email: z.string().email().optional(),
  address: z.string().min(5),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  status: z
    .enum([
      "PROSPECT",
      "PLANNED",
      "ACTIVE",
      "SUSPENDED",
      "ISOLATED",
      "TERMINATED",
    ])
    .optional(),
  billingDay: z.coerce.number().int().min(1).max(31).optional(),
  notes: z.string().optional(),
  photoUrl: z.string().url().optional(),
  packageId: z.string().cuid().nullable().optional(),
  pppoe: z.object({
    username: z.string().min(3).max(100),
    password: z.string().min(1).max(500).optional(),
    networkId: z.string().cuid(),
    packageId: z.string().cuid().optional(),
    status: z.enum(["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"]).optional(),
  }).nullable().optional(),
});
const pkg = z.object({
  name: z.string().min(2),
  downloadMbps: z.coerce.number().int().positive(),
  uploadMbps: z.coerce.number().int().positive(),
  bandwidthProfileId: z.string().cuid().nullable().optional(),
  price: z.coerce.string().regex(/^\d+(\.\d{1,2})?$/),
  billingCycle: z.enum(["MONTHLY", "CUSTOM"]),
  burstConfig: z.unknown().optional(),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
});
const oltBody = z.object({
  name: z.string().min(2).max(120),
  ipAddress: z.string().min(1).max(64),
  ipMode: z.enum(["GLOBAL_PUBLIC", "OWN_PUBLIC_IP"]).optional(),
  publicIp: z.string().min(1).max(64).optional(),
  vendor: z.string().min(1).max(80),
  model: z.string().max(80).optional(),
  technology: z.string().max(80).optional(),
  mikrotikNetworkId: z.string().cuid().nullable().optional(),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  username: z.string().max(100).optional(),
  password: z.string().min(1).max(500).optional(),
  status: z.enum(["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"]).optional(),
  description: z.string().max(5000).optional(),
});
const topologyBody = z.object({
  code: z.string().min(2).max(80).optional(),
  name: z.string().min(2).max(120),
  address: z.string().max(5000).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  photoUrl: z.string().url().optional(),
  mikrotikNetworkId: z.string().cuid().nullable().optional(),
  oltId: z.string().cuid().optional(),
  odcId: z.string().cuid().optional(),
  capacityPorts: z.coerce.number().int().min(0).max(100000).optional(),
  status: z.enum(["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"]).optional(),
  description: z.string().max(5000).optional(),
});
const topologyMappingBody = z.object({
  sourcePointType: z.enum(["SERVER", "OLT", "ODC", "ODP", "JOIN_CLOSURE"]),
  sourcePointId: z.string().cuid(),
  destinationPointType: z.enum(["SERVER", "OLT", "ODC", "ODP", "JOIN_CLOSURE"]),
  destinationPointId: z.string().cuid(),
  connectionType: z.string().min(2).max(80),
  notes: z.string().max(5000).optional(),
});
const bandwidthProfile = z.object({
  name: z.string().min(2).max(120),
  downloadMbps: z.coerce.number().int().positive(),
  uploadMbps: z.coerce.number().int().positive(),
  status: z.enum(["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"]).optional(),
});
const finance = z.object({
  category: z.string().min(2),
  amount: z.coerce.string().regex(/^\d+(\.\d{1,2})?$/),
  occurredAt: z.string().datetime(),
  source: z.string().optional(),
  description: z.string().optional(),
  attachmentUrl: z.string().url().optional(),
});
const money = z.coerce.string().regex(/^\d+(\.\d{1,2})?$/);
const invoice = z
  .object({
    customerId: z.string().cuid(),
    periodStart: z.string().datetime(),
    periodEnd: z.string().datetime(),
    dueDate: z.string().datetime(),
    discountAmount: money.optional(),
    adminFee: money.optional(),
    items: z
      .array(
        z.object({
          description: z.string().min(1),
          quantity: z.coerce.number().int().positive(),
          unitPrice: money,
          metadata: z.unknown().optional(),
        }),
      )
      .min(1),
  })
  .superRefine((v, ctx) => {
    const start = new Date(v.periodStart),
      end = new Date(v.periodEnd),
      due = new Date(v.dueDate);
    if (end < start)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["periodEnd"],
        message: "Billing period end must be on or after its start",
      });
    if (due < start)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dueDate"],
        message: "Due date cannot be before the billing period",
      });
  });
const invoiceUpdate = z.object({
  dueDate: z.string().datetime().optional(),
  adminFee: money.optional(),
  status: z
    .enum(["DRAFT", "PENDING", "PAID", "OVERDUE", "CANCELLED", "EXPIRED"])
    .optional(),
});
const payment = z.object({
  invoiceId: z.string().cuid(),
  methodId: z.string().cuid(),
  amount: money,
  paidAt: z.string().datetime(),
  reference: z.string().max(191).optional(),
  notes: z.string().max(5000).optional(),
});
const network = z.object({
  type: z.enum([
    "SERVER",
    "MIKROTIK",
    "OLT",
    "ODC",
    "ODP",
    "JOINT_CLOSURE",
    "CUSTOMER",
  ]),
  name: z.string().min(2).max(120),
  address: z.string().max(5000).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  photoUrl: z.string().url().optional(),
  description: z.string().max(5000).optional(),
  status: z.enum(["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"]).optional(),
});
export const api = Router();
api.use(authenticate);
function mount(path: string, service: any, perm: string, body: any, roles?: string[]) {
  const c = crud(service),
    r = Router();
  if (roles) r.use(authorize(...roles));
  r.get("/", checkPermission(`${perm}.view`), validate(q, "query"), c.list);
  r.post("/", checkPermission(`${perm}.create`), validate(body), c.create);
  r.get("/:id", checkPermission(`${perm}.view`), validate(id, "params"), c.get);
  r.put(
    "/:id",
    checkPermission(`${perm}.update`),
    validate(id, "params"),
    validate(body.partial()),
    c.update,
  );
  r.delete(
    "/:id",
    checkPermission(`${perm}.delete`),
    validate(id, "params"),
    c.delete,
  );
  api.use(path, r);
}
mount("/customers", customers, "customer", customer, ['SUPER_ADMIN','ADMIN','OPERATOR']);
mount("/packages", packages, "package", pkg);
mount("/incomes", finances("income"), "income", finance);
mount("/expenses", finances("expense"), "expense", finance);
mount("/networks", networks, "network", network);
api.get('/reports/operational', checkPermission('report.view'), validate(reportQuery, 'query'), async (req, res, next) => { try { ok(res, await reports.operational(req.query)); } catch (error) { next(error); } });
api.get('/reports/customers.csv', checkPermission('report.export'), validate(reportQuery, 'query'), async (req, res, next) => { try { const rows = await reports.customersForExport(req.query); res.status(200).type('text/csv').attachment('customers-report.csv').send(reports.customerCsv(rows)); } catch (error) { next(error); } });
const customerPackageChange=z.object({packageId:z.string().cuid()}),customerPassword=z.object({password:z.string().min(1).max(500)}),customerCash=z.object({invoiceId:z.string().cuid(),amount:z.string().regex(/^\d+(\.\d{1,2})?$/),paidAt:z.string().datetime(),reference:z.string().max(191).optional(),notes:z.string().max(5000).optional()});
api.put('/customers/:id/package',checkPermission('customer.package_update'),validate(id,'params'),validate(customerPackageChange),async(req,res,next)=>{try{ok(res,await customerOperations.changePackage(req.params.id as string,req.body.packageId,meta(req)))}catch(error){next(error)}});
api.post('/customers/:id/password',checkPermission('customer.password_update'),validate(id,'params'),validate(customerPassword),async(req,res,next)=>{try{ok(res,await customerOperations.updatePassword(req.params.id as string,req.body.password,meta(req)))}catch(error){next(error)}});
api.post('/customers/:id/cash-payment',checkPermission('customer.payment'),validate(id,'params'),validate(customerCash),async(req,res,next)=>{try{created(res,await customerOperations.cashPayment(req.params.id as string,req.body,meta(req)),'Cash payment recorded')}catch(error){next(error)}});
api.get('/customers/:id/traffic',checkPermission('customer.traffic_view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await customerOperations.traffic(req.params.id as string))}catch(error){next(error)}});
const oltRoutes = Router();
oltRoutes.get("/", checkPermission("olt.view"), validate(q, "query"), async (r, s, n) => { try { const x = await olt.list(r.query); ok(s, x.data, "OK", x.meta); } catch (e) { n(e); } });
oltRoutes.get("/:id", checkPermission("olt.view"), validate(id, "params"), async (r, s, n) => { try { ok(s, await olt.get(r.params.id as string)); } catch (e) { n(e); } });
oltRoutes.post("/", checkPermission("olt.create"), validate(oltBody), async (r, s, n) => { try { created(s, await olt.create(r.body, meta(r))); } catch (e) { n(e); } });
oltRoutes.put("/:id", checkPermission("olt.update"), validate(id, "params"), validate(oltBody.partial()), async (r, s, n) => { try { ok(s, await olt.update(r.params.id as string, r.body, meta(r))); } catch (e) { n(e); } });
oltRoutes.delete("/:id", checkPermission("olt.delete"), validate(id, "params"), async (r, s, n) => { try { ok(s, await olt.remove(r.params.id as string, meta(r))); } catch (e) { n(e); } });
api.use("/olts", oltRoutes);
function mountTopology(path: string, kind: "server"|"odc"|"odp"|"join_closure") {
  const r = Router(), service = topology(kind);
  r.get("/", checkPermission(`${kind}.view`), validate(q, "query"), async (req, res, next) => { try { const x = await service.list(req.query); ok(res, x.data, "OK", x.meta); } catch (e) { next(e); } });
  r.get("/:id", checkPermission(`${kind}.view`), validate(id, "params"), async (req, res, next) => { try { ok(res, await service.get(req.params.id as string)); } catch (e) { next(e); } });
  r.post("/", checkPermission(`${kind}.create`), validate(topologyBody), async (req, res, next) => { try { created(res, await service.create(req.body, meta(req))); } catch (e) { next(e); } });
  r.put("/:id", checkPermission(`${kind}.update`), validate(id, "params"), validate(topologyBody.partial()), async (req, res, next) => { try { ok(res, await service.update(req.params.id as string, req.body, meta(req))); } catch (e) { next(e); } });
  r.delete("/:id", checkPermission(`${kind}.delete`), validate(id, "params"), async (req, res, next) => { try { ok(res, await service.delete(req.params.id as string, meta(req))); } catch (e) { next(e); } });
  api.use(path, r);
}
mountTopology("/servers", "server"); mountTopology("/odcs", "odc"); mountTopology("/odps", "odp"); mountTopology("/join-closures", "join_closure");
const topologyMappingRoutes = Router();
topologyMappingRoutes.get("/", checkPermission("topology_mapping.view"), async (_req, res, next) => { try { ok(res, await topologyMappings.list()); } catch (e) { next(e); } });
topologyMappingRoutes.get("/points", checkPermission("topology_mapping.view"), async (_req, res, next) => { try { ok(res, await topologyMappings.points()); } catch (e) { next(e); } });
topologyMappingRoutes.post("/", checkPermission("topology_mapping.create"), validate(topologyMappingBody), async (req, res, next) => { try { created(res, await topologyMappings.create(req.body, meta(req))); } catch (e) { next(e); } });
topologyMappingRoutes.delete("/:id", checkPermission("topology_mapping.delete"), validate(id, "params"), async (req, res, next) => { try { ok(res, await topologyMappings.remove(req.params.id as string, meta(req))); } catch (e) { next(e); } });
api.use("/topology-mappings", topologyMappingRoutes);
const mikrotikConfig = z.object({
    host: z.string().min(1).max(255),
    port: z.coerce.number().int().min(1).max(65535).default(8728),
    username: z.string().min(1).max(100),
    password: z.string().min(1).max(500),
  }),
  genieacsConfig = z.object({
    url: z.string().url(),
    username: z.string().min(1).max(100),
    password: z.string().min(1).max(500),
  }),
  pppoeBody = z.object({
    username: z.string().min(3).max(100),
    password: z.string().min(1).max(500).optional(),
    customerId: z.string().cuid(),
    networkId: z.string().cuid(),
    packageId: z.string().cuid(),
    status: z.enum(["ONLINE", "OFFLINE", "UNKNOWN", "MAINTENANCE"]).optional(),
  });
const meta = (r: any) => ({
  userId: r.auth?.id,
  ipAddress: r.ip,
  userAgent: r.get("user-agent"),
  requestId: r.requestId,
});
api.get('/network-automation/status',checkPermission('network.view'),async(_r,s,n)=>{try{ok(s,await networkAutomationScheduler.status())}catch(e){n(e)}});
api.get(
  "/networks/:id/mikrotik-connection",
  checkPermission("network.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await mikrotik.getConfig(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
api.put(
  "/networks/:id/mikrotik-connection",
  checkPermission("network.update"),
  validate(id, "params"),
  validate(mikrotikConfig),
  async (r, s, n) => {
    try {
      ok(s, await mikrotik.configure(r.params.id as string, r.body, meta(r)));
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/networks/:id/mikrotik-connection/test",
  checkPermission("network.test_connection"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await mikrotik.testConnection(r.params.id as string, meta(r)));
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/networks/:id/genieacs-connection",
  checkPermission("genieacs.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await genieacs.getConfig(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
api.put(
  "/networks/:id/genieacs-connection",
  checkPermission("genieacs.update"),
  validate(id, "params"),
  validate(genieacsConfig),
  async (r, s, n) => {
    try {
      ok(s, await genieacs.configure(r.params.id as string, r.body, meta(r)));
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/networks/:id/genieacs-devices",
  checkPermission("genieacs.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await genieacs.listDevices(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
const pppoeMeta = (r: any) => meta(r);
api.get(
  "/pppoe-accounts",
  checkPermission("pppoe.view"),
  validate(q, "query"),
  async (r, s, n) => {
    try {
      const x = await pppoe.list(r.query);
      ok(s, x.data, "OK", x.meta);
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/pppoe-accounts/:id",
  checkPermission("pppoe.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await pppoe.get(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/pppoe-accounts",
  checkPermission("pppoe.create"),
  validate(
    pppoeBody.refine((x) => !!x.password, { message: "Password is required" }),
  ),
  async (r, s, n) => {
    try {
      created(s, await pppoe.create(r.body, pppoeMeta(r)));
    } catch (e) {
      n(e);
    }
  },
);
api.put(
  "/pppoe-accounts/:id",
  checkPermission("pppoe.update"),
  validate(id, "params"),
  validate(pppoeBody.partial()),
  async (r, s, n) => {
    try {
      ok(s, await pppoe.update(r.params.id as string, r.body, pppoeMeta(r)));
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/networks/:networkId/genieacs-devices/:deviceId",
  checkPermission("genieacs.view"),
  validate(
    z.object({ networkId: z.string().cuid(), deviceId: z.string().min(1) }),
    "params",
  ),
  async (r, s, n) => {
    try {
      ok(
        s,
        await genieacs.getDevice(
          r.params.networkId as string,
          r.params.deviceId as string,
        ),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/networks/:networkId/genieacs-devices/:deviceId/reboot",
  checkPermission("genieacs.update"),
  validate(
    z.object({ networkId: z.string().cuid(), deviceId: z.string().min(1) }),
    "params",
  ),
  async (r, s, n) => {
    try {
      ok(
        s,
        await genieacs.rebootDevice(
          r.params.networkId as string,
          r.params.deviceId as string,
          meta(r),
        ),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/networks/:networkId/genieacs-devices/:deviceId/refresh",
  checkPermission("genieacs.update"),
  validate(
    z.object({ networkId: z.string().cuid(), deviceId: z.string().min(1) }),
    "params",
  ),
  async (r, s, n) => {
    try {
      ok(
        s,
        await genieacs.refreshDevice(
          r.params.networkId as string,
          r.params.deviceId as string,
          meta(r),
        ),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/pppoe-accounts/:id/control",
  checkPermission("pppoe.update"),
  validate(id, "params"),
  validate(z.object({ action: z.enum(["enable", "disable", "disconnect"]) })),
  async (r, s, n) => {
    try {
      ok(
        s,
        await pppoeControl.control(
          r.params.id as string,
          r.body.action,
          meta(r),
        ),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/pppoe-sessions",
  checkPermission("pppoe.view"),
  validate(z.object({ networkId: z.string().cuid().optional() }), "query"),
  async (r, s, n) => {
    try {
      ok(
        s,
        await sessions.listSessions(r.query.networkId as string | undefined),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/invoices",
  checkPermission("invoice.view"),
  validate(q, "query"),
  async (r, s, n) => {
    try {
      const x = await billing.listInvoices(r.query as any);
      ok(s, x.data, "OK", x.meta);
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/invoices",
  checkPermission("invoice.create"),
  validate(invoice),
  async (r, s, n) => {
    try {
      created(
        s,
        await billing.createInvoice(r.body, {
          userId: r.auth?.id,
          ipAddress: r.ip,
          userAgent: r.get("user-agent"),
          requestId: r.requestId,
        }),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/invoices/:id",
  checkPermission("invoice.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await billing.getInvoice(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
api.put(
  "/invoices/:id",
  checkPermission("invoice.update"),
  validate(id, "params"),
  validate(invoiceUpdate),
  async (r, s, n) => {
    try {
      ok(
        s,
        await billing.updateInvoice(r.params.id as string, r.body, {
          userId: r.auth?.id,
          ipAddress: r.ip,
          userAgent: r.get("user-agent"),
          requestId: r.requestId,
        }),
      );
    } catch (e) {
      n(e);
    }
  },
);
const cancel = async (r: any, s: any, n: any) => {
  try {
    ok(
      s,
      await billing.cancelInvoice(r.params.id, {
        userId: r.auth?.id,
        ipAddress: r.ip,
        userAgent: r.get("user-agent"),
        requestId: r.requestId,
      }),
    );
  } catch (e) {
    n(e);
  }
};
api.post(
  "/invoices/:id/cancel",
  checkPermission("invoice.update"),
  validate(id, "params"),
  cancel,
);
api.delete(
  "/invoices/:id",
  checkPermission("invoice.update"),
  validate(id, "params"),
  cancel,
);
api.get(
  "/payment-methods",
  checkPermission("payment.view"),
  async (_r, s, n) => {
    try {
      ok(
        s,
        await db.paymentMethod.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
        }),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/payments",
  checkPermission("payment.view"),
  validate(q, "query"),
  async (r, s, n) => {
    try {
      const x = await billing.listPayments(r.query as any);
      ok(s, x.data, "OK", x.meta);
    } catch (e) {
      n(e);
    }
  },
);
api.post(
  "/payments",
  checkPermission("payment.create"),
  validate(payment),
  async (r, s, n) => {
    try {
      created(
        s,
        await billing.createPayment(r.body, {
          userId: r.auth?.id,
          ipAddress: r.ip,
          userAgent: r.get("user-agent"),
          requestId: r.requestId,
        }),
        "Payment recorded",
      );
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/payments/:id",
  checkPermission("payment.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await billing.getPayment(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/dashboard/summary",
  checkPermission("dashboard.view"),
  async (_r, s, n) => {
    try {
      ok(s, await dashboard());
    } catch (e) {
      n(e);
    }
  },
);
api.get(
  "/audit-logs",
  checkPermission("audit.view"),
  validate(q, "query"),
  async (r, s, n) => {
    try {
      const query = r.query as any;
      const [rows, total] = await Promise.all([
        db.auditLog.findMany({
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: { createdAt: "desc" },
          include: { user: { select: { email: true, username: true, employee: { select: { id: true, name: true } } } } },
        }),
        db.auditLog.count(),
      ]);
      ok(s, rows, "OK", {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      });
    } catch (e) {
      n(e);
    }
  },
);
api.get('/audit-history/:resourceType/:resourceId', validate(auditHistoryParams, 'params'), validate(auditHistoryQuery, 'query'), async (req, res, next) => {
  try {
    const value = await auditRead.readAuditHistory(req.params.resourceType as any, req.params.resourceId as string, req.query as any, req.auth!);
    ok(res, value.data, 'OK', value.meta);
  } catch (error) { next(error); }
});
const bandwidthProfileRoutes = Router();
bandwidthProfileRoutes.get(
  "/",
  checkPermission("bandwidth_profile.view"),
  validate(q, "query"),
  async (r, s, n) => {
    try {
      const value = await bandwidthProfiles.list(r.query);
      ok(s, value.data, "OK", value.meta);
    } catch (e) {
      n(e);
    }
  },
);
bandwidthProfileRoutes.get(
  "/:id",
  checkPermission("bandwidth_profile.view"),
  validate(id, "params"),
  async (r, s, n) => {
    try {
      ok(s, await bandwidthProfiles.get(r.params.id as string));
    } catch (e) {
      n(e);
    }
  },
);
bandwidthProfileRoutes.post(
  "/",
  checkPermission("bandwidth_profile.create"),
  validate(bandwidthProfile),
  async (r, s, n) => {
    try {
      created(s, await bandwidthProfiles.create(r.body, meta(r)));
    } catch (e) {
      n(e);
    }
  },
);
bandwidthProfileRoutes.put(
  "/:id",
  checkPermission("bandwidth_profile.update"),
  validate(id, "params"),
  validate(bandwidthProfile.partial()),
  async (r, s, n) => {
    try {
      ok(
        s,
        await bandwidthProfiles.update(r.params.id as string, r.body, meta(r)),
      );
    } catch (e) {
      n(e);
    }
  },
);
api.use("/bandwidth-profiles", bandwidthProfileRoutes);

const employeeBody=z.object({name:z.string().min(2).max(191),phone:z.string().min(8).max(30),email:z.string().email(),roleCode:z.string().min(1).max(80),status:z.enum(['ACTIVE','INACTIVE']).optional(),permissions:z.array(z.string().min(1).max(120)).optional()}),employeeCreate=employeeBody.extend({password:z.string().min(1)}),employeePassword=z.object({password:z.string().min(1).max(500)});
const employeeRoutes=Router();
employeeRoutes.get('/',checkPermission('employee.view'),validate(q,'query'),async(req,res,next)=>{try{const value=await employees.list(req.query);ok(res,value.data,'OK',value.meta)}catch(error){next(error)}});
employeeRoutes.get('/roles',checkPermission('employee.view'),async(_req,res,next)=>{try{ok(res,await employees.roles())}catch(error){next(error)}});
employeeRoutes.get('/permissions',checkPermission('employee.view'),async(_req,res,next)=>{try{ok(res,await employees.permissions())}catch(error){next(error)}});
employeeRoutes.get('/:id',checkPermission('employee.view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await employees.get(req.params.id as string))}catch(error){next(error)}});
employeeRoutes.post('/',checkPermission('employee.create'),validate(employeeCreate),async(req,res,next)=>{try{created(res,await employees.create(req.body,meta(req)))}catch(error){next(error)}});
employeeRoutes.put('/:id',checkPermission('employee.update'),validate(id,'params'),validate(employeeBody.partial()),async(req,res,next)=>{try{ok(res,await employees.update(req.params.id as string,req.body,meta(req)))}catch(error){next(error)}});
employeeRoutes.post('/:id/reset-password',checkPermission('employee.update'),validate(id,'params'),validate(employeePassword),async(req,res,next)=>{try{await employees.resetPassword(req.params.id as string,req.body.password,meta(req));ok(res,null,'Password reset')}catch(error){next(error)}});
api.use('/employees',employeeRoutes);

const fieldTaskUpdate=z.object({status:z.enum(['IN_PROGRESS','RESOLVED']).optional(),note:z.string().trim().min(1).max(5000).optional()}).refine(value=>value.status!==undefined||value.note!==undefined,{message:'A task status or note is required'});
const ticketQuery=q.extend({category:z.string().optional(),priority:z.enum(['LOW','MEDIUM','HIGH','CRITICAL']).optional(),employeeId:z.string().cuid().optional()}),ticketCreate=z.object({customerId:z.string().cuid(),category:z.enum(['GANGGUAN','INSTALASI','PEMINDAHAN','QUALITY_CHECK']),priority:z.enum(['LOW','MEDIUM','HIGH','CRITICAL']).default('MEDIUM'),title:z.string().min(3).max(255),description:z.string().max(5000).optional()}),ticketStatus=z.object({status:z.enum(['ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED']),resolutionNote:z.string().trim().min(1).max(5000).optional()}),ticketAssign=z.object({userId:z.string().cuid()}),ticketNote=z.object({message:z.string().trim().min(1).max(5000)}),ticketDocument=z.object({fileName:z.string().min(1).max(255),mimeType:z.enum(['image/jpeg','image/png','image/webp','application/pdf']),contentBase64:z.string().min(4).max(7_000_000)}),ticketQualityReview=z.object({status:z.enum(['PASSED','FAILED']),notes:z.string().trim().max(5000).optional()});
api.get('/tickets',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.view'),validate(ticketQuery,'query'),async(req,res,next)=>{try{const value=await tickets.list(req.query);ok(res,value.data,'OK',value.meta)}catch(error){next(error)}});
api.post('/tickets',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.create'),validate(ticketCreate),async(req,res,next)=>{try{created(res,await tickets.create(req.body,meta(req)),'Ticket created')}catch(error){next(error)}});
api.get('/tickets/:id',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await tickets.get(req.params.id as string))}catch(error){next(error)}});
api.put('/tickets/:id/assign',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.update'),validate(id,'params'),validate(ticketAssign),async(req,res,next)=>{try{ok(res,await tickets.assign(req.params.id as string,req.body.userId,meta(req)))}catch(error){next(error)}});
api.put('/tickets/:id/status',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.update'),validate(id,'params'),validate(ticketStatus),async(req,res,next)=>{try{ok(res,await tickets.changeStatus(req.params.id as string,req.body.status,req.body.resolutionNote,meta(req)))}catch(error){next(error)}});
api.post('/tickets/:id/comments',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.update'),validate(id,'params'),validate(ticketNote),async(req,res,next)=>{try{created(res,await tickets.addComment(req.params.id as string,req.body.message,meta(req)),'Ticket note added')}catch(error){next(error)}});
const customerPortalQuery = z.object({ page:z.coerce.number().int().positive().default(1), limit:z.coerce.number().int().min(1).max(100).default(20), search:z.string().max(255).optional(), status:z.enum(['OPEN','ASSIGNED','IN_PROGRESS','PENDING','RESOLVED','CLOSED']).optional(), sortBy:z.enum(['createdAt','updatedAt','status','priority']).default('updatedAt'), sortOrder:z.enum(['asc','desc']).default('desc') });
api.get('/customer-portal/tickets',checkPermission('customer.portal_view'),validate(customerPortalQuery,'query'),async(req,res,next)=>{try{const value=await customerPortal.list(req.auth!.id,req.query);ok(res,value.data,'OK',value.meta)}catch(error){next(error)}});
api.get('/customer-portal/tickets/:id',checkPermission('customer.portal_view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await customerPortal.get(req.auth!.id,req.params.id as string))}catch(error){next(error)}});
api.get('/customer-portal/tickets/:id/documents/:documentId',checkPermission('customer.portal_view'),validate(z.object({id:z.string().cuid(),documentId:z.string().cuid()}),'params'),async(req,res,next)=>{try{await customerPortal.get(req.auth!.id,req.params.id as string);const file=await ticketDocuments.file(req.params.id as string,req.params.documentId as string);res.type(file.row.mimeType).setHeader('Content-Disposition',`attachment; filename="${file.row.fileName}"`).send(file.bytes)}catch(error){next(error)}});
api.get('/tickets/:id/documents',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await ticketDocuments.list(req.params.id as string))}catch(error){next(error)}});
api.post('/tickets/:id/documents',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.update'),validate(id,'params'),validate(ticketDocument),async(req,res,next)=>{try{created(res,await ticketDocuments.upload(req.params.id as string,req.auth!.id,req.body,meta(req)),'Documentation uploaded')}catch(error){next(error)}});
api.get('/tickets/:id/documents/:documentId',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.view'),validate(z.object({id:z.string().cuid(),documentId:z.string().cuid()}),'params'),async(req,res,next)=>{try{const file=await ticketDocuments.file(req.params.id as string,req.params.documentId as string);res.type(file.row.mimeType).setHeader('Content-Disposition',`attachment; filename="${file.row.fileName}"`).send(file.bytes)}catch(error){next(error)}});
api.get('/tickets/:id/quality-check',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await ticketQuality.get(req.params.id as string))}catch(error){next(error)}});
api.put('/tickets/:id/quality-check',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.quality_review'),validate(id,'params'),validate(ticketQualityReview),async(req,res,next)=>{try{ok(res,await ticketQuality.review(req.params.id as string,req.auth!.id,req.body,meta(req)))}catch(error){next(error)}});
api.get('/customers/:id/history',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('customer.view'),validate(id,'params'),validate(z.object({page:z.coerce.number().int().positive().default(1),limit:z.coerce.number().int().min(1).max(100).default(20)}),'query'),async(req,res,next)=>{try{const value=await tickets.customerHistory(req.params.id as string,req.query as any);ok(res,value.data,'OK',value.meta)}catch(error){next(error)}});
const installationPlanCreate=z.object({customerId:z.string().cuid(),odpId:z.string().cuid(),technicianUserId:z.string().cuid().optional(),scheduledAt:z.string().datetime().optional(),notes:z.string().trim().max(5000).optional()});
api.get('/installation-plans',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('customer.view'),async(_req,res,next)=>{try{ok(res,await installationPlanning.list())}catch(error){next(error)}});
api.get('/installation-plans/candidates',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('customer.view'),async(_req,res,next)=>{try{ok(res,await installationPlanning.candidates())}catch(error){next(error)}});
api.post('/installation-plans',authorize('SUPER_ADMIN','ADMIN','OPERATOR'),checkPermission('ticket.create'),validate(installationPlanCreate),async(req,res,next)=>{try{created(res,await installationPlanning.create(req.body,meta(req)),'Installation plan created')}catch(error){next(error)}});
api.get('/field-customers',authorize('TEKNISI'),checkPermission('ticket.view'),validate(q,'query'),async(req,res,next)=>{try{const value=await customers.list(req.query);ok(res,value.data,'OK',value.meta)}catch(error){next(error)}});
api.post('/field-customers',authorize('TEKNISI'),checkPermission('ticket.update'),validate(customer),async(req,res,next)=>{try{created(res,await customers.create(req.body,meta(req)),'Customer created')}catch(error){next(error)}});
api.put('/field-customers/:id',authorize('TEKNISI'),checkPermission('ticket.update'),validate(id,'params'),validate(customer.partial()),async(req,res,next)=>{try{ok(res,await customers.update(req.params.id as string,req.body,meta(req)))}catch(error){next(error)}});
const fieldAccess=(req:any)=>({network:req.auth?.permissions.includes('*')||req.auth?.permissions.includes('network.view'),pppoe:req.auth?.permissions.includes('*')||req.auth?.permissions.includes('pppoe.view')});
api.get('/field-tasks',checkPermission('ticket.view'),validate(z.object({page:z.coerce.number().int().positive().default(1),limit:z.coerce.number().int().min(1).max(100).default(20),search:z.string().max(255).optional(),status:z.enum(['OPEN','ASSIGNED','IN_PROGRESS','PENDING','RESOLVED','CLOSED']).optional(),sortOrder:z.enum(['asc','desc']).default('desc')}),'query'),async(req,res,next)=>{try{const value=await fieldTasks.list(req.auth!.id,fieldAccess(req),req.query as any);ok(res,value.data,'OK',value.meta)}catch(error){next(error)}});
api.get('/field-tasks/:id',checkPermission('ticket.view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await fieldTasks.get(req.params.id as string,req.auth!.id,fieldAccess(req)))}catch(error){next(error)}});
api.put('/field-tasks/:id',checkPermission('ticket.update'),validate(id,'params'),validate(fieldTaskUpdate),async(req,res,next)=>{try{ok(res,await fieldTasks.update(req.params.id as string,req.auth!.id,req.body,fieldAccess(req),meta(req)))}catch(error){next(error)}});
api.get('/field-tasks/:id/documents',checkPermission('ticket.view'),validate(id,'params'),async(req,res,next)=>{try{ok(res,await fieldTasks.listDocuments(req.params.id as string,req.auth!.id))}catch(error){next(error)}});
api.post('/field-tasks/:id/documents',checkPermission('ticket.update'),validate(id,'params'),validate(ticketDocument),async(req,res,next)=>{try{created(res,await fieldTasks.uploadDocument(req.params.id as string,req.auth!.id,req.body,meta(req)),'Documentation uploaded')}catch(error){next(error)}});
