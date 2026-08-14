# Implementation roadmap

## Phase 0 — COMPLETE

Monorepo layout, database model, API conventions, Compose development environment, auth/RBAC design, ERD, and delivery roadmap.

## Phase 1 — IN PROGRESS

Project bootstrapping; Prisma migration/seed; authentication and sessions; RBAC middleware; audit/request logging; dashboard; customer/package CRUD; invoice/manual-payment workflow; income and expense. Exit gate: migrations, unit/integration/API tests, Docker boot, and browser/API verification all pass.

## Phase 2 — billing automation & support

BullMQ billing/overdue/isolation/activation jobs; MikroTik adapter and mock; WhatsApp/Telegram adapters; ticket workflow. Exit gate: idempotent payment verification, mocked MikroTik isolation/reactivation, and notification retries tested.

## Phase 3 — network operations

OLT and GenieACS adapters; remote device; monitoring and alerts; network nodes/connections; map topology. Exit gate: vendor mock contracts, offline impact detection, and topology persistence tested.

## Phase 4 — field and inventory operations

PSB planning, inventory/stock movements, collectors, agents, employee/attendance, IPAM, burst calculator. Exit gate: stock transaction integrity and role-specific workflows tested.

## Phase 5 — customer-facing & reporting

Xendit/Midtrans production adapters, customer API, centralized notifications, reporting/export. Exit gate: signed webhook idempotency and customer data isolation tested.

## Phase 6 — production hardening

Security review, performance profiling, backup/restore scripts, Nginx/TLS deployment, monitoring, GitHub Actions, disaster-recovery runbook, and full test suite. Exit gate: staged VPS deployment and restore drill complete.
