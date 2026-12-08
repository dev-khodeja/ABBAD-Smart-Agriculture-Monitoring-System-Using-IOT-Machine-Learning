import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { BRAND, Logo, useBrand } from '../brand.jsx';

const FEATURES = [
  { t: 'পোকা শনাক্তকরণ', d: 'ক্ষেতে বসানো ESP32 ক্যামেরা ছবি তোলে, মেশিন লার্নিং মডেল ক্ষতিকর, উপকারী ও অচেনা পোকা আলাদা করে চেনে। ক্ষতিকর পোকা পেলে সাথে সাথে ইমেইলে ছবিসহ সতর্কবার্তা যায়।', c: '#FB7185' },
  { t: 'সেচের পরামর্শ', d: 'মাটির আর্দ্রতা সেন্সর আর আবহাওয়ার পূর্বাভাস মিলিয়ে বলে দেয় আজ সেচ দেবেন কি না, কখন দেবেন।', c: '#34D399' },
  { t: 'বৃষ্টির আগাম সতর্কবার্তা', d: 'আগামী ২–৩ দিনে বৃষ্টির সম্ভাবনা থাকলে ড্যাশবোর্ডে সতর্কবার্তা দেখায় এবং আনুমানিক সময়সহ কৃষকের ইমেইলে জানিয়ে দেয়।', c: '#7DD3FC' },
  { t: 'পাতার রোগ নির্ণয়', d: 'ধান, টমেটো, আলু, মরিচ, ভুট্টাসহ বিভিন্ন ফসলের পাতার ছবি দিলে রোগ শনাক্ত করে করণীয় জানায়।', c: '#C8F26B' },
  { t: 'আবহাওয়া', d: 'আপনার জমির অবস্থান অনুযায়ী তাপমাত্রা, আর্দ্রতা আর তিন দিনের পূর্বাভাস।', c: '#FFC857' },
  { t: 'বাংলায় সহজ ব্যবহার', d: 'পুরো সিস্টেম বাংলায়, মোবাইল থেকেও সহজে দেখা যায়।', c: '#2DD4BF' },
];

const STEPS = [
  ['অ্যাকাউন্ট খুলুন', 'ইমেইল দিয়ে বিনামূল্যে অ্যাকাউন্ট খুলুন।'],
  ['ডিভাইস বসান', 'ড্যাশবোর্ডের ডিভাইস key ESP32-তে বসিয়ে ক্ষেতে লাগান।'],
  ['অবস্থান দিন', 'ড্যাশবোর্ডে জমির অবস্থান সংরক্ষণ করুন, আবহাওয়া ঠিকঠাক আসবে।'],
  ['সতর্কবার্তা পান', 'পোকা, সেচ আর বৃষ্টির খবর ড্যাশবোর্ড ও ইমেইলে পাবেন।'],
];

function Contact() {
  const empty = { name: '', email: '', phone: '', kind: 'message', message: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  const submit = async e => {
    e.preventDefault();
    setErr(''); setOk(false); setBusy(true);
    try {
      await api('/contact', { method: 'POST', body: f });
      setOk(true); setF(empty);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const field = 'w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-[var(--ink)] outline-none focus:border-[var(--lime)]';
  return (
    <form onSubmit={submit} className="glass space-y-3 p-6 sm:p-7">
      <div className="flex gap-2" role="radiogroup" aria-label="বার্তার ধরন">
        {[['message', 'বার্তা / প্রশ্ন'], ['complain', 'অভিযোগ']].map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => setF({ ...f, kind: k })}
            className={'btn !py-1.5 text-sm ' + (f.kind === k ? '' : 'btn-ghost')}>{l}</button>
        ))}
      </div>
      <label className="block"><span className="sr-only">নাম</span>
        <input className={field} placeholder="আপনার নাম *" value={f.name} onChange={set('name')} required maxLength={100} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="sr-only">ইমেইল</span>
          <input className={field} type="email" placeholder="ইমেইল" value={f.email} onChange={set('email')} maxLength={200} /></label>
        <label className="block"><span className="sr-only">ফোন</span>
          <input className={field} type="tel" placeholder="ফোন নম্বর" value={f.phone} onChange={set('phone')} maxLength={30} /></label>
      </div>
      <p className="text-xs text-[var(--ink-faint)]">উত্তর পেতে ইমেইল বা ফোন নম্বর অন্তত একটা দিন।</p>
      <label className="block"><span className="sr-only">বার্তা</span>
        <textarea className={field + ' min-h-[140px] resize-y'} placeholder={f.kind === 'complain' ? 'আপনার অভিযোগ বিস্তারিত লিখুন *' : 'আপনার বার্তা লিখুন *'}
          value={f.message} onChange={set('message')} required maxLength={3000} /></label>
      {ok && <p role="status" className="text-sm text-[var(--lime)]">ধন্যবাদ! আপনার বার্তা পৌঁছেছে, আমরা শীঘ্রই যোগাযোগ করব।</p>}
      {err && <p role="alert" className="text-sm text-[var(--rose)]">{err}</p>}
      <button disabled={busy} className="btn w-full py-3">{busy ? 'পাঠানো হচ্ছে...' : 'পাঠিয়ে দিন'}</button>
    </form>
  );
}

