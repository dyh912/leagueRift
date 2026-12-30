import { opggDataError } from "./opggErrors";
export function OpggErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="opgg-assistant-state opgg-assistant-state--error" role="alert"><strong>数据读取失败：{opggDataError(message)}</strong><span>{message}</span><button type="button" onClick={onRetry}>重试</button></div>;
}
