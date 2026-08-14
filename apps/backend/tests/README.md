# Database-required API tests

Set `NODE_ENV=test` and `DATABASE_URL_TEST` to an explicitly named test database. The intended runner migrates that database, seeds minimal RBAC fixtures, runs API/transaction tests, then resets only that same test database. These tests intentionally skip when `DATABASE_URL_TEST` is absent; they do not simulate database transactions.
