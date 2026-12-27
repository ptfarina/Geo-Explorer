export interface MapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapContext {
  url: string;
  title: string;
  coords?: { lat: number; lon: number };
  zoom?: number;
  place?: string;
  rect?: MapRect;
  viewport?: { width: number; height: number };
}

export function isGoogleMapsUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.hostname === 'maps.google.com') return true;
    if (u.hostname === 'www.google.com' || u.hostname === 'google.com') {
      return u.pathname.startsWith('/maps');
    }
    return false;
  } catch {
    return false;
  }
}

/** Extrai coordenadas, zoom e nome do lugar da URL atual do Google Maps. */
export function parseMapUrl(url: string): Pick<MapContext, 'coords' | 'zoom' | 'place'> {
  const result: Pick<MapContext, 'coords' | 'zoom' | 'place'> = {};
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return result;
  }

  // /maps/@-23.5505,-46.6333,15z
  const atMatch = parsed.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/);
  if (atMatch) {
    result.coords = { lat: Number(atMatch[1]), lon: Number(atMatch[2]) };
    if (atMatch[3]) result.zoom = Number(atMatch[3]);
  }

  // /data=!3d...!4d...!...!3dLAT!4dLON (place pages)
  const data = parsed.searchParams.get('data')
    || parsed.pathname.match(/\/data=([^/?]+)/)?.[1]
    || '';
  if (!result.coords) {
    const dataMatch = data.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (dataMatch) result.coords = { lat: Number(dataMatch[1]), lon: Number(dataMatch[2]) };
  }

  // /maps/place/Nome+do+Local/...
  const placeMatch = parsed.pathname.match(/\/maps\/place\/([^/]+)/);
  if (placeMatch) {
    try {
      result.place = decodeURIComponent(placeMatch[1]).replace(/\+/g, ' ');
    } catch {
      result.place = placeMatch[1];
    }
  }
  if (!result.place && parsed.searchParams.has('q')) {
    result.place = parsed.searchParams.get('q') || undefined;
  }

  return result;
}

export function formatMapContextSummary(ctx: MapContext | null): string {
  if (!ctx) return '';
  const parts: string[] = [];
  if (ctx.place) parts.push(ctx.place);
  if (ctx.coords) parts.push(`${ctx.coords.lat.toFixed(5)}, ${ctx.coords.lon.toFixed(5)}`);
  if (ctx.zoom !== undefined) parts.push(`zoom ${ctx.zoom}`);
  return parts.join(' · ');
}
