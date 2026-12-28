"use client";

/**
 * Inline reference-range editor (Story 2.4, slice 2/2 — Phase 5, FR-10).
 * Rendered inside the expanded `<tr>` of a `REFERENCED` analyte row on
 * `/configuracion/analitos`: lists the analyte's existing ranges as per-range
 * `<form>`s (uncontrolled `defaultValue`s + `useActionState`, mirroring
 * `AnalyteForm`) followed by an "Agregar rango" form. No route change and no
 * modal — the admin edits ranges directly from the analyte list.
 *
 * Client-side `safeParse` runs before calling the `"use server"` wrappers, so
 * field errors render inline without a round-trip; server-side `AppError`
 * messages (e.g. `RANGE_OVERLAP`) appear as a visible alert and keep the DOM
 * inputs in place. Success feedback lives in the parent because a successful
 * mutation revalidates the page, which re-keys/remounts each saved range with
 * its persisted values (and keeps the notice visible).
 */
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { AgeUnitValue, SexValue } from "../analyte-range-utils";
import {
  AGE_UNIT_LABELS,
  AGE_UNIT_VALUES,
  SEX_FILTER_OPTIONS,
  analyteRangeCreateSchema,
  analyteRangeUpdateSchema,
  type AnalyteRangeRow,
} from "../analyte-range-schemas";
import { submitCreateAnalyteRange } from "../server/submit-create-analyte-range.action";
import { submitDeleteAnalyteRange } from "../server/submit-delete-analyte-range.action";
import { submitUpdateAnalyteRange } from "../server/submit-update-analyte-range.action";

interface RangeFormState {
  ok: boolean;
  message: string;
  fieldErrors: Record<string, string>;
}

const INITIAL_STATE: RangeFormState = {
  ok: false,
  message: "",
  fieldErrors: {},
};

const VISIBLE_FIELDS = [
  "ageMin",
  "ageMax",
  "ageUnit",
  "sex",
  "vrLow",
  "vrHigh",
] as const;

const KNOWN_FIELDS = new Set<string>(VISIBLE_FIELDS);

const NOTICE_CLASS: Record<"success" | "error", string> = {
  success: "border-brand-ok/30 bg-brand-ok/10 text-brand-ok-text",
  error: "border-brand-error/25 bg-brand-error/10 text-brand-error-text",
};

interface RangeDefaults {
  ageMin: number | string;
  ageMax: number | string;
  ageUnit: AgeUnitValue;
  sex: SexValue | null;
  vrLow: string;
  vrHigh: string;
}

const EMPTY_DEFAULTS: RangeDefaults = {
  ageMin: "",
  ageMax: "",
  ageUnit: "DAYS",
  sex: null,
  vrLow: "",
  vrHigh: "",
};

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

function fieldErrorsFromResult(
  resultFieldErrors: Record<string, string> | undefined,
): Record<string, string> {
  return collectFieldErrors(
    Object.entries(resultFieldErrors ?? {}).map(([field, message]) => ({
      path: [field],
      message,
    })),
  );
}

function hasVisibleFieldError(fieldErrors: Record<string, string>): boolean {
  return VISIBLE_FIELDS.some((field) => Boolean(fieldErrors[field]));
}

/** Raw FormData values; the shared schema owns coercion/validation. */
function readRawRange(formData: FormData) {
  return {
    ageMin: String(formData.get("ageMin") ?? ""),
    ageMax: String(formData.get("ageMax") ?? ""),
    ageUnit: String(formData.get("ageUnit") ?? ""),
    sex: String(formData.get("sex") ?? ""),
    vrLow: String(formData.get("vrLow") ?? ""),
    vrHigh: String(formData.get("vrHigh") ?? ""),
  };
}

/** Module-scope field error node — avoids `react-hooks/static-components`. */
function FieldErrorFor({
  name,
  fieldErrors,
}: {
  name: string;
  fieldErrors: Record<string, string>;
}) {
  return <FieldError>{fieldErrors[name]}</FieldError>;
}

