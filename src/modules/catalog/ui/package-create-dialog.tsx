"use client";

/**
 * "Crear paquete" modal for the Package admin page (Story 2.5, slice 2/2).
 * Mirrors `study-create-dialog.tsx`: header trigger button + shared
 * `ModalDialog` shell + `PackageForm` in create mode. Auto-closes on success —
 * the submit wrapper's double `revalidatePath` refreshes the table behind it.
 */
import { useCallback, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { PackageForm, type PackageFormOptions } from "./package-form";

export function PackageCreateDialog({
  options,
}: {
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
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <Plus aria-hidden="true" />
        Crear paquete
      </Button>
      <ModalDialog
        open={open}
        onOpenChange={handleOpenChange}
        title="Crear paquete"
        description="Completa los datos del nuevo paquete. Podrás editarlo o desactivarlo desde la tabla."
        initialFocus={firstFieldRef}
      >
        <PackageForm
          options={options}
          firstFieldRef={firstFieldRef}
          onSuccess={handleSuccess}
          onCancel={handleCancel}
        />
      </ModalDialog>
    </>
  );
}
