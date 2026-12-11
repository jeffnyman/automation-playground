import { expect, openLocalGame, test } from "./support/local-game.ts";

// The tower as a graph: rooms and elevator stops, joined by doors and
// rides. These checks are about getting around, not about pieces.

const CHEATS = ["stayforever", "timelord"];

// Eleven layouts, 0 to 10, each placing the 32 rooms differently.
for (let map = 0; map <= 10; map++) {
  test(`on layout ${map}, the graph has a route from the start to every room`, async ({ page }) => {
    await openLocalGame(page, { map, seed: 1, cheats: CHEATS });
    const unreachable = await page.evaluate(() => {
      const h = window.__h;
      h.until(() => h.scene() === "elevator", 600);
      const out = [];
      for (let room = 1; room <= 32; room++) if (!h.tower.route(room)) out.push(room);
      return out;
    });
    expect(unreachable).toEqual([]);
  });
}

// The car only stops where a corridor meets the shaft, so routes only
// ever send it to a stop with a door. (Sent to a stop without one, it
// rolls on to the next that has one.) Here, every door stop on shaft 1,
// in a jumbled order.
test("the elevator stops at every door stop it's sent to", async ({ page }) => {
  await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
  const { wanted, reached } = await page.evaluate(() => {
    const h = window.__h;
    h.until(() => h.scene() === "elevator", 600);
    const stops = new Set<number>();
    for (let room = 1; room <= 32; room++)
      for (const door of h.tower.doors(room)) if (door.shaft === 1) stops.add(door.stop);
    const wanted = [...stops].sort((a, b) => ((a * 7) % 12) - ((b * 7) % 12));
    const reached = wanted.map((stop) => (h.tower.rideTo(stop), h.elevator.getCurrentPosition().y / 216));
    return { wanted, reached };
  });
  expect(wanted.length).toBeGreaterThan(3);
  expect(reached).toEqual(wanted);
});
