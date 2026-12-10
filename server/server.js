import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;
const IS_PROD = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_USER = process.env.ADMIN_USER;
const ADMIN_PASS_HASH = process.env.ADMIN_PASS_HASH;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '001stiwari9589@gmail.com';
const COOKIE_NAME = 'vedic_admin_token';
const isSmtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

if (!JWT_SECRET || !ADMIN_USER || !ADMIN_PASS_HASH) {
  console.warn('⚠️ SECURITY WARNING: JWT_SECRET, ADMIN_USER, or ADMIN_PASS_HASH missing in .env. Admin login is disabled.');
}
if (!isSmtpConfigured) {
  console.warn('⚠️ SMTP WARNING: SMTP_HOST, SMTP_USER, or SMTP_PASS missing. Email delivery is disabled.');
}

// Helmet security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' },
}));

// Strict CORS restricted to configured production domain(s) + dev localhost
const configuredOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
].filter(Boolean);

const allowedOrigins = IS_PROD
  ? [...new Set([...configuredOrigins, ...vercelOrigins])]
  : [...new Set([...configuredOrigins, ...vercelOrigins, 'http://localhost:5173', 'http://localhost:5174', 'http://127.0.0.1:5173'])];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('CORS policy: Origin not allowed'));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));

// Express Rate Limiting
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please wait 15 minutes before trying again.' },
});

const formLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many submissions from this IP. Please try again shortly.' },
});

// Zod Schemas for all POST bodies
const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(100),
  password: z.string().min(1, 'Password is required').max(200),
});

const indianMobileSchema = z.string().trim().refine((val) => {
  const digits = val.replace(/\D/g, '');
  const normalized = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(normalized);
}, 'Please provide a valid 10-digit Indian mobile number.');

const nameRegex = /^[a-zA-Z\s.'\u0900-\u097F-]{2,120}$/;

const bookingSchemaZod = z.object({
  fullName: z.string().trim().regex(nameRegex, 'Please provide a valid full name (letters only, min 2 characters).'),
  mobile: indianMobileSchema,
  email: z.string().trim().email('Please provide a valid email address.').max(150).optional().or(z.literal('')).default(''),
  puja: z.string().trim().min(2, 'Please select a Puja ceremony.').max(120),
  preferredDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please select a valid date.').optional().or(z.literal('')).default(''),
  preferredTime: z.string().trim().max(80).optional().default('Morning (06:00 AM - 09:00 AM)'),
  city: z.string().trim().min(2, 'Please enter your city and location.').max(200),
  language: z.string().trim().max(60).optional().default('English & Hindi'),
  gotra: z.string().trim().max(80).optional().default(''),
  additionalRequirements: z.string().trim().max(1000).optional().default(''),
  assignedPanditId: z.string().trim().max(120).optional().default(''),
  assignedPanditName: z.string().trim().max(120).optional().default(''),
});

const contactSchemaZod = z.object({
  name: z.string().trim().regex(nameRegex, 'Please provide a valid name (letters only).'),
  phone: indianMobileSchema,
  email: z.string().trim().email('Please provide a valid email address.').max(150),
  message: z.string().trim().min(10, 'Please enter a message of at least 10 characters.').max(1500),
});

const brahminSchemaZod = z.object({
  fullName: z.string().trim().regex(nameRegex, 'Please provide a valid full name (letters only).'),
  mobile: indianMobileSchema,
  email: z.string().trim().email('Please provide a valid email address.').max(150),
  city: z.string().trim().min(2, 'Please enter your city/state.').max(150),
  experience: z.string().trim().max(50).optional().default('5-10 Years'),
  qualification: z.string().trim().min(3, 'Please enter your Vedic qualification.').max(200),
  languages: z.string().trim().max(120).optional().default('Hindi & Sanskrit'),
  gotra: z.string().trim().max(80).optional().default(''),
});

const reviewSchemaZod = z.object({
  name: z.string().trim().regex(nameRegex, 'Please provide a valid name (letters only).'),
  location: z.string().trim().min(2, 'Please enter your city.').max(80),
  puja: z.string().trim().min(2, 'Please enter the Puja name.').max(100),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  comment: z.string().trim().min(10, 'Review must be at least 10 characters.').max(600),
});

// HTML Escaping Helper for Email Templates
const escapeHtml = (value) => {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const safeCompare = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

// Persistent local JSON fallback store (uses /tmp on Vercel serverless)
const DATA_FILE = process.env.VERCEL
  ? '/tmp/bookings_data.json'
  : path.join(__dirname, 'bookings_data.json');
let localStore = { bookings: [], brahmins: [], reviews: [] };

if (fs.existsSync(DATA_FILE)) {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    localStore = {
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
      brahmins: Array.isArray(parsed.brahmins) ? parsed.brahmins : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
    };
  } catch {
    console.warn('Failed to parse local data file, starting with clean store.');
  }
}

const saveLocalStore = () => {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(localStore, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving local store:', err.message);
  }
};

// MongoDB Connection (with cold-start await helper for serverless)
let isMongoConnected = false;
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/vedic_puja';

let dbConnectPromise = mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 })
  .then(() => {
    isMongoConnected = true;
    console.log('✅ Connected to MongoDB successfully.');
  })
  .catch((err) => {
    isMongoConnected = false;
    console.warn('ℹ️ MongoDB connection unavailable:', err.message);
  });

