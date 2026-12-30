import { normalizeGameflowPhase, type ClientPhase } from "@leaguerift/game-bridge";

export type RuntimePhase = "not-running" | "champ-select" | "loading" | "in-game" | "post-game";
export type WorkBudget = { phase: RuntimePhase; visible: boolean; render3D: boolean; deferredConcurrency: number; queuePollMs?: number };

export class RuntimeWorkBudget {
  private phase: RuntimePhase = "not-running";
  private visible = true;
  private listeners = new Set<() => void>();
  private revision = 0;
  private gameflowPhase?: ClientPhase;
  getGameflowPhase() { return this.gameflowPhase; }
  capturePhaseRevision() { return this.revision; }
  observeSnapshotPhase(phase: string, revision: number) {
    if (revision === this.revision) this.observePhase(phase);
  }
  disconnect() {
    this.revision++; this.gameflowPhase = undefined;
    if (this.phase !== "not-running") { this.phase = "not-running"; this.publish(); }
  }
  snapshot(): WorkBudget {
    const busy = this.phase === "loading" || this.phase === "in-game";
    return { phase: this.phase, visible: this.visible, render3D: this.visible && !busy,
      deferredConcurrency: busy || !this.visible ? 1 : 8,
      queuePollMs: this.visible ? busy ? 30_000 : 5000 : undefined };
  }
  observePhase(rawPhase: string) {
    const phase = normalizeGameflowPhase(rawPhase);
    if (!phase) return;
    this.revision++; this.gameflowPhase = phase;
    const next: RuntimePhase = phase === "champ-select" ? "champ-select"
      : phase === "game-start" ? "loading" : phase === "in-game" ? "in-game"
      : ["pre-end-of-game", "end-of-game"].includes(phase) ? "post-game" : "not-running";
    if (next !== this.phase) { this.phase = next; this.publish(); }
  }
  setVisible(visible: boolean) { if (visible !== this.visible) { this.visible = visible; this.publish(); } }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private publish() { this.listeners.forEach(listener => listener()); }
}

export const runtimeWorkBudget = new RuntimeWorkBudget();
if (typeof document !== "undefined") {
  runtimeWorkBudget.setVisible(!document.hidden);
  document.addEventListener("visibilitychange", () => runtimeWorkBudget.setVisible(!document.hidden));
}
