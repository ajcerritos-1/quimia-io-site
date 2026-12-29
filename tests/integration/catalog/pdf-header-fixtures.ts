import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { asTenant, createTenant } from "./study-fixtures";

export { asTenant, createTenant };

/** Valid 1×1 RGB PNG (69 bytes) used as a real logo fixture. */
export const PNG_LOGO_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPglTYDAACXAF+S3vZNAAAAAElFTkSuQmCC";
export const PNG_LOGO_BYTES = Buffer.from(PNG_LOGO_BASE64, "base64");

export interface PdfHeaderFixtureFields {
  labName?: string;
  address?: string | null;
  phone?: string | null;
  legalCaptions?: string | null;
  responsibleName?: string | null;
  responsibleLicense?: string | null;
  logoData?: Buffer | null;
  logoMimeType?: string | null;
  logoFileName?: string | null;
}

export async function insertPdfHeader(
  client: Client,
  tenantId: string,
  overrides: PdfHeaderFixtureFields = {},
): Promise<string> {
  const id = `pdfh-${randomUUID()}`;
  const logoData = overrides.logoData === undefined ? null : overrides.logoData;
  await asTenant(client, tenantId, (c) =>
    c.query(
      `INSERT INTO "pdf_header" (id, "tenantId", "labName", address, phone,
                                 "legalCaptions", "responsibleName", "responsibleLicense",
                                 "logoData", "logoMimeType", "logoFileName", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())`,
      [
        id,
        tenantId,
        overrides.labName ?? "LABORATORIO FIXTURE",
        overrides.address ?? null,
        overrides.phone ?? null,
        overrides.legalCaptions ?? null,
        overrides.responsibleName ?? null,
        overrides.responsibleLicense ?? null,
        logoData,
        overrides.logoMimeType ?? null,
        overrides.logoFileName ?? null,
      ],
    ),
  );
  return id;
}

export async function readPdfHeader(client: Client, tenantId: string, id: string) {
  const { rows } = await asTenant(client, tenantId, (c) =>
    c.query<{
      id: string;
      tenantId: string;
      labName: string;
      address: string | null;
      phone: string | null;
      legalCaptions: string | null;
      responsibleName: string | null;
      responsibleLicense: string | null;
      logoData: Buffer | null;
      logoMimeType: string | null;
      logoFileName: string | null;
    }>(
      `SELECT id, "tenantId", "labName", address, phone, "legalCaptions",
              "responsibleName", "responsibleLicense", "logoData",
              "logoMimeType", "logoFileName"
         FROM "pdf_header" WHERE id = $1`,
      [id],
    ),
  );
  return rows[0];
}
