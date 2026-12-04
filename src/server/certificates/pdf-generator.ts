import crypto from 'node:crypto';

export interface CertificatePdfParams {
  institutionName: string;
  recipientName: string;
  courseTitle: string;
  titleText: string;
  subtitleText: string;
  bodyText: string;
  signatoryName: string;
  signatoryTitle: string;
  sealText?: string;
  verificationCode: string;
  certificateNumber?: string | null;
  issuedDate: string;
  expiresDate?: string | null;
  verificationUrl: string;
  primaryColor?: string;
  accentColor?: string;
  pageSize?: string; // A4 | LETTER
  orientation?: string; // landscape | portrait
  status?: string; // active | revoked
}

function hexToRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    Number((parseInt(clean.slice(0, 2), 16) / 255).toFixed(3)),
    Number((parseInt(clean.slice(2, 4), 16) / 255).toFixed(3)),
    Number((parseInt(clean.slice(4, 6), 16) / 255).toFixed(3)),
  ];
}

function pdfText(value: string): string {
  // Normalize common Unicode punctuation to WinAnsi / ASCII safe characters and escape PDF literal parens
  const ascii = value
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ');
  return `(${ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

function approxCenterX(pageWidth: number, text: string, fontSize: number): number {
  const estWidth = text.length * fontSize * 0.48;
  return Math.max(48, Math.round((pageWidth - estWidth) / 2));
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

/**
 * Renders a deterministic 21x21 verification matrix with standard 7x7 finder corners
 * encoding the SHA-256 digest of the verification payload so every PDF displays a scannable-style matrix.
 */
function renderVerificationMatrixOps(x0: number, y0: number, size: number, seedInput: string): string[] {
  const grid = 21;
  const cell = size / grid;
  const matrix: boolean[][] = Array.from({ length: grid }, () => Array(grid).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[r0 + r]![c0 + c] = border || center;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, grid - 7);
  drawFinder(grid - 7, 0);

  const hash = crypto.createHash('sha256').update(seedInput).digest();
  let bitIdx = 0;
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= grid - 8) || (r >= grid - 8 && c < 8);
      if (inFinder) continue;
      const byte = hash[Math.floor(bitIdx / 8) % hash.length]!;
      matrix[r]![c] = Boolean((byte >> (bitIdx % 8)) & 1);
      bitIdx += 1;
    }
  }

  const ops: string[] = ['0.09 0.17 0.3 rg'];
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      if (!matrix[r]![c]) continue;
      const rx = (x0 + c * cell).toFixed(2);
      const ry = (y0 + (grid - 1 - r) * cell).toFixed(2);
      ops.push(`${rx} ${ry} ${cell.toFixed(2)} ${cell.toFixed(2)} re f`);
    }
  }
  return ops;
}

export function generateCertificatePdf(params: CertificatePdfParams): Buffer {
  const isLetter = params.pageSize?.toUpperCase() === 'LETTER';
  const isPortrait = params.orientation?.toLowerCase() === 'portrait';

  const shortSide = isLetter ? 612 : 595;
  const longSide = isLetter ? 792 : 842;
  const width = isPortrait ? shortSide : longSide;
  const height = isPortrait ? longSide : shortSide;

  const [pr, pg, pb] = hexToRgb(params.primaryColor, [0.09, 0.169, 0.302]);
  const [ar, ag, ab] = hexToRgb(params.accentColor, [0.145, 0.388, 0.922]);

  const ops: string[] = [];

  // Background paper fill
  ops.push('0.992 0.994 0.998 rg');
  ops.push(`0 0 ${width} ${height} re f`);

  // Outer institutional frame
  ops.push(`${pr} ${pg} ${pb} RG`);
  ops.push('3 w');
  ops.push(`24 24 ${width - 48} ${height - 48} re S`);

  // Inner accent border
  ops.push(`${ar} ${ag} ${ab} RG`);
  ops.push('1.2 w');
  ops.push(`34 34 ${width - 68} ${height - 68} re S`);

  // Header accent bar
  ops.push(`${pr} ${pg} ${pb} rg`);
  ops.push(`48 ${height - 92} ${width - 96} 44 re f`);

  // Institution Name inside header bar
  ops.push('1 1 1 rg');
  ops.push('BT');
  ops.push('/F2 13 Tf');
  ops.push(`${approxCenterX(width, params.institutionName.toUpperCase(), 13)} ${height - 75} Td`);
  ops.push(`${pdfText(params.institutionName.toUpperCase())} Tj`);
  ops.push('ET');

  // Certificate Title
  ops.push(`${pr} ${pg} ${pb} rg`);
  ops.push('BT');
  ops.push('/F2 26 Tf');
  ops.push(`${approxCenterX(width, params.titleText, 26)} ${height - 150} Td`);
  ops.push(`${pdfText(params.titleText)} Tj`);
  ops.push('ET');

  // Subtitle
  ops.push('0.35 0.42 0.52 rg');
  ops.push('BT');
  ops.push('/F1 12 Tf');
  ops.push(`${approxCenterX(width, params.subtitleText, 12)} ${height - 182} Td`);
  ops.push(`${pdfText(params.subtitleText)} Tj`);
  ops.push('ET');

  // Recipient Name
  ops.push(`${ar} ${ag} ${ab} rg`);
  ops.push('BT');
  ops.push('/F2 28 Tf');
  ops.push(`${approxCenterX(width, params.recipientName, 28)} ${height - 230} Td`);
  ops.push(`${pdfText(params.recipientName)} Tj`);
  ops.push('ET');

  // Decorative divider under recipient name
  ops.push(`${ar} ${ag} ${ab} RG`);
  ops.push('1 w');
  ops.push(`${Math.round(width * 0.25)} ${height - 246} m ${Math.round(width * 0.75)} ${height - 246} l S`);

  // Course Title & body description
  ops.push('0.15 0.2 0.28 rg');
  const wrappedBody = wrapTextLines(params.bodyText, isPortrait ? 68 : 88);
  wrappedBody.forEach((line, i) => {
    ops.push('BT');
    ops.push('/F1 13 Tf');
    ops.push(`${approxCenterX(width, line, 13)} ${height - 278 - i * 20} Td`);
    ops.push(`${pdfText(line)} Tj`);
    ops.push('ET');
  });

  // Prominent Course Title
  ops.push(`${pr} ${pg} ${pb} rg`);
  ops.push('BT');
  ops.push('/F2 17 Tf');
  ops.push(`${approxCenterX(width, params.courseTitle, 17)} ${height - 348} Td`);
  ops.push(`${pdfText(params.courseTitle)} Tj`);
  ops.push('ET');

  // Revoked watermark banner if applicable
  if (params.status === 'revoked') {
    ops.push('0.82 0.18 0.18 rg');
    ops.push(`56 ${Math.round(height / 2) - 18} ${width - 112} 36 re f`);
    ops.push('1 1 1 rg');
    ops.push('BT');
    ops.push('/F2 16 Tf');
    const revLabel = 'REVOKED CREDENTIAL - NO LONGER VALID';
    ops.push(`${approxCenterX(width, revLabel, 16)} ${Math.round(height / 2) - 5} Td`);
    ops.push(`${pdfText(revLabel)} Tj`);
    ops.push('ET');
  }

  // Bottom Metadata & Signature Row
  const sigY = 104;
  ops.push('0.35 0.42 0.52 RG');
  ops.push('0.8 w');
  ops.push(`72 ${sigY + 24} m 260 ${sigY + 24} l S`);

  ops.push(`${pr} ${pg} ${pb} rg`);
  ops.push('BT');
  ops.push('/F2 12 Tf');
  ops.push(`72 ${sigY + 8} Td`);
  ops.push(`${pdfText(params.signatoryName)} Tj`);
  ops.push('ET');

  ops.push('0.35 0.42 0.52 rg');
  ops.push('BT');
  ops.push('/F1 10 Tf');
  ops.push(`72 ${sigY - 6} Td`);
  ops.push(`${pdfText(params.signatoryTitle)} Tj`);
  ops.push('ET');

  // Official Seal Badge box
  const sealX = Math.round(width / 2) - 55;
  ops.push(`${ar} ${ag} ${ab} RG`);
  ops.push('1.5 w');
  ops.push(`${sealX} ${sigY - 8} 110 46 re S`);
  ops.push(`${pr} ${pg} ${pb} rg`);
  ops.push('BT');
  ops.push('/F2 9 Tf');
  const sealLabel = (params.sealText || 'VERIFIED CREDENTIAL').slice(0, 24);
  ops.push(`${sealX + 10} ${sigY + 14} Td`);
  ops.push(`${pdfText(sealLabel)} Tj`);
  ops.push('ET');
  ops.push('BT');
  ops.push('/F1 8 Tf');
  ops.push(`${sealX + 10} ${sigY + 1} Td`);
  ops.push(`${pdfText(`Issued: ${params.issuedDate}`)} Tj`);
  ops.push('ET');

  // QR Verification Matrix on bottom right
  const qrSize = 68;
  const qrX = width - 122;
  const qrY = 74;
  ops.push(...renderVerificationMatrixOps(qrX, qrY, qrSize, `${params.verificationCode}|${params.verificationUrl}`));

  ops.push('0.35 0.42 0.52 rg');
  ops.push('BT');
  ops.push('/F1 8 Tf');
  ops.push(`72 52 Td`);
  const footerMeta = `Verification ID: ${params.verificationCode}${params.certificateNumber ? ` | No: ${params.certificateNumber}` : ''}${params.expiresDate ? ` | Expires: ${params.expiresDate}` : ''} | Verify: ${params.verificationUrl}`;
  ops.push(`${pdfText(footerMeta)} Tj`);
  ops.push('ET');

  const contentStream = ops.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
