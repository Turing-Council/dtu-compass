import { createCn } from "cn/config";

/**
 * Class merging (clsx + tailwind-merge semantics). Knows the brand type scale, so `text-body`
 * is merged as a font size and never drops a colour like `text-primary-foreground`.
 * Import `cn` from here, not from "cn".
 */
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "display", "title", "section", "card-title", "number", "number-sm", "course", "control", "control-lg", "body", "button", "detail", "small", "tiny", "code",
            // Old names: out when their last use is gone (app/tokens.css).
            "h1", "h2", "caption", "label",
          ],
        },
      ],
    },
  },
});