const ensureDb = async (req, res, next) => {
  if (mongoose.connection.readyState === 1) {
    isMongoConnected = true;
    return next();
  }
  try {
    await Promise.race([
      dbConnectPromise,
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  } catch {
    // handled below via readyState check
  }
  isMongoConnected = mongoose.connection.readyState === 1;
  return next();
};

app.use('/api', ensureDb);

// Mongoose Schemas
const bookingSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  mobile: { type: String, required: true },
  email: { type: String, default: '' },
  puja: { type: String, required: true },
  preferredDate: { type: String, default: '' },
  preferredTime: { type: String, default: 'Morning (06:00 AM - 09:00 AM)' },
  city: { type: String, required: true },
  language: { type: String, default: 'English & Hindi' },
  gotra: { type: String, default: '' },
  additionalRequirements: { type: String, default: '' },
  assignedPanditId: { type: String, default: '' },
  assignedPanditName: { type: String, default: '' },
  status: { type: String, default: 'New', enum: ['New', 'Contacted', 'Confirmed', 'Completed', 'Cancelled'] },
  createdAt: { type: Date, default: Date.now },
});
const BookingModel = mongoose.model('Booking', bookingSchema);

const brahminSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  mobile: { type: String, required: true },
  email: { type: String, required: true },
  city: { type: String, required: true },
  experience: { type: String, required: true },
  qualification: { type: String, required: true },
  languages: { type: String, required: true },
  gotra: { type: String, default: '' },
  status: { type: String, default: 'Pending Verification' },
  createdAt: { type: Date, default: Date.now },
});
const BrahminModel = mongoose.model('Brahmin', brahminSchema);

const reviewSchema = new mongoose.Schema({
  name: { type: String, required: true },
  location: { type: String, required: true },
  puja: { type: String, required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true },
  date: { type: String, default: '' },
  approved: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});
const ReviewModel = mongoose.model('Review', reviewSchema);

// Nodemailer Transporter (returns null if SMTP is not configured)
const createTransporter = () => {
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (smtpHost && smtpUser && smtpPass) {
    return nodemailer.createTransport({
      host: smtpHost,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_PORT === '465',
      auth: { user: smtpUser, pass: smtpPass },
    });
  }
  return null;
};

const sendMailWithTimeout = (transporter, mailOptions, timeoutMs = 8000) =>
  Promise.race([
    transporter.sendMail(mailOptions),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`SMTP timeout (${timeoutMs}ms)`)), timeoutMs)
    ),
  ]);

const SITE_BASE_URL = 'https://ayushman-puja.vercel.app';
const APPROVAL_SECRET = JWT_SECRET || '';
const APPROVAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const generateApprovalToken = (id, decision, exp) => {
  if (!APPROVAL_SECRET) return '';
  return crypto
    .createHmac('sha256', APPROVAL_SECRET)
    .update(`${String(id)}:${String(decision)}:${String(exp)}`)
    .digest('hex');
};

const verifyApprovalToken = (id, decision, exp, token) => {
  if (!APPROVAL_SECRET) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || Date.now() > expNum) return false;
  const expected = generateApprovalToken(id, decision, expNum);
  return safeCompare(expected, String(token || ''));
};

const wrapAyushmanEmail = (badgeText, heading, bodyHtml) => `
  <div style="font-family:'Poppins',Arial,Helvetica,sans-serif;background:#FFF8EC;padding:18px 12px;color:#4A1C0C;">
    <div style="max-width:680px;width:100%;margin:0 auto;background:#FFFFFF;border:2px solid #EBD5B0;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(74,28,12,0.10);">
      <!-- Branded Header with Ayushman Puja Logo -->
      <div style="background:linear-gradient(135deg,#3B1208 0%,#5C1E0E 100%);padding:22px 26px;border-bottom:3px solid #C8961E;">
        <table role="presentation" style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="width:58px;vertical-align:middle;">
              <img src="${SITE_BASE_URL}/favicon.svg" alt="Ayushman Puja" width="48" height="48" style="display:block;width:48px;height:48px;border-radius:50%;border:2px solid #C8961E;background:#FFF8EC;" />
            </td>
            <td style="vertical-align:middle;padding-left:12px;">
              <div style="font-family:Georgia,serif;font-size:23px;font-weight:800;color:#FFF8EC;line-height:1.2;">Ayushman Puja</div>
              <div style="font-size:11px;font-weight:700;letter-spacing:1.6px;color:#C8961E;text-transform:uppercase;margin-top:3px;">Pujan &amp; Sanskar • ${escapeHtml(badgeText)}</div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Main Body -->
      <div style="padding:28px 26px;">
        <h2 style="margin:0 0 18px;font-family:Georgia,serif;font-size:22px;font-weight:700;color:#4A1C0C;line-height:1.3;">${escapeHtml(heading)}</h2>
        ${bodyHtml}
      </div>

      <!-- Footer -->
      <div style="background:#FFF8EC;padding:14px 26px;border-top:1px solid #EBD5B0;font-size:12px;color:#8D6E63;text-align:center;">
        Sent from <a href="${SITE_BASE_URL}" style="color:#E65100;font-weight:700;text-decoration:none;">Ayushman Puja Website</a>
      </div>
    </div>
  </div>`;

