/**
 * LÍTICC test-tenant identity — end-to-end proof that the tenant subdomain
 * `liticc` renders its supplied logo assets and blue palette across the public
 * landing, the sign-in screen, and the authenticated app shell, while default
 * tenants keep the Quimia IO branding (covered by app-shell/sign-in specs).
 *
 * Seeds a real tenant with slug `liticc` (upsert-safe) and one admin user via
 * the owner client, then drives the real browser through `/` → `/sign-in` →
 * `/inicio` on the `liticc.localhost` host.
 */
import { expect, test } from "@playwright/test";
import { seedUser, withOwnerClient } from "./seed";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";
const PORT = process.env.E2E_PORT ?? "3100";

function liticcUrl(pathName = "/"): string {
  return `http://liticc.localhost:${PORT}${pathName}`;
}

test.describe("Tenant branding — LÍTICC identity", () => {
  test("landing, sign-in, and app shell use the LÍTICC logos and blue palette on the liticc subdomain", async ({
    page,
  }) => {
    const { admin } = await withOwnerClient(async (client) => {
      const id = `tenant-e2e-liticc-${Date.now()}`;
      const res = await client.query<{ id: string }>(
        `INSERT INTO "tenant" (id, slug, name, "updatedAt")
         VALUES ($1, 'liticc', 'Líticc - Laboratorio clínico', now())
         ON CONFLICT (slug) DO UPDATE SET "updatedAt" = now()
         RETURNING id`,
        [id],
      );
      const admin = await seedUser(client, res.rows[0].id, PASSWORD, "admin");
      return { admin };
    });

    // 1. Public landing on the LÍTICC host.
    await page.goto(liticcUrl("/"));
    const brandRoot = page.locator('[data-tenant-brand="liticc"]');
    await expect(brandRoot).toBeVisible();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /LÍTICC Laboratorio Clínico/i,
      }),
    ).toBeVisible();

    const headerLogo = page.locator('header [data-testid="tenant-brand"] img');
    await expect(headerLogo).toBeVisible();
    await expect(headerLogo).toHaveAttribute(
      "alt",
      "Logo de LÍTICC Laboratorio Clínico",
    );
    await expect
      .poll(async () =>
        headerLogo.evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);

    const heroLogo = page.getByTestId("brand-hero-logo");
    await expect(heroLogo).toBeVisible();
    await expect(heroLogo).toHaveAttribute(
      "alt",
      "Logotipo de LÍTICC Laboratorio Clínico",
    );
    await expect
      .poll(async () =>
        heroLogo.evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);

    await expect(page.locator("footer")).toContainText(
      "LÍTICC Laboratorio Clínico",
    );
    await expect
      .poll(async () =>
        brandRoot.evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--brand-navy").trim(),
        ),
      )
      .toBe("#164887");

    // Landing CTA navigates to the LÍTICC sign-in screen.
    await page.getByRole("link", { name: /iniciar sesión/i }).click();
    await expect(page).toHaveURL(/\/sign-in$/);

    // 2. Sign-in screen on the LÍTICC host.
    const signInRoot = page.locator('[data-tenant-brand="liticc"]');
    await expect(signInRoot).toBeVisible();
    const signInLogo = page
      .locator('[data-testid="tenant-brand"] img:visible')
      .first();
    await expect(signInLogo).toBeVisible();
    await expect(signInLogo).toHaveAttribute(
      "alt",
      "Logo de LÍTICC Laboratorio Clínico",
    );
    await expect(
      signInRoot.locator("aside").getByText("LÍTICC Laboratorio Clínico", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      signInRoot.locator("aside").getByText(
        "LÍTICC Laboratorio Clínico · Plataforma para laboratorios clínicos.",
      ),
    ).toBeVisible();

    // Sign in as the seeded LÍTICC admin.
    await page.getByLabel(/correo o nickname/i).fill(admin.email);
    await page.getByLabel(/^contraseña$/i).fill(PASSWORD);
    await page.getByRole("button", { name: /iniciar sesión/i }).click();
    await expect(page).toHaveURL(/\/inicio$/);

    // 3. Authenticated shell keeps the LÍTICC identity + palette.
    const shellRoot = page.locator('[data-tenant-brand="liticc"]');
    await expect(shellRoot).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Bienvenido a LÍTICC Laboratorio Clínico",
      }),
    ).toBeVisible();
    const sidebarBrand = page.locator(
      'nav [data-testid="tenant-brand"]',
    );
    await expect(sidebarBrand).toBeVisible();
    await expect(sidebarBrand.locator("img")).toHaveAttribute(
      "alt",
      "Logo de LÍTICC Laboratorio Clínico",
    );
    await expect
      .poll(async () =>
        shellRoot.evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--brand-navy").trim(),
        ),
      )
      .toBe("#164887");
  });
});
