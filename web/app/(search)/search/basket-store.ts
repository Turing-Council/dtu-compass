import { BASKET_KEY, withBasket } from "@/lib/explore";

/** Keeps the courses of "More like …" in this browser (REC-07). When it can't, the address still has them. */
export function keepBasket(codes: string[]) {
  try {
    localStorage.setItem(BASKET_KEY, withBasket(localStorage.getItem(BASKET_KEY), codes));
  } catch {}
}
