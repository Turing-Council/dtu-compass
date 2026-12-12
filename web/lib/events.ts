// ADR-001: the named usage events, in one typed list. Properties are enums and small numbers only: never free text,
// plan contents or user ids. They go to Umami's `umami.track` when its script is on the page; until Umami is deployed
// (ADR-001 is still Proposed, /privacy says statistics come later) this sends nothing.

export type EventName = "tour_start" | "tour_step" | "tour_skip" | "tour_finish";

type Umami = { track: (name: string, props?: Record<string, string | number>) => void };

export function track(name: EventName, props?: Record<string, string | number>): void {
  (globalThis as { umami?: Umami }).umami?.track(name, props);
}
