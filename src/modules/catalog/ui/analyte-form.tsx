"use client";

/**
 * Create/edit form for Analytes (Story 2.3, change 2/2 — Phase 5). Mirrors
 * `study-form.tsx`: uncontrolled `defaultValue` pre-fill, client-side
 * `safeParse` before submit, `useActionState`, and `useEffect(state.ok)` so
 * the hosting dialog auto-closes on success. Type-aware: the Spanish-labeled
 * result-type select drives a conditional "Fórmula" field that renders ONLY
 * when the selected type is `Calculado` (`CALCULATION`).
 *
 * `AnalyteRow` is a client-side structural twin of the server's
 * `SerializedAnalyteRow` (`analyte-queries.ts` is `server-only`).
 */
import { useEffect, useActionState, useState } from "react";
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
import {
  ANALYTE_TYPE_LABELS,
  ANALYTE_TYPE_VALUES,
  analyteCreateSchema,
  analyteUpdateSchema,
  type AnalyteTypeValue,
} from "../analyte-schemas";
import { submitCreateAnalyte } from "../server/submit-create-analyte.action";
import { submitUpdateAnalyte } from "../server/submit-update-analyte.action";

export interface AnalyteRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  type: AnalyteTypeValue;
  unit: string | null;
  decimals: number;
  defaultValue: string | null;
  formula: string | null;
  isActive: boolean;
}

interface AnalyteFormState {
  ok: boolean;
  message: string;
  fieldErrors: Record<string, string>;
}

const initialState: AnalyteFormState = {
  ok: false,
  message: "",
  fieldErrors: {},
};

const KNOWN_FIELDS = new Set<string>([
  "code",
  "name",
  "description",
  "type",
  "unit",
  "decimals",
  "defaultValue",
  "formula",
]);

const TEXTAREA_CLASS =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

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

export interface AnalyteFormProps {
  /** Present → edit mode (pre-fill + submitUpdateAnalyte); absent → create. */
  initialValues?: AnalyteRow;
  /** Ref to the code input for dialog initial focus. */
  firstFieldRef?: React.RefObject<HTMLInputElement | null>;
  /** Called when the submission succeeds — the hosting dialog auto-closes. */
  onSuccess?: () => void;
  /** When provided, renders a "Cancelar" button beside the submit. */
  onCancel?: () => void;
}

export function AnalyteForm({
  initialValues,
  firstFieldRef,
  onSuccess,
  onCancel,
}: AnalyteFormProps) {
  const isEdit = initialValues !== undefined;
  const schema = isEdit ? analyteUpdateSchema : analyteCreateSchema;
  const [type, setType] = useState<AnalyteTypeValue>(
    initialValues?.type ?? "NUMERIC",
  );

  async function analyteFormAction(
    _previous: AnalyteFormState,
    formData: FormData,
  ): Promise<AnalyteFormState> {
    const raw: Record<string, unknown> = {
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
      type: String(formData.get("type") ?? ""),
      unit: String(formData.get("unit") ?? ""),
      decimals: String(formData.get("decimals") ?? ""),
      defaultValue: String(formData.get("defaultValue") ?? ""),
      formula: String(formData.get("formula") ?? ""),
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
      ? await submitUpdateAnalyte(formData)
      : await submitCreateAnalyte(formData);
    if (result.ok) {
      return {
        ok: true,
        message: isEdit
          ? "Cambios guardados correctamente."
          : "Analito creado correctamente.",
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
          : (result.message ?? "No se pudo guardar el analito."),
      fieldErrors,
    };
  }

  const [state, formAction, isPending] = useActionState(
    analyteFormAction,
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

        <Field data-invalid={Boolean(state.fieldErrors.description)}>
          <FieldLabel htmlFor="description">Descripción</FieldLabel>
          <FieldContent>
            <textarea
              id="description"
              name="description"
              className={TEXTAREA_CLASS}
              defaultValue={initialValues?.description ?? ""}
              aria-invalid={Boolean(state.fieldErrors.description)}
            />
            <FieldErrorFor name="description" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.type)}>
          <FieldLabel htmlFor="type">Tipo de resultado</FieldLabel>
          <FieldContent>
            <Select
              id="type"
              name="type"
              value={type}
              onChange={(event) =>
                setType(event.target.value as AnalyteTypeValue)
              }
              aria-invalid={Boolean(state.fieldErrors.type)}
            >
              {ANALYTE_TYPE_VALUES.map((value) => (
                <option key={value} value={value}>
                  {ANALYTE_TYPE_LABELS[value]}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="type" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.unit)}>
          <FieldLabel htmlFor="unit">Unidad</FieldLabel>
          <FieldContent>
            <Input
              id="unit"
              name="unit"
              placeholder="Ej. mg/dL"
              defaultValue={initialValues?.unit ?? ""}
              aria-invalid={Boolean(state.fieldErrors.unit)}
            />
            <FieldErrorFor name="unit" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.decimals)}>
          <FieldLabel htmlFor="decimals">Decimales</FieldLabel>
          <FieldContent>
            <Input
              id="decimals"
              name="decimals"
              type="number"
              min={0}
              max={6}
              step={1}
              defaultValue={initialValues?.decimals ?? 2}
              aria-invalid={Boolean(state.fieldErrors.decimals)}
            />
            <FieldErrorFor name="decimals" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.defaultValue)}>
          <FieldLabel htmlFor="defaultValue">Valor por defecto</FieldLabel>
          <FieldContent>
            <Input
              id="defaultValue"
              name="defaultValue"
              defaultValue={initialValues?.defaultValue ?? ""}
              aria-invalid={Boolean(state.fieldErrors.defaultValue)}
            />
            <FieldErrorFor name="defaultValue" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        {type === "CALCULATION" ? (
          <Field data-invalid={Boolean(state.fieldErrors.formula)}>
            <FieldLabel htmlFor="formula">Fórmula</FieldLabel>
            <FieldContent>
              <textarea
                id="formula"
                name="formula"
                className={TEXTAREA_CLASS}
                placeholder="Ej. (GLU * 175) / CREA"
                defaultValue={initialValues?.formula ?? ""}
                aria-invalid={Boolean(state.fieldErrors.formula)}
              />
              <FieldErrorFor name="formula" fieldErrors={state.fieldErrors} />
            </FieldContent>
          </Field>
        ) : null}

        {state.message ? (
          <p
            data-testid="analyte-form-message"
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
                : "Crear analito"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
