/**
 * Permission catalogue and system role → permission map.
 * Backend is the only authority: the frontend navigates by these keys, it never enforces them.
 */

export const MODULES = [
  'platform',
  'jobs',
  'crm',
  'recruitment',
  'lms',
  'finance',
  'hr',
  'reports',
  'integrations',
] as const;

export type PermissionKey =
  | '*'
  | 'users.manage'
  | 'roles.manage'
  | 'audit.view'
  | 'settings.manage'
  | 'system.health'
  | 'jobs.view'
  | 'jobs.create'
  | 'jobs.edit'
  | 'jobs.delete'
  | 'jobs.import'
  | 'jobs.sync'
  | 'jobs.manage_status'
  | 'leads.view_all'
  | 'leads.view_assigned'
  | 'leads.create'
  | 'leads.edit'
  | 'leads.assign'
  | 'leads.convert'
  | 'leads.import'
  | 'calls.initiate'
  | 'calls.view'
  | 'candidates.view'
  | 'candidates.manage'
  | 'courses.view'
  | 'courses.manage'
  | 'students.view'
  | 'students.manage'
  | 'admissions.manage'
  | 'payments.view'
  | 'payments.submit'
  | 'payments.verify'
  | 'invoices.manage'
  | 'expenses.manage'
  | 'employees.view'
  | 'employees.manage'
  | 'attendance.manage'
  | 'leave.approve'
  | 'reports.view'
  | 'integrations.manage';

export const PERMISSIONS: Array<{ key: PermissionKey; module: string; description: string }> = [
  { key: 'users.manage', module: 'platform', description: 'Create, invite, suspend and manage users' },
  { key: 'roles.manage', module: 'platform', description: 'Create roles and change role permissions' },
  { key: 'audit.view', module: 'platform', description: 'Read the audit trail' },
  { key: 'settings.manage', module: 'platform', description: 'Change organisation and platform settings' },
  { key: 'system.health', module: 'platform', description: 'See system health, jobs and backup status' },
  { key: 'jobs.view', module: 'jobs', description: 'Read the job discovery catalogue' },
  { key: 'jobs.create', module: 'jobs', description: 'Create jobs and employers' },
  { key: 'jobs.edit', module: 'jobs', description: 'Edit job records' },
  { key: 'jobs.delete', module: 'jobs', description: 'Archive or delete job records' },
  { key: 'jobs.import', module: 'jobs', description: 'Import jobs from Excel workbooks' },
  { key: 'jobs.sync', module: 'jobs', description: 'Configure and run the Google Sheets sync' },
  { key: 'jobs.manage_status', module: 'jobs', description: 'Publish, hold or close jobs' },
  { key: 'leads.view_all', module: 'crm', description: 'See every lead in the organisation' },
  { key: 'leads.view_assigned', module: 'crm', description: 'See only leads assigned to the user' },
  { key: 'leads.create', module: 'crm', description: 'Create leads' },
  { key: 'leads.edit', module: 'crm', description: 'Edit lead records and add notes' },
  { key: 'leads.assign', module: 'crm', description: 'Assign or reassign leads (admin only)' },
  { key: 'leads.convert', module: 'crm', description: 'Convert a lead after a verified payment' },
  { key: 'leads.import', module: 'crm', description: 'Import leads from spreadsheets' },
  { key: 'calls.initiate', module: 'crm', description: 'Start a call through the configured provider' },
  { key: 'calls.view', module: 'crm', description: 'See call logs and outcomes' },
  { key: 'candidates.view', module: 'recruitment', description: 'See recruitment cases' },
  { key: 'candidates.manage', module: 'recruitment', description: 'Move candidates through stages' },
  { key: 'courses.view', module: 'lms', description: 'See courses, batches and lessons' },
  { key: 'courses.manage', module: 'lms', description: 'Create and edit courses and batches' },
  { key: 'students.view', module: 'lms', description: 'See students and enrolments' },
  { key: 'students.manage', module: 'lms', description: 'Manage students and enrolments' },
  { key: 'admissions.manage', module: 'lms', description: 'Run admissions: enquiries to enrolment' },
  { key: 'payments.view', module: 'finance', description: 'See payments, invoices and receipts' },
  { key: 'payments.submit', module: 'finance', description: 'Submit a payment for verification' },
  { key: 'payments.verify', module: 'finance', description: 'Verify or reject submitted payments' },
  { key: 'invoices.manage', module: 'finance', description: 'Issue invoices and receipts' },
  { key: 'expenses.manage', module: 'finance', description: 'Record and approve expenses' },
  { key: 'employees.view', module: 'hr', description: 'See employee records' },
  { key: 'employees.manage', module: 'hr', description: 'Manage employees, departments and designations' },
  { key: 'attendance.manage', module: 'hr', description: 'Record attendance' },
  { key: 'leave.approve', module: 'hr', description: 'Approve or reject leave' },
  { key: 'reports.view', module: 'reports', description: 'See dashboards and exportable reports' },
  { key: 'integrations.manage', module: 'integrations', description: 'Configure integrations and credentials' },
];

