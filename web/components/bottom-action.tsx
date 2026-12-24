import type { ReactNode } from "react";

/**
 * The one main action of a page on a phone, always in reach at the bottom, where the tab bar is on other pages. `children` is
 * one large button. Only below 1024 px; on a computer the button stands in the page. It is `sticky`, so it never lies over
 * the end of the page: make it the last thing in it.
 */
export function BottomAction({ children }: { children: ReactNode }) {
  return (
    <div className="sticky inset-x-0 bottom-0 z-40 mt-auto flex gap-2.5 border-t bg-card px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:hidden print:hidden [&>*]:flex-1">
      {children}
    </div>
  );
}
