import type * as SentryNext from "@sentry/nextjs";
import { clientOptions } from "@/lib/sentry";

// Off unless app/layout.tsx rendered <meta name="sentry"> (SENTRY_DSN at runtime). The SDK is its own chunk, so
// it isn't first-load JS (PERF-03). shortcut: errors before it loads are missed; import statically if the budget allows.
let capture: typeof SentryNext.captureRouterTransitionStart | undefined;
const meta = document.querySelector<HTMLMetaElement>('meta[name="sentry"]');
if (meta) {
  void import("@/lib/report-error").then((m) => m.loadSentry()).then(({ init, captureRouterTransitionStart }) => {
    init(clientOptions(JSON.parse(meta.content)));
    capture = captureRouterTransitionStart;
  });
}

export const onRouterTransitionStart: typeof SentryNext.captureRouterTransitionStart = (...a) => capture?.(...a);