const sendBookingNotification = async (booking, panditEmail = '') => {
  try {
    const transporter = createTransporter();
    if (!transporter) {
      console.warn('Skipping booking email: SMTP not configured.');
      return;
    }
    const cleanPhone = booking.mobile ? booking.mobile.replace(/[^0-9]/g, '') : '';
    const bodyHtml = `
      <div style="background:#FFF8EC;border:1px solid #EBD5B0;border-radius:14px;padding:18px 20px;margin-bottom:22px;">
        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:16px;line-height:1.6;">
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;width:36%;border-bottom:1px solid #F0DFC2;">Puja:</td>
            <td style="padding:10px 0;font-weight:800;font-size:17px;color:#E65100;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.puja)}</td>
          </tr>
          ${booking.assignedPanditName ? `
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;border-bottom:1px solid #F0DFC2;">Assigned Acharya:</td>
            <td style="padding:10px 0;font-weight:800;color:#4A1C0C;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.assignedPanditName)}</td>
          </tr>` : ''}
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;border-bottom:1px solid #F0DFC2;">Devotee Name:</td>
            <td style="padding:10px 0;font-weight:700;color:#4A1C0C;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.fullName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;border-bottom:1px solid #F0DFC2;">Mobile:</td>
            <td style="padding:10px 0;font-weight:700;color:#4A1C0C;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.mobile)}</td>
          </tr>
          ${booking.email ? `
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;border-bottom:1px solid #F0DFC2;">Email:</td>
            <td style="padding:10px 0;color:#4A1C0C;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.email)}</td>
          </tr>` : ''}
          ${booking.preferredDate ? `
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;border-bottom:1px solid #F0DFC2;">Preferred Date:</td>
            <td style="padding:10px 0;font-weight:700;color:#4A1C0C;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.preferredDate)}</td>
          </tr>` : ''}
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;border-bottom:1px solid #F0DFC2;">City / Location:</td>
            <td style="padding:10px 0;font-weight:700;color:#4A1C0C;border-bottom:1px solid #F0DFC2;">${escapeHtml(booking.city)}</td>
          </tr>
          <tr>
            <td style="padding:10px 8px 10px 0;color:#8D6E63;font-weight:600;">Language:</td>
            <td style="padding:10px 0;color:#4A1C0C;">${escapeHtml(booking.language)}</td>
          </tr>
        </table>
      </div>
      <div style="text-align:left;">
        <a href="tel:${cleanPhone}" style="display:inline-block;background:#E65100;color:#FFFFFF;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:15px;margin-right:10px;margin-bottom:8px;">Call Devotee</a>
        ${cleanPhone ? `<a href="https://wa.me/91${cleanPhone.slice(-10)}" style="display:inline-block;background:#25D366;color:#FFFFFF;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:15px;margin-bottom:8px;">WhatsApp</a>` : ''}
      </div>`;

    const recipients = [ADMIN_EMAIL];
    if (panditEmail && panditEmail.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      recipients.push(panditEmail);
    }

    await sendMailWithTimeout(transporter, {
      from: process.env.SMTP_FROM || `"Ayushman Puja" <${ADMIN_EMAIL}>`,
      to: recipients.join(', '),
      subject: `[Ayushman Puja] New Booking: ${booking.puja} - ${booking.fullName}`,
      html: wrapAyushmanEmail('New Puja Booking', `New Puja Booking: ${booking.puja}`, bodyHtml),
    });

    if (booking.email) {
      const customerHtml = `
        <div style="background:#FFF8EC;border:1px solid #EBD5B0;border-radius:14px;padding:18px 20px;font-size:16px;line-height:1.7;">
          <p style="margin:0 0 12px;">Namaste <strong>${escapeHtml(booking.fullName)}</strong>,</p>
          <p style="margin:0 0 12px;">Aapki booking enquiry mil gayi hai. Hamare Vedic Acharya jald hi aapse sampark karenge.</p>
          <p style="margin:0 0 6px;"><strong>Puja:</strong> ${escapeHtml(booking.puja)}</p>
          <p style="margin:0 0 6px;"><strong>Mobile:</strong> ${escapeHtml(booking.mobile)}</p>
          <p style="margin:0;"><strong>City / Location:</strong> ${escapeHtml(booking.city)}</p>
        </div>`;
      await sendMailWithTimeout(transporter, {
        from: process.env.SMTP_FROM || `"Ayushman Puja" <${ADMIN_EMAIL}>`,
        to: booking.email,
        subject: `Ayushman Puja — Booking Enquiry Received (${booking.puja})`,
        html: wrapAyushmanEmail('Booking Confirmation', 'Aapki Booking Enquiry Mil Gayi Hai', customerHtml),
      });
    }
  } catch (err) {
    console.error('Booking email error:', err.message);
  }
};

