export type PortalId = 'learn' | 'teach' | 'admin' | 'platform';

export interface NavItemConfig {
  id: string;
  label: string;
  href: string;
  icon: string;
  requiredPermission?: string;
  moduleKey?: string;
  section?: string;
}

export const PORTAL_LABELS: Record<PortalId, string> = {
  learn: 'Learning',
  teach: 'Teaching',
  admin: 'Administration',
  platform: 'Platform',
};

export const PORTAL_NAVIGATION: Record<PortalId, NavItemConfig[]> = {
  learn: [
    { id: 'learn-dashboard', label: 'Dashboard', href: '/learn', icon: 'LayoutDashboard', section: 'Overview' },
    { id: 'learn-courses', label: 'My Courses', href: '/learn/courses', icon: 'BookOpen', moduleKey: 'courses', section: 'Overview' },
    { id: 'learn-assignments', label: 'Assignments', href: '/learn/assignments', icon: 'FileText', moduleKey: 'assignments', section: 'Coursework' },
    { id: 'learn-quizzes', label: 'Quizzes & Exams', href: '/learn/quizzes', icon: 'CheckSquare', moduleKey: 'quizzes', section: 'Coursework' },
    { id: 'learn-grades', label: 'Grades', href: '/learn/grades', icon: 'BarChart3', moduleKey: 'gradebook', section: 'Coursework' },
    { id: 'learn-calendar', label: 'Calendar', href: '/learn/calendar', icon: 'Calendar', moduleKey: 'calendar', section: 'Schedule' },
    { id: 'learn-attendance', label: 'Attendance', href: '/learn/attendance', icon: 'UserCheck', moduleKey: 'attendance', section: 'Schedule' },
    { id: 'learn-discussions', label: 'Discussions', href: '/learn/discussions', icon: 'MessageSquare', moduleKey: 'discussions', section: 'Community' },
    { id: 'learn-messages', label: 'Messages', href: '/learn/messages', icon: 'Mail', moduleKey: 'messaging', section: 'Community' },
    { id: 'learn-notifications', label: 'Notifications', href: '/learn/notifications', icon: 'Bell', section: 'Community' },
    { id: 'learn-certificates', label: 'Certificates', href: '/learn/certificates', icon: 'Award', moduleKey: 'certificates', section: 'Records' },
    { id: 'learn-profile', label: 'Profile', href: '/learn/profile', icon: 'User', section: 'Account' },
    { id: 'learn-settings', label: 'Settings', href: '/learn/settings', icon: 'Settings', section: 'Account' },
  ],
  teach: [
    { id: 'teach-dashboard', label: 'Dashboard', href: '/teach', icon: 'LayoutDashboard', section: 'Overview' },
    { id: 'teach-courses', label: 'My Courses', href: '/teach/courses', icon: 'BookOpen', moduleKey: 'courses', section: 'Authoring' },
    { id: 'teach-question-banks', label: 'Question Banks', href: '/teach/question-banks', icon: 'Database', moduleKey: 'question_banks', section: 'Authoring' },
    { id: 'teach-assignments', label: 'Assignments', href: '/teach/assignments', icon: 'FileText', moduleKey: 'assignments', section: 'Assessment' },
    { id: 'teach-submissions', label: 'Submissions', href: '/teach/submissions', icon: 'Inbox', moduleKey: 'assignments', section: 'Assessment' },
    { id: 'teach-quizzes', label: 'Quizzes', href: '/teach/quizzes', icon: 'CheckSquare', moduleKey: 'quizzes', section: 'Assessment' },
    { id: 'teach-gradebook', label: 'Gradebook', href: '/teach/gradebook', icon: 'Table', moduleKey: 'gradebook', section: 'Assessment' },
    { id: 'teach-discussions', label: 'Discussions', href: '/teach/discussions', icon: 'MessageSquare', moduleKey: 'discussions', section: 'Engagement' },
    { id: 'teach-attendance', label: 'Attendance', href: '/teach/attendance', icon: 'UserCheck', moduleKey: 'attendance', section: 'Engagement' },
    { id: 'teach-analytics', label: 'Course Analytics', href: '/teach/analytics', icon: 'TrendingUp', moduleKey: 'analytics', section: 'Insights' },
  ],
  admin: [
    { id: 'admin-dashboard', label: 'Dashboard', href: '/admin', icon: 'LayoutDashboard', section: 'Overview' },
    { id: 'admin-users', label: 'Users', href: '/admin/users', icon: 'Users', requiredPermission: 'users.view', section: 'People & Access' },
    { id: 'admin-roles', label: 'Roles & Permissions', href: '/admin/roles', icon: 'Shield', requiredPermission: 'roles.view', section: 'People & Access' },
    { id: 'admin-structure', label: 'Org Structure', href: '/admin/structure', icon: 'Network', requiredPermission: 'org.view', moduleKey: 'departments', section: 'Institution' },
    { id: 'admin-academic', label: 'Academic Management', href: '/admin/academic', icon: 'GraduationCap', requiredPermission: 'academic.view', moduleKey: 'academic_years', section: 'Institution' },
    { id: 'admin-courses', label: 'Courses', href: '/admin/courses', icon: 'BookOpen', requiredPermission: 'courses.view', moduleKey: 'courses', section: 'Learning' },
    { id: 'admin-enrollments', label: 'Enrollments', href: '/admin/enrollments', icon: 'UserPlus', requiredPermission: 'enrollments.view', moduleKey: 'courses', section: 'Learning' },
    { id: 'admin-assessments', label: 'Assessments', href: '/admin/assessments', icon: 'CheckSquare', requiredPermission: 'quizzes.view', moduleKey: 'quizzes', section: 'Learning' },
    { id: 'admin-gradebook', label: 'Gradebook', href: '/admin/gradebook', icon: 'Table', requiredPermission: 'grades.view', moduleKey: 'gradebook', section: 'Learning' },
    { id: 'admin-attendance', label: 'Attendance', href: '/admin/attendance', icon: 'UserCheck', requiredPermission: 'attendance.view', moduleKey: 'attendance', section: 'Operations' },
    { id: 'admin-certificates', label: 'Certificates', href: '/admin/certificates', icon: 'Award', requiredPermission: 'certificates.manage', moduleKey: 'certificates', section: 'Operations' },
    { id: 'admin-analytics', label: 'Analytics', href: '/admin/analytics', icon: 'BarChart3', requiredPermission: 'analytics.view_institution', moduleKey: 'analytics', section: 'Insights' },
    { id: 'admin-reports', label: 'Reports', href: '/admin/reports', icon: 'FileSpreadsheet', requiredPermission: 'reports.view', moduleKey: 'reports', section: 'Insights' },
    { id: 'admin-branding', label: 'Branding', href: '/admin/branding', icon: 'Palette', requiredPermission: 'branding.manage', section: 'Configuration' },
    { id: 'admin-customization', label: 'Customization', href: '/admin/customization', icon: 'Sliders', requiredPermission: 'customization.manage', section: 'Configuration' },
    { id: 'admin-modules', label: 'Features & Modules', href: '/admin/modules', icon: 'Layers', requiredPermission: 'settings.manage', section: 'Configuration' },
    { id: 'admin-email', label: 'Email & SMTP', href: '/admin/settings/email', icon: 'Mail', requiredPermission: 'settings.manage', moduleKey: 'email_notifications', section: 'Configuration' },
    { id: 'admin-integrations', label: 'Integrations', href: '/admin/integrations', icon: 'Plug', requiredPermission: 'integrations.manage', section: 'Configuration' },
    { id: 'admin-plugins', label: 'Plugins', href: '/admin/plugins', icon: 'Puzzle', requiredPermission: 'plugins.manage', moduleKey: 'custom_plugins', section: 'Configuration' },
    { id: 'admin-security', label: 'Security', href: '/admin/security', icon: 'Lock', requiredPermission: 'security.manage', section: 'Governance' },
    { id: 'admin-audit', label: 'Audit Logs', href: '/admin/audit-logs', icon: 'ScrollText', requiredPermission: 'audit.view', section: 'Governance' },
    { id: 'admin-settings', label: 'System Settings', href: '/admin/settings', icon: 'Settings', requiredPermission: 'settings.view', section: 'Governance' },
  ],
  platform: [
    { id: 'platform-overview', label: 'Platform Health', href: '/platform', icon: 'Activity', requiredPermission: 'platform.health.view', section: 'Operations' },
    { id: 'platform-institutions', label: 'Institutions', href: '/platform/institutions', icon: 'Building2', requiredPermission: 'platform.institutions.manage', section: 'Tenancy' },
    { id: 'platform-tenants', label: 'Tenant Management', href: '/platform/tenants', icon: 'Layers', requiredPermission: 'platform.institutions.manage', section: 'Tenancy' },
    { id: 'platform-users', label: 'Platform Users', href: '/platform/users', icon: 'Users', requiredPermission: 'platform.users.manage', section: 'Access' },
    { id: 'platform-settings', label: 'Global Configuration', href: '/platform/settings', icon: 'Settings', requiredPermission: 'platform.settings.manage', section: 'System' },
    { id: 'platform-audit', label: 'Global Audit Logs', href: '/platform/audit-logs', icon: 'ScrollText', requiredPermission: 'platform.audit.view', section: 'System' },
    { id: 'platform-install', label: 'Installation', href: '/platform/installation', icon: 'Server', requiredPermission: 'platform.settings.manage', section: 'System' },
  ],
};
