import { GAMES } from "../../tests/support/games.ts";

// The game draws only to a canvas, but it does publish one piece of
// state to the DOM: the current room's color, as the --game-text
// custom property on <body>. It also has a built-in playback mode,
// ?replay=<url>, which marks <body data-playback="done"> at the end.
//
// Game 1 uses no randomness, so nothing needs seeding. The test fakes
// the clock and fast-forwards through the minute the recording takes.

const RECORDING_URL = `${GAMES.adventure}recordings/game1-win.json`;

describe("Adventure", () => {
  it("a recorded run wins Game 1", () => {
    // Serve the recording as though it were on the game's own site.
    cy.intercept(RECORDING_URL, { fixture: "adventure-game1-win.json" });

    cy.clock();
    cy.visit(`${GAMES.adventure}?replay=${encodeURIComponent(RECORDING_URL)}`);
    cy.get("body").should("have.attr", "data-playback", "playing");

    // cy.tick runs a minute of game frames inside one browser task, so a
    // MutationObserver is only called once, at the end. Its records
    // still hold every change, though, as long as each one keeps the
    // value it replaced. The clock is stopped until the tick, so
    // attaching the observer here misses nothing.
    cy.document().then((doc) => {
      const styles: (string | null)[] = [];
      const observer = new doc.defaultView!.MutationObserver((records) => {
        for (const record of records) styles.push(record.oldValue);
      });
      observer.observe(doc.body, {
        attributes: true,
        attributeFilter: ["style"],
        attributeOldValue: true,
      });

      cy.tick(60_000);
      cy.get("body")
        .should("have.attr", "data-playback", "done")
        .then(() => {
          for (const record of observer.takeRecords()) styles.push(record.oldValue);
          styles.push(doc.body.getAttribute("style"));

          // Walking the route changes the color once per room, about
          // twenty times. Winning flashes the room through a new color
          // every frame for about four seconds, which is what pushes the
          // count far past that.
          const roomColors = styles.map(gameTextColor).filter((c, i, all) => c && c !== all[i - 1]);
          expect(roomColors.length).to.be.greaterThan(100);
        });
    });
  });
});

function gameTextColor(style: string | null): string {
  return /--game-text:\s*([^;]+)/.exec(style ?? "")?.[1].trim() ?? "";
}
