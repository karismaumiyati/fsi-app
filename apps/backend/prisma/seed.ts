import dotenv from "dotenv";
import { resolve } from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

dotenv.config();
dotenv.config({ path: resolve(process.cwd(), "../../.env") });

const prisma = new PrismaClient();
const roles = ["SUPER_ADMIN", "ADMIN", "OPERATOR", "FINANCE", "TEKNISI", "CUSTOMER"];
const modules = ["dashboard", "customer", "package", "invoice", "payment", "income", "expense", "network", "pppoe", "bandwidth_profile", "genieacs", "olt", "server", "odc", "odp", "join_closure", "topology_mapping", "employee", "ticket", "report"];
const actions = ["view", "create", "update", "delete", "export"];

async function ensurePermissions() {
  const permissions = [
    ...modules.flatMap((module) => actions.map((action) => ({ code: `${module}.${action}`, module, action }))),
    { code: "audit.view", module: "audit", action: "view" },
    { code: "network.test_connection", module: "network", action: "test_connection" },
    { code: "customer.payment", module: "customer", action: "payment" },
    { code: "customer.package_update", module: "customer", action: "package_update" },
    { code: "customer.password_update", module: "customer", action: "password_update" },
    { code: "customer.traffic_view", module: "customer", action: "traffic_view" },
    { code: "ticket.quality_review", module: "ticket", action: "quality_review" },
  ];

  for (const permission of permissions) {
    await prisma.permission.upsert({ where: { code: permission.code }, update: {}, create: permission });
  }

  const allPermissions = await prisma.permission.findMany();
  const allByCode = new Map(allPermissions.map((permission) => [permission.code, permission]));
  for (const code of roles) {
    const role = await prisma.role.upsert({ where: { code }, update: { name: code }, create: { code, name: code } });
    const rolePermissionCodes = code === "SUPER_ADMIN"
      ? allPermissions.map((permission) => permission.code)
      : code === "TEKNISI"
        ? ["ticket.view", "ticket.update", "customer.view", "network.view", "pppoe.view", "odc.view", "odp.view", "topology_mapping.view"]
        : [];

    for (const permissionCode of rolePermissionCodes) {
      const permission = allByCode.get(permissionCode);
      if (!permission) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
}

async function userWithRole(input: { email: string; username: string; password: string; roleCode: string }) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: input.roleCode } });
  const user = await prisma.user.upsert({
    where: { email: input.email },
    update: { username: input.username, status: "ACTIVE", customPermissionsEnabled: false },
    create: { email: input.email, username: input.username, passwordHash: await bcrypt.hash(input.password, 12), status: "ACTIVE" },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });
  return user;
}

