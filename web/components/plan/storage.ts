"use client";

const none = {
  getItem: (): string | null => null,
  setItem: (): void => {
    throw new Error("storage is blocked");
  },
  removeItem: (): void => {},
};

type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const orNone = (storage: () => Kept): Kept => {
  try {
    return storage();
  } catch {
    return none;
  }
};

/** localStorage; where the browser refuses even to hand it out, one that is empty and keeps nothing. */
export const browserStorage = () => orNone(() => localStorage);
/** The same for sessionStorage: what is kept for this tab only. */
export const tabStorage = () => orNone(() => sessionStorage);
