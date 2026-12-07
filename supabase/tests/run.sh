#!/bin/sh
# Runs the migrations and tests on a local Postgres in a fresh database.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh supabase/tests/run.sh
set -e
cd "$(dirname "$0")/../.."
DB=gymtracker_test
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
for f in supabase/tests/00_stub_supabase.sql supabase/migrations/0*.sql supabase/tests/10_tests.sql; do
  psql -q -v ON_ERROR_STOP=1 -d $DB -f "$f" > /tmp/gymtracker-test.out 2>&1 || { echo "FAILED in $f"; tail -5 /tmp/gymtracker-test.out; exit 1; }
done
grep -h 'ALL TESTS PASSED' /tmp/gymtracker-test.out
