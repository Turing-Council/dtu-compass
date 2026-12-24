"use client";

// The root layout is not rendered here: this brings the tokens and base styles, the fonts and the chosen theme.
import "./globals.css";
import { useLayoutEffect } from "react";
import { ErrorMessage, useErrorLang } from "@/components/error-message";
import { readTheme, showTheme } from "@/components/theme";
import { FONTS } from "./fonts";

/** Last resort when the root layout itself fails: replaces Next's raw built-in error page (#138). */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const lang = useErrorLang();
  useLayoutEffect(() => showTheme(readTheme()), []);
  return (
    <html lang={lang} className={`${FONTS} h-full antialiased`}>
      <body className="flex min-h-full flex-col justify-center">
        <main>
          <ErrorMessage kind="broken" error={error} />
        </main>
      </body>
    </html>
  );
}
