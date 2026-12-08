import mongoose from 'mongoose';
import crypto from 'crypto';
const { Schema, model } = mongoose;

export const User = model('User', new Schema({
  name: String,
  email: { type: String, unique: true, lowercase: true },
  password: String,
  role: { type: String, default: 'user' },
  deviceKey: { type: String, default: () => crypto.randomBytes(16).toString('hex') },
  lat: Number,
  lon: Number,
  passwordChangedAt: Date,
}));

const owner = { type: Schema.Types.ObjectId, ref: 'User', index: true };
const readingSchema = new Schema({ user: owner, temp: Number, humidity: Number, soilRaw: Number, soilPercent: Number }, { timestamps: true });
readingSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });
readingSchema.index({ user: 1, createdAt: -1 });
export const Reading = model('Reading', readingSchema);

const photoSchema = new Schema({
  user: owner,
  file: String,
  label: String,
  labelEn: String,
  kind: String,
  crop: String,
  confidence: Number,
  insect: Number,
  danger: Boolean,
  confirmed: Boolean,
  message: String,
  advice: String,
  top3: [{ _id: false, bn: String, en: String, conf: Number }],
}, { timestamps: true });
photoSchema.index({ user: 1, labelEn: 1, createdAt: -1 });
photoSchema.index({ user: 1, createdAt: -1 });
export const Photo = model('Photo', photoSchema);

const leafCheckSchema = new Schema({
  user: owner,
  crop: String,
  file: String,
  sure: Boolean,
  reason: String,
  plant: Number,
  classesMissing: Boolean,
  top: [{ _id: false, en: String, bn: String, healthy: Boolean, advice: String, conf: Number }],
}, { timestamps: true });
leafCheckSchema.index({ user: 1, createdAt: -1 });
export const LeafCheck = model('LeafCheck', leafCheckSchema);

export const Alert = model('Alert', new Schema({ user: owner, type: String, message: String, emailSent: Boolean }, { timestamps: true }));

export const Contact = model('Contact', new Schema({
  name: String, email: String, phone: String, kind: String, message: String, emailSent: Boolean, ip: String,
}, { timestamps: true }));

const otpSchema = new Schema({
  email: { type: String, index: true },
  hash: String,
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, expires: 0 },
}, { timestamps: true });
export const Otp = model('Otp', otpSchema);
