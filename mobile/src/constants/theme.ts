import { StyleSheet } from 'react-native';

export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  accent: string;
  accentBlue: string;
  accentForeground: string;
  accentSoft: string;
  background: string;
  border: string;
  categoryQuestion: string;
  chrome: string;
  danger: string;
  rankBronze: string;
  rankSilver: string;
  statElite: string;
  statGreat: string;
  statHigh: string;
  surface: string;
  surfaceRaised: string;
  text: string;
  textMuted: string;
  textSecondary: string;
  warning: string;
}

export const darkColors: ThemeColors = {
  background: '#15171A',
  chrome: '#1B1E22',
  surface: '#22262B',
  surfaceRaised: '#292E34',
  border: '#373D45',
  categoryQuestion: '#C99B8D',
  text: '#F3F5F7',
  textSecondary: '#B4BAC2',
  textMuted: '#8B929C',
  accent: '#62E58B',
  accentSoft: '#173623',
  accentBlue: '#78A7FF',
  accentForeground: '#07120B',
  warning: '#F4C64E',
  danger: '#FF7373',
  rankBronze: '#D79B69',
  rankSilver: '#C8D0D9',
  statElite: '#FF6B57',
  statGreat: '#FF9E45',
  statHigh: '#F6C85F',
};

export const lightColors: ThemeColors = {
  background: '#EEF1F4',
  chrome: '#FAFBFC',
  surface: '#FEFEFE',
  surfaceRaised: '#E5E9ED',
  border: '#CDD3DA',
  categoryQuestion: '#8A584C',
  text: '#171A1E',
  textSecondary: '#4B5561',
  textMuted: '#737E8A',
  accent: '#0F8743',
  accentSoft: '#DDF5E6',
  accentBlue: '#2774D8',
  accentForeground: '#F8FFF9',
  warning: '#9E6900',
  danger: '#C93C45',
  rankBronze: '#9B5D2D',
  rankSilver: '#63707D',
  statElite: '#C83D31',
  statGreat: '#B85600',
  statHigh: '#8B6200',
};

export const colors: ThemeColors = { ...darkColors };

interface ColorBinding {
  dark: string;
  light: string;
  property: string;
  styleName: string;
}

interface RegisteredStyleSheet {
  bindings: ColorBinding[];
  styles: Record<string, Record<string, unknown>>;
}

const extraThemePairs: readonly (readonly [string, string])[] = [
  ['#87878C', '#68727D'],
  ['#C0C2C4', '#DDE2E7'],
  ['#4C4D58', '#B7BEC6'],
  ['#101522', '#F7F8FA'],
  ['#151A2A', '#EEF2F6'],
  ['#252C42', '#D2D8DF'],
  ['#1A2030', '#F4F6F8'],
  ['#29293A', '#E6EAF0'],
  ['#343449', '#CBD2DA'],
  ['#1B2031', '#F1F4F7'],
  ['#2A3147', '#CDD4DC'],
  ['#1C1C2D', '#F4F6F8'],
  ['#2A2A3C', '#CDD4DC'],
  ['rgba(24, 28, 33, 0.82)', 'rgba(255,255,255,0.94)'],
  ['rgba(255,255,255,0.09)', '#D7DDE3'],
  ['rgba(255,255,255,0.08)', 'rgba(23,26,30,0.10)'],
  ['rgba(47, 53, 60, 0.9)', '#E4E9EE'],
  ['rgba(8, 12, 17, 0.72)', 'rgba(238,241,244,0.78)'],
  ['rgba(14,17,20,0.38)', 'rgba(255,255,255,0.72)'],
  ['rgba(10, 13, 18, 0.76)', 'rgba(250,251,252,0.94)'],
  ['rgba(11, 16, 20, 0.12)', 'rgba(232,236,240,0.42)'],
];

const colorPairs = [
  ...Object.keys(darkColors).map((key) => {
    const colorKey = key as keyof ThemeColors;
    return [darkColors[colorKey], lightColors[colorKey]] as const;
  }),
  ...extraThemePairs,
];
const registeredSheets = new Set<RegisteredStyleSheet>();
let activeMode: ThemeMode = 'dark';

// Existing screens define their StyleSheets once at module load. Keeping the
// semantic color bindings here lets a theme change repaint every registered
// sheet while preserving one shared layout definition per screen.

function findColorPair(value: string) {
  const normalized = value.toLowerCase();
  const activeIndex = activeMode === 'light' ? 1 : 0;
  return colorPairs.find((pair) => pair[activeIndex].toLowerCase() === normalized);
}

function registerStyleSheet<S extends Record<string, Record<string, unknown>>>(source: S): S {
  const styles = {} as S;
  const bindings: ColorBinding[] = [];

  Object.entries(source).forEach(([styleName, sourceStyle]) => {
    const style = { ...sourceStyle };
    Object.entries(style).forEach(([property, value]) => {
      if (typeof value !== 'string') return;
      const pair = findColorPair(value);
      if (!pair) return;
      bindings.push({ dark: pair[0], light: pair[1], property, styleName });
      style[property] = activeMode === 'light' ? pair[1] : pair[0];
    });
    styles[styleName as keyof S] = style as S[keyof S];
  });

  registeredSheets.add({ bindings, styles });
  return styles;
}

const styleSheetWithMutableCreate = StyleSheet as unknown as {
  create: <S extends Record<string, Record<string, unknown>>>(styles: S) => S;
  __fimobookThemePatched?: boolean;
};

if (!styleSheetWithMutableCreate.__fimobookThemePatched) {
  styleSheetWithMutableCreate.create = registerStyleSheet;
  styleSheetWithMutableCreate.__fimobookThemePatched = true;
}

export function applyThemeMode(mode: ThemeMode) {
  activeMode = mode;
  Object.assign(colors, mode === 'light' ? lightColors : darkColors);
  registeredSheets.forEach(({ bindings, styles }) => {
    const changes = new Map<string, Record<string, unknown>>();
    bindings.forEach((binding) => {
      const style = changes.get(binding.styleName) ?? { ...styles[binding.styleName] };
      style[binding.property] = mode === 'light' ? binding.light : binding.dark;
      changes.set(binding.styleName, style);
    });
    changes.forEach((style, styleName) => {
      styles[styleName] = style;
    });
  });
}

export function getActiveThemeMode() {
  return activeMode;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radii = {
  sm: 2,
  md: 4,
  lg: 6,
  pill: 999,
} as const;