async function main() {
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password || password.length < 12) throw new Error("SEED_ADMIN_PASSWORD must be set and be at least 12 characters");

  await ensurePermissions();

  const admin = await userWithRole({ email: process.env.SEED_ADMIN_EMAIL || "admin@example.test", username: "superadmin", password, roleCode: "SUPER_ADMIN" });
  const technicianUser = await userWithRole({ email: "teknisi.demo@example.test", username: "teknisi.demo", password, roleCode: "TEKNISI" });

  await prisma.employee.upsert({
    where: { code: "EMP-ADM-001" },
    update: { userId: admin.id, name: "Nabila Rahma", phone: "081200000001", position: "Operations Lead", status: "ACTIVE" },
    create: { code: "EMP-ADM-001", userId: admin.id, name: "Nabila Rahma", phone: "081200000001", email: "nabila.demo@example.test", position: "Operations Lead", status: "ACTIVE" },
  });
  await prisma.employee.upsert({
    where: { code: "EMP-TEK-001" },
    update: { userId: technicianUser.id, name: "Raka Wijaya", phone: "081200000002", position: "Field Technician", status: "ACTIVE" },
    create: { code: "EMP-TEK-001", userId: technicianUser.id, name: "Raka Wijaya", phone: "081200000002", email: "raka.demo@example.test", position: "Field Technician", status: "ACTIVE" },
  });

  const cashMethod = await prisma.paymentMethod.upsert({ where: { code: "CASH" }, update: { name: "Cash", isActive: true }, create: { code: "CASH", name: "Cash", isActive: true } });
  await prisma.paymentMethod.upsert({ where: { code: "BANK_TRANSFER" }, update: { name: "Bank Transfer", isActive: true }, create: { code: "BANK_TRANSFER", name: "Bank Transfer", isActive: true } });

  const profile = await prisma.bandwidthProfile.upsert({
    where: { name: "Home 50 Mbps" },
    update: { downloadMbps: 50, uploadMbps: 20, status: "ONLINE" },
    create: { name: "Home 50 Mbps", downloadMbps: 50, uploadMbps: 20, status: "ONLINE" },
  });
  const pkg = await prisma.package.upsert({
    where: { name: "Fiber Home 50" },
    update: { bandwidthProfileId: profile.id, downloadMbps: 50, uploadMbps: 20, price: "250000.00", billingCycle: "MONTHLY", isActive: true },
    create: { name: "Fiber Home 50", bandwidthProfileId: profile.id, downloadMbps: 50, uploadMbps: 20, price: "250000.00", billingCycle: "MONTHLY", description: "Demo residential fiber package", isActive: true },
  });

  const customer = await prisma.customer.upsert({
    where: { code: "FSI-000001" },
    update: { name: "Andi Pratama", phone: "081234560001", address: "Jl. Merdeka No. 10, Jakarta", status: "ACTIVE", billingDay: 10, installationDate: new Date("2026-08-01T00:00:00.000Z") },
    create: { code: "FSI-000001", name: "Andi Pratama", phone: "081234560001", email: "andi.demo@example.test", address: "Jl. Merdeka No. 10, Jakarta", latitude: "-6.2000000", longitude: "106.8166667", status: "ACTIVE", billingDay: 10, installationDate: new Date("2026-08-01T00:00:00.000Z") },
  });
  const plannedCustomer = await prisma.customer.upsert({
    where: { code: "FSI-000002" },
    update: { name: "Siti Lestari", phone: "081234560002", address: "Jl. Fiber Raya No. 8, Jakarta", status: "PLANNED", billingDay: 15 },
    create: { code: "FSI-000002", name: "Siti Lestari", phone: "081234560002", email: "siti.demo@example.test", address: "Jl. Fiber Raya No. 8, Jakarta", latitude: "-6.2100000", longitude: "106.8200000", status: "PLANNED", billingDay: 15 },
  });

  await prisma.customerPackage.upsert({ where: { id: "demo-subscription-active" }, update: { customerId: customer.id, packageId: pkg.id, price: "250000.00", isActive: true }, create: { id: "demo-subscription-active", customerId: customer.id, packageId: pkg.id, price: "250000.00", isActive: true } });
  await prisma.customerPackage.upsert({ where: { id: "demo-subscription-planned" }, update: { customerId: plannedCustomer.id, packageId: pkg.id, price: "250000.00", isActive: true }, create: { id: "demo-subscription-planned", customerId: plannedCustomer.id, packageId: pkg.id, price: "250000.00", isActive: true } });

  const mikrotikNode = await prisma.networkNode.upsert({ where: { code: "RTR-DEMO-01" }, update: { name: "Router Demo 01", type: "MIKROTIK", status: "UNKNOWN", capacityPorts: 0 }, create: { code: "RTR-DEMO-01", name: "Router Demo 01", type: "MIKROTIK", status: "UNKNOWN", address: "Demo POP", capacityPorts: 0 } });
  const olt = await prisma.olt.upsert({ where: { name: "OLT Demo 01" }, update: { vendor: "FiberHome", ipAddress: "10.10.10.2", status: "ONLINE", mikrotikNetworkId: mikrotikNode.id }, create: { name: "OLT Demo 01", vendor: "FiberHome", model: "AN5516", ipAddress: "10.10.10.2", ipMode: "GLOBAL_PUBLIC", technology: "GPON", status: "ONLINE", mikrotikNetworkId: mikrotikNode.id } });
  const odc = await prisma.networkNode.upsert({ where: { code: "ODC-DMO-01" }, update: { name: "ODC Demo 01", type: "ODC", oltId: olt.id, status: "ONLINE", capacityPorts: 8 }, create: { code: "ODC-DMO-01", name: "ODC Demo 01", type: "ODC", oltId: olt.id, status: "ONLINE", address: "Jl. Merdeka Area", capacityPorts: 8, latitude: "-6.2010000", longitude: "106.8170000" } });
  const odp = await prisma.networkNode.upsert({ where: { code: "ODP-DMO-01-01" }, update: { name: "ODP Demo 01/01", type: "ODP", odcId: odc.id, status: "ONLINE", capacityPorts: 8 }, create: { code: "ODP-DMO-01-01", name: "ODP Demo 01/01", type: "ODP", odcId: odc.id, status: "ONLINE", address: "Jl. Merdeka No. 10", capacityPorts: 8, latitude: "-6.2005000", longitude: "106.8169000" } });

  await prisma.topologyMapping.upsert({ where: { sourcePointType_sourcePointId_destinationPointType_destinationPointId: { sourcePointType: "OLT", sourcePointId: olt.id, destinationPointType: "ODC", destinationPointId: odc.id } }, update: { connectionType: "FEEDER", notes: "Seeded demo feeder link" }, create: { sourcePointType: "OLT", sourcePointId: olt.id, destinationPointType: "ODC", destinationPointId: odc.id, connectionType: "FEEDER", notes: "Seeded demo feeder link" } });
  await prisma.topologyMapping.upsert({ where: { sourcePointType_sourcePointId_destinationPointType_destinationPointId: { sourcePointType: "ODC", sourcePointId: odc.id, destinationPointType: "ODP", destinationPointId: odp.id } }, update: { connectionType: "DISTRIBUTION", notes: "Seeded demo distribution link" }, create: { sourcePointType: "ODC", sourcePointId: odc.id, destinationPointType: "ODP", destinationPointId: odp.id, connectionType: "DISTRIBUTION", notes: "Seeded demo distribution link" } });

  await prisma.pppoeAccount.upsert({ where: { username: "andi.pratama" }, update: { customerId: customer.id, networkId: mikrotikNode.id, packageId: pkg.id, status: "OFFLINE" }, create: { username: "andi.pratama", encryptedPassword: "seeded-demo-password-placeholder", customerId: customer.id, networkId: mikrotikNode.id, packageId: pkg.id, status: "OFFLINE" } });

  const invoice = await prisma.invoice.upsert({
    where: { number: "INV-2026-000001" },
    update: { customerId: customer.id, subtotal: "250000.00", total: "250000.00", status: "PAID", paidAt: new Date("2026-09-05T00:00:00.000Z") },
    create: { number: "INV-2026-000001", customerId: customer.id, periodStart: new Date("2026-09-01T00:00:00.000Z"), periodEnd: new Date("2026-09-30T23:59:59.000Z"), dueDate: new Date("2026-09-10T00:00:00.000Z"), subtotal: "250000.00", total: "250000.00", status: "PAID", paidAt: new Date("2026-09-05T00:00:00.000Z") },
  });
  await prisma.invoiceItem.upsert({ where: { id: "demo-invoice-item-001" }, update: { invoiceId: invoice.id, description: "Fiber Home 50 - September 2026", quantity: 1, unitPrice: "250000.00", amount: "250000.00" }, create: { id: "demo-invoice-item-001", invoiceId: invoice.id, description: "Fiber Home 50 - September 2026", quantity: 1, unitPrice: "250000.00", amount: "250000.00" } });
  await prisma.payment.upsert({ where: { externalId: "DEMO-PAY-000001" }, update: { invoiceId: invoice.id, methodId: cashMethod.id, amount: "250000.00", status: "VERIFIED", paidAt: new Date("2026-09-05T00:00:00.000Z"), verifiedAt: new Date("2026-09-05T00:00:00.000Z") }, create: { externalId: "DEMO-PAY-000001", invoiceId: invoice.id, methodId: cashMethod.id, amount: "250000.00", status: "VERIFIED", paidAt: new Date("2026-09-05T00:00:00.000Z"), verifiedAt: new Date("2026-09-05T00:00:00.000Z"), notes: "Seeded demo payment" } });

  const installationTicket = await prisma.ticket.upsert({ where: { number: "TKT-2026-000001" }, update: { customerId: plannedCustomer.id, category: "INSTALASI", subject: "Installation planning - ODP Demo 01/01", status: "ASSIGNED", priority: "MEDIUM" }, create: { number: "TKT-2026-000001", customerId: plannedCustomer.id, category: "INSTALASI", subject: "Installation planning - ODP Demo 01/01", description: "Install new customer from ODP Demo 01/01.", status: "ASSIGNED", priority: "MEDIUM" } });
  await prisma.ticketAssignment.upsert({ where: { ticketId_userId: { ticketId: installationTicket.id, userId: technicianUser.id } }, update: {}, create: { ticketId: installationTicket.id, userId: technicianUser.id } });
  await prisma.installationPlan.upsert({ where: { ticketId: installationTicket.id }, update: { customerId: plannedCustomer.id, odpId: odp.id, odcId: odc.id, technicianUserId: technicianUser.id, scheduledAt: new Date("2026-09-12T02:00:00.000Z") }, create: { customerId: plannedCustomer.id, odpId: odp.id, odcId: odc.id, technicianUserId: technicianUser.id, ticketId: installationTicket.id, scheduledAt: new Date("2026-09-12T02:00:00.000Z"), notes: "Seeded demo installation plan" } });
  await prisma.ticket.upsert({ where: { number: "TKT-2026-000002" }, update: { customerId: customer.id, category: "GANGGUAN", subject: "Intermittent connection", status: "OPEN", priority: "HIGH" }, create: { number: "TKT-2026-000002", customerId: customer.id, category: "GANGGUAN", subject: "Intermittent connection", description: "Customer reports unstable connection during peak hour.", status: "OPEN", priority: "HIGH" } });

  await prisma.auditLog.create({ data: { userId: admin.id, module: "seed", action: "DEMO_DATA_READY", recordId: customer.id, newValue: { customers: 2, invoices: 1, payments: 1, tickets: 2, topology: "OLT-ODC-ODP" } } });

  console.log(`Seeded demo admin: ${admin.email}`);
  console.log(`Seeded demo technician: ${technicianUser.email}`);
}

main().finally(() => prisma.$disconnect());
