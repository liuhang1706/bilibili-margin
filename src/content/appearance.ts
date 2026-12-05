import type { Accent, Settings } from '../shared/settings';
import { BG_WALLPAPER_ACCENT_KEY, isWallpaperAccent, pickAccentForeground, type WallpaperAccent } from '../shared/wallpaper';

/** 预设强调色：[主色, 亮色主题的强调文字, 暗色主题的强调文字] */
const ACCENT_COLORS: Partial<Record<Accent, readonly [string, string, string]>> = {
  blue: ['#007da8', '#006a91', '#60c7ed'],
  pink: ['#b92f64', '#a82858', '#ff98be'],
  // Claude 大小姐：陶土橙 + 奶油纸色。白字在主色上 4.67:1，强调文字在奶油画布上 ≥5.9:1。
  claude: ['#b9582f', '#98401f', '#f2a98b'],
};

/** 接管页 html 的底色（shell.ts 写在 documentElement 上）：Claude 用暖色，避免页面边缘露出冷灰。 */
export function accentBackdrop(accent: Accent, theme: 'light' | 'dark'): string {
  if (accent === 'claude') return theme === 'dark' ? '#1a1310' : '#f6efe4';
  return theme === 'dark' ? '#111' : '#f5f4f1';
}

let cachedWallpaperAccent: WallpaperAccent | null = null;
let lastSettings: Settings | null = null;
let lastActive = false;
let subscribed = false;

function ensureAccentSync(): void {
  if (subscribed) return;
  subscribed = true;
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get(BG_WALLPAPER_ACCENT_KEY).then((r) => {
      const val = r[BG_WALLPAPER_ACCENT_KEY];
      if (isWallpaperAccent(val)) {
        cachedWallpaperAccent = val;
        if (lastSettings?.accent === 'wallpaper') applyAppearance(lastSettings, lastActive);
      }
    }).catch(() => {});
    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area !== 'local' || !changes[BG_WALLPAPER_ACCENT_KEY]) return;
      const next = changes[BG_WALLPAPER_ACCENT_KEY].newValue;
      cachedWallpaperAccent = isWallpaperAccent(next) ? next : null;
      if (lastSettings?.accent === 'wallpaper') applyAppearance(lastSettings, lastActive);
    });
  }
  if (typeof addEventListener === 'function') {
    addEventListener('margin:wallpaper-accent', (e) => {
      const next = (e as CustomEvent<unknown>).detail;
      if (!isWallpaperAccent(next)) return;
      cachedWallpaperAccent = next;
      if (lastSettings?.accent === 'wallpaper') applyAppearance(lastSettings, lastActive);
    });
  }
}

export function setWallpaperAccentCache(colors: WallpaperAccent | null): void {
  cachedWallpaperAccent = colors;
}

/** 同一组颜色变量穿透各页 Shadow DOM；通知 / 错误仍使用语义色。 */
export function applyAppearance(s: Settings, active = s.enabled): void {
  ensureAccentSync();
  lastSettings = s;
  lastActive = active;
  const de = document.documentElement;
  if (active) {
    if (de.dataset.marginGlass !== s.glass) de.dataset.marginGlass = s.glass;
    if (de.dataset.marginGlassPreset !== s.glassPreset) de.dataset.marginGlassPreset = s.glassPreset;
  } else {
    de.removeAttribute('data-margin-glass');
    de.removeAttribute('data-margin-glass-preset');
  }
  const preset = active ? ACCENT_COLORS[s.accent] : undefined;
  const colors = preset ?? (active && s.accent === 'wallpaper' ? cachedWallpaperAccent : null);
  const primaryFg = colors ? (s.accent === 'wallpaper' ? pickAccentForeground(colors[0]) : '#fff') : null;
  const variables: [string, string | null | undefined][] = [
    ['--margin-primary', colors?.[0]], ['--margin-primary-fg', primaryFg],
    ['--margin-accent-light', colors?.[1]], ['--margin-accent-dark', colors?.[2]],
    ['--margin-btn-classic-a', active && s.accent === 'classic' ? '96%' : null],
  ];
  for (const [key, value] of variables) {
    if (value) { if (de.style.getPropertyValue(key) !== value) de.style.setProperty(key, value); }
    else de.style.removeProperty(key);
  }
  // 供 CSS 给 Claude 整套暖色表面（01-base.css / watch.css）；关掉重设计时一并撤掉
  const accentAttr = active ? s.accent : null;
  if (accentAttr && de.dataset.marginAccent !== accentAttr) de.dataset.marginAccent = accentAttr;
  if (!accentAttr && 'marginAccent' in de.dataset) delete de.dataset.marginAccent;
}
