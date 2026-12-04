const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  return isValidHexColor(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  if (!isValidHexColor(hex)) return null;
  const clean = hex.slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getAccessibleForeground(backgroundHex: string): '#FFFFFF' | '#0F172A' {
  const whiteContrast = getContrastRatio(backgroundHex, '#FFFFFF');
  const darkContrast = getContrastRatio(backgroundHex, '#0F172A');
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#0F172A';
}

export function darkenHex(hex: string, amount = 0.14): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(rgb.r * (1 - amount));
  const g = clamp(rgb.g * (1 - amount));
  const b = clamp(rgb.b * (1 - amount));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/**
 * Sanitizes institution-provided custom CSS to strip dangerous constructs
 * such as @import, expression(), javascript:, behavior:, and embedded HTML tags.
 */
export function sanitizeCustomCss(rawCss: string): string {
  if (!rawCss) return '';
  return rawCss
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/@charset\b[^;]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/behavior\s*:/gi, '')
    .replace(/-moz-binding\s*:/gi, '')
    .replace(/url\s*\(\s*['"]?\s*data:text\/html[^)]*\)/gi, '')
    .slice(0, 16000)
    .trim();
}

export interface BrandingTokensInput {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  backgroundColor?: string;
  fontFamily?: string;
}

export function buildBrandingCssVariables(tokens: BrandingTokensInput): Record<string, string> {
  const primary = normalizeHexColor(tokens.primaryColor ?? '#172B4D', '#172B4D');
  const interactive = normalizeHexColor(tokens.secondaryColor ?? '#315B91', '#315B91');
  const accent = normalizeHexColor(tokens.accentColor ?? '#2563EB', '#2563EB');
  const bg = normalizeHexColor(tokens.backgroundColor ?? '#F7F8FA', '#F7F8FA');

  const vars: Record<string, string> = {
    '--acedra-primary': primary,
    '--acedra-primary-interactive': interactive,
    '--acedra-primary-hover': darkenHex(interactive, 0.14),
    '--acedra-primary-foreground': getAccessibleForeground(interactive),
    '--acedra-accent': accent,
    '--acedra-accent-foreground': getAccessibleForeground(accent),
  };

  if (tokens.backgroundColor && isValidHexColor(tokens.backgroundColor)) {
    vars['--acedra-bg'] = bg;
  }
  if (tokens.fontFamily && /^[a-zA-Z0-9\s,'"-]{1,80}$/.test(tokens.fontFamily)) {
    vars['--acedra-font-sans'] = tokens.fontFamily;
  }

  return vars;
}
