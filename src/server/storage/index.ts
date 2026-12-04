import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDb } from '@/server/db';
import { files } from '@/server/db/schema';
import { eq } from 'drizzle-orm';

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/xml',
  'text/xml',
  'application/zip',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export interface StorageAdapter {
  driver: 'local' | 's3';
  put(key: string, buffer: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export class LocalStorageAdapter implements StorageAdapter {
  driver = 'local' as const;
  private baseDir: string;

  constructor(baseDir?: string) {
    const raw = baseDir ?? process.env.ACEDRA_STORAGE_LOCAL_PATH ?? './.data/uploads';
    this.baseDir = path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
  }

  private safeResolve(key: string): string {
    const normalized = path.normalize(key).replace(/^(\.\.[/\\])+/, '');
    const resolved = path.resolve(this.baseDir, normalized);
    const rel = path.relative(this.baseDir, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('Invalid storage path traversal attempt');
    }
    return resolved;
  }

  async put(key: string, buffer: Buffer): Promise<void> {
    const fullPath = this.safeResolve(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
  }

  async get(key: string): Promise<Buffer> {
    const fullPath = this.safeResolve(key);
    return fs.readFile(fullPath);
  }

  async delete(key: string): Promise<void> {
    const fullPath = this.safeResolve(key);
    await fs.rm(fullPath, { force: true });
  }
}

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  forcePathStyle?: boolean;
}

export class S3StorageAdapter implements StorageAdapter {
  driver = 's3' as const;
  private cfg: S3Config;

  constructor(cfg: S3Config) {
    this.cfg = cfg;
  }

  private buildObjectUrl(key: string): { url: URL; host: string; canonicalUri: string } {
    const endpointUrl = new URL(this.cfg.endpoint);
    const cleanKey = key.replace(/^\/+/, '');
    if (this.cfg.forcePathStyle !== false) {
      const canonicalUri = `/${this.cfg.bucket}/${cleanKey}`;
      const url = new URL(`${endpointUrl.origin}${canonicalUri}`);
      return { url, host: endpointUrl.host, canonicalUri };
    }
    const host = `${this.cfg.bucket}.${endpointUrl.host}`;
    const canonicalUri = `/${cleanKey}`;
    const url = new URL(`${endpointUrl.protocol}//${host}${canonicalUri}`);
    return { url, host, canonicalUri };
  }

  private signRequest(method: string, key: string, payloadHash: string, contentType?: string) {
    const { url, host, canonicalUri } = this.buildObjectUrl(key);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);

    const headers: Record<string, string> = {
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) headers['content-type'] = contentType;

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const credentialScope = `${dateStamp}/${this.cfg.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const hmac = (k: Buffer | string, data: string) => crypto.createHmac('sha256', k).update(data).digest();
    const kDate = hmac(`AWS4${this.cfg.secretKey}`, dateStamp);
    const kRegion = hmac(kDate, this.cfg.region);
    const kService = hmac(kRegion, 's3');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    headers.Authorization = `AWS4-HMAC-SHA256 Credential=${this.cfg.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    return { url: url.toString(), headers };
  }

  async put(key: string, buffer: Buffer, contentType: string): Promise<void> {
    const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const { url, headers } = this.signRequest('PUT', key, payloadHash, contentType);
    const res = await fetch(url, { method: 'PUT', headers, body: new Uint8Array(buffer) });
    if (!res.ok) {
      throw new Error(`S3 PUT failed (${res.status}): ${await res.text()}`);
    }
  }

  async get(key: string): Promise<Buffer> {
    const emptyHash = crypto.createHash('sha256').update('').digest('hex');
    const { url, headers } = this.signRequest('GET', key, emptyHash);
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) {
      throw new Error(`S3 GET failed (${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    const emptyHash = crypto.createHash('sha256').update('').digest('hex');
    const { url, headers } = this.signRequest('DELETE', key, emptyHash);
    const res = await fetch(url, { method: 'DELETE', headers });
    if (!res.ok && res.status !== 404) {
      throw new Error(`S3 DELETE failed (${res.status})`);
    }
  }
}

export function getStorageAdapter(): StorageAdapter {
  if (process.env.ACEDRA_STORAGE_DRIVER === 's3' && process.env.ACEDRA_S3_ENDPOINT) {
    return new S3StorageAdapter({
      endpoint: process.env.ACEDRA_S3_ENDPOINT,
      region: process.env.ACEDRA_S3_REGION ?? 'us-east-1',
      bucket: process.env.ACEDRA_S3_BUCKET ?? 'acedra-uploads',
      accessKey: process.env.ACEDRA_S3_ACCESS_KEY ?? '',
      secretKey: process.env.ACEDRA_S3_SECRET_KEY ?? '',
      forcePathStyle: process.env.ACEDRA_S3_FORCE_PATH_STYLE !== 'false',
    });
  }
  return new LocalStorageAdapter();
}

export async function storeUploadedFile(params: {
  institutionId: string | null;
  uploadedBy: string | null;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  visibility?: 'public' | 'institution' | 'private';
  maxBytes?: number;
}) {
  const maxBytes = params.maxBytes ?? 25 * 1024 * 1024;
  if (params.buffer.byteLength > maxBytes) {
    throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB)`);
  }
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(params.mimeType)) {
    throw new Error(`Unsupported file type: ${params.mimeType}`);
  }

  const safeName = params.originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const ext = path.extname(safeName);
  const tenantPrefix = params.institutionId ?? 'platform';
  const storageKey = `${tenantPrefix}/${Date.now()}-${crypto.randomUUID()}${ext}`;

  const adapter = getStorageAdapter();
  await adapter.put(storageKey, params.buffer, params.mimeType);

  const db = getDb();
  const [record] = await db
    .insert(files)
    .values({
      institutionId: params.institutionId,
      uploadedBy: params.uploadedBy,
      storageDriver: adapter.driver,
      storageKey,
      originalName: safeName,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.byteLength,
      visibility: params.visibility ?? 'institution',
    })
    .returning();

  return record!;
}

export async function loadStoredFile(fileId: string) {
  const db = getDb();
  const [record] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
  if (!record) return null;
  const adapter = record.storageDriver === 's3' ? getStorageAdapter() : new LocalStorageAdapter();
  const buffer = await adapter.get(record.storageKey);
  return { record, buffer };
}
