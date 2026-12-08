import { useEffect, useState } from 'react';

export const BRAND = 'ABAAD';

let cache = null;
const listeners = new Set();

export const refreshBrand = () =>
  fetch('/api/brand')
    .then(r => r.json())
    .then(b => { cache = b; listeners.forEach(fn => fn(b)); })
    .catch(() => {});

if (typeof window !== 'undefined') window.addEventListener('focus', refreshBrand);

export function useBrand() {
  const [b, setB] = useState(cache);
  useEffect(() => {
    listeners.add(setB);
    if (!cache) refreshBrand();
    return () => listeners.delete(setB);
  }, []);
  return b;
}

export function Logo({ size = 40 }) {
  const b = useBrand();
  if (b?.logo) {
    return <img src={b.logo} alt={BRAND} style={{ height: size, width: size }} className="rounded-full object-cover" />;
  }
  return (
    <span className="grid place-items-center rounded-xl" style={{ height: size, width: size, background: 'linear-gradient(135deg,#34D399,#C8F26B)' }} aria-hidden="true">
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="#062014" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14Z" /><path d="M5 19 13 11" /></svg>
    </span>
  );
}
