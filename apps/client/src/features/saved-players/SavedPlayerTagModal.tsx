import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  deleteSavedPlayer,
  savedPlayerTagsFromText,
  upsertSavedPlayer,
  type SavedPlayerRecord,
} from "./savedPlayersApi";
import "./SavedPlayerTagModal.css";

const QUICK_TAG_PRESETS = ["绝活哥", "好沟通", "野区强", "代练/炸鱼", "消极/挂机", "嘴臭"] as const;

export interface SavedPlayerTagTarget {
  targetPuuid: string;
  selfPuuid: string;
  region?: string;
  platformId?: string;
  gameName: string;
  tagLine?: string;
  existing?: SavedPlayerRecord;
}

export function SavedPlayerTagModal({
  target,
  onClose,
  onSaved,
}: {
  target: SavedPlayerTagTarget | null;
  onClose: () => void;
  onSaved?: (record: SavedPlayerRecord | null) => void;
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setText(target.existing?.tagText ?? "");
    setError("");
    setSaving(false);
  }, [target?.targetPuuid, target?.selfPuuid, target?.existing?.tagText]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, saving, onClose]);

  if (!target) return null;

  const displayName = target.tagLine ? `${target.gameName} #${target.tagLine}` : target.gameName || target.targetPuuid;

  function appendPreset(preset: string) {
    const existingTags = savedPlayerTagsFromText(text);
    if (existingTags.includes(preset)) return;
    setText(existingTags.length ? `${text.trim()}，${preset}` : preset);
  }

  async function handleSave() {
    if (!target) return;
    setSaving(true);
    setError("");
    try {
      const record = await upsertSavedPlayer({
        targetPuuid: target.targetPuuid,
        selfPuuid: target.selfPuuid,
        region: target.region,
        platformId: target.platformId,
        gameName: target.gameName,
        tagLine: target.tagLine,
        tagText: text,
      });
      onSaved?.(record);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!target) return;
    setSaving(true);
    setError("");
    try {
      await deleteSavedPlayer(target.selfPuuid, target.targetPuuid);
      onSaved?.(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const content = (
    <div
      className="saved-player-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-player-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="saved-player-modal">
        <header className="saved-player-modal-header">
          <div>
            <h2 id="saved-player-modal-title" className="saved-player-modal-title">编辑玩家标记</h2>
            <p className="saved-player-modal-sub">{displayName}</p>
          </div>
          <button
            type="button"
            className="saved-player-modal-close"
            disabled={saving}
            onClick={onClose}
          >
            关闭
          </button>
        </header>

        <div className="saved-player-modal-presets" aria-label="快捷标签">
          {QUICK_TAG_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="saved-player-modal-chip"
              disabled={saving}
              onClick={() => appendPreset(preset)}
            >
              + {preset}
            </button>
          ))}
        </div>

        <textarea
          className="saved-player-modal-textarea"
          value={text}
          maxLength={300}
          disabled={saving}
          placeholder="输入玩家备注或标签（支持用逗号或换行分隔多个标签，留空保存将移除标记）"
          onChange={(event) => setText(event.target.value)}
        />

        <p className="saved-player-modal-hint">
          仅保存在本机 SQLite 数据库中，不会上传云端；下次对局遇到该玩家时会在卡片上自动高亮显示“已标记”。
        </p>

        {error && <p className="saved-player-modal-error" role="alert">{error}</p>}

        <footer className="saved-player-modal-actions">
          {target.existing && (
            <button
              type="button"
              className="saved-player-modal-btn saved-player-modal-btn-danger"
              disabled={saving}
              onClick={() => void handleDelete()}
            >
              移除标记
            </button>
          )}
          <div className="saved-player-modal-actions-right">
            <button
              type="button"
              className="saved-player-modal-btn"
              disabled={saving}
              onClick={onClose}
            >
              取消
            </button>
            <button
              type="button"
              className="saved-player-modal-btn saved-player-modal-btn-primary"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? "保存中…" : "保存标记"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
