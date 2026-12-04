import net from 'node:net';

export function sanitizeHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(?:href|src|action)\s*=\s*(['"])\s*(?:javascript|vbscript|data:text\/html)[^'"]*\1/gi, 'href="#"');
}

export function sanitizeSvg(svg: string): string {
  return sanitizeHtml(svg)
    .replace(/<foreignObject\b[^<]*(?:(?!<\/foreignObject>)<[^<]*)*<\/foreignObject>/gi, '')
    .replace(/xlink:href\s*=\s*(['"])\s*javascript:[^'"]*\1/gi, '');
}

function isPrivateOrLocalIp(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (bare === 'localhost' || bare === 'localhost.localdomain' || bare.endsWith('.local') || bare.endsWith('.internal')) {
    return true;
  }

  const ipVersion = net.isIP(bare);
  if (ipVersion === 4) {
    const parts = bare.split('.').map((n) => Number(n));
    const [a, b] = parts as [number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }

  if (ipVersion === 6) {
    if (bare === '::1' || bare === '::') return true;
    if (bare.startsWith('fc') || bare.startsWith('fd') || bare.startsWith('fe80')) return true;
    if (bare.startsWith('::ffff:')) {
      return isPrivateOrLocalIp(bare.slice(7));
    }
  }

  return false;
}

export function validateSafeExternalUrl(
  rawUrl: string,
  options?: { allowRelative?: boolean },
): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: true };

  if (options?.allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return { valid: true };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Malformed URL' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: `Disallowed URL scheme: ${parsed.protocol}` };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Credentials embedded in URL are disallowed' };
  }

  if (isPrivateOrLocalIp(parsed.hostname)) {
    return { valid: false, reason: `Private, loopback, or link-local destination blocked (SSRF guard): ${parsed.hostname}` };
  }

  return { valid: true };
}

export function escapeHtmlText(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
