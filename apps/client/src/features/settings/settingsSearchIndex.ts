import { visibleSettingsCategories, type SettingsCategory } from "./settingsCategories";

const terms: Record<SettingsCategory, string[]> = {
  general: ["主题|星海极光 梦幻流星 外观", "界面语言|中文", "关闭主窗口时|退出 托盘 最小化", "自动检查更新", "自动下载更新", "检查更新|版本内容"],
  ongoing: ["启用对局分析", "自动切换到对局页面", "房间阶段提前分析", "队列筛选偏好|模式", "玩家标签|管理标签",
    "显示常用英雄|英雄池", "英雄数据来源|熟练度", "强化战绩条边界", "启用 OPGG 助手", "英雄选择时自动跟随", "默认数据地区", "默认统计段位",
    "自动应用推荐符文", "自动应用召唤师技能", "闪现位置", "自动导入推荐装备", "对局战绩分析数量", "打野详情样本上限|加载数量", "分析缓存时间"],
  matches: ["默认战绩模式|默认筛选", "对局结束后自动刷新", "每次加载数量|分页", "打开详情时预载时间线|完整数据", "后台补全历史数据", "最大历史范围"],
  privacy: ["隐藏本机身份信息|昵称 直播"],
  storage: ["战绩缓存概况|内存", "LOL 图片缓存|清理", "单局详情缓存|清理", "打野偏好分析缓存|清理", "导出偏好|备份", "导入偏好|恢复", "重置本机偏好|默认"],
  advanced: ["League Client|连接 检测 LCU", "本机服务|桥接", "详情并发|限速", "连接与性能诊断|请求统计 WeGame SGP"],
  about: ["当前版本", "运行环境", "客户端阶段", "当前主题", "构建信息"],
};

function normalize(text: string) { return text.toLowerCase().replace(/[.\s]/g, ""); }
export function searchSettings(query: string, desktop: boolean, _signedIn = false, _masked = false, _localOnly = true) {
  void _signedIn;
  void _masked;
  void _localOnly;
  const key = normalize(query);
  if (!key) return [];
  const results = visibleSettingsCategories().flatMap(({ id, label }) => {
    const items = terms[id].filter((item) => {
      if (!desktop && /^(关闭主窗口时|本机服务)/.test(item)) return false;
      return true;
    });
    return items.map((item) => ({
      id,
      label,
      title: item.split("|")[0],
      matches: normalize(item).includes(key),
    }));
  });
  const exactCategory = results.filter((item) => normalize(item.label) === key);
  if (exactCategory.length) return exactCategory;
  const direct = results.filter((item) => item.matches);
  return direct.length ? direct : results.filter((item) => normalize(item.label).includes(key));
}
