/**
 * Notification event catalogue: label shown in settings and default channels.
 * Users can override channels per type in /account.
 */
const TYPES = {
  new_reply:            { label: 'Someone replies to your question', defaults: { inApp: true, email: false, sms: false } },
  comment_reply:        { label: 'Someone replies to your comment', defaults: { inApp: true, email: false, sms: false } },
  post_answered:        { label: 'Your question is answered', defaults: { inApp: true, email: true, sms: false } },
  followed_answered:    { label: 'A question you follow is answered', defaults: { inApp: true, email: true, sms: false } },
  answer_accepted:      { label: 'Your answer is accepted', defaults: { inApp: true, email: false, sms: false } },
  answer_flagged:       { label: 'Your answer is removed after flags', defaults: { inApp: true, email: true, sms: false } },
  post_deleted:         { label: 'Moderators remove your post', defaults: { inApp: true, email: true, sms: false } },
  badge_awarded:        { label: 'You earn a badge', defaults: { inApp: true, email: false, sms: false } },
  expert_promoted:      { label: 'You are promoted to Expert', defaults: { inApp: true, email: true, sms: false } },
  moderation_warning:   { label: 'You receive a moderator warning', defaults: { inApp: true, email: true, sms: false } },
  missing_faq_answered: { label: 'A missing FAQ you reported is added', defaults: { inApp: true, email: true, sms: false } },
  golden_ticket_update: { label: 'Your Golden Ticket is resolved', defaults: { inApp: true, email: true, sms: true } },
  support_update:       { label: 'Your support ticket is updated', defaults: { inApp: true, email: true, sms: false } },
  faq_review:           { label: 'An FAQ you can review needs a check', defaults: { inApp: true, email: false, sms: false } },
  announcement:         { label: 'Announcements from the team', defaults: { inApp: true, email: false, sms: false } },
};

module.exports = { TYPES };
