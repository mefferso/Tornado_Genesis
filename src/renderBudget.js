// Screen resolution only. The selected quality still controls the volume samples.
const levels = [
  { ratio: .32, pixels: 95_000 },
  { ratio: .39, pixels: 138_000 },
  { ratio: .46, pixels: 195_000 },
  { ratio: .55, pixels: 285_000 },
  { ratio: .67, pixels: 440_000 },
];

export function createTourBudget() {
  let level = 2;
  let slow = 0;
  let fast = 0;
  let lastChange = -Infinity;
  return {
    ratio(width, height, faster) {
      const limit = levels[faster ? 0 : level];
      return Math.min(limit.ratio, Math.sqrt(limit.pixels / (width * height)));
    },
    sample(milliseconds, now) {
      // A sustained slowdown can lower the next frame quickly. Recovery needs
      // a longer run of genuinely fast frames and a cooldown after each change.
      slow = milliseconds > 48 ? slow + 1 : 0;
      fast = milliseconds < 26 ? fast + 1 : 0;
      if (slow >= 2 && level > 0) {
        level = Math.max(0, level - (milliseconds > 110 ? 2 : 1));
      } else if (fast >= 36 && now - lastChange >= 2500 && level < levels.length - 1) {
        level++;
      } else return;
      lastChange = now;
      slow = fast = 0;
    },
    rest() {
      slow = fast = 0;
    },
  };
}
