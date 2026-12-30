/**
 * 当前前端构建是否为纯净免费版。
 * - 免费版（`VITE_APP_EDITION=free`）：编译期常量为 `true`，全部 Pro 收费模块代码在构建期被物理剔除；
 * - Pro 版（默认）：编译期常量为 `false`，保留全部收费功能与完整登录流程。
 */
export const isFreeEditionBuild: boolean =
  typeof __LEAGUERIFT_FREE_EDITION__ !== "undefined" && __LEAGUERIFT_FREE_EDITION__;
