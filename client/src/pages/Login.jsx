import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { BRAND, Logo } from '../brand.jsx';

const bn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

const TITLES = {
  login: 'আপনার মাঠের খবর দেখতে লগইন করুন',
  register: 'নতুন অ্যাকাউন্ট খুলুন',
  forgot: 'পাসওয়ার্ড ভুলে গেছেন? ইমেইল দিন, আমরা ৬ সংখ্যার OTP পাঠাব',
  reset: 'ইমেইলে পাঠানো OTP আর নতুন পাসওয়ার্ড দিন',
};

export default function Login() {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [otp, setOtp] = useState('');
  const [pw, setPw] = useState({ a: '', b: '' });
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const nav = useNavigate();
  const set = k => e => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const go = m => { setMode(m); setErr(''); setInfo(''); };

  const submit = async e => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const d = await api(mode === 'register' ? '/auth/register' : '/auth/login', { method: 'POST', body: f });
      localStorage.setItem('token', d.token);
      localStorage.setItem('name', d.name || '');
      nav('/dashboard');
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const sendOtp = async e => {
    e?.preventDefault();
    setErr('');
    setInfo('');
    setBusy(true);
    try {
      const d = await api('/auth/forgot', { method: 'POST', body: { email: f.email } });
      setMode('reset');
      setWait(d.resendSeconds || 60);
      setInfo(`যদি এই ইমেইলে অ্যাকাউন্ট থাকে, ৬ সংখ্যার OTP পাঠানো হয়েছে (${bn(d.minutes || 10)} মিনিট চলবে)।` +
        (d.mailConfigured ? '' : ' ইমেইল সেট করা নেই, তাই OTP সার্ভারের টার্মিনালে দেখুন।'));
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const reset = async e => {
    e.preventDefault();
    setErr('');
    if (pw.a !== pw.b) return setErr('দুটো পাসওয়ার্ড মেলেনি');
    setBusy(true);
    try {
      await api('/auth/reset', { method: 'POST', body: { email: f.email, otp, password: pw.a } });
      setOtp('');
      setPw({ a: '', b: '' });
      setF({ ...f, password: '' });
      setMode('login');
      setInfo('পাসওয়ার্ড বদলানো হয়েছে, এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।');
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const field = 'w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-[var(--ink)] outline-none focus:border-[var(--lime)]';
  const link = 'text-sm text-[var(--lime)] underline';
  const onSubmit = mode === 'forgot' ? sendOtp : mode === 'reset' ? reset : submit;

  return (
    <div className="grid min-h-screen place-items-center p-5">
      <form onSubmit={onSubmit} className="glass rise w-full max-w-sm space-y-4 p-7">
        <Link to="/" className="flex items-center gap-3" aria-label="হোম পেজে যান">
          <Logo size={52} />
          <h1 className="font-brand grad-text text-5xl" style={{ backgroundImage: 'linear-gradient(120deg, #C8F26B, #34D399 60%, #2DD4BF)' }}>{BRAND}</h1>
        </Link>
        <p className="text-[var(--ink-soft)]">{TITLES[mode]}</p>

        {mode === 'register' && <input className={field} placeholder="নাম" value={f.name} onChange={set('name')} />}
        {mode !== 'reset' && <input className={field} type="email" placeholder="ইমেইল" value={f.email} onChange={set('email')} required />}
        {(mode === 'login' || mode === 'register') && (
          <input className={field} type="password" placeholder="পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)" value={f.password} onChange={set('password')} required />
        )}

        {mode === 'reset' && (
          <>
            <p className="text-sm text-[var(--ink-soft)]">{f.email}</p>
            <input className={field + ' text-center text-2xl tracking-[0.5em]'} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="------"
              aria-label="৬ সংখ্যার OTP" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} required />
            <input className={field} type="password" placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)" value={pw.a} onChange={e => setPw({ ...pw, a: e.target.value })} required />
            <input className={field} type="password" placeholder="নতুন পাসওয়ার্ড আবার লিখুন" value={pw.b} onChange={e => setPw({ ...pw, b: e.target.value })} required />
          </>
        )}

        {info && <p role="status" className="text-sm text-[var(--lime)]">{info}</p>}
        {err && <p role="alert" className="text-sm text-[var(--rose)]">{err}</p>}

        <button disabled={busy} className="btn w-full py-3">
          {busy ? 'অপেক্ষা করুন...' : mode === 'register' ? 'অ্যাকাউন্ট খুলুন' : mode === 'forgot' ? 'OTP পাঠান' : mode === 'reset' ? 'পাসওয়ার্ড বদলান' : 'লগইন'}
        </button>

        {mode === 'login' && (
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => go('register')} className={link}>নতুন অ্যাকাউন্ট খুলুন</button>
            <button type="button" onClick={() => go('forgot')} className={link}>পাসওয়ার্ড ভুলে গেছেন?</button>
          </div>
        )}
        {mode === 'register' && <button type="button" onClick={() => go('login')} className={link}>আগে থেকেই অ্যাকাউন্ট আছে</button>}
        {mode === 'forgot' && <button type="button" onClick={() => go('login')} className={link}>লগইনে ফিরে যান</button>}
        {mode === 'reset' && (
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={sendOtp} disabled={wait > 0 || busy} className={link + ' disabled:no-underline disabled:opacity-50'}>
              {wait > 0 ? `আবার OTP পাঠান (${bn(wait)})` : 'আবার OTP পাঠান'}
            </button>
            <button type="button" onClick={() => go('login')} className={link}>লগইনে ফিরে যান</button>
          </div>
        )}
        <Link to="/" className="block text-center text-sm text-[var(--ink-faint)] underline">হোম পেজে ফিরে যান</Link>
      </form>
    </div>
  );
}
