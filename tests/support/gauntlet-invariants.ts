import type { Page } from "@playwright/test";

// Plays an already-opened, frame-stepped level with seeded random input,
// checking a set of rules after every frame. The rules come from the
// game's own code, not from the arcade original:
//
// - Nothing alive stands inside a wall, in the empty space outside
//   the dungeon, or off the map.
// - Health never goes below zero, and reaches zero only on death.
// - Health only rises from food or a potion (which make the player
//   glow) or from the bonus for reaching an exit.
// - The score never goes down.
// - Keys and potions never go negative.
//
// The input is a run of random "intentions": a direction (or none) and
// whether to fire, held for a random number of frames, with the odd
// potion thrown. The same seed always produces the same input.

export interface PlayOptions {
  inputSeed: number;
  frames: number;
  // The game decides collisions on whole pixels, rounding positions
  // down. Off by default, so this checks the game by its own rule;
  // turn it on to check exact, fractional positions instead.
  exactPositions?: boolean;
}

export interface Violation {
  rule: string;
  frame: number;
  detail: string;
  // For something overlapping a wall or the void: how far in it got,
  // in pixels, at its deepest.
  depth?: number;
}

export interface PlayResult {
  framesPlayed: number;
  ending: string;
  violations: Violation[];
}

export function playRandomly(page: Page, options: PlayOptions): Promise<PlayResult> {
  return page.evaluate(({ inputSeed, frames, exactPositions }) => {
    const { game } = window;
    const map = game.map;
    const player = game.players[0];
    const TILE = 32;
    const HEAL_GLOW_FRAMES = 30;

    // mulberry32, mixed with a constant so the input does not echo the
    // game's own random numbers when both use the same seed.
    let state = (inputSeed ^ 0x9e3779b9) >>> 0;
    const random = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const violations: Violation[] = [];
    const reported = new Map<string, Violation>();
    const report = (rule: string, frame: number, detail: string, place = "", depth?: number) => {
      // One report per rule per thing, so a monster stuck in a wall for
      // a thousand frames is one violation, not a thousand. It keeps the
      // deepest overlap seen.
      const key = `${rule}|${place}`;
      const earlier = reported.get(key);
      if (earlier) {
        if (depth !== undefined && depth > (earlier.depth ?? 0)) earlier.depth = depth;
        return;
      }
      const violation: Violation = { rule, frame, detail, ...(depth === undefined ? {} : { depth }) };
      reported.set(key, violation);
      violations.push(violation);
    };

    // The deepest wall or void cell a collision box overlaps, if any.
    const blockedUnder = (entity: any) => {
      let x = entity.x + entity.cbox.x;
      let y = entity.y + entity.cbox.y;
      if (!exactPositions) {
        x = Math.floor(x);
        y = Math.floor(y);
      }
      const { w, h } = entity.cbox;
      const x0 = Math.floor(x / TILE);
      const y0 = Math.floor(y / TILE);
      const x1 = Math.floor((x + w) / TILE - 1e-9);
      const y1 = Math.floor((y + h) / TILE - 1e-9);
      if (x0 < 0 || y0 < 0 || x1 >= map.tw || y1 >= map.th) return { name: "off the map", place: "edge", depth: TILE };
      let found: { name: string; place: string; depth: number } | null = null;
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const cell = map.cells[tx + ty * map.tw];
          const name = !cell || cell.nothing ? "in the void" : cell.wall !== undefined ? "in a wall" : null;
          if (!name) continue;
          const across = Math.min(x + w, (tx + 1) * TILE) - Math.max(x, tx * TILE);
          const down = Math.min(y + h, (ty + 1) * TILE) - Math.max(y, ty * TILE);
          const depth = Math.min(across, down);
          if (!found || depth > found.depth) found = { name, place: `cell ${tx},${ty}`, depth };
        }
      }
      return found;
    };
    const checkPlace = (who: string, entity: any, frame: number) => {
      const blocked = blockedUnder(entity);
      if (!blocked) return;
      const detail = `${blocked.place}, ${blocked.depth.toFixed(3)}px deep, at x=${entity.x}, y=${entity.y}`;
      report(`${who} ${blocked.name}`, frame, detail, blocked.place, blocked.depth);
    };

    let direction = 8;
    let firing = false;
    let hold = 0;
    let previous = { health: player.health, score: player.score, exiting: !!player.exiting };
    let frame = 0;
    let ending = "reached the frame limit";

    for (; frame < frames; frame++) {
      if (hold-- <= 0) {
        direction = Math.floor(random() * 9); // 0-7 the eight directions, 8 standing still
        firing = random() < 0.3;
        hold = 5 + Math.floor(random() * 55);
        if (random() < 0.02) player.nuke();
      }
      player.moveUp([0, 4, 5].includes(direction));
      player.moveDown([2, 6, 7].includes(direction));
      player.moveLeft([3, 5, 7].includes(direction));
      player.moveRight([1, 4, 6].includes(direction));
      player.fire(firing);

      game.runner.update(game.runner.dstep);

      // Once the game has moved on to the next level, the old map's
      // positions no longer mean anything.
      if (game.map === map) {
        if (!player.dead && !player.exiting) checkPlace("player", player, frame);
        for (const entity of map.entities) {
          if (entity.active && entity.monster) checkPlace(entity.type.name, entity, frame);
        }
      }

      if (player.health < 0) report("health below zero", frame, String(player.health));
      if (player.health === 0 && !player.dead) report("zero health but alive", frame, "");
      if (player.dead && player.health !== 0) report("dead with health left", frame, String(player.health));
      const healed = player.healing === HEAL_GLOW_FRAMES;
      const startedExiting = !!player.exiting && !previous.exiting;
      if (player.health > previous.health && !healed && !startedExiting) {
        report("health rose without food, potion or exit", frame, `${previous.health} -> ${player.health}`);
      }
      if (player.score < previous.score) report("score went down", frame, `${previous.score} -> ${player.score}`);
      if (player.keys < 0) report("negative keys", frame, String(player.keys));
      if (player.potions < 0) report("negative potions", frame, String(player.potions));

      previous = { health: player.health, score: player.score, exiting: !!player.exiting };
      if (player.dead) {
        ending = "the warrior died";
        break;
      }
      if (game.map !== map || !game.is("playing")) {
        ending = `the warrior left the level (the game is now "${game.current}")`;
        break;
      }
    }

    return { framesPlayed: frame, ending, violations };
  }, { exactPositions: false, ...options });
}
