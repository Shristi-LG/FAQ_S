import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import StudentLayout from '../components/StudentLayout';
import BadgeList from '../components/BadgeList';
import api from '../lib/axiosP2';
import useAuthStore from '../store/authStore';
import ZoomSection from '../components/account/ZoomSection';

/** Extra account sections registered by later features (Zoom, transcripts…). */
export const ACCOUNT_SECTIONS = [
  { id: 'zoom', title: 'Meeting transcripts', Component: ZoomSection },
];

function Section({ id, title, children }) {
  return (
    <section id={id} className="bg-surface border border-ink-100 rounded-xl p-5 mb-6 scroll-mt-20">
      <h2 className="font-headline-md text-headline-md text-ink-900 mb-4">{title}</h2>
      {children}
    </section>
  );
}

function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState({ ok: true, text: '' });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const r = await api.post('/auth/change-password', form);
      setMsg({ ok: true, text: r.data.message });
      setForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setMsg({ ok: false, text: err?.response?.data?.error || 'Could not change password.' });
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 max-w-sm">
      <input type="password" placeholder="Current password" value={form.currentPassword} onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))} className="px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm" required />
      <input type="password" placeholder="New password (8+ characters)" minLength={8} value={form.newPassword} onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))} className="px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm" required />
      <button className="self-start px-4 py-2 bg-primary text-on-primary rounded-lg font-body-sm text-body-sm">Change password</button>
      {msg.text && <p className={`font-body-sm text-body-sm ${msg.ok ? 'text-conf-high' : 'text-error'}`}>{msg.text}</p>}
    </form>
  );
}

function NotificationSettings() {
  const [s, setS] = useState(null);
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { api.get('/notifications/settings').then((r) => { setS(r.data); setPhone(r.data.phone || ''); }).catch(() => {}); }, []);
  if (!s) return <div className="h-24 bg-ink-50 rounded-lg animate-pulse" />;

  const toggle = (type, ch) => setS((cur) => ({ ...cur, types: cur.types.map((t) => (t.type === type ? { ...t, [ch]: !t[ch] } : t)) }));
  const save = async () => {
    const prefs = Object.fromEntries(s.types.map((t) => [t.type, { inApp: t.inApp, email: t.email, sms: t.sms }]));
    try {
      await api.put('/notifications/settings', { prefs, phone: phone.trim() || null });
      setMsg('Saved.');
    } catch (err) {
      setMsg(err?.response?.data?.error || 'Could not save.');
    }
  };
  const channels = [['inApp', 'In-app'], ['email', 'Email'], ['sms', 'SMS']];
  return (
    <div>
      <table className="w-full font-body-sm text-body-sm">
        <thead>
          <tr className="text-left text-ink-400 font-label-mono text-label-mono uppercase">
            <th className="py-2 font-normal">Event</th>
            {channels.map(([k, l]) => <th key={k} className="py-2 font-normal text-center w-20">{l}{!s.channelsAvailable[k] && <span className="block normal-case text-[10px]">(not set up)</span>}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {s.types.map((t) => (
            <tr key={t.type}>
              <td className="py-2 text-ink-700">{t.label}</td>
              {channels.map(([k]) => (
                <td key={k} className="text-center">
                  <input type="checkbox" checked={!!t[k]} disabled={!s.channelsAvailable[k]} onChange={() => toggle(t.type, k)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-end gap-3 mt-4 flex-wrap">
        <label className="flex flex-col gap-1 font-body-sm text-body-sm text-ink-700">
          Phone for SMS
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" className="px-3 py-2 border border-ink-200 rounded-lg" />
        </label>
        <button onClick={save} className="px-4 py-2 bg-primary text-on-primary rounded-lg font-body-sm text-body-sm">Save settings</button>
        {msg && <span className="font-body-sm text-body-sm text-ink-400">{msg}</span>}
      </div>
    </div>
  );
}

export default function Account() {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const [me, setMe] = useState(null);
  useEffect(() => { api.get('/reputation/me').then((r) => setMe(r.data)).catch(() => {}); }, []);

  const logoutAll = async () => {
    if (!window.confirm('Sign out of every device, including this one?')) return;
    await api.post('/auth/logout-all');
    await logout().catch(() => {});
    navigate('/login');
  };

  return (
    <StudentLayout active="account" title="Account">
      {(user) => (
        <>
          <Section id="profile" title="Profile">
            <p className="font-body-md text-body-md text-ink-900 font-medium">{user.name}</p>
            <p className="font-body-sm text-body-sm text-ink-400">{user.email}</p>
            <p className="font-label-mono text-label-mono text-ink-400 mt-2 uppercase">
              {user.confidenceTier} · {user.reputation || 0} reputation{user.spurtiPoints != null ? ` · ${user.spurtiPoints} Spurti Points` : ''}
              {user.warningCount > 0 && <span className="text-error"> · {user.warningCount} warning(s)</span>}
            </p>
            {me?.badges?.length > 0 && <div className="mt-3"><BadgeList badges={me.badges} /></div>}
          </Section>
          {ACCOUNT_SECTIONS.map(({ id, title, Component }) => (
            <Section key={id} id={id} title={title}><Component user={user} /></Section>
          ))}
          <Section id="notifications" title="Notifications"><NotificationSettings /></Section>
          <Section id="security" title="Security">
            <PasswordForm />
            <div className="border-t border-ink-100 mt-6 pt-4">
              <button onClick={logoutAll} className="px-4 py-2 border border-error/40 text-error rounded-lg font-body-sm text-body-sm hover:bg-error-container">Sign out of all devices</button>
            </div>
          </Section>
        </>
      )}
    </StudentLayout>
  );
}
