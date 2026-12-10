CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

SELECT 'CREATE DATABASE philpzo_commerce_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'philpzo_commerce_test')\gexec

\connect philpzo_commerce_test
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
