// Replaces Math.random with mulberry32, a small seeded generator, so
// every run with the same seed sees the same sequence of "random"
// numbers.
//
// Playwright copies this function into the page and runs it there, so
// the default target is the page itself. Cypress runs test code in its
// own frame and hands over the page's window, which is passed in as the
// target. The function must not refer to anything outside itself,
// because Playwright only copies its source.
export function seedMathRandom(seed: number, target: { Math: Math } = globalThis): void {
  let a = seed >>> 0;
  target.Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
