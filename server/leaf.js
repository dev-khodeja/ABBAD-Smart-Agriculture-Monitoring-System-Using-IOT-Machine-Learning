import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { LeafCheck } from './models.js';

const ML_URL = process.env.ML_URL || 'http://127.0.0.1:8000';
const CROPS = ['rice', 'tomato', 'potato', 'pepper', 'corn', 'strawberry', 'apple'];
const KEEP_CHECKS = 200;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const dropFile = file => file && fs.unlink(path.join('uploads', file), () => {});

async function prune(user) {
  const old = await LeafCheck.find({ user }).sort({ createdAt: -1 }).skip(KEEP_CHECKS).select('file');
  if (!old.length) return;
  old.forEach(o => dropFile(o.file));
  await LeafCheck.deleteMany({ _id: { $in: old.map(o => o._id) } });
}

async function saveCheck(user, crop, buf, mime, data) {
  const file = `leaf-${crypto.randomBytes(12).toString('hex')}.${EXT[mime] || 'jpg'}`;
  fs.writeFileSync(path.join('uploads', file), buf);
  try {
    const doc = await LeafCheck.create({
      user, crop, file, sure: data.sure, reason: data.reason || null, plant: data.plant,
      classesMissing: !!data.classesMissing,
      top: (data.top || []).map(t => ({ en: t.en, bn: t.bn, healthy: t.healthy, advice: t.advice, conf: t.conf })),
    });
    prune(user._id).catch(() => {});
    return doc;
  } catch (e) {
    dropFile(file);
    throw e;
  }
}

export function leafRoutes(app, auth) {
  app.post('/api/leaf', auth, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' }), async (req, res) => {
    const crop = String(req.query.crop || 'rice');
    if (!CROPS.includes(crop)) return res.status(400).json({ error: 'এই ফসলের মডেল এখনো নেই' });
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'ছবি দিন (JPG, PNG বা WEBP)' });
    let data;
    try {
      const r = await fetch(`${ML_URL}/predict-leaf?crop=${crop}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: req.body,
        signal: AbortSignal.timeout(90000),
      });
      data = await r.json();
      if (!r.ok) return res.status(r.status === 404 ? 404 : 400).json({ error: data.error || 'ছবি বিশ্লেষণ করা যায়নি' });
    } catch {
      return res.status(503).json({ error: 'ছবি বিশ্লেষণ করা যায়নি, ML সার্ভিস চালু আছে কি না দেখুন' });
    }
    try {
      const doc = await saveCheck(req.user._id, crop, req.body, String(req.headers['content-type']).split(';')[0], data);
      return res.json({ ...data, id: doc._id, file: doc.file, createdAt: doc.createdAt });
    } catch (e) {
      console.log('[পাতা] ইতিহাসে সংরক্ষণ ব্যর্থ:', e.message);
      return res.json(data);
    }
  });

  app.get('/api/leaf/history', auth, async (req, res) => {
    const skip = Math.max(0, parseInt(req.query.skip) || 0);
    const limit = Math.min(30, Math.max(1, parseInt(req.query.limit) || 10));
    const q = { user: req.user._id };
    const [items, total] = await Promise.all([
      LeafCheck.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit),
      LeafCheck.countDocuments(q),
    ]);
    res.json({ items, total, hasMore: skip + items.length < total });
  });

  app.delete('/api/leaf/history/:id', auth, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'ভুল আইডি' });
    const doc = await LeafCheck.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!doc) return res.status(404).json({ error: 'এই পরীক্ষাটা পাওয়া যায়নি' });
    dropFile(doc.file);
    res.json({ ok: true });
  });
}
