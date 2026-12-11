-- PostgreSQL can't use a new enum value in the transaction that adds it, so it has its own migration.
ALTER TYPE "CashMovementType" ADD VALUE IF NOT EXISTS 'SITE_COST';
