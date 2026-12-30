import { useEffect, useState } from "react";
import type { JunglePreferenceTabKey, JunglePreferenceViewModel } from "../JunglePreferenceViewModel";

type Selection = { key: JunglePreferenceTabKey; championId?: number; manual?: boolean };
/** 浮层隐藏后保留已选标签，并按玩家/对局上下文独立隔离。 */
export function useJungleTabSelection(context: string, viewModel: JunglePreferenceViewModel, championId?: number) {
  const [byContext, setByContext] = useState<Record<string, Selection>>({});
  const previous = byContext[context];
  const preferred = previous?.manual && previous.championId === championId ? previous.key : viewModel.activeTabKey;
  const activeKey = viewModel.tabs.some((tab) => tab.key === preferred) ? preferred
    : viewModel.tabs.find((tab) => tab.key === "thisGame")?.key
      ?? viewModel.tabs.find((tab) => tab.championId === championId && tab.data)?.key
      ?? viewModel.tabs.find((tab) => tab.key === "overall")?.key
      ?? viewModel.tabs[0]?.key ?? "overall";
  useEffect(() => {
    if (previous?.key === activeKey && previous.championId === championId) return;
    setByContext((map) => ({ ...map, [context]: { key: activeKey, championId, manual: previous?.manual && previous.championId === championId && previous.key === activeKey } }));
  }, [activeKey, championId, context, previous]);
  return { activeKey, selectTab: (key: JunglePreferenceTabKey) => setByContext((map) => ({ ...map, [context]: { key, championId, manual: true } })) };
}
