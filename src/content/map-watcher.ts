import { parseMapUrl, type MapContext, type MapRect } from '../shared/mapContext';

declare const browser: any;

function toRect(el: Element): MapRect | undefined {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return undefined;
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** Localiza o maior painel de mapa visível (canvas/container do Google Maps). */
function findMapRect(): MapRect | undefined {
  const viewportArea = window.innerWidth * window.innerHeight;
  const candidates: Element[] = [
    ...document.querySelectorAll('[role="application"]'),
    ...document.querySelectorAll('.gm-style, #map, #map-canvas, .gm-style > div'),
    ...document.querySelectorAll('canvas'),
  ];

  let best: MapRect | undefined;
  let bestArea = viewportArea * 0.2;
  const seen = new Set<Element>();

  for (const el of candidates) {
    if (seen.has(el)) continue;
    seen.add(el);
    const rect = toRect(el);
    if (!rect) continue;
    const clippedW = Math.min(rect.x + rect.width, window.innerWidth) - Math.max(rect.x, 0);
    const clippedH = Math.min(rect.y + rect.height, window.innerHeight) - Math.max(rect.y, 0);
    if (clippedW <= 0 || clippedH <= 0) continue;
    const area = clippedW * clippedH;
    if (area > bestArea) {
      bestArea = area;
      best = {
        x: Math.max(rect.x, 0) + window.scrollX,
        y: Math.max(rect.y, 0) + window.scrollY,
        width: clippedW,
        height: clippedH,
      };
    }
  }
  return best;
}

function collectContext(): MapContext {
  return {
    url: location.href,
    title: document.title,
    ...parseMapUrl(location.href),
    rect: findMapRect(),
    viewport: { width: window.innerWidth, height: window.innerHeight },
  };
}

let lastSignature = '';

async function pushIfChanged(): Promise<void> {
  const signature = `${location.href}|${document.title}`;
  if (signature === lastSignature) return;
  lastSignature = signature;
  try {
    await browser.runtime.sendMessage({ type: 'MAP_PAGE_UPDATE', context: collectContext() });
  } catch {
    // extensão descarregada ou sem listener ativo
  }
}

browser.runtime.onMessage.addListener((msg: any) => {
  if (msg?.type === 'GET_MAP_CONTEXT') {
    return Promise.resolve({ ok: true, context: collectContext() });
  }
  if (msg?.type === 'PING') {
    return Promise.resolve({ ok: true });
  }
  return undefined;
});

window.addEventListener('hashchange', () => void pushIfChanged());
window.addEventListener('popstate', () => void pushIfChanged());
window.setInterval(() => void pushIfChanged(), 1500);
void pushIfChanged();
