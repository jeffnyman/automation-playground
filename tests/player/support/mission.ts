// The mission: collect the pieces, assemble the punch cards on the
// pocket computer, and open Elvin's door. Installed into the page after
// the planner (see local-game.ts).
//
// The player reads where the pieces are from the game's own state,
// instead of searching every piece of furniture the way a person
// would. That's a shortcut through the game, not a claim about it. A
// win shows that everything from finding a piece to opening the door
// works on a layout. It doesn't show the game can be won against the
// robots and the clock: invincibility and a frozen clock are on.

export function installMission() {
  const H = window.__h;
  const T = H.tower;
  const P = H.planner;
  const M: any = (H.mission = {});

  const [UP, DOWN, LEFT, RIGHT, FIRE] = [1, 2, 4, 8, 16];

  // ---- Collecting ---------------------------------------------------
  // Rooms that still hold a piece, with the furniture holding them.
  M.pieceRooms = () => {
    const rooms = new Map<number, any[]>();
    for (let room = 1; room <= 32; room++) {
      const holding = H.game
        .getRoom(room)
        .getFurnitureItems()
        .filter((f: any) => f.isVisible() && f.getContents() === "puzzle");
      if (holding.length) rooms.set(room, holding);
    }
    return rooms;
  };

  // Greedy: always go to the nearest room that still holds a piece,
  // nearest by the number of rides and door steps on its route.
  M.collectAll = async () => {
    for (;;) {
      const remaining = M.pieceRooms();
      if (!remaining.size) return true;
      let nearest: { room: number; distance: number } | null = null;
      for (const room of remaining.keys()) {
        const distance = T.distance(room);
        if (distance !== null && (!nearest || distance < nearest.distance)) nearest = { room, distance };
      }
      if (!nearest) {
        P.say(`no route to any of rooms ${[...remaining.keys()].join(", ")}`);
        return false;
      }
      if (!P.goToRoom(nearest.room)) {
        P.say(`failed to reach room ${nearest.room}`);
        return false;
      }
      for (const furniture of remaining.get(nearest.room)!) {
        const found = P.search(furniture);
        P.say(
          `room ${nearest.room}: ${found ? "found" : "COULD NOT REACH"} a piece in the ${furniture.getKind()} ` +
            `(${H.pc.getFoundedPieces()} of 36)`,
        );
        if (!found) return false;
      }
      await H.breathe();
    }
  };

  // ---- The pocket computer ------------------------------------------
  // The player drives the puzzle desktop through its real controls:
  // the joystick moves a pointer, 3 pixels a step across and 2 down,
  // and fire clicks. These are the controls' screen areas, as left,
  // right, top and bottom.
  const AREA: Record<string, any> = {
    scrollUp: [10, 35, 125, 144],
    scrollDown: [10, 35, 149, 169],
    memory1: [56, 103, 128, 148],
    memory2: [56, 103, 152, 172],
    flipV: [238, 259, 125, 147],
    flipH: [262, 283, 125, 147],
    off: [238, 259, 149, 171],
    bin: [286, 307, 125, 147],
    color5: [238, 259, 173, 181],
    color7: [262, 283, 173, 181],
    color3: [286, 307, 173, 181],
    // The desktop has four slots: a piece on one is selected by
    // clicking the slot, and a held piece is put down by clicking a
    // smaller area inside it.
    slot: (i: number) => [i % 2 ? 176 : 120, i % 2 ? 223 : 167, i < 2 ? 128 : 152, i < 2 ? 148 : 172],
    drop: (i: number) => [i % 2 ? 170 : 114, i % 2 ? 176 : 136, i < 2 ? 128 : 147, i < 2 ? 138 : 152],
  };

  const pc = () => H.pc;
  const inside = (a: number[]) =>
    pc().pointerX >= a[0] && pc().pointerX <= a[1] && pc().pointerY >= a[2] && pc().pointerY <= a[3];

  // Stacking compares the pieces' pixels, so every piece picture has to
  // have finished loading, which happens in real time.
  const imagesReady = async () => {
    const pieces = [pc().grabbedPuzzle, ...pc().desktop].filter(Boolean);
    for (let i = 0; i < 200; i++) {
      const all = pieces.flatMap((p: any) => [p, ...p.getOverlapPuzzles()]);
      if (all.every((p: any) => p.imageData && p.imageData.complete)) return true;
      await H.breathe();
    }
    return false;
  };

  // The computer reports mistakes with a message that has to be
  // clicked away.
  const dismissMessage = () => {
    if (!pc().message) return;
    H.until(() => pc().messageFrame > 200, 400);
    H.step(FIRE);
    H.step(0);
  };

  const clickAt = async (area: number[]) => {
    dismissMessage();
    const tx = Math.round((area[0] + area[1]) / 2);
    const ty = Math.round((area[2] + area[3]) / 2);
    for (let i = 0; i < 400; i++) {
      if (inside(area) && Math.abs(pc().pointerX - tx) < 3 && Math.abs(pc().pointerY - ty) < 2) break;
      let bits = 0;
      if (pc().pointerX < tx - 1) bits |= RIGHT;
      else if (pc().pointerX > tx + 1) bits |= LEFT;
      if (pc().pointerY < ty - 1) bits |= DOWN;
      else if (pc().pointerY > ty + 1) bits |= UP;
      if (!bits) break;
      H.step(bits);
    }
    H.step(FIRE);
    H.step(0);
    await imagesReady();
    if (pc().message) {
      P.say(`pocket computer says "${pc().message}"`);
      dismissMessage();
      return false;
    }
    return true;
  };

  // Memory shows two pieces at a time. Scroll until a piece shows, then
  // pick it up.
  const grab = async (piece: any) => {
    for (let i = 0; i < 80; i++) {
      const at = pc().memory.indexOf(piece);
      const top = pc().memoryIndex;
      if (at === top) return clickAt(AREA.memory1);
      if (at === top + 1) return clickAt(AREA.memory2);
      await clickAt(at > top ? AREA.scrollUp : AREA.scrollDown);
    }
    return false;
  };

  // Pieces come out of memory flipped and colored at random. A card's
  // pieces only stack when they're unflipped and the same color.
  const normalize = async (slot: number, color: number) => {
    if (pc().selectedDesktop !== slot) await clickAt(AREA.slot(slot));
    if (pc().desktop[slot]?.getFlipV()) await clickAt(AREA.flipV);
    if (pc().desktop[slot]?.getFlipH()) await clickAt(AREA.flipH);
    if (pc().desktop[slot] && pc().desktop[slot].getColor() !== color) await clickAt(AREA[`color${color}`]);
  };

  // A card is four pieces stacked on slot 0. Each piece is put down on
  // its own slot first, to unflip and recolor it, then picked up again
  // and stacked.
  const solveCard = async (card: number) => {
    // Picking a piece up off the desktop copies it rather than moving
    // it, so the last card's staging slots still hold copies.
    for (let i = 1; i < 4; i++) {
      if (pc().desktop[i]) {
        if (pc().selectedDesktop !== i) await clickAt(AREA.slot(i));
        await clickAt(AREA.bin);
      }
    }
    const pieces = pc().memory.filter((p: any) => p && p.getSet() === card);
    if (pieces.length !== 4) {
      P.say(`card ${card + 1} has only ${pieces.length} of its pieces`);
      return false;
    }
    const solvedBefore = pc().getSolvedPuzzles();
    const color = pieces[0].getColor();
    if (!(await grab(pieces[0])) || !(await clickAt(AREA.drop(0)))) return false;
    await normalize(0, color);
    for (const [n, piece] of pieces.slice(1).entries()) {
      const slot = n + 1;
      if (!(await grab(piece)) || !(await clickAt(AREA.drop(slot)))) return false;
      await normalize(slot, color);
      await clickAt(AREA.slot(slot));
      if (!pc().grabbedPuzzle) await clickAt(AREA.slot(slot));
      if (!(await clickAt(AREA.drop(0)))) {
        P.say(`card ${card + 1}: a piece would not stack`);
        return false;
      }
    }
    return pc().getSolvedPuzzles() === solvedBefore + 1;
  };

  // The pocket computer only opens in an elevator car.
  M.solveAll = async () => {
    if (H.scene() === "room") {
      let out = false;
      for (const door of T.doors(H.game.roomId)) if (!out) out = P.leaveBy(door.side);
      if (!out) return false;
    }
    if (!T.intoCar()) return false;
    H.draw = true;
    H.run(0, 2);
    H.step(FIRE);
    H.step(0);
    if (pc().getState() !== "puzzles") {
      P.say("the pocket computer did not open");
      return false;
    }
    for (let card = 0; card < 9; card++) {
      const solved = await solveCard(card);
      P.say(`card ${card + 1}: ${solved ? "solved" : "NOT solved"}, password "${H.game.getSolvedPassword()}"`);
      if (!solved) return false;
    }
    await clickAt(AREA.off);
    H.draw = false;
    return pc().getState() === "map";
  };

  // ---- The door -----------------------------------------------------
  M.openDoor = () => {
    if (!P.goToRoom(20)) return false;
    const door = H.game
      .getRoom(20)
      .getFurnitureItems()
      .find((f: any) => f.getKind() === "exit");
    const path = P.plan(() => H.agent.standingOnFurniture() === door);
    if (!path) return false;
    P.execute(path);
    H.until(() => H.scene() === "elvin", 600, UP);
    H.run(0, 2);
    return H.scene() === "elvin";
  };

  // ---- The whole game -----------------------------------------------
  M.win = async () => {
    H.until(() => H.scene() === "elevator", 600);
    const stage = async (name: string, run: () => unknown) => {
      const done = Boolean(await run());
      P.say(`${name}: ${done ? "done" : "FAILED"}`);
      return done;
    };
    const won =
      (await stage("collect all 36 pieces", M.collectAll)) &&
      (await stage("solve all nine cards", M.solveAll)) &&
      (await stage("open Elvin's door", M.openDoor));
    if (won) {
      // Let Elvin's scene play into the score screen.
      H.draw = true;
      H.until(() => H.scene() === "scores", 4000);
      H.run(0, 200);
      H.draw = false;
    }
    return { won, status: H.status(), log: P.log };
  };
}
