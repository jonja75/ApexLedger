#!/usr/bin/env bash
# Validates the migration + RLS policies against a plain local Postgres (no Supabase CLI needed).
# Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
DB=apexledger_test_$$
psql -v ON_ERROR_STOP=1 -q -c "create database $DB"
trap 'psql -q -c "drop database if exists $DB" >/dev/null; psql -q -c "drop role if exists anon, authenticated, service_role" >/dev/null 2>&1 || true' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f supabase_stubs.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f ../migrations/20261127000000_init.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f grants.sql
out=$(psql -v ON_ERROR_STOP=1 -d "$DB" -f ledger_rls_test.sql 2>&1)
echo "$out"
if echo "$out" | grep -q SHOULD_HAVE_FAILED; then echo "FAIL"; exit 1; fi
echo "ALL DB CHECKS PASSED"
