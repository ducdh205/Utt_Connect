#!/bin/bash
# Tạo hai DB và bật extension. Chạy một lần khi volume còn trống.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<-SQL
  CREATE DATABASE uttconnect_test;
SQL
for db in uttconnect uttconnect_test; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" <<-SQL
    CREATE EXTENSION IF NOT EXISTS vector;
    CREATE EXTENSION IF NOT EXISTS unaccent;
SQL
done
