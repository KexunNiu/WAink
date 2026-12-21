// WAink 主题：配色取自 app 图标（蓝 → 紫 → 粉），见 DESIGN.md 第 5 节

export const Colors = {
  background: '#12102A',
  card: '#1D1A3D',
  cardBorder: '#37326A',
  text: '#F7F5FF',
  textMuted: '#A5A0CC',

  /** 主色：图标右侧的洋红 */
  primary: '#E0409A',
  /** 辅色：图标左上的天蓝 */
  sky: '#4BBDE4',
  /** 图标左下的淡紫 */
  lavender: '#AE92F9',
  // 扫车光效用的浅色版本
  glowPink: '#FF9BC8',
  glowLilac: '#C4AEFF',
  glowCyan: '#8DDDF5',
  warning: '#FFC53D',
  danger: '#FF5C6E',
} as const;

/** 图标的渐变，从左上到右下 */
export const IconGradient = ['#29A5C8', '#6F7FE0', '#C753A3', '#FA5A92'] as const;

export const Rarity = {
  common: { label: '普通', color: '#A9A6C0' },
  uncommon: { label: '少见', color: '#4BBDE4' },
  rare: { label: '稀有', color: '#6C86FF' },
  epic: { label: '史诗', color: '#B884FF' },
  legendary: { label: '传说', color: '#FF5F96' },
} as const;

export type RarityId = keyof typeof Rarity;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 6,
  md: 12,
  lg: 20,
  pill: 999,
} as const;

// 字段名统一全大写 + 加字距，营造游戏 HUD 感
export const Type = {
  title: { fontSize: 28, fontWeight: '900', letterSpacing: 2, color: Colors.text },
  heading: { fontSize: 18, fontWeight: '800', letterSpacing: 1.5, color: Colors.text },
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: Colors.textMuted,
  },
  body: { fontSize: 15, color: Colors.text },
  mono: { fontSize: 15, fontFamily: 'monospace', color: Colors.text },
} as const;
