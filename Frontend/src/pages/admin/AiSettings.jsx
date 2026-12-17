import { useEffect, useState } from 'react';
import api from '../../lib/axiosP2';
import { Card, Btn, Pill, errMsg, inputCls } from './ui';

const LABEL = { ask: 'Ask AI (chat widget)', auto_answer: 'Auto-answer', faq_audit: 'FAQ audit', extract: 'Knowledge extraction' };

function PipelineRow({ p, providers, onSaved }) {
  const [form, setForm] = useState(p);
  const [msg, setMsg] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    try {
      await api.put(`/admin/ai/config/${p.pipeline}`, {
        provider: form.provider, model: form.model || null, effort: form.effort,
        maxTokens: Number(form.maxTokens), systemPromptExtra: form.systemPromptExtra,
      });
      setMsg('Saved.'); onSaved();
    } catch (e) { setMsg(errMsg(e)); }
  };
  const prov = providers.find((x) => x.id === form.provider);
  return (
    <li className="py-4 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <p className="font-body-sm text-body-sm text-ink-50">{LABEL[p.pipeline] || p.pipeline}</p>
        <Pill tone={p.configured ? 'good' : 'bad'}>{p.configured ? 'ready' : 'no API key'}</Pill>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <select className={inputCls} value={form.provider} onChange={(e) => { set('provider', e.target.value); set('model', ''); }}>
          {providers.map((x) => <option key={x.id} value={x.id}>{x.id}{x.configured ? '' : ' (no key)'}</option>)}
        </select>
        <input className={inputCls} value={form.model || ''} placeholder={prov?.defaultModel} onChange={(e) => set('model', e.target.value)} />
        <select className={inputCls} value={form.effort} onChange={(e) => set('effort', e.target.value)} disabled={form.provider !== 'anthropic'}>
          {['low', 'medium', 'high', 'xhigh', 'max'].map((x) => <option key={x} value={x}>effort: {x}</option>)}
        </select>
        <input className={inputCls} type="number" min={256} max={64000} value={form.maxTokens} onChange={(e) => set('maxTokens', e.target.value)} />
      </div>
      <textarea className={`${inputCls} min-h-[60px]`} value={form.systemPromptExtra} onChange={(e) => set('systemPromptExtra', e.target.value)}
        placeholder="Extra instructions appended to this pipeline's system prompt (optional)" />
      <div className="flex items-center gap-3">
        <Btn variant="primary" onClick={save}>Save</Btn>
        {msg && <span className="font-body-sm text-body-sm text-ink-200">{msg}</span>}
      </div>
    </li>
  );
}

export default function AiSettings() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const load = () => api.get('/admin/ai/config').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);
  return (
    <Card title="AI settings">
      <p className="font-body-sm text-body-sm text-ink-400 mb-2">
        API keys come from the server environment (ANTHROPIC_API_KEY, OPENAI_API_KEY, XAI_API_KEY, MINIMAX_API_KEY). Confidence thresholds and the signed-out quota are under Features → Settings.
      </p>
      {msg && <p className="text-error font-body-sm text-body-sm">{msg}</p>}
      {data && (
        <ul className="divide-y divide-admin-border">
          {data.pipelines.map((p) => <PipelineRow key={`${p.pipeline}-${p.provider}-${p.model}`} p={p} providers={data.providers} onSaved={load} />)}
        </ul>
      )}
    </Card>
  );
}
