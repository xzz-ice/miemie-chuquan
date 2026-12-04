import { Color } from 'cc';

/** 设计基准：750 × 1334（竖屏） */
export const DESIGN_WIDTH = 750;
export const DESIGN_HEIGHT = 1334;

/** 低饱和绿 + 暖黄，色值与设计稿 P01–P06 对齐 */
export const PALETTE = {
  cream: '#F7F3E2',
  creamTop: '#FAF6E6',
  creamBottom: '#F2EEDC',
  panel: '#FFFCF2',
  panelSoft: '#F4F1E0',
  panelMuted: '#EFEDE0',
  line: '#E3DDC6',
  lineSoft: '#EDE7D2',
  brown: '#4A3D2A',
  brownSoft: '#8B7C63',
  brownLight: '#A99B84',
  green: '#5F8B62',
  greenDark: '#4C7350',
  greenLight: '#7FA37E',
  greenSoft: '#E4EBD4',
  greenSoftDeep: '#D6E3C6',
  hillBack: '#B9D0AC',
  hillFront: '#A2C094',
  gold: '#D6A33A',
  goldSoft: '#F0DFB6',
  shadow: '#6B5334',
  white: '#FFFFFF',
  danger: '#B4685A',
};

/** #RRGGBB → Color，可选透明度 */
export function col(hex: string, alpha = 255): Color {
  const s = hex.replace('#', '');
  const r = parseInt(s.slice(0, 2), 16);
  const g = parseInt(s.slice(2, 4), 16);
  const b = parseInt(s.slice(4, 6), 16);
  return new Color(r, g, b, alpha);
}

export const FONT_FAMILY = 'PingFang SC';
