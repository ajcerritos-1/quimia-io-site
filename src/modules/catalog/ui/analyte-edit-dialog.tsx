"use client";

/**
 * Per-row "Editar" modal for the Analyte table (Story 2.3, change 2/2 — Phase
 * 5). Mirrors `study-edit-dialog.tsx`: row-level ghost trigger + the shared
 * `ModalDialog` shell + `AnalyteForm` in edit mode, pre-filled from the row
 * (uncontrolled `defaultValue` + hidden `id`, submits via
 * `submitUpdateAnalyte`). Auto-closes on success.
 */
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { AnalyteForm, type AnalyteRow } from "./analyte-form";

export function AnalyteEditDialog({ row }: { row: AnalyteRow }) {
  const [open, setOpen] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const handleOpenChange = useCallback((next: boolean) => setOpen(next), []);
  const handleSuccess = useCallback(() => setOpen(false), []);
  const handleCancel = useCallback(() => setOpen(false), []);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        Editar
      </Button>
      <ModalDialog
        open={open}
        onOpenChange={handleOpenChange}
        title="Editar analito"
        description="Actualiza los datos del analito y guarda los cambios."
        initialFocus={firstFieldRef}
      >
        <AnalyteForm
          initialValues={row}
          firstFieldRef={firstFieldRef}
          onSuccess={handleSuccess}
          onCancel={handleCancel}
        />
      </ModalDialog>
    </>
  );
}
