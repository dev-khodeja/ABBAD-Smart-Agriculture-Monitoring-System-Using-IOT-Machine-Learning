import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND, Logo } from '../brand.jsx';
import { api } from '../api.js';

const CROPS = [
  { id: 'rice', bn: 'ধান' }, { id: 'tomato', bn: 'টমেটো' }, { id: 'potato', bn: 'আলু' },
  { id: 'corn', bn: 'ভুট্টা' }, { id: 'pepper', bn: 'ক্যাপসিকাম' },
  { id: 'strawberry', bn: 'স্ট্রবেরি' }, { id: 'apple', bn: 'আপেল' },
];
const cropName = id => (CROPS.find(c => c.id === id) || { bn: 'ফসলের' }).bn;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const bn = n => Number(n).toLocaleString('bn-BD');
const pct = c => bn(Math.round(c * 100));

async function shrink(file, max = 1024) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
    return blob || file;
  } catch {
    return file;
  }
}

function Bar({ value, color }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-white/10">
      <div className="h-full rounded-full" style={{ width: Math.round(value * 100) + '%', background: color }} />
    </div>
  );
}

function Result({ r }) {
  const best = r.top[0];
  const cn = cropName(r.crop);
  const notLeaf = r.reason === 'not_leaf' || r.reason === 'wrong_crop';
  const tone = !r.sure
    ? { head: r.reason === 'wrong_crop' ? `ছবিটা ${cn}-এর পাতার সাথে মিলছে না` : r.reason === 'not_leaf' ? `এটা ${cn}-এর পাতার ছবি মনে হচ্ছে না` : 'মডেল নিশ্চিত হতে পারেনি', color: '#FFC857', bg: 'rgba(255,200,87,.12)', border: 'rgba(255,200,87,.40)', grad: 'linear-gradient(90deg,#FFC857,#FFE29A)' }
    : best.healthy
      ? { head: 'সুস্থ পাতা মনে হচ্ছে', color: '#34D399', bg: 'rgba(52,211,153,.14)', border: 'rgba(52,211,153,.45)', grad: 'linear-gradient(90deg,#34D399,#C8F26B)' }
      : { head: 'সম্ভাব্য সমস্যা', color: '#FB7185', bg: 'rgba(251,113,133,.14)', border: 'rgba(251,113,133,.45)', grad: 'linear-gradient(90deg,#FB7185,#FFC857)' };

  return (
    <div className="mt-4 space-y-3">
      {r.classesMissing && (
        <p role="note" className="rounded-xl border border-[var(--amber)] bg-white/5 p-3 text-sm text-[var(--amber)]">
          এই মডেলের রোগের নামের তালিকা এখনো বসানো হয়নি (ml/leaf/rice_classes.txt), তাই ফলাফল ক্লাস নম্বরে দেখানো হচ্ছে।
        </p>
      )}
      <div className="rounded-2xl border p-4" style={{ background: tone.bg, borderColor: tone.border }}>
        <p className="text-sm font-semibold" style={{ color: tone.color }}>{tone.head}</p>
        {r.sure && (
          <>
            <p className="font-display mt-1 text-3xl leading-tight">{best.bn}</p>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">নিশ্চিততা {pct(best.conf)}%</p>
            <div className="mt-2"><Bar value={best.conf} color={tone.grad} /></div>
          </>
        )}
        {r.sure ? (
          <>
            <p className="mt-4 font-semibold">{best.healthy ? 'জেনে রাখুন' : 'করণীয় (সাধারণ পরামর্শ)'}</p>
            <p className="text-[var(--ink-soft)]">{best.advice}</p>
            {best.shared && !best.healthy && <p className="mt-2 text-xs text-[var(--ink-soft)]">এই রোগ একাধিক ফসলে প্রায় একই রকম দেখায়, তাই ছবির ফসলটা নিজে মিলিয়ে নিন।</p>}
          </>
        ) : (
          <p className="mt-3 text-[var(--ink-soft)]">
            {r.reason === 'wrong_crop'
              ? `ছবির পাতা ${cn}-এর মতো লাগছে না, তাই রোগের নাম বলা হচ্ছে না। উপরে ফসল ঠিক বেছেছেন কিনা দেখুন, তারপর একটা পাতা কাছ থেকে, ভালো আলোয়, ছবির মাঝখানে রেখে আবার তুলুন।`
              : notLeaf
              ? `ছবিতে ${cn}-এর পাতা বোঝা যায়নি, তাই কোনো রোগের নাম বলা হচ্ছে না। একটা ${cn}-এর পাতা কাছ থেকে, ভালো আলোয়, ছবির মাঝখানে রেখে আবার তুলুন।`
              : 'ছবিটা ঠিক বোঝা যায়নি, তাই নিশ্চিত করে কোনো রোগের নাম বলা হচ্ছে না। ভালো আলোয়, একটা পাতা কাছ থেকে, দাগটা মাঝখানে রেখে আবার তুলুন। তবুও অনিশ্চিত থাকলে ছবিসহ উপজেলা কৃষি অফিসে দেখান।'}
          </p>
        )}
      </div>

      {!notLeaf && <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
        <p className="text-sm font-semibold">{r.sure ? 'অন্য সম্ভাবনা' : 'মডেলের অনুমান (নিশ্চিত নয়, ভরসা করবেন না)'}</p>
        <ul className="mt-2 space-y-2">
          {r.top.map(t => (
            <li key={t.en}>
              <div className="flex justify-between text-sm"><span>{t.bn}</span><span className="text-[var(--ink-soft)]">{pct(t.conf)}%</span></div>
              <Bar value={t.conf} color="linear-gradient(90deg,#7DD3FC,#34D399)" />
            </li>
          ))}
        </ul>
      </div>}
      <p className="text-xs text-[var(--ink-faint)]">
        এটা কম্পিউটারের অনুমান, নিশ্চিত রোগ নির্ণয় নয়। ক্ষতি বেশি মনে হলে ছবিসহ উপজেলা কৃষি অফিসে দেখিয়ে সঠিক ব্যবস্থা জেনে নিন।
        {r.crop !== 'rice' && ' এই মডেল মাঠের আসল ছবিতে ল্যাবের পরিষ্কার ছবির চেয়ে কম নির্ভুল হতে পারে, তাই নিশ্চিত না হলে কৃষি অফিসে দেখান।'}
      </p>
    </div>
  );
}

