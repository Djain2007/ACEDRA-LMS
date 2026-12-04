import { and, eq } from 'drizzle-orm';
import type { AcedraDatabase } from '@/server/db';
import { getDb } from '@/server/db';
import { emailNotificationPolicies, emailTemplates } from '@/server/db/schema';

export type EmailCategory =
  | 'authentication'
  | 'enrollment'
  | 'courses'
  | 'assessments'
  | 'grading'
  | 'communication'
  | 'certificates'
  | 'administration';

export interface EmailPolicyDefinition {
  eventKey: string;
  category: EmailCategory;
  label: string;
  description: string;
  recipientRoles: string[];
  isMandatory?: boolean;
  defaultEnabled?: boolean;
  subject: string;
  htmlBody: string;
  textBody: string;
  allowedVariables: string[];
}

const COMMON_VARS = ['institutionName', 'recipientName', 'recipientEmail', 'actionUrl'];

function makeTemplate(
  heading: string,
  paragraph: string,
  ctaLabel: string,
  extraFooter = '',
): { htmlBody: string; textBody: string } {
  return {
    htmlBody: `<h2 style="margin:0 0 12px;font-size:18px;color:#172B4D;">${heading}</h2>
<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">${paragraph}</p>
<p style="margin:18px 0;"><a href="{{actionUrl}}" style="display:inline-block;padding:10px 18px;background:#2563EB;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">${ctaLabel}</a></p>
${extraFooter ? `<p style="margin:12px 0 0;font-size:12px;color:#64748B;">${extraFooter}</p>` : ''}`,
    textBody: `${heading}\n\n${paragraph.replace(/<[^>]+>/g, '')}\n\nOpen: {{actionUrl}}${extraFooter ? `\n\n${extraFooter.replace(/<[^>]+>/g, '')}` : ''}`,
  };
}

