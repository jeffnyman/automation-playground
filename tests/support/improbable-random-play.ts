import type { ImprobableScreen } from "./improbable-screen.ts";

// Plays with seeded random keys: a direction (or none) and maybe the
// fire button, held for a random number of game steps. The same seed
// always presses the same keys on the same steps.
//
// It can play several games at once, in lockstep: every game gets the
// same keys on the same step, the way two machines could share one
// joystick. Every few steps it calls `look`, which is where a test
// records or compares what is on the screens.

const DIRECTIONS = [[], ["ArrowLeft"], ["ArrowRight"], ["ArrowUp"], ["ArrowDown"]];

export interface RandomPlay {
  seed: number;
  steps: number;
  every: number;
  look: (step: number) => Promise<void>;
}

export async function playRandomly(screens: ImprobableScreen[], { seed, steps, every, look }: RandomPlay) {
  const random = mulberry32(seed ^ 0x9e3779b9);
  const press = (key: string) => Promise.all(screens.map((s) => s.page.keyboard.down(key)));
  const release = (key: string) => Promise.all(screens.map((s) => s.page.keyboard.up(key)));
  let held: string[] = [];
  let hold = 0;

  for (let step = 0; step < steps; step++) {
    if (hold-- <= 0) {
      const next = [...DIRECTIONS[Math.floor(random() * DIRECTIONS.length)]];
      if (random() < 0.2) next.push("Space");
      for (const key of held) if (!next.includes(key)) await release(key);
      for (const key of next) if (!held.includes(key)) await press(key);
      held = next;
      hold = 5 + Math.floor(random() * 35);
    }
    await Promise.all(screens.map((s) => s.ticks()));
    if (step % every === 0) await look(step);
  }
  for (const key of held) await release(key);
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Comparison {
  // The first step on which the screens had different shapes, if any.
  firstDifference: { step: number; scenes: string[] } | null;
  stepsCompared: number;
  // What the run got to, so a match can be told apart from a run that
  // never left the first corridor.
  distinctScreens: number;
  roomScreens: number;
}

// Plays the same random game on several screens in lockstep and
// compares their shapes (see ImprobableScreen.shape) every few steps,
// noting the first step where they differ.
export async function compareInLockstep(screens: ImprobableScreen[], { seed, steps, every }: Omit<RandomPlay, "look">) {
  const seen = new Set<string>();
  const result: Comparison = { firstDifference: null, stepsCompared: 0, distinctScreens: 0, roomScreens: 0 };

  await playRandomly(screens, {
    seed,
    steps,
    every,
    look: async (step) => {
      if (result.firstDifference) return;
      const shapes = await Promise.all(screens.map((s) => s.shape()));
      const scenes = await Promise.all(screens.map((s) => s.scene()));
      if (new Set(shapes).size > 1) {
        result.firstDifference = { step, scenes };
        return;
      }
      result.stepsCompared = step;
      seen.add(shapes[0]);
      if (scenes[0] === "room") result.roomScreens++;
    },
  });

  result.distinctScreens = seen.size;
  return result;
}

export interface ColorComparison {
  // The first step on which a pixel had a different palette color on
  // two screens, if any.
  firstDifference: { step: number; pixels: number } | null;
  stepsCompared: number;
  roomScreens: number;
  // Pixels skipped because at least one screen had a color outside the
  // palette there: the anti-aliased edges of the game's text.
  blendedPixels: number;
  pixelsCompared: number;
}

// Plays the same random game on several screens in lockstep and
// compares their exact colors, for games that should look the same, not
// just the same shape: one game in two browsers, say. Wherever every
// screen has a palette color, the colors must match. A color outside
// the palette is the browser's own blending of the edges of text, which
// each engine does its own way, so those pixels are counted and skipped.
export async function compareColorsInLockstep(
  screens: ImprobableScreen[],
  palette: readonly string[],
  { seed, steps, every }: Omit<RandomPlay, "look">,
) {
  const result: ColorComparison = {
    firstDifference: null,
    stepsCompared: 0,
    roomScreens: 0,
    blendedPixels: 0,
    pixelsCompared: 0,
  };
  const BLENDED = 255;

  await playRandomly(screens, {
    seed,
    steps,
    every,
    look: async (step) => {
      if (result.firstDifference) return;
      const [first, ...rest] = await Promise.all(
        screens.map(async (s) => Buffer.from(await s.paletteIndexes(palette), "base64")),
      );
      let differing = 0;
      for (const other of rest) {
        for (let i = 0; i < first.length; i++) {
          if (first[i] === BLENDED || other[i] === BLENDED) result.blendedPixels++;
          else if (first[i] !== other[i]) differing++;
          else result.pixelsCompared++;
        }
      }
      if (differing) {
        result.firstDifference = { step, pixels: differing };
        return;
      }
      result.stepsCompared = step;
      if ((await screens[0].scene()) === "room") result.roomScreens++;
    },
  });

  return result;
}
