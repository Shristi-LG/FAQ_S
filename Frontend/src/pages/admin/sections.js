// Extra admin dashboard sections (Queries and Users are built into
// AdminDashboard.jsx). Each feature adds its tab here.
import Analytics from './Analytics';
import FaqManager from './FaqManager';
import UnresolvedSearches from './UnresolvedSearches';
import Reports from './Reports';
import GoldenTickets from './GoldenTickets';
import Features from './Features';
import AuditLog from './AuditLog';

export const ADMIN_SECTIONS = [
  { key: 'analytics', label: 'Analytics', Component: Analytics },
  { key: 'faqs', label: 'FAQs', Component: FaqManager },
  { key: 'unresolved', label: 'Missing FAQs', Component: UnresolvedSearches },
  { key: 'golden', label: 'Golden Tickets', Component: GoldenTickets },
  { key: 'reports', label: 'Reports', Component: Reports },
  { key: 'audit', label: 'Audit & Moderation', Component: AuditLog },
  { key: 'features', label: 'Features & Settings', Component: Features },
];
