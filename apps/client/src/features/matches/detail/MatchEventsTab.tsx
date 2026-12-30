import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { useState } from "react";
import type { MatchDetail } from "@leaguerift/game-bridge";
import { timelineMapInfo, timelineMapPoint } from "../matchTimelineMap";
import { normalizeClassicParticipant, type ClassicParticipantViewModel } from "../classic/model/normalizeClassicParticipant";
import { buildingLabels, eventColors, eventKey, eventLabels, laneLabels, monsterLabels, number, object, specialKillLabels, text, timeLabel, towerLabels, type DetailPlayer, type Json, timelineEvents } from "./MatchDetailShared";

export function EventsView({ detail, participants }: { detail: MatchDetail; participants: DetailPlayer[] }) {
  const players = new Map<number, ClassicParticipantViewModel>(participants.map((player) => {
    const normalized = normalizeClassicParticipant(player);
    return [normalized.participantId, normalized];
  }));
  const allEvents = timelineEvents(detail).filter((event) => eventLabels[text(event.type)]);
  const availableTypes = [...new Set(allEvents.map((event) => text(event.type)))];
  const [enabledTypes, setEnabledTypes] = useState<Set<string>>(() => new Set(availableTypes));
  const events = allEvents.filter((event) => enabledTypes.has(text(event.type)));
  const mapInfo = timelineMapInfo(detail);
  const positionedEvents = mapInfo ? events.filter((event) => timelineMapPoint(object(event.position), mapInfo)) : [];
  const [selectedEventKey, setSelectedEventKey] = useState(() => positionedEvents[0] ? eventKey(positionedEvents[0]) : "");
  const selectedEvent = events.find((event) => eventKey(event) === selectedEventKey);
  const toggle = (type: string) => setEnabledTypes((current) => {
    const next = new Set(current);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    return next;
  });
  const plateCounts = allEvents.filter((event) => text(event.type) === "TURRET_PLATE_DESTROYED").reduce<Record<number, number>>((result, event) => {
    const participantId = number(event.participantId) || number(event.killerId);
    if (participantId) result[participantId] = (result[participantId] ?? 0) + 1;
    return result;
  }, {});
  const eventPlayer = (id: number, fallback = "环境") => {
     const player = players.get(id);
     return player
       ? <span className="event-player"><ChampionAssetImage id={player.championId} alt=""/><b>{player.riotId || "未知玩家"}</b></span>
      : <span className="event-player environment"><i/><b>{fallback}</b></span>;
  };
  const eventSummary = (event: Json) => {
    const type = text(event.type);
    const actorId = number(event.killerId) || number(event.participantId);
    if (type === "CHAMPION_KILL") {
      return <>{eventPlayer(actorId)}<span className="event-arrow">击杀</span>{eventPlayer(number(event.victimId), "未知目标")}</>;
    }
    if (type === "CHAMPION_SPECIAL_KILL") {
      const multi = number(event.multiKillLength);
      const label = multi > 1 ? `${multi} 连杀` : specialKillLabels[text(event.killType)] || "特殊击杀";
      return <>{eventPlayer(actorId)}<span className="event-arrow">{label}</span></>;
    }
    if (type === "TURRET_PLATE_DESTROYED") {
      return <>{eventPlayer(actorId, "队伍")}<span className="event-arrow">拆除 {laneLabels[text(event.laneType)] || "线上"}镀层</span></>;
    }
    if (type === "BUILDING_KILL") {
      const building = buildingLabels[text(event.buildingType)] || "建筑";
      const tower = towerLabels[text(event.towerType)] || "";
      return <>{eventPlayer(actorId, number(event.teamId) === 100 ? "蓝队" : "红队")}<span className="event-arrow">摧毁 {laneLabels[text(event.laneType)] || ""}{tower || building}</span></>;
    }
    const monster = monsterLabels[text(event.monsterSubType)] || monsterLabels[text(event.monsterType)] || text(event.monsterSubType) || text(event.monsterType) || "史诗野怪";
    return <>{eventPlayer(actorId, "队伍")}<span className="event-arrow">击杀 {monster}</span></>;
  };

  return <div className="events-layout">
    <div className="event-timeline">
      <div className="timeline-event start"><time>00:00</time><i/><div><strong>开始游戏</strong></div></div>
      {events.length ? events.map((event, index) => {
        const type = text(event.type);
        const selected = selectedEventKey === eventKey(event);
        return <button type="button" className={`timeline-event ${selected ? "selected" : ""}`} onClick={() => setSelectedEventKey(eventKey(event))} key={`${event.timestamp}-${index}`}>
          <time>{timeLabel(event.timestamp)}</time><i style={{ background: eventColors[type] }}/>
          <div>
            <strong>{eventLabels[type]}</strong>
            <span className="event-summary">{eventSummary(event)}</span>
            {Array.isArray(event.assistingParticipantIds) && event.assistingParticipantIds.length > 0
               ? <small className="event-assists">助攻 {event.assistingParticipantIds.map((id) => players.get(number(id))).filter(Boolean).map((player) => <ChampionAssetImage id={player?.championId ?? 0} title={player?.riotId || ""} key={player?.participantId}/>)}</small>
              : null}
          </div>
        </button>;
      }) : <div className="empty-state">当前筛选下没有事件</div>}
    </div>
    <aside className="event-filters">
      {mapInfo && <div className={`event-map ${mapInfo.className}`}>
        <img src={mapInfo.src} alt={mapInfo.label}/>
        {positionedEvents.map((event, index) => {
          const point = timelineMapPoint(object(event.position), mapInfo);
          const type = text(event.type);
          return point && <button
            type="button"
            className={`event-map-point ${selectedEventKey === eventKey(event) ? "selected" : ""}`}
            style={{ ...point, background: eventColors[type] }}
            title={`${timeLabel(event.timestamp)} ${eventLabels[type]}`}
            onClick={() => setSelectedEventKey(eventKey(event))}
            key={`${event.timestamp}-${index}`}
          />;
        })}
        {!positionedEvents.length && <span>当前筛选没有坐标数据</span>}
      </div>}
      {mapInfo && selectedEvent && <div className="event-map-caption">
        <strong>{timeLabel(selectedEvent.timestamp)} · {eventLabels[text(selectedEvent.type)]}</strong>
        <div>{eventSummary(selectedEvent)}</div>
      </div>}
      <strong>筛选</strong>
      {availableTypes.map((type) => <label key={type}><input type="checkbox" checked={enabledTypes.has(type)} onChange={() => toggle(type)}/><span>{eventLabels[type]}</span><b>{allEvents.filter((event) => text(event.type) === type).length}</b></label>)}
      <div className="plate-stats"><strong>防御塔镀层统计</strong>{Object.keys(plateCounts).length
        ? Object.entries(plateCounts).map(([participantId, count]) => {
          const player = players.get(Number(participantId));
           return player && <span className="plate-player" key={participantId}><ChampionAssetImage id={player.championId} alt=""/><b>{player.riotId || "未知玩家"}</b><em>{count} 层</em></span>;
        })
        : <span>当前时间线未返回镀层事件</span>}</div>
    </aside>
  </div>;
}
