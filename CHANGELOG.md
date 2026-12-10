# Changelog

All notable changes to the **Ayushman Puja** full-stack platform are documented below.

## [3.0.0] - 2026-12-06

### Server Security, Reliability & Moderation (`server/server.js`)
- Enabled `app.set('trust proxy', 1)` for accurate per-IP rate limiting behind Vercel.
- Added `ensureDb` middleware to await MongoDB connection on serverless cold starts (up to 5s) and return `503 Service temporarily unavailable, please call us` on `POST` routes in production if MongoDB is disconnected (no silent `/tmp` fallback in production).
- Separated booking emails: Admin (+ approved Pandit if assigned) receives the full booking alert without `cc`-ing the customer; customer receives a separate clean confirmation email when they provide an email address.
- Removed silent `jsonTransport` fallback; added startup + `/api/health` (`smtpConfigured`) status and 8s timeout on `sendMail`.
- Hardened `/api/brahmins/action`: `GET` now renders a confirmation `<form method="POST">` (preventing email scanner auto-approvals), HMAC tokens bind `id + decision + 7-day expiry`, and hard-coded fallback secret was removed (`JWT_SECRET` required).
- Added review moderation: `POST /api/reviews` saves `approved: false`, public `GET /api/reviews` returns only `approved: true`, and added admin routes (`GET /api/admin/reviews`, `PATCH /api/reviews/:id/approve`, `DELETE /api/reviews/:id`) plus Reviews tab in `AdminDashboard.jsx`.
- Added `mongoose.Types.ObjectId.isValid` 404 guards on ID routes and allowed `-` / `'` in `nameRegex`.

### SEO, Branding & Media Optimization
- Standardized brand name to **Ayushman Puja** across `index.html`, `faqs.js`, `BrahminModal.jsx`, `AdminDashboard.jsx`, `LanguageContext.jsx`, `server/.env.example`, and docs.
- Updated `client/index.html` with concise title/description, dynamic Hindi/English title & meta description switching in `LanguageContext.jsx`, `1200x630` `og-image.jpg`, `favicon-32.png`, `apple-touch-icon.png`, `site.webmanifest`, LocalBusiness `PostalAddress`, and dynamic `noindex, nofollow` on `/admin`.
- Removed duplicate videos (`hero-bg.mp4`, `puja-hero.mp4`) and unused components (`GoldenCursor.jsx`, `HowItWorks.jsx`, `WhyChooseUs.jsx`); compressed large JPGs and added WebP assets for `lakshmi-puja` and `any-other-puja`.
- Restored `sessionStorage` (`divine_vedic_visited`) skip check in `App.jsx` while keeping the `Preloader.jsx` 1.2s Chakra + blur-out animation intact.

## [2.1.0] - 2026-11-25

### Audio Removal & Floating Actions
- Completely removed the Web Audio Om drone toggle (`toggleSacredAudio`, `isAudioPlaying`, `audioContextRef`) from `App.jsx`, `Navbar.jsx`, and `Hero.jsx`.
- Replaced `MobileBottomBar` and `FloatingWhatsApp` with `FloatingActions.jsx`: fixed Call and WhatsApp buttons with `env(safe-area-inset-bottom)` support.

### Quick Booking Popup & Auto-Fill
- Added `BookingPopupContext.jsx` and `QuickBookingPopup.jsx` with automatic Puja preselection.

## [2.0.0] - 2026-11-25
- Applied warm light saffron/ivory theme, Philosopher + Poppins typography, WebP images, hidden `/admin` route, `helmet`, `express-rate-limit`, `zod`, `bcryptjs`, `httpOnly` JWT cookies, and `/api/reviews` integration.
