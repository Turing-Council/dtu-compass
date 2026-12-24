// How many courses this browser has saved, for the header. The one place that reads it until lib/saved.ts is here: then
// these two functions become its own count and its own subscription.
const KEY = "saved";

export function savedCount(): number {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const list = Array.isArray(raw) ? raw : (raw as { courses?: unknown } | null)?.courses;
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0; // storage blocked or unreadable
  }
}

export function subscribeSaved(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener("savedchange", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("savedchange", onChange);
  };
}