export const EMAIL_POLICY_CATALOG: EmailPolicyDefinition[] = [
  // 1. Authentication & Security (4)
  {
    eventKey: 'auth.welcome',
    category: 'authentication',
    label: 'Account Welcome & Onboarding',
    description: 'Sent when a new learner, instructor, or staff account is provisioned.',
    recipientRoles: ['student', 'instructor'],
    subject: 'Welcome to {{institutionName}}',
    allowedVariables: [...COMMON_VARS, 'inviteLink'],
    ...makeTemplate(
      'Welcome to {{institutionName}}',
      'Hello {{recipientName}}, your learning account has been created at {{institutionName}}.',
      'Sign In to Portal',
    ),
  },
  {
    eventKey: 'auth.email_verification',
    category: 'authentication',
    label: 'Email Address Verification',
    description: 'Mandatory security verification link for new registrations or email changes.',
    recipientRoles: ['student', 'instructor'],
    isMandatory: true,
    subject: 'Verify your email address for {{institutionName}}',
    allowedVariables: [...COMMON_VARS, 'verificationLink', 'expiresAt'],
    ...makeTemplate(
      'Verify Your Email Address',
      'Hello {{recipientName}}, please confirm your email address before {{expiresAt}} to secure your account.',
      'Verify Email',
      'If you did not request this, please ignore this email or contact your institution administrator.',
    ),
  },
  {
    eventKey: 'auth.password_reset',
    category: 'authentication',
    label: 'Password Reset Request',
    description: 'Mandatory one-time password recovery email.',
    recipientRoles: ['student', 'instructor', 'institution_admin'],
    isMandatory: true,
    subject: 'Reset your {{institutionName}} password',
    allowedVariables: [...COMMON_VARS, 'resetLink', 'expiresAt'],
    ...makeTemplate(
      'Password Reset Requested',
      'Hello {{recipientName}}, a password reset was requested for your {{institutionName}} account. This link expires at {{expiresAt}}.',
      'Reset Password',
      'If you did not request a reset, your password remains unchanged.',
    ),
  },
  {
    eventKey: 'auth.mfa_changed',
    category: 'authentication',
    label: 'Two-Factor Authentication Alert',
    description: 'Mandatory security notice when MFA settings change on an account.',
    recipientRoles: ['student', 'instructor', 'institution_admin'],
    isMandatory: true,
    subject: 'Security alert: MFA configuration updated on {{institutionName}}',
    allowedVariables: [...COMMON_VARS, 'reason'],
    ...makeTemplate(
      'Two-Factor Authentication Updated',
      'Hello {{recipientName}}, two-factor authentication settings on your {{institutionName}} account were updated ({{reason}}).',
      'Review Security Settings',
    ),
  },

  // 2. Enrollment (4)
  {
    eventKey: 'enrollment.confirmed',
    category: 'enrollment',
    label: 'Course Enrollment Confirmed',
    description: 'Sent when a learner enrolls or is enrolled in a course.',
    recipientRoles: ['student'],
    subject: 'Enrolled in {{courseCode}} — {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode'],
    ...makeTemplate(
      'Enrollment Confirmed: {{courseTitle}}',
      'Hello {{recipientName}}, you are now enrolled in <strong>{{courseCode}} — {{courseTitle}}</strong> at {{institutionName}}.',
      'Start Learning',
    ),
  },
  {
    eventKey: 'enrollment.pending_approval',
    category: 'enrollment',
    label: 'Enrollment Pending Review',
    description: 'Notifies staff or learners when approval-based enrollment is requested.',
    recipientRoles: ['institution_admin', 'instructor'],
    subject: 'Enrollment request pending for {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode'],
    ...makeTemplate(
      'Enrollment Approval Needed',
      '{{recipientName}} requested enrollment review for {{courseCode}} — {{courseTitle}}.',
      'Review Enrollments',
    ),
  },
  {
    eventKey: 'enrollment.approved',
    category: 'enrollment',
    label: 'Enrollment Request Approved',
    description: 'Sent when a pending course enrollment is approved.',
    recipientRoles: ['student'],
    subject: 'Approved: Access granted to {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode'],
    ...makeTemplate(
      'Enrollment Approved',
      'Good news, {{recipientName}}! Your request for {{courseCode}} — {{courseTitle}} has been approved.',
      'Open Course',
    ),
  },
  {
    eventKey: 'enrollment.dropped',
    category: 'enrollment',
    label: 'Course Unenrollment Notice',
    description: 'Sent when a learner is dropped or unenrolled from a course.',
    recipientRoles: ['student'],
    subject: 'Enrollment status updated for {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode', 'reason'],
    ...makeTemplate(
      'Enrollment Removed',
      'Hello {{recipientName}}, your enrollment in {{courseCode}} — {{courseTitle}} has ended ({{reason}}).',
      'View My Courses',
    ),
  },

  // 3. Courses & Content (4)
  {
    eventKey: 'course.published',
    category: 'courses',
    label: 'Course Published',
    description: 'Notifies enrolled learners when a course opens for access.',
    recipientRoles: ['student'],
    subject: 'Now Open: {{courseCode}} — {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode'],
    ...makeTemplate(
      '{{courseTitle}} is Now Live',
      'Hello {{recipientName}}, {{courseCode}} — {{courseTitle}} is now published and ready in your learning portal.',
      'Go to Course',
    ),
  },
  {
    eventKey: 'course.lesson_released',
    category: 'courses',
    label: 'New Lesson Released',
    description: 'Sent when a new lesson module becomes available.',
    recipientRoles: ['student'],
    defaultEnabled: false,
    subject: 'New lesson in {{courseTitle}}: {{lessonTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode', 'lessonTitle'],
    ...makeTemplate(
      'New Content Available',
      'A new lesson <strong>{{lessonTitle}}</strong> has been published in {{courseTitle}}.',
      'View Lesson',
    ),
  },
  {
    eventKey: 'course.completed',
    category: 'courses',
    label: 'Course Completion Congratulations',
    description: 'Sent when a learner reaches 100% completion in a course.',
    recipientRoles: ['student'],
    subject: 'Congratulations on completing {{courseTitle}}!',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode'],
    ...makeTemplate(
      'Course Completed!',
      'Congratulations {{recipientName}}, you have completed all requirements for {{courseCode}} — {{courseTitle}}.',
      'View Progress & Credentials',
    ),
  },
  {
    eventKey: 'course.instructor_assigned',
    category: 'courses',
    label: 'Instructor Assigned to Course',
    description: 'Notifies faculty or TAs when assigned to teach a course.',
    recipientRoles: ['instructor'],
    subject: 'Teaching assignment: {{courseCode}} — {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'courseCode'],
    ...makeTemplate(
      'New Teaching Assignment',
      'Hello {{recipientName}}, you have been assigned to teach {{courseCode}} — {{courseTitle}}.',
      'Open Teaching Studio',
    ),
  },

  // 4. Assessments (5)
  {
    eventKey: 'assessment.assignment_published',
    category: 'assessments',
    label: 'Assignment Published',
    description: 'Sent to enrolled learners when a new assignment is published.',
    recipientRoles: ['student'],
    subject: 'New assignment in {{courseTitle}}: {{assignmentTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'assignmentTitle', 'dueDate'],
    ...makeTemplate(
      'New Assignment: {{assignmentTitle}}',
      'A new assignment <strong>{{assignmentTitle}}</strong> has been posted for {{courseTitle}}. Due: {{dueDate}}.',
      'View Assignment',
    ),
  },
  {
    eventKey: 'assessment.assignment_due_reminder',
    category: 'assessments',
    label: 'Upcoming Deadline Reminder',
    description: 'Reminds learners of an upcoming assignment due date.',
    recipientRoles: ['student'],
    subject: 'Reminder: {{assignmentTitle}} due {{dueDate}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'assignmentTitle', 'dueDate'],
    ...makeTemplate(
      'Deadline Approaching',
      'Reminder: {{assignmentTitle}} in {{courseTitle}} is due on {{dueDate}}.',
      'Submit Work',
    ),
  },
  {
    eventKey: 'assessment.submission_received',
    category: 'assessments',
    label: 'Submission Receipt',
    description: 'Confirms receipt of an assignment submission.',
    recipientRoles: ['student'],
    subject: 'Submission received: {{assignmentTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'assignmentTitle'],
    ...makeTemplate(
      'Submission Confirmed',
      'Hello {{recipientName}}, we recorded your submission for {{assignmentTitle}} in {{courseTitle}}.',
      'View Submission',
    ),
  },
  {
    eventKey: 'assessment.quiz_available',
    category: 'assessments',
    label: 'Quiz or Exam Available',
    description: 'Notifies learners when a timed quiz or exam opens.',
    recipientRoles: ['student'],
    subject: 'Quiz open in {{courseTitle}}: {{quizTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'quizTitle', 'dueDate'],
    ...makeTemplate(
      'Quiz Open: {{quizTitle}}',
      'The quiz <strong>{{quizTitle}}</strong> in {{courseTitle}} is now available. Closes: {{dueDate}}.',
      'Take Quiz',
    ),
  },
  {
    eventKey: 'assessment.quiz_submitted',
    category: 'assessments',
    label: 'Quiz Attempt Recorded',
    description: 'Confirms quiz attempt submission and pending manual review if applicable.',
    recipientRoles: ['student'],
    subject: 'Quiz submitted: {{quizTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'quizTitle', 'score'],
    ...makeTemplate(
      'Quiz Attempt Submitted',
      'Hello {{recipientName}}, your attempt for {{quizTitle}} ({{courseTitle}}) was recorded. Preliminary score: {{score}}.',
      'Review Attempt',
    ),
  },

  // 5. Grading & Feedback (4)
  {
    eventKey: 'grading.assignment_graded',
    category: 'grading',
    label: 'Assignment Graded',
    description: 'Notifies a learner when an instructor grades their assignment.',
    recipientRoles: ['student'],
    subject: 'Graded: {{assignmentTitle}} ({{score}})',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'assignmentTitle', 'score', 'feedback'],
    ...makeTemplate(
      'Assignment Graded: {{assignmentTitle}}',
      'Your submission for {{assignmentTitle}} ({{courseTitle}}) has been graded: <strong>{{score}}</strong>. Feedback: {{feedback}}',
      'View Feedback',
    ),
  },
  {
    eventKey: 'grading.quiz_graded',
    category: 'grading',
    label: 'Quiz Final Score Released',
    description: 'Notifies learner once essay or manual quiz grading completes.',
    recipientRoles: ['student'],
    subject: 'Quiz results released: {{quizTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'quizTitle', 'score'],
    ...makeTemplate(
      'Quiz Results Released',
      'Manual grading for {{quizTitle}} ({{courseTitle}}) is complete. Final score: <strong>{{score}}</strong>.',
      'View Quiz Results',
    ),
  },
  {
    eventKey: 'grading.gradebook_updated',
    category: 'grading',
    label: 'Gradebook Score Updated',
    description: 'Notifies learner when a course gradebook score is updated.',
    recipientRoles: ['student'],
    defaultEnabled: false,
    subject: 'Gradebook updated in {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'grade', 'score'],
    ...makeTemplate(
      'Gradebook Updated',
      'A grade entry in {{courseTitle}} has been updated ({{score}} / {{grade}}).',
      'Open Gradebook',
    ),
  },
  {
    eventKey: 'grading.attendance_alert',
    category: 'grading',
    label: 'Low Attendance Threshold Alert',
    description: 'Alerts learners when attendance falls below institutional threshold.',
    recipientRoles: ['student'],
    subject: 'Attendance notice for {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'attendancePercent'],
    ...makeTemplate(
      'Attendance Alert',
      'Your recorded attendance in {{courseTitle}} is currently {{attendancePercent}}%, which is below the institutional target.',
      'Review Attendance',
    ),
  },

  // 6. Communication (4)
  {
    eventKey: 'communication.announcement_posted',
    category: 'communication',
    label: 'Course / Institution Announcement',
    description: 'Broadcasts important announcements via email.',
    recipientRoles: ['student', 'instructor'],
    subject: '[{{institutionName}}] {{announcementTitle}}',
    allowedVariables: [...COMMON_VARS, 'announcementTitle', 'announcementBody', 'senderName'],
    ...makeTemplate(
      '{{announcementTitle}}',
      'Posted by {{senderName}}:<br/><br/>{{announcementBody}}',
      'View Announcement',
    ),
  },
  {
    eventKey: 'communication.discussion_reply',
    category: 'communication',
    label: 'Discussion Forum Reply',
    description: 'Notifies participants when a reply is posted in a followed thread.',
    recipientRoles: ['student', 'instructor'],
    defaultEnabled: false,
    subject: 'New reply in discussion: {{threadSubject}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'threadSubject', 'senderName'],
    ...makeTemplate(
      'New Discussion Reply',
      '{{senderName}} replied to <strong>{{threadSubject}}</strong> in {{courseTitle}}.',
      'Join Discussion',
    ),
  },
  {
    eventKey: 'communication.direct_message',
    category: 'communication',
    label: 'Direct Message Received',
    description: 'Alerts recipient when a direct portal message arrives.',
    recipientRoles: ['student', 'instructor'],
    subject: 'New message from {{senderName}}: {{threadSubject}}',
    allowedVariables: [...COMMON_VARS, 'threadSubject', 'senderName'],
    ...makeTemplate(
      'New Direct Message',
      '{{senderName}} sent you a message regarding <strong>{{threadSubject}}</strong>.',
      'Read Message',
    ),
  },
  {
    eventKey: 'communication.live_session_scheduled',
    category: 'communication',
    label: 'Live Class Scheduled',
    description: 'Notifies learners of upcoming live sessions.',
    recipientRoles: ['student'],
    subject: 'Live session scheduled: {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'sessionTime'],
    ...makeTemplate(
      'Live Class Reminder',
      'A live session for {{courseTitle}} is scheduled for {{sessionTime}}.',
      'View Schedule',
    ),
  },

  // 7. Certificates & Credentials (4)
  {
    eventKey: 'certificate.issued',
    category: 'certificates',
    label: 'Certificate Issued',
    description: 'Sends official completion certificate link and verification code.',
    recipientRoles: ['student'],
    subject: 'Your Certificate for {{courseTitle}} ({{verificationCode}})',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'verificationCode', 'certificateUrl'],
    ...makeTemplate(
      'Certificate Awarded!',
      'Congratulations {{recipientName}}, your credential for <strong>{{courseTitle}}</strong> has been issued. Verification code: <code>{{verificationCode}}</code>.',
      'Download & Verify Certificate',
    ),
  },
  {
    eventKey: 'certificate.reissued',
    category: 'certificates',
    label: 'Certificate Reissued',
    description: 'Notifies holder when an updated credential is issued.',
    recipientRoles: ['student'],
    subject: 'Updated Certificate Reissued: {{courseTitle}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'verificationCode', 'certificateUrl'],
    ...makeTemplate(
      'Certificate Reissued',
      'Your credential for {{courseTitle}} has been reissued. Updated verification code: <code>{{verificationCode}}</code>.',
      'View Credential',
    ),
  },
  {
    eventKey: 'certificate.revoked',
    category: 'certificates',
    label: 'Certificate Revocation Notice',
    description: 'Notifies recipient when an issued certificate is revoked.',
    recipientRoles: ['student'],
    subject: 'Certificate status notice: {{verificationCode}}',
    allowedVariables: [...COMMON_VARS, 'courseTitle', 'verificationCode', 'reason'],
    ...makeTemplate(
      'Certificate Revoked',
      'Please note that certificate {{verificationCode}} for {{courseTitle}} has been revoked ({{reason}}).',
      'View Credential Status',
    ),
  },
  {
    eventKey: 'badge.awarded',
    category: 'certificates',
    label: 'Achievement Badge Awarded',
    description: 'Celebrates an Open Badge achievement.',
    recipientRoles: ['student'],
    subject: 'Badge unlocked: {{badgeName}}',
    allowedVariables: [...COMMON_VARS, 'badgeName'],
    ...makeTemplate(
      'Badge Unlocked: {{badgeName}}',
      'Congratulations {{recipientName}}, you earned the <strong>{{badgeName}}</strong> badge at {{institutionName}}.',
      'View Badge Wallet',
    ),
  },

  // 8. Administration & Operations (3)
  {
    eventKey: 'admin.user_invited',
    category: 'administration',
    label: 'Staff / User Invitation',
    description: 'Sends setup credentials or onboarding invite to staff/users.',
    recipientRoles: ['institution_admin', 'instructor', 'student'],
    subject: 'You are invited to {{institutionName}} on Acedra',
    allowedVariables: [...COMMON_VARS, 'inviteLink', 'roleName'],
    ...makeTemplate(
      'Invitation to {{institutionName}}',
      'Hello {{recipientName}}, you have been added as <strong>{{roleName}}</strong> at {{institutionName}}.',
      'Accept Invitation',
    ),
  },
  {
    eventKey: 'admin.role_changed',
    category: 'administration',
    label: 'Role & Permission Change Notice',
    description: 'Notifies a user when elevated roles are granted or revoked.',
    recipientRoles: ['institution_admin', 'instructor'],
    subject: 'Permissions updated on {{institutionName}}',
    allowedVariables: [...COMMON_VARS, 'roleName', 'reason'],
    ...makeTemplate(
      'Account Role Updated',
      'Hello {{recipientName}}, your access role on {{institutionName}} was updated ({{roleName}} — {{reason}}).',
      'Open Portal',
    ),
  },
  {
    eventKey: 'admin.export_ready',
    category: 'administration',
    label: 'Compliance Export Completed',
    description: 'Confirms completion of an institutional audit or report export.',
    recipientRoles: ['institution_admin'],
    subject: 'Report ready: {{reportTitle}}',
    allowedVariables: [...COMMON_VARS, 'reportTitle'],
    ...makeTemplate(
      'Export Ready',
      'The requested institutional export <strong>{{reportTitle}}</strong> is complete.',
      'Open Reports Center',
    ),
  },
];