function RangeFields({
  idPrefix,
  defaults,
  fieldErrors,
}: {
  idPrefix: string;
  defaults: RangeDefaults;
  fieldErrors: Record<string, string>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field data-invalid={Boolean(fieldErrors.ageMin)}>
        <FieldLabel htmlFor={`${idPrefix}-ageMin`}>Edad mínima</FieldLabel>
        <FieldContent>
          <Input
            id={`${idPrefix}-ageMin`}
            name="ageMin"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            defaultValue={defaults.ageMin}
            aria-invalid={Boolean(fieldErrors.ageMin)}
          />
          <FieldErrorFor name="ageMin" fieldErrors={fieldErrors} />
        </FieldContent>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.ageMax)}>
        <FieldLabel htmlFor={`${idPrefix}-ageMax`}>Edad máxima</FieldLabel>
        <FieldContent>
          <Input
            id={`${idPrefix}-ageMax`}
            name="ageMax"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            defaultValue={defaults.ageMax}
            aria-invalid={Boolean(fieldErrors.ageMax)}
          />
          <FieldErrorFor name="ageMax" fieldErrors={fieldErrors} />
        </FieldContent>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.ageUnit)}>
        <FieldLabel htmlFor={`${idPrefix}-ageUnit`}>Unidad de edad</FieldLabel>
        <FieldContent>
          <Select
            id={`${idPrefix}-ageUnit`}
            name="ageUnit"
            defaultValue={defaults.ageUnit}
            aria-invalid={Boolean(fieldErrors.ageUnit)}
          >
            {AGE_UNIT_VALUES.map((value) => (
              <option key={value} value={value}>
                {AGE_UNIT_LABELS[value]}
              </option>
            ))}
          </Select>
          <FieldErrorFor name="ageUnit" fieldErrors={fieldErrors} />
        </FieldContent>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.sex)}>
        <FieldLabel htmlFor={`${idPrefix}-sex`}>Sexo</FieldLabel>
        <FieldContent>
          <Select
            id={`${idPrefix}-sex`}
            name="sex"
            defaultValue={defaults.sex ?? ""}
            aria-invalid={Boolean(fieldErrors.sex)}
          >
            {SEX_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <FieldErrorFor name="sex" fieldErrors={fieldErrors} />
        </FieldContent>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.vrLow)}>
        <FieldLabel htmlFor={`${idPrefix}-vrLow`}>VR bajo</FieldLabel>
        <FieldContent>
          <Input
            id={`${idPrefix}-vrLow`}
            name="vrLow"
            type="text"
            inputMode="decimal"
            defaultValue={defaults.vrLow}
            aria-invalid={Boolean(fieldErrors.vrLow)}
          />
          <FieldErrorFor name="vrLow" fieldErrors={fieldErrors} />
        </FieldContent>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.vrHigh)}>
        <FieldLabel htmlFor={`${idPrefix}-vrHigh`}>VR alto</FieldLabel>
        <FieldContent>
          <Input
            id={`${idPrefix}-vrHigh`}
            name="vrHigh"
            type="text"
            inputMode="decimal"
            defaultValue={defaults.vrHigh}
            aria-invalid={Boolean(fieldErrors.vrHigh)}
          />
          <FieldErrorFor name="vrHigh" fieldErrors={fieldErrors} />
        </FieldContent>
      </Field>
    </div>
  );
}

