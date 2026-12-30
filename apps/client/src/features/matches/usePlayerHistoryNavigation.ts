import { useCallback, useState } from "react";
import { normalizePlayerHistoryOpenContext, type PlayerHistoryOpenContext } from "./playerHistoryOpenContext";

export function usePlayerHistoryNavigation(selectedPuuid?: string) {
  const [selection, setSelection] = useState<{ puuid: string; context: PlayerHistoryOpenContext }>();
  const open = useCallback((puuid: string, context?: PlayerHistoryOpenContext) => {
    // 普通玩家导航显式写入空上下文（包括重新打开同一玩家），
    // 防止旧的英雄或分路筛选上下文泄漏过来。
    setSelection({ puuid, context: normalizePlayerHistoryOpenContext(context) });
  }, []);
  return { open, context: selection && selection.puuid === selectedPuuid ? selection.context : undefined };
}
