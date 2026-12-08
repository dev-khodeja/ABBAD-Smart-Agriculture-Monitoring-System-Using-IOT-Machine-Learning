import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { BRAND, Logo } from '../brand.jsx';

const bn = n => Number(n).toLocaleString('bn-BD');
const when = d => new Date(d).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
const whenFull = d => new Date(d).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Dhaka' });
const dayName = (iso, i) => (i === 0 ? 'আজ' : i === 1 ? 'আগামীকাল' : new Date(iso).toLocaleDateString('bn-BD', { weekday: 'long' }));

const TONE = {
  yes:  { grad: 'linear-gradient(120deg,#C8F26B,#34D399)', glow: 'rgba(52,211,153,.30)', mark: 'সেচ দিন' },
  wait: { grad: 'linear-gradient(120deg,#FFE29A,#FFA94D)', glow: 'rgba(255,169,77,.28)', mark: 'নিজে পরীক্ষা' },
  no:   { grad: 'linear-gradient(120deg,#BAE6FD,#60A5FA)', glow: 'rgba(96,165,250,.28)', mark: 'সেচ নয়' },
};

const KIND = {
  pest:       { name: 'ক্ষতিকর', color: '#FB7185', bg: 'rgba(251,113,133,.14)', border: 'rgba(251,113,133,.45)', grad: 'linear-gradient(90deg,#FB7185,#FFC857)' },
  beneficial: { name: 'উপকারী', color: '#34D399', bg: 'rgba(52,211,153,.14)', border: 'rgba(52,211,153,.45)', grad: 'linear-gradient(90deg,#34D399,#C8F26B)' },
  unknown:    { name: 'অচেনা', color: '#FFC857', bg: 'rgba(255,200,87,.12)', border: 'rgba(255,200,87,.40)', grad: 'linear-gradient(90deg,#FFC857,#FFE29A)' },
};
const kindOf = p => p.kind || (p.danger ? 'pest' : p.labelEn === 'none' ? 'none' : 'unknown');

function KindChip({ kind }) {
  const k = KIND[kind];
  if (!k) return null;
  return <span className="chip" style={{ color: k.color, background: k.bg, borderColor: k.border }}>{k.name}</span>;
}

function Thumb({ file, alt, className = '' }) {
  return file
    ? <img src={'/uploads/' + file} alt={alt} loading="lazy" className={'object-cover ' + className} />
    : <div className={'grid place-items-center bg-white/5 text-xs text-[var(--ink-faint)] ' + className}>ছবি মুছে গেছে</div>;
}

const PAGE = 6;
function useHistory(label) {
  const [s, setS] = useState({ items: [], total: null, hasMore: false, loading: true, err: '' });
  const len = useRef(0);
  const more = async () => {
    setS(x => ({ ...x, loading: true, err: '' }));
    try {
      const r = await api(`/history?label=${encodeURIComponent(label)}&skip=${len.current}&limit=${PAGE}`);
      len.current += r.items.length;
      setS(x => ({ items: [...x.items, ...r.items], total: r.total, hasMore: r.hasMore, loading: false, err: '' }));
    } catch (e) { setS(x => ({ ...x, loading: false, err: e.message })); }
  };
  useEffect(() => { len.current = 0; setS({ items: [], total: null, hasMore: false, loading: true, err: '' }); more(); }, [label]);
  return [s, more];
}

