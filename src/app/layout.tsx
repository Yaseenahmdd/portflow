import type { Metadata, Viewport } from "next";
import PwaRegistration from "@/components/PwaRegistration";
import { splashStartupImages } from "@/lib/pwa/splash";
import { THEME_COLORS, themeBootScript } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Portflow - Portfolio Dashboard",
  description:
    "Track your investments across Indian stocks, US ETFs, crypto, and UAE markets in real-time.",
  keywords: ["portfolio", "investment", "tracker", "stocks", "crypto", "ETF"],
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    // iOS 26 blurs the status bar under "black-translucent"; with "default"
    // it takes the colour of the solid header below it.
    statusBarStyle: "default",
    title: "Portflow",
    startupImage: splashStartupImages(),
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The boot script sets the theme class before the first paint, so React
    // sees a class it did not render.
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <PwaRegistration>{children}</PwaRegistration>
      </body>
    </html>
  );
}
