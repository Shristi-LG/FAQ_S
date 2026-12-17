// Extra admin dashboard sections (Queries and Users are built into
// AdminDashboard.jsx). Each feature adds its tab here.
import AuditLog from './AuditLog';

export const ADMIN_SECTIONS = [
  { key: 'audit', label: 'Audit & Moderation', Component: AuditLog },
];
