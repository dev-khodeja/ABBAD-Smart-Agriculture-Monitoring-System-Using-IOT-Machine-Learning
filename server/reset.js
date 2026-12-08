import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const OTP_MINUTES = 10;
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const IP_LIMIT = 60;

const bn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const hits = new Map();
const tooMany = ip => {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < 60 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  return list.length > IP_LIMIT;
};

export function resetRoutes(app, { User, Otp, sendMail, mailConfigured, brand, secret }) {
  const mac = (email, otp) => crypto.createHmac('sha256', secret).update(`${email}:${otp}`).digest('hex');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const clean = e => String(e || '').trim().toLowerCase();

  app.post('/api/auth/forgot', async (req, res) => {
    if (tooMany(req.ip)) return res.status(429).json({ error: 'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন' });
    const email = clean(req.body.email);
    if (!email) return res.status(400).json({ error: 'ইমেইল দিন' });
    const reply = { ok: true, minutes: OTP_MINUTES, resendSeconds: RESEND_SECONDS, mailConfigured };
    const user = await User.findOne({ email });
    if (!user) return res.json(reply);

    const last = await Otp.findOne({ email }).sort({ createdAt: -1 });
    const wait = last ? RESEND_SECONDS - Math.floor((Date.now() - last.createdAt) / 1000) : 0;
    if (wait > 0) return res.status(429).json({ error: `আবার OTP পাঠাতে ${bn(wait)} সেকেন্ড অপেক্ষা করুন`, wait });

    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await Otp.deleteMany({ email });
    await Otp.create({ email, hash: mac(email, otp), expiresAt: new Date(Date.now() + OTP_MINUTES * 60 * 1000) });
    const sent = await sendMail(email, `${brand}: পাসওয়ার্ড রিসেটের OTP`,
      `আপনার ${brand} পাসওয়ার্ড রিসেটের OTP: ${otp}\n\nএটা ${OTP_MINUTES} মিনিট পর্যন্ত চলবে। কাউকে এই OTP বলবেন না।\nআপনি না চাইলে এই ইমেইল উপেক্ষা করুন।`);
    if (!sent) {
      await Otp.deleteMany({ email });
      return res.status(502).json({ error: 'ইমেইল পাঠানো যায়নি, একটু পরে আবার চেষ্টা করুন' });
    }
    res.json(reply);
  });

  app.post('/api/auth/reset', async (req, res) => {
    if (tooMany(req.ip)) return res.status(429).json({ error: 'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন' });
    const email = clean(req.body.email);
    const otp = String(req.body.otp || '').trim();
    const password = String(req.body.password || '');
    if (password.length < 6) return res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' });
    if (!/^\d{6}$/.test(otp)) return res.status(400).json({ error: 'OTP ৬ সংখ্যার হতে হবে' });

    const rec = await Otp.findOne({ email });
    if (!rec || rec.expiresAt < new Date()) return res.status(400).json({ error: 'OTP এর মেয়াদ শেষ বা ভুল, নতুন OTP নিন' });
    if (rec.attempts >= MAX_ATTEMPTS) {
      await Otp.deleteMany({ email });
      return res.status(400).json({ error: 'অনেকবার ভুল হয়েছে, নতুন OTP নিন' });
    }
    if (!same(rec.hash, mac(email, otp))) {
      rec.attempts += 1;
      await rec.save();
      const left = MAX_ATTEMPTS - rec.attempts;
      return res.status(400).json({ error: left > 0 ? `OTP ভুল, আর ${bn(left)} বার চেষ্টা করা যাবে` : 'অনেকবার ভুল হয়েছে, নতুন OTP নিন' });
    }
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'OTP এর মেয়াদ শেষ বা ভুল, নতুন OTP নিন' });
    user.password = await bcrypt.hash(password, 10);
    user.passwordChangedAt = new Date();
    await user.save();
    await Otp.deleteMany({ email });
    res.json({ ok: true });
  });
}
