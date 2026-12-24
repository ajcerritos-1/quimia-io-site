"use client";

/**
 * Sign-in form (Phase 6.6, design.md "File Changes"). Client-side Zod
 * validation for empty/malformed input (ordinary form UX, not an AC-4
 * concern); on submit, calls `submitSignIn` (the Server Action wrapping
 * `signIn()` from `sign-in.action.ts`, PR 4a). Any AUTH failure — wrong
 * password, inactive user, inactive/unknown tenant, unknown identifier —
 * renders the exact same single generic message, with no field-specific
 * hint (AC-4). Built on this repo's Base UI-flavored shadcn primitives
 * (`Field`/`Input`/`Label`/`Button` under `src/components/ui`).
 *
 * Post-sign-in redirect: on success the user lands on `/inicio` (the
 * workspace), NOT on `/` (the public landing) — and not on this page's
 * static success marker either. The redirect is deliberately CLIENT-side
 * and effect-driven: `submitSignIn` keeps returning its plain `{ok:true}`
 * shape (no server-side `redirect()` throw, no change to its contract), the
 * success marker renders as the transient success signal, and a `useEffect`
 * then navigates. Story 1.5's Dev Notes warned that an instant redirect
 * racing the `sign-in-success` marker would make e2e assertions on that
 * marker flaky — the tests were updated in the same change to assert the
 * resulting URL (`/inicio`), which is deterministic, so no race remains.
 *
 * UI redesign (2026-12-24): Spanish copy matching the rest of the product,
 * pill inputs with leading icons, accessible password visibility toggle,
 * inline spinner while pending, and the generic auth error in a semantic
 * alert box. The server-returned message ("Invalid credentials.") is shown
 * verbatim: it is the AC-4 API contract verified by integration tests. All
 * ids, names, autoComplete hints, Zod rules, action calls and data-testids
 * are unchanged.
 */
import { useEffect, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  User,
} from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { submitSignIn } from "../server/submit-sign-in.action";

const signInSchema = z.object({
  identifier: z.string().min(1, "Ingresa tu correo o nickname."),
  password: z.string().min(1, "Ingresa tu contraseña."),
});

interface SignInFormState {
  ok: boolean;
  message: string;
  fieldErrors: { identifier?: string; password?: string };
}

const initialState: SignInFormState = {
  ok: false,
  message: "",
  fieldErrors: {},
};

async function signInFormAction(
  _previous: SignInFormState,
  formData: FormData,
): Promise<SignInFormState> {
  const parsed = signInSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const fieldErrors: SignInFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === "identifier" || field === "password") {
        fieldErrors[field] ??= issue.message;
      }
    }
    return { ok: false, message: "", fieldErrors };
  }

  const result = await submitSignIn(parsed.data);
  if (result.ok) {
    return { ok: true, message: "", fieldErrors: {} };
  }
  return { ok: false, message: result.message, fieldErrors: {} };
}

export function SignInForm() {
  const [state, formAction, isPending] = useActionState(
    signInFormAction,
    initialState,
  );
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();

  // Post-sign-in redirect: land on the workspace (`/inicio`) once the
  // success state renders. Client-side by design (see the header comment) —
  // the server action's contract is untouched, and the e2e suite asserts
  // the resulting URL, never the transient success marker, so this
  // navigation cannot race an assertion.
  useEffect(() => {
    if (state.ok) router.replace("/inicio");
  }, [state.ok, router]);

  if (state.ok) {
    return (
      <div className="flex items-center gap-2.5 rounded-md border border-brand-ok/25 bg-brand-ok/10 px-4 py-3 text-sm font-medium text-brand-ok-text animate-fade-in">
        <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
        <p data-testid="sign-in-success" role="status">
          Sesión iniciada correctamente. Redirigiendo…
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate>
      <FieldGroup className="gap-5">
        <Field data-invalid={Boolean(state.fieldErrors.identifier)}>
          <FieldLabel htmlFor="identifier">Correo o nickname</FieldLabel>
          <FieldContent className="gap-1.5">
            <div className="relative">
              <User
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-brand-muted/70"
              />
              <Input
                id="identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="tu@laboratorio.mx"
                className="h-11 pr-4 pl-11"
                aria-invalid={Boolean(state.fieldErrors.identifier)}
              />
            </div>
            <FieldError className="pl-4">
              {state.fieldErrors.identifier}
            </FieldError>
          </FieldContent>
        </Field>

        <Field data-invalid={Boolean(state.fieldErrors.password)}>
          <FieldLabel htmlFor="password">Contraseña</FieldLabel>
          <FieldContent className="gap-1.5">
            <div className="relative">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-brand-muted/70"
              />
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                className="h-11 pr-12 pl-11"
                aria-invalid={Boolean(state.fieldErrors.password)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={
                  showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                }
                aria-pressed={showPassword}
                className="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-brand-muted outline-none transition-colors hover:bg-brand-surface-sunken hover:text-brand-navy focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" className="size-4" />
                ) : (
                  <Eye aria-hidden="true" className="size-4" />
                )}
              </button>
            </div>
            <FieldError className="pl-4">
              {state.fieldErrors.password}
            </FieldError>
          </FieldContent>
        </Field>

        {/*
          AC-4: exactly ONE generic message, never tied to a specific
          field — deliberately not rendered via <FieldError>, which is
          scoped per-field.
        */}
        {state.message ? (
          <div
            data-testid="sign-in-error"
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-brand-error/25 bg-brand-error/10 px-3.5 py-3 text-sm font-medium text-brand-error-text animate-fade-in"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <p>{state.message}</p>
          </div>
        ) : null}

        <Button
          type="submit"
          size="lg"
          disabled={isPending}
          className="h-11 w-full text-sm"
        >
          {isPending ? (
            <>
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              Ingresando…
            </>
          ) : (
            "Iniciar sesión"
          )}
        </Button>
      </FieldGroup>
    </form>
  );
}
