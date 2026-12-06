import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { NewTabTrigger } from '../utils/browserEngine';

interface AdTestSandboxProps {
  adBlockEnabled: boolean;
  strictTabLock: boolean;
  blockedCount: number;
  blockedTabCount: number;
  onSimulateNewTabAttempt: (trigger: NewTabTrigger, targetUrl: string) => void;
  onOpenSettings: () => void;
}

export const AdTestSandbox: React.FC<AdTestSandboxProps> = ({
  adBlockEnabled,
  strictTabLock,
  blockedCount,
  blockedTabCount,
  onSimulateNewTabAttempt,
  onOpenSettings,
}) => {
  const [lastResult, setLastResult] = useState<string>('Ready to test ad-redirect and popup blocking.');

  const triggerTest = (trigger: NewTabTrigger, url: string, label: string) => {
    onSimulateNewTabAttempt(trigger, url);
    setLastResult(
      strictTabLock
        ? `Blocked "${label}" from opening a new tab (${url}).`
        : `Allowed "${label}" because Strict "+"-Only Tab Lock is disabled.`
    );
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4 border-b border-neutral-200 dark:border-[#3c4043] pb-5">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 dark:text-[#e8eaed] flex items-center gap-2">
            {adBlockEnabled && strictTabLock ? (
              <ShieldCheck className="w-5 h-5 text-emerald-500" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-500" />
            )}
            <span>Ad Blocker & Strict Tab-Lock Test Page</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-[#9aa0a6] mt-1">
            Verify that scripts and target-blank links cannot force random tabs open unless you press the + button.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="px-3.5 py-2 rounded-lg text-xs font-medium bg-neutral-200 dark:bg-[#303134] text-neutral-900 dark:text-[#e8eaed] hover:bg-neutral-300 dark:hover:bg-[#3c4043] whitespace-nowrap shrink-0"
        >
          Shield Settings
        </button>
      </div>

      {/* Interactive Popup & Ad Redirect Tests */}
      <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] p-5 space-y-4">
        <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-[#9aa0a6] tabular-nums">
          <span>Ads neutralized: {blockedCount}</span>
          <span>Unauthorized tabs stopped: {blockedTabCount}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => triggerTest('script_popup', 'https://popads.net/promo-redirect', 'Script window.open() Popup')}
            className="px-4 py-2.5 rounded-lg border border-neutral-200 dark:border-[#5f6368] text-xs font-medium text-neutral-900 dark:text-[#e8eaed] hover:bg-neutral-100 dark:hover:bg-[#35363a] transition-colors text-left"
          >
            Test window.open() Ad Popup
          </button>

          <button
            type="button"
            onClick={() =>
              triggerTest('target_blank', 'https://ads.doubleclick.net/click?ad=918', 'Ad Link target="_blank"')
            }
            className="px-4 py-2.5 rounded-lg border border-neutral-200 dark:border-[#5f6368] text-xs font-medium text-neutral-900 dark:text-[#e8eaed] hover:bg-neutral-100 dark:hover:bg-[#35363a] transition-colors text-left"
          >
            Test Ad target=&quot;_blank&quot; Hijack
          </button>

          <button
            type="button"
            onClick={() =>
              triggerTest('target_blank', 'https://en.wikipedia.org/wiki/4K_resolution', 'Safe Link target="_blank"')
            }
            className="px-4 py-2.5 rounded-lg border border-neutral-200 dark:border-[#5f6368] text-xs font-medium text-neutral-900 dark:text-[#e8eaed] hover:bg-neutral-100 dark:hover:bg-[#35363a] transition-colors text-left"
          >
            Test Safe Link (Opens in Same Tab)
          </button>
        </div>

        <div className="p-3 rounded-lg bg-neutral-100 dark:bg-[#202124] text-xs text-neutral-700 dark:text-[#bdc1c6] font-mono">
          {lastResult}
        </div>
      </div>

      {/* Simulated Ad Slots */}
      <div className="rounded-xl border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e8eaed]">
          Page Content & Ad Element Filtering
        </h2>

        {adBlockEnabled ? (
          <div className="p-4 rounded-lg bg-neutral-100 dark:bg-[#202124] text-xs text-neutral-600 dark:text-[#9aa0a6]">
            3 ad slots (banner script, video pre-roll tracker, and cookie consent overlay) were stripped before render.
          </div>
        ) : (
          <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
            Ad Blocker is currently OFF — simulated ad banners and tracking scripts would load here.
          </div>
        )}

        <p className="text-sm text-neutral-700 dark:text-[#bdc1c6] leading-relaxed">
          With Ad Blocker and Strict Tab Lock enabled, clicking links never spawns surprise background or foreground tabs. Only clicking the + icon in the Chrome tab bar creates a new tab.
        </p>
      </div>
    </div>
  );
};
