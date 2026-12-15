import type { Kit } from "./kit.ts";

// Room 1, Waking, played through: up the steps and out. Chapter 1's check
// and the save checks both play it.
export async function waking(t: Kit) {
  await t.climbLedge(6.5, 8, 2);
  await t.climbLedge(12.6, 14, 4);
  const s = await t.climbLedge(16.9, 21, 8);
  await t.check("the steps and the double jump reach the high ledge", s.y === 8, s);
  const out = await t.leave();
  await t.check("solved", out.room === 2, out);
}
