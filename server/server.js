import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { User, Reading, Photo, Alert, Otp, Contact } from './models.js';
import { analyzeImage } from './analyze.js';
import { getWeather, irrigationAdvice, DRY, WET, RAIN_ADVICE } from './weather.js';
import { sendMail, mailConfigured, ownerEmail } from './mailer.js';
import { resetRoutes } from './reset.js';
import { leafRoutes } from './leaf.js';
import { BRAND } from './brand.js';
import { logoRoutes, staticHeaders } from './logo.js';

fs.mkdirSync('uploads', { recursive: true });
const app = express();
app.use(express.json());
app.use('/uploads', express.static('uploads'));
app.use('/brand', express.static('logo', { setHeaders: staticHeaders }));

const sign = u => jwt.sign({ id: u._id, pv: u.passwordChangedAt ? u.passwordChangedAt.getTime() : 0 }, process.env.JWT_SECRET, { expiresIn: '3650d' });

const auth = async (req, res, next) => {
  try {
    const { id, pv } = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
    req.user = await User.findById(id);
    const changed = req.user?.passwordChangedAt ? req.user.passwordChangedAt.getTime() : 0;
    req.user && (pv || 0) === changed ? next() : res.status(401).json({ error: 'unauthorized' });
  } catch { res.status(401).json({ error: 'unauthorized' }); }
};

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!email || !password || password.length < 6) return res.status(400).json({ error: 'ইমেইল দিন, পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' });
  if (await User.findOne({ email: email.toLowerCase() })) return res.status(400).json({ error: 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে' });
  const role = (await User.countDocuments()) === 0 ? 'admin' : 'user';
  const u = await User.create({ name, email, password: await bcrypt.hash(password, 10), role, deviceKey: role === 'admin' ? FIXED_KEY : undefined });
  res.json({ token: sign(u), name: u.name, role: u.role });
});

app.post('/api/auth/login', async (req, res) => {
  const u = await User.findOne({ email: (req.body.email || '').toLowerCase() });
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password))) return res.status(400).json({ error: 'ইমেইল বা পাসওয়ার্ড ভুল' });
  res.json({ token: sign(u), name: u.name, role: u.role });
});

resetRoutes(app, { User, Otp, sendMail, mailConfigured, brand: BRAND, secret: process.env.JWT_SECRET });

leafRoutes(app, auth);

const FIXED_KEY = process.env.DEVICE_KEY || undefined;
logoRoutes(app);

const device = async (req, res, next) => {
  const key = String(req.headers['x-device-key'] || '');
  // empty key would match any user
  if (!key) return res.status(401).json({ error: 'ডিভাইস key ভুল' });
  req.user = await User.findOne({ deviceKey: key });
  if (!req.user && FIXED_KEY && key === FIXED_KEY) req.user = await User.findOne({ role: 'admin' });
  req.user ? next() : res.status(401).json({ error: 'ডিভাইস key ভুল' });
};

async function raise(user, type, message, mail = {}) {
  const last = await Alert.findOne({ user: user._id, type }).sort({ createdAt: -1 });
  const recent = last && Date.now() - last.createdAt < 30 * 60 * 1000;
  if (recent && last.emailSent === true) return;
  const alert = recent && last.emailSent === false
    ? last
    : await Alert.create({ user: user._id, type, message, emailSent: false });
  alert.emailSent = await sendMail(user.email, mail.subject || `${BRAND}: সতর্কবার্তা`, mail.text || message, mail.attachments);
  console.log(`[ইমেইল] ${type} -> ${user.email}: ${alert.emailSent ? 'পাঠানো হয়েছে' : 'যায়নি'}`);
  await alert.save();
}

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
const bnTime = d => new Date(d).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka' });

const SOIL_FRESH_MS = 2 * 60 * 1000;

app.post('/api/iot/reading', device, async (req, res) => {
  const { temp, humidity, soilRaw, soilPercent } = req.body;
  const num = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : undefined);
  const doc = { user: req.user._id, temp: num(temp), humidity: num(humidity), soilRaw: num(soilRaw), soilPercent: num(soilPercent) };
  if (doc.soilPercent != null) doc.soilPercent = Math.min(100, Math.max(0, doc.soilPercent));
  await Reading.create(doc);
  if (doc.soilPercent != null) soilAlert(req.user, doc.soilPercent).catch(e => console.log('[মাটি] সতর্কবার্তা পাঠানো যায়নি:', e.message));
  res.json({ ok: true });
});