function HistoryModal({ insect, onClose }) {
  const [hist, moreHist] = useHistory(insect.labelEn);
  const [none, moreNone] = useHistory('none');
  const closeRef = useRef(null);
  const k = KIND[insect.kind];

  useEffect(() => {
    const onKey = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, []);

  const more = 'btn btn-ghost mt-3 w-full';
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="hist-title" onClick={e => e.stopPropagation()}
        className="rise max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/15 p-5 sm:p-7"
        style={{ background: 'linear-gradient(160deg, rgba(14,40,28,.97), rgba(7,19,13,.98))', boxShadow: `0 0 80px -30px ${k?.color || '#34D399'}` }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <KindChip kind={insect.kind} />
              {insect.crop && <span className="text-sm text-[var(--ink-soft)]">{insect.crop} ফসলের পোকা</span>}
            </div>
            <h2 id="hist-title" className="font-display mt-2 text-4xl leading-tight">{insect.label}</h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              {hist.total != null ? `মোট ${bn(hist.total)} বার ধরা পড়েছে` : 'ইতিহাস আনা হচ্ছে...'}
            </p>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="বন্ধ করুন" className="btn btn-ghost !px-3 !py-1.5 text-xl leading-none">×</button>
        </div>

        <h3 className="mt-6 font-semibold text-[var(--lime)]">সর্বশেষ শনাক্ত</h3>
        {hist.items.length === 0 && !hist.loading && <p className="mt-2 text-[var(--ink-soft)]">এখনো কোনো রেকর্ড নেই</p>}
        <ul className="mt-2 space-y-2">
          {hist.items.map(p => (
            <li key={p._id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-2.5">
              <Thumb file={p.file} alt={p.label} className="h-16 w-24 shrink-0 rounded-xl" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{whenFull(p.createdAt)}</p>
                <p className="text-[var(--ink-soft)]">নিশ্চিততা {bn(Math.round((p.confidence || 0) * 100))}%{p.confirmed ? ' · একাধিক ছবিতে নিশ্চিত' : ''}</p>
              </div>
            </li>
          ))}
        </ul>
        {hist.err && <p className="mt-2 text-sm text-[var(--rose)]">{hist.err}</p>}
        {hist.hasMore && <button onClick={moreHist} disabled={hist.loading} className={more}>{hist.loading ? 'আনা হচ্ছে...' : 'আরও দেখুন'}</button>}

        <h3 className="mt-7 font-semibold text-[var(--sky)]">যখন কোনো পোকা ছিল না</h3>
        <p className="text-xs text-[var(--ink-faint)]">ক্যামেরা চালু থাকা অবস্থায় পোকা না পাওয়ার সময়</p>
        {none.items.length === 0 && !none.loading && <p className="mt-2 text-[var(--ink-soft)]">এখনো কোনো রেকর্ড নেই</p>}
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {none.items.map(p => (
            <li key={p._id} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">{whenFull(p.createdAt)}</li>
          ))}
        </ul>
        {none.err && <p className="mt-2 text-sm text-[var(--rose)]">{none.err}</p>}
        {none.hasMore && <button onClick={moreNone} disabled={none.loading} className={more}>{none.loading ? 'আনা হচ্ছে...' : 'আরও দেখুন'}</button>}
      </div>
    </div>
  );
}

function beep() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const c = new C(), o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = 880; o.connect(g); g.connect(c.destination);
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.7);
    o.start(); o.stop(c.currentTime + 0.75);
  } catch {}
}

const ago = d => {
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  return m === 0 ? 'এইমাত্র' : `${bn(m)} মিনিট আগে`;
};

