const { z } = require('zod');
const SupportCategory = require('../models/SupportCategory');
const SupportRequest = require('../models/SupportRequest');
const Counter = require('../models/Counter');
const { notify } = require('./notify');
const { emitToAdmins } = require('../lib/realtime');

const DEFAULT_CATEGORIES = [
  { key: 'stipend', name: 'Stipend & payments', icon: 'payments', order: 1,
    description: 'Missing, delayed or incorrect stipend payments.',
    guidance: 'Stipends are paid on the schedule in the FAQ. Before raising a ticket, check that your bank details in your profile are correct and that the payment date has passed.',
    fields: [
      { key: 'month', label: 'Which month is affected?', type: 'text', required: true },
      { key: 'amount_expected', label: 'Amount expected (₹)', type: 'number' },
      { key: 'bank_last4', label: 'Last 4 digits of your account', type: 'text', help: 'Never share your full account number.' },
    ] },
  { key: 'certificate', name: 'Certificates', icon: 'workspace_premium', order: 2,
    description: 'Certificate not received, or details are wrong.',
    guidance: 'Certificates are issued after the programme ends. If a name is misspelled, give the exact spelling you want.',
    fields: [
      { key: 'issue', label: 'What is the problem?', type: 'select', required: true, options: ['Not received', 'Wrong name', 'Wrong dates', 'Other'] },
      { key: 'correct_value', label: 'Correct details', type: 'text' },
    ] },
  { key: 'technical', name: 'Technical issue', icon: 'bug_report', order: 3,
    description: 'Something on the site or a tool is not working.',
    guidance: 'Try a hard refresh and a different browser first. Screenshots of the error help a lot.',
    fields: [
      { key: 'page', label: 'Page or tool', type: 'text', required: true },
      { key: 'steps', label: 'What did you do, and what happened?', type: 'textarea', required: true },
      { key: 'browser', label: 'Browser and device', type: 'text' },
    ] },
  { key: 'account', name: 'Account & access', icon: 'lock_person', order: 4,
    description: 'Login problems, email changes, access to resources.',
    guidance: 'If you forgot your password, use "Forgot password" on the sign-in page first.',
    fields: [{ key: 'problem', label: 'Describe the problem', type: 'textarea', required: true }] },
  { key: 'internship', name: 'Internship & projects', icon: 'work', order: 5,
    description: 'Project allocation, mentors, schedules and deadlines.',
    guidance: 'Check the FAQ for schedules and deadlines before raising a ticket.',
    fields: [
      { key: 'topic', label: 'Topic', type: 'select', required: true, options: ['Project allocation', 'Mentor', 'Deadline extension', 'Other'] },
      { key: 'details', label: 'Details', type: 'textarea', required: true },
    ] },
  { key: 'other', name: 'Something else', icon: 'help', order: 6,
    description: 'Anything not covered above.', guidance: '', fields: [] },
];

async function ensureDefaults() {
  if (await SupportCategory.estimatedDocumentCount()) return;
  await SupportCategory.insertMany(DEFAULT_CATEGORIES).catch(() => {});
}

/** Validate submitted values against a category's field schema. */
function validateValues(category, values = {}) {
  const shape = {};
  for (const f of category.fields) {
    let s;
    if (f.type === 'number') s = z.coerce.number();
    else if (f.type === 'email') s = z.string().trim().email();
    else if (f.type === 'date') s = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
    else if (f.type === 'select') s = z.enum(f.options.length ? f.options : ['']);
    else s = z.string().trim().max(f.type === 'textarea' ? 5000 : 500);
    if (f.type !== 'number' && f.type !== 'select') s = s.refine((v) => !f.required || v.length > 0, `${f.label} is required`);
    shape[f.key] = f.required ? s : z.union([s, z.literal('')]).optional();
  }
  const r = z.object(shape).strip().safeParse(values);
  if (!r.success) {
    const issue = r.error.issues[0];
    const field = category.fields.find((f) => f.key === issue.path[0]);
    throw Object.assign(new Error(`${field ? field.label : issue.path.join('.')}: ${issue.message}`), { status: 400 });
  }
  return r.data;
}

async function create(user, { categoryKey, subject, message, values, attachments }) {
  const category = await SupportCategory.findOne({ key: categoryKey, active: true });
  if (!category) throw Object.assign(new Error('Pick a valid category.'), { status: 400 });
  const clean = validateValues(category, values);
  const ticket = await SupportRequest.create({
    number: await Counter.next('support'),
    user: user._id, category: category._id, subject, values: clean,
    messages: [{ from: 'user', authorName: user.name, body: message, attachments: attachments || [] }],
  });
  emitToAdmins('support:new', { id: String(ticket._id), number: ticket.number, subject });
  return ticket;
}

const STATUS_TEXT = { open: 'reopened', in_progress: 'being worked on', waiting_user: 'waiting for your reply', resolved: 'resolved', closed: 'closed' };

async function notifyUser(ticket, text) {
  await notify(ticket.user, 'support_update', `Ticket #${ticket.number}: ${text}`, `/support/${ticket._id}`, { subject: `Update on support ticket #${ticket.number}` });
}

async function userReply(ticket, user, body, attachments) {
  if (ticket.status === 'closed') throw Object.assign(new Error('This ticket is closed. Open a new one if you still need help.'), { status: 400 });
  ticket.messages.push({ from: 'user', authorName: user.name, body, attachments: attachments || [] });
  if (['resolved', 'waiting_user'].includes(ticket.status)) ticket.status = 'open';
  ticket.lastActivityAt = new Date();
  await ticket.save();
  emitToAdmins('support:reply', { id: String(ticket._id), number: ticket.number });
  return ticket;
}

async function adminReply(ticket, admin, { body, internal, status }) {
  ticket.messages.push({ from: 'admin', authorName: admin.name || 'Support team', body, internal: !!internal });
  if (!internal && !ticket.firstResponseAt) ticket.firstResponseAt = new Date();
  if (status) await setStatus(ticket, status, { silent: true });
  else if (!internal && ticket.status === 'open') ticket.status = 'in_progress';
  ticket.lastActivityAt = new Date();
  await ticket.save();
  if (!internal) await notifyUser(ticket, status ? `${STATUS_TEXT[status]} — the support team replied.` : 'the support team replied.');
  return ticket;
}

async function setStatus(ticket, status, { silent = false } = {}) {
  if (ticket.status === status) return ticket;
  ticket.status = status;
  ticket.resolvedAt = ['resolved', 'closed'].includes(status) ? (ticket.resolvedAt || new Date()) : null;
  ticket.messages.push({ from: 'system', body: `Status changed to ${status.replace('_', ' ')}.` });
  ticket.lastActivityAt = new Date();
  if (!silent) { await ticket.save(); await notifyUser(ticket, `${STATUS_TEXT[status]}.`); }
  return ticket;
}

/** Hide internal notes from the ticket owner. */
function forUser(ticket) {
  const t = ticket.toObject ? ticket.toObject() : ticket;
  return { ...t, messages: t.messages.filter((m) => !m.internal), assignedTo: undefined };
}

module.exports = { DEFAULT_CATEGORIES, ensureDefaults, validateValues, create, userReply, adminReply, setStatus, forUser };
