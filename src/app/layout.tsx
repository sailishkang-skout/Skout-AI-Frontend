import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/dm-serif-display/400.css";
import "@fontsource/dm-serif-display/400-italic.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { themeInitScript } from "@/lib/theme";

/** Fonts are served from our own origin (Fontsource packages): no request to Google on first paint,
 *  and unlike next/font/google no download during offline/restricted Docker builds. */
const bodyFontClass =
  "font-sans antialiased";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || undefined;

export const metadata: Metadata = {
  title: "Skout AI",
  description: "Unified GTM operating system — search, activate, sequence, and close.",
  ...(appUrl ? { metadataBase: new URL(appUrl) } : {}),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className={bodyFontClass}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
