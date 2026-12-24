import type { ReactNode } from "react";

/** Words with a time in them ("Spring, Mon 13–17") where the line may break: never inside the time. The text itself stays the same. */
export const keepTimes = (words: ReactNode): ReactNode =>
  typeof words !== "string"
    ? words
    : words.split(/(\d{1,2}–\d{1,2})/).map((part, i) =>
        i % 2 ? (
          <span key={i} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      );