const sendContactNotification = async ({ name, email, phone, message }) => {
  try {
    const transporter = createTransporter();
    if (!transporter) {
      console.warn('Skipping contact email: SMTP not configured.');
      return;
    }
    const cleanPhone = phone ? phone.replace(/[^0-9]/g, '') : '';
    const bodyHtml = `
      <div style="background:#FFF8EC;border:1px solid #EBD5B0;border-radius:14px;padding:18px 20px;font-size:16px;line-height:1.7;margin-bottom:20px;">
        <p style="margin:0 0 10px;"><strong style="color:#8D6E63;">Name:</strong> <span style="color:#4A1C0C;font-weight:700;">${escapeHtml(name)}</span></p>
        <p style="margin:0 0 10px;"><strong style="color:#8D6E63;">Phone:</strong> <span style="color:#4A1C0C;font-weight:700;">${escapeHtml(phone)}</span></p>
        <p style="margin:0 0 10px;"><strong style="color:#8D6E63;">Email:</strong> <span style="color:#4A1C0C;">${escapeHtml(email)}</span></p>
        <p style="margin:0;"><strong style="color:#8D6E63;">Message:</strong><br/><span style="color:#4A1C0C;">${escapeHtml(message)}</span></p>
      </div>
      ${cleanPhone ? `<a href="tel:${cleanPhone}" style="display:inline-block;background:#E65100;color:#FFFFFF;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:15px;margin-right:10px;">Call Now</a><a href="https://wa.me/91${cleanPhone.slice(-10)}" style="display:inline-block;background:#25D366;color:#FFFFFF;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:15px;">WhatsApp</a>` : ''}`;

    await sendMailWithTimeout(transporter, {
      from: process.env.SMTP_FROM || `"Ayushman Puja" <${ADMIN_EMAIL}>`,
      to: ADMIN_EMAIL,
      replyTo: email,
      subject: `[Ayushman Puja] Contact Inquiry from ${name}`,
      html: wrapAyushmanEmail('Contact Inquiry', `Contact Inquiry from ${name}`, bodyHtml),
    });
  } catch (err) {
    console.error('Contact email error:', err.message);
  }
};

const sendBrahminNotification = async (brahmin) => {
  try {
    const transporter = createTransporter();
    if (!transporter) {
      console.warn('Skipping brahmin email: SMTP not configured.');
      return;
    }
    const idStr = String(brahmin._id);
    const exp = Date.now() + APPROVAL_TTL_MS;
    const approveToken = generateApprovalToken(idStr, 'approve', exp);
    const rejectToken = generateApprovalToken(idStr, 'reject', exp);
    const approveUrl = `${SITE_BASE_URL}/api/brahmins/action?id=${encodeURIComponent(idStr)}&decision=approve&exp=${exp}&token=${encodeURIComponent(approveToken)}`;
    const rejectUrl = `${SITE_BASE_URL}/api/brahmins/action?id=${encodeURIComponent(idStr)}&decision=reject&exp=${exp}&token=${encodeURIComponent(rejectToken)}`;

    const actionButtons = APPROVAL_SECRET
      ? `<div style="text-align:left;">
           <a href="${approveUrl}" style="display:inline-block;background:#16A34A;color:#FFFFFF;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:15px;margin-right:10px;margin-bottom:8px;">✓ Approve Pandit</a>
           <a href="${rejectUrl}" style="display:inline-block;background:#DC2626;color:#FFFFFF;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:15px;margin-bottom:8px;">✕ Reject Application</a>
         </div>
         <p style="font-size:13px;color:#8D6E63;margin-top:12px;">Approving will display this Acharya on the Ayushman Puja website and route their bookings to ${escapeHtml(brahmin.email)}.</p>`
      : `<p style="font-size:13px;color:#8D6E63;">Approve/Reject links disabled (JWT_SECRET not configured).</p>`;

    const bodyHtml = `
      <div style="background:#FFF8EC;border:1px solid #EBD5B0;border-radius:14px;padding:18px 20px;font-size:16px;line-height:1.7;margin-bottom:22px;">
        <p style="margin:0 0 8px;"><strong>Name:</strong> ${escapeHtml(brahmin.fullName)}</p>
        <p style="margin:0 0 8px;"><strong>Mobile:</strong> ${escapeHtml(brahmin.mobile)}</p>
        <p style="margin:0 0 8px;"><strong>Email:</strong> ${escapeHtml(brahmin.email)}</p>
        <p style="margin:0 0 8px;"><strong>City:</strong> ${escapeHtml(brahmin.city)}</p>
        <p style="margin:0 0 8px;"><strong>Experience:</strong> ${escapeHtml(brahmin.experience)}</p>
        <p style="margin:0 0 8px;"><strong>Specialization / Qualification:</strong> ${escapeHtml(brahmin.qualification)}</p>
        <p style="margin:0;"><strong>Languages:</strong> ${escapeHtml(brahmin.languages)}</p>
        ${brahmin.gotra ? `<p style="margin:8px 0 0;"><strong>Gotra:</strong> ${escapeHtml(brahmin.gotra)}</p>` : ''}
      </div>
      ${actionButtons}`;
    await sendMailWithTimeout(transporter, {
      from: process.env.SMTP_FROM || `"Ayushman Puja" <${ADMIN_EMAIL}>`,
      to: ADMIN_EMAIL,
      replyTo: brahmin.email,
      subject: `[Ayushman Puja] Approve / Reject Pandit: ${brahmin.fullName}`,
      html: wrapAyushmanEmail('Acharya Approval Request', `New Acharya Application: ${brahmin.fullName}`, bodyHtml),
    });
  } catch (err) {
    console.error('Brahmin email error:', err.message);
  }
};

