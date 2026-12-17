import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import StudentLayout from '../components/StudentLayout';
import ImageAttach, { fileUrl } from '../components/ImageAttach';
import ReportButton from '../components/ReportButton';
import api from '../lib/axiosP2';

const TIER_BADGE = { expert: '★★★ Expert', trusted: '★★ Trusted' };

function AuthorTag({ author }) {
  return (
    <span className="font-label-mono text-label-mono text-ink-400">
      {author._id && author.role === 'student'
        ? <Link to={`/u/${author._id}`} className="text-ink-700 font-medium hover:text-primary">{author.name}</Link>
        : <span className="text-ink-700 font-medium">{author.name}</span>}
      {author.role === 'admin' && <span className="ml-2 text-primary">ADMIN</span>}
      {TIER_BADGE[author.tier] && <span className="ml-2 text-conf-high">{TIER_BADGE[author.tier]}</span>}
    </span>
  );
}

function Composer({ onSubmit, placeholder = 'Write an answer…', autoFocus = false, onCancel }) {
  const [body, setBody] = useState('');
  const [images, setImages] = useState([]);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (body.trim().length < 2) return;
    setError('');
    const ok = await onSubmit({ body: body.trim(), imageUrls: images }).catch((err) => {
      setError(err?.response?.data?.error || 'Could not post.');
      return false;
    });
    if (ok !== false) { setBody(''); setImages([]); }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} maxLength={5000}
        className="w-full min-h-[90px] px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <ImageAttach urls={images} onChange={setImages} />
        <div className="flex gap-2">
          {onCancel && <button type="button" onClick={onCancel} className="font-body-sm text-body-sm text-ink-400 px-2">Cancel</button>}
          <button type="submit" disabled={body.trim().length < 2} className="px-4 py-1.5 bg-primary text-on-primary rounded-lg font-body-sm text-body-sm disabled:opacity-40">Post</button>
        </div>
      </div>
      {error && <p className="font-body-sm text-body-sm text-error">{error}</p>}
    </form>
  );
}

function CommentNode({ c, childrenOf, depth, ctx }) {
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.body);
  const kids = childrenOf.get(String(c._id)) || [];
  const gone = c.isDeleted || c.isHidden;

  return (
    <div className={depth > 0 ? 'ml-4 md:ml-8 pl-4 border-l-2 border-ink-100' : ''}>
      <div className={`py-3 ${c.isAccepted ? 'bg-conf-high/5 border border-conf-high/30 rounded-xl px-3' : ''} ${c.pending ? 'opacity-60' : ''}`}>
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <AuthorTag author={c.author} />
          <span className="font-label-mono text-label-mono text-ink-400">· {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}{c.editedAt ? ' · edited' : ''}</span>
          {c.isAccepted && <span className="font-label-mono text-label-mono text-conf-high">✓ ACCEPTED ANSWER</span>}
          {c.isVerified && !c.isAccepted && <span className="font-label-mono text-label-mono text-primary">✓ VERIFIED</span>}
        </div>
        {editing ? (
          <div className="flex flex-col gap-2">
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="w-full min-h-[80px] px-3 py-2 border border-ink-200 rounded-lg font-body-sm text-body-sm" />
            <div className="flex gap-2">
              <button onClick={async () => { if (await ctx.edit(c, draft)) setEditing(false); }} className="px-3 py-1 bg-primary text-on-primary rounded-lg font-body-sm text-body-sm">Save</button>
              <button onClick={() => { setEditing(false); setDraft(c.body); }} className="font-body-sm text-body-sm text-ink-400">Cancel</button>
            </div>
          </div>
        ) : (
          <p className={`font-body-md text-body-md whitespace-pre-line ${gone ? 'text-ink-400 italic' : 'text-ink-900'}`}>{c.body}</p>
        )}
        {c.imageUrls?.length > 0 && (
          <div className="flex gap-2 mt-2 flex-wrap">
            {c.imageUrls.map((u) => <a key={u} href={fileUrl(u)} target="_blank" rel="noreferrer"><img src={fileUrl(u)} alt="" className="max-h-40 rounded-lg border border-ink-100" /></a>)}
          </div>
        )}
        {!gone && !c.pending && (
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <div className="flex items-center gap-1">
              <button onClick={() => ctx.vote(c, c.myVote === 1 ? 0 : 1)} disabled={c.isMine} title="Helpful"
                className={`material-symbols-outlined text-lg ${c.myVote === 1 ? 'text-primary' : 'text-ink-400 hover:text-primary'} disabled:opacity-30`}>arrow_upward</button>
              <span className="font-label-mono text-label-mono text-ink-700 min-w-[1.5rem] text-center">{c.score}</span>
              <button onClick={() => ctx.vote(c, c.myVote === -1 ? 0 : -1)} disabled={c.isMine} title="Not helpful"
                className={`material-symbols-outlined text-lg ${c.myVote === -1 ? 'text-error' : 'text-ink-400 hover:text-error'} disabled:opacity-30`}>arrow_downward</button>
            </div>
            <button onClick={() => setReplying((r) => !r)} className="font-label-mono text-label-mono text-ink-400 hover:text-primary">Reply</button>
            {ctx.isAsker && !c.isMine && c.author.role !== undefined && (
              <button onClick={() => ctx.accept(c)} className={`font-label-mono text-label-mono ${c.isAccepted ? 'text-conf-high' : 'text-ink-400 hover:text-conf-high'}`}>
                {c.isAccepted ? 'Unaccept' : 'Accept answer'}
              </button>
            )}
            {c.isMine && !c.isAccepted && <button onClick={() => setEditing(true)} className="font-label-mono text-label-mono text-ink-400 hover:text-primary">Edit</button>}
            {c.isMine && !c.isAccepted && <button onClick={() => ctx.remove(c)} className="font-label-mono text-label-mono text-ink-400 hover:text-error">Delete</button>}
            {!c.isMine && <ReportButton targetType="comment" targetId={c._id} />}
          </div>
        )}
        {replying && (
          <div className="mt-3">
            <Composer placeholder={`Reply to ${c.author.name}…`} autoFocus onCancel={() => setReplying(false)}
              onSubmit={async (body) => { await ctx.post({ ...body, parentId: c._id }); setReplying(false); }} />
          </div>
        )}
      </div>
      {kids.map((k) => <CommentNode key={k._id} c={k} childrenOf={childrenOf} depth={depth + 1} ctx={ctx} />)}
    </div>
  );
}

