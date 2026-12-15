import { Kit } from "./support/kit.ts";
import { openRoom, SOURCE, test } from "./support/local-tapestry.ts";

// The loom's limit. A loom holds so many past selves; when a loop would
// make one too many, the oldest unravels. It's tried in room 7, Relay,
// where one past self holds plate a so another can reach plate b, with
// the game's dev option `?loom=N`.

test("a room without a loom of its own", async ({ page }) => {
  await openRoom(page, 7);
  const t = new Kit(page);
  await t.check("a room without a loom of its own keeps up to six past selves", (await t.st()).keep === 6);
});

test("a loom of one", async ({ page }) => {
  await openRoom(page, 7, { loom: 1 });
  const t = new Kit(page);
  let s = await t.st();
  await t.check("a loom of one: one peg, empty", s.keep === 1 && s.echoes === 0, s);
  await t.walkTo(4.2);
  await t.nextLoop();
  s = await t.st();
  await t.check("after the first loop, the peg is filled", s.echoes === 1, s);
  await t.frames(24);
  await t.walkTo(16.2, 300);
  await t.nextLoop();
  s = await t.frames(30);
  const unravelling = await page.evaluate(
    async (source) => (await import(`${source}echo/echo.ts`)).echoRoom.unravelling() as boolean,
    SOURCE,
  );
  await t.check("after the second, still one past self: the oldest unravelled", s.echoes === 1 && unravelling, {
    ...s,
    unravelling,
  });
  s = await t.leave(400);
  await t.check("...so Relay can't be done: the past self who held plate a is gone", s.room === 7, s);
});

test("a loom of two", async ({ page }) => {
  await openRoom(page, 7, { loom: 2 });
  const t = new Kit(page);
  await t.walkTo(4.2);
  await t.nextLoop();
  await t.frames(24);
  await t.walkTo(16.2);
  await t.nextLoop();
  await t.frames(18);
  const s = await t.leave();
  await t.check("a loom of two holds both past selves Relay needs: solved", s.room === 8, s);
});
