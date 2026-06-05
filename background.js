/**
 * background.js — Service Worker (v4)
 *
 * Correctifs majeurs v4 :
 *
 * 1. NE PAS mettre overflow:hidden — cela bloque scrollTo()
 *    À la place : on scrolle normalement, on attend le rendu, on capture.
 *
 * 2. Les éléments fixed/sticky sont masqués APRÈS le scroll (pas avant),
 *    juste avant la capture, puis réaffichés aussitôt après.
 *
 * 3. Mesure de pageH APRÈS un scroll complet jusqu'en bas puis retour haut,
 *    pour forcer le lazy-load initial et obtenir la vraie hauteur.
 *
 * 4. Vérification que window.scrollY correspond bien à la position demandée
 *    (certains sites bornent le scroll max).
 *
 * 5. Assemblage via OffscreenCanvas dans le SW (pas de limite 16 384 px).
 */

const TILE_DELAY   = 350;   // ms après scrollTo avant capture
const LAZY_WAIT    = 1500;  // ms max pour attendre les images lazy

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ─── captureVisibleTab avec retry ─────────────────────────────────────────────
async function captureWithRetry(tabId, windowId, retries = 5) {
  for (let i = 0; i < retries; i++) {
    try {
      await chrome.tabs.update(tabId, { active: true });
      await sleep(60);
      const dataUrl = await new Promise((resolve, reject) => {
        chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, url => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else if (!url) reject(new Error('empty'));
          else resolve(url);
        });
      });
      return dataUrl;
    } catch (err) {
      console.warn(`[BG] captureVisibleTab retry ${i+1}:`, err.message);
      if (i < retries - 1) await sleep(200 * (i + 1));
      else throw err;
    }
  }
}

// ─── Mesure robuste des dimensions (après scroll complet pour forcer lazy) ─────
async function measurePage(tabId) {
  // Scroll jusqu'en bas lentement pour déclencher le lazy-load
  await chrome.scripting.executeScript({
    target: { tabId },
    func: async () => {
      const step = window.innerHeight * 0.8;
      let y = 0;
      while (y < document.documentElement.scrollHeight) {
        window.scrollTo(0, y);
        await new Promise(r => setTimeout(r, 120));
        y += step;
      }
      window.scrollTo(0, 0);
      await new Promise(r => setTimeout(r, 300));
    }
  });

  await sleep(500);

  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      // Plusieurs méthodes pour obtenir la vraie hauteur
      const heights = [
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.offsetHeight,
        document.body.clientHeight,
        document.documentElement.clientHeight,
      ];
      const widths = [
        document.body.scrollWidth,
        document.documentElement.scrollWidth,
        document.body.offsetWidth,
        document.documentElement.offsetWidth,
      ];
      return {
        pageH: Math.max(...heights),
        pageW: Math.max(...widths),
        viewW: window.innerWidth,
        viewH: window.innerHeight,
        dpr:   Math.min(window.devicePixelRatio || 1, 2),
        scrollMaxY: document.documentElement.scrollHeight - window.innerHeight,
      };
    }
  });

  console.log('[BG] Measured page:', result);
  return result;
}

// ─── Masquer/afficher les éléments fixed et sticky ────────────────────────────
async function setFixedVisibility(tabId, hidden) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (hidden) => {
      if (hidden) {
        window.__fpsFixed = [];
        document.querySelectorAll('*').forEach(el => {
          const s = window.getComputedStyle(el);
          if (s.position === 'fixed' || s.position === 'sticky') {
            window.__fpsFixed.push({ el, v: el.style.visibility });
            el.style.visibility = 'hidden';
          }
        });
      } else {
        (window.__fpsFixed || []).forEach(({ el, v }) => el.style.visibility = v);
        delete window.__fpsFixed;
      }
    },
    args: [hidden]
  });
}

// ─── Scroll vers une position et vérifier qu'on y est bien arrivé ─────────────
async function scrollTo(tabId, scrollX, scrollY) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (sx, sy) => window.scrollTo(sx, sy),
    args: [scrollX, scrollY]
  });
  // Attendre le rendu
  await sleep(TILE_DELAY);

  // Vérifier la position réelle (le navigateur peut borner le scroll)
  const [{ result: actual }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => ({ x: Math.round(window.scrollX), y: Math.round(window.scrollY) })
  });
  return actual;
}

// ─── Attendre les images lazy dans le viewport ────────────────────────────────
async function waitForLazy(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (timeout) => {
      const imgs = [...document.querySelectorAll('img[loading="lazy"], img[data-src], img[data-lazy]')]
        .concat([...document.querySelectorAll('img')].filter(img => !img.complete))
        .filter(img => {
          const r = img.getBoundingClientRect();
          return r.top < window.innerHeight * 1.5 && r.bottom > -window.innerHeight * 0.5;
        });
      if (!imgs.length) return Promise.resolve();
      return Promise.race([
        Promise.all(imgs.map(img => new Promise(r => {
          if (img.complete) return r();
          img.addEventListener('load', r, { once: true });
          img.addEventListener('error', r, { once: true });
        }))),
        new Promise(r => setTimeout(r, timeout))
      ]);
    },
    args: [LAZY_WAIT]
  });
}

