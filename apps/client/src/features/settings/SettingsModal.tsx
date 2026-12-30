import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LeagueRiftIcon } from "../../ui/LeagueRiftIcon";
import { PlayerTagManagerDialog } from "./PlayerTagManagerDialog";
import { SettingsCategoryPanels } from "./SettingsCategoryPanels";
import { categoryMeta, visibleSettingsCategories, type SettingsCategory } from "./settingsCategories";
import type { SettingsPanelContext } from "./settingsPanelContext";
import "./SettingsModal.css";
import "./SettingsPanels.css";
import { SettingsSearch } from "./SettingsSearch";

export type SettingsModalProps = Omit<SettingsPanelContext, "onOpenTagManager"> & {
  activeCategory: SettingsCategory;
  onCategoryChange: (category: SettingsCategory) => void;
  onClose: () => void;
};

export function SettingsModal({
  activeCategory,
  onCategoryChange,
  onClose,
  ongoingDisplaySettings,
  onOngoingDisplaySettingsChange,
  ...context
}: SettingsModalProps) {
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const categories = visibleSettingsCategories();
  const resolvedCategory: SettingsCategory = categories.some((item) => item.id === activeCategory)
    ? activeCategory
    : "general";
  const activeMeta = categories.find((item) => item.id === resolvedCategory) ?? categoryMeta[resolvedCategory];

  const windowRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<{ id: SettingsCategory; title: string }>();
  const [notice, setNotice] = useState("");
  const [feedback, setFeedback] = useState(0);

  useLayoutEffect(() => {
    const previous = document.activeElement;
    windowRef.current?.querySelector<HTMLButtonElement>("[aria-selected=true]")?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice, feedback]);

  useLayoutEffect(() => {
    const pane = scrollRef.current;
    if (!pane) return;
    pane.scrollTop = 0;
    if (!target || target.id !== activeCategory) return;
    const label = Array.from(pane.querySelectorAll<HTMLElement>("strong,h3,h4,summary,button"))
      .find((node) => node.textContent?.trim() === target.title);
    const row = label?.closest<HTMLElement>(".settings-control-row, .settings-disclosure, section") ?? pane;
    const disclosure = row.closest("details");
    if (disclosure) disclosure.open = true;
    if (row !== pane) row.scrollIntoView?.({ block: "center" });
    row.setAttribute("tabindex", "-1");
    row.focus({ preventScroll: true });
    row.classList.add("settings-located");
    const timer = window.setTimeout(() => row.classList.remove("settings-located"), 1800);
    return () => { window.clearTimeout(timer); row.classList.remove("settings-located"); };
  }, [activeCategory, target]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      const modal = windowRef.current;
      if (!modal || tagDialogOpen) return;
      const child = modal.querySelector<HTMLElement>('[role="dialog"]');
      if (event.key === "Escape") {
        if (child) child.querySelector<HTMLButtonElement>('[aria-label^="关闭"]')?.click();
        else onClose();
      }
      if (!child && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const field = modal.querySelector<HTMLInputElement>(".settings-find input");
        field?.focus(); field?.select();
      }
      if (event.key === "Tab") {
        const controls = Array.from((child ?? modal).querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,a[href]',
        )).filter((element) => element.tabIndex >= 0 && element.getClientRects().length);
        if (!controls.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        const focused = document.activeElement;
        const direction = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
        if (!focused || !(child ?? modal).contains(focused) ||
            !controls.some((control) => focused.compareDocumentPosition(control) & direction)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, tagDialogOpen]);

  function feedbackMessage(message: string) {
    setNotice(message);
    setFeedback((count) => count + 1);
  }

  return <div className="settings-modal-backdrop" onMouseDown={onClose}>
    <section
      ref={windowRef}
      inert={tagDialogOpen}
      className="settings-modal-window"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <header className="settings-modal-head">
        <div className="settings-brand"><LeagueRiftIcon name="basic" size={20}/><h2 id="settings-modal-title">设置</h2></div>
        <SettingsSearch desktop={context.desktop} signedIn={false} masked={!!context.settings.app.maskIdentity} localOnly
          select={(id, title) => { setTarget({ id, title }); onCategoryChange(id); }}/>
        <button type="button" className="settings-modal-close" onClick={onClose} aria-label="关闭设置">×</button>
      </header>

      <div className="settings-modal-body">
        <aside className="settings-modal-sidebar" aria-label="设置分类">
          <nav className="settings-modal-category-list" role="tablist" aria-orientation="vertical" onKeyDown={(event) => {
            const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const delta = ["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 1;
            const i = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
              (tabs.indexOf(event.target as HTMLButtonElement) + delta + tabs.length) % tabs.length;
            tabs[i].focus(); tabs[i].click();
          }}>
            {categories.map((category) => <button
              type="button"
              role="tab"
              tabIndex={resolvedCategory === category.id ? 0 : -1}
              id={"settings-tab-" + category.id}
              aria-controls="settings-pane"
              aria-selected={resolvedCategory === category.id}
              className={resolvedCategory === category.id ? "settings-modal-category active" : "settings-modal-category"}
              onClick={() => { setTarget(undefined); onCategoryChange(category.id); if (scrollRef.current) scrollRef.current.scrollTop = 0; }}
              key={category.id}
            >
              <LeagueRiftIcon name={category.icon} size={17}/>
              <span>{category.label}</span>
            </button>)}
          </nav>
        </aside>

        <main className="settings-modal-main">
          <header className="settings-modal-main-head">
            <div>
              <h3>{activeMeta.label}</h3>
              <p>{activeMeta.description}</p>
            </div>
            {notice && <span role="status" className="settings-feedback">{notice}</span>}
          </header>
          <div ref={scrollRef} className="settings-modal-scroll" role="tabpanel" id="settings-pane" aria-labelledby={"settings-tab-" + resolvedCategory}>
            <SettingsCategoryPanels
              activeCategory={resolvedCategory}
              {...context}
              onNotice={feedbackMessage}
              updateSection={(section, patch) => {
                context.updateSection(section, patch);
                feedbackMessage("已应用");
              }}
              ongoingDisplaySettings={ongoingDisplaySettings}
              onOngoingDisplaySettingsChange={onOngoingDisplaySettingsChange}
              onOpenTagManager={() => setTagDialogOpen(true)}
            />
          </div>
        </main>
      </div>
    </section>

    {tagDialogOpen ? <PlayerTagManagerDialog
      displaySettings={ongoingDisplaySettings}
      onChange={onOngoingDisplaySettingsChange}
      onClose={() => setTagDialogOpen(false)}
    /> : null}
  </div>;
}

export function SettingsModalFallback(): ReactNode {
  return <div className="settings-modal-fallback" role="status">正在加载设置中心…</div>;
}
