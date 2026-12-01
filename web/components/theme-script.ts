// Not a "use client" module: imported from there, the root layout would get a client reference instead of
// the string, and its <head> would suspend during hydration until that chunk loaded (#147, React error #418).

export const THEME_KEY = "theme";

/**
 * Inline script for <head>: applies a saved manual theme before first paint (no flash), and sends a visitor
 * who chose Danish (localStorage `locale`, set by the language switch) from an English URL to its /da twin.
 * No saved theme means "system": CSS follows prefers-color-scheme via `color-scheme: light dark`.
 * The server never varies a page by this preference, so CDN-cached HTML stays identical for everyone.
 * CSP (ADR-002): runs under the nonce on uncached pages and under 'unsafe-inline' on CDN-cached ones.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);var p=location.pathname;if(localStorage.getItem("locale")==="da"&&!/^\\/da(\\/|$)/.test(p))location.replace("/da"+(p==="/"?"":p)+location.search+location.hash)}catch(e){}})()`;
