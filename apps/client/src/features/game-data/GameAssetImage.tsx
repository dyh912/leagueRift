import { useEffect, useMemo, useState, useSyncExternalStore, type ImgHTMLAttributes } from "react";
import { failedGameAssetUrls, getGameAssetFailureRevision, getGameAssetResetEpoch, reportGameAssetFailure, subscribeGameAssetFailures } from "./gameAssetFailures";
import "./GameAssetImage.css";

export type GameAssetImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & {
  candidates: readonly (string | undefined)[];
};

/**
 * 依次尝试每个不同的资源地址且每个只尝试一次。当全部来源失败时，
 * 像 Akari 的 LcuImage 一样用中性占位块维持槽位尺寸，而不显示破图图标。
 */
export function GameAssetImage({ candidates, className, style, width, height, title, loading = "lazy", decoding = "async", ...props }: GameAssetImageProps) {
  const sources = useMemo(
    () => [...new Set(candidates.filter((value): value is string => Boolean(value)))],
    [candidates],
  );
  useSyncExternalStore(subscribeGameAssetFailures, getGameAssetFailureRevision, getGameAssetFailureRevision);
  const sourceKey = JSON.stringify({ sources, resetEpoch: getGameAssetResetEpoch() });
  const [failed, setFailed] = useState<{ key: string; index: number }>({ key: sourceKey, index: 0 });
  useEffect(() => {
    setFailed((current) => current.key === sourceKey ? current : { key: sourceKey, index: 0 });
  }, [sourceKey]);
  const index = failed.key === sourceKey ? failed.index : 0;
  let availableIndex = index;
  while (availableIndex < sources.length && failedGameAssetUrls.has(sources[availableIndex])) availableIndex++;
  const source = sources[availableIndex];
  if (!source) {
    // 保持与原图一致的元素结构和选择器，使 CSS 定义的尺寸、
    // object-fit 及悬浮容器都能维持原本的占位尺寸。
    return <img
      {...props}
      aria-hidden="true"
      alt=""
      className={["lcu-image-placeholder", className].filter(Boolean).join(" ")}
      style={style}
      width={width}
      height={height}
      title={title}
      src={'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/%3E'}
    />;
  }
  return <img
    {...props}
    loading={loading}
    decoding={decoding}
    className={className}
    style={style}
    width={width}
    height={height}
    title={title}
    src={source}
    onError={() => {
      void reportGameAssetFailure(source);
      setFailed({ key: sourceKey, index: availableIndex + 1 });
    }}
  />;
}
