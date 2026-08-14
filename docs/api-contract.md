# API contract baseline — `/api/v1`

## Conventions

- JSON request/response; ISO-8601 UTC timestamps; CUID string identifiers.
- Successful response: `{ "success": true, "data": ..., "meta": { ... }, "requestId": "...", "timestamp": "..." }`.
- Failed response: `{ "success": false, "message": "Validation failed", "errors": [{ "field": "email", "message": "Invalid email" }], "requestId": "...", "timestamp": "..." }`.
- Collections accept `page`, `limit`, `search`, `sortBy`, `sortOrder`, and documented domain filters. Default limit is 20, maximum is 100.
- Mutation endpoints require authentication, a matching permission, Zod validation, and audit logging. Payment webhook endpoints additionally validate provider signatures and idempotency.

## Core endpoint matrix

| Resource | Endpoints | Permission |
|---|---|---|
| Auth | `POST /auth/login`, `/logout`, `/refresh`, `/forgot-password`, `/reset-password`; `PATCH /auth/password`; `GET /auth/sessions`; `DELETE /auth/sessions/:id` | public/current session |
| Dashboard | `GET /dashboard/summary`, `GET /dashboard/charts` | `dashboard.view` |
| Customers | `GET,POST /customers`; `GET,PUT,DELETE /customers/:id`; `GET /customers/:id/{invoices,payments,tickets,devices}`; `POST /customers/{import,export}` | `customer.*` |
| Packages | `GET,POST /packages`; `GET,PUT,DELETE /packages/:id` | `package.*` |
| Invoices | `GET,POST /invoices`; `GET,PUT /invoices/:id`; `POST /invoices/:id/{send,cancel}` | `billing.*` |
| Payments | `GET,POST /payments`; `GET /payments/:id`; `POST /payments/:id/verify`; `POST /webhooks/{xendit,midtrans}` | `payment.*` / signature |
| Finance | `GET,POST /income`, `/expenses`; `GET /receivables`, `/debts` | `finance.*` |
| RBAC | `GET,POST /roles`; `PUT,DELETE /roles/:id`; `GET /permissions` | `system.roles.*` |
| Audit | `GET /audit-logs` | `system.audit.view` |
| Health | `GET /health/live`, `GET /health/ready` | internal/public policy |

## Phase-gated endpoint namespaces

Phase 2 adds `/mikrotiks`, `/tickets`, `/integrations/whatsapp`, `/integrations/telegram`, `/billing/jobs`. Phase 3 adds `/olts`, `/acs-devices`, `/network-nodes`, `/network-connections`, `/monitoring`. Phase 4 adds `/psb`, `/inventory`, `/collectors`, `/agents`, `/employees`, `/attendance`, `/ip-pools`, `/burst-calculator`. Phase 5 adds `/customer/*`, `/notifications`, `/reports`, and payment-provider administration.

## Contract ownership

`packages/api-contract` will hold TypeScript request/response DTOs and endpoint definitions shared by the API client and frontend. `packages/shared-types` holds domain-safe types only; it must never include secrets, encrypted credentials, or password fields.
