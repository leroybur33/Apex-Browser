/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Lock,
  Globe,
  Star,
  Plus,
  X,
  Shield,
  Sparkles,
  MoreVertical,
  Settings,
  Tv,
  Film,
  ShieldAlert,
  MousePointer,
} from 'lucide-react';
import {
  BrowserSettings,
  BrowserTab,
  DEFAULT_SETTINGS,
  NewTabTrigger,
  RemoteDirection,
  computeUpscalerUniforms,
  cycleUpscalerGesture,
  evaluateNewTabRequest,
  findSpatialNextIndex,
  getDisplayTitleForUrl,
  goBackInTab,
  goForwardInTab,
  navigateTabHistory,
  normalizeAddressInput,
} from './utils/browserEngine';
import { ChromeNewTabPage } from './components/ChromeNewTabPage';
import { VideoUpscalePlayer } from './components/VideoUpscalePlayer';
import { AdTestSandbox } from './components/AdTestSandbox';
import { UnifiedSettingsPage, ShieldLogEntry } from './components/UnifiedSettingsPage';

interface BookmarkItem {
  title: string;
  url: string;
}

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { title: 'New Tab', url: 'chrome://newtab' },
  { title: 'HD Cinema', url: 'chrome://cinema' },
  { title: 'Ad & Tab Test', url: 'chrome://ad-test' },
  { title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/4K_resolution' },
  { title: 'Archive Movies', url: 'https://archive.org/details/movies' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com' },
];

const SETTINGS_STORAGE_KEY = 'apexchrome_settings_v1';

function loadInitialSettings(): BrowserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      upscaler: { ...DEFAULT_SETTINGS.upscaler, ...(parsed.upscaler || {}) },
      adBlock: { ...DEFAULT_SETTINGS.adBlock, ...(parsed.adBlock || {}) },
      fireStick: { ...DEFAULT_SETTINGS.fireStick, ...(parsed.fireStick || {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<BrowserSettings>(loadInitialSettings);
  const [tabs, setTabs] = useState<BrowserTab[]>([
    {
      id: 'tab-1',
      title: 'New Tab',
      url: 'chrome://newtab',
      history: ['chrome://newtab'],
      historyIndex: 0,
      isLoading: false,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-1');
  const [addressInput, setAddressInput] = useState<string>('');
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(DEFAULT_BOOKMARKS);

  // Shield counters & activity log
  const [blockedCount, setBlockedCount] = useState<number>(14);
  const [blockedTabCount, setBlockedTabCount] = useState<number>(0);
  const [shieldLogs, setShieldLogs] = useState<ShieldLogEntry[]>([]);

  // Chrome popovers & menus
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [shieldPopoverOpen, setShieldPopoverOpen] = useState<boolean>(false);
  const [upscalerPopoverOpen, setUpscalerPopoverOpen] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Fire TV Stick 4K Plus virtual pointer state
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number }>({ x: 640, y: 360 });

  const addressInputRef = useRef<HTMLInputElement>(null);
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  // Sync Tailwind dark mode class with settings.theme
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Sync omnibox text when switching tabs or navigating
  useEffect(() => {
    if (!activeTab) return;
    setAddressInput(activeTab.url === 'chrome://newtab' ? '' : activeTab.url);
  }, [activeTab?.id, activeTab?.url]);

  // Auto-clear transient status notice
  useEffect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => setStatusNotice(null), 2600);
    return () => clearTimeout(t);
  }, [statusNotice]);

  const recordShieldEvent = useCallback((domain: string, reason: string, isTabAttempt: boolean) => {
    const entry: ShieldLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      domain,
      reason,
      timestamp: new Date().toLocaleTimeString(),
    };
    setShieldLogs((prev) => [entry, ...prev.slice(0, 49)]);
    setBlockedCount((c) => c + 1);
    if (isTabAttempt) {
      setBlockedTabCount((c) => c + 1);
    }
  }, []);

  const navigateActiveTab = useCallback(
    (rawTarget: string) => {
      const normalized = normalizeAddressInput(rawTarget, settings.searchEngine);
      setTabs((prev) =>
        prev.map((tab) => (tab.id === activeTabId ? navigateTabHistory(tab, normalized) : tab))
      );
      setMenuOpen(false);
    },
    [activeTabId, settings.searchEngine]
  );

  // Strict "+"-Only New Tab Enforcement
  const handleNewTabRequest = useCallback(
    (trigger: NewTabTrigger, targetUrl = 'chrome://newtab') => {
      const decision = evaluateNewTabRequest(trigger, settings.adBlock.strictTabLock, targetUrl);

      if (!decision.allowed) {
        recordShieldEvent(targetUrl, decision.reason, true);
        setStatusNotice(decision.reason);
        if (decision.redirectInCurrentTab && targetUrl) {
          navigateActiveTab(targetUrl);
        }
        return;
      }

      // If Settings tab is already open and user requests Settings, focus it
      if (targetUrl === 'chrome://settings') {
        const existingSettings = tabs.find((t) => t.url === 'chrome://settings');
        if (existingSettings) {
          setActiveTabId(existingSettings.id);
          setMenuOpen(false);
          return;
        }
      }

      const id = `tab-${Date.now()}`;
      const nextTab: BrowserTab = {
        id,
        title: getDisplayTitleForUrl(targetUrl),
        url: targetUrl,
        history: [targetUrl],
        historyIndex: 0,
        isLoading: targetUrl.startsWith('http'),
      };
      setTabs((prev) => [...prev, nextTab]);
      setActiveTabId(id);
      setMenuOpen(false);
    },
    [settings.adBlock.strictTabLock, tabs, recordShieldEvent, navigateActiveTab]
  );

  const handleCloseTab = (e: React.MouseEvent, tabId: string) => {
    e.stopPropagation();
    if (tabs.length === 1) {
      // Chrome behavior: resetting last tab to New Tab
      setTabs([
        {
          id: 'tab-1',
          title: 'New Tab',
          url: 'chrome://newtab',
          history: ['chrome://newtab'],
          historyIndex: 0,
          isLoading: false,
        },
      ]);
      setActiveTabId('tab-1');
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const nextTabs = tabs.filter((t) => t.id !== tabId);
    setTabs(nextTabs);
    if (activeTabId === tabId) {
      const fallback = nextTabs[Math.max(0, idx - 1)] || nextTabs[0];
      setActiveTabId(fallback.id);
    }
  };

  const handleBack = useCallback(() => {
    setTabs((prev) => prev.map((t) => (t.id === activeTabId ? goBackInTab(t) : t)));
  }, [activeTabId]);

  const handleForward = useCallback(() => {
    setTabs((prev) => prev.map((t) => (t.id === activeTabId ? goForwardInTab(t) : t)));
  }, [activeTabId]);

  const handleReload = () => {
    if (!activeTab) return;
    if (activeTab.url.startsWith('http')) {
      setTabs((prev) => prev.map((t) => (t.id === activeTabId ? { ...t, isLoading: true } : t)));
    }
  };

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateActiveTab(addressInput || 'chrome://newtab');
    addressInputRef.current?.blur();
  };

  const isBookmarked = bookmarks.some((b) => b.url === activeTab.url);
  const toggleBookmark = () => {
    if (isBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.url));
    } else {
      setBookmarks((prev) => [...prev, { title: activeTab.title, url: activeTab.url }]);
    }
  };

  // Listen to postMessages from proxied external websites (links, blocked popups, video enhancement)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'APEX_POPUP_BLOCKED') {
        recordShieldEvent(String(data.url || 'popup'), 'Blocked script window.open() popup', true);
        setStatusNotice('Blocked unauthorized popup tab');
      } else if (data.type === 'APEX_TAB_HIJACK_PREVENTED') {
        recordShieldEvent(String(data.url || 'link'), 'Kept target="_blank" link in current tab', true);
      } else if (data.type === 'APEX_NAVIGATE' && typeof data.url === 'string') {
        navigateActiveTab(data.url);
      } else if (data.type === 'APEX_VIDEO_ENHANCED') {
        setStatusNotice(`Video auto-enhanced to ${data.resolution} · 60fps`);
      } else if (data.type === 'APEX_VIDEO_GESTURE') {
        setStatusNotice(
          data.active ? `Gesture: ${data.resolution} · 60fps` : 'Gesture: Original Quality'
        );
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [navigateActiveTab, recordShieldEvent]);

  // Fire TV Stick 4K Plus Remote D-Pad & Shortcut Handler
  useEffect(() => {
    if (!settings.fireStick.enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') &&
        (target as HTMLInputElement).type !== 'checkbox' &&
        (target as HTMLInputElement).type !== 'range';

      // Menu key ("m") toggles between Spatial Focus and Remote Pointer
      if ((e.key === 'm' || e.key === 'M' || e.key === 'ContextMenu') && !isTyping) {
        e.preventDefault();
        const nextStyle =
          settings.fireStick.navStyle === 'dpad_focus' ? 'remote_pointer' : 'dpad_focus';
        setSettings((prev) => ({
          ...prev,
          fireStick: { ...prev.fireStick, navStyle: nextStyle },
        }));
        setStatusNotice(
          nextStyle === 'remote_pointer' ? 'Fire Stick: Virtual Pointer Active' : 'Fire Stick: D-Pad Focus Active'
        );
        return;
      }

      // Enhance shortcut ("e" or MediaPlayPause)
      if ((e.key === 'e' || e.key === 'E') && !isTyping) {
        e.preventDefault();
        const nextUp = cycleUpscalerGesture(settings.upscaler);
        setSettings((prev) => ({ ...prev, upscaler: nextUp }));
        setStatusNotice(
          nextUp.enabled ? `Remote Enhance: ${nextUp.targetResolution} · 60fps` : 'Remote Enhance: Original'
        );
        return;
      }

      // Back button (Escape / Backspace when not typing)
      if ((e.key === 'Escape' || (e.key === 'Backspace' && !isTyping))) {
        e.preventDefault();
        if (menuOpen || shieldPopoverOpen || upscalerPopoverOpen) {
          setMenuOpen(false);
          setShieldPopoverOpen(false);
          setUpscalerPopoverOpen(false);
        } else {
          handleBack();
        }
        return;
      }

      if (isTyping && e.key !== 'Escape') return;

      const dirMap: Record<string, RemoteDirection> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      const dir = dirMap[e.key];

      if (settings.fireStick.navStyle === 'remote_pointer') {
        const step = settings.fireStick.pointerSpeed * 5;
        if (dir) {
          e.preventDefault();
          setPointerPos((pos) => ({
            x: Math.max(12, Math.min(window.innerWidth - 12, pos.x + (dir === 'left' ? -step : dir === 'right' ? step : 0))),
            y: Math.max(12, Math.min(window.innerHeight - 12, pos.y + (dir === 'up' ? -step : dir === 'down' ? step : 0))),
          }));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const el = document.elementFromPoint(pointerPos.x, pointerPos.y) as HTMLElement | null;
          el?.click();
          el?.focus();
          return;
        }
      } else if (dir) {
        e.preventDefault();
        const focusables = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])'
          )
        ).filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });

        const rects = focusables.map((el, index) => {
          const r = el.getBoundingClientRect();
          return { index, left: r.left, top: r.top, width: r.width, height: r.height };
        });

        const activeEl = document.activeElement as HTMLElement | null;
        const activeIdx = activeEl ? focusables.indexOf(activeEl) : -1;
        const currentRect = activeIdx >= 0 ? rects[activeIdx] : null;
        const nextIdx = findSpatialNextIndex(currentRect, rects, dir);

        if (nextIdx !== null && focusables[nextIdx]) {
          focusables[nextIdx].focus();
          focusables[nextIdx].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    settings.fireStick,
    settings.upscaler,
    menuOpen,
    shieldPopoverOpen,
    upscalerPopoverOpen,
    pointerPos.x,
    pointerPos.y,
    handleBack,
  ]);

  const proxyUrl = activeTab.url.startsWith('http')
    ? `/api/proxy?url=${encodeURIComponent(activeTab.url)}&adblock=${settings.adBlock.enabled ? '1' : '0'}&tablock=${
        settings.adBlock.strictTabLock ? '1' : '0'
      }&upscale=${settings.upscaler.enabled ? '1' : '0'}&res=${settings.upscaler.targetResolution}`
    : '';

  const upscalerUniforms = computeUpscalerUniforms(settings.upscaler);

  return (
    <div
      data-firestick={settings.fireStick.enabled ? 'true' : 'false'}
      className={`h-screen w-screen flex flex-col overflow-hidden bg-[#dee1e6] dark:bg-[#202124] text-neutral-900 dark:text-[#e8eaed] ${
        settings.fireStick.enabled && settings.fireStick.overscanSafeMargin ? 'p-3' : ''
      }`}
    >
      {/* CHROME TOP TAB STRIP */}
      <header className="shrink-0 select-none">
        <div
          role="tablist"
          aria-label="Browser tabs"
          className="flex items-end px-2 pt-2 gap-1 overflow-x-auto bg-[#dee1e6] dark:bg-[#202124]"
        >
          {tabs.map((tab) => {
            const isSelected = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={() => setActiveTabId(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveTabId(tab.id);
                  }
                }}
                className={`group flex items-center gap-2 pl-3 pr-2 py-2 rounded-t-xl text-xs max-w-[220px] min-w-[120px] cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-white dark:bg-[#35363a] text-neutral-900 dark:text-[#e8eaed] font-medium'
                    : 'text-neutral-600 dark:text-[#9aa0a6] hover:bg-white/50 dark:hover:bg-[#292a2d]'
                }`}
              >
                {tab.url === 'chrome://settings' ? (
                  <Settings className="w-3.5 h-3.5 shrink-0 text-neutral-500 dark:text-[#9aa0a6]" />
                ) : tab.url.startsWith('chrome://cinema') ? (
                  <Film className="w-3.5 h-3.5 shrink-0 text-sky-500" />
                ) : tab.url === 'chrome://ad-test' ? (
                  <Shield className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <Globe className="w-3.5 h-3.5 shrink-0 text-neutral-500 dark:text-[#9aa0a6]" />
                )}

                <span className="truncate flex-1">{tab.title}</span>

                <button
                  type="button"
                  onClick={(e) => handleCloseTab(e, tab.id)}
                  aria-label={`Close tab ${tab.title}`}
                  className="p-0.5 rounded-full hover:bg-neutral-200 dark:hover:bg-[#4b4c50] text-neutral-500 dark:text-[#9aa0a6] opacity-80 group-hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          {/* ONLY way to open a new tab when strict tab lock is enabled */}
          <button
            type="button"
            onClick={() => handleNewTabRequest('plus_button')}
            aria-label="New tab"
            title="New tab (only manual + opens tabs)"
            className="mb-1 ml-1 p-1.5 rounded-full text-neutral-700 dark:text-[#bdc1c6] hover:bg-black/10 dark:hover:bg-white/10 transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* CHROME NAVIGATION & OMNIBOX TOOLBAR */}
        <div className="bg-white dark:bg-[#35363a] px-3 py-1.5 flex items-center gap-1.5 border-b border-neutral-200 dark:border-[#202124]">
          {/* Back / Forward / Reload / Home */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleBack}
              disabled={activeTab.historyIndex <= 0}
              aria-label="Back"
              className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 disabled:opacity-35 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleForward}
              disabled={activeTab.historyIndex >= activeTab.history.length - 1}
              aria-label="Forward"
              className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 disabled:opacity-35 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReload}
              aria-label="Reload"
              className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors"
            >
              <RotateCw className={`w-4 h-4 ${activeTab.isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => navigateActiveTab('chrome://newtab')}
              aria-label="Home"
              className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors hidden sm:inline-flex"
            >
              <Home className="w-4 h-4" />
            </button>
          </div>

          {/* Chrome Omnibox Address Bar */}
          <form
            onSubmit={handleAddressSubmit}
            className="flex-1 flex items-center bg-[#f1f3f4] dark:bg-[#202124] rounded-full px-3.5 py-1.5 focus-within:ring-2 focus-within:ring-sky-500/60 focus-within:bg-white dark:focus-within:bg-[#202124] border border-transparent focus-within:border-sky-500/50 transition-colors min-w-0"
          >
            {activeTab.url.startsWith('https://') ? (
              <Lock className="w-3.5 h-3.5 text-neutral-500 dark:text-[#9aa0a6] mr-2.5 shrink-0" />
            ) : (
              <Globe className="w-3.5 h-3.5 text-neutral-500 dark:text-[#9aa0a6] mr-2.5 shrink-0" />
            )}

            <input
              ref={addressInputRef}
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Address and search bar"
              placeholder="Search or enter web address"
              className="w-full bg-transparent text-sm text-neutral-900 dark:text-[#e8eaed] placeholder-neutral-500 dark:placeholder-[#9aa0a6] focus:outline-none min-w-0"
            />

            <button
              type="button"
              onClick={toggleBookmark}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this tab'}
              className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 ml-1.5 shrink-0"
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  isBookmarked ? 'text-sky-500 fill-sky-500' : 'text-neutral-500 dark:text-[#9aa0a6]'
                }`}
              />
            </button>
          </form>

          {/* Right Chrome Extension / Action Icons */}
          <div className="flex items-center gap-0.5 shrink-0 relative">
            {/* Fire Stick Pointer/Focus Toggle when active */}
            {settings.fireStick.enabled && (
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    fireStick: {
                      ...prev.fireStick,
                      navStyle: prev.fireStick.navStyle === 'dpad_focus' ? 'remote_pointer' : 'dpad_focus',
                    },
                  }))
                }
                aria-label="Toggle Fire Stick remote pointer"
                title="Fire Stick 4K Plus Mode active (Press M to toggle pointer)"
                className="px-2.5 py-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 text-xs font-medium flex items-center gap-1.5 text-sky-600 dark:text-[#8ab4f8]"
              >
                {settings.fireStick.navStyle === 'remote_pointer' ? (
                  <MousePointer className="w-3.5 h-3.5" />
                ) : (
                  <Tv className="w-3.5 h-3.5" />
                )}
                <span className="hidden lg:inline whitespace-nowrap">
                  {settings.fireStick.navStyle === 'remote_pointer' ? 'TV Pointer' : 'TV D-Pad'}
                </span>
              </button>
            )}

            {/* Video Upscaler Quick Control */}
            <button
              type="button"
              onClick={() => {
                setUpscalerPopoverOpen((o) => !o);
                setShieldPopoverOpen(false);
                setMenuOpen(false);
              }}
              aria-label="Video upscaler status"
              title="1080p / 4K 60fps Video Upscaler"
              className={`px-2.5 py-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                settings.upscaler.enabled
                  ? 'text-sky-600 dark:text-[#8ab4f8]'
                  : 'text-neutral-500 dark:text-[#9aa0a6]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline tabular-nums">
                {settings.upscaler.enabled ? `${settings.upscaler.targetResolution} 60fps` : 'Upscale Off'}
              </span>
            </button>

            {/* Ad & Popup Shield Quick Control */}
            <button
              type="button"
              onClick={() => {
                setShieldPopoverOpen((o) => !o);
                setUpscalerPopoverOpen(false);
                setMenuOpen(false);
              }}
              aria-label="Ad blocker and tab lock shield"
              title="Ad Blocker & Strict '+'-Only Tab Lock"
              className={`px-2.5 py-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                settings.adBlock.enabled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-neutral-500 dark:text-[#9aa0a6]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="tabular-nums">{blockedCount}</span>
            </button>

            {/* Chrome 3-Dot Menu */}
            <button
              type="button"
              onClick={() => {
                setMenuOpen((o) => !o);
                setShieldPopoverOpen(false);
                setUpscalerPopoverOpen(false);
              }}
              aria-label="Chrome menu"
              className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {/* Upscaler Quick Popover */}
            {upscalerPopoverOpen && (
              <div className="absolute right-12 top-11 w-72 rounded-xl bg-white dark:bg-[#292a2d] border border-neutral-200 dark:border-[#3c4043] shadow-xl p-4 z-50 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">Video 60fps Upscaler</span>
                  <input
                    type="checkbox"
                    aria-label="Toggle video upscaler"
                    checked={settings.upscaler.enabled}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        upscaler: { ...prev.upscaler, enabled: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 accent-sky-500"
                  />
                </div>
                <div className="flex gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#202124]">
                  {(['1080p', '4K'] as const).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          upscaler: { ...prev.upscaler, enabled: true, targetResolution: res },
                        }))
                      }
                      className={`flex-1 py-1.5 rounded-md font-medium ${
                        settings.upscaler.targetResolution === res
                          ? 'bg-white dark:bg-[#3c4043] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-600 dark:text-[#9aa0a6]'
                      }`}
                    >
                      {res} · 60fps
                    </button>
                  ))}
                </div>
                <div className="text-neutral-500 dark:text-[#9aa0a6] tabular-nums">
                  Output: {upscalerUniforms.targetWidth}×{upscalerUniforms.targetHeight} · Sharpness {settings.upscaler.sharpness}%
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUpscalerPopoverOpen(false);
                    handleNewTabRequest('settings_action', 'chrome://settings');
                  }}
                  className="w-full py-2 rounded-lg bg-neutral-100 dark:bg-[#35363a] hover:bg-neutral-200 dark:hover:bg-[#3c4043] font-medium"
                >
                  Open All Upscaler Settings
                </button>
              </div>
            )}

            {/* Shield Quick Popover */}
            {shieldPopoverOpen && (
              <div className="absolute right-8 top-11 w-72 rounded-xl bg-white dark:bg-[#292a2d] border border-neutral-200 dark:border-[#3c4043] shadow-xl p-4 z-50 space-y-3 text-xs">
                <div className="font-semibold text-sm">Ad &amp; Popup Tab Shield</div>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Block Ads &amp; Trackers</span>
                  <input
                    type="checkbox"
                    checked={settings.adBlock.enabled}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        adBlock: { ...prev.adBlock, enabled: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 accent-sky-500"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Strict &quot;+&quot; Only New-Tab Lock</span>
                  <input
                    type="checkbox"
                    checked={settings.adBlock.strictTabLock}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        adBlock: { ...prev.adBlock, strictTabLock: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 accent-sky-500"
                  />
                </label>
                <div className="text-neutral-500 dark:text-[#9aa0a6] tabular-nums">
                  {blockedCount} ads blocked · {blockedTabCount} tabs stopped
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShieldPopoverOpen(false);
                    handleNewTabRequest('settings_action', 'chrome://settings');
                  }}
                  className="w-full py-2 rounded-lg bg-neutral-100 dark:bg-[#35363a] hover:bg-neutral-200 dark:hover:bg-[#3c4043] font-medium"
                >
                  Shield &amp; Tab-Lock Settings
                </button>
              </div>
            )}

            {/* Chrome 3-Dot Dropdown Menu */}
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-11 w-60 rounded-xl bg-white dark:bg-[#292a2d] border border-neutral-200 dark:border-[#3c4043] shadow-xl py-1.5 z-50 text-sm"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNewTabRequest('menu_new_tab')}
                  className="w-full px-4 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#35363a] flex items-center justify-between"
                >
                  <span>New tab</span>
                  <span className="text-xs text-neutral-400">+</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSettings((prev) => ({ ...prev, showBookmarksBar: !prev.showBookmarksBar }));
                    setMenuOpen(false);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#35363a] flex items-center justify-between"
                >
                  <span>Show bookmarks bar</span>
                  <span className="text-xs text-neutral-400">{settings.showBookmarksBar ? 'On' : 'Off'}</span>
                </button>
                <div className="my-1 border-t border-neutral-200 dark:border-[#3c4043]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigateActiveTab('chrome://cinema')}
                  className="w-full px-4 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#35363a]"
                >
                  HD Cinema Theater
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigateActiveTab('chrome://ad-test')}
                  className="w-full px-4 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#35363a]"
                >
                  Ad &amp; Popup Test
                </button>
                <div className="my-1 border-t border-neutral-200 dark:border-[#3c4043]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNewTabRequest('settings_action', 'chrome://settings')}
                  className="w-full px-4 py-2 text-left hover:bg-neutral-100 dark:hover:bg-[#35363a] font-medium flex items-center gap-2"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* CHROME BOOKMARKS BAR */}
        {settings.showBookmarksBar && (
          <nav
            aria-label="Bookmarks bar"
            className="bg-white dark:bg-[#35363a] px-3 py-1 flex items-center gap-1 overflow-x-auto border-b border-neutral-200 dark:border-[#202124] text-xs"
          >
            {bookmarks.map((bm) => (
              <button
                key={bm.url}
                type="button"
                onClick={() => navigateActiveTab(bm.url)}
                className="px-2.5 py-1 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 text-neutral-700 dark:text-[#bdc1c6] whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
              >
                {bm.url.startsWith('chrome://cinema') ? (
                  <Film className="w-3 h-3 text-sky-500" />
                ) : bm.url === 'chrome://ad-test' ? (
                  <ShieldAlert className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Globe className="w-3 h-3 text-neutral-400" />
                )}
                <span>{bm.title}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => handleNewTabRequest('settings_action', 'chrome://settings')}
              className="ml-auto px-2.5 py-1 rounded-full hover:bg-neutral-100 dark:hover:bg-white/10 text-neutral-700 dark:text-[#bdc1c6] whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
            >
              <Settings className="w-3 h-3" />
              <span>Settings</span>
            </button>
          </nav>
        )}
      </header>

      {/* MAIN BROWSER CONTENT VIEWPORT */}
      <main
        className="flex-1 overflow-y-auto bg-neutral-50 dark:bg-[#202124] relative"
        onClick={() => {
          if (menuOpen) setMenuOpen(false);
          if (shieldPopoverOpen) setShieldPopoverOpen(false);
          if (upscalerPopoverOpen) setUpscalerPopoverOpen(false);
        }}
      >
        {activeTab.url === 'chrome://newtab' && (
          <ChromeNewTabPage
            onNavigate={navigateActiveTab}
            onOpenSettings={() => handleNewTabRequest('settings_action', 'chrome://settings')}
            blockedCount={blockedCount}
            blockedTabCount={blockedTabCount}
            upscaleTarget={settings.upscaler.targetResolution}
          />
        )}

        {activeTab.url.startsWith('chrome://cinema') && (
          <VideoUpscalePlayer
            settings={settings.upscaler}
            selectedCinemaId={activeTab.url.split('/')[3] || 'neon-harbor'}
            onUpdateSettings={(nextUpscaler) =>
              setSettings((prev) => ({ ...prev, upscaler: nextUpscaler }))
            }
            onOpenSettings={() => handleNewTabRequest('settings_action', 'chrome://settings')}
          />
        )}

        {activeTab.url === 'chrome://ad-test' && (
          <AdTestSandbox
            adBlockEnabled={settings.adBlock.enabled}
            strictTabLock={settings.adBlock.strictTabLock}
            blockedCount={blockedCount}
            blockedTabCount={blockedTabCount}
            onSimulateNewTabAttempt={(trigger, url) => handleNewTabRequest(trigger, url)}
            onOpenSettings={() => handleNewTabRequest('settings_action', 'chrome://settings')}
          />
        )}

        {activeTab.url === 'chrome://settings' && (
          <UnifiedSettingsPage
            settings={settings}
            onChangeSettings={setSettings}
            blockedCount={blockedCount}
            blockedTabCount={blockedTabCount}
            shieldLogs={shieldLogs}
            onClearLogs={() => setShieldLogs([])}
          />
        )}

        {/* Real Website Viewport (Proxied with AdBlock, '+'-Only Tab Lock, and Video Enhancement) */}
        {activeTab.url.startsWith('http') && (
          <iframe
            key={`${activeTab.id}-${proxyUrl}`}
            src={proxyUrl}
            title={activeTab.title}
            sandbox="allow-scripts allow-forms allow-same-origin"
            onLoad={() =>
              setTabs((prev) =>
                prev.map((t) => (t.id === activeTabId ? { ...t, isLoading: false } : t))
              )
            }
            className="w-full h-full border-0 bg-white block"
          />
        )}

        {/* Transient Notice (Blocked Popup / Gesture Activation) */}
        {statusNotice && (
          <div className="fixed bottom-5 right-5 z-50 bg-neutral-900/95 dark:bg-[#303134] text-white text-xs px-4 py-2.5 rounded-lg shadow-lg border border-white/10">
            {statusNotice}
          </div>
        )}
      </main>

      {/* Fire Stick 4K Plus Virtual Remote Cursor */}
      {settings.fireStick.enabled && settings.fireStick.navStyle === 'remote_pointer' && (
        <div
          aria-hidden="true"
          style={{ left: `${pointerPos.x}px`, top: `${pointerPos.y}px` }}
          className="fixed w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-sky-500/80 shadow-lg pointer-events-none z-[100]"
        />
      )}
    </div>
  );
}
