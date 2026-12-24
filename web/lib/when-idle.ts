/** Runs `job` once the page has nothing else to do, after 3 seconds at the latest. Gives back a function that calls it off. */
export function whenIdle(job: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(job, { timeout: 3000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(job, 1200); // Safari has no requestIdleCallback
  return () => clearTimeout(id);
}

/** The student asked the browser to use little data. */
export const savesData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
