"use client";

/**
 * Create/edit form for Packages (Story 2.5, slice 2/2). Mirrors
 * `study-form.tsx`'s shape (uncontrolled `defaultValue` pre-fill, client-side
 * `safeParse` before submit, `useActionState`, `useEffect(state.ok)` to let
 * the hosting dialog auto-close) with the Package fields: Código, Nombre,
 * Condiciones del paciente, Días de proceso, Precio, and the Package↔Study M2M
 * multi-select "Estudios incluidos".
 *
 * `PackageRow` and the option types are client-side structural twins of the
 * server's `SerializedPackageRow` / `PackageFormOptions` (`package-queries.ts`
 * is `server-only` — importing its runtime values here would leak Prisma/`pg`
 * into the client bundle, AD-3). TypeScript's structural typing makes the
 * server values assignable to these shapes.
 *
 * Active-only study options come from the server; an edit whose current study
 * has since been deactivated is merged back in client-side and labeled
 * "(inactivo)" so saving never silently drops it.
 */
import { useEffect, useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { packageCreateSchema, packageUpdateSchema } from "../package-schemas";
import { submitCreatePackage } from "../server/submit-create-package.action";
import { submitUpdatePackage } from "../server/submit-update-package.action";

export interface PackageFormOption {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface PackageFormOptions {
  studies: PackageFormOption[];
}

/** Client-side structural twin of the server's `SerializedPackageRow` plus
 *  the flat `studyIds` the uncontrolled multi-select needs. */
export interface PackageRow {
  id: string;
  code: string;
  name: string;
  patientConditions: string | null;
  processDays: number;
  /** Decimal serialized with `toFixed(2)`, e.g. "1234.50". */
  price: string;
  studies: { id: string; code: string; name: string }[];
  studyIds: string[];
  isActive: boolean;
}

interface PackageFormState {
  ok: boolean;
  message: string;
  fieldErrors: Record<string, string>;
}

const initialState: PackageFormState = {
  ok: false,
  message: "",
  fieldErrors: {},
};

const KNOWN_FIELDS = new Set<string>([
  "code",
  "name",
  "patientConditions",
  "processDays",
  "price",
  "studyIds",
]);

const TEXTAREA_CLASS =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

/** Keep a current study selectable when it has been deactivated. */
function withCurrentStudies(
  options: PackageFormOption[],
  current: { id: string; code: string; name: string }[],
): PackageFormOption[] {
  const merged = [...options];
  for (const study of current) {
    if (!merged.some((option) => option.id === study.id)) {
      merged.push({
        id: study.id,
        code: study.code,
        name: `${study.name} (inactivo)`,
        isActive: false,
      });
    }
  }
  return merged;
}

function collectFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && KNOWN_FIELDS.has(field)) {
      fieldErrors[field] ??= issue.message;
    }
  }
  return fieldErrors;
}

/** Module-scope field error node (avoids `react-hooks/static-components`). */
function FieldErrorFor({
  name,
  fieldErrors,
}: {
  name: string;
  fieldErrors: Record<string, string>;
}) {
  return <FieldError>{fieldErrors[name]}</FieldError>;
}

export interface PackageFormProps {
  /** Present → edit mode (pre-fill + submitUpdatePackage); absent → create. */
  initialValues?: PackageRow;
  options: PackageFormOptions;
  /** Ref to the code input for `ModalDialog`'s initial focus. */
  firstFieldRef?: React.RefObject<HTMLInputElement | null>;
  /** Called when the submission succeeds — the hosting dialog auto-closes. */
  onSuccess?: () => void;
  /** When provided, renders a "Cancelar" button beside the submit. */
  onCancel?: () => void;
}

