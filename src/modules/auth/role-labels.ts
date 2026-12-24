/**
 * Spanish display labels for every `UserRole`. Extracted from `users-table.tsx`
 * (which re-exports it for existing consumers) so the shell's topbar/Inicio can
 * name the signed-in role without importing a table component or duplicating
 * the mapping. Client-safe: `import type` only.
 */
import type { UserRole } from "../../shared/db";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrador",
  recepcionista: "Recepcionista",
  quimico: "Químico",
};
