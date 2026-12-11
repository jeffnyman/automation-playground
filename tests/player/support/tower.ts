// The tower: getting around between rooms. Installed into the page after
// the harness and snapshots (see local-game.ts).
//
// Improbable Mission's tower is 32 rooms, joined by elevator shafts.
// Each room has a door on its left, its right, or both, and each door
// opens onto a shaft at one of twelve stops: two per floor, top and
// bottom. The agent rides a shaft between stops and walks through a
// door into a room. To reach another shaft, it has to cross a room.
//
// So the tower is a graph. Its nodes are shaft stops ("S3:4" is shaft
// 3, stop 4) and rooms ("R17"). Riding one stop up or down costs 1.
// Stepping between a stop and a room through a door costs 2. A route is
// the cheapest path, found with Dijkstra's algorithm, as a list of hops:
// enter a room, or leave one. Rides between hops are implied.

export function installTower() {
  const H = window.__h;
  const T: any = (H.tower = {});

  // ---- Doors --------------------------------------------------------
  // The layout data gives each room a list of door codes: 1 and 4 are
  // the upper and lower doors on the left, 2 and 3 on the right.
  const doorType = (roomId: number, side: "left" | "right") => {
    const codes: number[] = H.layout.roomDoors[roomId];
    if (side === "left") return codes.includes(1) ? 1 : codes.includes(4) ? 4 : 0;
    return codes.includes(2) ? 2 : codes.includes(3) ? 3 : 0;
  };

  // Where each of a room's doors meets a shaft, as a shaft and a stop.
  T.doors = (roomId: number) => {
    const room = H.game.getRoom(roomId);
    const out: { side: "left" | "right"; shaft: number; stop: number }[] = [];
    const left = doorType(roomId, "left");
    const right = doorType(roomId, "right");
    const floor = room.getFloorLevel() * 2;
    if (left) out.push({ side: "left", shaft: room.getElevatorLeft(), stop: floor + (left === 1 ? 0 : 1) });
    if (right) out.push({ side: "right", shaft: room.getElevatorRight(), stop: floor + (right === 2 ? 0 : 1) });
    return out;
  };

  // Doors the player found it can't get out of, from the inside, given
  // how the room's lifts happened to be. Routes avoid them.
  T.blocked = new Set<string>();

  // Where the agent is now, as a node.
  T.here = () => {
    if (H.scene() === "room") return `R${H.game.roomId}`;
    const { x, y } = H.elevator.getCurrentPosition();
    return `S${x}:${y / 216}`;
  };

  // ---- Routes -------------------------------------------------------
  // The route to a room, and its length: the number of rides and door
  // steps along it.
  T.route = (toRoom: number) => search(toRoom)?.hops ?? null;
  T.distance = (toRoom: number) => search(toRoom)?.length ?? null;

  const search = (toRoom: number) => {
    const start = T.here();
    const goal = `R${toRoom}`;
    const edges = new Map<string, { to: string; cost: number; hop: any }[]>();
    const add = (from: string, to: string, cost: number, hop: any) => {
      if (!edges.has(from)) edges.set(from, []);
      edges.get(from)!.push({ to, cost, hop });
    };
    for (let shaft = 1; shaft <= 8; shaft++) {
      for (let stop = 0; stop < 11; stop++) {
        add(`S${shaft}:${stop}`, `S${shaft}:${stop + 1}`, 1, null);
        add(`S${shaft}:${stop + 1}`, `S${shaft}:${stop}`, 1, null);
      }
    }
    for (let room = 1; room <= 32; room++) {
      for (const door of T.doors(room)) {
        const stop = `S${door.shaft}:${door.stop}`;
        add(stop, `R${room}`, 2, { kind: "enter", room, door });
        add(`R${room}`, stop, 2, { kind: "leave", room, door });
      }
    }

    const distance = new Map([[start, 0]]);
    const previous = new Map<string, { from: string; edge: any }>();
    const open = [start];
    while (open.length) {
      open.sort((a, b) => distance.get(a)! - distance.get(b)!);
      const node = open.shift()!;
      if (node === goal) break;
      for (const edge of edges.get(node) ?? []) {
        if (edge.hop?.kind === "leave" && T.blocked.has(`${edge.hop.room}:${edge.hop.door.side}`)) continue;
        const d = distance.get(node)! + edge.cost;
        if (d < (distance.get(edge.to) ?? Infinity)) {
          distance.set(edge.to, d);
          previous.set(edge.to, { from: node, edge });
          open.push(edge.to);
        }
      }
    }
    if (start === goal) return { hops: [], length: 0 };
    if (!previous.has(goal)) return null;
    const hops = [];
    let length = 0;
    for (let node = goal; node !== start; node = previous.get(node)!.from) {
      const { edge } = previous.get(node)!;
      if (edge.hop) hops.unshift(edge.hop);
      length++;
    }
    return { hops, length };
  };

  // ---- Riding the elevator ------------------------------------------
  // The elevator only moves with the agent standing in the middle of
  // the car, so first walk there, in short taps.
  T.intoCar = () => {
    for (let i = 0; i < 200; i++) {
      const x = H.agent.x;
      if (x >= 132 && x <= 152 && H.agent.action === "stand") return true;
      H.run(x < 142 ? 8 : 4, 2);
      H.run(0, 2);
    }
    return false;
  };

  // A stop is 216 elevator pixels. Holding up or down moves the car;
  // letting go stops it at the next stop with a corridor. So hold until
  // the car is moving and less than a stop away, then let go.
  T.rideTo = (stop: number) => {
    const target = stop * 216;
    if (H.elevator.getCurrentPosition().y === target) return true;
    if (!T.intoCar()) return false;
    const key = target > H.elevator.getCurrentPosition().y ? 2 : 1;
    for (let i = 0; i < 2000; i++) {
      const y = H.elevator.getCurrentPosition().y;
      if (H.elevator.isMoving() && Math.abs(target - y) < 216) break;
      H.step(key);
    }
    H.until(() => !H.elevator.isMoving(), 400);
    return H.elevator.getCurrentPosition().y === target;
  };

  // Runs out of the elevator on one side, until the room has finished
  // its entrance (the transition curtain has opened again).
  T.enterRoom = (runTowards: "left" | "right") => {
    const entered = H.until(() => H.scene() === "room" && !H.inTransition(), 600, runTowards === "left" ? 4 : 8);
    H.run(0, 2);
    return entered;
  };
}
