import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Upload,
  SlidersHorizontal,
  Sparkles,
  MoveHorizontal,
  ArrowUp,
} from 'lucide-react';
import {
  UpscalerSettings,
  computeUpscalerUniforms,
  cycleUpscalerGesture,
} from '../utils/browserEngine';

export interface CinemaItem {
  id: string;
  title: string;
  subtitle: string;
  durationLabel: string;
  sourceQuality: string;
  imageUrl: string;
}

export const CINEMA_CATALOG: CinemaItem[] = [
  {
    id: 'neon-harbor',
    title: 'Harbor Run: Midnight Cut',
    subtitle: 'Sci-Fi Feature · Source 480p 24fps',
    durationLabel: '02:14',
    sourceQuality: '480p · 24fps',
    imageUrl: '/src/assets/images/cinema_scifi_city_1796535662109.jpg',
  },
  {
    id: 'alpine-horizon',
    title: 'Above the Cloudline',
    subtitle: 'Nature Documentary · Source 540p 24fps',
    durationLabel: '01:48',
    sourceQuality: '540p · 24fps',
    imageUrl: '/src/assets/images/cinema_nature_alps_1796535664253.jpg',
  },
  {
    id: 'autumn-viaduct',
    title: 'The Autumn Express',
    subtitle: 'Mystery Drama · Source 480p 24fps',
    durationLabel: '03:05',
    sourceQuality: '480p · 24fps',
    imageUrl: '/src/assets/images/cinema_noir_train_1796535661652.jpg',
  },
];

interface VideoUpscalePlayerProps {
  settings: UpscalerSettings;
  selectedCinemaId?: string;
  onUpdateSettings: (next: UpscalerSettings) => void;
  onOpenSettings: () => void;
}