export const POLICY_DEFINITION_MAP = new Map(EMAIL_POLICY_CATALOG.map((p) => [p.eventKey, p]));

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripDangerousHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript:/gi, 'blocked:');
}

export function extractTemplateVariables(text: string): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) found.add(m[1]);
  }
  return Array.from(found);
}

export function validateTemplateVariables(
  eventKey: string,
  subject: string,
  htmlBody: string,
  textBody: string,
): { valid: boolean; unknownVariables: string[]; allowedVariables: string[] } {
  const def = POLICY_DEFINITION_MAP.get(eventKey);
  const allowed = def?.allowedVariables ?? COMMON_VARS;
  const allowedSet = new Set(allowed);
  const used = new Set([
    ...extractTemplateVariables(subject),
    ...extractTemplateVariables(htmlBody),
    ...extractTemplateVariables(textBody),
  ]);
  const unknown = Array.from(used).filter((v) => !allowedSet.has(v));
  return { valid: unknown.length === 0, unknownVariables: unknown, allowedVariables: allowed };
}

export function renderEmailTemplate(params: {
  eventKey: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  variables: Record<string, string | number | undefined | null>;
  branding?: {
    institutionName?: string;
    primaryColor?: string;
    headerHtml?: string | null;
    footerText?: string | null;
  };
}): { subject: string; html: string; text: string } {
  const def = POLICY_DEFINITION_MAP.get(params.eventKey);
  const allowed = new Set(def?.allowedVariables ?? COMMON_VARS);

  const vars: Record<string, string> = {
    institutionName: params.branding?.institutionName ?? 'Acedra LMS',
    actionUrl: '/',
    recipientName: 'Learner',
  };
  for (const [k, v] of Object.entries(params.variables)) {
    if (v !== undefined && v !== null) {
      vars[k] = String(v);
    }
  }

  const subInterpolated = (template: string, htmlMode: boolean) =>
    template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_full, key: string) => {
      if (!allowed.has(key)) return '';
      const raw = vars[key] ?? '';
      if (htmlMode && (key === 'actionUrl' || key === 'resetLink' || key === 'verificationLink' || key === 'inviteLink' || key === 'certificateUrl')) {
        // Safe URL attribute check
        if (/^(https?:\/\/|\/)/i.test(raw)) return escapeHtml(raw);
        return '#';
      }
      return htmlMode ? escapeHtml(raw) : raw;
    });

  const primary = params.branding?.primaryColor ?? '#172B4D';
  const instName = escapeHtml(params.branding?.institutionName ?? vars.institutionName ?? 'Acedra');
  const footerNote = escapeHtml(params.branding?.footerText || `Sent by ${params.branding?.institutionName ?? 'Acedra LMS'}`);
  const headerBanner = params.branding?.headerHtml
    ? stripDangerousHtml(params.branding.headerHtml)
    : `<div style="background:${escapeHtml(primary)};color:#ffffff;padding:18px 24px;border-radius:8px 8px 0 0;font-weight:600;font-size:16px;">${instName}</div>`;

  const innerHtml = stripDangerousHtml(subInterpolated(params.htmlBody, true));
  const fullHtml = `<!doctype html><html><body style="margin:0;padding:24px;background:#F7F8FA;font-family:Inter,Arial,sans-serif;color:#1E293B;">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #E2E8F0;border-radius:8px;">
${headerBanner}
<div style="padding:24px;">${innerHtml}</div>
<div style="padding:14px 24px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;">${footerNote}</div>
</div></body></html>`;

  const plainText = `${subInterpolated(params.textBody, false)}\n\n--\n${params.branding?.footerText || params.branding?.institutionName || 'Acedra LMS'}`;

  return {
    subject: subInterpolated(params.subject, false),
    html: fullHtml,
    text: plainText,
  };
}

