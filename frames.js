// requestAnimationFrame gives all the canvases the same timestamp. Draw them
// together, once per refresh at 60 Hz and every other refresh at 120 Hz.
const step = 1000 / 60;
let last, next;

export function frameDue(now) {
  if (now === last) return true;
  // Allow for timestamps rounded to whole milliseconds. Carry the deadline
  // forward so a slightly early refresh doesn't drop a full frame.
  if (next !== undefined && now + 1 < next) return false;
  if (next === undefined || now - next >= step) next = now;
  next += step;
  last = now;
  return true;
}
