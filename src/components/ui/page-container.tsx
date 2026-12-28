/**
 * Shared page container for every authenticated screen (Inicio, Usuarios and
 * the Configuración hub/catalog/estudios pages). Centralizes the responsive
 * padding, max width and vertical rhythm so all screens line up with the same
 * gutters instead of drifting per route. Server-safe, zero hooks.
 */
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

function PageContainer({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="page-container"
      className={cn(
        "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10",
        className
      )}
      {...props}
    />
  );
}

export { PageContainer };
