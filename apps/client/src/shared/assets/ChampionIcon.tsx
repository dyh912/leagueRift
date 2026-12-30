import { type CSSProperties } from "react";
import { ChampionAssetImage } from "../../features/game-data/LolAssetImage";

type ChampionIconProps = {
  championId?: number | null;
  size?: number;
  round?: boolean;
  stretched?: boolean;
  ring?: boolean;
  ringColor?: string;
  ringWidth?: number;
  className?: string;
  title?: string;
};

export function ChampionIcon({
  championId,
  size = 64,
  round = false,
  stretched = true,
  ring = false,
  ringColor = "#2a947d",
  ringWidth = 1,
  className,
  title,
}: ChampionIconProps) {
  const style: CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
  };
  const ringStyle: CSSProperties = {
    borderColor: ringColor,
    borderWidth: `${ringWidth}px`,
  };

  return <span
    className={`lol-champion-icon ${round ? "round" : ""} ${className ?? ""}`}
    style={style}
    title={title}
  >
    <ChampionAssetImage
        id={championId ?? 0}
        className={`lol-champion-icon-image ${stretched ? "stretched" : ""}`}
        alt={title ?? String(championId ?? "")}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
      />
    {ring && <span className={`lol-champion-icon-ring ${round ? "round" : ""}`} style={ringStyle}/>}
  </span>;
}