const soilState = new Map();

// a reading must move this far past a threshold to leave dry/wet, so a sensor hovering at 30% doesn't flap
const SOIL_HYST = 5;

async function soilAlert(user, percent) {
  const uid = String(user._id);
  let prev = soilState.get(uid);
  if (prev === undefined) {
    const last = await Alert.findOne({ user: user._id, type: /^soilmoist-/ }).sort({ createdAt: -1 });
    prev = last && Date.now() - last.createdAt < 30 * 60 * 1000 ? last.type.slice('soilmoist-'.length) : 'ok';
  }
  let state = percent < DRY ? 'dry' : percent >= WET ? 'wet' : 'ok';
  if (state === 'ok' && prev === 'dry' && percent < DRY + SOIL_HYST) state = 'dry';
  if (state === 'ok' && prev === 'wet' && percent >= WET - SOIL_HYST) state = 'wet';
  soilState.set(uid, state);
  if (state === prev || state === 'ok') return;

  const p = Math.round(percent);
  const dry = state === 'dry';
  const message = dry ? `মাটি শুকনো (${p}%)। সেচ দিন।` : `মাটি ভেজা (${p}%)। এখন সেচ দেবেন না।`;
  let rainLine = [];
  try {
    const pos = farmPos(user);
    const r = (await getWeather(pos.lat, pos.lon))?.rain;
    if (r) rainLine = ['', `আবহাওয়া: ${r.title} (${r.window}, সম্ভাবনা ${r.maxProb}%)।`,
      dry ? 'বৃষ্টি খুব কাছে হলে অল্প সেচ দিন বা বৃষ্টির জন্য একটু অপেক্ষা করুন।' : 'বৃষ্টির পানি জমে না থাকে, নালা খোলা রাখুন।'];
  } catch {}
  const text = [
    `${user.name ? user.name + ', ' : ''}আপনার জমির মাটির আর্দ্রতা এখন ${p}%।`, '',
    ...(dry
      ? ['মাটি শুকিয়ে গেছে। ফসলে পানি দিন।', '', 'করণীয়:', '• এখনই সেচ দিন, সম্ভব হলে সকাল বা সন্ধ্যায়।', `• আর্দ্রতা ${DRY}%-এর উপরে উঠলে সেচ বন্ধ করুন।`]
      : ['মাটি যথেষ্ট ভেজা আছে। পানি দেবেন না।', '', 'করণীয়:', '• এখন সেচ বন্ধ রাখুন।', '• জমিতে পানি জমে থাকলে নালা দিয়ে বের করে দিন।', `• আর্দ্রতা ${DRY}%-এর নিচে নামলে আবার জানানো হবে।`]),
    ...rainLine, '',
    `সময়: ${bnTime(Date.now())}`,
    'বিস্তারিত দেখুন: ' + CLIENT_URL + '/dashboard',
  ].join('\n');
  await raise(user, 'soilmoist-' + state, message, {
    subject: dry ? `${BRAND}: মাটি শুকনো (${p}%), সেচ দিন` : `${BRAND}: মাটি ভেজা (${p}%), সেচ দেবেন না`,
    text,
  });
}

const recentFrames = new Map();
const lastKept = new Map();
const frameLog = new Map();
const workers = new Map();
const KEEP_EVERY_MS = 30000;
const UNKNOWN_ALERT_INSECT = Number(process.env.UNKNOWN_ALERT_INSECT || 0.3);
const KEEP_NONE_FILES = 30, KEEP_UNKNOWN_FILES = 60, KEEP_INSECT_FILES = 300, KEEP_NONE_DOCS = 500;

app.post('/api/iot/image', device, express.raw({ type: 'image/jpeg', limit: '5mb' }), (req, res) => {
  const uid = String(req.user._id), now = Date.now();
  const file = now + '.jpg';
  const filePath = path.join('uploads', file);
  fs.writeFileSync(filePath, req.body);

  const log = frameLog.get(uid) || { times: [], live: null };
  log.times = [...log.times.filter(t => now - t < 10000), now];
  frameLog.set(uid, log);

  res.json({ ok: true });

  const w = workers.get(uid) || { busy: false, pending: null };
  workers.set(uid, w);
  if (w.pending) fs.unlink(w.pending.filePath, () => {});
  w.pending = { user: req.user, file, filePath, now };
  if (!w.busy) drain(uid, w);
});

