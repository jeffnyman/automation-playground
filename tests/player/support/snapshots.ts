// Snapshots: saving the game's state so a planner can try a move by
// actually playing it, then take it back. Installed into the page after
// the harness (see harness.ts), and used from the page.
//
// A snapshot copies the fields of the objects a room's play can change:
// the game, the agent, the game clock, the elevator, the pocket
// computer, which scene the game is in, and everything in the current
// room (lifts, robots, the orb, furniture, terminals). Plus what the
// harness itself keeps: the dice, the virtual clock and its timers, the
// keys, and the recorded input.
//
// The copy is shallow on purpose. Numbers and strings are copied, and
// so are arrays and plain objects made only of them (positions, say).
// Anything that refers to another game object is kept as a reference,
// because the other object is either in the snapshot itself or never
// changes during play. "Never changes" is the dangerous assumption: see
// fall poses below.

export function installSnapshots() {
  const H = window.__h;

  const copyFields = (o: any) => {
    const saved: Record<string, unknown> = {};
    for (const key of Object.keys(o)) {
      const value = o[key];
      const isPlain = (v: unknown) => v === null || typeof v !== "object";
      if (isPlain(value)) saved[key] = value;
      else if (Array.isArray(value) && value.every(isPlain)) saved[key] = value.slice();
      else if (Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every(isPlain))
        saved[key] = { ...value };
      else saved[key] = value;
    }
    return saved;
  };
  const putFields = (o: any, saved: Record<string, any>) => {
    for (const key of Object.keys(saved)) {
      const value = saved[key];
      o[key] = Array.isArray(value)
        ? value.slice()
        : value && Object.getPrototypeOf(value) === Object.prototype
          ? { ...value }
          : value;
    }
  };

  const roomObjects = () => {
    const room = H.game.room;
    if (!room) return [];
    return [
      room,
      ...room.getLiftGroups(),
      ...room.getRobots(),
      ...(room.getOrb() ? [room.getOrb()] : []),
      ...room.getFurnitureItems(),
      ...room.getTerminals(),
    ];
  };

  // Fall poses. When the agent starts to fall, the game overwrites the
  // first frame of its falling animation, both the picture and the
  // collision mask, with the pose the fall started from. Those live deep
  // inside the agent, in objects the field copy only refers to. If they
  // aren't saved, a fall tried in one planning branch leaves its pose
  // behind for the next. Only ever turned off to show why it's on.
  H.saveFallPoses = true;

  // The scene. Leaving a room, or stepping up to a terminal, switches
  // the game's scene, which lives in its own small object. The game
  // repo's agent never needed it saved, because its planner stops a
  // move as soon as a room transition starts, before the scene changes.
  // Saved anyway, so the snapshot doesn't depend on how it's used. Only
  // ever turned off to show why it's on.
  H.saveScene = true;
  const fallPoses = () =>
    ["left", "right"].map((side) => [H.agent.animation[side].fall[0], H.agent.collisionMap[side].fall[0]]);

  H.snapshot = () => {
    const objects = [H.game, H.agent, H.gameTime, H.elevator, H.pc, ...roomObjects()];
    if (H.saveScene) objects.push(H.scenes);
    return {
      objects,
      fields: objects.map(copyFields),
      fallPoses: H.saveFallPoses ? fallPoses() : null,
      keys: { ...H.keyboard.pressedKeys },
      dice: H.dice.get(),
      clock: H.clock.get(),
      steps: H.frames.length,
    };
  };

  H.restore = (snapshot: any) => {
    snapshot.objects.forEach((o: any, i: number) => putFields(o, snapshot.fields[i]));
    snapshot.fallPoses?.forEach(([picture, mask]: [unknown, unknown], i: number) => {
      const side = ["left", "right"][i];
      H.agent.animation[side].fall[0] = picture;
      H.agent.collisionMap[side].fall[0] = mask;
    });
    H.keyboard.pressedKeys = { ...snapshot.keys };
    H.dice.set(snapshot.dice);
    H.clock.set(snapshot.clock);
    H.frames.length = snapshot.steps;
  };
}