export default function QueryThread() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    api.get(`/community/queries/${id}`).then((r) => setData(r.data)).catch((e) => setError(e?.response?.data?.error || 'Could not load this question.'));
  }, [id]);
  useEffect(load, [load]);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2500); };
  const patchComment = (cid, patch) => setData((d) => ({ ...d, comments: d.comments.map((c) => (String(c._id) === String(cid) ? { ...c, ...patch } : c)) }));

  const ctx = useMemo(() => ({
    isAsker: !!data?.query?.isMine,
    async post(body) {
      // Optimistic: show the comment immediately, swap in the server copy.
      const tempId = `tmp-${Date.now()}`;
      const temp = { _id: tempId, parent: body.parentId || null, body: body.body, imageUrls: body.imageUrls, author: { name: 'You' }, score: 0, myVote: 0, createdAt: new Date().toISOString(), pending: true, isMine: true };
      setData((d) => ({ ...d, comments: [...d.comments, temp] }));
      try {
        const r = await api.post(`/community/queries/${id}/comments`, body);
        setData((d) => ({ ...d, comments: d.comments.map((c) => (c._id === tempId ? r.data : c)), query: { ...d.query, commentCount: (d.query.commentCount || 0) + 1 } }));
      } catch (err) {
        setData((d) => ({ ...d, comments: d.comments.filter((c) => c._id !== tempId) }));
        throw err;
      }
    },
    async vote(c, value) {
      const before = { myVote: c.myVote, score: c.score };
      patchComment(c._id, { myVote: value, score: c.score - c.myVote + value });
      try {
        const r = await api.post(`/community/comments/${c._id}/vote`, { value });
        patchComment(c._id, { myVote: r.data.myVote, score: r.data.upvotes - r.data.downvotes });
      } catch (err) {
        patchComment(c._id, before);
        flash(err?.response?.data?.error || 'Vote failed.');
      }
    },
    async accept(c) {
      try { await api.post(`/community/comments/${c._id}/accept`); load(); } catch (err) { flash(err?.response?.data?.error || 'Could not accept.'); }
    },
    async edit(c, body) {
      try {
        const r = await api.patch(`/community/comments/${c._id}`, { body });
        patchComment(c._id, { body: r.data.body, editedAt: r.data.editedAt });
        return true;
      } catch (err) { flash(err?.response?.data?.error || 'Edit failed.'); return false; }
    },
    async remove(c) {
      if (!window.confirm('Delete this comment?')) return;
      try { await api.delete(`/community/comments/${c._id}`); patchComment(c._id, { isDeleted: true, body: '[deleted]', imageUrls: [] }); } catch (err) { flash(err?.response?.data?.error || 'Delete failed.'); }
    },
  }), [data?.query?.isMine, id, load]);

  const childrenOf = useMemo(() => {
    const m = new Map();
    for (const c of data?.comments || []) {
      const k = c.parent ? String(c.parent) : 'root';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(c);
    }
    return m;
  }, [data?.comments]);

  const upvote = async () => {
    const prev = { upvoted: data.upvoted, voteCount: data.query.voteCount };
    setData((d) => ({ ...d, upvoted: !d.upvoted, query: { ...d.query, voteCount: d.query.voteCount + (d.upvoted ? -1 : 1) } }));
    try {
      const r = await api.post(`/community/queries/${id}/upvote`);
      setData((d) => ({ ...d, upvoted: r.data.upvoted, query: { ...d.query, voteCount: r.data.voteCount } }));
    } catch (err) {
      setData((d) => ({ ...d, upvoted: prev.upvoted, query: { ...d.query, voteCount: prev.voteCount } }));
      flash(err?.response?.data?.error || 'Could not vote.');
    }
  };
  const bookmark = async () => {
    setData((d) => ({ ...d, bookmarked: !d.bookmarked }));
    const r = await api.post('/community/bookmarks', { targetType: 'query', targetId: id }).catch(() => null);
    if (r) setData((d) => ({ ...d, bookmarked: r.data.bookmarked }));
  };
  const share = async () => {
    await navigator.clipboard?.writeText(window.location.href);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  const q = data?.query;
  return (
    <StudentLayout active="forum">
      <Link to="/forum" className="font-body-sm text-body-sm text-primary hover:underline flex items-center gap-1 mb-6">
        <span className="material-symbols-outlined text-base">arrow_back</span> Forum
      </Link>
      {error && <p className="text-error font-body-md text-body-md">{error}</p>}
      {!data && !error && <div className="h-48 bg-ink-50 rounded-xl animate-pulse" />}
      {q && (
        <>
          <article className="bg-surface border border-ink-100 rounded-xl p-5 mb-6">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              {q.category?.name && <span className="font-label-mono text-label-mono text-primary uppercase">{q.category.name}</span>}
              <span className={`font-label-mono text-label-mono uppercase ${q.status === 'answered' ? 'text-conf-high' : 'text-ink-400'}`}>{q.status.replace('_', ' ')}</span>
            </div>
            <h1 className="font-headline-md text-headline-md text-ink-900">{q.title}</h1>
            <p className="font-label-mono text-label-mono text-ink-400 mt-2">
              asked by {q.submittedBy?.name || 'a student'} · {formatDistanceToNow(new Date(q.createdAt), { addSuffix: true })}
            </p>
            {q.screenshotUrl && <img src={fileUrl(q.screenshotUrl)} alt="" className="mt-3 max-h-60 rounded-lg border border-ink-100" />}
            {q.tags?.length > 0 && (
              <div className="flex gap-2 flex-wrap mt-3">{q.tags.map((t) => <span key={t} className="font-label-mono text-label-mono text-ink-400 bg-surface-container px-2 py-0.5 rounded-full">#{t}</span>)}</div>
            )}
            {q.answer && q.status === 'answered' && (
              <div className="mt-4 p-3 bg-conf-high/5 border border-conf-high/30 rounded-lg">
                <p className="font-label-mono text-label-mono text-conf-high uppercase mb-1">{q.answerSource === 'ai' ? 'AI answer' : q.isTrustedAnswer ? 'Community answer' : 'Official answer'}</p>
                <p className="font-body-sm text-body-sm text-ink-900 whitespace-pre-line">{q.answer}</p>
              </div>
            )}
            <div className="flex items-center gap-4 mt-4 flex-wrap">
              <button onClick={upvote} disabled={q.isMine}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border font-body-sm text-body-sm disabled:opacity-40 ${data.upvoted ? 'border-primary text-primary bg-blue-100' : 'border-ink-200 text-ink-700 hover:border-primary'}`}>
                <span className="material-symbols-outlined text-base">arrow_upward</span>{q.voteCount} · {data.upvoted ? 'Following' : 'I have this question too'}
              </button>
              <button onClick={bookmark} className={`flex items-center gap-1 font-body-sm text-body-sm ${data.bookmarked ? 'text-primary' : 'text-ink-400 hover:text-primary'}`}>
                <span className="material-symbols-outlined text-base" style={{ fontVariationSettings: data.bookmarked ? "'FILL' 1" : "'FILL' 0" }}>bookmark</span>{data.bookmarked ? 'Saved' : 'Save'}
              </button>
              <button onClick={share} className="flex items-center gap-1 font-body-sm text-body-sm text-ink-400 hover:text-primary">
                <span className="material-symbols-outlined text-base">share</span>{copied ? 'Link copied' : 'Share'}
              </button>
              {!q.isMine && <ReportButton targetType="query" targetId={q._id} />}
            </div>
          </article>

          <h2 className="font-label-mono text-label-mono text-ink-400 uppercase mb-2">{data.comments.filter((c) => !c.isDeleted).length} replies</h2>
          <div className="flex flex-col divide-y divide-ink-100 mb-8">
            {(childrenOf.get('root') || []).map((c) => <CommentNode key={c._id} c={c} childrenOf={childrenOf} depth={0} ctx={ctx} />)}
          </div>
          <div className="bg-surface border border-ink-100 rounded-xl p-4">
            <h3 className="font-body-md text-body-md font-medium text-ink-900 mb-2">Your answer</h3>
            <Composer onSubmit={ctx.post} />
          </div>
        </>
      )}
      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-ink-900 text-white px-4 py-2 rounded-lg font-body-sm text-body-sm shadow-lg">{toast}</div>}
    </StudentLayout>
  );
}
