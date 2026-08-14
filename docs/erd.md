# ERD — relational domains

The Prisma schema is the authoritative physical schema. This ERD intentionally groups the complete model by bounded domain so it remains readable.

```mermaid
erDiagram
  USER ||--o{ SESSION : owns
  USER }o--o{ ROLE : has
  ROLE }o--o{ PERMISSION : grants
  USER ||--o{ AUDIT_LOG : creates
  CUSTOMER ||--o{ CUSTOMER_PACKAGE : subscribes
  PACKAGE ||--o{ CUSTOMER_PACKAGE : selected
  CUSTOMER ||--o{ CUSTOMER_DEVICE : uses
  CUSTOMER ||--o{ INVOICE : billed
  INVOICE ||--|{ INVOICE_ITEM : contains
  INVOICE ||--o{ PAYMENT : settled_by
  PAYMENT_METHOD ||--o{ PAYMENT : classifies
  PAYMENT_GATEWAY ||--o{ PAYMENT : processes
  CUSTOMER ||--o{ TICKET : reports
  TICKET ||--o{ TICKET_COMMENT : records
  TICKET }o--o{ USER : assigned_to
  MIKROTIK ||--o{ CUSTOMER_DEVICE : serves
  OLT ||--o{ CUSTOMER_DEVICE : provisions
  NETWORK_NODE ||--o{ NETWORK_CONNECTION : source
  NETWORK_NODE ||--o{ NETWORK_CONNECTION : destination
  IP_POOL ||--o{ IP_ADDRESS : contains
  CUSTOMER ||--o{ IP_ADDRESS : assigned
  INVENTORY_CATEGORY ||--o{ INVENTORY_ITEM : groups
  WAREHOUSE ||--o{ INVENTORY_ITEM : stores
  INVENTORY_ITEM ||--o{ INVENTORY_TRANSACTION : moves
  EMPLOYEE ||--o{ ATTENDANCE : records
  COLLECTOR }o--o{ CUSTOMER : collects
  AGENT ||--o{ AGENT_TRANSACTION : records
```

## Entity coverage

| Domain | Tables |
|---|---|
| Identity & access | users, roles, permissions, user_roles, role_permissions, sessions, login_histories, audit_logs |
| Customer & catalog | customers, customer_packages, packages, addons, customer_addons, customer_devices, discounts |
| Billing & payment | invoices, invoice_items, payments (including manual reference and notes), payment_methods, payment_gateways, webhook_events, receivables |
| Network | mikrotiks, olts, acs_devices, network_nodes, network_connections, ip_pools, ip_addresses |
| Support & workforce | tickets, ticket_assignments, ticket_comments, employees, attendance, collectors, collector_customers, agents, agent_transactions |
| Inventory & finance | inventory_categories, warehouses, suppliers, inventory_items, inventory_transactions, income, expenses, debts |
| Platform | notifications, notification_templates, integration_configs, system_settings |

All monetary fields use `Decimal(14,2)`. IDs are application-generated CUIDs, timestamps use UTC, foreign-key relations are defined in Prisma, and hot lookup columns have explicit indexes. Historical customer records use `deleted_at` rather than destructive deletion.
