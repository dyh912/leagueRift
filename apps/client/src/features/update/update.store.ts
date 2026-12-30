import { useSyncExternalStore } from "react";
import type { UpdateState } from "./update.types";

const initialState: UpdateState = {
  updaterAvailable: false,
  status: "idle",
  dialogDismissed: false,
};

const listeners = new Set<() => void>();
let state: UpdateState = initialState;

function emit() {
  for (const listener of listeners) listener();
}

export function setUpdateState(patch: Partial<UpdateState>): UpdateState {
  const next: UpdateState = { ...state, ...patch };
  if (patch.status && patch.status !== state.status && patch.dialogDismissed === undefined) {
    next.dialogDismissed = false;
  }
  state = next;
  emit();
  return state;
}

export function getUpdateState(): UpdateState {
  return state;
}

export function subscribeUpdateState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribeUpdateState, getUpdateState, getUpdateState);
}