export async function seedInstitutionEmailDefaults(db: AcedraDatabase, institutionId: string): Promise<void> {
  for (const policy of EMAIL_POLICY_CATALOG) {
    await db
      .insert(emailNotificationPolicies)
      .values({
        institutionId,
        eventKey: policy.eventKey,
        category: policy.category,
        label: policy.label,
        description: policy.description,
        enabled: policy.defaultEnabled ?? true,
        emailEnabled: policy.defaultEnabled ?? true,
        inAppEnabled: true,
        recipientRolesJson: policy.recipientRoles,
        isMandatory: policy.isMandatory ?? false,
      })
      .onConflictDoNothing();

    await db
      .insert(emailTemplates)
      .values({
        institutionId,
        templateKey: policy.eventKey,
        language: 'en',
        subject: policy.subject,
        htmlBody: policy.htmlBody,
        textBody: policy.textBody,
        isCustomized: false,
      })
      .onConflictDoNothing();
  }
}

export async function ensureInstitutionEmailDefaults(institutionId: string): Promise<void> {
  const db = getDb();
  const existing = await db
    .select({ id: emailNotificationPolicies.id })
    .from(emailNotificationPolicies)
    .where(and(eq(emailNotificationPolicies.institutionId, institutionId)))
    .limit(1);
  if (existing.length === 0) {
    await seedInstitutionEmailDefaults(db, institutionId);
  }
}