// ─── Conversion dataUrl → ImageBitmap ─────────────────────────────────────────
async function dataUrlToBitmap(dataUrl) {
  const [header, b64] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)[1];
  const bytes = atob(b64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  const blob = new Blob([arr], { type: mime });
  return createImageBitmap(blob);
}

// ─── Assemblage OffscreenCanvas (sans limite 16 384 px) ───────────────────────
async function assembleTiles(tiles, pageW, pageH, dpr) {
  const W = Math.round(pageW * dpr);
  const H = Math.round(pageH * dpr);
  console.log(`[BG] OffscreenCanvas ${W}×${H}px`);

  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');

  for (const { dataUrl, actualX, actualY, tileW, tileH, captureW, captureH } of tiles) {
    const bitmap = await dataUrlToBitmap(dataUrl);
    const srcW = Math.min(tileW * dpr, bitmap.width);
    const srcH = Math.min(tileH * dpr, bitmap.height);
    ctx.drawImage(
      bitmap,
      0, 0, srcW, srcH,
      actualX * dpr, actualY * dpr, srcW, srcH
    );
    bitmap.close();
  }
  return canvas;
}

// ─── Export OffscreenCanvas → dataUrl ─────────────────────────────────────────
async function exportCanvas(canvas, format, quality) {
  const mime = format === 'jpeg' ? 'image/jpeg'
             : format === 'webp' ? 'image/webp'
             : 'image/png';
  const blob = await canvas.convertToBlob({ type: mime, quality });
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

// ─── Orchestrateur principal ───────────────────────────────────────────────────
async function runCapture(tabId, { format, quality, filename }) {
  const tab = await chrome.tabs.get(tabId);
  const windowId = tab.windowId;

  await chrome.scripting.executeScript({ target: { tabId }, files: ['capture.js'] });
  await sleep(100);

  // 1. Mesurer la page (scroll complet pour forcer lazy-load)
  notify(2, 'Mesure de la page…');
  const { pageW, pageH, viewW, viewH, dpr, scrollMaxY } = await measurePage(tabId);

  const rows = Math.ceil(pageH / viewH);
  const cols = Math.ceil(pageW  / viewW);
  const totalTiles = rows * cols;

  console.log(`[BG] ${pageW}×${pageH}px | view ${viewW}×${viewH} | ${cols}×${rows} tiles | scrollMaxY=${scrollMaxY}`);

  // 2. Capturer tuile par tuile
  const tiles = [];
  let tileIdx = 0;

  // Sauvegarder la position initiale
  const [{ result: initPos }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => ({ x: window.scrollX, y: window.scrollY })
  });

  try {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const targetX = col * viewW;
        const targetY = row * viewH;

        // Scroller (sans overflow:hidden !)
        const actual = await scrollTo(tabId, targetX, targetY);

        // Attendre le lazy-load dans le viewport actuel
        await waitForLazy(tabId);

        // Masquer les fixed/sticky juste avant la capture
        await setFixedVisibility(tabId, true);
        await sleep(80);

        // Capturer
        const dataUrl = await captureWithRetry(tabId, windowId);

        // Réafficher les fixed/sticky
        await setFixedVisibility(tabId, false);

        // Dimensions utiles de cette tuile
        // On utilise la position RÉELLE (actual) pour l'assemblage
        const tileW = Math.min(viewW, pageW - actual.x);
        const tileH = Math.min(viewH, pageH - actual.y);

        tiles.push({
          dataUrl,
          actualX: actual.x,
          actualY: actual.y,
          tileW,
          tileH,
        });

        tileIdx++;
        const pct = Math.round(5 + (tileIdx / totalTiles) * 72);
        notify(pct, `Tuile ${tileIdx}/${totalTiles} (y=${actual.y}px)`);
      }
    }
  } finally {
    // Restaurer scroll et visibilité
    await setFixedVisibility(tabId, false).catch(() => {});
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (x, y) => window.scrollTo(x, y),
      args: [initPos.x, initPos.y]
    }).catch(() => {});
  }

  // 3. Assembler
  notify(80, 'Assemblage…');
  const canvas = await assembleTiles(tiles, pageW, pageH, dpr);

  // 4. Encoder
  notify(93, 'Encodage…');
  const dataUrl = await exportCanvas(canvas, format, quality);

  // 5. Télécharger
  notify(98, 'Téléchargement…');
  await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });

  return { filename };
}

function notify(pct, status) {
  chrome.runtime.sendMessage({ action: 'captureProgress', pct, status }).catch(() => {});
}

// ─── Listener ─────────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'startCapture') {
    const { tabId, format, quality, filename } = msg;
    runCapture(tabId, { format, quality, filename })
      .then(r  => sendResponse({ ok: true,  ...r }))
      .catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
});
