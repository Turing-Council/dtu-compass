// Danish copies of screens. Used after lib.js, in the same script: `const { da } = …; const left = await da(frame);`
// WORDS = all sections of docs/design/2026-12-23-danish-words.json in one object, plus the Danish course names (title_da). Returns the visible words it could not translate.
const DAY = { Mon: "Man", Tue: "Tir", Wed: "Ons", Thu: "Tor", Fri: "Fre", Monday: "Mandag", Tuesday: "Tirsdag", Wednesday: "Onsdag", Thursday: "Torsdag", Friday: "Fredag" }, SEASON = { Spring: "Forår", Autumn: "Efterår", January: "Januar", June: "Juni", July: "Juli", August: "August" };
const KEEP = new Set(["DTU Compass", "Compute", "Aqua", "Bio", "Space", "Management", "Engineering Tech", "KU", "Claude", "ChatGPT", "kurser.dtu.dk", "karakterer.dtu.dk", "evaluering.dtu.dk", "Bjørn Sand Jensen", "Morten Mørup", "Georgios Arvanitidis", "My HCAI plan", "/5", "⌘K"]);
const num = (s) => s.replace(/(\d),(\d{3})/g, "$1#$2").replace(/(\d)\.(\d)/g, "$1,$2").replace(/#/g, ".").replace(/(\d)%/g, "$1 %");
const word = (s) => {
  if (WORDS[s] !== undefined) return WORDS[s];
  if (KEEP.has(s) || /^\d{5}$/.test(s) || /^[EF]\d[AB]?$/.test(s)) return s;
  if (/^[\d\s.,–:%+\-−()/⌘K]*$/.test(s)) return num(s);
  let m;
  if (s.includes(" · ")) { const p = s.split(" · ").map(word); return p.includes(null) ? null : p.join(" · "); }
  if ((m = s.match(/^(\d[\d,.]*) ECTS$/))) return num(m[1]) + " ECTS";
  if ((m = s.match(/^(Mon|Tue|Wed|Thu|Fri) ([\d–]+)$/))) return DAY[m[1]] + " " + m[2];
  if ((m = s.match(/^(Spring|Autumn), (Mon|Tue|Wed|Thu|Fri) ([\d–]+)(, in Danish)?$/))) return SEASON[m[1]] + ", " + DAY[m[2]].toLowerCase() + " " + m[3] + (m[4] ? ", på dansk" : "");
  if ((m = s.match(/^(Spring|Autumn) (\d{4})$/))) return SEASON[m[1]] + " " + m[2];
  if ((m = s.match(/^(Spr|Aut) (\d\d)$/))) return (m[1] === "Spr" ? "F" : "E") + m[2];
  if ((m = s.match(/^average, (\d+)% pass$/))) return `gennemsnit, ${m[1]} % består`;
  if ((m = s.match(/^Usual at DTU: (.+)$/))) return "Normalt på DTU: " + num(m[1]);
  if ((m = s.match(/^([\d,]+) (grades|answers|sign-ups|courses)$/))) return num(m[1]) + " " + { grades: "karakterer", answers: "svar", "sign-ups": "tilmeldte", courses: "kurser" }[m[2]];
  if ((m = s.match(/^(\d+)% (agree|disagree)$/))) return `${m[1]} % ${m[2] === "agree" ? "enige" : "uenige"}`;
  if ((m = s.match(/^Showing (\d+) of ([\d,]+) courses$/))) return `Viser ${m[1]} af ${num(m[2])} kurser`;
  if ((m = s.match(/^Show (all )?([\d,]+) courses$/))) return `Vis ${m[1] ? "alle " : ""}${num(m[2])} kurser`;
  if (/^MSc [A-Z]/.test(s)) return s; // study lines keep DTU's English names
  return null;
};
const da = async (root, own = {}) => {
  const left = new Set(), lost = [], phone = root.width < 500, short = phone ? { average: "gns." } : {};
  const seen = (n) => { for (let x = n; x && x !== root.parent; x = x.parent) if (!x.visible) return false; return true; };
  const inside = (n, re) => { for (let x = n.parent; x && x !== root.parent; x = x.parent) if (re.test(x.name)) return true; return false; };
  if (!phone) for (const i of root.findAllWithCriteria({ types: ["INSTANCE"] })) if (i.name === "Compass" && i.componentProperties["Ring names"]) i.setProperties({ "Ring names": "Danish" });
  for (const t of root.findAllWithCriteria({ types: ["TEXT"] })) {
    if (!seen(t) || inside(t, /^Compass$/)) continue;
    const s = t.characters; if (!s.trim()) continue;
    let to = own[s] ?? short[s] ?? word(s); if (s === "Saved" && inside(t, /^(Header|Tab bar|Footer)$/)) to = "Gemte";
    if (to === null) { left.add(s); continue; } if (to === s) continue;
    const parts = t.getStyledTextSegments(["fontName", "fontSize", "textStyleId", "fills"]);
    for (const p of parts) await figma.loadFontAsync(p.fontName);
    t.characters = to;
    if (parts.length > 1) for (const p of parts) {
      const a = p.characters.trim(); if (!a) continue;
      const b = [own[a], word(a), num(a), a].find((w) => w && to.includes(w)); if (!b) { lost.push(a); continue; }
      const from = to.indexOf(b), end = from + b.length;
      if (p.textStyleId) await t.setRangeTextStyleIdAsync(from, end, p.textStyleId); else { t.setRangeFontName(from, end, p.fontName); t.setRangeFontSize(from, end, p.fontSize); }
      t.setRangeFills(from, end, p.fills);
    }
  }
  return { left: [...left], lost };
};