// Admin Authentication Middleware (reads httpOnly cookie or Authorization Bearer fallback)
const verifyAdminToken = (req, res, next) => {
  if (!JWT_SECRET) {
    return res.status(503).json({ success: false, message: 'Server authentication not configured.' });
  }
  const cookieToken = req.cookies?.[COOKIE_NAME];
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  const token = cookieToken || bearerToken;

  if (!token) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Please log in.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Forbidden. Admin privileges required.' });
    }
    req.admin = decoded;
    return next();
  } catch {
    return res.status(403).json({ success: false, message: 'Invalid or expired session.' });
  }
};

// ================= ROUTES ================= //

// Admin Login (bcrypt + httpOnly cookie)
app.post('/api/admin/login', loginLimiter, async (req, res) => {
  if (!JWT_SECRET || !ADMIN_USER || !ADMIN_PASS_HASH) {
    return res.status(503).json({ success: false, message: 'Admin authentication is not configured on server.' });
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid credentials.' });
  }

  const { username, password } = parsed.data;
  const userOk = safeCompare(username, ADMIN_USER);
  const passOk = await bcrypt.compare(password, ADMIN_PASS_HASH);

  if (userOk && passOk) {
    const token = jwt.sign({ username, role: 'admin' }, JWT_SECRET, { expiresIn: '12h' });
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: 'lax',
      maxAge: 12 * 60 * 60 * 1000,
    });
    return res.json({
      success: true,
      message: 'Admin authentication successful',
      user: { username, role: 'admin' },
    });
  }

  return res.status(401).json({ success: false, message: 'Invalid username or password' });
});

app.get('/api/admin/me', verifyAdminToken, (req, res) => {
  res.json({ success: true, user: { username: req.admin.username, role: req.admin.role } });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: IS_PROD, sameSite: 'lax' });
  res.json({ success: true, message: 'Logged out successfully' });
});

// Contact Form Submission
app.post('/api/contact', formLimiter, async (req, res) => {
  try {
    const parsed = contactSchemaZod.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid contact input.' });
    }

    await sendContactNotification(parsed.data);

    return res.json({
      success: true,
      message: 'Inquiry received. Our Vedic coordinator will connect with you.',
    });
  } catch (err) {
    console.error('Contact endpoint error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to process inquiry.' });
  }
});

// Create New Booking Enquiry
app.post('/api/bookings', formLimiter, async (req, res) => {
  try {
    const parsed = bookingSchemaZod.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid booking input.' });
    }

    const input = parsed.data;
    if (IS_PROD && !isMongoConnected) {
      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable, please call us at +91 9589018011.',
      });
    }

    let savedBooking;
    if (isMongoConnected) {
      const newBooking = new BookingModel({ ...input, status: 'New' });
      savedBooking = await newBooking.save();
    } else {
      savedBooking = {
        _id: 'bk_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
        ...input,
        status: 'New',
        createdAt: new Date().toISOString(),
      };
      localStore.bookings.unshift(savedBooking);
      saveLocalStore();
    }

    let panditEmail = '';
    if (input.assignedPanditId) {
      if (isMongoConnected && mongoose.Types.ObjectId.isValid(input.assignedPanditId)) {
        const panditDoc = await BrahminModel.findOne({ _id: input.assignedPanditId, status: 'Approved' });
        if (panditDoc?.email) panditEmail = panditDoc.email;
      } else {
        const panditItem = localStore.brahmins.find(
          (b) => String(b._id) === String(input.assignedPanditId) && b.status === 'Approved'
        );
        if (panditItem?.email) panditEmail = panditItem.email;
      }
    }

    await sendBookingNotification(savedBooking, panditEmail);

    return res.status(201).json({
      success: true,
      message: 'Sacred Puja booking enquiry submitted successfully.',
      booking: savedBooking,
    });
  } catch (error) {
    console.error('Booking error:', error.message);
    return res.status(500).json({ success: false, message: 'Internal server error while processing booking.' });
  }
});

