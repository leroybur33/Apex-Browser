import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAddressInput,
  evaluateNewTabRequest,
  navigateTabHistory,
  goBackInTab,
  goForwardInTab,
  computeUpscalerUniforms,
  cycleUpscalerGesture,
  isAdOrTrackerUrl,
  findSpatialNextIndex,
  DEFAULT_SETTINGS,
  type BrowserTab,
} from './browserEngine';

test('normalizeAddressInput handles chrome URLs, domains, and search queries', () => {
  assert.equal(normalizeAddressInput(''), 'chrome://newtab');
  assert.equal(normalizeAddressInput('chrome://settings'), 'chrome://settings');
  assert.equal(normalizeAddressInput('wikipedia.org'), 'https://wikipedia.org');
  assert.equal(normalizeAddressInput('https://archive.org/details/movies'), 'https://archive.org/details/movies');
  assert.equal(
    normalizeAddressInput('best sci fi movies', 'duckduckgo'),
    'https://html.duckduckgo.com/html/?q=best%20sci%20fi%20movies'
  );
  assert.equal(
    normalizeAddressInput('4k nature documentary', 'google'),
    'https://www.google.com/search?q=4k%20nature%20documentary'
  );
});

test('evaluateNewTabRequest strictly blocks popups and unauthorized new tabs unless plus button used', () => {
  const plusDecision = evaluateNewTabRequest('plus_button', true);
  assert.equal(plusDecision.allowed, true);

  const popupDecision = evaluateNewTabRequest('script_popup', true, 'https://random-ad-site.com');
  assert.equal(popupDecision.allowed, false);
  assert.equal(popupDecision.redirectInCurrentTab, false);

  const blankAdDecision = evaluateNewTabRequest('target_blank', true, 'https://ads.doubleclick.net/click');
  assert.equal(blankAdDecision.allowed, false);
  assert.equal(blankAdDecision.redirectInCurrentTab, false);

  const blankLegitDecision = evaluateNewTabRequest('target_blank', true, 'https://en.wikipedia.org/wiki/Film');
  assert.equal(blankLegitDecision.allowed, false);
  assert.equal(blankLegitDecision.redirectInCurrentTab, true);
});

test('isAdOrTrackerUrl detects known ad/tracker networks', () => {
  assert.equal(isAdOrTrackerUrl('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'), true);
  assert.equal(isAdOrTrackerUrl('https://popads.net/loader.js'), true);
  assert.equal(isAdOrTrackerUrl('https://en.wikipedia.org/wiki/Main_Page'), false);
});

test('tab history navigation supports back and forward accurately', () => {
  let tab: BrowserTab = {
    id: 't1',
    title: 'New Tab',
    url: 'chrome://newtab',
    history: ['chrome://newtab'],
    historyIndex: 0,
    isLoading: false,
  };

  tab = navigateTabHistory(tab, 'https://example.com');
  tab = navigateTabHistory(tab, 'https://en.wikipedia.org');
  assert.equal(tab.historyIndex, 2);
  assert.equal(tab.url, 'https://en.wikipedia.org');

  tab = goBackInTab(tab);
  assert.equal(tab.url, 'https://example.com');
  assert.equal(tab.historyIndex, 1);

  tab = goForwardInTab(tab);
  assert.equal(tab.url, 'https://en.wikipedia.org');
  assert.equal(tab.historyIndex, 2);
});

test('computeUpscalerUniforms calculates 1080p and 4K 60fps enhancement parameters', () => {
  const fourK = computeUpscalerUniforms(DEFAULT_SETTINGS.upscaler);
  assert.equal(fourK.targetWidth, 3840);
  assert.equal(fourK.targetHeight, 2160);
  assert.ok(fourK.sharpnessAmount > 1.0);

  const hd1080 = computeUpscalerUniforms({
    ...DEFAULT_SETTINGS.upscaler,
    targetResolution: '1080p',
  });
  assert.equal(hd1080.targetWidth, 1920);
  assert.equal(hd1080.targetHeight, 1080);
  assert.ok(fourK.sharpnessAmount > hd1080.sharpnessAmount);

  const disabled = computeUpscalerUniforms({ ...DEFAULT_SETTINGS.upscaler, enabled: false });
  assert.equal(disabled.sharpnessAmount, 0);
  assert.equal(disabled.contrastBoost, 1);
});

test('cycleUpscalerGesture transitions cleanly between 1080p, 4K, and Off', () => {
  const start = { ...DEFAULT_SETTINGS.upscaler, enabled: false, targetResolution: '1080p' as const };
  const step1 = cycleUpscalerGesture(start);
  assert.equal(step1.enabled, true);
  assert.equal(step1.targetResolution, '1080p');

  const step2 = cycleUpscalerGesture(step1);
  assert.equal(step2.enabled, true);
  assert.equal(step2.targetResolution, '4K');

  const step3 = cycleUpscalerGesture(step2);
  assert.equal(step3.enabled, false);
});

test('findSpatialNextIndex navigates cleanly via Fire Stick D-Pad directions', () => {
  const rects = [
    { index: 0, left: 20, top: 20, width: 100, height: 40 },
    { index: 1, left: 160, top: 20, width: 100, height: 40 },
    { index: 2, left: 20, top: 120, width: 100, height: 40 },
  ];

  assert.equal(findSpatialNextIndex(rects[0], rects, 'right'), 1);
  assert.equal(findSpatialNextIndex(rects[0], rects, 'down'), 2);
  assert.equal(findSpatialNextIndex(rects[2], rects, 'up'), 0);
  assert.equal(findSpatialNextIndex(rects[1], rects, 'left'), 0);
});

