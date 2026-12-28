"use client";

/**
 * Compact Study table (Story 2.2, change 2/2 — Phase 6). Mirrors
 * `catalog-table.tsx`'s Card header + thead band + `StatusBadge` + per-row
 * actions, but uses an explicit compact column set (the full Study shape has
 * 16+ fields, so a registry-driven table is unusable): Código · Nombre · Área
 * · Muestra · Método · Técnica · Equipo · Recipientes · Precio · IVA · Estado
 * · Acciones. Print flags, `processDays` and `patientConditions` stay
 * form-only.
 *
 * "Desactivar"/"Reactivar" call the submit wrappers directly in a transition
 * (they `revalidatePath` on success, refreshing the Server Component page's
 * data automatically); "Editar" opens the per-row `StudyEditDialog`.
 */
import { useTransition } from "react";
import { TestTubes } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { submitDeactivateStudy } from "../server/submit-deactivate-study.action";
import { submitReactivateStudy } from "../server/submit-reactivate-study.action";
import { StudyEditDialog } from "./study-edit-dialog";
import type { StudyFormOptions, StudyRow } from "./study-form";

const TH_CLASS =
  "px-4 py-3 text-[11px] font-bold tracking-[0.06em] text-brand-muted uppercase";

export function StudyTable({
  rows,
  options,
}: {
  rows: StudyRow[];
  options: StudyFormOptions;
}) {
  const [isPending, startTransition] = useTransition();
  const activeCount = rows.filter((row) => row.isActive).length;

  function handleDeactivate(id: string) {
    const formData = new FormData();
    formData.set("id", id);
    startTransition(() => {
      void submitDeactivateStudy(formData);
    });
  }

  function handleReactivate(id: string) {
    const formData = new FormData();
    formData.set("id", id);
    startTransition(() => {
      void submitReactivateStudy(formData);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Estudios</CardTitle>
        <CardDescription>
          {rows.length} {rows.length === 1 ? "elemento" : "elementos"}{" "}
          registrados · {activeCount}{" "}
          {activeCount === 1 ? "activo" : "activos"}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset">
              <TestTubes aria-hidden="true" className="size-5" />
            </span>
            <p className="font-heading text-base font-bold tracking-tight text-brand-navy">
              No hay estudios todavía
            </p>
            <p className="max-w-sm text-sm leading-relaxed text-brand-muted">
              Crea el primer estudio con el botón &quot;Crear estudio&quot;.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-brand-border bg-brand-surface-sunken">
                  <th className={TH_CLASS}>Código</th>
                  <th className={TH_CLASS}>Nombre</th>
                  <th className={TH_CLASS}>Área</th>
                  <th className={TH_CLASS}>Muestra</th>
                  <th className={TH_CLASS}>Método</th>
                  <th className={TH_CLASS}>Técnica</th>
                  <th className={TH_CLASS}>Equipo</th>
                  <th className={TH_CLASS}>Recipientes</th>
                  <th className={TH_CLASS}>Precio</th>
                  <th className={TH_CLASS}>IVA</th>
                  <th className={TH_CLASS}>Estado</th>
                  <th className={`${TH_CLASS} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-brand-border transition-colors last:border-b-0 hover:bg-brand-surface-sunken/70"
                  >
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-brand-navy">
                        {row.code}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-brand-navy">
                        {row.name}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.area}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.sampleType.name}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.method.name}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.technique.name}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.equipment?.name ?? "—"}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.containers.map((container) => container.name).join(", ") ||
                        "—"}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.price}
                    </td>
                    <td className="px-4 py-3.5 text-brand-muted">
                      {row.tax ? "Sí" : "No"}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        variant={row.isActive ? "success" : "neutral"}
                      >
                        {row.isActive ? "Activo" : "Inactivo"}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <StudyEditDialog row={row} options={options} />
                      {row.isActive ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleDeactivate(row.id)}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          Desactivar
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleReactivate(row.id)}
                        >
                          Reactivar
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
