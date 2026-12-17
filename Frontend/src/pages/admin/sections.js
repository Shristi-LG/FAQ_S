// Extra admin dashboard sections (Queries and Users are built into
// AdminDashboard.jsx). Each feature adds its tab here.
import Analytics from './Analytics';
import FaqManager from './FaqManager';
import UnresolvedSearches from './UnresolvedSearches';
import Reports from './Reports';
import GoldenTickets from './GoldenTickets';
import Features from './Features';
import FaqReviewAdmin from './FaqReviewAdmin';
import Jobs from './Jobs';
import AiQueue from './AiQueue';
import AiSettings from './AiSettings';
import AiLogs from './AiLogs';
import SupportInbox from './SupportInbox';
import SupportCategories from './SupportCategories';
import Knowledge from './Knowledge';
import Batches from './Batches';
import Onboarding from './Onboarding';
import AuditLog from './AuditLog';

export const ADMIN_SECTIONS = [
  { key: 'analytics', label: 'Analytics', Component: Analytics },
  { key: 'faqs', label: 'FAQs', Component: FaqManager },
  { key: 'support', label: 'Support', Component: SupportInbox },
  { key: 'support-categories', label: 'Support Categories', Component: SupportCategories },
  { key: 'knowledge', label: 'Knowledge', Component: Knowledge },
  { key: 'ai-queue', label: 'AI Answers', Component: AiQueue },
  { key: 'review', label: 'FAQ Review', Component: FaqReviewAdmin },
  { key: 'unresolved', label: 'Missing FAQs', Component: UnresolvedSearches },
  { key: 'golden', label: 'Golden Tickets', Component: GoldenTickets },
  { key: 'reports', label: 'Reports', Component: Reports },
  { key: 'audit', label: 'Audit & Moderation', Component: AuditLog },
  { key: 'batches', label: 'Batches', Component: Batches },
  { key: 'onboarding', label: 'Onboarding', Component: Onboarding },
  { key: 'jobs', label: 'Jobs', Component: Jobs },
  { key: 'ai-settings', label: 'AI Settings', Component: AiSettings },
  { key: 'ai-logs', label: 'AI Logs', Component: AiLogs },
  { key: 'features', label: 'Features & Settings', Component: Features },
];
