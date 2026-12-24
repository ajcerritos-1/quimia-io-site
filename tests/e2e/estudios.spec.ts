/**
 * Story 2.2 (change 2/2, Unit 6) — the "Estudios" admin CRUD surface.
 * Exercises the user-visible flow end to end against the real server harness
 * (Phase 7): the sixth hub card with its active count, the static
 * `/configuracion/estudios` route, create (catalog selects + decimal price +
 * booleans + the container multi-select), the edit pre-fill, lifecycle badge
 * flips, the duplicate-code error, the inactive current-reference label, the
 * non-admin 404 gate, and the unknown-slug 404.
 *
 * Pattern: `tests/e2e/configuracion.spec.ts` (seed tenant/user via the owner
 * client, sign in through the real `/sign-in` UI, drive the rendered page).
 * Catalogs and pre-existing Studies are seeded through the owner client
 * (setup only) with the same fixtures the integration suite uses, so the UI
 * tests exercise authoring rather than catalog setup.
 */
import { expect, test, type Page } from "@playwright/test";
import { seedTenant, seedUser, withOwnerClient } from "./seed";
import {
  insertStudy,
  linkContainer,
  seedCatalogs,
} from "../integration/catalog/study-fixtures";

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

test.describe("Estudios admin CRUD (Story 2.2)", () => {
  test("an admin sees the Estudios hub card with its active count beside the five catalog cards", async ({
    page,
  }) => {
    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      const cat = await seedCatalogs(client, tenant.tenantId);
      for (const name of ["ALFA STUDY", "BETA STUDY", "GAMMA STUDY"]) {
        await insertStudy(client, tenant.tenantId, cat, { name });
      }
      const inactiveId = await insertStudy(client, tenant.tenantId, cat, {
        name: "DELTA STUDY",
      });
      await client.query(
        'UPDATE "study" SET "isActive" = false WHERE id = $1',
        [inactiveId],
      );
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion"));

    // The five catalog cards still render alongside the sixth "Estudios" card.
    for (const label of [
      "Métodos",
      "Técnicas",
      "Equipos",
      "Recipientes",
      "Tipos de Muestra",
      "Estudios",
    ]) {
      await expect(
        page.getByRole("heading", { name: label, level: 2 }),
      ).toBeVisible();
    }

    const estudiosCard = page.getByRole("link", { name: /^estudios/i });
    await expect(estudiosCard).toBeVisible();
    await expect(estudiosCard).toHaveAttribute(
      "href",
      "/configuracion/estudios",
    );
    // 3 active studies + 1 inactive: only the active ones count.
    await expect(estudiosCard).toContainText("3 elementos");
  });

  test("an admin creates, edits, deactivates and reactivates a study", async ({
    page,
  }) => {
    const stamp = Date.now();
    const code = `QS-${stamp}`;
    const name = `ESTUDIO E2E ${stamp}`;
    const renamed = `${name} EDITADO`;

    const { tenant, admin, cat } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      const cat = await seedCatalogs(client, tenant.tenantId);
      return { tenant, admin, cat };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/estudios"));

    await expect(
      page.getByRole("heading", { name: "Estudios", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("No hay estudios todavía")).toBeVisible();

    // Create: selects drive the catalog references, price stays a decimal
    // string, IVA is a checkbox, and the container set is a multi-select.
    await page.getByRole("button", { name: /crear estudio/i }).click();
    const createDialog = page.getByRole("dialog");
    await expect(createDialog).toBeVisible();

    await createDialog.getByLabel(/^código$/i).fill(code);
    await createDialog.getByLabel(/^nombre$/i).fill(name);
    await createDialog.getByLabel(/^área$/i).fill("QUIMICA");
    await createDialog
      .getByLabel(/^tipo de muestra$/i)
      .selectOption(cat.sampleTypeId);
    await createDialog.getByLabel(/^método$/i).selectOption(cat.methodId);
    await createDialog.getByLabel(/^técnica$/i).selectOption(cat.techniqueId);
    await createDialog.getByLabel(/^equipo$/i).selectOption(cat.equipmentId);
    await createDialog
      .getByLabel(/^recipientes$/i)
      .selectOption(cat.containerId);
    await createDialog.getByLabel(/^precio$/i).fill("1234.50");
    await createDialog.getByLabel(/^iva$/i).check();
    await createDialog
      .getByRole("button", { name: /crear estudio/i })
      .click();

    // Success auto-closes the dialog; the revalidated table shows the row.
    await expect(createDialog).not.toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(code) });
    await expect(row).toBeVisible();
    await expect(row).toContainText(name);
    await expect(row.getByText("Activo")).toBeVisible();
    await expect(row).toContainText("1234.50");
    await expect(page.getByText("No hay estudios todavía")).toHaveCount(0);

    // Edit pre-fills every scalar, catalog reference, container and flag.
    await row.getByRole("button", { name: /editar/i }).click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog).toBeVisible();
    await expect(editDialog.getByLabel(/^código$/i)).toHaveValue(code);
    await expect(editDialog.getByLabel(/^nombre$/i)).toHaveValue(name);
    await expect(editDialog.getByLabel(/^área$/i)).toHaveValue("QUIMICA");
    await expect(editDialog.getByLabel(/^precio$/i)).toHaveValue("1234.50");
    await expect(editDialog.getByLabel(/^tipo de muestra$/i)).toHaveValue(
      cat.sampleTypeId,
    );
    await expect(editDialog.getByLabel(/^método$/i)).toHaveValue(cat.methodId);
    await expect(editDialog.getByLabel(/^técnica$/i)).toHaveValue(
      cat.techniqueId,
    );
    await expect(editDialog.getByLabel(/^equipo$/i)).toHaveValue(
      cat.equipmentId,
    );
    await expect(editDialog.getByLabel(/^recipientes$/i)).toHaveValues([
      cat.containerId,
    ]);
    await expect(editDialog.getByLabel(/^iva$/i)).toBeChecked();

    await editDialog.getByLabel(/^nombre$/i).fill(renamed);
    await editDialog
      .getByRole("button", { name: /guardar cambios/i })
      .click();
    await expect(editDialog).not.toBeVisible();
    const renamedRow = page.getByRole("row", { name: new RegExp(renamed) });
    await expect(renamedRow).toBeVisible();

    // Deactivate flips the badge without removing the row; reactivate reverts.
    await renamedRow.getByRole("button", { name: /desactivar/i }).click();
    await expect(renamedRow.getByText("Inactivo")).toBeVisible();
    await expect(renamedRow).toBeVisible();
    await renamedRow.getByRole("button", { name: /reactivar/i }).click();
    await expect(renamedRow.getByText("Activo")).toBeVisible();
  });

  test("a duplicate code shows a user-visible error and keeps the dialog open", async ({
    page,
  }) => {
    const code = `DUP-${Date.now()}`;

    const { tenant, admin, cat } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      const cat = await seedCatalogs(client, tenant.tenantId);
      await insertStudy(client, tenant.tenantId, cat, {
        code,
        name: "ESTUDIO EXISTENTE",
      });
      return { tenant, admin, cat };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/estudios"));
    await expect(
      page.getByRole("row", { name: new RegExp(code) }),
    ).toBeVisible();

    await page.getByRole("button", { name: /crear estudio/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/^código$/i).fill(code);
    await dialog.getByLabel(/^nombre$/i).fill("ESTUDIO DUPLICADO");
    await dialog.getByLabel(/^área$/i).fill("QUIMICA");
    await dialog
      .getByLabel(/^tipo de muestra$/i)
      .selectOption(cat.sampleTypeId);
    await dialog.getByLabel(/^método$/i).selectOption(cat.methodId);
    await dialog.getByLabel(/^técnica$/i).selectOption(cat.techniqueId);
    await dialog.getByLabel(/^recipientes$/i).selectOption(cat.containerId);
    await dialog.getByLabel(/^precio$/i).fill("10.00");
    await dialog.getByRole("button", { name: /crear estudio/i }).click();

    await expect(dialog.getByRole("alert")).toContainText(
      /ya existe un estudio/i,
    );
    await expect(dialog).toBeVisible();

    // Close the dialog first: an open modal makes the table behind it inert,
    // so role queries cannot see the rows until the dialog unmounts.
    await dialog.getByRole("button", { name: /cancelar/i }).click();
    await expect(dialog).not.toBeVisible();
    await expect(
      page.getByRole("row", { name: new RegExp(code) }),
    ).toHaveCount(1);
  });

  test("an inactive current method stays selectable on edit, labeled (inactivo)", async ({
    page,
  }) => {
    const { tenant, admin, cat, methodName } = await withOwnerClient(
      async (client) => {
        const tenant = await seedTenant(client);
        const admin = await seedUser(
          client,
          tenant.tenantId,
          PASSWORD,
          "admin",
        );
        const cat = await seedCatalogs(client, tenant.tenantId);
        const studyId = await insertStudy(client, tenant.tenantId, cat, {
          name: "CON METODO INACTIVO",
        });
        await linkContainer(
          client,
          tenant.tenantId,
          studyId,
          cat.containerId,
        );
        const { rows } = await client.query<{ name: string }>(
          'SELECT name FROM "method" WHERE id = $1',
          [cat.methodId],
        );
        await client.query(
          'UPDATE "method" SET "isActive" = false WHERE id = $1',
          [cat.methodId],
        );
        return { tenant, admin, cat, methodName: rows[0].name };
      },
    );

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/estudios"));

    const row = page.getByRole("row", { name: /CON METODO INACTIVO/ });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /editar/i }).click();

    const methodSelect = page.getByRole("dialog").getByLabel(/^método$/i);
    await expect(methodSelect).toHaveValue(cat.methodId);
    await expect(
      methodSelect.locator("option", {
        hasText: `${methodName} (inactivo)`,
      }),
    ).toHaveCount(1);
  });

  test("a non-admin gets 404 on the studies route", async ({ page }) => {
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
      tenantUrl(tenant.slug, "/configuracion/estudios"),
    );
    expect(response?.status()).toBe(404);
  });

  test("an unauthenticated visit to /configuracion/estudios redirects to /sign-in", async ({
    page,
  }) => {
    // The `page` fixture is a fresh per-test browser context with no auth
    // state and no `storageState` is configured — same anonymous pattern as
    // `app-shell.spec.ts`'s unauthenticated-redirect tests. No sign-in here.
    const { tenant } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      return { tenant };
    });

    await page.goto(tenantUrl(tenant.slug, "/configuracion/estudios"));
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("an unknown configuracion slug still returns 404 for an admin", async ({
    page,
  }) => {
    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    const response = await page.goto(
      tenantUrl(tenant.slug, "/configuracion/inexistente"),
    );
    expect(response?.status()).toBe(404);
  });
});