// Get All Bookings (Admin only)
app.get('/api/bookings', verifyAdminToken, async (req, res) => {
  try {
    const { search, status, puja } = req.query;
    let results = [];
    if (isMongoConnected) {
      const query = {};
      if (status && status !== 'All') query.status = String(status);
      if (puja && puja !== 'All') query.puja = String(puja);
      if (search) {
        const safeSearch = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.$or = [
          { fullName: { $regex: safeSearch, $options: 'i' } },
          { mobile: { $regex: safeSearch, $options: 'i' } },
          { email: { $regex: safeSearch, $options: 'i' } },
          { city: { $regex: safeSearch, $options: 'i' } },
        ];
      }
      results = await BookingModel.find(query).sort({ createdAt: -1 });
    } else {
      results = [...localStore.bookings];
      if (status && status !== 'All') results = results.filter((b) => b.status === status);
      if (puja && puja !== 'All') results = results.filter((b) => b.puja === puja);
      if (search) {
        const s = String(search).toLowerCase();
        results = results.filter((b) =>
          (b.fullName && b.fullName.toLowerCase().includes(s)) ||
          (b.mobile && b.mobile.toLowerCase().includes(s)) ||
          (b.email && b.email.toLowerCase().includes(s)) ||
          (b.city && b.city.toLowerCase().includes(s))
        );
      }
      results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return res.json({ success: true, count: results.length, bookings: results });
  } catch (error) {
    console.error('Fetch bookings error:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to fetch bookings.' });
  }
});

// Update Booking Status (Admin only)
app.patch('/api/bookings/:id/status', verifyAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['New', 'Contacted', 'Confirmed', 'Completed', 'Cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    let updated;
    if (isMongoConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }
      updated = await BookingModel.findByIdAndUpdate(id, { status }, { new: true });
    } else {
      const index = localStore.bookings.findIndex((b) => b._id === id);
      if (index !== -1) {
        localStore.bookings[index].status = status;
        saveLocalStore();
        updated = localStore.bookings[index];
      }
    }

    if (!updated) return res.status(404).json({ success: false, message: 'Booking not found' });
    return res.json({ success: true, message: `Status updated to ${status}`, booking: updated });
  } catch (error) {
    console.error('Update status error:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to update booking status.' });
  }
});

// Delete Booking (Admin only)
app.delete('/api/bookings/:id', verifyAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    if (isMongoConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }
      const deleted = await BookingModel.findByIdAndDelete(id);
      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }
    } else {
      const prevLen = localStore.bookings.length;
      localStore.bookings = localStore.bookings.filter((b) => b._id !== id);
      if (localStore.bookings.length === prevLen) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }
      saveLocalStore();
    }
    return res.json({ success: true, message: 'Booking enquiry deleted successfully' });
  } catch (error) {
    console.error('Delete error:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to delete booking' });
  }
});

// Brahmin Registration (with email notification to ADMIN_EMAIL)
app.post('/api/brahmins', formLimiter, async (req, res) => {
  try {
    const parsed = brahminSchemaZod.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid Brahmin registration data.' });
    }

    const input = parsed.data;
    if (IS_PROD && !isMongoConnected) {
      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable, please call us at +91 9589018011.',
      });
    }

    let savedBrahmin;
    if (isMongoConnected) {
      const newBrahmin = new BrahminModel({ ...input, status: 'Pending Verification' });
      savedBrahmin = await newBrahmin.save();
    } else {
      savedBrahmin = {
        _id: 'br_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex'),
        ...input,
        status: 'Pending Verification',
        createdAt: new Date().toISOString(),
      };
      localStore.brahmins.unshift(savedBrahmin);
      saveLocalStore();
    }

    await sendBrahminNotification(savedBrahmin);

    return res.status(201).json({
      success: true,
      message: 'Pranam Acharya ji! Your registration has been received. Our Vedic council will verify and reach out.',
      brahmin: savedBrahmin,
    });
  } catch (error) {
    console.error('Brahmin register error:', error.message);
    return res.status(500).json({ success: false, message: 'Error processing Brahmin application' });
  }
});

// Public Approved Brahmins List (strips phone/email for privacy)
app.get('/api/brahmins/public', async (req, res) => {
  try {
    let approved = [];
    if (isMongoConnected) {
      approved = await BrahminModel.find({ status: 'Approved' }).sort({ createdAt: -1 });
    } else {
      approved = localStore.brahmins.filter((b) => b.status === 'Approved');
    }
    const safeList = approved.map((b) => ({
      id: String(b._id),
      name: b.fullName,
      specialization: b.qualification,
      experience: b.experience,
      city: b.city,
      languages: b.languages,
      defaultPuja: '',
      isApprovedMember: true,
    }));
    return res.json({ success: true, brahmins: safeList });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load approved Acharyas.' });
  }
});

