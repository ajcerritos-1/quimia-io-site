/**
 * Story 2.3 (change 2/2) — the "Analitos" admin CRUD surface; extended by
 * Story 2.4 (slice 2/2) with the inline reference-range editor. Exercises the
 * user-visible flow end to end against the real server harness:
 * the seventh hub card with its active count, the static
 * `/configuracion/analitos` route, numeric create storing unit and decimals,
 * the conditional formula field for calculated analytes (validation error then
 * success), the edit pre-fill, lifecycle badge flips, the duplicate-code error,
 * the inline "Rangos" editor for `REFERENCED` analytes (add/edit/overlap/delete
 * with audit verification via the owner client), the non-admin 404 gate, and
 * the unauthenticated redirect.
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

  test("an admin manages reference ranges inline with audit, and numeric rows have no Rangos control", async ({
    page,
  }) => {
    const stamp = Date.now();
    const numericCode = `NUM${stamp}`;
    const refCode = `REF${stamp}`;
    const refName = `REFERENCIADO E2E ${stamp}`;

    const { tenant, admin } = await withOwnerClient(async (client) => {
      const tenant = await seedTenant(client);
      const admin = await seedUser(client, tenant.tenantId, PASSWORD, "admin");
      await insertAnalyte(client, tenant.tenantId, {
        code: numericCode,
        name: `NUMERICO E2E ${stamp}`,
        type: "NUMERIC",
      });
      return { tenant, admin };
    });

    await signInViaUi(page, tenant.slug, admin.email);
    await page.goto(tenantUrl(tenant.slug, "/configuracion/analitos"));

    // Non-referenced rows never render the "Rangos" control.
    const numericRow = page.getByRole("row", {
      name: new RegExp(numericCode),
    });
    await expect(numericRow).toBeVisible();
    await expect(
      numericRow.getByRole("button", { name: /rangos/i }),
    ).toHaveCount(0);

    // Create a REFERENCED analyte through the existing create dialog.
    await page.getByRole("button", { name: /crear analito/i }).click();
    const createDialog = page.getByRole("dialog");
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel(/^código$/i).fill(refCode);
    await createDialog.getByLabel(/^nombre$/i).fill(refName);
    await createDialog
      .getByLabel(/^tipo de resultado$/i)
      .selectOption("REFERENCED");
    await createDialog
      .getByRole("button", { name: /crear analito/i })
      .click();
    await expect(createDialog).not.toBeVisible();

    const refRow = page.getByRole("row", { name: new RegExp(refCode) });
    await expect(refRow).toBeVisible();
    await expect(refRow).toContainText("Referenciado");
    const rangesToggle = refRow.getByRole("button", { name: /rangos/i });
    await expect(rangesToggle).toHaveText("Rangos (0)");
    await expect(rangesToggle).toHaveAttribute("aria-expanded", "false");

    // Expand the inline editor directly inside the list (no navigation/modal).
    await rangesToggle.click();
    await expect(rangesToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(
      new RegExp(`/configuracion/analitos$`),
    );
    const editor = page.getByTestId("analyte-ranges-inline");
    await expect(editor).toBeVisible();
    await expect(
      editor.getByText("Este analito aún no tiene rangos de referencia."),
    ).toBeVisible();

    // Add the first range inline: 0..30 Días, Ambos, VR 10..20.
    const addForm = page.getByTestId("range-add-form");
    await addForm.getByLabel(/^edad mínima$/i).fill("0");
    await addForm.getByLabel(/^edad máxima$/i).fill("30");
    await addForm.getByLabel(/^unidad de edad$/i).selectOption("DAYS");
    await addForm.getByLabel(/^sexo$/i).selectOption("");
    await addForm.getByLabel(/^vr bajo$/i).fill("10");
    await addForm.getByLabel(/^vr alto$/i).fill("20");
    await addForm.getByRole("button", { name: /agregar rango/i }).click();

    const rangeForms = page.getByTestId(/^range-form-/);
    await expect(rangeForms).toHaveCount(1);
    await expect(page.getByTestId("range-notice")).toHaveText(
      "Rango guardado correctamente.",
    );
    await expect(
      refRow.getByRole("button", { name: /rangos/i }),
    ).toHaveText("Rangos (1)");

    const rangeForm = rangeForms.first();
    await expect(rangeForm.getByLabel(/^edad mínima$/i)).toHaveValue("0");
    await expect(rangeForm.getByLabel(/^edad máxima$/i)).toHaveValue("30");
    await expect(
      rangeForm.getByLabel(/^unidad de edad$/i).locator("option:checked"),
    ).toHaveText("Días");
    await expect(
      rangeForm.getByLabel(/^sexo$/i).locator("option:checked"),
    ).toHaveText("Ambos");
    await expect(rangeForm.getByLabel(/^vr bajo$/i)).toHaveValue("10");
    await expect(rangeForm.getByLabel(/^vr alto$/i)).toHaveValue("20");

    // Edit VR alto inline: 20 -> 25.
    await rangeForm.getByLabel(/^vr alto$/i).fill("25");
    await rangeForm.getByRole("button", { name: /^guardar$/i }).click();
    await expect(page.getByTestId("range-notice")).toHaveText(
      "Cambios guardados correctamente.",
    );
    await expect(rangeForms).toHaveCount(1);
    await expect(rangeForms.first().getByLabel(/^vr alto$/i)).toHaveValue("25");
    await expect(
      refRow.getByRole("button", { name: /rangos/i }),
    ).toHaveText("Rangos (1)");

    // Overlapping add (1..2 Semanas, Ambos) shows a visible error, preserves
    // the existing range row, and creates nothing.
    const addFormAgain = page.getByTestId("range-add-form");
    await addFormAgain.getByLabel(/^edad mínima$/i).fill("1");
    await addFormAgain.getByLabel(/^edad máxima$/i).fill("2");
    await addFormAgain.getByLabel(/^unidad de edad$/i).selectOption("WEEKS");
    await addFormAgain.getByLabel(/^sexo$/i).selectOption("");
    await addFormAgain.getByLabel(/^vr bajo$/i).fill("30");
    await addFormAgain.getByLabel(/^vr alto$/i).fill("40");
    await addFormAgain
      .getByRole("button", { name: /agregar rango/i })
      .click();
    await expect(addFormAgain.getByRole("alert")).toContainText(
      /ya existe un rango de referencia traslapado/i,
    );
    await expect(rangeForms).toHaveCount(1);
    await expect(rangeForms.first().getByLabel(/^vr alto$/i)).toHaveValue("25");
    await expect(
      refRow.getByRole("button", { name: /rangos/i }),
    ).toHaveText("Rangos (1)");

    // Delete the range inline; the editor returns to its empty state.
    await rangeForms.first().getByRole("button", { name: /^eliminar$/i }).click();
    await expect(page.getByTestId("range-notice")).toHaveText(
      "Rango eliminado correctamente.",
    );
    await expect(rangeForms).toHaveCount(0);
    await expect(
      editor.getByText("Este analito aún no tiene rangos de referencia."),
    ).toBeVisible();
    await expect(
      refRow.getByRole("button", { name: /rangos/i }),
    ).toHaveText("Rangos (0)");

    // Verify the complete audited history via the owner client: created (in 20),
    // updated (20 -> 25), deleted (out 25), no audit for the failed overlap.
    await withOwnerClient(async (client) => {
      const { rows: analyteRows } = await client.query<{ id: string }>(
        `SELECT id FROM "analyte" WHERE "tenantId" = $1 AND code = $2`,
        [tenant.tenantId, refCode],
      );
      expect(analyteRows).toHaveLength(1);
      const analyteId = analyteRows[0].id;

      const { rows: rangeRows } = await client.query(
        `SELECT COUNT(*)::int AS count FROM "analyte_ref" WHERE "analyteId" = $1`,
        [analyteId],
      );
      expect(rangeRows[0].count).toBe(0);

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
          WHERE entity = 'Analyte' AND "entityId" = $1
            AND action IN ('ANALYTE_RANGE_CREATED', 'ANALYTE_RANGE_UPDATED', 'ANALYTE_RANGE_DELETED')`,
        [analyteId],
      );
      expect(audits).toHaveLength(3);

      const created = audits.find((a) => a.action === "ANALYTE_RANGE_CREATED");
      const updated = audits.find((a) => a.action === "ANALYTE_RANGE_UPDATED");
      const deleted = audits.find((a) => a.action === "ANALYTE_RANGE_DELETED");
      expect(created).toBeDefined();
      expect(updated).toBeDefined();
      expect(deleted).toBeDefined();

      for (const audit of audits) {
        expect(audit.entity).toBe("Analyte");
        expect(audit.entityId).toBe(analyteId);
        expect(audit.actorUserId).toBe(admin.userId);
        expect(audit.createdAt).toBeTruthy();
        expect(Number.isNaN(new Date(audit.createdAt).getTime())).toBe(false);
      }

      expect(created!.before).toBeNull();
      expect(created!.after).toMatchObject({
        analyteId,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "20",
      });
      expect(updated!.before).toMatchObject({
        id: created!.after!.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "20",
      });
      expect(updated!.after).toMatchObject({
        id: created!.after!.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "25",
      });
      expect(deleted!.before).toMatchObject({
        id: created!.after!.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "25",
      });
      expect(deleted!.after).toBeNull();
    });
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
