"use client";

/**
 * "Crear analito" modal for the Analyte admin page (Story 2.3, change 2/2 —
 * Phase 5). Mirrors `study-create-dialog.tsx`: header trigger button + the
 * shared `ModalDialog` shell + `AnalyteForm` in create mode (no
 * `initialValues`). Auto-closes on success — the submit wrapper's double
 * `revalidatePath` refreshes the table behind it.
 */
import { useCallback, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { AnalyteForm } from "./analyte-form";

export function AnalyteCreateDialog() {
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
        Crear analito
      </Button>
      <ModalDialog
        open={open}
        onOpenChange={handleOpenChange}
        title="Crear analito"
        description="Completa los datos del nuevo analito. Podrás editarlo o desactivarlo desde la tabla."
        initialFocus={firstFieldRef}
      >
        <AnalyteForm
          firstFieldRef={firstFieldRef}
          onSuccess={handleSuccess}
          onCancel={handleCancel}
        />
      </ModalDialog>
    </>
  );
}
