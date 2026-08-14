# Implementation progress

## Phase 2.2 — MikroTik Connection foundation

- Completed: per-Network MikroTik connection settings use encrypted IntegrationConfig records, safe API projections, a connector interface, dedicated RBAC for connection testing, and sanitized audit actions.
- Completed: Demo Mode persists only non-secret connection metadata and simulates a successful connection test without contacting any device.
- Blocked: MySQL-backed encryption, RBAC, audit, and TCP connector verification remain unavailable until the existing database blocker is resolved.

## Phase 2.1 — Network Management foundation

- Completed: added a NetworkNode CRUD resource using the established repository, validation, `network.*` permission checks, and CREATE/UPDATE/DELETE audit records.
- Completed: added persistent demo Network CRUD, list, detail, confirmation, validation, and toast flows. The page intentionally only prepares node records for future MikroTik configuration; it makes no live integration call.
- Blocked: MySQL-backed Network API verification remains unavailable until the existing database blocker is resolved.

## Phase 1B.3 — Finance and dashboard connection

- Completed: income and expense CRUD now validates positive amounts, uses API mode or the persisted demo repository correctly, keeps confirmation/toast feedback, and invalidates dashboard data after every mutation.
- Completed: backend finance mutations already use Prisma `Decimal` input validation and audit records; demo finance CRUD is covered by repository tests.
- Blocked: MySQL-backed finance API integration remains unavailable with the existing database blocker.

## Phase 1B.2 — Manual payment lifecycle

- Completed: exact full-payment validation, payable-state checks, active payment-method validation, payment-date validation, and safe notes validation are centralized and unit-tested.
- Completed: manual payment atomically claims a payable invoice, creates a verified payment, transitions the invoice to `PAID`, and records `CREATE_PAYMENT` audit metadata.
- Completed: payment list filters, default outstanding payment amount, payment detail route, and the demo payment form load local methods, persist successful payments, and reject partial, excess, paid, and cancelled invoice attempts.
- Blocked: MySQL integration tests are still required to verify concurrent payment claims and the outstanding Phase 1B.1 invoice migration.
- Next: run the database-required migration and payment concurrency tests when MySQL is available.

## Phase 1B.1 — Invoice lifecycle

- Completed: invoice calculation and lifecycle rules are centralized and unit-tested; creation is transactional, starts as `PENDING`, blocks inactive customers and duplicate customer periods, and uses a date-scoped backend sequence.
- Completed: cancellation is transactional, transition-validated, RBAC-protected, and recorded as `CANCEL_INVOICE`; creation emits `CREATE_INVOICE`.
- Completed: demo invoices validate duplicate periods, persist locally, support search/status/customer/date filters, and enforce cancellation rules.
- In progress: database migration application and database integration tests require MySQL.
- Important decision: the non-destructive migration adds an invoice-period unique key and `invoice_sequences`; it must be applied only after resolving any existing duplicate periods.
- Next: Phase 1B.2 only after a MySQL-backed invoice integration test verifies the migration and concurrent sequence behavior.
