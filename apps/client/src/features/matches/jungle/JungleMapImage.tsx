import { useState } from "react";
import "./JungleMapImage.css";

export const jungleAsset = (path: string) => `${import.meta.env.BASE_URL}akari-jungle/${path}`;

/** Vite 与 Tauri 共用同一公共静态资源；加载失败时保留地图几何尺寸。 */
export function JungleMapImage({ className = "" }: { className?: string }) {
  const [status, setStatus] = useState("loading");
  return <>
    <img className={`jungle-map-image ${className}`} src={jungleAsset("maps/11-jLLND0MB.png")} alt="召唤师峡谷"
      data-map-status={status} decoding="async" onLoad={() => setStatus("loaded")}
      onError={() => { setStatus("error"); console.warn("[jungle-map] bundled map failed to load"); }}/>
    {status === "error" && <span className="jungle-map-image-fallback" role="img" aria-label="地图加载失败">地图加载失败</span>}
  </>;
}
