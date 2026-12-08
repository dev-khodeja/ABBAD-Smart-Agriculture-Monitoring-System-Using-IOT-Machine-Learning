import fs from 'fs';

const ML_URL = process.env.ML_URL || 'http://127.0.0.1:8000';
const MIN_CONF = Number(process.env.DANGER_CONF || 0.85);
const GATE_MIN = Number(process.env.GATE_MIN || 0.15);
const GATE_CROP_MIN = Number(process.env.GATE_CROP_MIN || 0.5);
const GATE_OVERRIDE = Number(process.env.GATE_OVERRIDE_CONF || 0.97);
const BEN_MIN = Number(process.env.BENEFICIAL_MIN || 0.35);
const BEN_OVERRIDE = Number(process.env.BENEFICIAL_OVERRIDE_CONF || 0.99);

const BUTTERFLY = ['butterfly', 'প্রজাপতি'], SPIDER = ['spider', 'মাকড়সা'];
const BEN = {
  300: ['tiger beetle', 'টাইগার বিটল'], 301: ['ladybug', 'লেডিবার্ড বিটল'], 302: ['ground beetle', 'গ্রাউন্ড বিটল'],
  309: ['bee', 'মৌমাছি'], 315: ['mantis', 'ঘোড়া পোকা (মান্টিস)'], 318: ['lacewing', 'লেসউইং'],
  319: ['dragonfly', 'ফড়িং (ড্রাগনফ্লাই)'], 320: ['damselfly', 'সূঁচ ফড়িং'],
  321: BUTTERFLY, 322: BUTTERFLY, 323: BUTTERFLY, 324: BUTTERFLY, 325: BUTTERFLY, 326: BUTTERFLY,
  72: SPIDER, 73: SPIDER, 74: SPIDER, 77: SPIDER,
};
const BEN_ADVICE = 'এটা সাধারণত ফসলের বন্ধু (পরাগায়ন করে বা ক্ষতিকর পোকা খায়)। একে মারবেন না, আর কীটনাশক ছিটানোর সময় এদের কথা মাথায় রাখুন।';

const BASE = 'আক্রান্ত পাতা বা পোকা হাত দিয়ে তুলে ধ্বংস করুন, জমি ও আইল আগাছামুক্ত রাখুন। আক্রমণ বাড়লে ছবিসহ উপজেলা কৃষি অফিসে গিয়ে সঠিক কীটনাশক ও মাত্রা জেনে নিন।';
const ADVICE = {
  rice: 'ধানক্ষেতে ডালপালা পুঁতে (পার্চিং) পাখি বসার ব্যবস্থা করুন, আলোর ফাঁদ ব্যবহার করুন, অতিরিক্ত ইউরিয়া এড়িয়ে চলুন। ' + BASE,
  corn: 'গাছের গোড়ায় ও পাতার ভাঁজে পোকা বা ডিম খুঁজে সংগ্রহ করে নষ্ট করুন, ফেরোমন ফাঁদ ব্যবহার করুন। ' + BASE,
  mango: 'আক্রান্ত ডগা বা মুকুল ছেঁটে পুড়িয়ে ফেলুন, গাছের নিচের পরিত্যক্ত পাতা ও ফল পরিষ্কার রাখুন। ' + BASE,
};
const adviceFor = g => ADVICE[g] || BASE;
const UNKNOWN_ADVICE = 'পোকাটা কোনটা তা সিস্টেম নিশ্চিত হতে পারেনি। ছবি দেখে নিজে চেনার চেষ্টা করুন; পাতা খাওয়া, ডগা শুকানো বা অন্য ক্ষতির চিহ্ন থাকলে ছবিসহ উপজেলা কৃষি অফিসে দেখান।';

const base = { crop: '', confidence: 0, insect: null, danger: false, advice: '', top3: [] };

function beneficial(gateIds = []) {
  const sum = new Map();
  for (const [id, p] of gateIds) if (BEN[id]) sum.set(BEN[id][0], { bn: BEN[id][1], p: (sum.get(BEN[id][0])?.p || 0) + p });
  let best = null;
  for (const [en, v] of sum) if (!best || v.p > best.p) best = { en, ...v };
  return best;
}

export async function analyzeImage(filePath) {
  try {
    const res = await fetch(ML_URL + '/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: fs.readFileSync(filePath),
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json();
    if (!res.ok || !data.top?.length) throw new Error(data.error || 'ML সার্ভিস ফলাফল দেয়নি');

    const [best] = data.top;
    const pct = Math.round(best.conf * 100);
    const top3 = data.top.slice(0, 3).map(t => ({ bn: t.bn, en: t.en, conf: t.conf }));
    const full = data.insect ?? null;
    const cropHit = (data.insectCrop ?? 0) >= GATE_CROP_MIN && !(full !== null && full >= GATE_MIN);
    const insect = full === null ? null : cropHit ? data.insectCrop : full;
    const gateIds = cropHit ? data.gateIdsCrop : data.gateIds;
    const present = insect === null || full >= GATE_MIN || cropHit;

    if (!present && best.conf < GATE_OVERRIDE) {
      return { ...base, kind: 'none', label: 'পোকা নেই', labelEn: 'none', insect, message: 'ছবিতে কোনো পোকা দেখা যায়নি' };
    }

    const ben = insect !== null ? beneficial(gateIds) : null;
    // IP102 has no butterfly class
    if (ben && ben.p >= BEN_MIN && ben.p >= 0.5 * insect && (best.conf < BEN_OVERRIDE || ben.en === 'butterfly')) {
      return { ...base, kind: 'beneficial', label: ben.bn, labelEn: ben.en, confidence: Math.min(1, ben.p), insect, advice: BEN_ADVICE,
        message: `উপকারী পোকা: ${ben.bn}`, top3 };
    }

    if (best.conf < MIN_CONF) {
      return { ...base, kind: 'unknown', label: 'অচেনা পোকা', labelEn: 'unknown', confidence: best.conf, insect, top3, advice: UNKNOWN_ADVICE,
        message: `ছবিতে পোকা আছে, কিন্তু কোন পোকা তা নিশ্চিত নয় (সবচেয়ে কাছের: ${best.bn}, ${pct}%)` };
    }

    return {
      kind: 'pest', label: best.bn, labelEn: best.en, crop: best.crop, confidence: best.conf, insect, danger: true, top3,
      advice: adviceFor(best.group),
      message: `ক্ষতিকর পোকা শনাক্ত: ${best.bn} (${pct}% নিশ্চিত)`,
    };
  } catch (e) {
    console.log('[ML] বিশ্লেষণ করা যায়নি:', e.message);
    return { ...base, kind: 'unknown', label: 'অচেনা', labelEn: 'unknown', failed: true,
      message: 'ছবি বিশ্লেষণ করা যায়নি (ML সার্ভিস চালু আছে কি না দেখুন)' };
  }
}
