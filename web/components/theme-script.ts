// Not a "use client" module: imported from there, the root layout would get a client reference instead of
// the string, and its <head> would suspend during hydration until that chunk loaded (#147, React error #418).

export const THEME_KEY = "theme";
export const MCP_BANNER_KEY = "mcp-banner";

/** The browser's own bar: the header's colour (`--card`) in each theme. */
export const THEME_COLORS = { light: "#FFFFFF", dark: "#1E1A1B" };

const THEME_COLOR_JS = `var h=document.documentElement,c={light:"${THEME_COLORS.light}",dark:"${THEME_COLORS.dark}"},f=function(){var t=h.getAttribute("data-theme");document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){var v=t==="system"?c[/dark/.test(m.media)?"dark":"light"]:c[t]||c.light;if(m.content!==v)m.content=v})};f();new MutationObserver(f).observe(h,{attributes:true,attributeFilter:["data-theme"]});new MutationObserver(f).observe(document.head,{childList:true});`;

/**
 * Inline script for <head>: applies a saved manual theme and a dismissed MCP banner before first paint (no flash), and sends a visitor
 * who chose Danish (localStorage `locale`, set by the language switch) from an English URL to its /da twin.
 * It keeps both `theme-color` tags right: with "system" each holds its own colour, else both that of the theme (an observer, because
 * the tags may be parsed after the script, React may add them again, and the theme button only sets `data-theme`).
 * No saved theme means light, the default: then nothing is set (globals.css).
 * The server never varies a page by this preference, so CDN-cached HTML stays identical for everyone.
 * CSP (ADR-002): runs under the nonce on uncached pages and under 'unsafe-inline' on CDN-cached ones.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t==="system"||t==="dark")document.documentElement.setAttribute("data-theme",t);${THEME_COLOR_JS}if(localStorage.getItem("${MCP_BANNER_KEY}")==="off")document.documentElement.setAttribute("data-mcp-banner","off");var p=location.pathname;if(localStorage.getItem("locale")==="da"&&!/^\\/da(\\/|$)/.test(p))location.replace("/da"+(p==="/"?"":p)+location.search+location.hash)}catch(e){}})()`;
