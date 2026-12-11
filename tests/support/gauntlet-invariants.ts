import type { Page } from "@playwright/test";

// Plays an already-opened, frame-stepped level with seeded random input,
// checking a set of rules after every frame. The rules come from the
// game's own code, not from the arcade original.
//
// For every player:
// - Nothing alive stands inside a wall, in the empty space outside
//   the dungeon, or off the map.
// - Health never goes below zero, and reaches zero only on death.
// - Health only rises from food or a potion (which make the player
//   glow) or from the bonus for reaching an exit.
// - The score never goes down.
// - Keys and potions never go negative.
//
// When two play, from the game's own comments on its two-player fixes:
// - Players on the map never overlap, because overlapping players
//   block each other's every move.
// - Once every player has died or exited, the level ends. A level that
//   waits for a player who can never finish is stuck forever.
//
// Every joined player without a brain of its own (the game's buddy has
// one) is driven by a run of random "intentions": a direction (or none)
// and whether to fire, held for a random number of frames, with the odd
// potion thrown. With `seek`, some intentions head for the nearest exit
// instead, so that runs actually reach the situations the exit rules
// are about. Each player has its own random stream, and the same seed
// always produces the same input.

export interface PlayOptions {
  inputSeed: number;
  frames: number;
  // How often, from 0 to 1, a new intention is to head for the exit:
  // one value for every player, or one per player in joining order.
  seek?: number | number[];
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

// What the run actually got to, so a clean run can be told apart from
// one that never reached the situations a rule is about.
export interface Coverage {
  players: number;
  exits: number;
  deaths: number;
  framesWithTwoOnTheMap: number;
}

export interface PlayResult {
  framesPlayed: number;
  ending: string;
  violations: Violation[];
  coverage: Coverage;
}

export function playRandomly(page: Page, options: PlayOptions): Promise<PlayResult> {
  return page.evaluate(({ inputSeed, frames, seek, exactPositions }) => {
    const { game } = window;
    const map = game.map;
    const players: any[] = [...game.players];
    const TILE = 32;
    const HEAL_GLOW_FRAMES = 30;
    const FRAMES_TO_END_A_LEVEL = 60;

    // mulberry32, one stream per player, mixed with a constant so the
    // input does not echo the game's own random numbers when both use
    // the same seed.
    const randomStream = (seed: number) => {
      let state = seed >>> 0;
      return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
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

    const cellAt = (tx: number, ty: number) =>
      tx < 0 || ty < 0 || tx >= map.tw || ty >= map.th ? null : map.cells[tx + ty * map.tw];
    const blocks = (cell: any) => !cell || cell.nothing || cell.wall !== undefined;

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
          const cell = cellAt(tx, ty);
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
      report(`${who} ${blocked.name}`, frame, detail, `${who}|${blocked.place}`, blocked.depth);
    };

    // Whether two players' collision boxes overlap, by the rule the game
    // itself uses between players and other things (Game.Math.overlap).
    // Unlike its wall rule, this one works on exact positions, and only
    // counts boxes that share at least a whole pixel in both directions.
    const overlap = (a: any, b: any) => {
      const [ax, ay, aw, ah] = [a.x + a.cbox.x, a.y + a.cbox.y, a.cbox.w, a.cbox.h];
      const [bx, by, bw, bh] = [b.x + b.cbox.x, b.y + b.cbox.y, b.cbox.w, b.cbox.h];
      return !(ax + aw - 1 < bx || bx + bw - 1 < ax || ay + ah - 1 < by || by + bh - 1 < ay);
    };

    // Steps to the nearest exit from every open tile, for players who
    // are heading there. Doors count as walls, since opening one takes a
    // key the player may not have.
    const exits = map.entities.filter((e: any) => e.exit === true);
    const doorAt = new Set(
      map.entities.filter((e: any) => e.door).map((e: any) => `${Math.floor(e.x / TILE)},${Math.floor(e.y / TILE)}`),
    );
    const distance = new Map<string, number>();
    const queue: [number, number][] = [];
    for (const e of exits) {
      const tile: [number, number] = [Math.floor(e.x / TILE), Math.floor(e.y / TILE)];
      distance.set(tile.join(","), 0);
      queue.push(tile);
    }
    for (let i = 0; i < queue.length; i++) {
      const [tx, ty] = queue[i];
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const key = `${tx + dx},${ty + dy}`;
        if (distance.has(key) || blocks(cellAt(tx + dx, ty + dy)) || doorAt.has(key)) continue;
        distance.set(key, distance.get(`${tx},${ty}`)! + 1);
        queue.push([tx + dx, ty + dy]);
      }
    }
    // Directions: 0 up, 1 right, 2 down, 3 left, 4 up-right, 5 up-left,
    // 6 down-right, 7 down-left, 8 standing still.
    const STEPS: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]];
    const towardExit = (p: any) => {
      const tx = Math.floor((p.x + TILE / 2) / TILE);
      const ty = Math.floor((p.y + TILE / 2) / TILE);
      let best = 8;
      let bestDistance = distance.get(`${tx},${ty}`) ?? Infinity;
      STEPS.forEach(([dx, dy], dir) => {
        const d = distance.get(`${tx + dx},${ty + dy}`);
        if (d === undefined || d >= bestDistance) return;
        // Only cut a corner when both sides of it are open.
        if (dx && dy && (!distance.has(`${tx + dx},${ty}`) || !distance.has(`${tx},${ty + dy}`))) return;
        best = dir;
        bestDistance = d;
      });
      return best;
    };

