import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { installMocks } from './mocks.mjs';

// 强调色 Claude（大小姐）：奶油纸色 + 陶土橙。这套颜色同时覆盖 Shadow DOM（首页 / 接管页）
// 和换皮页写在 html 上的原生 B 站变量，这里两种页面都打开验证，并确认切回经典色不会留下暖底。
const extension = resolve(process.env.SMOKE_EXT || 'dist');
const out = resolve(process.env.SMOKE_OUT || 'tests/artifacts/claude-theme');
mkdirSync(out, { recursive: true });
const results = [], errors = [];
const CLAUDE = {
  light: { canvas: '#f6efe4', surface: '#fffbf4', ink: '#38291f', accent: '#b9582f', accentText: '#98401f', mCanvas: 'rgb(246, 239, 228)' },
  dark: { canvas: '#1a1310', surface: '#251c17', ink: '#f5ebe1', accent: '#b9582f', accentText: '#f2a98b', mCanvas: 'rgb(26, 19, 16)' },
};
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'margin-claude-')), {
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }),
  headless: true, viewport: { width: 1440, height: 900 },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
try {
  await installMocks(context);
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const seed = (patch) => worker.evaluate(async (patch) => {
    const key = 'margin:settings';
    const current = (await chrome.storage.local.get(key))[key] || {};
    await chrome.storage.local.set({ [key]: { ...current, intro: false, weather: false, footprint: false, bg: { mode: 'off' }, ...patch } });
  }, patch);

  const homeProbe = () => page.evaluate(() => {
    const root = document.querySelector('#margin-root');
    const app = root?.shadowRoot?.querySelector('.app.home');
    if (!app) return null;
    const cs = getComputedStyle(app);
    const upload = app.querySelector('.upload');
    const uploadStyle = upload ? getComputedStyle(upload) : null;
    const de = document.documentElement;
    return {
      accent: app.dataset.accent, theme: app.dataset.theme,
      canvas: cs.getPropertyValue('--canvas').trim(), surface: cs.getPropertyValue('--surface').trim(),
      ink: cs.getPropertyValue('--ink').trim(), accentText: cs.getPropertyValue('--accent-text').trim(),
      upload: uploadStyle && { bg: uploadStyle.backgroundColor, fg: uploadStyle.color, image: uploadStyle.backgroundImage },
      html: {
        accent: de.dataset.marginAccent || null,
        primary: de.style.getPropertyValue('--margin-primary'),
        accentLight: de.style.getPropertyValue('--margin-accent-light'),
        accentDark: de.style.getPropertyValue('--margin-accent-dark'),
      },
    };
  });

  // ── 首页 / 接管页：Shadow DOM 里的整套暖色表面 ──
  await seed({ accent: 'claude', theme: 'light' });
  await page.goto('https://www.bilibili.com/');
  await page.locator('#margin-root .app.home').waitFor();
  await page.waitForFunction(() => document.querySelector('#margin-root').shadowRoot.querySelector('.app.home').dataset.accent === 'claude');
  await page.locator('#margin-root .card:not(.sk)').first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800); // 等卡片错峰淡入结束再截图
  const light = await homeProbe();
  results.push({ page: 'home', theme: 'light', ...light });
  assert.equal(light.accent, 'claude');
  assert.equal(light.theme, 'light');
  assert.equal(light.canvas, CLAUDE.light.canvas, 'claude light canvas');
  assert.equal(light.surface, CLAUDE.light.surface, 'claude light surface');
  assert.equal(light.ink, CLAUDE.light.ink, 'claude light ink');
  assert.equal(light.accentText, CLAUDE.light.accentText, 'claude light accent text');
  assert.deepEqual(light.upload && { bg: light.upload.bg, fg: light.upload.fg }, { bg: 'rgb(185, 88, 47)', fg: 'rgb(255, 255, 255)' }, 'upload button uses terracotta with white label');
  assert.match(light.upload.image, /rgba?\(255, 236, 214/, 'claude buttons keep the champagne sheen');
  assert.equal(light.html.accent, 'claude', 'html carries the accent hook');
  assert.equal(light.html.primary, CLAUDE.light.accent);
  assert.equal(light.html.accentLight, CLAUDE.light.accentText);
  assert.equal(light.html.accentDark, CLAUDE.dark.accentText);
  await page.screenshot({ path: join(out, 'home-light.png'), fullPage: false });

  await seed({ theme: 'dark' });
  await page.waitForFunction(() => document.querySelector('#margin-root').shadowRoot.querySelector('.app.home').dataset.theme === 'dark');
  await page.waitForTimeout(900);
  const dark = await homeProbe();
  results.push({ page: 'home', theme: 'dark', ...dark });
  assert.equal(dark.canvas, CLAUDE.dark.canvas, 'claude dark canvas');
  assert.equal(dark.surface, CLAUDE.dark.surface, 'claude dark surface');
  assert.equal(dark.ink, CLAUDE.dark.ink, 'claude dark ink');
  assert.equal(dark.accentText, CLAUDE.dark.accentText, 'claude dark accent text');
  assert.equal(dark.upload.bg, 'rgb(185, 88, 47)', 'primary stays terracotta in the dark');
  await page.screenshot({ path: join(out, 'home-dark.png'), fullPage: false });

  // ── 换皮页：html 上的原生 B 站变量也要跟着暖起来 ──
  const skinProbe = () => page.evaluate(() => {
    const de = document.documentElement, cs = getComputedStyle(de);
    const app = document.querySelector('#margin-watch-top')?.shadowRoot?.querySelector('.app');
    return {
      skin: de.classList.contains('margin-skin'), accent: de.dataset.marginAccent || null, theme: de.dataset.marginTheme || null,
      mCanvas: cs.getPropertyValue('--m-canvas').trim(), mSurface: cs.getPropertyValue('--m-surface').trim(),
      bg1: cs.getPropertyValue('--bg1').trim(), text1: cs.getPropertyValue('--text1').trim(),
      link: cs.getPropertyValue('--text_link').trim(), body: getComputedStyle(document.body).backgroundColor,
      appAccent: app?.dataset.accent ?? null,
    };
  });
  for (const theme of ['light', 'dark']) {
    await seed({ theme });
    const target = theme === 'light' ? 'https://www.bilibili.com/video/BV1mdxN68E7F/' : 'https://search.bilibili.com/all?keyword=claude';
    await page.goto(target);
    await page.locator('#margin-watch-top .app').waitFor();
    await page.waitForFunction(theme => document.documentElement.dataset.marginTheme === theme, theme);
    const probe = await skinProbe();
    results.push({ page: theme === 'light' ? 'watch' : 'search', theme, ...probe });
    assert.equal(probe.skin, true);
    assert.equal(probe.accent, 'claude');
    assert.equal(probe.theme, theme);
    assert.equal(probe.appAccent, 'claude');
    assert.equal(probe.mCanvas, CLAUDE[theme].canvas, `skinned ${theme} --m-canvas`);
    assert.equal(probe.mSurface, CLAUDE[theme].surface, `skinned ${theme} --m-surface`);
    assert.equal(probe.bg1, CLAUDE[theme].surface, `skinned ${theme} native --bg1`);
    assert.equal(probe.text1, CLAUDE[theme].ink, `skinned ${theme} native --text1`);
    assert.equal(probe.link, CLAUDE[theme].accentText, `skinned ${theme} native link accent`);
    assert.equal(probe.body, CLAUDE[theme].mCanvas, `skinned ${theme} body backdrop`);
    await page.screenshot({ path: join(out, `${theme === 'light' ? 'watch' : 'search'}-${theme}.png`), fullPage: false });
  }

  // ── 设置面板：Claude 是第五个强调色，点了立即落盘；切回经典色时暖底必须撤干净 ──
  await seed({ theme: 'light' });
  await page.goto('https://www.bilibili.com/video/BV1mdxN68E7F/');
  await page.locator('#margin-watch-top .app').waitFor();
  await page.locator('#margin-watch-top .top [aria-label="设置"]').click();
  const dialog = page.locator('#margin-watch-top .sheet.stg');
  await dialog.waitFor();
  await dialog.locator('.stg-nav button', { hasText: '外观' }).first().click();
  const accentSeg = dialog.locator('.stg-main .seg:has(.seg-opt[data-v="claude"])');
  const claudeOption = accentSeg.locator('.seg-opt[data-v="claude"]');
  await claudeOption.waitFor();
  assert.equal((await claudeOption.textContent()).trim(), 'Claude');
  assert.equal(await claudeOption.getAttribute('aria-checked'), 'true', 'claude is the selected accent');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'settings-accent.png'), fullPage: false });

  await accentSeg.locator('.seg-opt[data-v="classic"]').click();
  await page.waitForFunction(() => document.documentElement.dataset.marginAccent === 'classic');
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--m-canvas').trim() === '#f5f4f1');
  const restored = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return { canvas: cs.getPropertyValue('--m-canvas').trim(), primary: document.documentElement.style.getPropertyValue('--margin-primary') };
  });
  results.push({ page: 'settings', theme: 'light', restored });
  assert.deepEqual(restored, { canvas: '#f5f4f1', primary: '' }, 'classic removes the warm palette and accent');

  await accentSeg.locator('.seg-opt[data-v="claude"]').click();
  await page.waitForFunction(() => document.documentElement.dataset.marginAccent === 'claude');
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--m-canvas').trim() === '#f6efe4');
  const saved = await worker.evaluate(async () => (await chrome.storage.local.get('margin:settings'))['margin:settings'].accent);
  results.push({ page: 'settings', theme: 'light', saved });
  assert.equal(saved, 'claude', 'accent persists through the settings panel');
  await dialog.locator('.sheet-x').click();
  assert.deepEqual(errors, []);
  console.log('PASS Claude ojou-sama accent: warm surfaces, native watch/search variables, live switching and persistence');
} finally {
  writeFileSync(join(out, 'results.json'), JSON.stringify({ results, errors }, null, 2));
  await context.close();
}
