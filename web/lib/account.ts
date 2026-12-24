// The account page's profile form (ACC-03; app/(site)/account/profile.tsx). No React, so tests/account.test.mjs runs it.

export type Profile = { display_name_untrusted: string; programme: string | null; start_term: string | null };
export type ProfileForm = { name: string; programme: string; start: string };

export const MAX_NAME = 80;
/** Longer than the api takes, counted as it counts: characters, without the spaces around the name. */
export const nameTooLong = (name: string) => [...name.trim()].length > MAX_NAME;

/** The api stores an empty display name as "anonymous"; the form shows that as an empty field. */
export const formOf = (p: Profile): ProfileForm => ({
  name: p.display_name_untrusted === "anonymous" ? "" : p.display_name_untrusted,
  programme: p.programme ?? "",
  start: p.start_term ?? "",
});

/**
 * What to send for a saved form: `display_name` for update_display_name (web only), `me` for update_me with only the
 * fields that changed (it refuses an empty call, and an empty select means "not set", never "clear it"); null: nothing.
 */
export function profileChanges(p: Profile, f: ProfileForm): { display_name: string | null; me: Record<string, string> | null } {
  const me = {
    ...(f.programme && f.programme !== p.programme ? { programme: f.programme } : {}),
    ...(f.start && f.start !== p.start_term ? { start_term: f.start } : {}),
  };
  return { display_name: f.name.trim() !== formOf(p).name ? f.name.trim() : null, me: Object.keys(me).length ? me : null };
}

/** Start terms to choose from: autumn and spring of the last seven years and the next, newest first, plus the saved one. */
export function startTerms(saved: string | null, year: number): string[] {
  const all = Array.from({ length: 9 }, (_, i) => year + 1 - i).flatMap((y) => [`${y}-autumn`, `${y}-spring`]);
  return saved && !all.includes(saved) ? [saved, ...all] : all;
}
