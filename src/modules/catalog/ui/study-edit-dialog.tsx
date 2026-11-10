"use client";

/**
 * Per-row "Editar" modal for the Study table (Story 2.2, change 2/2 — Phase
 * 6). Mirrors `catalog-edit-dialog.tsx`: row-level ghost trigger + the shared
 * `ModalDialog` shell + `StudyForm` in edit mode, pre-filled from the row
 * (uncontrolled `defaultValue` / `defaultSelected` + hidden `id`, submits via
 * `submitUpdateStudy`). Auto-closes on success — the revalidated table shows
 * the updated values.
 *
 * Each row owns its own instance; the popup unmounts while closed
 * (`ModalDialog` keeps `keepMounted={false}`), so the form remounts fresh
 * with the current row's values on every open.
 */
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  StudyForm,
  type StudyFormOptions,
  type StudyRow,
} from "./study-form";

export function StudyEditDialog({
  row,
  options,
}: {
  row: StudyRow;
  options: StudyFormOptions;
}) {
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
        title="Editar estudio"
        description="Actualiza los datos del estudio y guarda los cambios."
        initialFocus={firstFieldRef}
      >
        <StudyForm
          initialValues={row}
          options={options}
          firstFieldRef={firstFieldRef}
          onSuccess={handleSuccess}
          onCancel={handleCancel}
        />
      </ModalDialog>
    </>
  );
}
