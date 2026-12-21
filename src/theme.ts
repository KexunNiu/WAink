// WAink 主题：Vice City 霓虹风（见 DESIGN.md 第 5 节）

export const Colors = {
  background: '#0B0B10',
  card: '#15151D',
  cardBorder: '#26263A',
  text: '#F4F4F8',
  textMuted: '#8A8AA0',

  neonPink: '#FF2E88',
  sunsetOrange: '#FF8A3D',
  teal: '#2EE6D6',
  scanGreen: '#3DFF8A',
  // 扫车光效用的淡霓虹色
  glowPink: '#FF9BD8',
  glowLilac: '#B9A4FF',
  glowCyan: '#8DF3FF',
  warning: '#FFC53D',
  danger: '#FF4D4D',
} as const;

export const Rarity = {
  common: { label: '普通', color: '#9AA0A6' },
  uncommon: { label: '少见', color: '#3DFF8A' },
  rare: { label: '稀有', color: '#3D8BFF' },
  epic: { label: '史诗', color: '#B03DFF' },
  legendary: { label: '传说', color: '#FFC53D' },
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
