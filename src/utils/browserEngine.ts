export type ResolutionTarget = '1080p' | '4K';
export type GestureMode = 'auto_and_swipe' | 'double_tap' | 'split_wipe';
export type SearchEngineId = 'duckduckgo' | 'google' | 'bing';
export type FireStickNavStyle = 'dpad_focus' | 'remote_pointer';

export interface UpscalerSettings {
  enabled: boolean;
  autoEnhanceOnPlay: boolean;
  targetResolution: ResolutionTarget;
  targetFps: 60;
  gestureMode: GestureMode;
  sharpness: number; // 0 - 100
  detailRecovery: number; // 0 - 100
  denoise: number; // 0 - 100
  motionSmoothing: number; // 0 - 100
  hdrContrast: number; // 0 - 100
}

export interface AdBlockSettings {
  enabled: boolean;
  strictTabLock: boolean; // Only "+" button opens new tabs
  blockTrackers: boolean;
  blockCookieBanners: boolean;
}

export interface FireStickSettings {
  enabled: boolean;
  navStyle: FireStickNavStyle;
  overscanSafeMargin: boolean;
  pointerSpeed: number; // 1 - 10
}

export interface BrowserSettings {
  theme: 'dark' | 'light';
  searchEngine: SearchEngineId;
  showBookmarksBar: boolean;
  upscaler: UpscalerSettings;
  adBlock: AdBlockSettings;
  fireStick: FireStickSettings;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  isLoading: boolean;
}

export type NewTabTrigger = 'plus_button' | 'menu_new_tab' | 'settings_action' | 'script_popup' | 'target_blank';

export interface TabOpenDecision {
  allowed: boolean;
  reason: string;
  redirectInCurrentTab: boolean;
}

export const DEFAULT_SETTINGS: BrowserSettings = {
  theme: 'dark',
  searchEngine: 'duckduckgo',
  showBookmarksBar: true,
  upscaler: {
    enabled: true,
    autoEnhanceOnPlay: true,
    targetResolution: '4K',
    targetFps: 60,
    gestureMode: 'auto_and_swipe',
    sharpness: 82,
    detailRecovery: 76,
    denoise: 45,
    motionSmoothing: 88,
    hdrContrast: 64,
  },
  adBlock: {
    enabled: true,
    strictTabLock: true,
    blockTrackers: true,
    blockCookieBanners: true,
  },
  fireStick: {
    enabled: false,
    navStyle: 'dpad_focus',
    overscanSafeMargin: true,
    pointerSpeed: 6,
  },
};

export const AD_DOMAIN_PATTERNS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adnxs.com',
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'criteo.com',
  'taboola.com',
  'outbrain.com',
  'amazon-adsystem.com',
  'pubmatic.com',
  'rubiconproject.com',
  'scorecardresearch.com',
  'adsterra.com',
  'exoclick.com',
];

export function isAdOrTrackerUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return AD_DOMAIN_PATTERNS.some((domain) => lower.includes(domain));
}

export function normalizeAddressInput(rawInput: string, searchEngine: SearchEngineId = 'duckduckgo'): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return 'chrome://newtab';

  if (trimmed.startsWith('chrome://')) {
    return trimmed.toLowerCase();
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  // Domain-like detection: contains dot, no spaces, and valid host characters
  const looksLikeDomain = /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(trimmed) || trimmed.startsWith('localhost:');
  if (looksLikeDomain) {
    return `https://${trimmed}`;
  }

  const encoded = encodeURIComponent(trimmed);
  switch (searchEngine) {
    case 'google':
      return `https://www.google.com/search?q=${encoded}`;
    case 'bing':
      return `https://www.bing.com/search?q=${encoded}`;
    case 'duckduckgo':
    default:
      return `https://html.duckduckgo.com/html/?q=${encoded}`;
  }
}

export function getDisplayTitleForUrl(url: string): string {
  if (url === 'chrome://newtab') return 'New Tab';
  if (url === 'chrome://settings') return 'Settings';
  if (url.startsWith('chrome://cinema')) return 'HD Cinema Theater';
  if (url === 'chrome://ad-test') return 'Ad & Popup Shield Test';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}

export function evaluateNewTabRequest(
  trigger: NewTabTrigger,
  strictTabLock: boolean,
  targetUrl?: string
): TabOpenDecision {
  // User explicitly clicked "+" or Chrome menu "New tab" or opened Settings
  if (trigger === 'plus_button' || trigger === 'menu_new_tab' || trigger === 'settings_action') {
    return {
      allowed: true,
      reason: 'User initiated',
      redirectInCurrentTab: false,
    };
  }

  // If the target URL itself is an ad/tracker/popup domain, block completely
  if (targetUrl && isAdOrTrackerUrl(targetUrl)) {
    return {
      allowed: false,
      reason: `Blocked ad/popup redirect to ${targetUrl}`,
      redirectInCurrentTab: false,
    };
  }

  // Strict "+" Only New Tab Lock blocks target="_blank" and window.open()
  if (strictTabLock) {
    return {
      allowed: false,
      reason: trigger === 'script_popup'
        ? 'Blocked unauthorized script popup window'
        : 'New tab prevented by "+"-only tab lock (opened in current tab instead)',
      redirectInCurrentTab: trigger === 'target_blank',
    };
  }

  return {
    allowed: true,
    reason: 'Tab lock disabled',
    redirectInCurrentTab: false,
  };
}

