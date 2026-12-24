// Saved courses (the bookmark): course codes in this browser, last saved first, under the localStorage key `saved`.
// Reading and changing are pure functions, tested in tests/saved.test.mjs; components/save-button.tsx has the hook.

export const SAVED_KEY = "saved";
/** What we could not read is copied here before it is written over: never thrown away silently. */
export const SAVED_BACKUP_KEY = "saved-backup";

const CODE = /^[A-Z0-9]{1,10}$/;
type Store = Pick<Storage, "getItem" | "setItem">;

/** The codes in the stored text (it may be anything): valid ones, each once. `clean` is false when something was left out. */
export function parseSaved(raw: string | null): { codes: string[]; clean: boolean } {
  if (raw === null) return { codes: [], clean: true };
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return { codes: [], clean: false };
    const valid = list.filter((c): c is string => typeof c === "string" && CODE.test(c));
    return { codes: [...new Set(valid)], clean: valid.length === list.length };
  } catch {
    return { codes: [], clean: false };
  }
}

/** The list with `code` first, or without it. */
export function withSaved(codes: readonly string[], code: string, on: boolean): string[] {
  const rest = codes.filter((c) => c !== code);
  return on && CODE.test(code) ? [code, ...rest] : rest;
}

/** The list with `code` back at place `at` (Undo after removing it). */
export function insertSaved(codes: readonly string[], code: string, at: number): string[] {
  const rest = codes.filter((c) => c !== code);
  if (!CODE.test(code)) return rest;
  const i = Math.max(0, Math.min(at, rest.length));
  return [...rest.slice(0, i), code, ...rest.slice(i)];
}

/** The stored text, or null when the browser does not let us read. */
export function readSaved(store: () => Store): string | null {
  try {
    return store().getItem(SAVED_KEY);
  } catch {
    return null;
  }
}

/**
 * Saves or removes one course. Reads first, so a course saved in another tab a moment ago stays. False when the browser
 * did not keep it (storage blocked or full): tell the person.
 */
export function setSaved(store: () => Store, code: string, on: boolean): boolean {
  return change(store, (codes) => withSaved(codes, code, on));
}

/** Puts a removed course back where it was. */
export function putBackSaved(store: () => Store, code: string, at: number): boolean {
  return change(store, (codes) => insertSaved(codes, code, at));
}

function change(store: () => Store, next: (codes: string[]) => string[]): boolean {
  try {
    const s = store();
    const raw = s.getItem(SAVED_KEY);
    const { codes, clean } = parseSaved(raw);
    if (!clean && raw !== null) s.setItem(SAVED_BACKUP_KEY, raw);
    s.setItem(SAVED_KEY, JSON.stringify(next(codes)));
    return true;
  } catch {
    return false;
  }
}

const listeners = new Set<() => void>();

/** Calls `changed` after a change here (`setSavedHere`) or in another tab (the storage event; its key is null after a clear). */
export function subscribeSaved(changed: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === SAVED_KEY || e.key === null) changed();
  };
  listeners.add(changed);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(changed);
    removeEventListener("storage", onStorage);
  };
}

const told = (ok: boolean): boolean => {
  if (ok) for (const f of listeners) f();
  return ok;
};

/** `setSaved` in this browser, and every bookmark on the page follows. */
export function setSavedHere(code: string, on: boolean): boolean {
  return told(setSaved(() => localStorage, code, on));
}

/** `putBackSaved` in this browser, and every bookmark on the page follows. */
export function putBackSavedHere(code: string, at: number): boolean {
  return told(putBackSaved(() => localStorage, code, at));
}

/** Whether this browser keeps what we write: tried with a small value of our own. */
export function canKeep(store: () => Pick<Storage, "setItem" | "removeItem">): boolean {
  try {
    store().setItem("saved-probe", "1");
    store().removeItem("saved-probe");
    return true;
  } catch {
    return false;
  }
}
