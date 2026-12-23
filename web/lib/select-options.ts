export type SelectOption = {
  value: string;
  label: string;
  /** Second line, smaller. */
  detail?: string;
  /** Stays in the list whatever is typed, last, below a line ("Another programme or exchange"). */
  always?: boolean;
};

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The options whose name holds every typed word, in any order; accents and capitals don't matter. `always` ones stay, at the end. */
export function filterOptions<T extends SelectOption>(options: readonly T[], query: string): { found: T[]; always: T[] } {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return {
    found: options.filter((o) => !o.always && words.every((w) => fold(o.label).includes(w))),
    always: options.filter((o) => o.always),
  };
}
