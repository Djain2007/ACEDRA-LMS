export interface OpenBadgeInput {
  id: string;
  badgeName: string;
  badgeDescription: string;
  criteriaText: string;
  recipientEmail: string;
  recipientName: string;
  issuerName: string;
  issuerUrl: string;
  issuedAt: string;
}

export function buildOpenBadgeCredential(input: OpenBadgeInput) {
  return {
    '@context': [
      'https://www.w3.org/ns/credentials/v2',
      'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json',
    ],
    id: `${input.issuerUrl}/api/v1/certificates/badge/${input.id}`,
    type: ['VerifiableCredential', 'OpenBadgeCredential'],
    issuer: {
      id: input.issuerUrl,
      type: ['Profile'],
      name: input.issuerName,
    },
    validFrom: input.issuedAt,
    credentialSubject: {
      type: ['AchievementSubject'],
      identifier: [
        {
          type: 'IdentityObject',
          identityHash: input.recipientEmail,
          identityType: 'emailAddress',
          hashed: false,
        },
      ],
      name: input.recipientName,
      achievement: {
        id: `${input.issuerUrl}/achievements/${encodeURIComponent(input.badgeName)}`,
        type: ['Achievement'],
        name: input.badgeName,
        description: input.badgeDescription,
        criteria: { narrative: input.criteriaText },
      },
    },
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportQtiXml(
  bankTitle: string,
  items: Array<{
    id: string;
    questionType: string;
    prompt: string;
    marks: string;
    configJson: Record<string, unknown>;
  }>,
): string {
  const itemNodes = items
    .map((q) => {
      const opts = Array.isArray(q.configJson.options) ? (q.configJson.options as string[]) : [];
      const correctIdx = typeof q.configJson.correctIndex === 'number' ? q.configJson.correctIndex : 0;
      const choicesXml = opts
        .map(
          (opt, idx) =>
            `      <qti-simple-choice identifier="CHOICE_${idx}">${escapeXml(opt)}</qti-simple-choice>`,
        )
        .join('\n');

      return `  <qti-assessment-item identifier="${escapeXml(q.id)}" title="${escapeXml(q.prompt.slice(0, 80))}" data-type="${escapeXml(q.questionType)}" data-marks="${escapeXml(q.marks)}">
    <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier">
      <qti-correct-response>
        <qti-value>CHOICE_${correctIdx}</qti-value>
      </qti-correct-response>
    </qti-response-declaration>
    <qti-item-body>
      <p>${escapeXml(q.prompt)}</p>
      <qti-choice-interaction response-identifier="RESPONSE" max-choices="1">
${choicesXml}
      </qti-choice-interaction>
    </qti-item-body>
  </qti-assessment-item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-test xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="BANK" title="${escapeXml(bankTitle)}">
${itemNodes}
</qti-assessment-test>`;
}

export function parseQtiXml(xmlText: string): Array<{
  prompt: string;
  questionType: 'mcq' | 'short_answer';
  marks: number;
  options: string[];
  correctIndex: number;
}> {
  const results: Array<{
    prompt: string;
    questionType: 'mcq' | 'short_answer';
    marks: number;
    options: string[];
    correctIndex: number;
  }> = [];

  const itemRegex = /<qti-assessment-item\b([^>]*)>([\s\S]*?)<\/qti-assessment-item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xmlText)) !== null) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const marksMatch = /data-marks="([^"]+)"/i.exec(attrs);
    const marks = marksMatch ? Number(marksMatch[1]) || 1 : 1;

    const pMatch = /<p>([\s\S]*?)<\/p>/i.exec(body);
    const prompt = (pMatch?.[1] ?? 'Imported QTI Question').replace(/<[^>]+>/g, '').trim();

    const choices: string[] = [];
    const choiceRegex = /<qti-simple-choice\b[^>]*>([\s\S]*?)<\/qti-simple-choice>/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = choiceRegex.exec(body)) !== null) {
      choices.push((cMatch[1] ?? '').trim());
    }

    const correctMatch = /<qti-value>CHOICE_(\d+)<\/qti-value>/i.exec(body);
    const correctIndex = correctMatch ? Number(correctMatch[1]) || 0 : 0;

    results.push({
      prompt,
      questionType: choices.length > 0 ? 'mcq' : 'short_answer',
      marks,
      options: choices,
      correctIndex,
    });
  }

  return results;
}

