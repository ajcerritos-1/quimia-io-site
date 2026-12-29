import "server-only";
import { headers } from "next/headers";
import { brandingForSlug, type TenantBranding } from "./tenant-branding";

/**
 * Resolves the request tenant's branding preset from the `x-tenant-slug`
 * header that middleware sets after subdomain resolution. Apex hosts and
 * unknown subdomains have no slug header → default Quimia IO branding.
 */
export async function getTenantBranding(): Promise<TenantBranding> {
  const requestHeaders = await headers();
  return brandingForSlug(requestHeaders.get("x-tenant-slug"));
}
