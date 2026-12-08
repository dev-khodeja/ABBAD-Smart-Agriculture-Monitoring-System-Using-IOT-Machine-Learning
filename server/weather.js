const cache = new Map();
const TTL = 10 * 60 * 1000;

export async function getWeather(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${lat}&longitude=${lon}`
    + '&current=temperature_2m,relative_humidity_2m,precipitation'
    + '&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min'
    + '&hourly=precipitation_probability,precipitation'
    + '&past_days=2&forecast_days=3&timezone=auto';
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const d = j.daily;
    const day = i => ({ date: d.time[i], rainMm: d.precipitation_sum[i] ?? 0, rainProb: d.precipitation_probability_max[i] ?? 0, max: d.temperature_2m_max[i], min: d.temperature_2m_min[i] });
    const data = {
      temp: j.current.temperature_2m, humidity: j.current.relative_humidity_2m, rainNow: j.current.precipitation,
      pastRainMm: Math.round(((d.precipitation_sum[0] ?? 0) + (d.precipitation_sum[1] ?? 0)) * 10) / 10,
      days: [day(2), day(3), day(4)],
      rain: rainForecast(j),
      updatedAt: new Date().toISOString(),
    };
    cache.set(key, { at: Date.now(), data });
    return data;
  } catch (e) {
    console.log('[আবহাওয়া] আনা যায়নি:', e.message);
    return hit?.data || null;
  }
}

const RAIN_PROB = 50, RAIN_MM = 1, AHEAD_H = 72;
const bnNum = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

function partOfDay(h) {
  if (h < 4) return 'রাত';
  if (h < 6) return 'ভোর';
  if (h < 12) return 'সকাল';
  if (h < 15) return 'দুপুর';
  if (h < 18) return 'বিকেল';
  if (h < 20) return 'সন্ধ্যা';
  return 'রাত';
}

function local(ms, offsetSec) {
  const d = new Date(ms + offsetSec * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), h: d.getUTCHours(), dow: d.getUTCDay() };
}

const DOW = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
function dayWord(ms, offsetSec) {
  const a = local(Date.now(), offsetSec), b = local(ms, offsetSec);
  const diff = Math.round((Date.UTC(b.y, b.m, b.day) - Date.UTC(a.y, a.m, a.day)) / 86400000);
  return diff === 0 ? 'আজ' : diff === 1 ? 'আগামীকাল' : diff === 2 ? 'পরশু' : DOW[b.dow];
}
function clock(ms, offsetSec) {
  const { h } = local(ms, offsetSec);
  return `${partOfDay(h)} ${bnNum(h % 12 === 0 ? 12 : h % 12)}টা`;
}

// First rain spell in the next 72h
export function rainForecast(j) {
  const hr = j.hourly;
  if (!hr?.time) return null;
  const off = j.utc_offset_seconds || 0;
  const now = Date.now();
  const hours = hr.time.map((t, i) => ({
    at: Date.parse(t + 'Z') - off * 1000,
    prob: hr.precipitation_probability?.[i] ?? 0,
    mm: hr.precipitation?.[i] ?? 0,
  })).filter(x => x.at + 3600000 > now && x.at < now + AHEAD_H * 3600000);

  const wet = x => x.prob >= RAIN_PROB || x.mm >= RAIN_MM;
  const first = hours.findIndex(wet);
  if (first < 0) return null;
  let last = first;
  for (let i = first + 1; i < hours.length && hours[i].at - hours[last].at <= 3 * 3600000; i++) if (wet(hours[i])) last = i;
  const spell = hours.slice(first, last + 1);
  const start = hours[first].at, end = hours[last].at + 3600000;
  const maxProb = Math.max(...spell.map(x => x.prob));
  const totalMm = Math.round(spell.reduce((s, x) => s + x.mm, 0) * 10) / 10;
  const startDay = dayWord(start, off), endDay = dayWord(end - 1, off);
  const window = startDay === endDay
    ? `${startDay} ${clock(start, off)} থেকে ${clock(end, off)}`
    : `${startDay} ${clock(start, off)} থেকে ${endDay} ${clock(end, off)}`;
  const heavy = totalMm >= 20 ? 'ভারী ' : '';
  return {
    start: new Date(start).toISOString(), end: new Date(end).toISOString(),
    maxProb, totalMm, heavy: !!heavy, window,
    title: `${startDay} ${heavy}বৃষ্টি হওয়ার সম্ভাবনা আছে`,
    detail: `আনুমানিক সময়: ${window} · সম্ভাবনা সর্বোচ্চ ${bnNum(maxProb)}%` + (totalMm > 0 ? ` · মোট প্রায় ${bnNum(totalMm)} মিমি` : ''),
  };
}

export const RAIN_ADVICE = [
  'এই সময়ে সেচ দেবেন না।',
  'সার বা কীটনাশক ছিটানো বৃষ্টির পরে করুন, নাহলে ধুয়ে যাবে।',
  'কাটা ফসল, খড় বা বীজ ঢেকে রাখুন বা শুকনো জায়গায় সরান।',
  'জমির নালা পরিষ্কার রাখুন যাতে পানি জমে না থাকে।',
];

export const DRY = 30, WET = 60;

function soilAdvice(w, soil) {
  const p = Math.round(soil.percent);
  const rainSoon = w && (w.days[0].rainMm >= 5 || w.days[0].rainProb >= 70);
  const heavyPast = w && w.pastRainMm >= 15;
  if (p >= WET)
    return { level: 'no', title: 'আজ সেচ দেবেন না', detail: `মাটির আর্দ্রতা ${p}%, মাটি যথেষ্ট ভেজা আছে।` };
  if (p >= DRY) {
    if (rainSoon || heavyPast)
      return { level: 'no', title: 'আজ সেচ দেবেন না', detail: `মাটির আর্দ্রতা ${p}%, ঠিক আছে। আজ বৃষ্টিরও সম্ভাবনা আছে।` };
    return { level: 'wait', title: 'এখনই সেচ লাগবে না', detail: `মাটির আর্দ্রতা ${p}%, মোটামুটি ঠিক আছে। ৩০%-এর নিচে নামলে সেচ দিন।` };
  }
  if (rainSoon)
    return { level: 'wait', title: 'মাটি শুকনো, বৃষ্টির অপেক্ষা করুন', detail: `মাটির আর্দ্রতা ${p}%, কিন্তু আজ বৃষ্টির সম্ভাবনা ${w.days[0].rainProb}%। বৃষ্টি না হলে বিকেলে সেচ দিন।` };
  const hot = w && w.days[0].max >= 34 ? ` আজ তাপমাত্রা ${Math.round(w.days[0].max)}°C পর্যন্ত উঠবে, তাই সকাল বা সন্ধ্যায় দিন।` : ' সকাল বা সন্ধ্যায় দেওয়া ভালো।';
  return { level: 'yes', title: 'আজ সেচ দিন', detail: `মাটির আর্দ্রতা মাত্র ${p}%, মাটি শুকনো।` + hot };
}

export function irrigationAdvice(w, soil) {
  if (soil) return soilAdvice(w, soil);
  if (!w) return null;
  const [today, tomorrow] = w.days;
  const check = ' মাটি আঙুলে টিপে ভেজা আছে কি না দেখে নিন।';
  if (w.pastRainMm >= 15 || today.rainMm >= 5)
    return { level: 'no', title: 'আজ সেচ দেবেন না', detail: `গত দুই দিনে ${w.pastRainMm} মিমি বৃষ্টি হয়েছে, আজও ${today.rainMm} মিমি হতে পারে। মাটিতে যথেষ্ট পানি আছে।` };
  if (today.rainProb >= 60 || today.rainMm >= 2)
    return { level: 'wait', title: 'মাটি পরীক্ষা করুন', detail: `আজ বৃষ্টির সম্ভাবনা ${today.rainProb}%। বৃষ্টি না হলে বিকেলে আবার দেখুন।` + check };
  if (tomorrow.rainProb >= 70)
    return { level: 'wait', title: 'মাটি পরীক্ষা করুন', detail: `আজ বৃষ্টি নেই, কিন্তু কাল বৃষ্টির সম্ভাবনা ${tomorrow.rainProb}%। মাটি খুব শুকিয়ে না গেলে সেচ পিছিয়ে দিন।` + check };
  const hot = today.max >= 34 ? ` আজ তাপমাত্রা ${Math.round(today.max)}°C পর্যন্ত উঠবে, তাই সকাল বা সন্ধ্যায় সেচ দিন।` : ' সকাল বা সন্ধ্যায় সেচ দেওয়া ভালো।';
  return { level: 'yes', title: 'আজ সেচ দিন', detail: `আজ বৃষ্টি নেই (সম্ভাবনা ${today.rainProb}%)।` + hot + check };
}
