import { describe, expect, it } from 'vitest';
import { ACCENT_IDS, DEFAULTS, isAccent, sanitizeSettings } from '../../src/shared/settings';
import { accentBackdrop } from '../../src/content/appearance';

describe('accent themes', () => {
  it('keeps Claude in saved settings and falls back to classic for unknown accents', () => {
    expect(ACCENT_IDS).toEqual(['classic', 'blue', 'pink', 'claude', 'wallpaper']);
    expect(isAccent('claude')).toBe(true);
    expect(isAccent('noir')).toBe(false);
    expect(sanitizeSettings({ accent: 'claude' })?.accent).toBe('claude');
    expect(sanitizeSettings({ accent: 'noir' })?.accent).toBe('classic');
    expect(DEFAULTS.accent).toBe('classic');
  });

  it('uses the warm Claude backdrops on takeover pages', () => {
    expect(accentBackdrop('claude', 'light')).toBe('#f6efe4');
    expect(accentBackdrop('claude', 'dark')).toBe('#1a1310');
    expect(accentBackdrop('classic', 'light')).toBe('#f5f4f1');
    expect(accentBackdrop('classic', 'dark')).toBe('#111');
  });
});
