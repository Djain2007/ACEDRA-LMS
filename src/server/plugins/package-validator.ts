import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { z } from 'zod';

export const MAX_PLUGIN_ARCHIVE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PLUGIN_FILES = 100;
export const MAX_PLUGIN_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_COMPRESSION_RATIO = 50;

export const PLUGIN_PERMISSION_ALLOWLIST = [
  'logger',
  'config.read',
  'courses.read',
  'courses.write',
  'users.read',
  'enrollments.read',
  'certificates.read',
  'analytics.write',
  'webhooks.outbound',
  'activity.render',
  'ui.widget',
] as const;

export const PLUGIN_HOOK_ALLOWLIST = [
  'onInstall',
  'onEnable',
  'onDisable',
  'onEvent',
  'renderActivity',
  'onCertificateIssued',
] as const;

const DISALLOWED_EXTENSIONS = ['.exe', '.dll', '.so', '.dylib', '.sh', '.bat', '.cmd', '.ps1', '.msi', '.bin'];

const FORBIDDEN_CODE_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'child_process access', pattern: /\bchild_process\b/ },
  { label: 'fs module access', pattern: /require\s*\(\s*['"](?:node:)?fs(?:\/promises)?['"]\s*\)/ },
  { label: 'network socket access', pattern: /require\s*\(\s*['"](?:node:)?(?:net|dgram|tls|http|https)['"]\s*\)/ },
  { label: 'process global access', pattern: /\bprocess\.(?:env|exit|kill|binding|mainModule)\b/ },
  { label: 'dynamic code eval', pattern: /\beval\s*\(|new\s+Function\s*\(/ },
  { label: 'host directory leakage', pattern: /\b(?:__dirname|__filename|globalThis\.process)\b/ },
];

export const pluginManifestSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'Plugin ID must be lowercase alphanumeric with hyphens'),
  name: z.string().min(2).max(100),
  version: z.string().regex(/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/, 'Version must follow strict semver (e.g., 1.0.0)'),
  description: z.string().min(4).max(500),
  author: z.string().min(2).max(120),
  license: z.string().min(2).max(60).default('Apache-2.0'),
  minAcedraVersion: z.string().regex(/^\d+\.\d+\.\d+$/, 'minAcedraVersion must follow semver').default('1.0.0'),
  category: z.string().min(2).max(60).default('Extension'),
  entry: z.string().min(1).max(120).default('index.js'),
  permissions: z.array(z.enum(PLUGIN_PERMISSION_ALLOWLIST)).default(['logger']),
  hooks: z.array(z.enum(PLUGIN_HOOK_ALLOWLIST)).default([]),
  dependencies: z.array(z.string()).default([]),
  settingsSchema: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        type: z.enum(['text', 'boolean', 'number', 'secret']),
        default: z.unknown().optional(),
      }),
    )
    .default([]),
});

export type PluginManifest = z.infer<typeof pluginManifestSchema>;

export interface ZipEntryData {
  name: string;
  content: Buffer;
}

export interface PluginValidationResult {
  valid: boolean;
  checksumSha256: string;
  manifest: PluginManifest | null;
  entrySource: string | null;
  fileList: string[];
  totalUncompressedBytes: number;
  errors: string[];
  warnings: string[];
}

function isSafeArchivePath(rawName: string): { safe: boolean; reason?: string } {
  if (!rawName || rawName.length > 250) return { safe: false, reason: 'Invalid file name length' };
  if (rawName.includes('\\')) return { safe: false, reason: `Backslashes disallowed in archive path: ${rawName}` };
  if (rawName.startsWith('/') || /^[a-zA-Z]:/.test(rawName)) {
    return { safe: false, reason: `Absolute path disallowed: ${rawName}` };
  }
  const parts = rawName.split('/');
  if (parts.some((p) => p === '..' || p === '.')) {
    return { safe: false, reason: `Path traversal segment disallowed: ${rawName}` };
  }
  return { safe: true };
}

export function extractZipEntries(zipBuffer: Buffer): ZipEntryData[] {
  if (zipBuffer.length < 22) {
    throw new Error('Archive is too small to be a valid ZIP file.');
  }
  if (zipBuffer.length > MAX_PLUGIN_ARCHIVE_BYTES) {
    throw new Error(`Archive exceeds maximum size limit of ${MAX_PLUGIN_ARCHIVE_BYTES / (1024 * 1024)} MB.`);
  }

  // Locate End of Central Directory (0x06054b50) scanning backwards
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Missing ZIP End-of-Central-Directory signature.');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_PLUGIN_FILES) {
    throw new Error(`Archive exceeds maximum entry limit (${MAX_PLUGIN_FILES}).`);
  }

  const entries: ZipEntryData[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;
  let actualInflatedTotal = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Corrupt ZIP Central Directory header.');
    }

    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const externalAttr = zipBuffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const fileName = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    // Check symlink via POSIX file mode upper bits (0o120000)
    const unixMode = (externalAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`Symbolic links are strictly forbidden in plugin archives: ${fileName}`);
    }

    if (fileName.endsWith('/')) {
      continue;
    }

    const pathCheck = isSafeArchivePath(fileName);
    if (!pathCheck.safe) {
      throw new Error(pathCheck.reason ?? 'Unsafe archive path');
    }

    const lower = fileName.toLowerCase();
    for (const ext of DISALLOWED_EXTENSIONS) {
      if (lower.endsWith(ext)) {
        throw new Error(`Disallowed executable/binary file type inside plugin package: ${fileName}`);
      }
    }

    if (compressedSize > 0 && uncompressedSize / Math.max(1, compressedSize) > MAX_COMPRESSION_RATIO) {
      throw new Error(`Suspicious compression ratio detected in ${fileName} (ZIP bomb protection).`);
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_PLUGIN_UNCOMPRESSED_BYTES) {
      throw new Error('Total uncompressed plugin size exceeds 20 MB limit.');
    }

    if (localHeaderOffset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Corrupt local file header for ${fileName}`);
    }

    const lhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) {
      throw new Error(`Truncated compressed payload for ${fileName}`);
    }

    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
    let content: Buffer;
    if (method === 0) {
      content = Buffer.from(compressedSlice);
    } else if (method === 8) {
      const remainingBudget = MAX_PLUGIN_UNCOMPRESSED_BYTES - actualInflatedTotal;
      if (remainingBudget <= 0) {
        throw new Error('Total uncompressed plugin size exceeds 20 MB limit.');
      }
      content = zlib.inflateRawSync(compressedSlice, { maxOutputLength: remainingBudget });
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${fileName}`);
    }

    actualInflatedTotal += content.byteLength;
    if (actualInflatedTotal > MAX_PLUGIN_UNCOMPRESSED_BYTES) {
      throw new Error('Total uncompressed plugin size exceeds 20 MB limit.');
    }

    entries.push({ name: fileName, content });
  }

  return entries;
}

