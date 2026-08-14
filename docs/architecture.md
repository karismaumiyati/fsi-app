# Architecture baseline

This repository defines the architecture before feature implementation. Phase 1 is the only implementation scope after this baseline is approved.

## System context

```mermaid
flowchart TB
  browser["Staff & Customer Browser"] --> nginx["Nginx / TLS / rate boundary"]
  nginx --> web["React + Vite frontend"]
  nginx --> api["Express REST API /api/v1"]
  api --> mysql[("MariaDB: single source of truth")]
  api --> redis[("Redis")]
  api --> queue["BullMQ queues"]
  worker["Worker"] --> queue
  worker --> mysql
  api --> integrations["Adapter interfaces"]
  worker --> integrations
  integrations --> mikrotik["MikroTik"]
  integrations --> olt["OLT vendors"]
  integrations --> acs["GenieACS"]
  integrations --> pay["Xendit / Midtrans"]
  integrations --> notify["WhatsApp / Telegram / SMTP"]
```

## Runtime boundaries

| Component | Responsibility | May access |
|---|---|---|
| Frontend | UI, form validation, authenticated API calls | API only |
| API | REST transport, auth, RBAC, validation, orchestration | services and queues |
| Service | business workflows and transactions | repositories, adapters, queues |
| Repository | Prisma queries only | MariaDB |
| Worker | asynchronous jobs | services, adapters, MariaDB, Redis |
| Integration adapter | provider-specific communication | provider API/device only |

Business logic never lives in routes/controllers. The browser never accesses MariaDB or network devices. External credentials are encrypted at rest; plaintext is exposed only to the adapter at call time.

## Authentication architecture

1. `POST /auth/login` rate-limits by IP and account identity, verifies Argon2/bcrypt hash, records a login history, then creates a database-backed session.
2. A short-lived signed access JWT and a rotated refresh token are issued. The refresh token is stored only as a hash in `sessions`; the client receives it in a `Secure`, `HttpOnly`, `SameSite` cookie in production.
3. `authenticate` validates the access token and session state. `authorize` loads effective roles/permissions. `checkPermission("resource.action")` gates individual endpoints.
4. Logout revokes the current session. Password reset/change revokes all or selected active sessions. Failed-login counters and temporary locks prevent credential stuffing.

## RBAC architecture

Roles are assignments; permissions are the enforcement primitive. Seeded roles are `SUPER_ADMIN`, `ADMIN`, `OPERATOR`, `TEKNISI`, `COLLECTOR`, `FINANCE`, `AGENT`, and `CUSTOMER`.

Permission format is `module.action`, for example `customer.view`, `billing.approve`, `mikrotik.execute`, `ticket.assign`. Actions are `view`, `create`, `update`, `delete`, `export`, `import`, `approve`, and `execute`. `SUPER_ADMIN` is granted all seeded permissions deliberately through `role_permissions`, not by bypassing middleware. Every sensitive mutation is appended to `audit_logs` with request ID, actor, IP, before/after snapshots, and record identity.

## Integration architecture

Each provider implements a module-local interface. Examples: `PaymentGatewayAdapter`, `MikrotikAdapter`, `OltAdapter`, `GenieAcsAdapter`, and `NotificationChannelAdapter`. Services depend on interfaces, not vendors. Test environments bind mock adapters. Provider callbacks enter dedicated webhook routes, validate signatures, atomically insert a unique `(provider, eventId)` record, and only then dispatch processing. This provides webhook idempotency.

## Billing and isolation transaction boundary

Invoice payment verification executes in a MariaDB transaction: lock payment/invoice, transition only valid states, update receivable/invoice, write audit log, and enqueue activation/notification after commit. The worker performs MikroTik isolation/activation through its adapter and records the result; retryable failure never falsely changes the provider outcome.

## Production topology

Nginx terminates TLS, redirects HTTP to HTTPS, serves frontend assets, and proxies `/api` to the API container. API and worker are separate processes. MariaDB and Redis are private Docker-network services; only Nginx exposes public ports. Daily backups are written outside the database volume and copied to off-host storage. Health endpoints are internal and deployment verifies them after release.

