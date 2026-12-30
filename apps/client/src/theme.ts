export const themes = [
  {
    id: "aurora-rift",
    name: "星海极光",
    description: "深蓝星海、极光青绿与金色符文点缀。",
    colors: ["#050914", "#5EEAFF", "#3DD6A3", "#D6A64F"],
  },
  {
    id: "dream-meteor",
    name: "梦幻流星",
    description: "深紫夜空、粉紫星尘与流星蓝尾光。",
    colors: ["#090617", "#B57CFF", "#FF6FB1", "#7DD3FC"],
  },
] as const;

export type ThemeId = typeof themes[number]["id"];

export const defaultThemeId: ThemeId = themes[0].id;

/**
 * 毛玻璃通透度属于主题自带属性，而非独立用户设置：每套主题
 * 均成套提供专属背景、动效、粒子、毛玻璃与高亮配色。
 */
export const themeGlassProfile = "balanced" as const;

export function themeName(id: ThemeId): string {
  return themes.find((theme) => theme.id === id)?.name ?? id;
}
