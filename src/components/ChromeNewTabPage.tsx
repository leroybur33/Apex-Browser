import React, { useState } from 'react';
import { Search, Film, ShieldCheck, Settings, Globe } from 'lucide-react';
import { CINEMA_CATALOG } from './VideoUpscalePlayer';

interface ChromeNewTabPageProps {
  onNavigate: (url: string) => void;
  onOpenSettings: () => void;
  blockedCount: number;
  blockedTabCount: number;
  upscaleTarget: '1080p' | '4K';
}

const QUICK_SITES = [
  { label: 'HD Cinema', url: 'chrome://cinema', icon: Film },
  { label: 'Ad & Tab Test', url: 'chrome://ad-test', icon: ShieldCheck },
  { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/4K_resolution', icon: Globe },
  { label: 'Archive Movies', url: 'https://archive.org/details/movies', icon: Film },
  { label: 'Hacker News', url: 'https://news.ycombinator.com', icon: Globe },
  { label: 'Settings', url: 'chrome://settings', icon: Settings },
];

export const ChromeNewTabPage: React.FC<ChromeNewTabPageProps> = ({
  onNavigate,
  onOpenSettings,
  blockedCount,
  blockedTabCount,
  upscaleTarget,
}) => {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onNavigate(query.trim());
  };

  return (
    <div className="min-h-full flex flex-col items-center justify-start pt-14 pb-16 px-6">
      {/* Clean Chrome-style centered hero & search */}
      <div className="w-full max-w-xl flex flex-col items-center">
        <h1 className="text-4xl font-bold tracking-tight text-neutral-900 dark:text-white mb-7 select-none">
          ApexChrome
        </h1>

        <form onSubmit={handleSubmit} className="w-full">
          <div className="flex items-center bg-white dark:bg-[#303134] border border-neutral-200 dark:border-[#5f6368]/60 rounded-full px-4 py-3 shadow-sm focus-within:ring-2 focus-within:ring-sky-500/40">
            <Search className="w-4 h-4 text-neutral-400 mr-3 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the web or type a URL"
              aria-label="New tab search or URL"
              className="w-full bg-transparent text-sm text-neutral-900 dark:text-[#e8eaed] placeholder-neutral-500 dark:placeholder-[#9aa0a6] focus:outline-none"
            />
          </div>
        </form>

        {/* Chrome Quick Shortcuts Row */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 mt-8 w-full">
          {QUICK_SITES.map((site) => {
            const Icon = site.icon;
            return (
              <button
                key={site.url}
                type="button"
                onClick={() => (site.url === 'chrome://settings' ? onOpenSettings() : onNavigate(site.url))}
                className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-neutral-200/70 dark:hover:bg-[#303134] transition-colors group"
              >
                <div className="w-11 h-11 rounded-full bg-neutral-200/80 dark:bg-[#303134] flex items-center justify-center text-neutral-700 dark:text-[#e8eaed] group-hover:bg-white dark:group-hover:bg-[#3c4043] transition-colors">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs text-neutral-700 dark:text-[#e8eaed] truncate w-full text-center">
                  {site.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quiet status line (no pill sandwiches) */}
        <div className="mt-6 text-xs text-neutral-500 dark:text-[#9aa0a6] flex flex-wrap items-center justify-center gap-2 tabular-nums">
          <span>{blockedCount} ads blocked</span>
          <span aria-hidden="true">·</span>
          <span>{blockedTabCount} unauthorized tabs stopped</span>
          <span aria-hidden="true">·</span>
          <span>Video auto-upscale set to {upscaleTarget} 60fps</span>
        </div>
      </div>

      {/* Featured Videos ready to play with 1080p/4K 60fps upscaling */}
      <div className="w-full max-w-4xl mt-12 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-800 dark:text-[#e8eaed]">
            Watch Instantly with Auto {upscaleTarget} 60fps Upscaling
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('chrome://cinema')}
            className="text-xs font-medium text-sky-600 dark:text-[#8ab4f8] hover:underline"
          >
            Open Theater
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CINEMA_CATALOG.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(`chrome://cinema/${item.id}`)}
              className="text-left rounded-xl overflow-hidden border border-neutral-200 dark:border-[#3c4043] bg-white dark:bg-[#292a2d] hover:border-sky-500 transition-colors"
            >
              <div className="aspect-video w-full bg-neutral-900 overflow-hidden">
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3">
                <div className="text-sm font-medium text-neutral-900 dark:text-[#e8eaed] truncate">
                  {item.title}
                </div>
                <div className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-0.5 truncate">
                  {item.subtitle}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
