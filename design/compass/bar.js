// Tucks the compass switcher (#bar, filled by app.js) under the bottom edge. A small tab stays visible.
// Mouse: move to the bottom edge. Touch: tap the tab. Keyboard: tab to it, Enter; Escape closes; keys 1 to 5 still switch.
const bar = document.getElementById("bar"), tab = document.createElement("button"), names = () => [...bar.querySelectorAll("[data-v]")];
tab.type = "button"; tab.id = "tab"; tab.setAttribute("aria-controls", "bar");
tab.innerHTML = '<span></span><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 8l4-4 4 4"/></svg>';
bar.before(tab);
const show = (on) => { document.documentElement.classList.toggle("bar-open", on); bar.inert = !on; tab.setAttribute("aria-expanded", on); };
const label = () => { const n = (names().find((b) => b.dataset.v === location.hash.slice(1)) ?? names()[0])?.textContent ?? ""; tab.firstChild.textContent = n; tab.setAttribute("aria-label", `${n}. Switch compass`); };
new MutationObserver(label).observe(bar, { childList: true }); addEventListener("hashchange", label); label(); show(false);
tab.onclick = (e) => { show(true); if (!e.detail) names().find((b) => b.getAttribute("aria-pressed") === "true")?.focus(); }; // detail 0 = keyboard
addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; const y = innerHeight - e.clientY, r = bar.getBoundingClientRect(), over = e.clientX > r.left - 40 && e.clientX < r.right + 40; if (y < 14 && over) show(true); else if (y > 110 || !over) show(bar.contains(document.activeElement) && document.activeElement.matches(":focus-visible")); });
addEventListener("pointerdown", (e) => { if (!bar.contains(e.target) && !tab.contains(e.target)) show(false); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !bar.inert) { const back = bar.contains(document.activeElement); show(false); if (back) tab.focus(); } });
let from = scrollY; addEventListener("scroll", () => { if (Math.abs(scrollY - from) > 40) { from = scrollY; show(false); } }, { passive: true });
