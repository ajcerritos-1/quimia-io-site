/**
 * Prisma error classification, kept here (not in a caller module) because
 * only `src/shared/db` may import the generated Prisma client directly
 * (AD-3) — a caller needing to distinguish "duplicate row" from any other
 * database failure calls this instead of importing `Prisma` itself.
 */
import "server-only";
import { Prisma } from "../../generated/prisma/client";

export function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/**
 * Composite foreign-key rejection (P2003 / Postgres 23503). Study's catalog
 * and container references are tenant-scoped composite FKs (ADR-3), so a
 * tampered cross-tenant id fails at the database boundary — callers translate
 * it to a 400 validation error instead of leaking a 500.
 */
export function isForeignKeyConstraintViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  );
}
