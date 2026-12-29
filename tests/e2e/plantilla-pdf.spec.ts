/**
 * Story 2.6 (slice 2/2) — the "Plantilla PDF" admin configuration surface.
 * Exercises the user-visible flow end to end against the real server harness:
 * the ninth hub card with its 0/1 count, the static
 * `/configuracion/plantilla-pdf` route, live preview updates while typing and
 * choosing a real PNG logo, save + reload persistence, the shared preview
 * showing the persisted logo (naturalWidth > 0) and legal/responsible lines,
 * owner-client verification of the stored bytes and `PDF_HEADER_*` audit
 * rows (author, timestamp, before/after, no binary), editing + "Quitar logo",
 * invalid logo and empty lab name errors saving nothing, the non-admin 404
 * gate, and the unauthenticated redirect.
 *
 * Pattern: `tests/e2e/paquetes.spec.ts` (seed tenant/user through the owner
 * client, sign in through the real `/sign-in` UI, drive the rendered page).
 */
import { expect, test, type Page } from "@playwright/test";
import { seedTenant, seedUser, withOwnerClient } from "./seed";
import { PNG_LOGO_BASE64 } from "../integration/catalog/pdf-header-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";
const PORT = process.env.E2E_PORT ?? "3100";
const PNG_BUFFER = Buffer.from(PNG_LOGO_BASE64, "base64");

function tenantUrl(slug: string, pathName = "/sign-in"): string {
  return `http://${slug}.localhost:${PORT}${pathName}`;
}

async function signInViaUi(
  page: Page,
  slug: string,
  email: string,
): Promise<void> {
  await page.goto(tenantUrl(slug));
  await page.getByLabel(/correo o nickname/i).fill(email);
  await page.getByLabel(/^contraseña$/i).fill(PASSWORD);
  await page.getByRole("button", { name: /iniciar sesión/i }).click();
  await expect(page).toHaveURL(/\/inicio$/);
}

