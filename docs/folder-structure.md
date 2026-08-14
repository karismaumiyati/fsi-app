# Folder structure

```text
isp-management/
├── apps/
│   ├── frontend/src/
│   │   ├── app/{router,providers,store}
│   │   ├── components/{ui,layout,table,form,modal,map}
│   │   ├── features/{auth,dashboard,customers,packages,billing,payments,mikrotik,olt,genieacs,remote-device,topology,tickets,psb,inventory,finance,employees,attendance,collectors,agents,ip-management,notifications,integrations,reports,settings}
│   │   ├── services/api
│   │   ├── hooks  types  utils  constants
│   │   └── main.tsx
│   └── backend/
│       ├── prisma/{schema.prisma,migrations,seed.ts}
│       ├── src/{config,routes,controllers,services,repositories,models,schemas,middlewares,queues,events,utils,types,constants}
│       ├── src/integrations/{mikrotik,genieacs,olt,xendit,midtrans,whatsapp,telegram}
│       ├── src/jobs/{billing,notifications,network,backup}
│       ├── src/{app.ts,server.ts,worker.ts}
│       └── tests/
├── packages/{api-contract,shared-types,shared-utils}
├── infrastructure/{docker,nginx,scripts}
└── docs/
```

Each complex frontend feature follows `pages`, `components`, `hooks`, `api`, `schemas`, and `types`. Each backend module follows route → controller → service → repository → Prisma; integration adapters are only called from services/jobs.