export function navigateTabHistory(tab: BrowserTab, nextUrl: string): BrowserTab {
  if (tab.url === nextUrl) return tab;
  const sliced = tab.history.slice(0, tab.historyIndex + 1);
  const updatedHistory = [...sliced, nextUrl];
  return {
    ...tab,
    url: nextUrl,
    title: getDisplayTitleForUrl(nextUrl),
    history: updatedHistory,
    historyIndex: updatedHistory.length - 1,
    isLoading: nextUrl.startsWith('http'),
  };
}

export function goBackInTab(tab: BrowserTab): BrowserTab {
  if (tab.historyIndex <= 0) return tab;
  const newIndex = tab.historyIndex - 1;
  const url = tab.history[newIndex];
  return {
    ...tab,
    url,
    title: getDisplayTitleForUrl(url),
    historyIndex: newIndex,
    isLoading: url.startsWith('http'),
  };
}

export function goForwardInTab(tab: BrowserTab): BrowserTab {
  if (tab.historyIndex >= tab.history.length - 1) return tab;
  const newIndex = tab.historyIndex + 1;
  const url = tab.history[newIndex];
  return {
    ...tab,
    url,
    title: getDisplayTitleForUrl(url),
    historyIndex: newIndex,
    isLoading: url.startsWith('http'),
  };
}

export interface ShaderUniforms {
  sharpnessAmount: number;
  detailAmount: number;
  denoiseAmount: number;
  contrastBoost: number;
  saturationBoost: number;
  scaleFactor: number;
  targetWidth: number;
  targetHeight: number;
}

export function computeUpscalerUniforms(settings: UpscalerSettings): ShaderUniforms {
  if (!settings.enabled) {
    return {
      sharpnessAmount: 0,
      detailAmount: 0,
      denoiseAmount: 0,
      contrastBoost: 1,
      saturationBoost: 1,
      scaleFactor: 1,
      targetWidth: 854,
      targetHeight: 480,
    };
  }

  const is4K = settings.targetResolution === '4K';
  const resolutionBoost = is4K ? 1.22 : 1.0;

  return {
    sharpnessAmount: (settings.sharpness / 100) * 1.45 * resolutionBoost,
    detailAmount: (settings.detailRecovery / 100) * 0.9 * resolutionBoost,
    denoiseAmount: (settings.denoise / 100) * 0.65,
    contrastBoost: 1 + (settings.hdrContrast / 100) * 0.18,
    saturationBoost: 1 + (settings.hdrContrast / 100) * 0.2,
    scaleFactor: is4K ? 4 : 2,
    targetWidth: is4K ? 3840 : 1920,
    targetHeight: is4K ? 2160 : 1080,
  };
}

export function cycleUpscalerGesture(current: UpscalerSettings): UpscalerSettings {
  if (!current.enabled) {
    return { ...current, enabled: true, targetResolution: '1080p' };
  }
  if (current.targetResolution === '1080p') {
    return { ...current, enabled: true, targetResolution: '4K' };
  }
  return { ...current, enabled: false };
}

export interface FocusRect {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export type RemoteDirection = 'up' | 'down' | 'left' | 'right';

export function findSpatialNextIndex(
  current: FocusRect | null,
  candidates: FocusRect[],
  direction: RemoteDirection
): number | null {
  if (candidates.length === 0) return null;
  if (!current) return candidates[0].index;

  const cx = current.left + current.width / 2;
  const cy = current.top + current.height / 2;

  let bestIndex: number | null = null;
  let bestScore = Infinity;

  for (const item of candidates) {
    if (item.index === current.index) continue;
    const ix = item.left + item.width / 2;
    const iy = item.top + item.height / 2;
    const dx = ix - cx;
    const dy = iy - cy;

    let inDirection = false;
    let primaryDist = 0;
    let crossDist = 0;

    switch (direction) {
      case 'up':
        inDirection = dy < -4;
        primaryDist = -dy;
        crossDist = Math.abs(dx);
        break;
      case 'down':
        inDirection = dy > 4;
        primaryDist = dy;
        crossDist = Math.abs(dx);
        break;
      case 'left':
        inDirection = dx < -4;
        primaryDist = -dx;
        crossDist = Math.abs(dy);
        break;
      case 'right':
        inDirection = dx > 4;
        primaryDist = dx;
        crossDist = Math.abs(dy);
        break;
    }

    if (!inDirection) continue;
    const score = primaryDist + crossDist * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestIndex = item.index;
    }
  }

  return bestIndex;
}

