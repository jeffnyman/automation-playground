// Owned time: installed into the page before any of the game's scripts
// (see local-tapestry.ts).
//
// Tapestry updates 60 times a second from its animation frames, using
// however much time has passed since the last one. Its own room checker
// lets that happen in real time, and keeps the input exact by holding
// keys for counted game steps. That works, but the game keeps running
// between the checker's commands, and a full run takes as long as
// playing.
//
// Here, the game only gets time while a move is under way. Animation
// frames come on the page's fake clock, every 16 ms, but a frame is
// only delivered while time is running, and performance.now(), which
// the game measures time with, only moves when a frame is delivered.
// When a move ends, time stops, on the very step it ended. So nothing
// happens between a test's commands, and the test can drive the fake
// clock as fast as the machine allows.
//
// This function is copied into the page, so it can't use anything from
// outside itself.

export function installOwnedTime() {
  const time = ((window as any).__time = {
    // Game time in milliseconds, as performance.now() reports it.
    now: 0,
    running: false,
    // Frames delivered, while running.
    frames: 0,
    // If set, time stops by itself once it reaches this.
    stopAt: Infinity,
  });
  performance.now = () => time.now;
  window.requestAnimationFrame = (callback) => {
    const deliver = () => {
      if (!time.running) {
        window.setTimeout(deliver, 16);
        return;
      }
      time.now += 16;
      time.frames++;
      if (time.now >= time.stopAt) {
        time.running = false;
        time.stopAt = Infinity;
      }
      callback(time.now);
    };
    return window.setTimeout(deliver, 16);
  };
  window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
}
