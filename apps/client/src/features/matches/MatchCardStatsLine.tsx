import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { useEffect, useMemo, useState } from "react";
import type { MatchDetail } from "@leaguerift/game-bridge";
import { championName, compactNumber } from "../../game-data";
import { timelineMapInfo, timelineMapPoint } from "./matchTimelineMap";

type Json = Record<string, unknown>;
type StatsParticipant = Json & { identity?: Json; stats?: Json };

type StatField = {
  key: string;
  label: string;
  value: (stats: Json) => string;
};

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function array(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(object) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function numeric(value: unknown): number | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function number(value: unknown): number {
  return numeric(value) ?? 0;
}

function timelineFrames(detail: MatchDetail): Json[] {
  return array(object(detail.timeline).frames);
}

function participantFrame(frame: Json | undefined, participantId: number): Json {
  const participantFrames = object(object(frame).participantFrames);
  return object(participantFrames[String(participantId)]);
}

function hasStatsFrame(frame: Json): boolean {
  return Object.values(object(frame.participantFrames)).some((participantFrame) => {
    const item = object(participantFrame);
    return Object.keys(object(item.championStats)).length > 0
      && Object.keys(object(item.damageStats)).length > 0;
  });
}

export function matchDetailHasStatsLine(detail?: MatchDetail): boolean {
  if (!detail || detail.timelineSource !== "sgp") return false;
  return timelineFrames(detail).some(hasStatsFrame);
}

function participantStats(participant: StatsParticipant): Json {
  return object(participant.stats);
}

function participantId(participant: StatsParticipant): number {
  return number(participant.participantId);
}

function playerName(participant: StatsParticipant): string {
  const identity = object(participant.identity);
  return text(identity.gameName)
    || text(identity.summonerName)
    || text(participant.gameName)
    || text(participant.summonerName)
    || `玩家 ${participantId(participant)}`;
}

function playerRiotId(participant: StatsParticipant): string {
  const identity = object(participant.identity);
  const tagLine = text(identity.tagLine) || text(identity.riotIdTagline) || text(participant.tagLine);
  return tagLine ? `${playerName(participant)} #${tagLine}` : playerName(participant);
}

function playerTagLine(participant: StatsParticipant): string {
  const identity = object(participant.identity);
  const tagLine = text(identity.tagLine) || text(identity.riotIdTagline) || text(participant.tagLine);
  return tagLine ? `#${tagLine}` : "";
}

function playerSubteamId(participant: StatsParticipant): number | undefined {
  const stats = participantStats(participant);
  return numeric(participant.playerSubteamId) ?? numeric(stats.playerSubteamId);
}

function subteamPlacement(participant: StatsParticipant): number | undefined {
  const stats = participantStats(participant);
  return numeric(participant.subteamPlacement) ?? numeric(stats.subteamPlacement);
}

function teamIdentifier(participant: StatsParticipant, isCherrySubteam: boolean): string {
  if (isCherrySubteam) return `CHERRY-${playerSubteamId(participant) ?? 0}`;
  const stats = participantStats(participant);
  return `TEAM-${numeric(participant.teamId) ?? numeric(stats.teamId) ?? 0}`;
}

function timeLabel(timestamp: unknown): string {
  const seconds = Math.floor(number(timestamp) / 1000);
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

function formatStat(value: number | undefined, fractionDigits = 0): string {
  if (value === undefined) return "—";
  if (fractionDigits > 0) return value.toFixed(fractionDigits);
  return compactNumber(Math.round(value));
}

function formatPair(stats: Json, currentKey: string, maxKey: string): string {
  const current = numeric(stats[currentKey]);
  const max = numeric(stats[maxKey]);
  if (current === undefined && max === undefined) return "—";
  return `${formatStat(current)} / ${formatStat(max)}`;
}

function formatPercent(value: unknown): string {
  const parsed = numeric(value);
  if (parsed === undefined) return "—";
  const percent = Math.abs(parsed) <= 1 ? parsed * 100 : parsed;
  return `${percent.toFixed(Math.abs(percent) >= 10 ? 0 : 1)}%`;
}

function formatDecimal(value: unknown): string {
  const parsed = numeric(value);
  if (parsed === undefined) return "—";
  return parsed >= 10 ? compactNumber(Math.round(parsed)) : parsed.toFixed(2);
}

const statFields: StatField[] = [
  { key: "health", label: "生命值", value: (stats) => formatPair(stats, "health", "healthMax") },
  { key: "healthRegen", label: "生命回复", value: (stats) => formatDecimal(stats.healthRegen) },
  { key: "power", label: "法力值", value: (stats) => formatPair(stats, "power", "powerMax") },
  { key: "powerRegen", label: "法力回复", value: (stats) => formatDecimal(stats.powerRegen) },
  { key: "attackDamage", label: "攻击力", value: (stats) => formatDecimal(stats.attackDamage) },
  { key: "attackSpeed", label: "攻击速度 %", value: (stats) => formatPercent(stats.attackSpeed) },
  { key: "abilityPower", label: "法术强度", value: (stats) => formatStat(numeric(stats.abilityPower)) },
  { key: "abilityHaste", label: "技能急速", value: (stats) => formatStat(numeric(stats.abilityHaste)) },
  { key: "cooldownReduction", label: "冷却缩减", value: (stats) => formatPercent(stats.cooldownReduction) },
  { key: "armor", label: "护甲", value: (stats) => formatDecimal(stats.armor) },
  { key: "magicResist", label: "魔法抗性", value: (stats) => formatDecimal(stats.magicResist) },
  { key: "armorPen", label: "护甲穿透", value: (stats) => formatDecimal(stats.armorPen) },
  { key: "armorPenPercent", label: "护甲穿透 %", value: (stats) => formatPercent(stats.armorPenPercent) },
  { key: "bonusArmorPenPercent", label: "额外护甲穿透 %", value: (stats) => formatPercent(stats.bonusArmorPenPercent) },
  { key: "magicPen", label: "法术穿透", value: (stats) => formatDecimal(stats.magicPen) },
  { key: "magicPenPercent", label: "法术穿透 %", value: (stats) => formatPercent(stats.magicPenPercent) },
  { key: "bonusMagicPenPercent", label: "额外法术穿透 %", value: (stats) => formatPercent(stats.bonusMagicPenPercent) },
  { key: "movementSpeed", label: "移动速度", value: (stats) => formatStat(numeric(stats.movementSpeed)) },
  { key: "lifesteal", label: "生命偷取", value: (stats) => formatPercent(stats.lifesteal) },
  { key: "physicalVamp", label: "物理吸血", value: (stats) => formatPercent(stats.physicalVamp) },
  { key: "spellVamp", label: "法术吸血", value: (stats) => formatPercent(stats.spellVamp) },
  { key: "omnivamp", label: "全能吸血", value: (stats) => formatPercent(stats.omnivamp) },
  { key: "ccReduction", label: "韧性", value: (stats) => formatPercent(stats.ccReduction) },
];

function participantColor(participant: StatsParticipant, index: number, isCherrySubteam: boolean): string {
  if (!isCherrySubteam) {
    return teamIdentifier(participant, false) === "TEAM-100" ? "#438fff" : "#ff5c64";
  }
  const colors = ["#f4c95d", "#47a3ff", "#43c59e", "#b579ff", "#ff6571", "#58d1df"];
  return colors[((subteamPlacement(participant) ?? index + 1) - 1) % colors.length];
}

export function MatchCardStatsLine({
  detail,
  participants,
}: {
  detail: MatchDetail;
  participants: StatsParticipant[];
}) {
  const frames = useMemo(() => timelineFrames(detail), [detail]);
  const game = object(detail.game);
  const isCherrySubteam = text(game.gameMode).toUpperCase() === "CHERRY";
  const mapInfo = useMemo(() => timelineMapInfo(detail), [detail]);
  const sortedParticipants = useMemo(() => {
    return [...participants].sort((left, right) => {
      if (isCherrySubteam) {
        return (subteamPlacement(left) ?? 999) - (subteamPlacement(right) ?? 999)
          || participantId(left) - participantId(right);
      }
      return teamIdentifier(left, false).localeCompare(teamIdentifier(right, false))
        || participantId(left) - participantId(right);
    });
  }, [isCherrySubteam, participants]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [selectedParticipantId, setSelectedParticipantId] = useState(() => participantId(sortedParticipants[0] ?? {}));

  useEffect(() => {
    setFrameIndex((current) => Math.min(current, Math.max(0, frames.length - 1)));
  }, [frames.length]);

  useEffect(() => {
    if (!sortedParticipants.some((participant) => participantId(participant) === selectedParticipantId)) {
      setSelectedParticipantId(participantId(sortedParticipants[0] ?? {}));
    }
  }, [selectedParticipantId, sortedParticipants]);

  if (!frames.length || !sortedParticipants.length) {
    return <div className="stats-line-empty">当前时间线没有可用属性帧。</div>;
  }

  const selectedParticipant = sortedParticipants.find((participant) =>
    participantId(participant) === selectedParticipantId) ?? sortedParticipants[0];
  const currentFrame = frames[frameIndex];
  const currentParticipantFrame = participantFrame(currentFrame, participantId(selectedParticipant));
  const currentStats = {
    ...currentParticipantFrame,
    ...object(currentParticipantFrame.championStats),
    ...object(currentParticipantFrame.damageStats),
  };
  const point = mapInfo ? timelineMapPoint(currentParticipantFrame, mapInfo) : undefined;
  const currentTime = timeLabel(currentFrame?.timestamp);
  const selectedChampionId = number(selectedParticipant.championId);
  const selectedLabel = isCherrySubteam ? `第 ${subteamPlacement(selectedParticipant) ?? "?"} 名` : teamIdentifier(selectedParticipant, false);

  return <div className={`stats-line ${mapInfo ? "" : "stats-line--no-map"}`}>
    <div className="stats-line-main">
      <header className="stats-line-current-player">
        <i style={{ background: participantColor(selectedParticipant, 0, isCherrySubteam) }}/>
        <ChampionAssetImage id={selectedChampionId} alt=""/>
        <div>
          <strong title={playerRiotId(selectedParticipant)}>{playerRiotId(selectedParticipant)}</strong>
          <span>{selectedLabel}</span>
        </div>
      </header>
      <div className="stats-line-slider">
        <span>00:00</span>
        <input
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={frameIndex}
          title={`当前时间 ${currentTime}`}
          onChange={(event) => setFrameIndex(Number(event.target.value))}
        />
        <span>{currentTime}</span>
      </div>
      <div className="stats-grid">
        {statFields.map((field) => <div className="stat-cell" key={field.key}>
          <div className="stat-label">{field.label}</div>
          <div className="stat-value">{field.value(currentStats)}</div>
        </div>)}
      </div>
    </div>
    <aside className="stats-line-side">
      {mapInfo && <div className={`stats-line-map ${mapInfo.className}`}>
        <img src={mapInfo.src} alt={mapInfo.label}/>
        {point && <b style={point} title={`${playerName(selectedParticipant)} · ${currentTime}`}/>}
      </div>}
      <div className="stats-line-roster" aria-label="选择玩家">
        <strong>玩家</strong>
        {sortedParticipants.map((participant, index) => {
          const id = participantId(participant);
          const checked = id === selectedParticipantId;
          const labelPrefix = isCherrySubteam ? `第 ${subteamPlacement(participant) ?? "?"} 名` : teamIdentifier(participant, false);
          const tagLine = playerTagLine(participant);
          return <button
            type="button"
            className={checked ? "selected" : ""}
            title={`${labelPrefix} · ${playerRiotId(participant)} · ${championName(number(participant.championId))}`}
            onClick={() => setSelectedParticipantId(id)}
            key={id}
          >
            <span className="stats-line-radio" aria-hidden="true"/>
            <i style={{ background: participantColor(participant, index, isCherrySubteam) }}/>
            <ChampionAssetImage id={number(participant.championId)} alt=""/>
            <span>
              <b>{playerName(participant)}</b>
              <em>{tagLine ? `${labelPrefix} · ${tagLine}` : labelPrefix}</em>
            </span>
          </button>;
        })}
      </div>
    </aside>
  </div>;
}
