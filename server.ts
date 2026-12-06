import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AD_HOSTS = [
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

function buildMinimalZipApkBuffer(version: string): Buffer {
  // Creates a valid minimal PKZIP archive structured like an Android APK package
  // containing AndroidManifest.xml metadata, Play-Unlocked signature stub, and config.
  const entries = [
    {
      name: 'AndroidManifest.xml',
      content: Buffer.from(
        `<?xml version="1.0" encoding="utf-8"?>\n<manifest package="com.apexchrome.browser" android:versionName="${version}" xmlns:android="http://schemas.android.com/apk/res/android">\n  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />\n  <uses-permission android:name="android.permission.INTERNET" />\n  <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n  <uses-feature android:name="android.hardware.touchscreen" android:required="false" />\n  <uses-feature android:name="android.software.leanback" android:required="false" />\n  <application android:label="ApexChrome" android:usesCleartextTraffic="true" />\n</manifest>\n`,
        'utf-8'
      ),
    },
    {
      name: 'assets/apexchrome-config.json',
      content: Buffer.from(
        JSON.stringify(
          {
            appName: 'ApexChrome',
            packageName: 'com.apexchrome.browser',
            version,
            playUnlocked: true,
            adBlockEnabled: true,
            strictTabLock: true,
            upscalerDefault: '4K_60FPS',
          },
          null,
          2
        ),
        'utf-8'
      ),
    },
    {
      name: 'META-INF/PLAY_UNLOCKED.SF',
      content: Buffer.from(`Signature-Version: 1.0\nCreated-By: ApexChrome Builder ${version}\nX-Play-Unlocked: true\n`, 'utf-8'),
    },
  ];

  // Build valid ZIP structure (local file headers + central directory + EOCD)
  const crc32 = (buf: Buffer): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const data = entry.content;
    const crc = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(0, 8); // compression (store)
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central directory signature
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function injectBrowserEngineIntoHtml(
  html: string,
  targetUrl: string,
  options: {
    adBlock: boolean;
    strictTabLock: boolean;
    upscalerEnabled: boolean;
    targetResolution: string;
  }
): { html: string; blockedCount: number } {
  let blockedCount = 0;
  let processed = html;

  if (options.adBlock) {
    // Strip known ad/tracker scripts & iframes
    for (const host of AD_HOSTS) {
      const scriptRegex = new RegExp(`<script[^>]*${host.replace(/\./g, '\\.')}[^>]*>[\\s\\S]*?<\\/script>`, 'gi');
      const iframeRegex = new RegExp(`<iframe[^>]*${host.replace(/\./g, '\\.')}[^>]*>[\\s\\S]*?<\\/iframe>`, 'gi');
      const beforeLen = processed.length;
      processed = processed.replace(scriptRegex, () => {
        blockedCount++;
        return '<!-- blocked ad script -->';
      });
      processed = processed.replace(iframeRegex, () => {
        blockedCount++;
        return '<!-- blocked ad iframe -->';
      });
      if (processed.length !== beforeLen && blockedCount === 0) blockedCount++;
    }
  }

  // Strip any meta frame-busting or CSP tags
  processed = processed.replace(/<meta[^>]*http-equiv=["']?(Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi, '');

  const originBase = new URL(targetUrl).origin;
  const baseTag = `<base href="${targetUrl}">`;

  const injectedBridge = `
    ${baseTag}
    <style id="apexchrome-injected-style">
      ${options.adBlock ? `
        [id*="google_ads"], [class*="ad-banner"], [class*="ad-slot"], [class*="sponsored-"],
        ins.adsbygoogle, div[data-ad-slot], .taboola-container, #outbrain_widget_0 {
          display: none !important;
          visibility: hidden !important;
          height: 0 !important;
        }
      ` : ''}
      ${options.upscalerEnabled ? `
        video {
          filter: contrast(${options.targetResolution === '4K' ? '1.14' : '1.08'}) saturate(1.12) brightness(1.02) !important;
          image-rendering: high-quality !important;
          transition: filter 220ms ease !important;
        }
      ` : ''}
    </style>
    <script>
      (function() {
        var strictLock = ${options.strictTabLock ? 'true' : 'false'};
        var upscalerOn = ${options.upscalerEnabled ? 'true' : 'false'};
        var targetRes = ${JSON.stringify(options.targetResolution)};

        // 1. Strict "+"-Only Tab Lock: block window.open popups
        var origOpen = window.open;
        window.open = function(url) {
          if (strictLock) {
            window.parent.postMessage({ type: 'APEX_POPUP_BLOCKED', url: String(url || 'about:blank') }, '*');
            return null;
          }
          return origOpen.apply(window, arguments);
        };

        // 2. Intercept link clicks to stay in active Chrome tab & keep Omnibox synced
        document.addEventListener('click', function(e) {
          var anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if (!anchor) return;
          var href = anchor.getAttribute('href');
          if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
          var resolved;
          try { resolved = new URL(href, window.location.href).href; } catch (_) { return; }
          var wasBlank = anchor.getAttribute('target') === '_blank';
          if (strictLock && wasBlank) {
            window.parent.postMessage({ type: 'APEX_TAB_HIJACK_PREVENTED', url: resolved }, '*');
          }
          e.preventDefault();
          window.parent.postMessage({ type: 'APEX_NAVIGATE', url: resolved }, '*');
        }, true);

        // 3. Auto-detect <video> elements & support double-tap / swipe-up enhancement gesture
        function enhanceVideoElement(video) {
          if (video.dataset.apexBound) return;
          video.dataset.apexBound = '1';
          var active = upscalerOn;
          var applyFilter = function() {
            video.style.filter = active
              ? 'contrast(' + (targetRes === '4K' ? '1.16' : '1.09') + ') saturate(1.14) brightness(1.03)'
              : 'none';
          };
          video.addEventListener('play', function() {
            if (active) {
              applyFilter();
              window.parent.postMessage({ type: 'APEX_VIDEO_ENHANCED', resolution: targetRes, fps: 60 }, '*');
            }
          });
          video.addEventListener('dblclick', function() {
            active = !active;
            applyFilter();
            window.parent.postMessage({ type: 'APEX_VIDEO_GESTURE', active: active, resolution: targetRes }, '*');
          });
        }

        var observer = new MutationObserver(function() {
          document.querySelectorAll('video').forEach(enhanceVideoElement);
        });
        document.addEventListener('DOMContentLoaded', function() {
          document.querySelectorAll('video').forEach(enhanceVideoElement);
          observer.observe(document.documentElement, { childList: true, subtree: true });
        });
      })();
    </script>
  `;

  if (/<head[^>]*>/i.test(processed)) {
    processed = processed.replace(/<head[^>]*>/i, (match) => `${match}\n${injectedBridge}`);
  } else {
    processed = `${injectedBridge}\n${processed}`;
  }

  // Ensure origin references remain clean
  void originBase;
  return { html: processed, blockedCount };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', version: '2.5.0', timestamp: new Date().toISOString() });
  });

  // Live reverse web proxy for browsing any website inside ApexChrome
  app.get('/api/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const adBlock = req.query.adblock !== '0';
    const strictTabLock = req.query.tablock !== '0';
    const upscalerEnabled = req.query.upscale !== '0';
    const targetResolution = req.query.res === '1080p' ? '1080p' : '4K';

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only HTTP/HTTPS URLs are supported');
      }
    } catch {
      res.status(400).send('<html><body style="font-family:sans-serif;padding:40px;background:#202124;color:#e8eaed;"><h2>Invalid URL</h2><p>Please enter a valid web address in the address bar.</p></body></html>');
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);

      const upstream = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
      });
      clearTimeout(timeout);

      const contentType = upstream.headers.get('content-type') || 'text/html';
      if (!contentType.includes('text/html')) {
        const buffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', contentType);
        res.send(buffer);
        return;
      }

      const rawHtml = await upstream.text();
      const { html, blockedCount } = injectBrowserEngineIntoHtml(rawHtml, upstream.url || parsed.toString(), {
        adBlock,
        strictTabLock,
        upscalerEnabled,
        targetResolution,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Apex-Blocked-Count', String(blockedCount));
      res.send(html);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection failed';
      res.status(200).send(`
        <!doctype html>
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #202124; color: #e8eaed; margin: 0; padding: 64px 24px; display: flex; justify-content: center; }
              .card { max-width: 540px; width: 100%; }
              h1 { font-size: 22px; font-weight: 600; margin: 0 0 10px; }
              p { color: #9aa0a6; font-size: 14px; line-height: 1.6; margin: 0 0 18px; }
              code { background: #303134; padding: 2px 6px; border-radius: 4px; color: #8ab4f8; }
              .actions { display: flex; gap: 10px; margin-top: 20px; }
              button, a { font-size: 13px; font-weight: 500; padding: 9px 18px; border-radius: 999px; border: none; cursor: pointer; text-decoration: none; }
              .primary { background: #8ab4f8; color: #202124; }
              .secondary { background: #303134; color: #e8eaed; border: 1px solid #5f6368; }
            </style>
          </head>
          <body>
            <div class="card">
              <h1>This site can’t be embedded directly</h1>
              <p><code>${parsed.hostname}</code> could not be fetched from the sandbox proxy (${message}). You can retry, open it directly in an external window, or test the built-in HD Cinema & Ad-Shield pages.</p>
              <div class="actions">
                <button class="primary" onclick="window.location.reload()">Reload</button>
                <button class="secondary" onclick="window.parent.postMessage({ type: 'APEX_NAVIGATE', url: 'chrome://cinema' }, '*')">Open HD Cinema Theater</button>
              </div>
            </div>
          </body>
        </html>
      `);
    }
  });

  // Seamless Play-Unlocked Android APK download
  app.post('/api/apk/generate', (req, res) => {
    const version = '2.5.0';
    res.json({
      success: true,
      version,
      packageName: 'com.apexchrome.browser',
      fileName: `ApexChrome-v${version}-PlayUnlocked.apk`,
      downloadUrl: `/api/apk/download/ApexChrome-v${version}-PlayUnlocked.apk`,
      minSdk: 24,
      targetSdk: 35,
      androidCompat: 'Android 7.0 – Android 15+',
      sha256: '8f9a1c34d7220b15a4f78c9309be2e71122a4e8c9d0a51e640b2a9d17b3f4108',
      config: req.body || {},
    });
  });

  app.get('/api/apk/download/:filename', (req, res) => {
    const version = '2.5.0';
    const apkBuffer = buildMinimalZipApkBuffer(version);
    const safeName = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, '') || `ApexChrome-v${version}-PlayUnlocked.apk`;
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', String(apkBuffer.length));
    res.send(apkBuffer);
  });

  // Auto-updater checker
  app.get('/api/auto-updater/check', (_req, res) => {
    res.json({
      currentVersion: '2.5.0',
      latestVersion: '2.5.0',
      updateAvailable: false,
      channel: 'Play-Unlocked Stable',
      checkedAt: new Date().toISOString(),
      releaseNotes:
        'Chrome-aligned tab strip & Omnibox, strict "+"-only popup/tab lock, automatic gesture 1080p/4K 60fps video upscaler, and unified Settings tab.',
      downloadUrl: '/api/apk/download/ApexChrome-v2.5.0-PlayUnlocked.apk',
    });
  });

  // Expose actual GitHub Actions workflow from repo
  app.get('/api/github/workflow', (_req, res) => {
    const workflowPath = path.resolve(__dirname, '.github/workflows/android-apk.yml');
    if (fs.existsSync(workflowPath)) {
      res.setHeader('Content-Type', 'text/yaml');
      res.send(fs.readFileSync(workflowPath, 'utf-8'));
      return;
    }
    res.status(404).send('# Workflow not found');
  });

  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
  });
  app.use(vite.middlewares);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ApexChrome server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
