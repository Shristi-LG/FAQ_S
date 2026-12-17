import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import api from '../../lib/axiosP2';
import { Card, Stat, Empty } from './ui';

const AXIS = { stroke: '#888888', fontSize: 11 };
const GRID = '#2A2A2A';
const TOOLTIP = { contentStyle: { background: '#161616', border: '1px solid #2A2A2A', borderRadius: 8, fontSize: 12 }, labelStyle: { color: '#EFEFEF' } };
const BLUE = '#4d7cff';
const AMBER = '#E8A000';
const GREEN = '#16A34A';

const pct = (x) => `${Math.round((x || 0) * 100)}%`;

export default function Analytics() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/admin/analytics/overview', { params: { days } })
      .then((r) => { setData(r.data); setError(''); })
      .catch(() => setError('Could not load analytics.'));
  }, [days]);

  if (error) return <Empty>{error}</Empty>;
  if (!data) return <div className="h-64 bg-admin-surface rounded-xl animate-pulse" />;

  const { stats, search } = data;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="font-headline-md text-headline-md text-ink-50">Analytics</h1>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}
          className="bg-admin-surface border border-admin-border rounded-lg px-3 py-1.5 text-ink-50 font-body-sm text-body-sm">
          {[7, 30, 90, 180].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Stat label="FAQs" value={stats.faqs} />
        <Stat label="Users" value={stats.users} hint={`${stats.activeUsers} active`} />
        <Stat label="Pending queries" value={stats.queries.pending || 0} />
        <Stat label="Searches" value={search.total} hint={`${search.avgLatencyMs} ms avg`} />
        <Stat label="Zero-result rate" value={pct(search.zeroResultRate)} hint={`CTR ${pct(search.clickThroughRate)}`} />
        <Stat label="Missing-FAQ reports" value={stats.openUnresolvedSearches} hint="open" />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Searches per day">
          {search.perDay.length === 0 ? <Empty>No searches yet.</Empty> : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={search.perDay}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tick={AXIS} tickFormatter={(d) => d.slice(5)} />
                <YAxis tick={AXIS} allowDecimals={false} width={32} />
                <Tooltip {...TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="searches" name="Searches" stroke={BLUE} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="zeroResults" name="Zero results" stroke={AMBER} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="User activity">
          {data.userActivity.length === 0 ? <Empty>No activity yet.</Empty> : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.userActivity}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tick={AXIS} tickFormatter={(d) => d.slice(5)} />
                <YAxis tick={AXIS} allowDecimals={false} width={32} />
                <Tooltip {...TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="queries" name="Questions asked" fill={BLUE} radius={[3, 3, 0, 0]} />
                <Bar dataKey="answers" name="Answered" fill={GREEN} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="FAQ growth (weekly)">
          {data.faqGrowth.length === 0 ? <Empty>No FAQs added in the last 12 weeks.</Empty> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data.faqGrowth}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="week" tick={AXIS} />
                <YAxis tick={AXIS} allowDecimals={false} width={32} />
                <Tooltip {...TOOLTIP} />
                <Bar dataKey="added" name="FAQs added" fill={BLUE} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="Top categories (by helpful votes)">
          {data.topCategories.length === 0 ? <Empty>No FAQs yet.</Empty> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data.topCategories} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid stroke={GRID} horizontal={false} />
                <XAxis type="number" tick={AXIS} allowDecimals={false} />
                <YAxis type="category" dataKey="category" tick={AXIS} width={140} />
                <Tooltip {...TOOLTIP} />
                <Bar dataKey="helpful" name="Helpful votes" fill={GREEN} radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card title="Top searches">
          <QueryList rows={search.topQueries} empty="No searches yet." right={(r) => `${r.count}×`} />
        </Card>
        <Card title="Searches with no results">
          <QueryList rows={search.zeroResultQueries} empty="Every search found something." right={(r) => `${r.count}×`} />
        </Card>
        <Card title="Activity feed">
          {data.feed.length === 0 ? <Empty>Nothing yet.</Empty> : (
            <ul className="flex flex-col gap-3">
              {data.feed.map((f, i) => (
                <li key={i} className="font-body-sm text-body-sm text-ink-200">
                  <span className="material-symbols-outlined text-base align-middle mr-1 text-ink-400">
                    {f.kind === 'faq' ? 'quiz' : f.kind === 'moderation' ? 'gavel' : 'help'}
                  </span>
                  {f.text}
                  <span className="block font-label-mono text-label-mono text-ink-400 mt-0.5">{formatDistanceToNow(new Date(f.at), { addSuffix: true })}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function QueryList({ rows, empty, right }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <ol className="flex flex-col divide-y divide-admin-border">
      {rows.map((r) => (
        <li key={r.query} className="py-2 flex justify-between gap-3 font-body-sm text-body-sm">
          <span className="text-ink-200 truncate">{r.query}</span>
          <span className="font-label-mono text-label-mono text-ink-400 shrink-0">{right(r)}</span>
        </li>
      ))}
    </ol>
  );
}
