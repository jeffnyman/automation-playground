import { GAMES } from "../../tests/support/games.ts";
import { seedMathRandom } from "../../tests/support/seeded-random.ts";

// Gray-box: the game exposes its state as window.game, so the test can
// take over the clock, feed input one frame at a time, and read the
// result straight from the game's own objects.

type GameWindow = Cypress.AUTWindow & { game: any };

interface Recording {
  level: number;
  player: string;
  seed: number;
  frames: number[];
}

describe("Gauntlet", () => {
  beforeEach(() => {
    cy.fixture<Recording>("gauntlet-training1-win.json").as("win");
  });

  it("a recorded run clears Training One", function () {
    const win: Recording = this.win;
    openSteppedLevel(win);

    playStepped(win.frames).should("be.greaterThan", 0);
  });

  // Training One's outcome does not depend on the random rolls: the
  // recording above clears it whatever the seed. The rolls show up in
  // smaller things, like the direction and animation frame each ghost
  // starts with, so that is where seeding can be seen to work.
  it("the seed decides the random parts of the game", function () {
    const win: Recording = this.win;
    const ghostsFor = (seed: number) => {
      openSteppedLevel({ ...win, seed });
      return cy.window().then((page) =>
        (page as GameWindow).game.map.entities
          .filter((e: any) => e.monster)
          .map((e: any) => ({ dir: e.dir, dx: e.dx, dy: e.dy, df: e.df })),
      );
    };

    ghostsFor(1).then((first) => {
      expect(first).to.have.length.greaterThan(0);
      ghostsFor(1).should("deep.equal", first);
      ghostsFor(2).should("not.deep.equal", first);
    });
  });
});

function openSteppedLevel({ level, player, seed }: Omit<Recording, "frames">) {
  cy.visit(`${GAMES.gauntlet}?level=${level}&player=${player}`, {
    onBeforeLoad(page) {
      seedMathRandom(seed, page);

      // The game only rolls for a pain sound once the previous one has
      // finished playing. Audio runs on real time, so reporting every
      // sound as finished keeps the number of random rolls repeatable.
      Object.defineProperty(page.HTMLMediaElement.prototype, "ended", { get: () => true });
    },
  });

  cy.window().should((page) => {
    const { game } = page as GameWindow;
    expect(game?.map, "level loaded").to.exist;
    expect(game.is("help"), "help popup showing").to.equal(true);
  });

  // Stop the engine's own loop so the test decides when a frame runs.
  // The loop may already have one frame scheduled, so let it run out
  // while the level's help popup still has the game paused.
  cy.window().then((page) => {
    const { game } = page as GameWindow;
    game.runner.stop();
    return new Cypress.Promise<void>((resolve) => {
      let frames = 0;
      const wait = () => (++frames < 3 ? page.requestAnimationFrame(wait) : resolve());
      page.requestAnimationFrame(wait);
    }).then(() => {
      game.runner.frame = 0;
      game.resume();
    });
  });
}

// Plays input frames (bits: up 1, down 2, left 4, right 8, fire 16)
// and yields the frame on which player one started leaving through the
// exit, or -1 if they never did.
function playStepped(frames: number[]) {
  return cy.window().then((page) => {
    const { game } = page as GameWindow;
    const p = game.players[0];
    let exitAt = -1;
    frames.forEach((bits, i) => {
      p.moveUp((bits & 1) !== 0);
      p.moveDown((bits & 2) !== 0);
      p.moveLeft((bits & 4) !== 0);
      p.moveRight((bits & 8) !== 0);
      p.fire((bits & 16) !== 0);
      game.runner.update(game.runner.dstep);
      if (exitAt < 0 && p.exiting) exitAt = i + 1;
    });
    return exitAt;
  });
}
