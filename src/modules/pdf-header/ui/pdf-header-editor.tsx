"use client";

/**
 * Results-PDF header editor (Story 2.6, slice 2/2 — FR-11). Controlled form
 * beside a live `PdfHeaderPreview`: typing or choosing a logo updates the
 * preview immediately using the same `buildPdfHeaderViewModel` +
 * `PDF_HEADER_LAYOUT` contract Epic 7's PDF template consumes. Submitting goes
 * through the `"use server"` wrapper (`submitSavePdfHeader`); after a
 * successful save the wrapper revalidates the page so the persisted header
 * and logo data URL arrive as fresh `initialHeader` props while the form
 * keeps the same visible values. Field errors render inline (Spanish);
 * server-side logo/field errors appear in the same form.
 *
 * Controlled state (rather than uncontrolled defaultValue) avoids React's
 * post-action reset on rejected forms and lets the preview track the draft
 * exactly. The logo `File` itself is read by the action wrapper from FormData;
 * the client reads it only to show an immediate preview / quick size hint
 * (the server re-validates magic bytes and size authoritatively).
 */
import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  PDF_HEADER_LOGO_ACCEPT,
  PDF_HEADER_LOGO_MAX_BYTES,
  PDF_HEADER_LOGO_TYPES,
  LOGO_INVALID_MESSAGE,
  LOGO_TOO_LARGE_MESSAGE,
} from "../pdf-header-logo";
import {
  buildPdfHeaderViewModel,
  PDF_HEADER_LAYOUT as L,
} from "../pdf-header-layout";
import { pdfHeaderFieldsSchema } from "../pdf-header-schemas";
import { submitSavePdfHeader } from "../server/submit-save-pdf-header.action";
import { PdfHeaderPreview } from "./pdf-header-preview";

export interface PdfHeaderEditorData {
  labName: string;
  address: string | null;
  phone: string | null;
  legalCaptions: string | null;
  responsibleName: string | null;
  responsibleLicense: string | null;
  logoSrc: string | null;
  hasLogo: boolean;
  isConfigured: boolean;
}

interface EditorState {
  ok: boolean;
  message: string;
  fieldErrors: Record<string, string>;
}

const INITIAL_STATE: EditorState = {
  ok: false,
  message: "",
  fieldErrors: {},
};

const TEXTAREA_CLASS =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

const KNOWN_FIELDS = new Set<string>([
  "labName",
  "address",
  "phone",
  "legalCaptions",
  "responsibleName",
  "responsibleLicense",
]);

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

function isAllowedLogoType(type: string): boolean {
  return (PDF_HEADER_LOGO_TYPES as readonly string[]).includes(type);
}

