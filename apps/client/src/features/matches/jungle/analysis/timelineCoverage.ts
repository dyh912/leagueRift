/** 时间轴覆盖度即证据：孤立的终局帧无法证明早期事件是否发生。 */
export function timelineCovers(frames: Record<string, unknown>[], until: number): boolean {
  if (!Number.isFinite(until) || until <= 0 || !frames.length) return false;
  let previous = 0;
  for (const frame of frames) {
    const time = frame.timestamp;
    if (typeof time !== "number" || !Number.isFinite(time) || time < previous || time - previous > 90_000 || !Array.isArray(frame.events)) return false;
    previous = time;
    if (time >= until) return true;
  }
  return previous + 1_000 >= until;
}