const when = d => new Date(d).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });

function summary(it) {
  const best = it.top && it.top[0];
  if (!it.sure || !best) return { text: it.reason === 'not_leaf' ? `${cropName(it.crop)}-এর পাতা মনে হয়নি` : it.reason === 'wrong_crop' ? 'ফসল মেলেনি' : 'মডেল নিশ্চিত হতে পারেনি', color: '#FFC857' };
  return best.healthy ? { text: 'সুস্থ পাতা মনে হয়েছে', color: '#34D399' } : { text: best.bn, color: '#FB7185' };
}

function History() {
  const nav = useNavigate();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);

  const fail = x => {
    if (x.message === 'unauthorized') { localStorage.clear(); return nav('/login'); }
    setErr(x.message);
  };

  const load = async (skip = 0) => {
    setLoading(true);
    setErr('');
    try {
      const d = await api(`/leaf/history?skip=${skip}&limit=10`);
      setItems(prev => (skip ? [...prev, ...d.items] : d.items));
      setTotal(d.total);
      setHasMore(d.hasMore);
    } catch (x) { fail(x); }
    setLoading(false);
  };
  useEffect(() => { load(0); }, []);

  const remove = async it => {
    if (!window.confirm('এই পরীক্ষাটা ইতিহাস থেকে মুছে ফেলবেন?')) return;
    try {
      await api('/leaf/history/' + it._id, { method: 'DELETE' });
      setItems(prev => prev.filter(x => x._id !== it._id));
      setTotal(t => t - 1);
      setOpen(null);
    } catch (x) { fail(x); }
  };

  return (
    <div className="mt-2">
      <h2 className="font-display text-3xl">পাতা পরীক্ষার ইতিহাস</h2>
      <p className="mt-1 text-[var(--ink-soft)]">
        {total ? `এ পর্যন্ত ${bn(total)}টা পরীক্ষা করা হয়েছে। দেখতে যেকোনোটাতে চাপ দিন।` : 'আগের সব পরীক্ষা এখানে জমা থাকবে।'}
      </p>

      {err && <p role="alert" className="mt-3 text-sm text-[var(--rose)]">{err}</p>}
      {!loading && !err && !items.length && (
        <p className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4 text-[var(--ink-soft)]">এখনো কোনো পরীক্ষা করা হয়নি। "নতুন পরীক্ষা" ট্যাবে গিয়ে একটা পাতার ছবি দিন।</p>
      )}

      <ul className="mt-4 space-y-3">
        {items.map(it => {
          const sm = summary(it);
          const isOpen = open === it._id;
          return (
            <li key={it._id} className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <button onClick={() => setOpen(isOpen ? null : it._id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 text-left">
                {it.file
                  ? <img src={'/uploads/' + it.file} alt="পাতার ছবি" loading="lazy" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                  : <div className="h-16 w-16 shrink-0 rounded-xl bg-white/10" aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug" style={{ color: sm.color }}>{sm.text}</span>
                  {it.sure && it.top[0] && <span className="block text-sm text-[var(--ink-soft)]">নিশ্চিততা {pct(it.top[0].conf)}%</span>}
                  <span className="block text-xs text-[var(--ink-faint)]">{when(it.createdAt)}</span>
                </span>
                <span className="shrink-0 text-[var(--ink-faint)]" aria-hidden="true">{isOpen ? '▲' : '▼'}</span>
              </button>

              {isOpen && (
                <div className="mt-3">
                  {it.file && <img src={'/uploads/' + it.file} alt="পাতার ছবি" className="max-h-80 w-full rounded-2xl object-contain" />}
                  <Result r={it} />
                  <button onClick={() => remove(it)} className="btn btn-ghost mt-3 w-full text-[var(--rose)]">ইতিহাস থেকে মুছুন</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {loading && <p className="mt-4 text-[var(--ink-soft)]">লোড হচ্ছে...</p>}
      {hasMore && !loading && <button onClick={() => load(items.length)} className="btn btn-ghost mt-4 w-full">আরও পুরোনো পরীক্ষা দেখুন</button>}
    </div>
  );
}

export default function Leaf() {
  const [tab, setTab] = useState('new');
  const [crop, setCrop] = useState(CROPS[0].id);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const gallery = useRef(null);
  const camera = useRef(null);
  const nav = useNavigate();

  useEffect(() => { document.title = `পাতার রোগ · ${BRAND}`; }, []);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pick = e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setResult(null);
    if (!TYPES.includes(f.type)) { setFile(null); setPreview(''); return setErr('JPG, PNG বা WEBP ছবি দিন'); }
    setErr('');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const analyze = async () => {
    setBusy(true);
    setErr('');
    setResult(null);
    try {
      const blob = await shrink(file);
      const res = await fetch('/api/leaf?crop=' + crop, {
        method: 'POST',
        headers: { 'Content-Type': blob.type || file.type, Authorization: 'Bearer ' + localStorage.getItem('token') },
        body: blob,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { localStorage.clear(); return nav('/login'); }
      if (!res.ok) throw new Error(data.error || 'ছবি বিশ্লেষণ করা যায়নি');
      setResult(data);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-6">
      <header className="rise flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-3">
          <Logo size={40} />
          <h1 className="font-brand grad-text text-3xl" style={{ backgroundImage: 'linear-gradient(120deg,#C8F26B,#34D399 60%,#2DD4BF)' }}>{BRAND}</h1>
        </div>
        <Link to="/dashboard" className="btn btn-ghost !py-1.5 text-sm">ড্যাশবোর্ডে ফিরুন</Link>
      </header>

      <section className="glass rise p-5 sm:p-6">
        <div className="mb-4 flex gap-2" role="tablist" aria-label="পাতা পরীক্ষা">
          {[['new', 'নতুন পরীক্ষা'], ['history', 'ইতিহাস']].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={'chip !px-4 !py-1.5 !text-sm ' + (tab === id ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)]')}
              style={tab === id ? { background: 'rgba(52,211,153,.2)', borderColor: 'rgba(52,211,153,.6)' } : undefined}>{label}</button>
          ))}
        </div>

        {tab === 'history' ? <History /> : (<>
        <h2 className="font-display text-3xl">পাতার রোগ শনাক্ত</h2>
        <p className="mt-1 text-[var(--ink-soft)]">পাতার ছবি দিন, কম্পিউটার বলবে কী সমস্যা হতে পারে আর কী করবেন।</p>

        <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="ফসল">
          {CROPS.map(c => (
            <button key={c.id} role="radio" aria-checked={crop === c.id} onClick={() => setCrop(c.id)}
              className={'chip ' + (crop === c.id ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)]')}
              style={crop === c.id ? { background: 'rgba(52,211,153,.2)', borderColor: 'rgba(52,211,153,.6)' } : undefined}>{c.bn}</button>
          ))}
        </div>

        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-[var(--ink-soft)]">
          <li>একটা পাতা নিন, দাগটা ছবির মাঝখানে রাখুন</li>
          <li>কাছ থেকে, ভালো আলোয় তুলুন (ঝাপসা বা অন্ধকার ছবিতে ভুল হয়)</li>
          <li>সম্ভব হলে সাদা বা সরল ব্যাকগ্রাউন্ডে ধরুন</li>
        </ul>

        <div className="mt-5 flex flex-wrap gap-3">
          <button onClick={() => gallery.current.click()} className="btn btn-ghost">ছবি বাছুন</button>
          <button onClick={() => camera.current.click()} className="btn btn-ghost">ক্যামেরায় তুলুন</button>
          <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} className="hidden" aria-label="গ্যালারি থেকে ছবি বাছুন" />
          <input ref={camera} type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" aria-label="ক্যামেরায় ছবি তুলুন" />
        </div>

        {preview && (
          <div className="mt-4">
            <img src={preview} alt="আপনার দেওয়া পাতার ছবি" className="max-h-80 w-full rounded-2xl object-contain" />
            <button onClick={analyze} disabled={busy} className="btn mt-4 w-full py-3">{busy ? 'পরীক্ষা চলছে, একটু অপেক্ষা করুন...' : 'পরীক্ষা করুন'}</button>
          </div>
        )}

        {err && <p role="alert" className="mt-3 text-sm text-[var(--rose)]">{err}</p>}
        {result && <Result r={result} />}
        {result && result.id && <p className="mt-2 text-xs text-[var(--ink-faint)]">এই পরীক্ষাটা "ইতিহাস" ট্যাবে রাখা হয়েছে।</p>}
        </>)}
      </section>
    </div>
  );
}
