export type UpdateActivity = {
  description: string;
};

const activeActivities = new Map<string, UpdateActivity>();
export type UpdateCleanupUndo = () => void | Promise<void>;
type UpdateCleanup = () => void | UpdateCleanupUndo | Promise<void | UpdateCleanupUndo>;
const cleanupCallbacks = new Map<string, UpdateCleanup>();
let preparing = false;
export function isPreparingUpdateInstall(): boolean { return preparing; }

export function setUpdateActivity(source: string, activity: UpdateActivity | null): void {
  if (!activity) {
    activeActivities.delete(source);
    return;
  }
  activeActivities.set(source, activity);
}

export function setUpdateActivityCleanup(source: string, cleanup: UpdateCleanup): void {
  cleanupCallbacks.set(source, cleanup);
}

export function clearUpdateActivityCleanup(source: string): void {
  cleanupCallbacks.delete(source);
}

export function activeUpdateActivity(): UpdateActivity | null {
  for (const activity of activeActivities.values()) return activity;
  return null;
}

export function hasBlockingUpdateActivity(): boolean {
  return activeActivities.size > 0;
}

export async function prepareUpdateInstall(): Promise<UpdateCleanupUndo> {
  const blocker = activeUpdateActivity();
  if (blocker) throw new Error(`当前正在进行${blocker.description}，请结束后再更新。`);
  preparing = true;
  const undo: UpdateCleanupUndo[] = [];
  let restored = false;
  const restore = async () => {
    if (restored) return;
    restored = true;
    preparing = false;
    const results = await Promise.allSettled(undo.reverse().map((callback) => Promise.resolve().then(callback)));
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  };
  try {
    for (const cleanup of [...cleanupCallbacks.values()]) {
      const callback = await cleanup();
      if (callback) undo.push(callback);
    }
    return restore;
  } catch (error) { await restore(); throw error; }
}
