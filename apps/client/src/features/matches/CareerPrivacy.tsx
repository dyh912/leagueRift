import type { CareerPrivacy, CareerPrivacyState } from "@leaguerift/game-bridge";
import "./CareerPrivacy.css";

export function CareerPrivacyBadge({ privacy }: { privacy: CareerPrivacy }) {
  if (privacy !== "PRIVATE") return null;
  return <span className="career-privacy-badge" title="该玩家已隐藏生涯，部分资料和观战能力可能受限">生涯关闭</span>;
}

export function CareerPrivacyNotice({ state }: { state: CareerPrivacyState }) {
  if (state.status !== "PRIVATE") return null;
  return <section className="career-privacy-notice" role="status">
    <strong>生涯关闭</strong>
    <span>该玩家已将生涯设置为不可见，战绩、成就或观战数据可能无法获取。</span>
  </section>;
}