// Email Approve / Reject Confirmation Page (GET does NOT mutate state; prevents email scanner auto-trigger)
app.get('/api/brahmins/action', (req, res) => {
  if (!APPROVAL_SECRET) {
    return res.status(503).send('<h2>Approval feature is disabled (JWT_SECRET not configured).</h2>');
  }
  const { id, decision, exp, token } = req.query;
  if (!id || !decision || !exp || !token || !['approve', 'reject'].includes(String(decision))) {
    return res.status(400).send('<h2>Invalid approval link.</h2>');
  }
  if (!verifyApprovalToken(String(id), String(decision), String(exp), String(token))) {
    return res.status(403).send('<h2>Invalid or expired security token (links expire after 7 days).</h2>');
  }

  const isApprove = decision === 'approve';
  return res.send(`
    <!doctype html>
    <html>
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ayushman Puja — Confirm Action</title></head>
      <body style="font-family:Arial,sans-serif;background:#FFF8EC;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;">
        <div style="max-width:460px;width:100%;background:#FFFFFF;border:2px solid #EBD5B0;border-radius:18px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(74,28,12,0.1);">
          <h1 style="margin:0 0 12px;color:#4A1C0C;font-size:22px;">Confirm Acharya ${isApprove ? 'Approval' : 'Rejection'}</h1>
          <p style="color:#5D4037;font-size:15px;line-height:1.6;margin:0 0 24px;">
            Click the button below to confirm that you want to <strong>${isApprove ? 'Approve' : 'Reject'}</strong> this Acharya application.
          </p>
          <form method="POST" action="/api/brahmins/action">
            <input type="hidden" name="id" value="${escapeHtml(String(id))}" />
            <input type="hidden" name="decision" value="${escapeHtml(String(decision))}" />
            <input type="hidden" name="exp" value="${escapeHtml(String(exp))}" />
            <input type="hidden" name="token" value="${escapeHtml(String(token))}" />
            <button type="submit" style="background:${isApprove ? '#16A34A' : '#DC2626'};color:#FFFFFF;border:none;padding:13px 28px;border-radius:999px;font-weight:700;font-size:15px;cursor:pointer;">
              ${isApprove ? '✓ Confirm Approve' : '✕ Confirm Reject'}
            </button>
          </form>
        </div>
      </body>
    </html>`);
});

// One-Click Email Approve / Reject POST Handler (Signed HMAC Token with 7-day expiry)
app.post('/api/brahmins/action', async (req, res) => {
  if (!APPROVAL_SECRET) {
    return res.status(503).send('<h2>Approval feature is disabled (JWT_SECRET not configured).</h2>');
  }
  const { id, decision, exp, token } = req.body;
  if (!id || !decision || !exp || !token || !['approve', 'reject'].includes(String(decision))) {
    return res.status(400).send('<h2>Invalid approval request.</h2>');
  }
  if (!verifyApprovalToken(String(id), String(decision), String(exp), String(token))) {
    return res.status(403).send('<h2>Invalid or expired security token (links expire after 7 days).</h2>');
  }

  const newStatus = decision === 'approve' ? 'Approved' : 'Rejected';
  let foundName = '';

  try {
    if (isMongoConnected) {
      if (!mongoose.Types.ObjectId.isValid(String(id))) {
        return res.status(404).send('<h2>Acharya application not found.</h2>');
      }
      const updated = await BrahminModel.findByIdAndUpdate(
        String(id),
        { status: newStatus },
        { new: true }
      );
      if (updated) foundName = updated.fullName;
    } else {
      const idx = localStore.brahmins.findIndex((b) => String(b._id) === String(id));
      if (idx !== -1) {
        localStore.brahmins[idx].status = newStatus;
        foundName = localStore.brahmins[idx].fullName;
        saveLocalStore();
      }
    }

    if (!foundName) {
      return res.status(404).send('<h2>Acharya application not found.</h2>');
    }

    const isApproved = newStatus === 'Approved';
    return res.send(`
      <!doctype html>
      <html>
        <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ayushman Puja — ${newStatus}</title></head>
        <body style="font-family:Arial,sans-serif;background:#FFF8EC;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;">
          <div style="max-width:460px;width:100%;background:#FFFFFF;border:2px solid #EBD5B0;border-radius:18px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(74,28,12,0.1);">
            <div style="font-size:44px;margin-bottom:10px;">${isApproved ? '✅' : '❌'}</div>
            <h1 style="margin:0 0 10px;color:#4A1C0C;font-size:24px;">Acharya ${newStatus}!</h1>
            <p style="color:#5D4037;font-size:15px;line-height:1.6;margin:0 0 22px;">
              <strong>${escapeHtml(foundName)}</strong> has been marked as <strong>${newStatus}</strong>.
              ${isApproved ? 'They will now appear on the Ayushman Puja website and receive their booking emails.' : 'They will NOT be displayed on the website.'}
            </p>
            <a href="${SITE_BASE_URL}" style="display:inline-block;background:#E65100;color:#FFFFFF;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:700;font-size:14px;">Visit Ayushman Puja</a>
          </div>
        </body>
      </html>`);
  } catch (err) {
    console.error('Brahmin action error:', err.message);
    return res.status(500).send('<h2>Error updating Acharya status.</h2>');
  }
});

