import { useId, useRef, type CSSProperties, type MouseEvent } from "react";
import { getAchievementTierMeta, type AchievementTierId } from "@leaguerift/domain/achievements";
import "./RiftFoilGem.css";

/** 各阶位无边框纯净多面体切割轮廓（用于将 Rex 铝箔特效严格裁剪在晶石本体内） */
const TIER_CLIP_PATHS: Record<AchievementTierId, string> = {
  bronze: "polygon(50% 6%, 84% 48%, 50% 94%, 16% 48%)",
  silver: "polygon(50% 4%, 86% 28%, 80% 68%, 50% 96%, 20% 68%, 14% 28%)",
  gold: "polygon(50% 3%, 78% 18%, 90% 44%, 74% 76%, 50% 97%, 26% 76%, 10% 44%, 22% 18%)",
  platinum: "polygon(50% 2%, 72% 18%, 94% 30%, 82% 54%, 74% 78%, 50% 98%, 26% 78%, 18% 54%, 6% 30%, 28% 18%)",
  diamond: "polygon(50% 2%, 70% 15%, 94% 28%, 85% 52%, 90% 66%, 72% 80%, 50% 98%, 28% 80%, 10% 66%, 15% 52%, 6% 28%, 30% 15%)",
  master: "polygon(50% 1%, 62% 16%, 78% 7%, 82% 28%, 96% 38%, 84% 62%, 74% 80%, 50% 98%, 26% 80%, 16% 62%, 4% 38%, 18% 28%, 22% 7%, 38% 16%)",
  king: "polygon(50% 0%, 60% 18%, 80% 6%, 78% 26%, 98% 34%, 84% 52%, 94% 68%, 74% 78%, 50% 99%, 26% 78%, 6% 68%, 16% 52%, 2% 34%, 22% 26%, 20% 6%, 40% 18%)",
};

export interface RiftFoilGemProps {
  tier: AchievementTierId;
  /** 像素尺寸（默认 40） */
  size?: number;
  /** 未解锁态（渲染磨砂暗晶，无强铝箔炫彩） */
  locked?: boolean;
  /** 是否开启 3D 指针倾角追光交互 */
  interactive?: boolean;
  /** 无障碍提示或悬浮说明 */
  title?: string;
  className?: string;
}

/**
 * LeagueRift 专属 7 阶无边框纯净裸切晶石组件。
 * 采用三层 Rex 铝箔全息特效（薄膜虹彩干涉 + 液态银白扫光 + 3D 追光碎闪），
 * 从青铜阶到王阶逐级递增切面复杂度与光学表现，适合直接挂载在图标正下方装饰。
 */
export function RiftFoilGem({
  tier,
  size = 40,
  locked = false,
  interactive = true,
  title,
  className = "",
}: RiftFoilGemProps) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLSpanElement>(null);
  const meta = getAchievementTierMeta(tier);
  const clipPath = TIER_CLIP_PATHS[tier];

  const handleMouseMove = (event: MouseEvent<HTMLSpanElement>) => {
    if (!interactive || locked || !wrapRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const rx = -(py - 0.5) * 28;
    const ry = (px - 0.5) * 28;
    wrapRef.current.style.setProperty("--lr-gem-rx", `${rx.toFixed(1)}deg`);
    wrapRef.current.style.setProperty("--lr-gem-ry", `${ry.toFixed(1)}deg`);
    wrapRef.current.style.setProperty("--lr-gem-px", `${Math.round(px * 100)}%`);
    wrapRef.current.style.setProperty("--lr-gem-py", `${Math.round(py * 100)}%`);
  };

  const handleMouseLeave = () => {
    if (!wrapRef.current) return;
    wrapRef.current.style.setProperty("--lr-gem-rx", "0deg");
    wrapRef.current.style.setProperty("--lr-gem-ry", "0deg");
    wrapRef.current.style.setProperty("--lr-gem-px", "50%");
    wrapRef.current.style.setProperty("--lr-gem-py", "35%");
  };

  const stageStyle: CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
  };

  const clipStyle: CSSProperties = {
    clipPath,
    WebkitClipPath: clipPath,
  };

  const wrapClass = [
    "lr-foil-gem-wrap",
    locked ? "is-locked" : `is-tier-${tier}`,
  ].join(" ");

  return (
    <span
      className={`lr-foil-gem-stage ${tier === "king" && !locked ? "is-king-float" : ""} ${className}`.trim()}
      style={stageStyle}
      title={title ?? (locked ? `${meta.name}（未解锁）` : `${meta.name} · ${meta.gemStyleLabel}`)}
      aria-label={title ?? (locked ? `${meta.name}未解锁宝石` : `${meta.name}专属宝石`)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <span ref={wrapRef} className={wrapClass} style={stageStyle}>
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {renderTierCrystalPaths(tier, uid, locked)}
        </svg>
        {!locked && (
          <>
            <span className={`lr-foil-gem__holo is-foil-${tier}`} style={clipStyle} aria-hidden="true" />
            <span className="lr-foil-gem__sheen" style={clipStyle} aria-hidden="true" />
            <span className="lr-foil-gem__glare" style={clipStyle} aria-hidden="true" />
          </>
        )}
      </span>
    </span>
  );
}