async function drain(uid, w) {
  w.busy = true;
  while (w.pending) {
    const job = w.pending; w.pending = null;
    try { await handleFrame(job); } catch (e) { console.log('[ছবি] প্রক্রিয়া ব্যর্থ:', e.message); fs.unlink(job.filePath, () => {}); }
  }
  w.busy = false;
}

async function handleFrame({ user, file, filePath, now }) {
  const uid = String(user._id);
  const t0 = Date.now();
  const r = await analyzeImage(filePath);
  const log = frameLog.get(uid);
  if (log) log.live = { label: r.label, kind: r.kind, at: now, ms: Date.now() - t0 };
  if (r.failed) { fs.unlink(filePath, () => {}); return; }

  const frames = (recentFrames.get(uid) || []).filter(f => now - f.at < 15000);
  const matches = frames.filter(f => f.labels.has(r.labelEn)).length;
  const unknownSeen = frames.filter(f => f.kind === 'unknown').length;
  const confirmedPest = r.kind === 'pest' && matches >= 2;
  const confirmedUnknown = r.kind === 'unknown' && unknownSeen >= 2 && (r.insect ?? 1) >= UNKNOWN_ALERT_INSECT;
  const confirmed = confirmedPest || confirmedUnknown;
  recentFrames.set(uid, [...frames, { at: now, kind: r.kind, labels: new Set(r.top3.map(t => t.en)) }].slice(-6));

  const st = lastKept.get(uid) || { noneAt: 0, insectAt: 0, last: null, wasInsect: false };
  const insect = r.kind !== 'none';
  let keep;
  if (insect) {
    const sameLabel = st.last?.label === r.labelEn && now - st.last.at < KEEP_EVERY_MS;
    const newlyConfirmed = confirmed && !(sameLabel && st.last.confirmed);
    keep = newlyConfirmed || (!sameLabel && now - st.insectAt >= 5000);
  } else {
    keep = now - st.noneAt >= KEEP_EVERY_MS || (st.wasInsect && now - st.insectAt >= 5000);
  }
  if (!keep) { fs.unlink(filePath, () => {}); return; }

  const { failed, ...fields } = r;
  const photo = await Photo.create({ user: user._id, file, ...fields, confirmed });
  if (insect) { st.insectAt = now; st.last = { label: r.labelEn, at: now, confirmed }; st.wasInsect = true; }
  else { st.noneAt = now; st.wasInsect = false; }
  lastKept.set(uid, st);

  await prune(user._id);

  if (confirmedPest) {
    const text = [
      'আপনার ক্ষেতে ক্ষতিকর পোকা ধরা পড়েছে।', '',
      `পোকা: ${r.label}${r.crop ? ' (' + r.crop + ' ফসলের পোকা)' : ''}`,
      `নিশ্চিততা: ${Math.round(r.confidence * 100)}%`,
      `সময়: ${bnTime(photo.createdAt)}`, '',
      'করণীয়:', r.advice, '',
      'ছবি ও বিস্তারিত দেখুন: ' + CLIENT_URL,
    ].join('\n');
    await raise(user, 'image-' + r.labelEn, r.message, {
      subject: `${BRAND}: ${r.label} শনাক্ত হয়েছে`, text,
      attachments: [{ filename: file, path: filePath }],
    });
  } else if (confirmedUnknown) {
    const g = r.top3[0];
    const text = [
      'আপনার ক্ষেতের ক্যামেরায় একটা পোকা ধরা পড়েছে, কিন্তু সিস্টেম নিশ্চিত হতে পারেনি এটা কোন পোকা।',
      'এটা ক্ষতিকর হতেও পারে, তাই ছবিটা একবার দেখে নিন।', '',
      ...(g ? [`সবচেয়ে কাছের অনুমান: ${g.bn} (${Math.round(g.conf * 100)}%), তবে এটা নিশ্চিত নয়`] : []),
      `সময়: ${bnTime(photo.createdAt)}`, '',
      'করণীয়:', r.advice, '',
      'ছবি ও বিস্তারিত দেখুন: ' + CLIENT_URL,
    ].join('\n');
    await raise(user, 'unknown-insect', r.message, {
      subject: `${BRAND}: অচেনা পোকা ধরা পড়েছে, ছবি দেখে নিন`, text,
      attachments: [{ filename: file, path: filePath }],
    });
  }
}

