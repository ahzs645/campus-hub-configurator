// Configuration encoding/decoding utilities for URL-based config
import {
  normalizeCounterTheme,
  normalizeVisibilityCondition,
  normalizeWidgetAppearance,
  type SimpleVisibilityCondition,
  type WidgetAppearance,
} from '@firstform/campus-hub-widget-sdk';

export interface WidgetConfig {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
  props?: Record<string, unknown>;
  comingSoon?: boolean;
  visibilityCondition?: SimpleVisibilityCondition;
  /** Colours of this widget alone. Unset follows the display. */
  appearance?: WidgetAppearance;
}

export interface LogoConfig {
  type: 'svg' | 'url';
  value: string;
}

export interface DisplayConfig {
  layout: WidgetConfig[];
  theme: {
    primary: string;
    accent: string;
    background: string;
  };
  /**
   * Colours for the other tone: dark when `theme` is light, and the reverse.
   * Unset derives them from `theme`.
   */
  counterTheme?: { primary: string; accent: string; background: string };
  schoolName: string;
  tickerEnabled: boolean;
  comingSoon?: boolean;
  gridRows?: number;
  gridCols?: number;
  logo?: LogoConfig;
  aspectRatio?: number;
  /** Widgets touch each other and the screen's edges, with square corners. */
  gapless?: boolean;
  /**
   * Legacy per-display proxy. Kept so saved configs round-trip, but not
   * applied: widgets use the deployment-wide VITE_CORS_PROXY_URL.
   */
  corsProxy?: string;
}

export type ShareUrlMode = 'fullscreen' | 'edit';

// Lazy-loaded codecs — only imported when encode/decode is actually called
let _configCodec: any;
let _legacyLzConfigCodec: any;

async function getConfigCodec() {
  if (!_configCodec) {
    const { default: createWebShareEngine } = await import('@firstform/json-url/web-share');
    _configCodec = createWebShareEngine<DisplayConfig>({ maxLength: 100_000 });
  }
  return _configCodec;
}

async function getLegacyLzConfigCodec() {
  if (!_legacyLzConfigCodec) {
    const { default: createWebShareEngine } = await import('@firstform/json-url/web-share');
    _legacyLzConfigCodec = createWebShareEngine<DisplayConfig>({
      codecs: ['lz'],
      defaultCodec: 'lz',
      alwaysPrefix: false,
      maxLength: 100_000,
    });
  }
  return _legacyLzConfigCodec;
}

export const DEFAULT_CONFIG: DisplayConfig = {
  layout: [
    { id: 'clock-1', type: 'clock', x: 10, y: 0, w: 2, h: 1 },
    { id: 'poster-1', type: 'poster-carousel', x: 0, y: 1, w: 8, h: 5, props: { rotationSeconds: 10 } },
    { id: 'events-1', type: 'events-list', x: 8, y: 1, w: 4, h: 3 },
    { id: 'news-ticker-1', type: 'news-ticker', x: 0, y: 7, w: 12, h: 1 },
  ],
  theme: {
    primary: '#035642',
    accent: '#B79527',
    background: '#022b21',
  },
  schoolName: 'Campus Hub',
  tickerEnabled: true,
  gridRows: 8,
};