export function PackageForm({
  initialValues,
  options,
  firstFieldRef,
  onSuccess,
  onCancel,
}: PackageFormProps) {
  const isEdit = initialValues !== undefined;
  const schema = isEdit ? packageUpdateSchema : packageCreateSchema;
  const studyOptions = isEdit
    ? withCurrentStudies(options.studies, initialValues.studies)
    : options.studies;

  async function packageFormAction(
    _previous: PackageFormState,
    formData: FormData,
  ): Promise<PackageFormState> {
    const raw: Record<string, unknown> = {
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      patientConditions: String(formData.get("patientConditions") ?? ""),
      processDays: String(formData.get("processDays") ?? ""),
      price: String(formData.get("price") ?? ""),
      studyIds: formData.getAll("studyIds").map((value) => String(value)),
    };
    if (isEdit) raw.id = String(formData.get("id") ?? "");

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        message: "",
        fieldErrors: collectFieldErrors(parsed.error.issues),
      };
    }

    const result = isEdit
      ? await submitUpdatePackage(formData)
      : await submitCreatePackage(formData);
    if (result.ok) {
      return {
        ok: true,
        message: isEdit
          ? "Cambios guardados correctamente."
          : "Paquete creado correctamente.",
        fieldErrors: {},
      };
    }

    const fieldErrors = collectFieldErrors(
      Object.entries(result.fieldErrors ?? {}).map(([field, message]) => ({
        path: [field],
        message,
      })),
    );

    return {
      ok: false,
      message:
        Object.keys(fieldErrors).length > 0
          ? ""
          : (result.message ?? "No se pudo guardar el paquete."),
      fieldErrors,
    };
  }

  const [state, formAction, isPending] = useActionState(
    packageFormAction,
    initialState,
  );

  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);

  return (
    <form action={formAction} noValidate>
      {isEdit && initialValues ? (
        <input type="hidden" name="id" value={initialValues.id} />
      ) : null}
      <FieldGroup>
        <Field data-invalid={Boolean(state.fieldErrors.code)}>
          <FieldLabel htmlFor="code">Código</FieldLabel>
          <FieldContent>
            <Input
              id="code"
              name="code"
              defaultValue={initialValues?.code ?? ""}
              ref={firstFieldRef}
              aria-invalid={Boolean(state.fieldErrors.code)}
            />
            <FieldErrorFor name="code" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.name)}>
          <FieldLabel htmlFor="name">Nombre</FieldLabel>
          <FieldContent>
            <Input
              id="name"
              name="name"
              defaultValue={initialValues?.name ?? ""}
              aria-invalid={Boolean(state.fieldErrors.name)}
            />
            <FieldErrorFor name="name" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.patientConditions)}>
          <FieldLabel htmlFor="patientConditions">
            Condiciones del paciente
          </FieldLabel>
          <FieldContent>
            <textarea
              id="patientConditions"
              name="patientConditions"
              className={TEXTAREA_CLASS}
              defaultValue={initialValues?.patientConditions ?? ""}
              aria-invalid={Boolean(state.fieldErrors.patientConditions)}
            />
            <FieldErrorFor
              name="patientConditions"
              fieldErrors={state.fieldErrors}
            />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.processDays)}>
          <FieldLabel htmlFor="processDays">Días de proceso</FieldLabel>
          <FieldContent>
            <Input
              id="processDays"
              name="processDays"
              type="number"
              min={0}
              step={1}
              defaultValue={initialValues?.processDays ?? 1}
              aria-invalid={Boolean(state.fieldErrors.processDays)}
            />
            <FieldErrorFor
              name="processDays"
              fieldErrors={state.fieldErrors}
            />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.price)}>
          <FieldLabel htmlFor="price">Precio</FieldLabel>
          <FieldContent>
            <Input
              id="price"
              name="price"
              inputMode="decimal"
              defaultValue={initialValues?.price ?? ""}
              aria-invalid={Boolean(state.fieldErrors.price)}
            />
            <FieldErrorFor name="price" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.studyIds)}>
          <FieldLabel htmlFor="studyIds">Estudios incluidos</FieldLabel>
          <FieldContent>
            <Select
              id="studyIds"
              name="studyIds"
              multiple
              size={Math.min(Math.max(studyOptions.length, 4), 8)}
              defaultValue={initialValues?.studyIds ?? []}
              className="h-auto py-1.5"
              aria-invalid={Boolean(state.fieldErrors.studyIds)}
            >
              {studyOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="studyIds" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        {state.message ? (
          <p
            data-testid="package-form-message"
            role={state.ok ? "status" : "alert"}
          >
            {state.message}
          </p>
        ) : null}

        <div className="mt-2 flex justify-end gap-2">
          {onCancel ? (
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isPending}
            >
              Cancelar
            </Button>
          ) : null}
          <Button type="submit" disabled={isPending}>
            {isPending
              ? isEdit
                ? "Guardando..."
                : "Creando..."
              : isEdit
                ? "Guardar cambios"
                : "Crear paquete"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
