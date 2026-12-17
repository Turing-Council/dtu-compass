import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ADR-015: `motion` stays out of first-load JS. Only client islands that are already loaded lazily may use it (through
// components/motion/lazy/island.tsx); everything else animates with CSS, rAF or WAAPI (components/motion/*).
const MOTION_ALLOWED = [
  "components/motion/lazy/**",
  "components/command-palette.tsx", // dynamic() in header-nav.tsx
  "components/assistant-panel.tsx", // import() in assistant-launcher.tsx
  "components/tour.tsx", // import() in tour-welcome.tsx
  // The planner island: plan/loader.tsx loads planner.tsx with dynamic(ssr: false); these are only imported from it.
  "app/\\(site\\)/plan/planner.tsx",
  "app/\\(site\\)/plan/board.tsx",
  "app/\\(site\\)/plan/programme.tsx",
  "app/\\(site\\)/plan/requirements.tsx",
  "app/\\(site\\)/plan/setup.tsx",
  "app/\\(site\\)/styleguide/motion-island-demo.tsx", // dynamic() in motion-demo.tsx
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: MOTION_ALLOWED,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // The package (and framer-motion under it), and the island wrapper that imports it.
              regex: "^(motion|framer-motion)(/.*)?$|(^|/)lazy/(island|features(-max)?)$",
              message:
                "`motion` loads only inside lazy islands (ADR-015): use components/motion/* (CSS/rAF) here, or add an already-lazy chunk to MOTION_ALLOWED in eslint.config.mjs.",
            },
          ],
        },
      ],
      // no-restricted-imports doesn't see dynamic import(): same rule for `import("motion…")`.
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportExpression[source.value=/^(motion|framer-motion)(\\/.*)?$|(^|\\/)lazy\\/(island|features(-max)?)$/]",
          message: "`motion` loads only inside lazy islands (ADR-015): import it from an allowed file (MOTION_ALLOWED in eslint.config.mjs).",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
