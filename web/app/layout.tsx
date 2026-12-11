import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Poppins } from "next/font/google";
import { headers } from "next/headers";
import { JsonLd } from "@/components/json-ld";
import { THEME_SCRIPT } from "@/components/theme-script";
import { getI18n } from "@/lib/i18n-server";
import { organizationLd } from "@/lib/json-ld";
import { OG_LOCALE, SITE } from "@/lib/seo";
import { browserConfig } from "@/lib/sentry";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["500"],
});

// Every page renders per request; the CDN is the only page cache (02-architecture §4.6).
export const dynamic = "force-dynamic";

// Site-wide defaults; pages add their title, description and canonical/hreflang (lib/seo.ts).
export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return {
    // SITE_URL is read at build time (web/Dockerfile build arg).
    metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
    title: { default: "DTU Compass", template: "%s · DTU Compass" },
    description: t.siteDescription,
    manifest: "/site.webmanifest",
    openGraph: { siteName: "DTU Compass", type: "website", locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = {
  themeColor: "#030F4F",
};

/** Root shell: fonts, theme script and skip link. Header and footer live in the route-group layouts. */
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined; // set by proxy.ts on uncached pages (ADR-002)
  const { t } = await getI18n();
  const sentry = browserConfig();
  return (
    <html lang={t.htmlLang} className={`${poppins.variable} ${jetbrainsMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Static string, no user input: applies a saved theme before first paint. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Browser Sentry config, read at runtime by instrumentation-client.ts; absent while SENTRY_DSN is unset. */}
        {sentry && <meta name="sentry" content={sentry} />}
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="scheme-dark sr-only z-50 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          {t.skip}
        </a>
        <JsonLd data={organizationLd(SITE)} />
        {children}
      </body>
    </html>
  );
}