export function PdfHeaderEditor({
  initialHeader,
}: {
  initialHeader: PdfHeaderEditorData;
}) {
  const [labName, setLabName] = useState(initialHeader.labName);
  const [address, setAddress] = useState(initialHeader.address ?? "");
  const [phone, setPhone] = useState(initialHeader.phone ?? "");
  const [legalCaptions, setLegalCaptions] = useState(
    initialHeader.legalCaptions ?? "",
  );
  const [responsibleName, setResponsibleName] = useState(
    initialHeader.responsibleName ?? "",
  );
  const [responsibleLicense, setResponsibleLicense] = useState(
    initialHeader.responsibleLicense ?? "",
  );
  const [removeLogo, setRemoveLogo] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [localLogoError, setLocalLogoError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const existingLogoSrc =
    removeLogo ? null : (logoPreview ?? initialHeader.logoSrc);

  const previewModel = buildPdfHeaderViewModel({
    labName,
    address: address || null,
    phone: phone || null,
    legalCaptions: legalCaptions || null,
    responsibleName: responsibleName || null,
    responsibleLicense: responsibleLicense || null,
    hasLogo: Boolean(existingLogoSrc),
  });

  async function saveAction(
    _previous: EditorState,
    formData: FormData,
  ): Promise<EditorState> {
    const parsed = pdfHeaderFieldsSchema.safeParse({
      labName,
      address,
      phone,
      legalCaptions,
      responsibleName,
      responsibleLicense,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message: "",
        fieldErrors: collectFieldErrors(parsed.error.issues),
      };
    }

    const result = await submitSavePdfHeader(formData);
    if (result.ok) {
      // The wrapper revalidates the page, so the persisted logo arrives as
      // fresh `initialHeader.logoSrc`; drop the local preview URL.
      setLogoPreview(null);
      setRemoveLogo(false);
      setLocalLogoError(null);
      if (logoInputRef.current) logoInputRef.current.value = "";
      return {
        ok: true,
        message: "Encabezado guardado correctamente.",
        fieldErrors: {},
      };
    }

    const fieldErrors = result.fieldErrors ?? {};
    return {
      ok: false,
      message:
        Object.keys(fieldErrors).length > 0
          ? ""
          : (result.message ?? "No se pudo guardar el encabezado."),
      fieldErrors,
    };
  }

  const [state, formAction, isPending] = useActionState(
    saveAction,
    INITIAL_STATE,
  );

  function handleLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setLocalLogoError(null);
    if (!file) {
      setLogoPreview(null);
      return;
    }
    if (file.size > PDF_HEADER_LOGO_MAX_BYTES) {
      setLocalLogoError(LOGO_TOO_LARGE_MESSAGE);
      setLogoPreview(null);
      return;
    }
    if (file.type && !isAllowedLogoType(file.type)) {
      setLocalLogoError(LOGO_INVALID_MESSAGE);
      setLogoPreview(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoPreview(
        typeof reader.result === "string" ? reader.result : null,
      );
    };
    reader.readAsDataURL(file);
    setRemoveLogo(false);
  }

  function handleRemoveLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const checked = event.target.checked;
    setRemoveLogo(checked);
    if (checked) {
      setLogoPreview(null);
      setLocalLogoError(null);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  }

  const logoError = state.fieldErrors.logo ?? localLogoError ?? "";
  const canRemoveLogo = Boolean(existingLogoSrc || initialHeader.logoSrc);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>Encabezado del PDF</CardTitle>
          <CardDescription>
            Configura la identidad del laboratorio y el texto legal que
            aparecerá en los resultados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} noValidate data-testid="pdf-header-form">
            <FieldGroup>
              <Field data-invalid={Boolean(state.fieldErrors.labName)}>
                <FieldLabel htmlFor="labName">Nombre del laboratorio</FieldLabel>
                <FieldContent>
                  <Input
                    id="labName"
                    name="labName"
                    value={labName}
                    onChange={(event) => setLabName(event.target.value)}
                    aria-invalid={Boolean(state.fieldErrors.labName)}
                  />
                  <FieldErrorFor
                    name="labName"
                    fieldErrors={state.fieldErrors}
                  />
                </FieldContent>
              </Field>

              <Field data-invalid={Boolean(state.fieldErrors.address)}>
                <FieldLabel htmlFor="address">Dirección</FieldLabel>
                <FieldContent>
                  <textarea
                    id="address"
                    name="address"
                    rows={2}
                    className={TEXTAREA_CLASS}
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    aria-invalid={Boolean(state.fieldErrors.address)}
                  />
                  <FieldErrorFor
                    name="address"
                    fieldErrors={state.fieldErrors}
                  />
                </FieldContent>
              </Field>

              <Field data-invalid={Boolean(state.fieldErrors.phone)}>
                <FieldLabel htmlFor="phone">Teléfono</FieldLabel>
                <FieldContent>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    aria-invalid={Boolean(state.fieldErrors.phone)}
                  />
                  <FieldErrorFor
                    name="phone"
                    fieldErrors={state.fieldErrors}
                  />
                </FieldContent>
              </Field>

              <Field data-invalid={Boolean(state.fieldErrors.legalCaptions)}>
                <FieldLabel htmlFor="legalCaptions">Leyendas legales</FieldLabel>
                <FieldContent>
                  <textarea
                    id="legalCaptions"
                    name="legalCaptions"
                    rows={4}
                    className={TEXTAREA_CLASS}
                    value={legalCaptions}
                    onChange={(event) => setLegalCaptions(event.target.value)}
                    aria-invalid={Boolean(state.fieldErrors.legalCaptions)}
                  />
                  <FieldErrorFor
                    name="legalCaptions"
                    fieldErrors={state.fieldErrors}
                  />
                </FieldContent>
              </Field>

              <Field data-invalid={Boolean(state.fieldErrors.responsibleName)}>
                <FieldLabel htmlFor="responsibleName">
                  Químico responsable
                </FieldLabel>
                <FieldContent>
                  <Input
                    id="responsibleName"
                    name="responsibleName"
                    value={responsibleName}
                    onChange={(event) =>
                      setResponsibleName(event.target.value)
                    }
                    aria-invalid={Boolean(state.fieldErrors.responsibleName)}
                  />
                  <FieldErrorFor
                    name="responsibleName"
                    fieldErrors={state.fieldErrors}
                  />
                </FieldContent>
              </Field>

              <Field
                data-invalid={Boolean(state.fieldErrors.responsibleLicense)}
              >
                <FieldLabel htmlFor="responsibleLicense">
                  Cédula profesional
                </FieldLabel>
                <FieldContent>
                  <Input
                    id="responsibleLicense"
                    name="responsibleLicense"
                    value={responsibleLicense}
                    onChange={(event) =>
                      setResponsibleLicense(event.target.value)
                    }
                    aria-invalid={Boolean(state.fieldErrors.responsibleLicense)}
                  />
                  <FieldErrorFor
                    name="responsibleLicense"
                    fieldErrors={state.fieldErrors}
                  />
                </FieldContent>
              </Field>

              <Field data-invalid={Boolean(logoError)}>
                <FieldLabel htmlFor="logo">Logo del laboratorio</FieldLabel>
                <FieldContent>
                  <Input
                    id="logo"
                    name="logo"
                    type="file"
                    accept={PDF_HEADER_LOGO_ACCEPT}
                    ref={logoInputRef}
                    onChange={handleLogoChange}
                    aria-invalid={Boolean(logoError)}
                    className="h-auto py-1.5"
                  />
                  <p className="text-xs text-brand-muted">
                    PNG, JPG o WebP · máximo 512 KB.
                  </p>
                  {logoError ? <FieldError>{logoError}</FieldError> : null}
                </FieldContent>
              </Field>

              {canRemoveLogo ? (
                <Field orientation="horizontal">
                  <Checkbox
                    id="removeLogo"
                    name="removeLogo"
                    checked={removeLogo}
                    onChange={handleRemoveLogoChange}
                  />
                  <FieldLabel htmlFor="removeLogo">Quitar logo</FieldLabel>
                </Field>
              ) : null}

              {state.message ? (
                <p
                  data-testid="pdf-header-message"
                  role={state.ok ? "status" : "alert"}
                  className={
                    state.ok
                      ? "text-sm font-medium text-brand-ok-text"
                      : "text-sm font-medium text-brand-error-text"
                  }
                >
                  {state.message}
                </p>
              ) : null}

              <div className="mt-2 flex justify-end">
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Guardando..." : "Guardar encabezado"}
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Vista previa</CardTitle>
          <CardDescription>
            Así se verá el encabezado en el PDF de resultados.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <div style={{ minWidth: L.pageWidthPx }}>
            <PdfHeaderPreview
              header={previewModel}
              logoSrc={existingLogoSrc}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