function RangeEditForm({
  row,
  onSaved,
}: {
  row: AnalyteRangeRow;
  onSaved: (message: string) => void;
}) {
  const idPrefix = `range-${row.id}`;
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();

  async function editAction(
    _previous: RangeFormState,
    formData: FormData,
  ): Promise<RangeFormState> {
    const parsed = analyteRangeUpdateSchema.safeParse({
      id: row.id,
      ...readRawRange(formData),
    });
    if (!parsed.success) {
      return {
        ok: false,
        message: "",
        fieldErrors: collectFieldErrors(parsed.error.issues),
      };
    }

    const result = await submitUpdateAnalyteRange(formData);
    if (result.ok) {
      const message = "Cambios guardados correctamente.";
      onSaved(message);
      return { ok: true, message, fieldErrors: {} };
    }

    const fieldErrors = fieldErrorsFromResult(result.fieldErrors);
    return {
      ok: false,
      message: hasVisibleFieldError(fieldErrors)
        ? ""
        : (result.message ?? "No se pudo guardar el rango de referencia."),
      fieldErrors,
    };
  }

  const [state, formAction, isPending] = useActionState(
    editAction,
    INITIAL_STATE,
  );

  function handleDelete() {
    setDeleteError(null);
    const formData = new FormData();
    formData.set("id", row.id);
    startDelete(async () => {
      const result = await submitDeleteAnalyteRange(formData);
      if (result.ok) {
        onSaved("Rango eliminado correctamente.");
      } else {
        setDeleteError(
          result.message ?? "No se pudo eliminar el rango de referencia.",
        );
      }
    });
  }

  const busy = isPending || isDeleting;

  return (
    <form
      action={formAction}
      noValidate
      data-testid={`range-form-${row.id}`}
      className="rounded-lg border border-brand-border bg-brand-surface p-4"
    >
      <input type="hidden" name="id" value={row.id} />
      <RangeFields
        idPrefix={idPrefix}
        defaults={row}
        fieldErrors={state.fieldErrors}
      />
      {state.message ? (
        <p
          role={state.ok ? "status" : "alert"}
          className={`mt-3 text-sm font-medium ${
            state.ok ? "text-brand-ok-text" : "text-brand-error-text"
          }`}
        >
          {state.message}
        </p>
      ) : null}
      {deleteError ? (
        <p role="alert" className="mt-3 text-sm font-medium text-brand-error-text">
          {deleteError}
        </p>
      ) : null}
      <div className="mt-3 flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={handleDelete}
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          {isDeleting ? "Eliminando..." : "Eliminar"}
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {isPending ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </form>
  );
}

function RangeAddForm({
  analyteId,
  onSaved,
}: {
  analyteId: string;
  onSaved: (message: string) => void;
}) {
  const idPrefix = `range-new-${analyteId}`;

  async function addAction(
    _previous: RangeFormState,
    formData: FormData,
  ): Promise<RangeFormState> {
    const parsed = analyteRangeCreateSchema.safeParse({
      analyteId,
      ...readRawRange(formData),
    });
    if (!parsed.success) {
      return {
        ok: false,
        message: "",
        fieldErrors: collectFieldErrors(parsed.error.issues),
      };
    }

    const result = await submitCreateAnalyteRange(formData);
    if (result.ok) {
      onSaved("Rango guardado correctamente.");
      return { ok: true, message: "Rango guardado correctamente.", fieldErrors: {} };
    }

    const fieldErrors = fieldErrorsFromResult(result.fieldErrors);
    return {
      ok: false,
      message: hasVisibleFieldError(fieldErrors)
        ? ""
        : (result.message ?? "No se pudo guardar el rango de referencia."),
      fieldErrors,
    };
  }

  const [state, formAction, isPending] = useActionState(
    addAction,
    INITIAL_STATE,
  );

  return (
    <form
      action={formAction}
      noValidate
      data-testid="range-add-form"
      className="rounded-lg border border-dashed border-brand-border bg-brand-surface-sunken/60 p-4"
    >
      <input type="hidden" name="analyteId" value={analyteId} />
      <h4 className="mb-3 font-heading text-sm font-bold tracking-tight text-brand-navy">
        Nuevo rango
      </h4>
      <RangeFields
        idPrefix={idPrefix}
        defaults={EMPTY_DEFAULTS}
        fieldErrors={state.fieldErrors}
      />
      {state.message ? (
        <p
          role={state.ok ? "status" : "alert"}
          className={`mt-3 text-sm font-medium ${
            state.ok ? "text-brand-ok-text" : "text-brand-error-text"
          }`}
        >
          {state.message}
        </p>
      ) : null}
      <div className="mt-3 flex justify-end">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Agregando..." : "Agregar rango"}
        </Button>
      </div>
    </form>
  );
}

export function AnalyteRangesInline({
  analyteId,
  ranges,
}: {
  analyteId: string;
  ranges: AnalyteRangeRow[];
}) {
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [addResetKey, setAddResetKey] = useState(0);

  function showNotice(message: string) {
    setNotice({ kind: "success", message });
  }

  function handleRangeAdded(message: string) {
    setNotice({ kind: "success", message });
    // Remount the add form so it returns to empty defaults after a save.
    setAddResetKey((key) => key + 1);
  }

  return (
    <div
      className="space-y-4 py-2"
      data-testid="analyte-ranges-inline"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-sm font-bold tracking-tight text-brand-navy">
          Rangos de referencia
        </h3>
        <span className="text-xs font-medium text-brand-muted">
          {ranges.length} {ranges.length === 1 ? "rango" : "rangos"}
        </span>
      </div>

      {notice ? (
        <p
          role={notice.kind === "success" ? "status" : "alert"}
          data-testid="range-notice"
          className={`rounded-md border px-3 py-2 text-sm font-medium ${NOTICE_CLASS[notice.kind]}`}
        >
          {notice.message}
        </p>
      ) : null}

      {ranges.length === 0 ? (
        <p className="text-sm text-brand-muted">
          Este analito aún no tiene rangos de referencia.
        </p>
      ) : (
        <div className="space-y-3">
          {ranges.map((row) => (
            <RangeEditForm
              key={`${row.id}:${row.ageMin}:${row.ageMax}:${row.ageUnit}:${row.sex ?? "both"}:${row.vrLow}:${row.vrHigh}`}
              row={row}
              onSaved={showNotice}
            />
          ))}
        </div>
      )}

      <RangeAddForm
        key={addResetKey}
        analyteId={analyteId}
        onSaved={handleRangeAdded}
      />
    </div>
  );
}