const ALL = PERMISSIONS.map((p) => p.key);

export const SYSTEM_ROLES: Array<{ key: string; name: string; permissions: PermissionKey[] }> = [
  { key: 'SUPER_ADMIN', name: 'Super Admin', permissions: ['*'] },
  {
    key: 'ADMIN',
    name: 'Administrator',
    permissions: ALL.filter((k) => k !== 'system.health'),
  },
  {
    key: 'SALES_MANAGER',
    name: 'Sales Manager',
    permissions: [
      'jobs.view',
      'leads.view_all',
      'leads.create',
      'leads.edit',
      'leads.convert',
      'leads.import',
      'calls.initiate',
      'calls.view',
      'reports.view',
    ],
  },
  {
    key: 'SALES_EXECUTIVE',
    name: 'Sales Executive',
    permissions: ['jobs.view', 'leads.view_assigned', 'leads.create', 'leads.edit', 'calls.initiate', 'calls.view'],
  },
  {
    key: 'RECRUITMENT_MANAGER',
    name: 'Recruitment Manager',
    permissions: ['jobs.view', 'candidates.view', 'candidates.manage', 'leads.view_all', 'reports.view'],
  },
  { key: 'RECRUITMENT_EXECUTIVE', name: 'Recruitment Executive', permissions: ['jobs.view', 'candidates.view', 'candidates.manage'] },
  {
    key: 'ADMISSIONS_COUNSELLOR',
    name: 'Admissions Counsellor',
    permissions: ['courses.view', 'students.view', 'admissions.manage', 'leads.view_assigned', 'leads.create', 'leads.edit'],
  },
  { key: 'TRAINER', name: 'Trainer', permissions: ['courses.view', 'courses.manage', 'students.view'] },
  { key: 'STUDENT', name: 'Student', permissions: ['courses.view'] },
  {
    key: 'FINANCE_MANAGER',
    name: 'Finance Manager',
    permissions: ['payments.view', 'payments.verify', 'invoices.manage', 'expenses.manage', 'reports.view', 'leads.view_all'],
  },
  {
    key: 'FINANCE_EXECUTIVE',
    name: 'Finance Executive',
    permissions: ['payments.view', 'payments.submit', 'invoices.manage', 'expenses.manage'],
  },
  { key: 'HR_MANAGER', name: 'HR Manager', permissions: ['employees.view', 'employees.manage', 'attendance.manage', 'leave.approve'] },
  { key: 'HR_EXECUTIVE', name: 'HR Executive', permissions: ['employees.view', 'attendance.manage'] },
];

export function resolvePermissions(rolePermissionRows: Array<{ permission: { key: string } }>): string[] {
  const keys = rolePermissionRows.map((r) => r.permission.key);
  return keys.includes('*') ? ['*'] : Array.from(new Set(keys)).sort();
}

export function allows(granted: string[], required: string[]): boolean {
  if (!required.length) return true;
  if (granted.includes('*')) return true;
  return required.every((r) => granted.includes(r));
}