export function exportCommonCartridgeManifest(params: {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  sections: Array<{
    id: string;
    title: string;
    lessons: Array<{ id: string; title: string; lessonType: string }>;
  }>;
}): string {
  const itemsXml = params.sections
    .map((sec) => {
      const childXml = sec.lessons
        .map(
          (l) =>
            `        <item identifier="ITEM_${escapeXml(l.id)}" identifierref="RES_${escapeXml(l.id)}">\n          <title>${escapeXml(l.title)}</title>\n        </item>`,
        )
        .join('\n');
      return `      <item identifier="SEC_${escapeXml(sec.id)}">\n        <title>${escapeXml(sec.title)}</title>\n${childXml}\n      </item>`;
    })
    .join('\n');

  const resourcesXml = params.sections
    .flatMap((s) => s.lessons)
    .map(
      (l) =>
        `    <resource identifier="RES_${escapeXml(l.id)}" type="imsqti_xmlv1p2/imscc_xmlv1p3/learning-application-resource" data-type="${escapeXml(l.lessonType)}" href="lessons/${escapeXml(l.id)}.html"/>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest xmlns="http://www.imsglobal.org/xsd/imsccv1p3/imscp_v1p1" identifier="CC_${escapeXml(params.courseId)}">
  <metadata>
    <schema>IMS Common Cartridge</schema>
    <schemaversion>1.3.0</schemaversion>
    <lom xmlns="http://ltsc.ieee.org/xsd/imsccv1p3/LOM/manifest">
      <general>
        <identifier><entry>${escapeXml(params.courseCode)}</entry></identifier>
        <title><string>${escapeXml(params.courseTitle)}</string></title>
      </general>
    </lom>
  </metadata>
  <organizations>
    <organization identifier="ORG_1" structure="rooted-hierarchy">
      <item identifier="ROOT">
${itemsXml}
      </item>
    </organization>
  </organizations>
  <resources>
${resourcesXml}
  </resources>
</manifest>`;
}

export function exportOneRosterUsersCsv(
  userRows: Array<{ id: string; email: string; displayName: string; status: string; roleKey: string }>,
): string {
  const csvSafe = (val: unknown) => {
    let str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
    return `"${str.replace(/"/g, '""')}"`;
  };
  const header = 'sourcedId,status,enabledUser,email,username,givenName,familyName,role';
  const rows = userRows.map((u) => {
    const parts = u.displayName.split(/\s+/);
    const given = parts[0] ?? u.displayName;
    const family = parts.slice(1).join(' ') || given;
    const oneRosterRole =
      u.roleKey === 'instructor' || u.roleKey === 'co_instructor'
        ? 'teacher'
        : u.roleKey === 'institution_admin' || u.roleKey === 'institution_owner'
          ? 'administrator'
          : 'student';
    return [
      u.id,
      u.status === 'active' ? 'active' : 'tobedeleted',
      u.status === 'active',
      csvSafe(u.email),
      csvSafe(u.email),
      csvSafe(given),
      csvSafe(family),
      oneRosterRole,
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function parseCommonCartridgeXml(xmlText: string): {
  courseTitle: string;
  courseCode: string;
  sections: Array<{ title: string; lessons: Array<{ title: string; lessonType: string }> }>;
} {
  const titleMatch = xmlText.match(/<title>\s*<string>([^<]+)<\/string>\s*<\/title>/i);
  const codeMatch = xmlText.match(/<identifier>\s*<entry>([^<]+)<\/entry>\s*<\/identifier>/i);
  const courseTitle = (titleMatch?.[1] ?? 'Imported Common Cartridge Course').trim();
  const courseCode = (codeMatch?.[1] ?? `CC-${Date.now().toString(36).toUpperCase()}`).trim().slice(0, 24);

  const sections: Array<{ title: string; lessons: Array<{ title: string; lessonType: string }> }> = [];
  const secMatches = Array.from(xmlText.matchAll(/<item\s+identifier="SEC_[^"]*"[^>]*>\s*<title>([^<]+)<\/title>([\s\S]*?)<\/item>\s*(?=<item\s+identifier="SEC_|<\/item>)/gi));

  for (const m of secMatches) {
    const secTitle = (m[1] ?? 'Imported Section').trim();
    const inner = m[2] ?? '';
    const lessonTitles = Array.from(inner.matchAll(/<item\s+identifier="ITEM_[^"]*"[^>]*>\s*<title>([^<]+)<\/title>/gi)).map((lm) => ({
      title: (lm[1] ?? 'Imported Lesson').trim(),
      lessonType: 'rich_text',
    }));
    sections.push({
      title: secTitle,
      lessons: lessonTitles.length > 0 ? lessonTitles : [{ title: `${secTitle} Overview`, lessonType: 'rich_text' }],
    });
  }

  if (sections.length === 0) {
    const fallbackTitles = Array.from(xmlText.matchAll(/<item[^>]*>\s*<title>([^<]+)<\/title>/gi)).map((m) => m[1]!.trim());
    sections.push({
      title: 'Module 1',
      lessons: (fallbackTitles.length > 0 ? fallbackTitles : ['Overview']).map((t) => ({
        title: t,
        lessonType: 'rich_text',
      })),
    });
  }

  return { courseTitle, courseCode, sections };
}

export function parseOneRosterUsersCsv(csvText: string): Array<{
  email: string;
  displayName: string;
  roleKey: string;
  status: 'active' | 'inactive';
}> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const parseLine = (line: string) =>
    line
      .split(',')
      .map((cell) => cell.trim().replace(/^"|"$/g, ''));

  const headers = parseLine(lines[0]!).map((h) => h.toLowerCase());
  const idx = (name: string) => headers.indexOf(name);
  const emailIdx = idx('email');
  const givenIdx = idx('givenname');
  const familyIdx = idx('familyname');
  const roleIdx = idx('role');
  const statusIdx = idx('status');

  if (emailIdx === -1) return [];

  const results: Array<{ email: string; displayName: string; roleKey: string; status: 'active' | 'inactive' }> = [];
  for (const row of lines.slice(1)) {
    const cols = parseLine(row);
    const email = (cols[emailIdx] ?? '').toLowerCase();
    if (!email || !email.includes('@')) continue;
    const given = givenIdx >= 0 ? cols[givenIdx] ?? '' : '';
    const family = familyIdx >= 0 ? cols[familyIdx] ?? '' : '';
    const displayName = `${given} ${family}`.trim() || email.split('@')[0]!;
    const rawRole = (roleIdx >= 0 ? cols[roleIdx] ?? 'student' : 'student').toLowerCase();
    const roleKey =
      rawRole === 'teacher'
        ? 'instructor'
        : rawRole === 'administrator'
          ? 'institution_admin'
          : 'student';
    const rawStatus = statusIdx >= 0 ? cols[statusIdx] ?? 'active' : 'active';
    results.push({
      email,
      displayName,
      roleKey,
      status: rawStatus === 'tobedeleted' ? 'inactive' : 'active',
    });
  }

  return results;
}