// Base path is no longer used - site runs at root domain
export const getBasePath = (): string => '';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function normalizeConfig(raw: unknown): DisplayConfig {
  const safe = isRecord(raw) ? raw : {};
  const rawLayout = Array.isArray(safe.layout) ? safe.layout : DEFAULT_CONFIG.layout;
  const layout = rawLayout.map((candidate, index) => {
    const item = isRecord(candidate) ? candidate : {};
    const type = typeof item.type === 'string' ? item.type : 'clock';
    return {
      id: typeof item.id === 'string' ? item.id : `${type}-${index}`,
      type,
      x: finiteNumber(item.x, 0),
      y: finiteNumber(item.y, 0),
      w: finiteNumber(item.w, 1),
      h: finiteNumber(item.h, 1),
      zIndex:
        typeof item.zIndex === 'number' && Number.isFinite(item.zIndex)
          ? Math.trunc(item.zIndex)
          : index,
      props: isRecord(item.props) ? item.props : undefined,
      comingSoon: item.comingSoon === true ? true : undefined,
      visibilityCondition: normalizeVisibilityCondition(item.visibilityCondition),
      appearance: normalizeWidgetAppearance(item.appearance),
    };
  });
  const tickerEnabled = layout.some((item) => item.type === 'news-ticker');
  const rawTheme = isRecord(safe.theme) ? safe.theme : {};

  return {
    layout,
    theme: {
      primary:
        typeof rawTheme.primary === 'string'
          ? rawTheme.primary
          : DEFAULT_CONFIG.theme.primary,
      accent:
        typeof rawTheme.accent === 'string'
          ? rawTheme.accent
          : DEFAULT_CONFIG.theme.accent,
      background:
        typeof rawTheme.background === 'string'
          ? rawTheme.background
          : DEFAULT_CONFIG.theme.background,
    },
    counterTheme: normalizeCounterTheme(safe.counterTheme),
    schoolName:
      typeof safe.schoolName === 'string' && safe.schoolName.trim().length > 0
        ? safe.schoolName
        : DEFAULT_CONFIG.schoolName,
    tickerEnabled,
    comingSoon: safe.comingSoon === true ? true : undefined,
    gapless: safe.gapless === true ? true : undefined,
    gridRows:
      typeof safe.gridRows === 'number' && Number.isFinite(safe.gridRows)
        ? safe.gridRows
        : DEFAULT_CONFIG.gridRows,
    gridCols:
      typeof safe.gridCols === 'number' && Number.isFinite(safe.gridCols)
        ? safe.gridCols
        : undefined,
    logo:
      isRecord(safe.logo) &&
      (safe.logo.type === 'svg' || safe.logo.type === 'url') &&
      typeof safe.logo.value === 'string' &&
      safe.logo.value.trim().length > 0
        ? { type: safe.logo.type, value: safe.logo.value }
        : undefined,
    aspectRatio:
      typeof safe.aspectRatio === 'number' && Number.isFinite(safe.aspectRatio) && safe.aspectRatio > 0
        ? safe.aspectRatio
        : undefined,
    corsProxy:
      typeof safe.corsProxy === 'string' && safe.corsProxy.trim().length > 0
        ? safe.corsProxy
        : undefined,
  };
}

const decodeBase64Url = (encoded: string): string | null => {
  try {
    let base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(base64, 'base64').toString('utf-8');
    }
    if (typeof atob !== 'undefined') {
      const binary = atob(base64);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    return null;
  } catch {
    return null;
  }
};

export async function encodeConfig(config: DisplayConfig): Promise<string> {
  try {
    const codec = await getConfigCodec();
    return await codec.compress(config);
  } catch {
    return '';
  }
}

export async function decodeConfig(encoded: string): Promise<DisplayConfig | null> {
  try {
    const codec = await getConfigCodec();
    const decoded = await codec.decompress(encoded, { deURI: true });
    return normalizeConfig(decoded);
  } catch {
    try {
      const legacyCodec = await getLegacyLzConfigCodec();
      const decoded = await legacyCodec.decompress(encoded, { deURI: true });
      return normalizeConfig(decoded);
    } catch {
      try {
        const json = decodeBase64Url(encoded);
        if (!json) return null;
        return normalizeConfig(JSON.parse(json) as DisplayConfig);
      } catch {
        return null;
      }
    }
  }
}

/** Check whether a widget fits entirely within the grid bounds. */
export function isWidgetInBounds(
  widget: WidgetConfig,
  cols: number,
  rows: number,
): boolean {
  return (
    widget.x >= 0 &&
    widget.y >= 0 &&
    widget.x + widget.w <= cols &&
    widget.y + widget.h <= rows
  );
}

/** Return a copy of the config with only in-bounds widgets. */
export function filterInBoundsLayout(config: DisplayConfig): DisplayConfig {
  const cols = config.gridCols ?? 12;
  const rows = config.gridRows ?? 8;
  const layout = config.layout.filter((w) => isWidgetInBounds(w, cols, rows));
  return {
    ...config,
    layout,
    tickerEnabled: layout.some((w) => w.type === 'news-ticker'),
  };
}

export async function generateSharePath(
  config: DisplayConfig,
  mode: ShareUrlMode = 'fullscreen',
): Promise<string> {
  const exported = filterInBoundsLayout(config);
  const encoded = await encodeConfig(exported);
  const basePath = getBasePath();
  const path = mode === 'edit' ? '/configure' : '/preview';
  return `${basePath}${path}?config=${encoded}`;
}

// Generate a shareable URL with the config
export async function generateShareUrl(
  config: DisplayConfig,
  origin: string,
  mode: ShareUrlMode = 'fullscreen',
): Promise<string> {
  const sharePath = await generateSharePath(config, mode);
  return `${origin}${sharePath}`;
}