export const VideoUpscalePlayer: React.FC<VideoUpscalePlayerProps> = ({
  settings,
  selectedCinemaId = 'neon-harbor',
  onUpdateSettings,
  onOpenSettings,
}) => {
  const [activeItem, setActiveItem] = useState<CinemaItem>(
    () => CINEMA_CATALOG.find((c) => c.id === selectedCinemaId) || CINEMA_CATALOG[0]
  );
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [splitCompare, setSplitCompare] = useState<boolean>(false);
  const [splitPercent, setSplitPercent] = useState<number>(48);
  const [sweepProgress, setSweepProgress] = useState<number>(settings.enabled && settings.autoEnhanceOnPlay ? 0 : 1);
  const [gestureToast, setGestureToast] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(18);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenSourceRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{ startY: number; startX: number; active: boolean; draggingSplit: boolean }>({
    startY: 0,
    startX: 0,
    active: false,
    draggingSplit: false,
  });

  useEffect(() => {
    const found = CINEMA_CATALOG.find((c) => c.id === selectedCinemaId);
    if (found) {
      setActiveItem(found);
      setLocalVideoUrl(null);
    }
  }, [selectedCinemaId]);

  const showGestureBanner = useCallback((msg: string) => {
    setGestureToast(msg);
  }, []);

  useEffect(() => {
    if (!gestureToast) return;
    const t = setTimeout(() => setGestureToast(null), 1800);
    return () => clearTimeout(t);
  }, [gestureToast]);

  // Trigger automatic enhancement sweep gesture when playback starts or resolution changes
  const triggerEnhanceSweep = useCallback(
    (label?: string) => {
      if (!settings.enabled) return;
      setSweepProgress(0);
      if (label) showGestureBanner(label);
    },
    [settings.enabled, showGestureBanner]
  );

  useEffect(() => {
    if (settings.enabled && settings.autoEnhanceOnPlay) {
      triggerEnhanceSweep(`Auto-Enhanced to ${settings.targetResolution} · 60fps`);
    }
  }, [activeItem.id, localVideoUrl, settings.targetResolution, settings.enabled, settings.autoEnhanceOnPlay, triggerEnhanceSweep]);

  // Animate the sweep bar cleanly over ~700ms
  useEffect(() => {
    if (sweepProgress >= 1) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = Math.min(1, (now - start) / 700);
      setSweepProgress(elapsed);
      if (elapsed < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [sweepProgress < 1]);

  // Load current cinema backdrop image
  useEffect(() => {
    if (localVideoUrl) return;
    const img = new Image();
    img.src = activeItem.imageUrl;
    img.onload = () => {
      loadedImageRef.current = img;
    };
  }, [activeItem.imageUrl, localVideoUrl]);

  // Real-time 60fps pixel-level upscaler & comparison renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) return;

    if (!offscreenSourceRef.current) {
      offscreenSourceRef.current = document.createElement('canvas');
    }
    const lowResCanvas = offscreenSourceRef.current;
    const lowCtx = lowResCanvas.getContext('2d');
    if (!lowCtx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let simTime = 0;

    const renderFrame = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (isPlaying) {
        simTime += dt;
      }

      const w = canvas.width;
      const h = canvas.height;
      const uniforms = computeUpscalerUniforms(settings);

      // 1. Draw the blurry/low-res original source (480p simulated or actual <video> frame)
      lowResCanvas.width = 426;
      lowResCanvas.height = 240;

      const vid = videoElRef.current;
      const hasLiveVideo = Boolean(localVideoUrl && vid && vid.readyState >= 2);

      if (hasLiveVideo && vid) {
        lowCtx.drawImage(vid, 0, 0, lowResCanvas.width, lowResCanvas.height);
      } else if (loadedImageRef.current) {
        // Subtle 24fps-style stepped pan on original vs smooth 60fps pan on enhanced
        const img = loadedImageRef.current;
        const lowTime = Math.floor(simTime * 12) / 12; // choppy low-fps motion
        const panX = Math.sin(lowTime * 0.35) * 14;
        const panY = Math.cos(lowTime * 0.25) * 6;
        lowCtx.save();
        lowCtx.filter = 'blur(1.4px) contrast(0.92) saturate(0.88)';
        lowCtx.drawImage(img, -18 + panX, -10 + panY, lowResCanvas.width + 36, lowResCanvas.height + 20);
        lowCtx.restore();
      } else {
        lowCtx.fillStyle = '#18181b';
        lowCtx.fillRect(0, 0, lowResCanvas.width, lowResCanvas.height);
      }

      // 2. Render full canvas: left of split/sweep = blurry original, right/revealed = 1080p/4K 60fps enhanced
      const splitRatio = splitCompare ? splitPercent / 100 : settings.enabled ? 1 - sweepProgress : 1;
      const splitX = Math.round(w * (splitCompare ? splitRatio : 1 - splitRatio));

      // Draw Original (blurry, compressed look)
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'low';
      ctx.filter = 'blur(2.2px) contrast(0.9) saturate(0.85)';
      ctx.drawImage(lowResCanvas, 0, 0, w, h);
      ctx.restore();

      // Draw Enhanced 1080p / 4K 60fps region
      if (settings.enabled) {
        const revealStart = splitCompare ? splitX : 0;
        const revealWidth = splitCompare ? w - splitX : Math.round(w * sweepProgress);

        if (revealWidth > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(revealStart, 0, revealWidth, h);
          ctx.clip();

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';

          const sharpFilter = `contrast(${uniforms.contrastBoost.toFixed(2)}) saturate(${uniforms.saturationBoost.toFixed(
            2
          )}) brightness(1.03)`;
          ctx.filter = sharpFilter;

          if (hasLiveVideo && vid) {
            ctx.drawImage(vid, 0, 0, w, h);
          } else if (loadedImageRef.current) {
            // Smooth 60fps interpolated camera drift + crisp high-res source
            const smoothPanX = Math.sin(simTime * 0.35) * (w * 0.03);
            const smoothPanY = Math.cos(simTime * 0.25) * (h * 0.025);
            ctx.drawImage(loadedImageRef.current, -24 + smoothPanX, -14 + smoothPanY, w + 48, h + 28);
          }

          // Subtle micro-contrast edge pass simulating unsharp mask detail recovery
          if (settings.sharpness > 20) {
            ctx.globalAlpha = Math.min(0.18, (settings.sharpness / 100) * 0.18);
            ctx.globalCompositeOperation = 'overlay';
            ctx.drawImage(canvas, 0, 0, w, h);
          }

          ctx.restore();
        }
      }

      // Draw Split Compare divider or active enhancement sweep line
      if (splitCompare && settings.enabled) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, h);
        ctx.stroke();
        ctx.restore();
      } else if (settings.enabled && sweepProgress > 0 && sweepProgress < 1) {
        const sweepX = Math.round(w * sweepProgress);
        ctx.save();
        const grad = ctx.createLinearGradient(sweepX - 24, 0, sweepX + 4, 0);
        grad.addColorStop(0, 'rgba(138, 180, 248, 0)');
        grad.addColorStop(1, 'rgba(138, 180, 248, 0.75)');
        ctx.fillStyle = grad;
        ctx.fillRect(sweepX - 24, 0, 28, h);
        ctx.restore();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeItem.id, localVideoUrl, isPlaying, settings, splitCompare, splitPercent, sweepProgress]);

  // Simulate timeline progress for cinema streams
  useEffect(() => {
    if (!isPlaying || localVideoUrl) return;
    const id = setInterval(() => {
      setProgress((p) => (p >= 100 ? 0 : +(p + 0.4).toFixed(1)));
    }, 500);
    return () => clearInterval(id);
  }, [isPlaying, localVideoUrl]);

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setLocalVideoUrl(url);
    setLocalVideoName(file.name);
    setIsPlaying(true);
    triggerEnhanceSweep(`Loaded & Upscaling to ${settings.targetResolution} · 60fps`);
  };

  // Interactive Gestures on Video Surface:
  // - Double click/tap: toggles upscaler ON/OFF
  // - Vertical swipe up: cycles enhancement (1080p 60fps -> 4K 60fps -> Off)
  // - Horizontal drag when Split Compare is active: moves comparison divider
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 100;
    const nearDivider = splitCompare && Math.abs(relX - splitPercent) < 8;
    dragStateRef.current = {
      startY: e.clientY,
      startX: e.clientX,
      active: true,
      draggingSplit: nearDivider,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || !dragStateRef.current.draggingSplit) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nextPct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
    setSplitPercent(Math.round(nextPct));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const deltaY = dragStateRef.current.startY - e.clientY;
    const wasSplitDrag = dragStateRef.current.draggingSplit;
    dragStateRef.current.active = false;
    dragStateRef.current.draggingSplit = false;

    if (!wasSplitDrag && deltaY > 42) {
      const next = cycleUpscalerGesture(settings);
      onUpdateSettings(next);
      showGestureBanner(next.enabled ? `Gesture: ${next.targetResolution} · 60fps` : 'Gesture: Original Quality');
      if (next.enabled) setSweepProgress(0);
    }
  };

  const handleDoubleClick = () => {
    const nextEnabled = !settings.enabled;
    onUpdateSettings({ ...settings, enabled: nextEnabled });
    showGestureBanner(nextEnabled ? `Gesture: ${settings.targetResolution} · 60fps` : 'Gesture: Original Quality');
    if (nextEnabled) setSweepProgress(0);
  };

  const togglePlay = () => {
    const vid = videoElRef.current;
    if (vid && localVideoUrl) {
      if (vid.paused) {
        vid.play();
        setIsPlaying(true);
      } else {
        vid.pause();
        setIsPlaying(false);
      }
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const handleTriggerGestureButton = () => {
    const next = cycleUpscalerGesture(settings);
    onUpdateSettings(next);
    showGestureBanner(next.enabled ? `Enhanced to ${next.targetResolution} · 60fps` : 'Original Source Quality');
    if (next.enabled) setSweepProgress(0);
  };

  const handleFullscreen = () => {
    if (containerRef.current && containerRef.current.requestFullscreen) {
      if (!document.fullscreenElement) {
        containerRef.current.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
      {/* Main Video Theater Container */}
      <div
        ref={containerRef}
        className="relative rounded-xl overflow-hidden bg-black border border-neutral-200 dark:border-[#3c4043] shadow-sm select-none"
        data-upscale-state={settings.enabled ? `${settings.targetResolution}-60fps` : 'original'}
      >
        {/* Hidden real <video> source when user uploads an MP4/WebM */}
        {localVideoUrl && (
          <video
            ref={videoElRef}
            src={localVideoUrl}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            className="hidden"
          />
        )}

        {/* Interactive Gesture & WebGL/Canvas Upscaled Viewport */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          className="relative aspect-video w-full cursor-pointer overflow-hidden bg-black"
          title="Swipe up or double-click to toggle 1080p/4K 60fps upscaling"
        >
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            data-testid="video-upscaler-canvas"
            className="w-full h-full object-cover block"
          />

          {/* Top-left subtle quality status */}
          <div className="absolute top-3 left-3 flex items-center gap-2 bg-black/70 backdrop-blur-sm text-white text-xs px-3 py-1.5 rounded-md pointer-events-none">
            <span className="font-medium">
              {settings.enabled ? `${settings.targetResolution} · 60fps Enhanced` : 'Original Source'}
            </span>
            <span aria-hidden="true" className="text-neutral-400">·</span>
            <span className="text-neutral-300 tabular-nums">
              {localVideoUrl ? localVideoName : activeItem.sourceQuality}
            </span>
          </div>

          {/* Split-Compare Labels */}
          {splitCompare && settings.enabled && (
            <>
              <div className="absolute top-12 left-3 bg-black/70 text-neutral-200 text-xs px-2.5 py-1 rounded pointer-events-none">
                Original ({activeItem.sourceQuality})
              </div>
              <div className="absolute top-12 right-3 bg-black/70 text-sky-300 text-xs px-2.5 py-1 rounded pointer-events-none">
                Upscaled ({settings.targetResolution} · 60fps)
              </div>
              <div
                style={{ left: `${splitPercent}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white text-neutral-900 shadow-md flex items-center justify-center pointer-events-none"
              >
                <MoveHorizontal className="w-4 h-4" />
              </div>
            </>
          )}

          {/* Gesture Feedback Toast */}
          {gestureToast && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-black/80 backdrop-blur-md text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 pointer-events-none shadow-lg">
              <Sparkles className="w-4 h-4 text-sky-400" />
              <span>{gestureToast}</span>
            </div>
          )}
        </div>

        {/* Video Player Controls Bar */}
        <div className="bg-[#18191c] text-neutral-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="p-2 rounded-full hover:bg-white/10 transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              className="p-2 rounded-full hover:bg-white/10 transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <div className="text-xs text-neutral-300 hidden sm:block">
              <span className="font-medium text-white">{localVideoUrl ? localVideoName : activeItem.title}</span>
              <span className="mx-2 text-neutral-500">·</span>
              <span className="tabular-nums text-neutral-400">{progress.toFixed(0)}%</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Quality quick switcher */}
            <div className="flex items-center bg-white/10 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ ...settings, enabled: true, targetResolution: '1080p' });
                  triggerEnhanceSweep('Switched to 1080p · 60fps');
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                  settings.enabled && settings.targetResolution === '1080p'
                    ? 'bg-sky-500 text-neutral-950'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                1080p 60fps
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ ...settings, enabled: true, targetResolution: '4K' });
                  triggerEnhanceSweep('Switched to 4K · 60fps');
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                  settings.enabled && settings.targetResolution === '4K'
                    ? 'bg-sky-500 text-neutral-950'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                4K 60fps
              </button>
            </div>

            <button
              type="button"
              onClick={handleTriggerGestureButton}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Gesture: Swipe up or double-tap video"
            >
              <ArrowUp className="w-3.5 h-3.5 text-sky-400" />
              <span>Enhance Gesture</span>
            </button>

            <button
              type="button"
              onClick={() => setSplitCompare((s) => !s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                splitCompare ? 'bg-sky-500 text-neutral-950' : 'bg-white/10 hover:bg-white/15 text-neutral-200'
              }`}
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
              <span>Compare</span>
            </button>

            <label className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Load Video</span>
              <input type="file" accept="video/*" onChange={handleLocalFileChange} className="hidden" />
            </label>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open upscaler settings"
              className="p-2 rounded-lg hover:bg-white/10 transition-colors"
              title="Adjust sharpness & upscaler settings"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              aria-label="Fullscreen video"
              className="p-2 rounded-lg hover:bg-white/10 transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Movie & Show Stream Selector */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-[#e8eaed]">
            Watch Movies & Streams with Automatic 60fps Upscaling
          </h2>
          <p className="text-xs text-neutral-500 dark:text-[#9aa0a6]">
            Gesture tip: Swipe up or double-click any video to cycle 1080p / 4K 60fps
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CINEMA_CATALOG.map((item) => {
            const selected = !localVideoUrl && activeItem.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setLocalVideoUrl(null);
                  setActiveItem(item);
                  setIsPlaying(true);
                }}
                className={`text-left rounded-xl overflow-hidden border transition-colors bg-white dark:bg-[#292a2d] ${
                  selected
                    ? 'border-sky-500 ring-1 ring-sky-500'
                    : 'border-neutral-200 dark:border-[#3c4043] hover:border-neutral-300 dark:hover:border-[#5f6368]'
                }`}
              >
                <div className="aspect-video w-full bg-neutral-900 overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3.5">
                  <div className="text-sm font-semibold text-neutral-900 dark:text-[#e8eaed] truncate">
                    {item.title}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-[#9aa0a6] mt-1 flex items-center gap-1.5">
                    <span>{item.subtitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{item.durationLabel}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
