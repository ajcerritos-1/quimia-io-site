"use client";

/**
 * Per-row "Editar" modal for the Package table (Story 2.5, slice 2/2).
 * Mirrors `study-edit-dialog.tsx`: row-level ghost trigger + shared
 * `ModalDialog` shell + `PackageForm` in edit mode, pre-filled from the row
 * (uncontrolled `defaultValue` / `defaultSelected` + hidden `id`, submits via
 * `submitUpdatePackage`). Auto-closes on success.
 */
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  PackageForm,
  type PackageFormOptions,
  type PackageRow,
} from "./package-form";

export function PackageEditDialog({
  row,
  options,
}: {
  row: PackageRow;
  options: PackageFormOptions;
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
        title="Editar paquete"
        description="Actualiza los datos del paquete y guarda los cambios."
        initialFocus={firstFieldRef}
      >
        <PackageForm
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
