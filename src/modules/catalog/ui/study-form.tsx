"use client";

/**
 * Create/edit form for Studies (Story 2.2, change 2/2 — Phase 6). Mirrors
 * `catalog-form.tsx`'s shape (uncontrolled `defaultValue` pre-fill, client-side
 * `safeParse` before submit, `useActionState`, `useEffect(state.ok)` to let the
 * hosting dialog auto-close) but covers the wider Study surface: catalog
 * selects, a free-text textarea, a number input, a decimal-string price, five
 * boolean flags and the Study↔Container M2M multi-select.
 *
 * `StudyRow` and the option types are client-side structural twins of the
 * server's `SerializedStudyRow` / `StudyFormOptions` (`study-queries.ts` is
 * `server-only` — importing its runtime values here would leak Prisma/`pg`
 * into the client bundle, AD-3). TypeScript's structural typing makes the
 * server values assignable to these shapes.
 *
 * Active-only options come from the server; an edit whose current reference
 * has since been deactivated is merged back in client-side and labeled
 * "(inactivo)" so saving never silently drops it (spec: "Deactivated current
 * references remain selectable"). The server helper supports the same thing
 * per-Study; this merge keeps the shared per-row dialog correct without an
 * extra read per row.
 */
import { useEffect, useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { studyCreateSchema, studyUpdateSchema } from "../study-schemas";
import { submitCreateStudy } from "../server/submit-create-study.action";
import { submitUpdateStudy } from "../server/submit-update-study.action";

export interface StudyFormOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface StudyContainerOption extends StudyFormOption {
  color: string | null;
}

export interface StudyFormOptions {
  sampleTypes: StudyFormOption[];
  methods: StudyFormOption[];
  techniques: StudyFormOption[];
  equipment: StudyFormOption[];
  containers: StudyContainerOption[];
}

/** Client-side structural twin of the server's `SerializedStudyRow` plus the
 *  flat catalog/container ids the uncontrolled form needs for `defaultValue`
 *  and `defaultSelected` pre-selection. */
export interface StudyRow {
  id: string;
  code: string;
  name: string;
  area: string;
  sampleTypeId: string;
  methodId: string;
  techniqueId: string;
  equipmentId: string | null;
  sampleType: { id: string; name: string };
  method: { id: string; name: string };
  technique: { id: string; name: string };
  equipment: { id: string; name: string } | null;
  patientConditions: string | null;
  processDays: number;
  /** Decimal serialized with `toFixed(2)`, e.g. "1234.50". */
  price: string;
  tax: boolean;
  printMethod: boolean;
  printTechnique: boolean;
  printEquipment: boolean;
  printSample: boolean;
  containers: { id: string; name: string; color: string | null }[];
  containerIds: string[];
  isActive: boolean;
}

interface StudyFormState {
  ok: boolean;
  message: string;
  fieldErrors: Record<string, string>;
}

const initialState: StudyFormState = {
  ok: false,
  message: "",
  fieldErrors: {},
};

const FLAG_FIELDS = [
  "tax",
  "printMethod",
  "printTechnique",
  "printEquipment",
  "printSample",
] as const;

const KNOWN_FIELDS = new Set<string>([
  "code",
  "name",
  "area",
  "sampleTypeId",
  "methodId",
  "techniqueId",
  "equipmentId",
  "patientConditions",
  "processDays",
  "price",
  ...FLAG_FIELDS,
  "containerIds",
]);

const TEXTAREA_CLASS =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

/** Keep a current reference selectable when its catalog row is inactive. */
function withCurrentRef(
  options: StudyFormOption[],
  current: { id: string; name: string } | null | undefined,
): StudyFormOption[] {
  if (!current || options.some((option) => option.id === current.id)) {
    return options;
  }
  return [
    ...options,
    { id: current.id, name: `${current.name} (inactivo)`, isActive: false },
  ];
}

function withCurrentContainers(
  options: StudyContainerOption[],
  current: { id: string; name: string; color: string | null }[],
): StudyContainerOption[] {
  const merged = [...options];
  for (const container of current) {
    if (!merged.some((option) => option.id === container.id)) {
      merged.push({
        ...container,
        name: `${container.name} (inactivo)`,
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

/** Module-scope field error node. Declared outside `StudyForm` so the
 *  `react-hooks/static-components` rule does not treat it as a component
 *  re-created on every render; the current error map is passed explicitly. */
function FieldErrorFor({
  name,
  fieldErrors,
}: {
  name: string;
  fieldErrors: Record<string, string>;
}) {
  return <FieldError>{fieldErrors[name]}</FieldError>;
}

export interface StudyFormProps {
  /** Present → edit mode (pre-fill + submitUpdateStudy); absent → create. */
  initialValues?: StudyRow;
  options: StudyFormOptions;
  /** Ref to the code input. The hosting dialog passes the same ref it gives
   *  `ModalDialog`'s `initialFocus` so keyboard users land on the first field. */
  firstFieldRef?: React.RefObject<HTMLInputElement | null>;
  /** Called when the submission succeeds — the hosting dialog auto-closes. */
  onSuccess?: () => void;
  /** When provided, renders a "Cancelar" button beside the submit. */
  onCancel?: () => void;
}

export function StudyForm({
  initialValues,
  options,
  firstFieldRef,
  onSuccess,
  onCancel,
}: StudyFormProps) {
  const isEdit = initialValues !== undefined;
  const schema = isEdit ? studyUpdateSchema : studyCreateSchema;

  const sampleTypeOptions = isEdit
    ? withCurrentRef(options.sampleTypes, initialValues.sampleType)
    : options.sampleTypes;
  const methodOptions = isEdit
    ? withCurrentRef(options.methods, initialValues.method)
    : options.methods;
  const techniqueOptions = isEdit
    ? withCurrentRef(options.techniques, initialValues.technique)
    : options.techniques;
  const equipmentOptions = isEdit
    ? withCurrentRef(options.equipment, initialValues.equipment)
    : options.equipment;
  const containerOptions = isEdit
    ? withCurrentContainers(options.containers, initialValues.containers)
    : options.containers;

  async function studyFormAction(
    _previous: StudyFormState,
    formData: FormData,
  ): Promise<StudyFormState> {
    const raw: Record<string, unknown> = {
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      area: String(formData.get("area") ?? ""),
      sampleTypeId: String(formData.get("sampleTypeId") ?? ""),
      methodId: String(formData.get("methodId") ?? ""),
      techniqueId: String(formData.get("techniqueId") ?? ""),
      equipmentId: String(formData.get("equipmentId") ?? ""),
      patientConditions: String(formData.get("patientConditions") ?? ""),
      processDays: String(formData.get("processDays") ?? ""),
      price: String(formData.get("price") ?? ""),
      tax: formData.get("tax") === "on",
      printMethod: formData.get("printMethod") === "on",
      printTechnique: formData.get("printTechnique") === "on",
      printEquipment: formData.get("printEquipment") === "on",
      printSample: formData.get("printSample") === "on",
      containerIds: formData
        .getAll("containerIds")
        .map((value) => String(value)),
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
      ? await submitUpdateStudy(formData)
      : await submitCreateStudy(formData);
    if (result.ok) {
      return {
        ok: true,
        message: isEdit
          ? "Cambios guardados correctamente."
          : "Estudio creado correctamente.",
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
          : (result.message ?? "No se pudo guardar el estudio."),
      fieldErrors,
    };
  }

  const [state, formAction, isPending] = useActionState(
    studyFormAction,
    initialState,
  );

  // Auto-close the hosting dialog on success. Validation failures keep the
  // dialog open with field errors; the dialog remounts the form fresh
  // (initialState, ok: false) on every open, so this fires at most once per
  // successful submission.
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

        <Field data-invalid={Boolean(state.fieldErrors.area)}>
          <FieldLabel htmlFor="area">Área</FieldLabel>
          <FieldContent>
            <Input
              id="area"
              name="area"
              defaultValue={initialValues?.area ?? ""}
              aria-invalid={Boolean(state.fieldErrors.area)}
            />
            <FieldErrorFor name="area" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.sampleTypeId)}>
          <FieldLabel htmlFor="sampleTypeId">Tipo de muestra</FieldLabel>
          <FieldContent>
            <Select
              id="sampleTypeId"
              name="sampleTypeId"
              defaultValue={initialValues?.sampleTypeId ?? ""}
              aria-invalid={Boolean(state.fieldErrors.sampleTypeId)}
            >
              {sampleTypeOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="sampleTypeId" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.methodId)}>
          <FieldLabel htmlFor="methodId">Método</FieldLabel>
          <FieldContent>
            <Select
              id="methodId"
              name="methodId"
              defaultValue={initialValues?.methodId ?? ""}
              aria-invalid={Boolean(state.fieldErrors.methodId)}
            >
              {methodOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="methodId" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.techniqueId)}>
          <FieldLabel htmlFor="techniqueId">Técnica</FieldLabel>
          <FieldContent>
            <Select
              id="techniqueId"
              name="techniqueId"
              defaultValue={initialValues?.techniqueId ?? ""}
              aria-invalid={Boolean(state.fieldErrors.techniqueId)}
            >
              {techniqueOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="techniqueId" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.equipmentId)}>
          <FieldLabel htmlFor="equipmentId">Equipo</FieldLabel>
          <FieldContent>
            <Select
              id="equipmentId"
              name="equipmentId"
              defaultValue={initialValues?.equipmentId ?? ""}
              aria-invalid={Boolean(state.fieldErrors.equipmentId)}
            >
              <option value="">Sin equipo</option>
              {equipmentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="equipmentId" fieldErrors={state.fieldErrors} />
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
            <FieldErrorFor name="patientConditions" fieldErrors={state.fieldErrors} />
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
            <FieldErrorFor name="processDays" fieldErrors={state.fieldErrors} />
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

        <Field orientation="horizontal">
          <Checkbox
            id="tax"
            name="tax"
            defaultChecked={initialValues?.tax ?? false}
          />
          <FieldLabel htmlFor="tax">IVA</FieldLabel>
        </Field>

        <Field orientation="horizontal">
          <Checkbox
            id="printMethod"
            name="printMethod"
            defaultChecked={initialValues?.printMethod ?? false}
          />
          <FieldLabel htmlFor="printMethod">Imprimir método</FieldLabel>
        </Field>

        <Field orientation="horizontal">
          <Checkbox
            id="printTechnique"
            name="printTechnique"
            defaultChecked={initialValues?.printTechnique ?? false}
          />
          <FieldLabel htmlFor="printTechnique">Imprimir técnica</FieldLabel>
        </Field>

        <Field orientation="horizontal">
          <Checkbox
            id="printEquipment"
            name="printEquipment"
            defaultChecked={initialValues?.printEquipment ?? false}
          />
          <FieldLabel htmlFor="printEquipment">Imprimir equipo</FieldLabel>
        </Field>

        <Field orientation="horizontal">
          <Checkbox
            id="printSample"
            name="printSample"
            defaultChecked={initialValues?.printSample ?? false}
          />
          <FieldLabel htmlFor="printSample">Imprimir muestra</FieldLabel>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.containerIds)}>
          <FieldLabel htmlFor="containerIds">Recipientes</FieldLabel>
          <FieldContent>
            <Select
              id="containerIds"
              name="containerIds"
              multiple
              size={Math.min(Math.max(containerOptions.length, 4), 8)}
              defaultValue={initialValues?.containerIds ?? []}
              className="h-auto py-1.5"
              aria-invalid={Boolean(state.fieldErrors.containerIds)}
            >
              {containerOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <FieldErrorFor name="containerIds" fieldErrors={state.fieldErrors} />
          </FieldContent>
        </Field>

        {state.message ? (
          <p
            data-testid="study-form-message"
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
                : "Crear estudio"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
