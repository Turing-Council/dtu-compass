/**
 * For answers that can come in another order than they were asked for: `ask()` when one is asked, and the function it gives
 * says whether that is still the last one. An older answer is then left alone.
 */
export function latest() {
  let last = 0;
  return () => {
    const mine = ++last;
    return () => mine === last;
  };
}