export function validatePluginZip(zipBuffer: Buffer): PluginValidationResult {
  const checksumSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
  const errors: string[] = [];
  const warnings: string[] = [];

  let entries: ZipEntryData[] = [];
  try {
    entries = extractZipEntries(zipBuffer);
  } catch (err) {
    return {
      valid: false,
      checksumSha256,
      manifest: null,
      entrySource: null,
      fileList: [],
      totalUncompressedBytes: 0,
      errors: [err instanceof Error ? err.message : 'ZIP validation failed'],
      warnings,
    };
  }

  const fileList = entries.map((e) => e.name);
  const totalUncompressedBytes = entries.reduce((sum, e) => sum + e.content.length, 0);

  const manifestEntry = entries.find((e) => e.name === 'manifest.json');
  if (!manifestEntry) {
    errors.push('Missing required root manifest.json file.');
    return {
      valid: false,
      checksumSha256,
      manifest: null,
      entrySource: null,
      fileList,
      totalUncompressedBytes,
      errors,
      warnings,
    };
  }

  let parsedManifest: PluginManifest | null = null;
  try {
    const rawJson = JSON.parse(manifestEntry.content.toString('utf8'));
    const res = pluginManifestSchema.safeParse(rawJson);
    if (!res.success) {
      errors.push(
        `Invalid manifest.json: ${res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    } else {
      parsedManifest = res.data;
    }
  } catch {
    errors.push('manifest.json is not valid JSON.');
  }

  let entrySource: string | null = null;
  if (parsedManifest) {
    const cleanEntryPath = parsedManifest.entry.replace(/^\.\//, '');
    const entryFile = entries.find((e) => e.name === cleanEntryPath);
    if (!entryFile) {
      errors.push(`Declared entry file "${parsedManifest.entry}" not found inside ZIP package.`);
    } else if (!cleanEntryPath.endsWith('.js')) {
      errors.push('Plugin sandbox entry file must have a .js extension.');
    } else {
      entrySource = entryFile.content.toString('utf8');
    }

    if (parsedManifest.permissions.includes('webhooks.outbound')) {
      warnings.push('Plugin declares outbound webhook permission; URLs remain constrained by SSRF rules.');
    }
  }

  // Static security scan on all JS files
  for (const e of entries) {
    if (e.name.endsWith('.js') || e.name.endsWith('.mjs') || e.name.endsWith('.cjs')) {
      const code = e.content.toString('utf8');
      for (const rule of FORBIDDEN_CODE_PATTERNS) {
        if (rule.pattern.test(code)) {
          errors.push(`Security violation in ${e.name}: forbidden ${rule.label} detected.`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    checksumSha256,
    manifest: parsedManifest,
    entrySource,
    fileList,
    totalUncompressedBytes,
    errors,
    warnings,
  };
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure-JS Store/Deflate ZIP builder for plugin packaging, downloads, and automated security tests.
 */
export function buildZipBuffer(entries: Array<{ name: string; content: string | Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.name, 'utf8');
    const raw = typeof item.content === 'string' ? Buffer.from(item.content, 'utf8') : item.content;
    const compressed = zlib.deflateRawSync(raw);
    const sum = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(sum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(0x0314, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(8, 10);
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(sum, 16);
    cdHeader.writeUInt32LE(compressed.length, 20);
    cdHeader.writeUInt32LE(raw.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    cdHeader.writeUInt32LE(offset, 42);

    centralParts.push(cdHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuffer, eocd]);
}