test.describe("Plantilla PDF admin (Story 2.6)", () => {
  test("an admin sees the Plantilla PDF hub card with 0 elementos before configuring", async ({
    page,
  }) => {
    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion"));

    for (const label of [
      "Métodos",
      "Técnicas",
      "Equipos",
      "Recipientes",
      "Tipos de Muestra",
      "Estudios",
      "Analitos",
      "Paquetes",
      "Plantilla PDF",
    ]) {
      await expect(
        page.getByRole("heading", { name: label, level: 2 }),
      ).toBeVisible();
    }

    const card = page.getByRole("link", { name: /^plantilla pdf/i });
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("href", "/configuracion/plantilla-pdf");
    await expect(card).toContainText("0 elementos");
  });

  test("an admin configures the header with a live preview, uploads a logo, edits and removes it with audit", async ({
    page,
  }) => {
    const stamp = Date.now();
    const labName = `Laboratorio Clínico Quimia ${stamp}`;
    const updatedPhone = "55 0000 1111";

    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/plantilla-pdf"));

    await expect(
      page.getByRole("heading", { name: "Plantilla PDF", level: 1 }),
    ).toBeVisible();
    const preview = page.getByTestId("pdf-header-preview");
    await expect(preview).toBeVisible();
    await expect(preview.getByText("Nombre del laboratorio")).toBeVisible();

    // Live preview updates as the admin types (before saving).
    await page.getByLabel(/^nombre del laboratorio$/i).fill(labName);
    await page
      .getByLabel(/^dirección$/i)
      .fill("Av. Reforma 123\nCol. Centro\nCDMX");
    await page.getByLabel(/^teléfono$/i).fill("55 1234 5678");
    await page
      .getByLabel(/^leyendas legales$/i)
      .fill("Este resultado no debe utilizarse para diagnóstico.\nNOM-024-SSA3");
    await page.getByLabel(/^químico responsable$/i).fill("Dra. Ana Pérez");
    await page.getByLabel(/^cédula profesional$/i).fill("1234567");

    await expect(preview).toContainText(labName);
    await expect(preview).toContainText("Av. Reforma 123");
    await expect(preview).toContainText("Col. Centro");
    await expect(preview).toContainText("Tel. 55 1234 5678");
    await expect(preview).toContainText("Dra. Ana Pérez");
    await expect(preview).toContainText("Céd. prof. 1234567");
    await expect(preview).toContainText(
      "Este resultado no debe utilizarse para diagnóstico.",
    );
    await expect(preview).toContainText("NOM-024-SSA3");
    await expect(preview.getByText("Nombre del laboratorio")).toHaveCount(0);

    // Choosing a real PNG logo updates the preview image live.
    await page.getByLabel(/^logo del laboratorio$/i).setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: PNG_BUFFER,
    });
    const logo = preview.getByAltText("Logo del laboratorio");
    await expect(logo).toBeVisible();
    await expect
      .poll(async () =>
        logo.evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);

    // Save: success message, persisted values + logo remain in the preview.
    await page.getByRole("button", { name: /guardar encabezado/i }).click();
    await expect(page.getByTestId("pdf-header-message")).toHaveText(
      "Encabezado guardado correctamente.",
    );
    await expect(preview).toContainText(labName);
    await expect(preview.getByAltText("Logo del laboratorio")).toBeVisible();
    await expect
      .poll(async () =>
        preview
          .getByAltText("Logo del laboratorio")
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);

    // Reload: persisted form values and logo data URL render from the DB.
    await page.reload();
    await expect(page.getByLabel(/^nombre del laboratorio$/i)).toHaveValue(
      labName,
    );
    await expect(page.getByLabel(/^dirección$/i)).toHaveValue(
      "Av. Reforma 123\nCol. Centro\nCDMX",
    );
    await expect(page.getByLabel(/^teléfono$/i)).toHaveValue("55 1234 5678");
    await expect(page.getByLabel(/^químico responsable$/i)).toHaveValue(
      "Dra. Ana Pérez",
    );
    await expect(page.getByLabel(/^cédula profesional$/i)).toHaveValue(
      "1234567",
    );
    const reloadedPreview = page.getByTestId("pdf-header-preview");
    await expect(reloadedPreview).toContainText(labName);
    await expect(reloadedPreview).toContainText("NOM-024-SSA3");
    await expect(
      reloadedPreview.getByAltText("Logo del laboratorio"),
    ).toBeVisible();
    await expect
      .poll(async () =>
        reloadedPreview
          .getByAltText("Logo del laboratorio")
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);

    // Verify stored bytes + PDF_HEADER_CREATED audit through the owner client.
    await withOwnerClient(async (client) => {
      const { rows: headers } = await client.query<{
        id: string;
        logoData: Buffer | null;
        logoMimeType: string | null;
        logoFileName: string | null;
      }>(
        `SELECT id, "logoData", "logoMimeType", "logoFileName"
           FROM "pdf_header" WHERE "tenantId" = $1`,
        [tenant.tenantId],
      );
      expect(headers).toHaveLength(1);
      const header = headers[0];
      expect(header.logoMimeType).toBe("image/png");
      expect(header.logoFileName).toBe("logo.png");
      expect(header.logoData).not.toBeNull();
      expect(Buffer.compare(header.logoData!, PNG_BUFFER)).toBe(0);

      const { rows: audits } = await client.query<{
        entity: string;
        entityId: string;
        action: string;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
        actorUserId: string;
        createdAt: Date | string;
      }>(
        `SELECT entity, "entityId", action, before, after, "actorUserId", "createdAt"
           FROM "audit_log"
          WHERE entity = 'PdfHeader' AND "entityId" = $1
            AND action IN ('PDF_HEADER_CREATED', 'PDF_HEADER_UPDATED')`,
        [header.id],
      );
      expect(audits).toHaveLength(1);
      const created = audits[0];
      expect(created).toMatchObject({
        entity: "PdfHeader",
        entityId: header.id,
        action: "PDF_HEADER_CREATED",
        before: null,
        after: {
          labName,
          phone: "55 1234 5678",
          hasLogo: true,
          logoMimeType: "image/png",
          logoFileName: "logo.png",
        },
        actorUserId: admin.userId,
      });
      expect(created.createdAt).toBeTruthy();
      expect(Number.isNaN(new Date(created.createdAt).getTime())).toBe(false);
    });

    // Edit phone and remove the logo; preview updates and DB clears logo.
    await page.getByLabel(/^teléfono$/i).fill(updatedPhone);
    await page.getByLabel(/^quitar logo$/i).check();
    await expect(
      reloadedPreview.getByAltText("Logo del laboratorio"),
    ).toHaveCount(0);
    await page.getByRole("button", { name: /guardar encabezado/i }).click();
    await expect(page.getByTestId("pdf-header-message")).toHaveText(
      "Encabezado guardado correctamente.",
    );
    await expect(reloadedPreview).toContainText(`Tel. ${updatedPhone}`);
    await expect(
      reloadedPreview.getByAltText("Logo del laboratorio"),
    ).toHaveCount(0);

    await withOwnerClient(async (client) => {
      const { rows: headers } = await client.query<{
        id: string;
        phone: string | null;
        logoData: Buffer | null;
        logoMimeType: string | null;
        logoFileName: string | null;
      }>(
        `SELECT id, phone, "logoData", "logoMimeType", "logoFileName"
           FROM "pdf_header" WHERE "tenantId" = $1`,
        [tenant.tenantId],
      );
      expect(headers).toHaveLength(1);
      expect(headers[0]).toMatchObject({
        phone: updatedPhone,
        logoData: null,
        logoMimeType: null,
        logoFileName: null,
      });

      const { rows: updates } = await client.query<{
        action: string;
        before: Record<string, unknown>;
        after: Record<string, unknown>;
        actorUserId: string;
      }>(
        `SELECT action, before, after, "actorUserId"
           FROM "audit_log"
          WHERE entity = 'PdfHeader' AND "entityId" = $1
            AND action = 'PDF_HEADER_UPDATED'`,
        [headers[0].id],
      );
      expect(updates).toHaveLength(1);
      expect(updates[0]).toMatchObject({
        action: "PDF_HEADER_UPDATED",
        before: { phone: "55 1234 5678", hasLogo: true },
        after: { phone: updatedPhone, hasLogo: false },
        actorUserId: admin.userId,
      });
    });

    // Hub card now shows 1 elemento for the configured tenant.
    await page.goto(tenantUrl(tenant.slug, "/configuracion"));
    const card = page.getByRole("link", { name: /^plantilla pdf/i });
    await expect(card).toContainText("1 elemento");
  });

  test("empty lab name and invalid logo bytes show errors and save nothing", async ({
    page,
  }) => {
    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/plantilla-pdf"));
    const form = page.getByTestId("pdf-header-form");

    // Empty lab name → client-side inline validation error, no request.
    await form.getByRole("button", { name: /guardar encabezado/i }).click();
    await expect(
      form.getByText("Ingresa el nombre del laboratorio."),
    ).toBeVisible();

    // Fill a valid lab name; select a plain-text file as a logo.
    await page.getByLabel(/^nombre del laboratorio$/i).fill("LAB INVALIDO");
    const logoInput = page.getByLabel(/^logo del laboratorio$/i);

    await logoInput.setInputFiles({
      name: "logo.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not an image"),
    });
    await expect(
      form.getByText("El logo debe ser una imagen PNG, JPG o WebP válida."),
    ).toBeVisible();

    // Spoofed PNG (declared image/png, magic bytes are text) → server rejects.
    await logoInput.setInputFiles({
      name: "falso.png",
      mimeType: "image/png",
      buffer: Buffer.from("plain text pretending to be a png"),
    });
    await form.getByRole("button", { name: /guardar encabezado/i }).click();
    await expect(
      form.getByText("El logo debe ser una imagen PNG, JPG o WebP válida."),
    ).toBeVisible();
    await expect(page.getByTestId("pdf-header-message")).toHaveCount(0);
    await expect(page.getByLabel(/^nombre del laboratorio$/i)).toHaveValue(
      "LAB INVALIDO",
    );

    await withOwnerClient(async (client) => {
      const { rows: headers } = await client.query(
        `SELECT id FROM "pdf_header" WHERE "tenantId" = $1`,
        [tenant.tenantId],
      );
      expect(headers).toHaveLength(0);
      const { rows: audits } = await client.query(
        `SELECT id FROM "audit_log"
          WHERE entity = 'PdfHeader' AND "tenantId" = $1
            AND action LIKE 'PDF_HEADER_%'`,
        [tenant.tenantId],
      );
      expect(audits).toHaveLength(0);
    });
  });

  test("a non-admin gets 404 on the PDF header route", async ({ page }) => {
    const { tenant, quimico } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const quimico = await seedUser(
        client,
        tenant.tenantId,
        PASSWORD,
        "quimico",
      );
      return { tenant, quimico };
    });

    await signInViaUi(page, tenant.slug, quimico.email);
    const response = await page.goto(
      tenantUrl(tenant.slug, "/configuracion/plantilla-pdf"),
    );
    expect(response?.status()).toBe(404);
  });

  test("an unauthenticated visit to /configuracion/plantilla-pdf redirects to /sign-in", async ({
    page,
  }) => {
    const { tenant } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      return { tenant };
    });

    await page.goto(tenantUrl(tenant.slug, "/configuracion/plantilla-pdf"));
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});
