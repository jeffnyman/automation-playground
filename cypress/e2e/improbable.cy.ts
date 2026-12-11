import { GAMES } from "../../tests/support/games.ts";
import { PALETTES, type PaletteName } from "../../tests/support/c64-palettes.ts";

// Black-box: the deployed game is a bundle, so none of its state is
// reachable from the page. What the test can see is the DOM around
// the game, localStorage, and the canvas pixels themselves.
//
// The game runs on a fake clock, so the scene only moves when the test
// advances time. Reduced motion, set when Cypress starts the browser,
// makes the game skip its opening crawl.

describe("Improbable Mission", () => {
  beforeEach(() => {
    cy.clock();
    cy.visit(GAMES.improbable);
  });

  for (const name of Object.keys(PALETTES) as PaletteName[]) {
    it(`the ${name} palette paints every pixel`, () => {
      acceptMission();

      choosePalette(name);

      canvasColors().then((colors) => {
        for (const color of colors) expect(PALETTES[name], `canvas color #${color}`).to.include(color);
      });
    });
  }

  it("the chosen palette survives a reload", () => {
    acceptMission();
    choosePalette("pc64");

    cy.reload();
    acceptMission();

    cy.get(".palette.active").should("have.attr", "data-palette", "pc64");
    canvasColors().then((colors) => {
      for (const color of colors) expect(PALETTES.pc64, `canvas color #${color}`).to.include(color);
    });
  });
});

function acceptMission() {
  cy.get("#accept").click();
  cy.get("#app").should("be.visible");
  waitForFirstRoom();
}

// Sprite sheets load over the network in real time, so keep nudging
// the fake clock, with a short real pause each time, until the first
// room has actually been drawn.
function waitForFirstRoom(attempt = 1) {
  cy.tick(500, { log: false });
  canvasColors().then((colors) => {
    if (colors.length > 4) return;
    if (attempt >= 40) throw new Error("the first room was never drawn");
    cy.wait(100, { log: false });
    waitForFirstRoom(attempt + 1);
  });
}

function choosePalette(name: PaletteName) {
  cy.get(`.palette[data-palette="${name}"]`).click();
  // The new colors show up on the next frame the game draws.
  cy.tick(100);
}

// Every distinct color on the game canvas, as six-digit hex.
function canvasColors() {
  return cy.get<HTMLCanvasElement>("#game", { log: false }).then(([canvas]) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    const hex = (v: number) => v.toString(16).padStart(2, "0");
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(hex(data[i]) + hex(data[i + 1]) + hex(data[i + 2]));
    return [...seen];
  });
}