async function dropFiles(user, kinds, keepN) {
  const old = await Photo.find({ user, kind: { $in: kinds }, file: { $ne: null } }).sort({ createdAt: -1 }).skip(keepN).select('file');
  for (const o of old) fs.unlink(path.join('uploads', o.file), () => {});
  if (old.length) await Photo.updateMany({ _id: { $in: old.map(o => o._id) } }, { file: null });
}
async function prune(user) {
  await dropFiles(user, ['none'], KEEP_NONE_FILES);
  await dropFiles(user, ['unknown'], KEEP_UNKNOWN_FILES);
  await dropFiles(user, ['pest', 'beneficial'], KEEP_INSECT_FILES);
  const ancient = await Photo.find({ user, kind: 'none' }).sort({ createdAt: -1 }).skip(KEEP_NONE_DOCS).select('_id');
  if (ancient.length) await Photo.deleteMany({ _id: { $in: ancient.map(a => a._id) } });
}

const farmPos = u => ({
  lat: u.lat ?? Number(process.env.FARM_LAT || 23.8103),
  lon: u.lon ?? Number(process.env.FARM_LON || 90.4125),
  custom: u.lat != null && u.lon != null,
});

app.post('/api/location', auth, async (req, res) => {
  const lat = Number(req.body.lat), lon = Number(req.body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return res.status(400).json({ error: 'অবস্থান ঠিক নেই' });
  await User.updateOne({ _id: req.user._id }, { lat, lon });
  res.json({ ok: true });
});

app.get('/api/insects', auth, async (req, res) => {
  const groups = await Photo.aggregate([
    { $match: { user: req.user._id, labelEn: { $nin: ['none'] } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$labelEn', label: { $first: '$label' }, kind: { $first: '$kind' }, crop: { $first: '$crop' },
      count: { $sum: 1 }, lastAt: { $first: '$createdAt' }, lastConfidence: { $first: '$confidence' } } },
    { $sort: { lastAt: -1 } },
    { $limit: 12 },
  ]);
  const items = await Promise.all(groups.map(async g => {
    const withFile = await Photo.findOne({ user: req.user._id, labelEn: g._id, file: { $ne: null } }).sort({ createdAt: -1 }).select('file');
    const kind = g.kind || (g._id === 'unknown' ? 'unknown' : 'pest');
    return { labelEn: g._id, label: g.label, kind, crop: g.crop, count: g.count, lastAt: g.lastAt, lastConfidence: g.lastConfidence, file: withFile?.file || null };
  }));
  res.json({ items });
});

app.get('/api/history', auth, async (req, res) => {
  const label = String(req.query.label || '');
  if (!label) return res.status(400).json({ error: 'পোকার নাম দিন' });
  const skip = Math.max(0, parseInt(req.query.skip) || 0);
  const limit = Math.min(30, Math.max(1, parseInt(req.query.limit) || 6));
  const q = { user: req.user._id, labelEn: label };
  const [items, total] = await Promise.all([
    Photo.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).select('file label confidence confirmed createdAt top3 kind'),
    Photo.countDocuments(q),
  ]);
  res.json({ items, total, hasMore: skip + items.length < total });
});

const WARN_FIELDS = 'file label labelEn kind crop confidence advice createdAt top3';
async function latestWarning(q) {
  const win = { ...q, confirmed: true, createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) } };
  return (await Photo.findOne({ ...win, kind: 'pest' }).sort({ createdAt: -1 }).select(WARN_FIELDS))
    || Photo.findOne({ ...win, kind: 'unknown' }).sort({ createdAt: -1 }).select(WARN_FIELDS);
}

app.get('/api/dashboard', auth, async (req, res) => {
  const q = { user: req.user._id };
  const pos = farmPos(req.user);
  const [photos, alerts, weather, warning, soilDoc] = await Promise.all([
    Photo.find({ ...q, file: { $ne: null } }).sort({ createdAt: -1 }).limit(8),
    Alert.find({ ...q, type: { $regex: '^(image-|unknown-insect|soilmoist-|rain)' } }).sort({ createdAt: -1 }).limit(10),
    getWeather(pos.lat, pos.lon),
    latestWarning(q),
    Reading.findOne({ ...q, soilPercent: { $ne: null }, createdAt: { $gte: new Date(Date.now() - SOIL_FRESH_MS) } }).sort({ createdAt: -1 }),
  ]);
  const soil = soilDoc ? { percent: soilDoc.soilPercent, raw: soilDoc.soilRaw, at: soilDoc.createdAt } : null;
  const now = Date.now(), log = frameLog.get(String(req.user._id));
  const recent = (log?.times || []).filter(t => now - t < 10000);
  const camera = {
    online: !!log && now - (log.times.at(-1) || 0) < 15000,
    fps: recent.length > 1 ? Math.round(((recent.length - 1) / ((recent.at(-1) - recent[0]) / 1000)) * 10) / 10 : 0,
    live: log?.live || null,
  };
  res.json({ photo: photos[0] || null, photos, alerts, weather, warning, irrigation: irrigationAdvice(weather, soil), soil, camera, position: pos, deviceKey: req.user.deviceKey, name: req.user.name });
});

