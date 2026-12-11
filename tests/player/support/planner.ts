// Planning inside a room, with the game itself as the model. Installed
// into the page after the tower (see local-game.ts).
//
// The player has no model of the agent's physics: how far a somersault
// carries, where a fall lands, when a lift stops. It doesn't need one.
// To find out what a move does, it takes a snapshot, plays the move for
// real, looks where the agent ended up, and restores the snapshot. A
// breadth-first search over moves, starting from where the agent
// stands, finds the shortest sequence of moves that reaches a goal: a
// piece of furniture to search, or a door to leave by.

export function installPlanner() {
  const H = window.__h;
  const T = H.tower;
  const P: any = (H.planner = { log: [] as string[] });

  const [UP, DOWN, LEFT, RIGHT, FIRE] = [1, 2, 4, 8, 16];

  P.say = (message: string) => {
    P.log.push(`step ${String(H.frames.length).padStart(6)}  ${message}`);
  };

  // ---- Moves --------------------------------------------------------
  // Walks are short taps of a direction. Jumps press fire with a
  // direction (a running somersault) or alone (a standing jump), then
  // let the jump play out. Lifts ride up or down a stop. Falls aren't
  // moves: they happen on their own when a move leaves a ledge.
  const MOVES = [
    { name: "L", input: [LEFT, LEFT, 0, 0] },
    { name: "R", input: [RIGHT, RIGHT, 0, 0] },
    { name: "LL", input: [LEFT, LEFT, LEFT, LEFT, LEFT, LEFT, 0, 0] },
    { name: "RR", input: [RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, 0, 0] },
    { name: "JL", input: [LEFT | FIRE, LEFT | FIRE, 0, 0] },
    { name: "JR", input: [RIGHT | FIRE, RIGHT | FIRE, 0, 0] },
    { name: "J", input: [FIRE, FIRE, 0, 0] },
    { name: "U", lift: UP },
    { name: "D", lift: DOWN },
  ];

  const onLift = () => H.agent.standingOnLift(H.game.room.getLiftGroups()) !== false;

  // Lets a jump or a fall finish. False if the agent died on the way.
  const settle = () => {
    for (let i = 0; i < 300; i++) {
      const action = H.agent.action;
      if (action === "fallDown" || H.agent.dieByZapFrames > 0) return false;
      if (action === "stand" || action === "run") return true;
      if (H.inTransition() || H.scene() !== "room") return true;
      H.step(0);
    }
    return false;
  };

  // Plays one move. False if it couldn't be played, or killed the agent.
  const play = (move: any) => {
    if (move.lift) {
      if (!onLift()) return false;
      let rode = false;
      for (let i = 0; i < 400; i++) {
        H.step(move.lift);
        if (H.agent.action === "lift") rode = true;
        else if (rode) break;
      }
      H.run(0, 2);
      return rode;
    }
    for (const bits of move.input) H.step(bits);
    return settle();
  };

  // ---- Search -------------------------------------------------------
  // Two positions are the same if the agent stands in the same place,
  // facing the same way, with every lift in the room in the same place.
  // (A lift's position changes what the agent can reach.)
  const lifts = () =>
    H.game.room
      .getLiftGroups()
      .map((group: any) => group.getLifts()[0])
      .join("/");
  const position = () => `${H.agent.x},${H.agent.y},${H.agent.direction},${lifts()}`;

  P.plan = (goal: () => boolean, { mayLeave = false, limit = 80_000 } = {}) => {
    const start = H.snapshot();
    const seen = new Set([position()]);
    let frontier = [{ snapshot: start, path: [] as string[] }];
    let tried = 0;
    while (frontier.length && tried < limit) {
      const next = [];
      for (const node of frontier) {
        for (const move of MOVES) {
          H.restore(node.snapshot);
          if (!play(move)) continue;
          tried++;
          const leaving = H.inTransition() || H.scene() !== "room";
          if (goal()) {
            H.restore(start);
            P.lastPlan = { tried, positions: seen.size };
            return node.path.concat(move.name);
          }
          // A move that starts to leave the room ends the branch: what
          // lies beyond the door is another room's business.
          if (leaving && !mayLeave) continue;
          if (leaving || H.agent.action !== "stand") continue;
          const key = position();
          if (seen.has(key)) continue;
          seen.add(key);
          next.push({ snapshot: H.snapshot(), path: node.path.concat(move.name) });
        }
      }
      frontier = next;
    }
    P.lastPlan = { tried, positions: seen.size };
    H.restore(start);
    return null;
  };

  P.execute = (path: string[]) => {
    for (const name of path) play(MOVES.find((m) => m.name === name));
  };

  // ---- Leaving, searching -------------------------------------------
  P.leaveBy = (side: "left" | "right") => {
    const path = P.plan(() => H.inTransition() && (side === "left" ? H.agent.x < 0 : H.agent.x > 280), {
      mayLeave: true,
    });
    if (!path) return false;
    P.execute(path);
    H.until(() => H.scene() === "elevator" && !H.inTransition(), 600);
    H.run(0, 2);
    return H.scene() === "elevator";
  };

  // Walks to a piece of furniture and holds up until it's searched.
  P.search = (furniture: any) => {
    const path = P.plan(() => H.agent.standingOnFurniture() === furniture);
    if (!path) return false;
    P.execute(path);
    H.until(() => H.agent.action === "search" && furniture.getSearchTime() <= 0, 3000, UP);
    H.step(UP);
    H.run(0, 3);
    return !furniture.isVisible() || furniture.getKind() === "exit";
  };

  // ---- Travel -------------------------------------------------------
  // Follows a route hop by hop. When a room can't be left by the door
  // the route wanted (its lifts in the wrong place, say), that door is
  // marked blocked and the route is worked out again.
  P.goToRoom = (roomId: number) => {
    for (let attempt = 0; attempt < 12; attempt++) {
      if (H.scene() === "room" && H.game.roomId === roomId) return true;
      const hops = T.route(roomId);
      if (!hops) {
        P.say(`no route to room ${roomId}`);
        return false;
      }
      let failed = false;
      for (const hop of hops) {
        if (hop.kind === "leave") {
          if (!P.leaveBy(hop.door.side)) {
            P.say(`cannot leave room ${hop.room} by its ${hop.door.side} door; rerouting`);
            T.blocked.add(`${hop.room}:${hop.door.side}`);
            failed = true;
            break;
          }
        } else {
          const door = hop.door;
          if (H.elevator.getCurrentPosition().x !== door.shaft || !T.rideTo(door.stop)) {
            P.say(`could not get to shaft ${door.shaft}, stop ${door.stop}`);
            failed = true;
            break;
          }
          // A room's left door is reached by running right, out of the
          // shaft on the room's left.
          if (!T.enterRoom(door.side === "left" ? "right" : "left")) {
            P.say(`could not enter room ${hop.room}`);
            failed = true;
            break;
          }
        }
      }
      if (!failed && H.scene() === "room" && H.game.roomId === roomId) return true;
    }
    return false;
  };

  // ---- Survey -------------------------------------------------------
  // Puts the agent in a room through one door, with the lifts where they
  // start, and explores every move sequence the planner can find. It
  // records the furniture the agent can stand in front of and the doors
  // it can leave by. A room's geometry doesn't depend on the layout, so
  // this holds for every layout.
  P.survey = (roomId: number, side: "left" | "right", limit = 400_000) => {
    const door = T.doors(roomId).find((d: any) => d.side === side);
    if (!door) return null;
    const room = H.game.getRoom(roomId);
    room.resetLifts();
    H.scenes.setScene("elevator");
    H.elevator.setShaft(door.shaft);
    H.elevator.setY(door.stop * 216);
    H.game.enterRoom(side === "left" ? "right" : "left");
    H.until(() => H.scene() === "room" && !H.inTransition(), 200);
    H.run(0, 2);
    const furniture = room.getFurnitureItems();
    const reached = new Set<number>();
    const exits = new Set<string>();
    P.plan(
      () => {
        const f = H.agent.standingOnFurniture();
        if (f) reached.add(furniture.indexOf(f));
        if (H.inTransition()) exits.add(H.agent.x < 150 ? "left" : "right");
        return false;
      },
      { mayLeave: true, limit },
    );
    return {
      room: roomId,
      from: side,
      tried: P.lastPlan.tried,
      reachable: reached.size,
      total: furniture.length,
      unreachable: furniture
        .filter((_: unknown, i: number) => !reached.has(i))
        .map((f: any) => `${f.getKind()} at ${f.getLeft()},${f.getBottom()}`),
      exits: [...exits],
    };
  };
}
