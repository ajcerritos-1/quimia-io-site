import type { Metadata, Viewport } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Brand typeface per DESIGN.md (single family, weights 300/400/600/700/800).
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

// Global root metadata for the whole app (including sign-in). Spanish,
// matching UX-DR22/NFR-9's professional-tone voice.
export const metadata: Metadata = {
  title: "Quimia IO",
  description: "Sistema de gestión para laboratorios clínicos.",
};

export const viewport: Viewport = {
  themeColor: "#f0f6ff",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${jakarta.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