const contactHits = new Map();
app.post('/api/contact', async (req, res) => {
  const now = Date.now();
  const list = (contactHits.get(req.ip) || []).filter(t => now - t < 60 * 60 * 1000);
  if (list.length >= 5) return res.status(429).json({ error: 'অনেকবার বার্তা পাঠানো হয়েছে, এক ঘণ্টা পরে আবার চেষ্টা করুন' });
  const clip = (v, n) => String(v || '').trim().slice(0, n);
  const name = clip(req.body.name, 100), email = clip(req.body.email, 200).toLowerCase(), phone = clip(req.body.phone, 30);
  const kind = req.body.kind === 'complain' ? 'complain' : 'message';
  const message = clip(req.body.message, 3000);
  if (!name) return res.status(400).json({ error: 'আপনার নাম লিখুন' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !phone) return res.status(400).json({ error: 'সঠিক ইমেইল বা ফোন নম্বর দিন, যাতে আমরা উত্তর দিতে পারি' });
  if (message.length < 5) return res.status(400).json({ error: 'বার্তাটা একটু বিস্তারিত লিখুন' });
  list.push(now); contactHits.set(req.ip, list);

  const doc = await Contact.create({ name, email, phone, kind, message, ip: req.ip, emailSent: false });
  const label = kind === 'complain' ? 'অভিযোগ' : 'বার্তা';
  const text = [
    `${BRAND} ওয়েবসাইট থেকে নতুন ${label} এসেছে।`, '',
    `নাম: ${name}`, `ইমেইল: ${email || '-'}`, `ফোন: ${phone || '-'}`, `সময়: ${bnTime(doc.createdAt)}`, '',
    `${label}:`, message,
  ].join('\n');
  doc.emailSent = ownerEmail ? await sendMail(ownerEmail, `${BRAND}: নতুন ${label} — ${name}`, text, undefined, email || undefined) : false;
  await doc.save();
  if (!doc.emailSent) console.error('[যোগাযোগ] বার্তা সংরক্ষিত, কিন্তু ইমেইল যায়নি। SMTP সেটিং দেখুন।');
  res.json({ ok: true });
});

// One weather e-mail per user per calendar day (Bangladesh time), sent at the first check after RAIN_SEND_TIME (HH:MM).
const RAIN_CHECK_MS = 60 * 1000, RAIN_SEND_TIME = process.env.RAIN_SEND_TIME || '11:00';
const dhakaDay = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const dhakaMinutes = () => {
  const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour12: false }).split(':').map(Number);
  return h * 60 + m;
};
const toMinutes = t => { const [h, m = 0] = String(t).split(':').map(Number); return h * 60 + m; };
async function rainCheck() {
  if (dhakaMinutes() < toMinutes(RAIN_SEND_TIME)) return;
  const today = dhakaDay(Date.now());
  const users = await User.find({ email: { $ne: null } }).select('email name lat lon');
  for (const u of users) {
    try {
      const last = await Alert.findOne({ user: u._id, type: { $in: ['rain', 'weather-daily'] } }).sort({ createdAt: -1 });
      const sameDay = last && dhakaDay(last.createdAt) === today;
      if (sameDay && last.emailSent) continue;
      const pos = farmPos(u);
      const w = await getWeather(pos.lat, pos.lon);
      if (!w) continue;
      const r = w.rain;
      // rain coming → 'rain' alert (shown on dashboard); no rain → 'weather-daily' e-mail
      const type = r ? 'rain' : 'weather-daily';
      const message = r ? `${r.title}। ${r.detail}` : 'আগামী ৩ দিনে বৃষ্টির সম্ভাবনা নেই।';
      // today's alert exists but the e-mail failed → retry with the same record
      const alert = sameDay ? Object.assign(last, { type, message }) : await Alert.create({ user: u._id, type, message, emailSent: false });
      const DAY = ['আজ', 'আগামীকাল', 'পরশু'];
      const forecast = w.days.map((d, i) =>
        `• ${DAY[i]} (${d.date}): বৃষ্টির সম্ভাবনা ${d.rainProb}%` + (d.rainMm > 0 ? `, প্রায় ${d.rainMm} মিমি` : '')
        + (d.max != null ? `, তাপমাত্রা ${Math.round(d.min)}–${Math.round(d.max)}°C` : ''));
      const hello = u.name ? u.name + ', ' : '';
      const text = (r ? [
        `${hello}আপনার জমির এলাকায় ${r.title}।`, '',
        `আনুমানিক সময়: ${r.window}`,
        `সম্ভাবনা: সর্বোচ্চ ${r.maxProb}%`,
        ...(r.totalMm > 0 ? [`আনুমানিক বৃষ্টি: ${r.totalMm} মিমি`] : []), '',
        'তিন দিনের পূর্বাভাস:', ...forecast, '',
        'করণীয়:', ...RAIN_ADVICE.map(a => '• ' + a), '',
        'এটা আবহাওয়ার পূর্বাভাস, সময় কিছুটা আগে-পরে হতে পারে।',
      ] : [
        `${hello}আপনার জমির এলাকায় আগামী ৩ দিনে বৃষ্টির সম্ভাবনা নেই।`, '',
        'তিন দিনের পূর্বাভাস:', ...forecast,
        ...(w.pastRainMm > 0 ? [`গত দুই দিনে বৃষ্টি হয়েছে প্রায় ${w.pastRainMm} মিমি।`] : []), '',
        'করণীয়:', '• মাটি শুকনো হলে সেচ দিন, সকাল বা সন্ধ্যায় দেওয়া ভালো।',
        '• সার বা কীটনাশক ছিটানোর জন্য এখন ভালো সময়।', '',
        'বৃষ্টির সম্ভাবনা দেখা দিলে আলাদা করে জানানো হবে।',
      ]).concat(['বিস্তারিত দেখুন: ' + CLIENT_URL + '/dashboard']).join('\n');
      const subject = r ? `${BRAND}: ${r.title}` : `${BRAND}: আগামী ৩ দিনে বৃষ্টির সম্ভাবনা নেই`;
      alert.emailSent = await sendMail(u.email, subject, text);
      console.log(`[ইমেইল] ${type} -> ${u.email}: ${alert.emailSent ? 'পাঠানো হয়েছে' : 'যায়নি'}`);
      await alert.save();
    } catch (e) { console.log('[বৃষ্টি] সতর্কবার্তা পাঠানো যায়নি:', e.message); }
  }
}

