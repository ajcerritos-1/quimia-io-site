/**
 * Story 2.3 (change 2/2) — the "Analitos" admin CRUD surface. Exercises the
 * user-visible flow end to end against the real server harness:
 * the seventh hub card with its active count, the static
 * `/configuracion/analitos` route, numeric create storing unit and decimals,
 * the conditional formula field for calculated analytes (validation error then
 * success), the edit pre-fill, lifecycle badge flips, the duplicate-code error,
 * the non-admin 404 gate, and the unauthenticated redirect.
 *
 * Pattern: `tests/e2e/estudios.spec.ts` (seed tenant/user via the owner
 * client, sign in through the real `/sign-in` UI, drive the rendered page).
 * Pre-existing analytes are seeded through the owner client (setup only).
 */
import { expect, test, type Page } from "@playwright/test";
import { seedTenant, seedUser, withOwnerClient } from "./seed";
import { insertAnalyte } from "../integration/catalog/analyte-fixtures";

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

test.describe("Analitos admin CRUD (Story 2.3)", () => {
  test("an admin sees the Analitos hub card with its active count beside the other cards", async ({
    page,
  }) => {
    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      for (const name of ["ALFA ANALITO", "BETA ANALITO", "GAMMA ANALITO"]) {
        await insertAnalyte(client, tenant.tenantId, { name });
      }
      await insertAnalyte(client, tenant.tenantId, {
        name: "DELTA ANALITO",
        isActive: false,
      });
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
    ]) {
      await expect(
        page.getByRole("heading", { name: label, level: 2 }),
      ).toBeVisible();
    }

    const analitosCard = page.getByRole("link", { name: /^analitos/i });
    await expect(analitosCard).toBeVisible();
    await expect(analitosCard).toHaveAttribute(
      "href",
      "/configuracion/analitos",
    );
    // 3 active analytes + 1 inactive: only the active ones count.
    await expect(analitosCard).toContainText("3 elementos");
  });

  test("an admin creates a numeric analyte with unit and decimals, edits it, and toggles lifecycle", async ({
    page,
  }) => {
    const stamp = Date.now();
    const code = `GLU${stamp}`;
    const name = `GLUCOSA E2E ${stamp}`;
    const renamed = `${name} EDITADO`;

    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/analitos"));

    await expect(
      page.getByRole("heading", { name: "Analitos", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("No hay analitos todavía")).toBeVisible();

    await page.getByRole("button", { name: /crear analito/i }).click();
    const createDialog = page.getByRole("dialog");
    await expect(createDialog).toBeVisible();

    // Default type is Numérico, so the formula field is not rendered.
    await expect(
      createDialog.getByLabel(/^tipo de resultado$/i),
    ).toHaveValue("NUMERIC");
    await expect(
      createDialog.getByLabel(/^fórmula$/i),
    ).toHaveCount(0);

    await createDialog.getByLabel(/^código$/i).fill(code);
    await createDialog.getByLabel(/^nombre$/i).fill(name);
    await createDialog.getByLabel(/^unidad$/i).fill("mg/dL");
    await createDialog.getByLabel(/^decimales$/i).fill("1");
    await createDialog
      .getByRole("button", { name: /crear analito/i })
      .click();

    // Success auto-closes the dialog; the revalidated table shows the row.
    await expect(createDialog).not.toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(code) });
    await expect(row).toBeVisible();
    await expect(row).toContainText(name);
    await expect(row).toContainText("Numérico");
    await expect(row).toContainText("mg/dL");
    await expect(row).toContainText("1");
    await expect(row.getByText("Activo")).toBeVisible();
    await expect(page.getByText("No hay analitos todavía")).toHaveCount(0);

    // Edit pre-fills every field and saves the changes.
    await row.getByRole("button", { name: /editar/i }).click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog).toBeVisible();
    await expect(editDialog.getByLabel(/^código$/i)).toHaveValue(code);
    await expect(editDialog.getByLabel(/^nombre$/i)).toHaveValue(name);
    await expect(editDialog.getByLabel(/^unidad$/i)).toHaveValue("mg/dL");
    await expect(editDialog.getByLabel(/^decimales$/i)).toHaveValue("1");
    await expect(
      editDialog.getByLabel(/^tipo de resultado$/i),
    ).toHaveValue("NUMERIC");
    await expect(editDialog.getByLabel(/^fórmula$/i)).toHaveCount(0);

    await editDialog.getByLabel(/^nombre$/i).fill(renamed);
    await editDialog.getByLabel(/^unidad$/i).fill("g/dL");
    await editDialog.getByLabel(/^decimales$/i).fill("3");
    await editDialog
      .getByRole("button", { name: /guardar cambios/i })
      .click();
    await expect(editDialog).not.toBeVisible();
    const renamedRow = page.getByRole("row", { name: new RegExp(renamed) });
    await expect(renamedRow).toBeVisible();
    await expect(renamedRow).toContainText("g/dL");
    await expect(renamedRow).toContainText("3");

    // Deactivate flips the badge without removing the row; reactivate reverts.
    await renamedRow.getByRole("button", { name: /desactivar/i }).click();
    await expect(renamedRow.getByText("Inactivo")).toBeVisible();
    await expect(renamedRow).toBeVisible();
    await renamedRow.getByRole("button", { name: /reactivar/i }).click();
    await expect(renamedRow.getByText("Activo")).toBeVisible();
  });

  test("the formula field only shows for Calculado and validates referenced codes at save time", async ({
    page,
  }) => {
    const stamp = Date.now();
    const gluCode = `GLU_${stamp}`;
    const creaCode = `CREA_${stamp}`;
    const fgCode = `FG_${stamp}`;
    const missingCode = `NOEXISTE_${stamp}`;

    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      await insertAnalyte(client, tenant.tenantId, {
        code: gluCode,
        name: "GLUCOSA",
      });
      await insertAnalyte(client, tenant.tenantId, {
        code: creaCode,
        name: "CREATININA",
      });
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/analitos"));

    await page.getByRole("button", { name: /crear analito/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/^código$/i).fill(fgCode);
    await dialog.getByLabel(/^nombre$/i).fill("FILTRADO GLOMERULAR");

    // Formula field is conditional on the selected type.
    await expect(dialog.getByLabel(/^fórmula$/i)).toHaveCount(0);
    await dialog
      .getByLabel(/^tipo de resultado$/i)
      .selectOption("CALCULATION");
    await expect(dialog.getByLabel(/^fórmula$/i)).toBeVisible();
    await dialog.getByLabel(/^tipo de resultado$/i).selectOption("TEXT");
    await expect(dialog.getByLabel(/^fórmula$/i)).toHaveCount(0);
    await dialog
      .getByLabel(/^tipo de resultado$/i)
      .selectOption("CALCULATION");
    await expect(dialog.getByLabel(/^fórmula$/i)).toBeVisible();

    // Unknown referenced code: the dialog stays open with a formula error.
    await dialog
      .getByLabel(/^fórmula$/i)
      .fill(`${gluCode} + ${missingCode}`);
    await dialog.getByRole("button", { name: /crear analito/i }).click();
    await expect(dialog.getByText(new RegExp(missingCode))).toBeVisible();
    await expect(dialog).toBeVisible();

    // Re-fill after the rejected action (React may reset uncontrolled fields),
    // then save with the existing codes: the analyte is created with the
    // trimmed formula.
    await dialog.getByLabel(/^código$/i).fill(fgCode);
    await dialog.getByLabel(/^nombre$/i).fill("FILTRADO GLOMERULAR");
    await dialog
      .getByLabel(/^tipo de resultado$/i)
      .selectOption("CALCULATION");
    const formula = `(${gluCode} * 175) / ${creaCode}`;
    await dialog.getByLabel(/^fórmula$/i).fill(` ${formula} `);
    await dialog.getByRole("button", { name: /crear analito/i }).click();

    await expect(dialog).not.toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(fgCode) });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Calculado");
    await expect(row).toContainText(formula);
  });

  test("a duplicate code shows a user-visible error and keeps the dialog open", async ({
    page,
  }) => {
    const code = `DUP_${Date.now()}`;

    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      await insertAnalyte(client, tenant.tenantId, {
        code,
        name: "ANALITO EXISTENTE",
      });
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/analitos"));
    await expect(page.getByRole("row", { name: new RegExp(code) })).toBeVisible();

    await page.getByRole("button", { name: /crear analito/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/^código$/i).fill(code);
    await dialog.getByLabel(/^nombre$/i).fill("ANALITO DUPLICADO");
    await dialog.getByRole("button", { name: /crear analito/i }).click();

    await expect(dialog.getByRole("alert")).toContainText(
      /ya existe un analito/i,
    );
    await expect(dialog).toBeVisible();

    // Close the dialog first: an open modal makes the table behind it inert.
    await dialog.getByRole("button", { name: /cancelar/i }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(code) })).toHaveCount(
      1,
    );
  });

  test("a non-admin gets 404 on the analytes route", async ({ page }) => {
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
      tenantUrl(tenant.slug, "/configuracion/analitos"),
    );
    expect(response?.status()).toBe(404);
  });

  test("an unauthenticated visit to /configuracion/analitos redirects to /sign-in", async ({
    page,
  }) => {
    const { tenant } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      return { tenant };
    });

    await page.goto(tenantUrl(tenant.slug, "/configuracion/analitos"));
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
