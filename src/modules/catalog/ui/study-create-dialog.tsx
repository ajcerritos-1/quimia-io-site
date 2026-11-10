"use client";

/**
 * "Crear estudio" modal for the Study admin page (Story 2.2, change 2/2 —
 * Phase 6). Mirrors `catalog-create-dialog.tsx`: header trigger button + the
 * shared `ModalDialog` shell + `StudyForm` in create mode (no
 * `initialValues`). Auto-closes on success — the submit wrapper's double
 * `revalidatePath` refreshes the table behind it, so the visible feedback is
 * the new row appearing.
 */
import { useCallback, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { StudyForm, type StudyFormOptions } from "./study-form";

export function StudyCreateDialog({ options }: { options: StudyFormOptions }) {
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
        Crear estudio
      </Button>
      <ModalDialog
        open={open}
        onOpenChange={handleOpenChange}
        title="Crear estudio"
        description="Completa los datos del nuevo estudio. Podrás editarlo o desactivarlo desde la tabla."
        initialFocus={firstFieldRef}
      >
        <StudyForm
          options={options}
          firstFieldRef={firstFieldRef}
          onSuccess={handleSuccess}
          onCancel={handleCancel}
        />
      </ModalDialog>
    </>
  );
}
