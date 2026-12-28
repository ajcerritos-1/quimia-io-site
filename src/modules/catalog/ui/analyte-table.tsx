"use client";

/**
 * Compact Analyte table (Story 2.3, change 2/2 — Phase 5; extended by Story
 * 2.4, slice 2/2 — FR-10). Mirrors `study-table.tsx`: Card header + thead band
 * + `StatusBadge` + per-row actions, with the compact column set Código ·
 * Nombre · Tipo · Unidad · Decimales · Valor por defecto · Fórmula · Estado ·
 * Acciones. Description stays form-only.
 *
 * "Desactivar"/"Reactivar" call the submit wrappers directly in a transition
 * (they `revalidatePath` on success, refreshing the Server Component page's
 * data automatically); "Editar" opens the per-row `AnalyteEditDialog`.
 *
 * Only `REFERENCED` rows render a "Rangos (N)" toggle (`aria-expanded`)
 * that expands an extra `<tr>` containing the inline `AnalyteRangesInline`
 * editor directly beneath the row, keeping the admin on the list. Non-
 * referenced rows never render the control.
 */
import { Fragment, useState, useTransition } from "react";
import { Atom } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import type { AnalyteRangeRow } from "../analyte-range-schemas";
import { ANALYTE_TYPE_LABELS } from "../analyte-schemas";
import { submitDeactivateAnalyte } from "../server/submit-deactivate-analyte.action";
import { submitReactivateAnalyte } from "../server/submit-reactivate-analyte.action";
import { AnalyteEditDialog } from "./analyte-edit-dialog";
import { AnalyteRangesInline } from "./analyte-ranges-inline";
import type { AnalyteRow } from "./analyte-form";

const TH_CLASS =
  "px-4 py-3 text-[11px] font-bold tracking-[0.06em] text-brand-muted uppercase";

export function AnalyteTable({
  rows,
  ranges,
}: {
  rows: AnalyteRow[];
  ranges: AnalyteRangeRow[];
}) {
  const [isPending, startTransition] = useTransition();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const activeCount = rows.filter((row) => row.isActive).length;
  const rangesByAnalyte = new Map<string, AnalyteRangeRow[]>();
  for (const range of ranges) {
    const existing = rangesByAnalyte.get(range.analyteId);
    if (existing) existing.push(range);
    else rangesByAnalyte.set(range.analyteId, [range]);
  }

  function handleDeactivate(id: string) {
    const formData = new FormData();
    formData.set("id", id);
    startTransition(() => {
      void submitDeactivateAnalyte(formData);
    });
  }

  function handleReactivate(id: string) {
    const formData = new FormData();
    formData.set("id", id);
    startTransition(() => {
      void submitReactivateAnalyte(formData);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Analitos</CardTitle>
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
              <Atom aria-hidden="true" className="size-5" />
            </span>
            <p className="font-heading text-base font-bold tracking-tight text-brand-navy">
              No hay analitos todavía
            </p>
            <p className="max-w-sm text-sm leading-relaxed text-brand-muted">
              Crea el primer analito con el botón &quot;Crear analito&quot;.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-brand-border bg-brand-surface-sunken">
                  <th className={TH_CLASS}>Código</th>
                  <th className={TH_CLASS}>Nombre</th>
                  <th className={TH_CLASS}>Tipo</th>
                  <th className={TH_CLASS}>Unidad</th>
                  <th className={TH_CLASS}>Decimales</th>
                  <th className={TH_CLASS}>Valor por defecto</th>
                  <th className={TH_CLASS}>Fórmula</th>
                  <th className={TH_CLASS}>Estado</th>
                  <th className={`${TH_CLASS} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isReferenced = row.type === "REFERENCED";
                  const rowRanges = isReferenced
                    ? (rangesByAnalyte.get(row.id) ?? [])
                    : [];
                  const isExpanded = isReferenced && expandedId === row.id;
                  const panelId = `ranges-${row.id}`;
                  return (
                    <Fragment key={row.id}>
                      <tr className="border-b border-brand-border transition-colors last:border-b-0 hover:bg-brand-surface-sunken/70">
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
                          {ANALYTE_TYPE_LABELS[row.type]}
                        </td>
                        <td className="px-4 py-3.5 text-brand-muted">
                          {row.unit ?? "—"}
                        </td>
                        <td className="px-4 py-3.5 text-brand-muted">
                          {row.decimals}
                        </td>
                        <td className="px-4 py-3.5 text-brand-muted">
                          {row.defaultValue ?? "—"}
                        </td>
                        <td className="px-4 py-3.5 text-brand-muted">
                          {row.formula ?? "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge
                            variant={row.isActive ? "success" : "neutral"}
                          >
                            {row.isActive ? "Activo" : "Inactivo"}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {isReferenced ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-expanded={isExpanded}
                              aria-controls={panelId}
                              onClick={() =>
                                setExpandedId((current) =>
                                  current === row.id ? null : row.id,
                                )
                              }
                            >
                              Rangos ({rowRanges.length})
                            </Button>
                          ) : null}
                          <AnalyteEditDialog row={row} />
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
                      {isExpanded ? (
                        <tr className="border-b border-brand-border bg-brand-surface-sunken/30 last:border-b-0">
                          <td
                            id={panelId}
                            colSpan={9}
                            className="px-4 py-2"
                          >
                            <AnalyteRangesInline
                              analyteId={row.id}
                              ranges={rowRanges}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