    // The players this run drives, each with its own intentions.
    const driven = players
      .map((p, n) => ({
        p,
        random: randomStream((inputSeed ^ 0x9e3779b9) + n * 0x85ebca6b),
        seek: Array.isArray(seek) ? (seek[n] ?? 0) : seek,
        direction: 8,
        seeking: false,
        firing: false,
        hold: 0,
      }))
      .filter(({ p }) => !p.controller?.brain);

    const coverage: Coverage = { players: players.length, exits: 0, deaths: 0, framesWithTwoOnTheMap: 0 };
    const previous = new Map(players.map((p) => [p, { health: p.health, score: p.score, exiting: !!p.exiting, dead: p.dead }]));
    let everyoneDoneAt = -1;
    let frame = 0;
    let ending = "reached the frame limit";

    for (; frame < frames; frame++) {
      for (const d of driven) {
        if (d.hold-- <= 0) {
          d.seeking = d.seek > 0 && d.random() < d.seek;
          d.direction = Math.floor(d.random() * 9);
          d.firing = !d.seeking && d.random() < 0.3;
          d.hold = 5 + Math.floor(d.random() * 55);
          if (d.random() < 0.02) d.p.nuke();
        }
        const dir = d.seeking ? towardExit(d.p) : d.direction;
        d.p.moveUp([0, 4, 5].includes(dir));
        d.p.moveDown([2, 6, 7].includes(dir));
        d.p.moveLeft([3, 5, 7].includes(dir));
        d.p.moveRight([1, 4, 6].includes(dir));
        d.p.fire(d.firing);
      }

      game.runner.update(game.runner.dstep);

      const leftTheLevel = game.map !== map || !game.is("playing");

      // Once the game has moved on to the next level, the old map's
      // positions no longer mean anything.
      if (!leftTheLevel) {
        for (const p of players) if (!p.dead && !p.exiting) checkPlace(p.type.name, p, frame);
        for (const entity of map.entities) {
          if (entity.active && entity.monster) checkPlace(entity.type.name, entity, frame);
        }
        const onTheMap = players.filter((p) => !p.dead && !p.exiting && !p.exited);
        if (onTheMap.length >= 2) coverage.framesWithTwoOnTheMap++;
        for (let i = 0; i < onTheMap.length; i++) {
          for (let j = i + 1; j < onTheMap.length; j++) {
            const [a, b] = [onTheMap[i], onTheMap[j]];
            if (overlap(a, b)) {
              report(
                "players overlap",
                frame,
                `${a.type.name} at x=${a.x}, y=${a.y}; ${b.type.name} at x=${b.x}, y=${b.y}`,
                `${a.type.name}|${b.type.name}`,
              );
            }
          }
        }
      }

      for (const p of players) {
        const was = previous.get(p)!;
        const who = p.type.name;
        if (p.health < 0) report(`${who}: health below zero`, frame, String(p.health));
        if (p.health === 0 && !p.dead) report(`${who}: zero health but alive`, frame, "");
        if (p.dead && p.health !== 0) report(`${who}: dead with health left`, frame, String(p.health));
        const healed = p.healing === HEAL_GLOW_FRAMES;
        const startedExiting = !!p.exiting && !was.exiting;
        if (p.health > was.health && !healed && !startedExiting) {
          report(`${who}: health rose without food, potion or exit`, frame, `${was.health} -> ${p.health}`);
        }
        if (p.score < was.score) report(`${who}: score went down`, frame, `${was.score} -> ${p.score}`);
        if (p.keys < 0) report(`${who}: negative keys`, frame, String(p.keys));
        if (p.potions < 0) report(`${who}: negative potions`, frame, String(p.potions));
        if (startedExiting) coverage.exits++;
        if (p.dead && !was.dead) coverage.deaths++;
        previous.set(p, { health: p.health, score: p.score, exiting: !!p.exiting, dead: p.dead });
      }

      if (leftTheLevel) {
        ending =
          game.is("lost") ? "every player died"
          : game.is("won") ? "the game was won"
          : "the players left the level";
        break;
      }

      if (players.every((p) => p.dead || p.exited)) {
        if (everyoneDoneAt < 0) everyoneDoneAt = frame;
        if (frame - everyoneDoneAt >= FRAMES_TO_END_A_LEVEL) {
          const state = players.map((p) => `${p.type.name} ${p.dead ? "dead" : "exited"}`).join(", ");
          report("the level never ended", everyoneDoneAt, `${state}, still playing ${FRAMES_TO_END_A_LEVEL} frames later`);
          ending = "the level got stuck";
          break;
        }
      }
    }

    return { framesPlayed: frame, ending, violations, coverage };
  }, { seek: 0, exactPositions: false, ...options });
}
