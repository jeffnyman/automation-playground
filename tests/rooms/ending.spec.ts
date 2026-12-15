import type { Page } from "@playwright/test";
import { Kit } from "./support/kit.ts";
import { idle, openRoom, SOURCE, test } from "./support/local-tapestry.ts";

// The ending, opened directly: the wraith walks to the loom, the quote
// fades as it goes, the tapestry weaves, and the wraith is released.

const look = (page: Page) =>
  page.evaluate(async (source) => {
    const { echoRoom } = await import(`${source}echo/echo.ts`);
    const { character } = await import(`${source}character/character.ts`);
    const { finalScene } = await import(`${source}scene/final-scene.ts`);
    const { gc } = await import(`${source}core/config.ts`);
    return {
      ending: echoRoom.atEnding() as boolean,
      title: gc.splashScreen as boolean,
      passage: !!document.querySelector(".quote-overlay.visible"),
      x: +(character.position().x / 40).toFixed(2),
      walked: +character.finalWalk().toFixed(2),
      released: finalScene.isReleased() as boolean,
    };
  }, SOURCE);

test("the ending", async ({ page }) => {
  await openRoom(page, 30);
  const t = new Kit(page);
  let a = await look(page);
  await t.check("?room=30 opens the ending, with no title and no passage", a.ending && !a.title && !a.passage, a);
  await t.check("the wraith starts at the left, the quote still whole", a.x < 2 && a.walked < 0.1, a);
  await page.keyboard.press("KeyR");
  await idle(page, 300);
  const restart = await page.evaluate(
    async (source) => (await import(`${source}echo/echo.ts`)).echoRoom.takeRestart() as boolean,
    SOURCE,
  );
  a = await look(page);
  await t.check("R does nothing at the ending", a.ending && !restart && a.x > 0, a);
  // The original waits up to 20 s for these, polling. Here they're
  // conditions the driver checks on every step.
  await t.wait("s.x > 7.5", 20 * 60);
  a = await look(page);
  await t.check("halfway to the loom, the quote is half faded", a.walked > 0.4 && a.walked < 0.7, a);
  await t.wait("s.x > 15.5", 30 * 60);
  await idle(page, 500);
  a = await look(page);
  await t.check("the wraith stops in the middle, under the loom, and the quote is gone", Math.abs(a.x - 15.55) < 0.05 && a.walked === 1, a);
  await idle(page, 1500);
  const x = (await look(page)).x;
  await t.check("...and stays there while the tapestry weaves", x === a.x, { before: a.x, after: x });
  for (let i = 0; i < 120 && !(a = await look(page)).released; i++) await idle(page, 250);
  await t.check("the tapestry finishes and the wraith is released", a.released, a);

  // Weave speed: each row takes as long as the time spent in its room
  // says.
  const speed = await page.evaluate(async (source) => {
    const { rowMs, weaveDuration } = await import(`${source}weave/tapestry.ts`);
    const room = (r: number, seconds: number) => ({ room: r, segments: [], knots: [], marks: [], skipped: false, steps: seconds * 60 });
    const quick = Array.from({ length: 29 }, (_, r) => room(r, 15));
    const caught = quick.map((x) => (x.room === 5 ? room(5, 600) : x));
    return {
      s15: Math.round(rowMs(room(0, 15))),
      s60: Math.round(rowMs(room(0, 60))),
      s300: Math.round(rowMs(room(0, 300))),
      s3600: Math.round(rowMs(room(0, 3600))),
      quick: Math.round(weaveDuration(quick)),
      caught: Math.round(weaveDuration(caught)),
      // Rows start 260 ms apart: when room 6 (held ten minutes) and room
      // 11 (15 s) are done.
      room6Done: Math.round(5 * 260 + rowMs(caught[5])),
      room11Done: Math.round(10 * 260 + rowMs(caught[10])),
    };
  }, SOURCE);
  await t.check("a room passed in 15 s weaves in about a second; one of five minutes in over three", speed.s15 < 1100 && speed.s300 > 3000, speed);
  await t.check(
    "longer in a room, slower its row, but never past 3.8 s",
    speed.s15 < speed.s60 && speed.s60 < speed.s300 && speed.s300 < speed.s3600 && speed.s3600 <= 3800,
    speed,
  );
  await t.check("a quick journey weaves in under 9 s", speed.quick < 9000, speed);
  await t.check(
    "a room held for ten minutes is still weaving after the quick rooms five rows below it are done",
    speed.room6Done > speed.room11Done,
    speed,
  );
});
