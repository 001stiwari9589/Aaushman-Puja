# Ayushman Puja | Vedic Rituals & Pandit Booking Platform

A warm, accessible full-stack Vedic puja and Gurukul-trained Pandit booking platform serving **Jabalpur, Madhya Pradesh** and across India.

## Features
- **Warm Light Vedic Theme**: `#FFF8EC` page background, `#FBEBD0` alternate sections, `#FFFFFF` cards (`#EBD5B0` borders), `#4A1C0C` headings, `#E65100` saffron primary actions, and `#3B1208` maroon footer accents.
- **Responsive Mobile & Laptop UI**: Mobile-first layout with side-by-side Call/WhatsApp pills on mobile, fixed vibrating action buttons on desktop, full-screen scroll-locked mobile drawer, and horizontal carousels.
- **Bilingual Support**: Default English with instant persistent English/Hindi switching (including dynamic `<title>` and meta description updates).
- **18 Vedic Puja & Sanskar Services**: Compact service cards with WebP imagery (`<picture>` fallback), Hindi Vidhi details, `"Contact for price"`, Samagri details, and an `"Any Other Puja & Havan"` custom option.
- **Verified Pandits & Moderation**: 6 default Gurukul-trained Acharyas plus one-click signed HMAC email Approve/Reject workflow for new Brahmin applications (`/api/brahmins/action`).
- **Interactive Booking & Contact**: Zod-validated forms, multi-burst `canvas-confetti` celebration modal, separate admin + customer confirmation emails via Nodemailer, and direct `mailto:` / WhatsApp actions.
- **Moderated Devotee Reviews**: Public reviews (`/api/reviews`) show only admin-approved entries; new submissions save with `approved: false` until approved in `/admin`.
- **Hidden Admin Portal (`/admin`)**: Protected with `bcrypt` password hashing, `httpOnly` JWT cookies, `helmet`, `express-rate-limit`, `noindex, nofollow` robots tag, and a Reviews moderation tab.

## Setup

### 1. Local Environment
Copy `server/.env.example` to `server/.env` and fill in your own secrets:
- Generate a strong `JWT_SECRET`.
- Set `ADMIN_USER` and `ADMIN_PASS_HASH` (generate bcrypt hash via `node -e "import('bcryptjs').then(b=>console.log(b.default.hashSync('YOUR_PASSWORD', 12)))"`).
- For Gmail SMTP, generate a 16-character **Gmail App Password** (normal Gmail passwords will not work).

### 2. Run Backend & Frontend Locally
```bash
cd server && npm install && npm start
cd client && npm install && npm run dev
```

### 3. Production Build
```bash
cd client && npm run build
```

## Vercel Environment Variables
Add these in **Vercel Project → Settings → Environment Variables** before deploying:
- `MONGODB_URI` (MongoDB Atlas connection string — required in production)
- `JWT_SECRET` (strong 64+ character random secret; also powers HMAC approval tokens)
- `ADMIN_USER` (admin login username)
- `ADMIN_PASS_HASH` (`bcryptjs` hash of admin password)
- `ADMIN_EMAIL` (notification recipient email)
- `SMTP_HOST` (e.g. `smtp.gmail.com`)
- `SMTP_PORT` (`587`)
- `SMTP_USER` (SMTP sender email)
- `SMTP_PASS` (16-char Gmail App Password)
- `SMTP_FROM` (e.g. `"Ayushman Puja" <your_gmail@gmail.com>`)
- `CLIENT_ORIGIN` (comma-separated production URLs, e.g. `https://ayushman-puja.vercel.app`)
- `NODE_ENV=production`

## Deploy Checklist
1. Push latest changes to GitHub `main` and confirm Vercel build (`npm --prefix client run build`) succeeds.
2. Verify all 12 Vercel Environment Variables above are set for **Production** (and Redeploy after any edit).
3. Open `https://ayushman-puja.vercel.app/api/health` and confirm:
   - `"mongoConnected": true`
   - `"smtpConfigured": true`
4. Submit a test booking and verify both the Admin email and (if provided) Customer confirmation email arrive without exposing internal addresses.
5. Open `/admin`, log in, and confirm Bookings, Registered Brahmins, and Reviews moderation tabs load cleanly.