export default function Home() {
  const loggedIn = !!localStorage.getItem('token');
  const brand = useBrand();
  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <header className="rise flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-3">
          <Logo size={40} />
          <span className="font-brand grad-text text-3xl" style={{ backgroundImage: 'linear-gradient(120deg,#C8F26B,#34D399 60%,#2DD4BF)' }}>{BRAND}</span>
        </div>
        <nav className="flex flex-wrap items-center gap-3 text-sm">
          <a href="#features" className="underline-offset-4 hover:underline">সুবিধা</a>
          <a href="#contact" className="underline-offset-4 hover:underline">যোগাযোগ</a>
          {loggedIn
            ? <Link to="/dashboard" className="btn !py-1.5 text-sm">ড্যাশবোর্ড</Link>
            : <Link to="/login" className="btn !py-1.5 text-sm">লগইন</Link>}
        </nav>
      </header>

      <section className="glass rise relative overflow-hidden p-7 sm:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full blur-3xl" style={{ background: 'rgba(52,211,153,.25)' }} aria-hidden="true" />
        <div className="relative grid items-center gap-8 md:grid-cols-[1fr_auto]">
          <div>
          <span className="chip text-[var(--lime)]">স্মার্ট কৃষি পর্যবেক্ষণ</span>
          <h1 className="font-display grad-text mt-4 text-4xl leading-normal sm:text-6xl" style={{ backgroundImage: 'linear-gradient(120deg,#C8F26B,#34D399 60%,#2DD4BF)' }}>
            আপনার মাঠের খবর, হাতের মুঠোয়
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-[var(--ink-soft)]">
            {BRAND} একটি স্মার্ট কৃষি ব্যবস্থা। ক্ষেতে বসানো IoT ডিভাইস, মেশিন লার্নিং আর আবহাওয়ার পূর্বাভাস মিলিয়ে পোকার আক্রমণ, মাটির আর্দ্রতা আর বৃষ্টির খবর আগেভাগে জানিয়ে দেয়, যাতে কৃষক সঠিক সময়ে সঠিক সিদ্ধান্ত নিতে পারেন।
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={loggedIn ? '/dashboard' : '/login'} className="btn py-3">{loggedIn ? 'ড্যাশবোর্ডে যান' : 'শুরু করুন'}</Link>
            <a href="#contact" className="btn btn-ghost py-3">যোগাযোগ করুন</a>
          </div>
          </div>
          {brand?.logo && (
            <img src={brand.logo} alt={`${BRAND} লোগো`}
              className="mx-auto w-56 rounded-3xl bg-white p-2 shadow-2xl sm:w-64 md:w-72" />
          )}
        </div>
      </section>

      <section id="features" className="mt-10 scroll-mt-6">
        <h2 className="font-display text-3xl leading-normal">কী কী করতে পারে</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(x => (
            <li key={x.t} className="glass rise p-5">
              <span className="block h-1.5 w-10 rounded-full" style={{ background: x.c }} aria-hidden="true" />
              <h3 className="mt-3 text-xl font-semibold">{x.t}</h3>
              <p className="mt-1 text-[var(--ink-soft)]">{x.d}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-3xl leading-normal">কীভাবে শুরু করবেন</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="glass p-5">
              <span className="font-brand text-2xl text-[var(--lime)]">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-2 font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-[var(--ink-soft)]">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="contact" className="mt-10 grid scroll-mt-6 gap-6 md:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl leading-normal">যোগাযোগ</h2>
          <p className="mt-3 text-[var(--ink-soft)]">
            কোনো প্রশ্ন, পরামর্শ বা অভিযোগ থাকলে এখানে লিখে পাঠান। বার্তাটা সরাসরি আমাদের ইমেইলে পৌঁছে যাবে, আর আমরা আপনার দেওয়া ইমেইল বা ফোন নম্বরে উত্তর দেব।
          </p>
          <ul className="mt-4 space-y-2 text-sm text-[var(--ink-soft)]">
            <li>• ডিভাইস বসানো বা চালানোয় সমস্যা</li>
            <li>• ভুল সতর্কবার্তা বা ভুল শনাক্তকরণ</li>
            <li>• নতুন ফসল বা সুবিধা যোগ করার অনুরোধ</li>
          </ul>
        </div>
        <Contact />
      </section>

      <footer className="mt-12 border-t border-white/10 py-6 text-center text-sm text-[var(--ink-faint)]">
        © {new Date().getFullYear()} {BRAND} · স্মার্ট কৃষি পর্যবেক্ষণ ব্যবস্থা
      </footer>
    </div>
  );
}
