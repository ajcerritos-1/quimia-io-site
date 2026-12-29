/**
 * Story 2.5 (slice 2/2) — the "Paquetes" admin CRUD surface. Exercises the
 * user-visible flow end to end against the real server harness: the eighth
 * hub card with its active count, the static `/configuracion/paquetes` route,
 * create with the study multi-select (at least two distinct studies), the
 * edit pre-fill and update, lifecycle badge flips, the client-side study
 * validation and duplicate-code server error, the inactive current-study
 * label `(inactivo)`, the non-admin 404 gate, and the unauthenticated
 * redirect.
 *
 * Pattern: `tests/e2e/estudios.spec.ts` (seed tenant/user/studies through the
 * owner client, sign in through the real `/sign-in` UI, drive the page).
 */
import { expect, test, type Page } from "@playwright/test";
import { seedTenant, seedUser, withOwnerClient } from "./seed";
import {
  insertPackage,
  insertStudy,
  linkStudy,
  seedCatalogs,
} from "../integration/catalog/package-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";
const PORT = process.env.E2E_PORT ?? "3100";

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

test.describe("Paquetes admin CRUD (Story 2.5)", () => {
  test("an admin sees the Paquetes hub card with its active count beside the other cards", async ({
    page,
  }) => {
    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      const cat = await seedCatalogs(client, tenant.tenantId);
      const s1 = await insertStudy(client, tenant.tenantId, cat, {
        name: "HUB STUDY ONE",
      });
      const s2 = await insertStudy(client, tenant.tenantId, cat, {
        name: "HUB STUDY TWO",
      });
      for (const name of ["ALFA PAQUETE", "BETA PAQUETE", "GAMMA PAQUETE"]) {
        const pkgId = await insertPackage(client, tenant.tenantId, { name });
        await linkStudy(client, tenant.tenantId, pkgId, s1);
        await linkStudy(client, tenant.tenantId, pkgId, s2);
      }
      const inactive = await insertPackage(client, tenant.tenantId, {
        name: "DELTA PAQUETE",
        isActive: false,
      });
      await linkStudy(client, tenant.tenantId, inactive, s1);
      await linkStudy(client, tenant.tenantId, inactive, s2);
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
    ]) {
      await expect(
        page.getByRole("heading", { name: label, level: 2 }),
      ).toBeVisible();
    }

    const paquetesCard = page.getByRole("link", { name: /^paquetes/i });
    await expect(paquetesCard).toBeVisible();
    await expect(paquetesCard).toHaveAttribute(
      "href",
      "/configuracion/paquetes",
    );
    // 3 active packages + 1 inactive: only the active ones count.
    await expect(paquetesCard).toContainText("3 elementos");
  });

  test("an admin creates, edits, deactivates and reactivates a package", async ({
    page,
  }) => {
    const stamp = Date.now();
    const code = `PKG-${stamp}`;
    const name = `PAQUETE E2E ${stamp}`;
    const renamed = `${name} EDITADO`;

    const { tenant, admin, studies } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      const cat = await seedCatalogs(client, tenant.tenantId);
      const s1Id = await insertStudy(client, tenant.tenantId, cat, {
        code: `EA-${stamp}`,
        name: "ALFA E2E STUDY",
      });
      const s2Id = await insertStudy(client, tenant.tenantId, cat, {
        code: `EB-${stamp}`,
        name: "BETA E2E STUDY",
      });
      const s3Id = await insertStudy(client, tenant.tenantId, cat, {
        code: `EC-${stamp}`,
        name: "GAMMA E2E STUDY",
      });
      return {
        tenant,
        admin,
        studies: { s1Id, s2Id, s3Id },
      };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/paquetes"));

    await expect(
      page.getByRole("heading", { name: "Paquetes", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("No hay paquetes todavía")).toBeVisible();

    // Create with the multi-select (two distinct studies required).
    await page.getByRole("button", { name: /crear paquete/i }).click();
    const createDialog = page.getByRole("dialog");
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel(/^código$/i).fill(code);
    await createDialog.getByLabel(/^nombre$/i).fill(name);
    await createDialog
      .getByLabel(/^condiciones del paciente$/i)
      .fill("Ayuno de 12 horas");
    await createDialog.getByLabel(/^días de proceso$/i).fill("3");
    await createDialog.getByLabel(/^precio$/i).fill("450.00");
    await createDialog
      .getByLabel(/^estudios incluidos$/i)
      .selectOption([studies.s1Id, studies.s2Id]);
    await createDialog
      .getByRole("button", { name: /crear paquete/i })
      .click();

    // Success auto-closes the dialog; the revalidated table shows the row.
    await expect(createDialog).not.toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(code) });
    await expect(row).toBeVisible();
    await expect(row).toContainText(name);
    await expect(row).toContainText("ALFA E2E STUDY, BETA E2E STUDY");
    await expect(row).toContainText("450.00");
    await expect(row.getByText("Activo")).toBeVisible();
    await expect(page.getByText("No hay paquetes todavía")).toHaveCount(0);

    // Edit pre-fills every field and the selected studies.
    await row.getByRole("button", { name: /editar/i }).click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog).toBeVisible();
    await expect(editDialog.getByLabel(/^código$/i)).toHaveValue(code);
    await expect(editDialog.getByLabel(/^nombre$/i)).toHaveValue(name);
    await expect(
      editDialog.getByLabel(/^condiciones del paciente$/i),
    ).toHaveValue("Ayuno de 12 horas");
    await expect(editDialog.getByLabel(/^días de proceso$/i)).toHaveValue("3");
    await expect(editDialog.getByLabel(/^precio$/i)).toHaveValue("450.00");
    const selectedStudies = await editDialog
      .getByLabel(/^estudios incluidos$/i)
      .locator("option:checked")
      .allTextContents();
    expect([...selectedStudies].sort()).toEqual([
      "ALFA E2E STUDY",
      "BETA E2E STUDY",
    ]);

    await editDialog.getByLabel(/^nombre$/i).fill(renamed);
    await editDialog.getByLabel(/^precio$/i).fill("500.25");
    await editDialog
      .getByLabel(/^estudios incluidos$/i)
      .selectOption([studies.s2Id, studies.s3Id]);
    await editDialog
      .getByRole("button", { name: /guardar cambios/i })
      .click();
    await expect(editDialog).not.toBeVisible();
    const renamedRow = page.getByRole("row", { name: new RegExp(renamed) });
    await expect(renamedRow).toBeVisible();
    await expect(renamedRow).toContainText("BETA E2E STUDY, GAMMA E2E STUDY");
    await expect(renamedRow).toContainText("500.25");

    // Deactivate flips the badge without removing the row; reactivate reverts.
    await renamedRow.getByRole("button", { name: /desactivar/i }).click();
    await expect(renamedRow.getByText("Inactivo")).toBeVisible();
    await expect(renamedRow).toBeVisible();
    await renamedRow.getByRole("button", { name: /reactivar/i }).click();
    await expect(renamedRow.getByText("Activo")).toBeVisible();
  });

  test("requires at least two studies and shows a duplicate-code error in the dialog", async ({
    page,
  }) => {
    const stamp = Date.now();
    const existingCode = `EXIST-${stamp}`;

    const { tenant, admin, studies } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      const cat = await seedCatalogs(client, tenant.tenantId);
      const s1Id = await insertStudy(client, tenant.tenantId, cat, {
        name: "VAL STUDY ONE",
      });
      const s2Id = await insertStudy(client, tenant.tenantId, cat, {
        name: "VAL STUDY TWO",
      });
      const pkgId = await insertPackage(client, tenant.tenantId, {
        code: existingCode,
        name: "PAQUETE EXISTENTE",
      });
      await linkStudy(client, tenant.tenantId, pkgId, s1Id);
      await linkStudy(client, tenant.tenantId, pkgId, s2Id);
      return { tenant, admin, studies: { s1Id, s2Id } };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/paquetes"));
    await expect(
      page.getByRole("row", { name: new RegExp(existingCode) }),
    ).toBeVisible();

    await page.getByRole("button", { name: /crear paquete/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/^código$/i).fill(existingCode);
    await dialog.getByLabel(/^nombre$/i).fill("PAQUETE DUPLICADO");
    await dialog.getByLabel(/^precio$/i).fill("10.00");
    await dialog
      .getByLabel(/^estudios incluidos$/i)
      .selectOption([studies.s1Id]);
    await dialog.getByRole("button", { name: /crear paquete/i }).click();

    // Client-side schema error: at least two distinct studies required.
    await expect(
      dialog.getByText("Selecciona al menos dos estudios."),
    ).toBeVisible();

    // React resets the uncontrolled form after a rejected action (same as
    // StudyForm), so reopen the dialog and fill a complete payload once for
    // the server-side duplicate-code error.
    await dialog.getByRole("button", { name: /cancelar/i }).click();
    await expect(dialog).not.toBeVisible();

    await page.getByRole("button", { name: /crear paquete/i }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/^código$/i).fill(existingCode);
    await dialog.getByLabel(/^nombre$/i).fill("PAQUETE DUPLICADO");
    await dialog.getByLabel(/^precio$/i).fill("10.00");
    await dialog
      .getByLabel(/^estudios incluidos$/i)
      .selectOption([studies.s1Id, studies.s2Id]);
    await dialog.getByRole("button", { name: /crear paquete/i }).click();
    await expect(
      dialog.getByRole("alert").filter({ hasText: /ya existe un paquete/i }),
    ).toBeVisible();
    await expect(dialog).toBeVisible();

    // Close the dialog before querying the table behind it (modal inert).
    await dialog.getByRole("button", { name: /cancelar/i }).click();
    await expect(dialog).not.toBeVisible();
    await expect(
      page.getByRole("row", { name: new RegExp(existingCode) }),
    ).toHaveCount(1);
  });

  test("an inactive current study stays selectable on edit, labeled (inactivo)", async ({
    page,
  }) => {
    const stamp = Date.now();
    const packageName = `CON ESTUDIO INACTIVO ${stamp}`;

    const { tenant, admin, activeStudyId, inactiveStudyId, inactiveName } =
      await withOwnerClient(async (client) => {
        const tenant = await seedTenant(client);
        const admin = await seedUser(
          client,
          tenant.tenantId,
          PASSWORD,
          "admin",
        );
        const cat = await seedCatalogs(client, tenant.tenantId);
        const activeStudyId = await insertStudy(client, tenant.tenantId, cat, {
          name: `ACTIVO ${stamp}`,
        });
        const inactiveStudyId = await insertStudy(client, tenant.tenantId, cat, {
          name: `INACTIVO ${stamp}`,
        });
        const pkgId = await insertPackage(client, tenant.tenantId, {
          name: packageName,
        });
        await linkStudy(client, tenant.tenantId, pkgId, activeStudyId);
        await linkStudy(client, tenant.tenantId, pkgId, inactiveStudyId);
        await client.query(
          'UPDATE "study" SET "isActive" = false WHERE id = $1',
          [inactiveStudyId],
        );
        return {
          tenant,
          admin,
          activeStudyId,
          inactiveStudyId,
          inactiveName: `INACTIVO ${stamp}`,
        };
      });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/paquetes"));

    const row = page.getByRole("row", { name: new RegExp(packageName) });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /editar/i }).click();

    const studiesSelect = page
      .getByRole("dialog")
      .getByLabel(/^estudios incluidos$/i);
    await expect(studiesSelect).toHaveValues([
      activeStudyId,
      inactiveStudyId,
    ]);
    await expect(
      studiesSelect.locator("option", {
        hasText: `${inactiveName} (inactivo)`,
      }),
    ).toHaveCount(1);
  });

  test("a non-admin gets 404 on the packages route", async ({ page }) => {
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
      tenantUrl(tenant.slug, "/configuracion/paquetes"),
    );
    expect(response?.status()).toBe(404);
  });

  test("an unauthenticated visit to /configuracion/paquetes redirects to /sign-in", async ({
    page,
  }) => {
    const { tenant } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      return { tenant };
    });

    await page.goto(tenantUrl(tenant.slug, "/configuracion/paquetes"));
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});