const db = mongoose.connection;

db.on('connected', () => {
  console.log('[MongoDB] Connected successfully');
  console.log(`[MongoDB] Host: ${db.host || 'unknown'}`);
  console.log(`[MongoDB] Database: ${db.name || 'unknown'}`);
  console.log(`[MongoDB] Ready state: ${db.readyState} (connected)`);
});

db.on('error', error => {
  console.error('[MongoDB] Connection error');
  console.error(`[MongoDB] Name: ${error.name || 'unknown'}`);
  console.error(`[MongoDB] Message: ${error.message}`);
  if (error.code) console.error(`[MongoDB] Code: ${error.code}`);
});

db.on('disconnected', () => {
  console.warn('[MongoDB] Disconnected from database');
  console.warn(`[MongoDB] Ready state: ${db.readyState} (disconnected)`);
});

mongoose.connect(process.env.MONGO_URI)
  .then(async () => {
    if (FIXED_KEY) await User.updateOne({ role: 'admin' }, { deviceKey: FIXED_KEY });
    const port = process.env.PORT || 5000;
    app.listen(port, '0.0.0.0', () => {
      console.log(`[Server] Started successfully: http://localhost:${port}`);
    });
    setTimeout(() => rainCheck().catch(e => console.log('[বৃষ্টি]', e.message)), 15000);
    setInterval(() => rainCheck().catch(e => console.log('[বৃষ্টি]', e.message)), RAIN_CHECK_MS);
  })
  .catch(error => {
    console.error('[MongoDB] Initial connection failed');
    console.error(`[MongoDB] Name: ${error.name || 'unknown'}`);
    console.error(`[MongoDB] Message: ${error.message}`);
    if (error.code) console.error(`[MongoDB] Code: ${error.code}`);
    process.exitCode = 1;
  });