function WarningBanner({ w, onDetails, onDismiss }) {
  const unknown = w.kind === 'unknown';
  const guess = unknown ? w.top3?.[0] : null;
  const tone = unknown
    ? { bg: 'linear-gradient(120deg, rgba(255,200,87,.26), rgba(255,226,154,.10))', border: 'rgba(255,200,87,.65)', glow: 'rgba(255,200,87,.7)', ink: '#FFE29A' }
    : { bg: 'linear-gradient(120deg, rgba(251,113,133,.30), rgba(255,200,87,.16))', border: 'rgba(251,113,133,.65)', glow: 'rgba(251,113,133,.8)', ink: '#FFB4BF' };
  return (
    <section role="alert" aria-live="assertive" className="rise mb-4 overflow-hidden rounded-3xl border p-5 sm:p-6"
      style={{ background: tone.bg, borderColor: tone.border, boxShadow: `0 20px 60px -30px ${tone.glow}` }}>
      <div className="flex flex-wrap items-start gap-4">
        {w.file && <img src={'/uploads/' + w.file} alt={w.label} className="h-24 w-32 shrink-0 rounded-2xl object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-bold tracking-wide" style={{ color: tone.ink }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></svg>
            {unknown ? 'সতর্কবার্তা · অচেনা পোকা ধরা পড়েছে' : 'সতর্কবার্তা · ক্ষতিকর পোকা ধরা পড়েছে'}
          </p>
          <h2 className="font-display mt-1 text-4xl leading-tight sm:text-5xl">{unknown ? 'অচেনা পোকা' : w.label}</h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {unknown
              ? `ক্ষতিকর কি না সিস্টেম নিশ্চিত নয়, ছবি দেখে নিন${guess ? ` · সবচেয়ে কাছের অনুমান: ${guess.bn} (${bn(Math.round(guess.conf * 100))}%)` : ''} · ${ago(w.createdAt)} (${when(w.createdAt)})`
              : `${w.crop ? w.crop + ' ফসলের পোকা · ' : ''}নিশ্চিততা ${bn(Math.round((w.confidence || 0) * 100))}% · ${ago(w.createdAt)} (${when(w.createdAt)})`}
          </p>
          {w.advice && <p className="mt-3 max-w-3xl"><b>করণীয়:</b> <span className="text-[var(--ink-soft)]">{w.advice}</span></p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button onClick={onDetails} className="btn btn-ghost !py-1.5 text-sm">এই পোকার ইতিহাস দেখুন</button>
            <button onClick={onDismiss} className="btn !py-1.5 text-sm">ঠিক আছে, দেখেছি</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function RainBanner({ r, onDismiss }) {
  return (
    <section role="alert" aria-live="polite" className="rise mb-4 overflow-hidden rounded-3xl border p-5 sm:p-6"
      style={{ background: 'linear-gradient(120deg, rgba(125,211,252,.24), rgba(96,165,250,.10))', borderColor: 'rgba(125,211,252,.6)', boxShadow: '0 20px 60px -30px rgba(96,165,250,.8)' }}>
      <div className="flex flex-wrap items-start gap-4">
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#BAE6FD" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
          <path d="M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3" /><path d="M8 19v2M8 13v2M16 19v2M16 13v2M12 21v2M12 15v2" />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold tracking-wide text-[#BAE6FD]">আবহাওয়া সতর্কবার্তা · বৃষ্টির সম্ভাবনা</p>
          <h2 className="font-display mt-1 text-3xl leading-normal sm:text-4xl">{r.title}</h2>
          <p className="mt-1 text-[var(--ink-soft)]">{r.detail}</p>
          <p className="mt-3 max-w-3xl text-sm"><b>করণীয়:</b> <span className="text-[var(--ink-soft)]">সেচ, সার বা কীটনাশক ছিটানো বৃষ্টির পরে করুন; কাটা ফসল ঢেকে রাখুন; জমির নালা পরিষ্কার রাখুন।</span></p>
          <p className="mt-2 text-xs text-[var(--ink-faint)]">এটা পূর্বাভাস, সময় কিছুটা আগে-পরে হতে পারে। আপনার ইমেইলেও জানানো হবে।</p>
          <button onClick={onDismiss} className="btn btn-ghost mt-3 !py-1.5 text-sm">ঠিক আছে, দেখেছি</button>
        </div>
      </div>
    </section>
  );
}

function Result({ photo, onHistory }) {
  const kind = kindOf(photo), k = KIND[kind];
  const pct = photo.confidence != null ? Math.round(photo.confidence * 100) : null;
  if (kind === 'none') {
    return <div className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-[var(--ink-soft)]">{photo.message || 'ছবিতে কোনো পোকা দেখা যায়নি'}</p></div>;
  }
  const head = kind === 'pest' ? (photo.confirmed ? 'ক্ষতিকর পোকা শনাক্ত' : 'সম্ভাব্য ক্ষতিকর পোকা, পরের ছবিতে যাচাই হচ্ছে')
    : kind === 'beneficial' ? 'উপকারী পোকা' : 'পোকা আছে, কিন্তু চেনা যায়নি';
  return (
    <div className="mt-3 rounded-2xl border p-4" style={{ background: k.bg, borderColor: k.border }}>
      <p className="text-sm font-semibold" style={{ color: k.color }}>{head}</p>
      <p className="font-display mt-1 text-4xl leading-tight">{photo.label}</p>
      {kind !== 'unknown' && pct != null && (
        <>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{photo.crop && photo.crop + ' ফসলের পোকা · '}নিশ্চিততা {bn(pct)}%</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: pct + '%', background: k.grad }} /></div>
        </>
      )}
      {kind === 'unknown' && <p className="mt-1 text-[var(--ink-soft)]">{photo.message}</p>}
      {photo.advice && <><p className="mt-3 font-semibold">{kind === 'beneficial' ? 'জেনে রাখুন' : 'করণীয়'}</p><p className="text-[var(--ink-soft)]">{photo.advice}</p></>}
      {kind === 'pest' && photo.top3?.length > 1 && (
        <p className="mt-3 text-sm text-[var(--ink-faint)]">অন্য সম্ভাবনা: {photo.top3.slice(1).map(t => `${t.bn} (${bn(Math.round(t.conf * 100))}%)`).join(', ')}</p>
      )}
      <button onClick={onHistory} className="btn btn-ghost mt-3 !py-1.5 text-sm">এই পোকার ইতিহাস দেখুন</button>
    </div>
  );
}

export default function Dashboard() {
  const [d, setD] = useState(null);
  const [insects, setInsects] = useState([]);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [locMsg, setLocMsg] = useState('');
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('dismissedWarning') || '');
  const [rainSeen, setRainSeen] = useState(() => localStorage.getItem('dismissedRain') || '');
  const nav = useNavigate();
  const out = () => { localStorage.removeItem('token'); localStorage.removeItem('name'); nav('/login'); };

  const load = () => api('/dashboard').then(setD).catch(e => (e.message === 'unauthorized' ? out() : setErr(e.message)));
  const loadInsects = () => api('/insects').then(r => setInsects(r.items)).catch(() => {});
  useEffect(() => {
    load(); loadInsects();
    const a = setInterval(load, 3000), b = setInterval(loadInsects, 6000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);

  const warnId = d?.warning?._id;
  const showWarn = !!warnId && warnId !== dismissed;
  useEffect(() => {
    document.title = showWarn ? `পোকা ধরা পড়েছে! · ${BRAND}` : BRAND;
    if (showWarn) beep();
  }, [warnId, showWarn]);
  const dismiss = () => { localStorage.setItem('dismissedWarning', warnId); setDismissed(warnId); };

  const useMyLocation = () => {
    setLocMsg('');
    if (!navigator.geolocation) return setLocMsg('এই ব্রাউজারে অবস্থান পাওয়া যায় না');
    navigator.geolocation.getCurrentPosition(
      async p => {
        try {
          await api('/location', { method: 'POST', body: { lat: p.coords.latitude, lon: p.coords.longitude } });
          setLocMsg('অবস্থান সংরক্ষিত হয়েছে'); load();
        } catch (e) { setLocMsg(e.message); }
      },
      () => setLocMsg('অবস্থান পাওয়া যায়নি। ব্রাউজারে অবস্থানের অনুমতি দিন'),
    );
  };

  if (!d) return <p className="p-6 text-[var(--ink-soft)]">{err || 'লোড হচ্ছে...'}</p>;
  const { weather: w, irrigation: ir, soil, photo, photos, camera } = d;
  const tone = ir && TONE[ir.level];
  const rain = w?.rain;
  const rainKey = rain ? rain.start.slice(0, 13) : '';
  const showRain = !!rain && rainKey !== rainSeen;
  const dismissRain = () => { localStorage.setItem('dismissedRain', rainKey); setRainSeen(rainKey); };
  const photoKind = photo ? kindOf(photo) : null;
  const openFromPhoto = () => setOpen({ labelEn: photo.labelEn, label: photo.label, kind: photoKind, crop: photo.crop });

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <header className="rise flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label="হোম পেজ"><Logo size={40} /></Link>
          <h1 className="font-brand grad-text text-3xl" style={{ backgroundImage: 'linear-gradient(120deg,#C8F26B,#34D399 60%,#2DD4BF)' }}>{BRAND}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="chip" style={{ color: camera.online ? '#34D399' : '#FB7185', background: 'var(--glass)' }}>
            <span className={'inline-block h-2 w-2 rounded-full ' + (camera.online ? 'live-dot' : '')} style={{ background: 'currentColor' }} />
            {camera.online ? `ক্যামেরা চালু${camera.fps > 0 ? ` · ${bn(camera.fps)} ছবি/সেকেন্ড` : ''}` : 'ক্যামেরা সংযুক্ত নয়'}
          </span>
          <span className="text-[var(--ink-soft)]">{d.name}</span>
          <Link to="/leaf" className="btn btn-ghost !py-1.5 text-sm">পাতার রোগ</Link>
          <button onClick={out} className="underline">বের হোন</button>
        </div>
      </header>

      {showRain && <RainBanner r={rain} onDismiss={dismissRain} />}

      {showWarn && (
        <WarningBanner w={d.warning} onDismiss={dismiss}
          onDetails={() => setOpen({ labelEn: d.warning.labelEn, label: d.warning.label, kind: d.warning.kind || 'pest', crop: d.warning.crop })} />
      )}

      <section className="glass rise relative overflow-hidden p-6 sm:p-8" style={{ boxShadow: tone ? `0 30px 80px -40px ${tone.glow}` : undefined }}>
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl" style={{ background: tone?.glow || 'rgba(255,255,255,.05)' }} aria-hidden="true" />
        {ir ? (
          <div className="relative">
            <span className="chip text-[var(--ink)]">{tone.mark}</span>
            <h2 className="font-display grad-text mt-4 text-5xl leading-normal sm:text-6xl" style={{ backgroundImage: tone.grad }}>{ir.title}</h2>
            <p className="mt-3 max-w-xl text-lg text-[var(--ink-soft)]">{ir.detail}</p>
          </div>
        ) : (
          <div className="relative">
            <h2 className="font-display text-3xl">আবহাওয়ার তথ্য আনা যায়নি</h2>
            <p className="mt-2 text-[var(--ink-soft)]">ইন্টারনেট সংযোগ দেখুন। কয়েক সেকেন্ড পরে নিজে থেকেই আবার চেষ্টা হবে।</p>
          </div>
        )}
      </section>

      {w && (
        <section className="glass rise mt-4 p-5">
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1 text-lg">
            <p>এখন তাপমাত্রা <b className="text-[var(--amber)]">{bn(Math.round(w.temp))}°সে</b></p>
            <p>বাতাসের আর্দ্রতা <b className="text-[var(--sky)]">{bn(w.humidity)}%</b></p>
            {soil && <p>মাটির আর্দ্রতা <b className="text-[var(--lime)]">{bn(Math.round(soil.percent))}%</b></p>}
            <p>গত ২ দিনে বৃষ্টি <b className="text-[var(--teal)]">{bn(w.pastRainMm)} মিমি</b></p>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
            {w.days.map((x, i) => (
              <div key={x.date} className="rounded-2xl border border-white/10 bg-white/5 px-2 py-3">
                <p className="font-semibold">{dayName(x.date, i)}</p>
                <p className="text-[var(--ink-soft)]">{bn(Math.round(x.min))}–{bn(Math.round(x.max))}°সে</p>
                <p style={{ color: x.rainProb >= 50 ? 'var(--sky)' : undefined }} className={x.rainProb >= 50 ? 'font-semibold' : 'text-[var(--ink-soft)]'}>
                  {x.rainProb >= 50 ? '🌧 ' : ''}বৃষ্টির সম্ভাবনা {bn(x.rainProb)}%
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--ink-faint)]">
            {d.position.custom ? 'আপনার সংরক্ষিত অবস্থান' : 'ডিফল্ট অবস্থান (ঢাকা)'} অনুযায়ী আবহাওয়া ·{' '}
            <button onClick={useMyLocation} className="underline">আমার জমির অবস্থান ব্যবহার করুন</button>
            {locMsg && <span className="ml-2">{locMsg}</span>}
          </p>
        </section>
      )}

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <section className="glass rise p-5">
          <h2 className="font-display text-2xl">ক্যামেরার সর্বশেষ ছবি</h2>
          {photo ? (
            <div className="mt-3">
              <img src={'/uploads/' + photo.file} alt="ক্যামেরার ছবি" className="w-full rounded-2xl" />
              <Result photo={photo} onHistory={openFromPhoto} />
              <p className="mt-2 text-xs text-[var(--ink-faint)]">{when(photo.createdAt)}</p>
              {camera.live && <p className="mt-1 text-xs text-[var(--ink-faint)]">এই মুহূর্তে: {camera.live.label} · বিশ্লেষণে {bn(camera.live.ms)} মিলিসেকেন্ড</p>}
            </div>
          ) : <p className="mt-3 text-[var(--ink-soft)]">এখনো কোনো ছবি আসেনি</p>}
        </section>

        <section className="glass rise p-5">
          <h2 className="font-display text-2xl">সর্বশেষ ধরা পোকা</h2>
          <p className="text-xs text-[var(--ink-faint)]">পোকায় চাপ দিলে তার ইতিহাস দেখা যাবে</p>
          {insects.length === 0 && <p className="mt-3 text-[var(--ink-soft)]">এখনো কোনো পোকা ধরা পড়েনি</p>}
          <ul className="mt-3 grid grid-cols-2 gap-3">
            {insects.map(it => (
              <li key={it.labelEn}>
                <button onClick={() => setOpen(it)} className="w-full rounded-2xl border border-white/10 bg-white/5 p-2 text-left transition hover:border-white/30 hover:bg-white/10">
                  <Thumb file={it.file} alt={it.label} className="aspect-[4/3] w-full rounded-xl" />
                  <div className="mt-2 flex items-start justify-between gap-1">
                    <p className="text-sm font-semibold leading-snug">{it.label}</p>
                    <KindChip kind={it.kind} />
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--ink-faint)]">{bn(it.count)} বার · {when(it.lastAt)}</p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="glass rise mt-5 p-5">
        <h2 className="font-display text-2xl">আগের ছবি</h2>
        {photos.length <= 1 && <p className="mt-2 text-[var(--ink-soft)]">আরও ছবি এলে এখানে দেখা যাবে</p>}
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photos.slice(1).map(p => {
            const kd = kindOf(p), k = KIND[kd];
            return (
              <li key={p._id}>
                <Thumb file={p.file} alt={p.label || 'ছবি'} className="aspect-[4/3] w-full rounded-xl" />
                <p className="mt-1 text-sm font-semibold" style={{ color: k?.color }}>{kd === 'none' ? 'পোকা নেই' : p.label}</p>
                <p className="text-xs text-[var(--ink-faint)]">{when(p.createdAt)}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="glass rise mt-5 p-5">
        <h2 className="font-display text-2xl">সতর্কবার্তা</h2>
        {d.alerts.length === 0 && <p className="mt-2 text-[var(--ink-soft)]">কোনো সতর্কবার্তা নেই, সব ঠিক আছে</p>}
        <ul className="mt-3 space-y-2">
          {d.alerts.map(a => (
            <li key={a._id} className={"rounded-xl border-l-4 bg-white/5 px-3 py-2 " + (a.type === "rain" ? "border-[var(--sky)]" : "border-[var(--rose)]")}>
              {a.message}
              <span className="ml-2 text-xs text-[var(--ink-faint)]">{when(a.createdAt)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6 pb-8 text-sm text-[var(--ink-soft)]">
        <p>আপনার ডিভাইস key (ESP32-তে একবার বসালেই হবে, এটা আর বদলাবে না):</p>
        <button onClick={() => { navigator.clipboard.writeText(d.deviceKey); setCopied(true); }} className="mt-1 break-all rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-left font-mono">
          {d.deviceKey}
        </button>
        {copied && <span className="ml-2 text-[var(--lime)]">কপি হয়েছে</span>}
      </section>

      {open && <HistoryModal insect={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
