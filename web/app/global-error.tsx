"use client";

// The root layout is not rendered here: this brings the tokens (light/dark, as the device says) and base styles.
import "./globals.css";
import { ErrorMessage, useErrorLang } from "@/components/error-message";

/** Last resort when the root layout itself fails: replaces Next's raw built-in error page (#138). */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang={useErrorLang()} className="h-full antialiased">
      <body className="flex min-h-full flex-col justify-center">
        <main>
          <ErrorMessage kind="broken" error={error} />
        </main>
      </body>
    </html>
  );
}
