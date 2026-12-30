import { useEffect, useMemo, useState } from "react";
import type { OngoingDisplaySettings } from "../ongoing/OngoingReadOnlyModel";
import {
  defaultPlayerCardTagSettings,
  playerCardTagSettingOptions,
  type PlayerCardTagSettings,
} from "../ongoing/playerCardTags";
import { SettingsToggle } from "./SettingsControls";
import "./PlayerTagManagerDialog.css";

const allTagKeys = playerCardTagSettingOptions.map((option) => option.key);

const tagGroups: Array<{
  id: string;
  title: string;
  description: string;
  keys: Array<keyof PlayerCardTagSettings>;
}> = [
  {
    id: "relationship",
    title: "社交关系",
    description: "自己、标记、遇到过、预组队与生涯隐藏。",
    keys: [
      "showSelfTag",
      "showTaggedTag",
      "showMetTag",
      "showPremadeTeamTag",
      "showPrivacyTag",
    ],
  },
  {
    id: "trend",
    title: "胜负趋势",
    description: "连胜、连败、超高胜率、优异表现与击杀伤害效率。",
    keys: [
      "showWinningStreakTag",
      "showLosingStreakTag",
      "showWinRateTeamTag",
      "showGreatPerformanceTag",
      "showAkariScoreTag",
      "showAverageKillDamageEfficiencyTag",
    ],
  },
  {
    id: "damage",
    title: "经济伤害",
    description: "单杀、好抓/难抓、伤害、承伤、经济、分均补兵和伤转率。",
    keys: [
      "showSoloKillsTag",
      "showEasyGankTag",
      "showAverageTeamDamageTag",
      "showAverageTeamDamageTakenTag",
      "showAverageTeamGoldTag",
      "showAverageCsPerMinuteTag",
      "showAverageDamageGoldEfficiencyTag",
    ],
  },
  {
    id: "vision",
    title: "视野沟通",
    description: "闪现异常、敌方消失信号和视野得分。",
    keys: [
      "showSuspiciousFlashPositionTag",
      "showAverageEnemyMissingPingsTag",
      "showAverageVisionScoreTag",
    ],
  },
];

function buildPreset(enabledKeys: Array<keyof PlayerCardTagSettings>): PlayerCardTagSettings {
  const enabled = new Set(enabledKeys);
  return allTagKeys.reduce<PlayerCardTagSettings>((settings, key) => {
    settings[key] = enabled.has(key);
    return settings;
  }, { ...defaultPlayerCardTagSettings });
}

const tagPresets = [
  {
    id: "compact",
    label: "简洁",
    description: "只保留关系和高风险提示。",
    value: buildPreset([
      "showSelfTag",
      "showTaggedTag",
      "showPremadeTeamTag",
      "showPrivacyTag",
      "showSuspiciousFlashPositionTag",
    ]),
  },
  {
    id: "standard",
    label: "标准",
    description: "恢复 LeagueRift 当前默认配置。",
    value: defaultPlayerCardTagSettings,
  },
  {
    id: "detailed",
    label: "详细",
    description: "开启所有已接入标签。",
    value: buildPreset(allTagKeys),
  },
] as const;

function sameTags(left: PlayerCardTagSettings, right: PlayerCardTagSettings) {
  return allTagKeys.every((key) => left[key] === right[key]);
}

export function PlayerTagManagerDialog({
  displaySettings,
  onChange,
  onClose,
}: {
  displaySettings: OngoingDisplaySettings;
  onChange: (settings: OngoingDisplaySettings) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const enabledCount = playerCardTagSettingOptions.filter((option) => displaySettings.playerCardTags[option.key]).length;
  const currentPreset = tagPresets.find((preset) => sameTags(displaySettings.playerCardTags, preset.value));
  const labelByKey = useMemo(() => new Map(playerCardTagSettingOptions.map((option) => [option.key, option.label])), []);
  const normalizedQuery = query.trim().toLowerCase();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const trigger = document.activeElement;
    document.querySelector<HTMLElement>(".player-tag-manager-dialog .settings-dialog-close")?.focus();
    return () => { if (trigger instanceof HTMLElement) trigger.focus(); };
  }, []);

  function update(next: Partial<OngoingDisplaySettings>) {
    onChange({ ...displaySettings, ...next });
  }

  function setTags(playerCardTags: PlayerCardTagSettings) {
    update({ showTags: true, playerCardTags });
  }

  function toggleTag(key: keyof PlayerCardTagSettings) {
    setTags({
      ...displaySettings.playerCardTags,
      [key]: !displaySettings.playerCardTags[key],
    });
  }

  return <div className="settings-dialog-backdrop" onMouseDown={event => { event.stopPropagation(); onClose(); }}>
    <section
      className="settings-dialog player-tag-manager-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-tag-manager-title"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <header className="settings-dialog-head">
        <div>
          <span className="section-label">对局显示</span>
          <h3 id="player-tag-manager-title">玩家卡片标签管理</h3>
          <p>{enabledCount} / {playerCardTagSettingOptions.length} 项已启用，当前方案：{currentPreset?.label ?? "自定义"}</p>
        </div>
        <button type="button" className="settings-dialog-close" onClick={onClose} aria-label="关闭玩家卡片标签管理">×</button>
      </header>

      <div className="settings-dialog-toolbar">
        <label className="settings-dialog-search">
          <span>搜索</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="标签名称" />
        </label>
        <div className="settings-inline-actions">
          <span>总开关</span>
          <SettingsToggle
            checked={displaySettings.showTags}
            onChange={(checked) => update({ showTags: checked })}
            label="切换玩家卡片标签展示"
          />
        </div>
      </div>

      <div className="settings-preset-row">
        {tagPresets.map((preset) => <button
          type="button"
          className={sameTags(displaySettings.playerCardTags, preset.value) ? "active" : ""}
          onClick={() => setTags(preset.value)}
          key={preset.id}
        >
          <strong>{preset.label}</strong>
          <span>{preset.description}</span>
        </button>)}
      </div>

      <div className="settings-tag-dialog-body">
        {tagGroups.map((group) => {
          const options = group.keys
            .map((key) => ({ key, label: labelByKey.get(key) ?? key }))
            .filter((option) => !normalizedQuery || option.label.toLowerCase().includes(normalizedQuery));
          if (!options.length) return null;
          return <section className="settings-tag-group" key={group.id}>
            <header>
              <strong>{group.title}</strong>
              <span>{group.description}</span>
            </header>
            <div className="settings-tag-option-grid">
              {options.map((option) => <label className="settings-tag-option" key={option.key}>
                <input
                  type="checkbox"
                  checked={displaySettings.playerCardTags[option.key]}
                  onChange={() => toggleTag(option.key)}
                />
                <span>{option.label}</span>
              </label>)}
            </div>
          </section>;
        })}
        {normalizedQuery && !tagGroups.some((group) => group.keys.some((key) => {
          const label = labelByKey.get(key) ?? key;
          return label.toLowerCase().includes(normalizedQuery);
        })) ? <p className="settings-dialog-empty">没有匹配的标签。</p> : null}
      </div>

      <footer className="settings-dialog-foot">
        <button type="button" className="secondary-button" onClick={() => setTags(defaultPlayerCardTagSettings)}>
          恢复默认
        </button>
        <button type="button" className="settings-action-button" onClick={onClose}>完成</button>
      </footer>
    </section>
  </div>;
}
