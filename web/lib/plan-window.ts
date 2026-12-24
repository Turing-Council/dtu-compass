// The planner's windows: what can be decided without a browser. No React, no DOM.

/**
 * Which element gets the focus after the window now opening: `back` when the caller names one, else what an open window
 * already keeps (one window leading to the next; `kept` is null when none is open), else what has the focus now.
 */
export const focusAfterWindow = <E>(kept: E | null, back: E | null | undefined, focused: E | null): E | null => back ?? kept ?? focused;