/** 绘制 7 阶递进式无边框纯多面体晶石切面 */
function renderTierCrystalPaths(tier: AchievementTierId, uid: string, locked: boolean) {
  if (locked) {
    return (
      <>
        <defs>
          <linearGradient id={`${uid}_lk`} x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#475569" />
            <stop offset="0.5" stopColor="#1e293b" />
            <stop offset="1" stopColor="#0f172a" />
          </linearGradient>
        </defs>
        <polygon points="32,4 54,31 32,60 10,31" fill={`url(#${uid}_lk)`} />
        <polygon points="32,4 54,31 32,34" fill="#94a3b8" fillOpacity="0.22" />
        <polygon points="32,14 43,31 32,48 21,31" fill="#64748b" fillOpacity="0.28" />
      </>
    );
  }

  switch (tier) {
    case "bronze":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="18" y1="6" x2="50" y2="58" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ffd5a6" />
              <stop offset="0.45" stopColor="#c66d32" />
              <stop offset="1" stopColor="#5c280c" />
            </linearGradient>
          </defs>
          <polygon points="32,4 54,31 32,60 10,31" fill={`url(#${uid}_g)`} />
          <polygon points="32,4 54,31 32,34" fill="#ffe4c4" fillOpacity="0.45" />
          <polygon points="32,4 10,31 32,34" fill="#7a340f" fillOpacity="0.35" />
          <polygon points="32,34 54,31 32,60" fill="#471c06" fillOpacity="0.48" />
          <polygon points="32,14 43,31 32,48 21,31" fill="#ffc487" fillOpacity="0.48" />
        </>
      );
    case "silver":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="12" y1="4" x2="52" y2="60" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ffffff" />
              <stop offset="0.42" stopColor="#cbd5e1" />
              <stop offset="1" stopColor="#475569" />
            </linearGradient>
          </defs>
          <polygon points="32,3 55,18 51,44 32,61 13,44 9,18" fill={`url(#${uid}_g)`} />
          <polygon points="32,3 55,18 32,31" fill="#ffffff" fillOpacity="0.72" />
          <polygon points="32,3 9,18 32,31" fill="#94a3b8" fillOpacity="0.35" />
          <polygon points="32,31 55,18 51,44" fill="#64748b" fillOpacity="0.45" />
          <polygon points="32,31 51,44 32,61" fill="#334155" fillOpacity="0.5" />
          <polygon points="32,13 44,23 41,40 32,50 23,40 20,23" fill="#e0f2fe" fillOpacity="0.62" />
          <polygon points="32,18 38,26 32,41 26,26" fill="#ffffff" fillOpacity="0.82" />
        </>
      );
    case "gold":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="10" y1="4" x2="54" y2="60" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fef9c3" />
              <stop offset="0.38" stopColor="#facc15" />
              <stop offset="0.75" stopColor="#d97706" />
              <stop offset="1" stopColor="#78350f" />
            </linearGradient>
          </defs>
          <polygon points="32,2 50,12 58,28 47,49 32,62 17,49 6,28 14,12" fill={`url(#${uid}_g)`} />
          <polygon points="32,2 50,12 32,29" fill="#ffffff" fillOpacity="0.76" />
          <polygon points="50,12 58,28 32,29" fill="#fef08a" fillOpacity="0.52" />
          <polygon points="32,29 58,28 47,49" fill="#b45309" fillOpacity="0.5" />
          <polygon points="32,29 47,49 32,62" fill="#713f12" fillOpacity="0.55" />
          <polygon points="32,12 45,25 39,44 32,52 25,44 19,25" fill="#fef08a" fillOpacity="0.68" />
          <polygon points="32,17 39,28 32,45 25,28" fill="#ffffff" fillOpacity="0.9" />
          <circle className="lr-foil-gem__sparkle" cx="44" cy="18" r="1.8" fill="#ffffff" />
        </>
      );
    case "platinum":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="8" y1="2" x2="56" y2="62" gradientUnits="userSpaceOnUse">
              <stop stopColor="#f0fdfa" />
              <stop offset="0.35" stopColor="#2dd4bf" />
              <stop offset="0.7" stopColor="#0284c7" />
              <stop offset="1" stopColor="#134e4a" />
            </linearGradient>
          </defs>
          <polygon points="32,1 46,12 60,19 52,35 47,50 32,63 17,50 12,35 4,19 18,12" fill={`url(#${uid}_g)`} />
          <polygon points="32,1 46,12 32,28" fill="#ffffff" fillOpacity="0.78" />
          <polygon points="46,12 60,19 52,35 32,28" fill="#99f6e4" fillOpacity="0.6" />
          <polygon points="4,19 18,12 32,28 12,35" fill="#0d9488" fillOpacity="0.45" />
          <polygon points="32,28 52,35 47,50 32,63" fill="#0f3f3c" fillOpacity="0.5" />
          <polygon points="32,11 45,24 40,45 32,54 24,45 19,24" fill="#5eead4" fillOpacity="0.72" />
          <polygon points="32,16 39,27 32,46 25,27" fill="#ffffff" fillOpacity="0.92" />
          <circle className="lr-foil-gem__sparkle" cx="20" cy="18" r="1.7" fill="#e0f2fe" />
          <circle className="lr-foil-gem__sparkle is-d2" cx="48" cy="24" r="1.6" fill="#ffffff" />
        </>
      );
    case "diamond":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="10" y1="2" x2="54" y2="62" gradientUnits="userSpaceOnUse">
              <stop stopColor="#e0f2fe" />
              <stop offset="0.32" stopColor="#38bdf8" />
              <stop offset="0.65" stopColor="#4f46e5" />
              <stop offset="1" stopColor="#7c3aed" />
            </linearGradient>
          </defs>
          <polygon points="32,1 45,10 60,18 54,33 58,42 46,51 32,63 18,51 6,42 10,33 4,18 19,10" fill={`url(#${uid}_g)`} />
          <polygon points="32,1 45,10 32,27" fill="#ffffff" fillOpacity="0.82" />
          <polygon points="45,10 60,18 32,27" fill="#7dd3fc" fillOpacity="0.68" />
          <polygon points="32,27 60,18 54,33 46,51" fill="#7c3aed" fillOpacity="0.68" />
          <polygon points="32,27 4,18 10,33 18,51" fill="#1d4ed8" fillOpacity="0.58" />
          <polygon points="32,11 46,24 41,45 32,54 23,45 18,24" fill="#67e8f9" fillOpacity="0.72" />
          <polygon points="32,15 40,26 32,47 24,26" fill="#ffffff" fillOpacity="0.95" />
          <path d="M46 15L47.5 18.5L51 20L47.5 21.5L46 25L44.5 21.5L41 20L44.5 18.5Z" className="lr-foil-gem__sparkle" fill="#ffffff" />
          <circle className="lr-foil-gem__sparkle is-d2" cx="18" cy="39" r="1.8" fill="#c4b5fd" />
        </>
      );
    case "master":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="8" y1="0" x2="56" y2="62" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fdf4ff" />
              <stop offset="0.28" stopColor="#e879f9" />
              <stop offset="0.62" stopColor="#a21caf" />
              <stop offset="1" stopColor="#3b0764" />
            </linearGradient>
          </defs>
          <polygon points="32,1 40,10 50,4 52,18 61,24 54,40 47,51 32,63 17,51 10,40 3,24 12,18 14,4 24,10" fill={`url(#${uid}_g)`} />
          <polygon points="32,1 40,10 32,27 24,10" fill="#ffffff" fillOpacity="0.82" />
          <polygon points="50,4 52,18 61,24 32,27" fill="#f5d0fe" fillOpacity="0.58" />
          <polygon points="14,4 12,18 3,24 32,27" fill="#c026d3" fillOpacity="0.5" />
          <polygon points="32,27 61,24 54,40 47,51 32,63" fill="#4a044e" fillOpacity="0.58" />
          <polygon points="32,13 45,26 40,46 32,55 24,46 19,26" fill="#f0abfc" fillOpacity="0.78" />
          <polygon points="32,17 39,28 32,47 25,28" fill="#ffffff" fillOpacity="0.96" />
          <polygon className="lr-foil-gem__sparkle" points="6,11 9,14 6,17 3,14" fill="#f0abfc" />
          <polygon className="lr-foil-gem__sparkle is-d2" points="58,11 61,14 58,17 55,14" fill="#fde68a" />
          <path d="M47 16L48.5 20L52.5 21.5L48.5 23L47 27L45.5 23L41.5 21.5L45.5 20Z" className="lr-foil-gem__sparkle is-d3" fill="#ffffff" />
        </>
      );
    case "king":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}_g`} x1="6" y1="0" x2="58" y2="64" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fffbeb" />
              <stop offset="0.24" stopColor="#fde047" />
              <stop offset="0.48" stopColor="#38bdf8" />
              <stop offset="0.74" stopColor="#f43f5e" />
              <stop offset="1" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <polygon points="32,0 38,12 51,4 50,17 63,22 54,33 60,44 47,50 32,64 17,50 4,44 10,33 1,22 14,17 13,4 26,12" fill={`url(#${uid}_g)`} />
          <polygon points="32,0 38,12 32,28 26,12" fill="#ffffff" fillOpacity="0.9" />
          <polygon points="51,4 50,17 63,22 32,28" fill="#fef08a" fillOpacity="0.68" />
          <polygon points="13,4 14,17 1,22 32,28" fill="#7dd3fc" fillOpacity="0.62" />
          <polygon points="32,28 63,22 54,33 60,44 47,50" fill="#fb7185" fillOpacity="0.58" />
          <polygon points="32,28 1,22 10,33 4,44 17,50" fill="#6366f1" fillOpacity="0.55" />
          <polygon points="32,12 46,26 41,46 32,55 23,46 18,26" fill="#fef9c3" fillOpacity="0.82" />
          <polygon points="32,17 39,28 32,48 25,28" fill="#ffffff" />
          <path d="M32 6L33.6 25.5L52 28L33.6 30.5L32 50L30.4 30.5L12 28L30.4 25.5Z" fill="#ffffff" fillOpacity="0.45" />
          <path d="M51 11L52.6 15.2L57 16.8L52.6 18.4L51 22.6L49.4 18.4L45 16.8L49.4 15.2Z" className="lr-foil-gem__sparkle" fill="#ffffff" />
          <path d="M13 42L14.3 45.2L17.5 46.5L14.3 47.8L13 51L11.7 47.8L8.5 46.5L11.7 45.2Z" className="lr-foil-gem__sparkle is-d2" fill="#fef08a" />
          <circle className="lr-foil-gem__sparkle is-d3" cx="12" cy="14" r="1.8" fill="#7dd3fc" />
        </>
      );
  }
}