// Get Brahmin list (Admin only)
app.get('/api/brahmins', verifyAdminToken, async (req, res) => {
  try {
    let brahmins = [];
    if (isMongoConnected) {
      brahmins = await BrahminModel.find().sort({ createdAt: -1 });
    } else {
      brahmins = localStore.brahmins;
    }
    return res.json({ success: true, count: brahmins.length, brahmins });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load Brahmins' });
  }
});

// Dashboard Statistics (Admin only)
app.get('/api/stats', verifyAdminToken, async (req, res) => {
  try {
    const allBookings = isMongoConnected ? await BookingModel.find() : localStore.bookings;
    const allBrahmins = isMongoConnected ? await BrahminModel.find() : localStore.brahmins;

    return res.json({
      success: true,
      stats: {
        total: allBookings.length,
        newCount: allBookings.filter((b) => b.status === 'New').length,
        confirmedCount: allBookings.filter((b) => b.status === 'Confirmed').length,
        completedCount: allBookings.filter((b) => b.status === 'Completed').length,
        cancelledCount: allBookings.filter((b) => b.status === 'Cancelled').length,
        totalBrahmins: allBrahmins.length,
      },
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to retrieve stats' });
  }
});

// Reviews: Get published (approved) devotee reviews
app.get('/api/reviews', async (req, res) => {
  try {
    const reviews = isMongoConnected
      ? await ReviewModel.find({ approved: true }).sort({ createdAt: -1 }).limit(50)
      : [...(localStore.reviews || [])]
          .filter((r) => r.approved === true)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ success: true, reviews });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load reviews.' });
  }
});

// Reviews: Submit a new devotee review (saved with approved: false for moderation)
app.post('/api/reviews', formLimiter, async (req, res) => {
  try {
    const parsed = reviewSchemaZod.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid review input.' });
    }

    const input = parsed.data;
    if (IS_PROD && !isMongoConnected) {
      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable, please call us at +91 9589018011.',
      });
    }

    const formattedDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    let savedReview;

    if (isMongoConnected) {
      const doc = new ReviewModel({ ...input, date: formattedDate, approved: false });
      savedReview = await doc.save();
    } else {
      savedReview = {
        _id: 'rev_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex'),
        id: 'rev_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex'),
        ...input,
        date: formattedDate,
        approved: false,
        createdAt: new Date().toISOString(),
      };
      if (!Array.isArray(localStore.reviews)) localStore.reviews = [];
      localStore.reviews.unshift(savedReview);
      saveLocalStore();
    }

    return res.status(201).json({
      success: true,
      message: 'Review admin approval ke baad dikhega.',
      review: savedReview,
    });
  } catch (error) {
    console.error('Review submit error:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to submit review.' });
  }
});

// Reviews Moderation (Admin only)
app.get('/api/admin/reviews', verifyAdminToken, async (req, res) => {
  try {
    const reviews = isMongoConnected
      ? await ReviewModel.find().sort({ createdAt: -1 })
      : [...(localStore.reviews || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ success: true, count: reviews.length, reviews });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load reviews.' });
  }
});

app.patch('/api/reviews/:id/approve', verifyAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    let updated;
    if (isMongoConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: 'Review not found' });
      }
      updated = await ReviewModel.findByIdAndUpdate(id, { approved: true }, { new: true });
    } else {
      const idx = (localStore.reviews || []).findIndex((r) => String(r._id || r.id) === String(id));
      if (idx !== -1) {
        localStore.reviews[idx].approved = true;
        saveLocalStore();
        updated = localStore.reviews[idx];
      }
    }
    if (!updated) return res.status(404).json({ success: false, message: 'Review not found' });
    return res.json({ success: true, message: 'Review approved', review: updated });
  } catch (err) {
    console.error('Approve review error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to approve review' });
  }
});

app.delete('/api/reviews/:id', verifyAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    if (isMongoConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ success: false, message: 'Review not found' });
      }
      const deleted = await ReviewModel.findByIdAndDelete(id);
      if (!deleted) return res.status(404).json({ success: false, message: 'Review not found' });
    } else {
      const prevLen = (localStore.reviews || []).length;
      localStore.reviews = (localStore.reviews || []).filter((r) => String(r._id || r.id) !== String(id));
      if (localStore.reviews.length === prevLen) {
        return res.status(404).json({ success: false, message: 'Review not found' });
      }
      saveLocalStore();
    }
    return res.json({ success: true, message: 'Review deleted' });
  } catch (err) {
    console.error('Delete review error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to delete review' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Ayushman Puja API',
    mongoConnected: isMongoConnected,
    smtpConfigured: isSmtpConfigured,
    timestamp: new Date().toISOString(),
  });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🕉️ Ayushman Puja Server running securely on port ${PORT}`);
  });
}

export default app;
