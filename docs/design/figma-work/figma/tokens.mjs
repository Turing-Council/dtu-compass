// Single source for the colour tokens: five palettes x light/dark. Figma, the CSS file and the contrast check all read this.
export const MODES = ["Campus light", "Campus dark", "Evergreen light", "Evergreen dark", "Signal light", "Signal dark", "Harbour light", "Harbour dark", "Plum light", "Plum dark"];
const BG = ["FRAME_FILL", "SHAPE_FILL"], TX = ["TEXT_FILL", "SHAPE_FILL", "STROKE_COLOR"], LN = ["STROKE_COLOR"], ANY = ["FRAME_FILL", "SHAPE_FILL", "STROKE_COLOR"], FX = ["EFFECT_COLOR"];
// name, css variable, scopes, what it is for
export const TOKENS = [
  ["surface/page", "--background", BG, "The page behind everything"],
  ["surface/card", "--card", BG, "Cards, menus, modals, the header. Always with a line around it"],
  ["surface/well", "--muted", BG, "Inside a card: course codes, empty slots, quiet boxes"],
  ["surface/field", "--field", BG, "Inside anything you fill in or press. Always with line/edge around it"],
  ["surface/inverse", "--inverse", BG, "Black button, short messages, the slot of this course"],
  ["surface/footer", "--footer", BG, "The footer"],
  ["surface/skeleton", "--skeleton", BG, "Shapes while something loads"],
  ["surface/scrim", "--scrim", BG, "Over the page when a modal is open"],
  ["text/main", "--foreground", TX, "Everything you read first"],
  ["text/second", "--muted-foreground", TX, "Times, notes, sample sizes"],
  ["text/tag", "--secondary-foreground", TX, "The word in a normal tag"],
  ["text/on press", "--primary-foreground", TX, "On press/main and on solid bad/main"],
  ["text/on inverse", "--inverse-foreground", TX, "On surface/inverse"],
  ["text/on footer", "--footer-foreground", TX, "Second text in the footer"],
  ["text/on footer strong", "--footer-strong", TX, "First text in the footer"],
  ["press/main", "--primary", ANY, "The main button, a ticked box, where you are"],
  ["press/hover", "--primary-hover", ANY, "The main button under the pointer"],
  ["press/text", "--link", TX, "Links and selected words"],
  ["press/tint", "--accent", BG, "A selected or hovered row"],
  ["press/halo", "--ring-halo", FX, "Soft ring around a focused field"],
  ["press/on footer", "--footer-accent", ANY, "The needle in the footer logo"],
  ["focus/ring", "--ring", LN, "Ring around whatever has keyboard focus"],
  ["line/soft", "--border", LN.concat(BG), "Around cards and between rows"],
  ["line/strong", "--border-strong", LN.concat(BG), "Empty slots you can pick, connecting lines"],
  ["line/float", "--border-float", LN.concat(BG), "Around what floats above the page: menus, panels, windows"],
  ["line/edge", "--input", LN.concat(BG), "Around everything you press or fill in, 3 to 1 or more"],
  ["good/main", "--good", ANY, "Good or information: solid marks"],
  ["good/text", "--good-text", TX, "Good or information: words"],
  ["good/surface", "--good-surface", BG, "Good or information: tint"],
  ["good/on inverse", "--good-on-inverse", TX, "The tick in a short message"],
  ["bad/main", "--bad", ANY, "Bad or heavy: solid marks"],
  ["bad/text", "--bad-text", TX, "Bad or heavy: words"],
  ["bad/surface", "--bad-surface", BG, "Bad or heavy: tint"],
  ["bad/on inverse", "--bad-on-inverse", ANY, "The mark of a problem in a short message"],
  ["check/main", "--check", ANY, "A warning you can live with: solid mark"],
  ["check/text", "--check-text", TX, "A warning you can live with: words"],
  ["check/surface", "--check-surface", BG, "A warning you can live with: tint"],
  ["star/fill", "--star", BG, "Rating stars"],
  ["star/edge", "--star-edge", LN, "Rating stars, outline"],
  ["data/pass", "--chart-pass", ANY, "Passed grades"],
  ["data/fail", "--chart-fail", ANY, "Failed grades. Grey, never the bad colour"],
  ["data/absent", "--chart-absent", ANY, "Did not show up"],
  ["data/normal", "--chart-normal", ANY, "Normal values in dots and meters"],
  ["data/track", "--chart-track", ANY, "Empty part of a bar"],
  ["scale/1 strongly disagree", "--scale-1", ANY, "Answer scale, worst"],
  ["scale/2 disagree", "--scale-2", ANY, "Answer scale"],
  ["scale/3 neutral", "--scale-3", ANY, "Answer scale, middle"],
  ["scale/4 agree", "--scale-4", ANY, "Answer scale"],
  ["scale/5 strongly agree", "--scale-5", ANY, "Answer scale, best"],
  ["degree/programme", "--cat-programme", ANY, "Programme-specific courses"],
  ["degree/foundation", "--cat-foundation", ANY, "Polytechnical foundation"],
  ["degree/electives", "--cat-elective", ANY, "Electives"],
  ["degree/thesis", "--cat-thesis", ANY, "Master's thesis"],
  ["shadow/low", "--shadow-ink-1", FX, "Under the big search field"],
  ["shadow/mid", "--shadow-ink-2", FX, "Under menus and short messages"],
  ["shadow/high", "--shadow-ink-3", FX, "Under modals"],
];
// alias inside the collection instead of a second copy of the same value
export const ALIAS = { "focus/ring": "press/main", "data/pass": "good/main", "scale/1 strongly disagree": "bad/main", "scale/5 strongly agree": "good/main" };
const L = (o) => ({ "surface/card": "#FFFFFF", "surface/field": "#FFFFFF", "text/on press": "#FFFFFF", "text/on inverse": "#FFFFFF", "shadow/low": "#1A171714", "shadow/mid": "#1A17172E", "shadow/high": "#1A171738", "surface/scrim": "#0F0D0D73", "star/fill": "#E9B100", "star/edge": "#B98900", ...o });
const D = (o) => ({ "shadow/low": "#00000052", "shadow/mid": "#0000007A", "shadow/high": "#00000099", "surface/scrim": "#000000A6", "star/fill": "#F2C744", "star/edge": "#C99A1B", ...o });
const DEG_L = { "degree/programme": "#2F3EEA", "degree/foundation": "#0E8757", "degree/electives": "#C9548C", "degree/thesis": "#79238E" };
const DEG_D = { "degree/programme": "#7B86F5", "degree/foundation": "#62D9A0", "degree/electives": "#D9588C", "degree/thesis": "#E4AAFE" };
const GOOD_L = { "good/main": "#316BAF", "good/text": "#1F5288", "good/surface": "#E9F0F8", "scale/4 agree": "#93B7DC" }, GOOD_D = { "good/main": "#6BA6E5", "good/text": "#A5CBF3", "good/surface": "#17293C", "scale/4 agree": "#3F6A99" };
const BAD_L = { "bad/main": "#C2511F", "bad/text": "#8F3A14", "bad/surface": "#FCEDE5", "scale/2 disagree": "#E8AC90" }, BAD_D = { "bad/main": "#EB8252", "bad/text": "#F7B597", "bad/surface": "#3B2116", "scale/2 disagree": "#9A5638" };
const CHK_L = { "check/main": "#E0A100", "check/text": "#7A4D00", "check/surface": "#FFF3D1" }, CHK_D = { "check/main": "#E9B949", "check/text": "#F3D27F", "check/surface": "#382C10" };
export const VALUES = {
  "Campus light": L({ ...DEG_L, ...GOOD_L, ...BAD_L, ...CHK_L, "surface/page": "#F6F4F4", "surface/well": "#F1EDED", "surface/inverse": "#1A1717", "surface/footer": "#0F0D0D", "surface/skeleton": "#E3DADA", "text/main": "#1A1717", "text/second": "#5F5757", "text/tag": "#3D3636", "text/on footer": "#CFC6C6", "press/main": "#990000", "press/hover": "#7A0000", "press/text": "#990000", "press/tint": "#FBF3F3", "press/halo": "#99000029", "line/soft": "#E3DADA", "line/strong": "#CFC3C3", "line/edge": "#8C8282", "data/fail": "#9A8F8F", "data/absent": "#DDD3D3", "data/normal": "#8A8080", "data/track": "#E9E2E2", "scale/3 neutral": "#E3DADA" }),
  "Campus dark": D({ ...DEG_D, ...GOOD_D, ...BAD_D, ...CHK_D, "surface/page": "#141213", "surface/card": "#1E1A1B", "surface/well": "#2A2526", "surface/field": "#141213", "surface/inverse": "#F5F1F1", "surface/footer": "#0C0A0B", "surface/skeleton": "#352E2F", "text/main": "#F5F1F1", "text/second": "#B9AEAE", "text/tag": "#D9D0D0", "text/on press": "#210A0C", "text/on inverse": "#1A1717", "text/on footer": "#B9AEAE", "press/main": "#F0626A", "press/hover": "#F68289", "press/text": "#F68289", "press/tint": "#301C1E", "press/halo": "#F0626A47", "line/soft": "#3A3132", "line/strong": "#54484A", "line/edge": "#908485", "data/fail": "#8F8485", "data/absent": "#4C4344", "data/normal": "#9A8F8F", "data/track": "#3A3233", "scale/3 neutral": "#54494A" }),
  "Evergreen light": L({ ...DEG_L, ...GOOD_L, ...BAD_L, ...CHK_L, "degree/foundation": "#8A6A12", "check/main": "#F2A93B", "surface/page": "#F3F7F5", "surface/well": "#EAF1EE", "surface/inverse": "#0F2E29", "surface/footer": "#0B1A17", "surface/skeleton": "#D6E5E0", "text/main": "#0F2E29", "text/second": "#4C665F", "text/tag": "#2F4A44", "text/on footer": "#BFD3CD", "press/main": "#0E6B5C", "press/hover": "#0A5246", "press/text": "#0E6B5C", "press/tint": "#EEF6F3", "press/halo": "#0E6B5C2E", "line/soft": "#D6E5E0", "line/strong": "#B5CCC5", "line/edge": "#748C85", "data/fail": "#84958F", "data/absent": "#D3DEDA", "data/normal": "#778982", "data/track": "#DFEAE6", "scale/3 neutral": "#D6E0DC" }),
  "Evergreen dark": D({ ...DEG_D, ...GOOD_D, ...BAD_D, ...CHK_D, "degree/foundation": "#AD8F14", "degree/electives": "#EE6B9E", "check/main": "#FFB84D", "surface/page": "#0B1A17", "surface/card": "#102620", "surface/well": "#1A332C", "surface/field": "#0B1A17", "surface/inverse": "#E7F2EF", "surface/footer": "#071210", "surface/skeleton": "#234038", "text/main": "#E7F2EF", "text/second": "#9DB9B1", "text/tag": "#C4D8D2", "text/on press": "#06201B", "text/on inverse": "#0F2E29", "text/on footer": "#9DB9B1", "press/main": "#3CC2A8", "press/hover": "#66D3BE", "press/text": "#66D3BE", "press/tint": "#14342C", "press/halo": "#3CC2A847", "line/soft": "#234038", "line/strong": "#355A50", "line/edge": "#6E8F86", "data/fail": "#7F958E", "data/absent": "#2F4A43", "data/normal": "#8BA19A", "data/track": "#234038", "scale/3 neutral": "#3A564E" }),
  "Signal light": L({ ...DEG_L, ...GOOD_L, ...BAD_L, ...CHK_L, "surface/page": "#F7F8F3", "surface/well": "#EFF1E8", "surface/inverse": "#16141F", "surface/footer": "#111014", "surface/skeleton": "#E0E3D6", "text/main": "#16141F", "text/second": "#5C5A66", "text/tag": "#3A3844", "text/on footer": "#C9C8D0", "press/main": "#16141F", "press/hover": "#35313F", "press/text": "#456F00", "press/tint": "#F3FADF", "press/halo": "#B8F03CB3", "line/soft": "#E4E6DC", "line/strong": "#CDD0C2", "line/edge": "#85847F", "data/fail": "#92918F", "data/absent": "#DADBD3", "data/normal": "#85848A", "data/track": "#E6E8DE", "scale/3 neutral": "#DFE1D7" }),
  "Signal dark": D({ ...DEG_D, ...GOOD_D, ...BAD_D, ...CHK_D, "surface/page": "#111014", "surface/card": "#1A191F", "surface/well": "#26252D", "surface/field": "#111014", "surface/inverse": "#F4F4F6", "surface/footer": "#0A090C", "surface/skeleton": "#2E2D36", "text/main": "#F4F4F6", "text/second": "#ABA9B5", "text/tag": "#D2D1D8", "text/on press": "#16141F", "text/on inverse": "#16141F", "text/on footer": "#ABA9B5", "press/main": "#C6F24E", "press/hover": "#D6F77D", "press/text": "#C6F24E", "press/tint": "#22271A", "press/halo": "#C6F24E47", "line/soft": "#2E2D36", "line/strong": "#474552", "line/edge": "#83818D", "data/fail": "#85838F", "data/absent": "#3C3B45", "data/normal": "#95939F", "data/track": "#2E2D36", "scale/3 neutral": "#4A4954" }),
  "Harbour light": L({ ...DEG_L, ...BAD_L, ...CHK_L, "degree/programme": "#5B3FC4", "degree/foundation": "#7A7000", "good/main": "#0D7F74", "good/text": "#075E55", "good/surface": "#E3F3F1", "scale/4 agree": "#83C2BB", "surface/page": "#F3F5F8", "surface/well": "#EAEEF3", "surface/inverse": "#101C2C", "surface/footer": "#0A1420", "surface/skeleton": "#D8E0E9", "text/main": "#101C2C", "text/second": "#515E6E", "text/tag": "#334152", "text/on footer": "#C0CBD8", "press/main": "#1B4FB8", "press/hover": "#153E92", "press/text": "#1B4FB8", "press/tint": "#EEF3FC", "press/halo": "#1B4FB82E", "line/soft": "#D8E0E9", "line/strong": "#BCC8D5", "line/edge": "#768495", "data/fail": "#8894A2", "data/absent": "#D4DBE3", "data/normal": "#7B8796", "data/track": "#DFE5EC", "scale/3 neutral": "#D8DEE5" }),
  "Harbour dark": D({ ...DEG_D, ...BAD_D, ...CHK_D, "degree/programme": "#7E7AEF", "degree/foundation": "#A38B09", "degree/electives": "#EE6B9E", "good/main": "#43BDB0", "good/text": "#8ADBD2", "good/surface": "#0F2F2E", "scale/4 agree": "#2C756E", "surface/page": "#0B1420", "surface/card": "#121E2D", "surface/well": "#1C2A3B", "surface/field": "#0B1420", "surface/inverse": "#EDF2F8", "surface/footer": "#070D16", "surface/skeleton": "#26374A", "text/main": "#EDF2F8", "text/second": "#A3B2C4", "text/tag": "#CBD6E2", "text/on press": "#08152B", "text/on inverse": "#101C2C", "text/on footer": "#A3B2C4", "press/main": "#7FA8F5", "press/hover": "#A0C0FA", "press/text": "#A0C0FA", "press/tint": "#1A2A45", "press/halo": "#7FA8F547", "line/soft": "#26374A", "line/strong": "#3B5067", "line/edge": "#738499", "data/fail": "#7F8EA0", "data/absent": "#304257", "data/normal": "#8E9DAE", "data/track": "#26374A", "scale/3 neutral": "#40536A" }),
  "Plum light": L({ ...DEG_L, ...GOOD_L, ...BAD_L, ...CHK_L, "degree/thesis": "#6B5B00", "surface/page": "#F7F4F6", "surface/well": "#F1ECEF", "surface/inverse": "#211620", "surface/footer": "#150D14", "surface/skeleton": "#E5DAE1", "text/main": "#211620", "text/second": "#64565F", "text/tag": "#43343E", "text/on footer": "#D1C4CC", "press/main": "#7A2158", "press/hover": "#5E1743", "press/text": "#7A2158", "press/tint": "#FAF1F6", "press/halo": "#7A21582E", "line/soft": "#E5DAE1", "line/strong": "#D0C1CA", "line/edge": "#8E7F88", "data/fail": "#998C94", "data/absent": "#DDD2D9", "data/normal": "#8B7E86", "data/track": "#EAE1E7", "scale/3 neutral": "#E3D9DF" }),
  "Plum dark": D({ ...DEG_D, ...GOOD_D, ...BAD_D, ...CHK_D, "degree/thesis": "#CDBB4A", "surface/page": "#161014", "surface/card": "#21181E", "surface/well": "#2D222A", "surface/field": "#161014", "surface/inverse": "#F6F0F4", "surface/footer": "#0D090C", "surface/skeleton": "#3A2C35", "text/main": "#F6F0F4", "text/second": "#BBACB6", "text/tag": "#DACED6", "text/on press": "#2A0A1D", "text/on inverse": "#211620", "text/on footer": "#BBACB6", "press/main": "#E58BBE", "press/hover": "#EFAAD0", "press/text": "#EFAAD0", "press/tint": "#35202D", "press/halo": "#E58BBE47", "line/soft": "#3A2C35", "line/strong": "#56444F", "line/edge": "#91828C", "data/fail": "#90828B", "data/absent": "#4B3D46", "data/normal": "#9D9098", "data/track": "#3A2C35", "scale/3 neutral": "#54454E" }),
};
const EXTRA = { "text/on footer strong": "FFFFFF F5F1F1 FFFFFF E7F2EF FFFFFF F4F4F6 FFFFFF EDF2F8 FFFFFF F6F0F4", "press/on footer": "F0626A F0626A 3CC2A8 3CC2A8 C6F24E C6F24E 7FA8F5 7FA8F5 E58BBE E58BBE", "good/on inverse": "8FB9E6 1F5288 8FB9E6 1F5288 8FB9E6 1F5288 8ADBD2 075E55 8FB9E6 1F5288" };
for (const [t, v] of Object.entries(EXTRA)) v.split(" ").forEach((h, i) => (VALUES[MODES[i]][t] = "#" + h));
// A shadow does not show on a dark page, so what floats gets the stronger line there.
for (const m of MODES) Object.assign(VALUES[m], { "line/float": VALUES[m][m.endsWith("dark") ? "line/strong" : "line/soft"], "bad/on inverse": "#C2511F" });
for (const m of MODES) for (const [a, b] of Object.entries(ALIAS)) VALUES[m][a] = VALUES[m][b];
