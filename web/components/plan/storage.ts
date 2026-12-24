"use client";

const none = {
  getItem: (): string | null => null,
  setItem: (): void => {
    throw new Error("storage is blocked");
  },
  removeItem: (): void => {},
};

/** localStorage; where the browser refuses even to hand it out, one that is empty and keeps nothing. */
export function browserStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  try {
    return localStorage;
  } catch {
    return none;
  }
}
