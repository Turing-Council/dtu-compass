"use client";

import dynamic from "next/dynamic";

/**
 * ACC-04 "Your account" on the privacy page: export and deletion. It asks the api who is signed in from the browser
 * (like the header's sign-in control), so the page's HTML stays the same for everyone and loads no extra JS up front.
 */
export const AccountIsland = dynamic(() => import("./account-island-body").catch(() => ({ default: () => null })), { ssr: false });
