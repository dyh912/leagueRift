import { useEffect, useMemo, useState } from "react";
import {
  deleteSavedPlayer,
  getSavedPlayersRevision,
  listSavedPlayers,
  savedPlayerTagsFromText,
  subscribeSavedPlayers,
  type SavedPlayerRecord,
} from "./savedPlayersApi";
import { SavedPlayerTagModal, type SavedPlayerTagTarget } from "./SavedPlayerTagModal";
import "./SavedPlayersManagerPanel.css";

function formatUpdatedAt(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  try {
    return new Date(timestamp).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function SavedPlayersManagerPanel({ onNotice }: { onNotice?: (message: string) => void }) {
  const [records, setRecords] = useState<SavedPlayerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [editing, setEditing] = useState<SavedPlayerTagTarget | null>(null);
  const [revision, setRevision] = useState(getSavedPlayersRevision);

  useEffect(() => subscribeSavedPlayers(() => setRevision(getSavedPlayersRevision())), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    void listSavedPlayers({ limit: 200 })
      .then((items) => {
        if (!cancelled) setRecords(items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    if (!query) return records;
    return records.filter((item) => {
      const fullName = `${item.gameName}#${item.tagLine}`.toLowerCase();
      return fullName.includes(query)
        || item.tagText.toLowerCase().includes(query)
        || item.targetPuuid.toLowerCase().includes(query)
        || item.platformId.toLowerCase().includes(query);
    });
  }, [records, keyword]);

  async function handleRemove(record: SavedPlayerRecord) {
    try {
      await deleteSavedPlayer(record.selfPuuid, record.targetPuuid);
      onNotice?.("已移除玩家标记");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="saved-players-panel">
      <div className="tools-page-card-heading">
        <div>
          <span className="tools-page-card-index">SAVED PLAYERS</span>
          <h2>玩家标记管理</h2>
        </div>
        <span className="tools-page-card-status">{records.length} 条标记</span>
      </div>

      <p>
        对局中可点击玩家卡片上的“标”按钮记录备注，保存在本机 SQLite 数据库；下次遇到该玩家时自动显示“已标记”标签与备注提示。
      </p>

      <div className="saved-players-panel-search">
        <input
          type="search"
          className="saved-players-panel-input"
          value={keyword}
          placeholder="搜索召唤师名、标签内容或区服"
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>

      {error && <p className="saved-player-modal-error" role="alert">{error}</p>}

      {loading ? (
        <p className="saved-players-panel-empty">正在读取本机玩家标记…</p>
      ) : filtered.length === 0 ? (
        <p className="saved-players-panel-empty">
          {records.length === 0
            ? "暂无玩家标记。进入对局页面后，点击任意玩家名称旁的“标”按钮即可添加标记。"
            : "没有匹配当前搜索条件的玩家标记。"}
        </p>
      ) : (
        <div className="saved-players-panel-list">
          {filtered.map((record) => {
            const name = record.gameName
              ? (record.tagLine ? `${record.gameName} #${record.tagLine}` : record.gameName)
              : record.targetPuuid.slice(0, 12);
            const tags = savedPlayerTagsFromText(record.tagText);
            return (
              <div
                className="saved-players-panel-row"
                key={`${record.selfPuuid}:${record.targetPuuid}`}
              >
                <div className="saved-players-panel-info">
                  <span className="saved-players-panel-name">{name}</span>
                  <div className="saved-players-panel-tags">
                    {tags.map((tag) => (
                      <span className="saved-players-panel-tag" key={tag}>{tag}</span>
                    ))}
                  </div>
                  <span className="saved-players-panel-meta">
                    {[record.platformId || record.region, formatUpdatedAt(record.updatedAt)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className="saved-players-panel-actions">
                  <button
                    type="button"
                    className="saved-players-panel-btn"
                    onClick={() => setEditing({
                      targetPuuid: record.targetPuuid,
                      selfPuuid: record.selfPuuid,
                      region: record.region,
                      platformId: record.platformId,
                      gameName: record.gameName,
                      tagLine: record.tagLine,
                      existing: record,
                    })}
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    className="saved-players-panel-btn saved-players-panel-btn-danger"
                    onClick={() => void handleRemove(record)}
                  >
                    删除
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SavedPlayerTagModal
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={(saved) => onNotice?.(saved ? "玩家标记已更新" : "已移除玩家标记")}
      />
    </div>
  );
}
