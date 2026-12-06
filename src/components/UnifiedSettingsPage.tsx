import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Shield,
  Globe,
  Smartphone,
  Download,
  RefreshCw,
  CheckCircle2,
  RotateCcw,
  Tv,
} from 'lucide-react';
import {
  BrowserSettings,
  DEFAULT_SETTINGS,
  FireStickNavStyle,
  GestureMode,
  ResolutionTarget,
  SearchEngineId,
} from '../utils/browserEngine';

export interface ShieldLogEntry {
  id: string;
  domain: string;
  reason: string;
  timestamp: string;
}

interface UnifiedSettingsPageProps {
  settings: BrowserSettings;
  onChangeSettings: (next: BrowserSettings) => void;
  blockedCount: number;
  blockedTabCount: number;
  shieldLogs: ShieldLogEntry[];
  onClearLogs: () => void;
}

interface UpdateCheckResponse {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  channel: string;
  checkedAt: string;
  releaseNotes: string;
  downloadUrl: string;
}

export const UnifiedSettingsPage: React.FC<UnifiedSettingsPageProps> = ({
  settings,
  onChangeSettings,
  blockedCount,
  blockedTabCount,
  shieldLogs,
  onClearLogs,
}) => {
  const [activeSection, setActiveSection] = useState<'upscaler' | 'adblock' | 'browser' | 'firestick' | 'apk'>('upscaler');
  const [apkGenerating, setApkGenerating] = useState(false);
  const [apkMeta, setApkMeta] = useState<{
    fileName: string;
    downloadUrl: string;
    androidCompat: string;
    sha256: string;
  } | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResponse | null>(null);
  const [workflowYaml, setWorkflowYaml] = useState<string>('');
  const [showWorkflow, setShowWorkflow] = useState(false);

  useEffect(() => {
    fetch('/api/github/workflow')
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => setWorkflowYaml(t))
      .catch(() => {});
  }, []);

  const updateUpscaler = <K extends keyof BrowserSettings['upscaler']>(
    key: K,
    val: BrowserSettings['upscaler'][K]
  ) => {
    onChangeSettings({
      ...settings,
      upscaler: { ...settings.upscaler, [key]: val },
    });
  };

  const updateAdBlock = <K extends keyof BrowserSettings['adBlock']>(
    key: K,
    val: BrowserSettings['adBlock'][K]
  ) => {
    onChangeSettings({
      ...settings,
      adBlock: { ...settings.adBlock, [key]: val },
    });
  };

  const updateFireStick = <K extends keyof BrowserSettings['fireStick']>(
    key: K,
    val: BrowserSettings['fireStick'][K]
  ) => {
    onChangeSettings({
      ...settings,
      fireStick: { ...settings.fireStick, [key]: val },
    });
  };

  const applyPreset = (preset: 'cinema4k' | 'crisp1080' | 'sports60' | 'reset') => {
    if (preset === 'reset') {
      onChangeSettings({ ...settings, upscaler: DEFAULT_SETTINGS.upscaler });
      return;
    }
    if (preset === 'cinema4k') {
      updateUpscaler('targetResolution', '4K');
      onChangeSettings({
        ...settings,
        upscaler: {
          ...settings.upscaler,
          enabled: true,
          targetResolution: '4K',
          sharpness: 84,
          detailRecovery: 80,
          denoise: 42,
          motionSmoothing: 88,
          hdrContrast: 68,
        },
      });
    } else if (preset === 'crisp1080') {
      onChangeSettings({
        ...settings,
        upscaler: {
          ...settings.upscaler,
          enabled: true,
          targetResolution: '1080p',
          sharpness: 78,
          detailRecovery: 72,
          denoise: 35,
          motionSmoothing: 85,
          hdrContrast: 55,
        },
      });
    } else if (preset === 'sports60') {
      onChangeSettings({
        ...settings,
        upscaler: {
          ...settings.upscaler,
          enabled: true,
          targetResolution: '4K',
          sharpness: 90,
          detailRecovery: 74,
          denoise: 25,
          motionSmoothing: 98,
          hdrContrast: 62,
        },
      });
    }
  };

  const handleBuildAndDownloadApk = async () => {
    setApkGenerating(true);
    try {
      const res = await fetch('/api/apk/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adBlock: settings.adBlock.enabled,
          strictTabLock: settings.adBlock.strictTabLock,
          upscalerTarget: settings.upscaler.targetResolution,
        }),
      });
      const data = await res.json();
      setApkMeta(data);

      // Trigger direct browser download of the sideload APK file
      const a = document.createElement('a');
      a.href = data.downloadUrl;
      a.download = data.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // fallback direct download
      window.location.href = '/api/apk/download/ApexChrome-v2.5.0-PlayUnlocked.apk';
    } finally {
      setApkGenerating(false);
    }
  };

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    try {
      const res = await fetch('/api/auto-updater/check');
      const data = await res.json();
      setUpdateInfo(data);
    } catch {
      // ignore
    } finally {
      setUpdateChecking(false);
    }
  };

  const scrollToSection = (id: 'upscaler' | 'adblock' | 'browser' | 'firestick' | 'apk') => {
    setActiveSection(id);
    const el = document.getElementById(`settings-section-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-full bg-neutral-50 dark:bg-[#202124] text-neutral-900 dark:text-[#e8eaed]">
      <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col md:flex-row gap-8">
        {/* Chrome-style Settings Anchor Sidebar */}
        <aside className="md:w-60 shrink-0">
          <div className="sticky top-6 space-y-1">
            <h1 className="text-lg font-semibold px-3 pb-3">Settings</h1>

            {[
              { id: 'upscaler' as const, label: 'Video Upscaler & Gestures', icon: Sparkles },
              { id: 'adblock' as const, label: 'Ad & Tab Blocker', icon: Shield },
              { id: 'browser' as const, label: 'Browser & Appearance', icon: Globe },
              { id: 'firestick' as const, label: 'Fire Stick 4K Plus Mode', icon: Tv },
              { id: 'apk' as const, label: 'Android APK & Updates', icon: Smartphone },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-full text-sm font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-sky-100 text-sky-900 dark:bg-[#394457] dark:text-[#8ab4f8]'
                      : 'text-neutral-600 dark:text-[#bdc1c6] hover:bg-neutral-200/70 dark:hover:bg-[#303134]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* All Adjustments & Settings Together in One Tab */}
        <div className="flex-1 max-w-3xl space-y-10 pb-16">
          {/* SECTION 1: VIDEO UPSCALER & GESTURE ADJUSTMENTS */}
          <section id="settings-section-upscaler" className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Video Upscaler & Enhancement Gestures</h2>
              <p className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5">
                Automatically enhance blurry or low-bitrate videos across all websites to crisp 1080p or 4K at 60fps.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] divide-y divide-neutral-200 dark:divide-[#3c4043]">
              {/* Master Enable */}
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Enable 60fps Video Upscaler</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Applies real-time sharpening, edge restoration, and 60fps motion smoothing
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Enable 60fps Video Upscaler"
                  checked={settings.upscaler.enabled}
                  onChange={(e) => updateUpscaler('enabled', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              {/* Auto-Enhance Gesture on Play */}
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Auto-Enhance Gesture When Video Plays</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Automatically sweeps and locks every movie or show to HD quality on playback
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Auto-Enhance Gesture When Video Plays"
                  checked={settings.upscaler.autoEnhanceOnPlay}
                  onChange={(e) => updateUpscaler('autoEnhanceOnPlay', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              {/* Target Resolution */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">Target Upscale Output</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Choose 1080p 60fps or 4K 60fps enhancement profile
                  </div>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#202124]">
                  {(['1080p', '4K'] as ResolutionTarget[]).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => updateUpscaler('targetResolution', res)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        settings.upscaler.targetResolution === res
                          ? 'bg-white dark:bg-[#3c4043] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-600 dark:text-[#9aa0a6] hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {res} · 60fps
                    </button>
                  ))}
                </div>
              </div>

              {/* Gesture Trigger Mode */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">Video Gesture Control</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Gesture used directly on the video surface to toggle or boost quality
                  </div>
                </div>
                <select
                  aria-label="Video Gesture Control"
                  value={settings.upscaler.gestureMode}
                  onChange={(e) => updateUpscaler('gestureMode', e.target.value as GestureMode)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-neutral-100 dark:bg-[#202124] border border-neutral-200 dark:border-[#3c4043] text-neutral-900 dark:text-[#e8eaed]"
                >
                  <option value="auto_and_swipe">Auto-Sweep + Swipe Up</option>
                  <option value="double_tap">Double-Tap / Double-Click</option>
                  <option value="split_wipe">Horizontal Split-Wipe</option>
                </select>
              </div>

              {/* Presets */}
              <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium">Quick Picture Presets</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('cinema4k')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-100 dark:bg-[#303134] hover:bg-neutral-200 dark:hover:bg-[#3c4043]"
                  >
                    Cinema 4K
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('crisp1080')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-100 dark:bg-[#303134] hover:bg-neutral-200 dark:hover:bg-[#3c4043]"
                  >
                    Crisp 1080p
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('sports60')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-100 dark:bg-[#303134] hover:bg-neutral-200 dark:hover:bg-[#3c4043]"
                  >
                    Sports 60fps
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('reset')}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-600 dark:text-[#9aa0a6] hover:bg-neutral-100 dark:hover:bg-[#303134] flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Fine-Tuning Adjustment Sliders */}
              <div className="p-4 space-y-4">
                {[
                  { key: 'sharpness' as const, label: 'Edge Sharpness' },
                  { key: 'detailRecovery' as const, label: 'Detail & Texture Recovery' },
                  { key: 'denoise' as const, label: 'Compression Denoise' },
                  { key: 'motionSmoothing' as const, label: '60fps Motion Smoothing' },
                  { key: 'hdrContrast' as const, label: 'HDR Contrast & Color Vibrance' },
                ].map((slider) => (
                  <div key={slider.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor={`slider-${slider.key}`} className="font-medium">
                        {slider.label}
                      </label>
                      <span className="font-mono tabular-nums text-neutral-500 dark:text-[#9aa0a6]">
                        {settings.upscaler[slider.key]}%
                      </span>
                    </div>
                    <input
                      id={`slider-${slider.key}`}
                      type="range"
                      min={0}
                      max={100}
                      value={settings.upscaler[slider.key]}
                      onChange={(e) => updateUpscaler(slider.key, Number(e.target.value))}
                      className="w-full accent-sky-500 cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* SECTION 2: AD BLOCKER & "+"-ONLY TAB LOCK */}
          <section id="settings-section-adblock" className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Ad Blocker & Strict New-Tab Lock</h2>
              <p className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5">
                Prevent ads, trackers, and scripts from opening random tabs or redirecting away from what you are watching.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] divide-y divide-neutral-200 dark:divide-[#3c4043]">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Built-In Ad & Tracker Blocker</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Strips banner ads, video pre-roll ad scripts, and third-party trackers ({blockedCount} blocked)
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Built-In Ad & Tracker Blocker"
                  checked={settings.adBlock.enabled}
                  onChange={(e) => updateAdBlock('enabled', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Strict &quot;+&quot; Only New-Tab Lock</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    New tabs can never open unless you click the + button ({blockedTabCount} attempts stopped)
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Strict Plus Only New-Tab Lock"
                  checked={settings.adBlock.strictTabLock}
                  onChange={(e) => updateAdBlock('strictTabLock', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Block Cookie Consent Overlays</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Hide intrusive cookie popups automatically
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Block Cookie Consent Overlays"
                  checked={settings.adBlock.blockCookieBanners}
                  onChange={(e) => updateAdBlock('blockCookieBanners', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              {/* Activity Log */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-neutral-700 dark:text-[#bdc1c6]">
                    Recent Shield Activity
                  </span>
                  {shieldLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearLogs}
                      className="text-xs text-sky-600 dark:text-[#8ab4f8] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {shieldLogs.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    No blocked popups or ad scripts logged yet in this session.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-neutral-200 dark:divide-[#3c4043] border border-neutral-200 dark:border-[#3c4043] rounded-lg">
                    {shieldLogs.map((log) => (
                      <div key={log.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-mono truncate text-neutral-800 dark:text-[#e8eaed]">{log.domain}</div>
                          <div className="text-neutral-500 dark:text-[#9aa0a6]">{log.reason}</div>
                        </div>
                        <span className="font-mono tabular-nums text-neutral-500 dark:text-[#9aa0a6] shrink-0">
                          {log.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* SECTION 3: BROWSER & APPEARANCE */}
          <section id="settings-section-browser" className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Browser & Appearance</h2>
              <p className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5">
                Customize Chrome search engine, toolbar theme, and bookmarks visibility.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] divide-y divide-neutral-200 dark:divide-[#3c4043]">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Theme Mode</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">Switch between Dark and Light Chrome surfaces</div>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#202124]">
                  {(['dark', 'light'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, theme: mode })}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                        settings.theme === mode
                          ? 'bg-white dark:bg-[#3c4043] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-600 dark:text-[#9aa0a6]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Address Bar Search Engine</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">Used when typing search queries in the Omnibox</div>
                </div>
                <select
                  aria-label="Address Bar Search Engine"
                  value={settings.searchEngine}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, searchEngine: e.target.value as SearchEngineId })
                  }
                  className="px-3 py-1.5 rounded-lg text-xs bg-neutral-100 dark:bg-[#202124] border border-neutral-200 dark:border-[#3c4043] text-neutral-900 dark:text-[#e8eaed]"
                >
                  <option value="duckduckgo">DuckDuckGo</option>
                  <option value="google">Google</option>
                  <option value="bing">Bing</option>
                </select>
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Show Bookmarks Bar</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">Display quick shortcuts below the address bar</div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Show Bookmarks Bar"
                  checked={settings.showBookmarksBar}
                  onChange={(e) => onChangeSettings({ ...settings, showBookmarksBar: e.target.checked })}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* SECTION 4: FIRE STICK 4K PLUS MODE */}
          <section id="settings-section-firestick" className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Fire TV Stick 4K Plus Remote Mode</h2>
              <p className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5">
                Optimize navigation, focus rings, overscan margins, and video upscaling shortcuts for the Alexa Voice Remote.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] divide-y divide-neutral-200 dark:divide-[#3c4043]">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Enable Fire Stick 4K Plus Mode</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Activates D-Pad spatial focus navigation, 10-foot TV focus highlights, and remote shortcuts
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="Enable Fire Stick 4K Plus Mode"
                  checked={settings.fireStick.enabled}
                  onChange={(e) => updateFireStick('enabled', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">Remote Navigation Style</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Move focus element-by-element or steer a virtual air-pointer with the D-Pad
                  </div>
                </div>
                <select
                  aria-label="Remote Navigation Style"
                  value={settings.fireStick.navStyle}
                  onChange={(e) => updateFireStick('navStyle', e.target.value as FireStickNavStyle)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-neutral-100 dark:bg-[#202124] border border-neutral-200 dark:border-[#3c4043] text-neutral-900 dark:text-[#e8eaed]"
                >
                  <option value="dpad_focus">D-Pad Spatial Focus (Recommended)</option>
                  <option value="remote_pointer">D-Pad Virtual Cursor Pointer</option>
                </select>
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">4K TV Overscan Safe Margins</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    Adds subtle edge padding so Chrome tabs and video controls never clip on TVs
                  </div>
                </div>
                <input
                  type="checkbox"
                  aria-label="4K TV Overscan Safe Margins"
                  checked={settings.fireStick.overscanSafeMargin}
                  onChange={(e) => updateFireStick('overscanSafeMargin', e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="slider-pointer-speed" className="font-medium">
                    D-Pad Cursor Pointer Speed
                  </label>
                  <span className="font-mono tabular-nums text-neutral-500 dark:text-[#9aa0a6]">
                    {settings.fireStick.pointerSpeed}x
                  </span>
                </div>
                <input
                  id="slider-pointer-speed"
                  type="range"
                  min={2}
                  max={12}
                  value={settings.fireStick.pointerSpeed}
                  onChange={(e) => updateFireStick('pointerSpeed', Number(e.target.value))}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="p-4 text-xs text-neutral-600 dark:text-[#9aa0a6] space-y-1.5">
                <div className="font-medium text-neutral-800 dark:text-[#e8eaed]">Fire TV Remote Controls</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                  <div>D-Pad Arrows — Move focus or pointer</div>
                  <div>Select / Enter — Click link or control</div>
                  <div>Back / Esc — Navigate back in history</div>
                  <div>Menu (M) — Toggle Pointer / Focus mode</div>
                  <div>Play/Pause or E — Enhance video 1080p/4K 60fps</div>
                  <div>Rewind / Fast-Fwd — Switch previous / next tab</div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 5: ANDROID APK SIDELOAD & AUTO-UPDATER */}
          <section id="settings-section-apk" className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Android APK Sideload & Auto-Updater</h2>
              <p className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5">
                Download a Play-Unlocked Android APK for seamless sideloading on Android 7.0 through Android 15+ devices.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] divide-y divide-neutral-200 dark:divide-[#3c4043]">
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Seamless Android Sideload APK (Play Unlocked)</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5">
                    Includes AdBlock, &quot;+&quot;-Only Tab Lock, and 4K 60fps Video Upscaler · Target SDK 35
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleBuildAndDownloadApk}
                  disabled={apkGenerating}
                  className="px-4 py-2 rounded-full bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {apkGenerating ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Packaging APK...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Sideload APK</span>
                    </>
                  )}
                </button>
              </div>

              {apkMeta && (
                <div className="p-4 bg-emerald-500/5 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{apkMeta.fileName} downloaded ({apkMeta.androidCompat})</span>
                  </div>
                  <div className="text-neutral-600 dark:text-[#9aa0a6] font-mono break-all">
                    SHA-256: {apkMeta.sha256}
                  </div>
                  <div className="text-neutral-600 dark:text-[#9aa0a6]">
                    On Android: tap the downloaded <span className="font-mono">.apk</span> file in Files or Chrome Downloads and allow &quot;Install unknown apps&quot; to sideload cleanly.
                  </div>
                </div>
              )}

              {/* Auto-Updater Checker */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Auto-Updater</div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                    {updateInfo
                      ? `Version ${updateInfo.currentVersion} (${updateInfo.channel}) — Up to date`
                      : 'Check for latest Play-Unlocked browser & upscaler updates'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  disabled={updateChecking}
                  className="px-4 py-2 rounded-full border border-neutral-300 dark:border-[#5f6368] hover:bg-neutral-100 dark:hover:bg-[#35363a] text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                  <span>Check for Updates</span>
                </button>
              </div>

              {updateInfo && (
                <div className="p-4 text-xs text-neutral-600 dark:text-[#9aa0a6] space-y-1">
                  <div className="font-medium text-neutral-800 dark:text-[#e8eaed]">
                    Release {updateInfo.latestVersion}: {updateInfo.releaseNotes}
                  </div>
                </div>
              )}

              {/* GitHub Actions APK Auto-Compiler */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">GitHub Actions Auto-APK Pipeline</div>
                    <div className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
                      Configured in <span className="font-mono">.github/workflows/android-apk.yml</span> to compile Play-Unlocked APKs on every push
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowWorkflow((s) => !s)}
                    className="text-xs font-medium text-sky-600 dark:text-[#8ab4f8] hover:underline whitespace-nowrap"
                  >
                    {showWorkflow ? 'Hide YAML' : 'View Workflow'}
                  </button>
                </div>

                {showWorkflow && workflowYaml && (
                  <pre className="p-3 rounded-lg bg-neutral-100 dark:bg-[#202124] border border-neutral-200 dark:border-[#3c4043] text-[11px] font-mono overflow-x-auto max-h-56 text-neutral-800 dark:text-[#bdc1c6]">
                    {workflowYaml}
                  </pre>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
