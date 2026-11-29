/**
 * Calm state when the catalogue isn't available. Rendered by pages on the server (so it works
 * without JS) and by the route error boundaries for anything unexpected. No hooks or imports, so the
 * client boundary stays tiny.
 */
export function Unavailable() {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 sm:px-6">
      <p className="label-mono text-muted-foreground">Temporarily unavailable</p>
      <h1 className="mt-3 text-h1">The course catalogue is not available right now</h1>
      <p className="mt-3 max-w-prose text-muted-foreground">
        It may be loading or updating, which usually takes less than a minute. Nothing is wrong on your side.
      </p>
      {/* A plain reload: retries the server render without any client router code. */}
      <a href="" className="mt-6 inline-block text-link underline">
        Try again
      </a>
    </div>
  );
}
