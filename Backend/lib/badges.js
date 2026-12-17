/** Badge catalogue. `test(stats)` decides whether a user has earned it. */
const BADGES = [
  { key: 'first_answer', name: 'First Answer', icon: 'chat', description: 'Posted a first reply in the forum.', test: (s) => s.comments >= 1 },
  { key: 'first_solve', name: 'First Solve', icon: 'task_alt', description: 'Had an answer accepted.', test: (s) => s.accepted >= 1 },
  { key: 'problem_solver', name: 'Problem Solver', icon: 'military_tech', description: '10 accepted answers.', test: (s) => s.accepted >= 10 },
  { key: 'contributor', name: 'Contributor', icon: 'star', description: 'Reached 10 reputation.', test: (s) => s.reputation >= 10 },
  { key: 'helper', name: 'Helper', icon: 'volunteer_activism', description: 'Reached 50 reputation.', test: (s) => s.reputation >= 50 },
  { key: 'mentor', name: 'Mentor', icon: 'school', description: 'Reached 200 reputation.', test: (s) => s.reputation >= 200 },
  { key: 'sage', name: 'Sage', icon: 'auto_awesome', description: 'Reached 500 reputation.', test: (s) => s.reputation >= 500 },
  { key: 'expert', name: 'Expert', icon: 'workspace_premium', description: 'Promoted to Expert by peers or admins.', test: (s) => s.expert },
];

const byKey = new Map(BADGES.map((b) => [b.key, b]));
const describe = (key) => {
  const b = byKey.get(key);
  return b ? { key: b.key, name: b.name, icon: b.icon, description: b.description } : { key, name: key, icon: 'verified', description: '' };
};

module.exports = { BADGES, describe };
