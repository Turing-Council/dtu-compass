import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Poppins } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { THEME_SCRIPT } from "@/components/theme-toggle";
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

export const metadata: Metadata = {
  // Pages are prerendered, so SITE_URL is read at build time (web/Dockerfile build arg).
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
  title: { default: "DTU Compass", template: "%s · DTU Compass" },
  description: "Grades, course evaluations and prerequisites for DTU courses. By Turing Council.",
  manifest: "/site.webmanifest",
  openGraph: { siteName: "DTU Compass", type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#030F4F",
};

/** Root shell: fonts, theme script, skip link and footer. The header lives in the route-group layouts. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} ${jetbrainsMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Static string, no user input: applies a saved theme before first paint. CSP: needs its sha256. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="scheme-dark sr-only z-50 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        {children}
        {/* TODO(#24): pass the dataset date from get_dataset_info once the API exists. */}
        <SiteFooter dataAsOf={null} />
      </body>
    </html>
  );
}
