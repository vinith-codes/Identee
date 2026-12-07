# IDENTEE — Project Status & Phase 1 Progress

_Last updated: 8 Oct 2026 (after login, ordering and address work)_

IDENTEE is an AI-powered custom apparel e-commerce platform ("Your Style, Your Story, Your Identity"). Customers design their own T-shirts/hoodies/polos and order them; the admin team manages catalog, orders and fulfilment.

> **Status:** Phase 1 steps 1 (login) and 2 (ordering + addresses) are done and tested. Changes are **not committed to git yet** (working tree on `main`).

## At a glance — before vs now

| Area | Before | Now |
|---|---|---|
| Sign up / login | Email + password; separate Register page (email OTP only to verify signup); Forgot/Reset password pages | One **/login** page: email → 6-digit OTP → (new users: name) → logged in. No passwords. |
| Login security | OTP stored as plain text and printed to console; "temp" users with password `temp1234`; reset email linked to another company's site | OTP hashed, single use, 10-min expiry, attempt + resend limits, per-IP limit; old flows removed |
| Profile | Email (and password) could be changed without verification | Email read-only (verified identity); `lastLoginAt` recorded |
| Checkout prices | Sent by the browser and saved as-is | Computed on the server (price, GST, shipping, coupon) |
| Online payment | Order marked **paid** if the browser sent any payment id | Server verifies the payment with Razorpay, one order per payment, webhook backup, auto-refund if stock ran out |
| Order permissions | Any logged-in user could change status / mark paid / read others' orders | Admin-only changes, owner-only reading, delivery staff only on assigned orders, valid status transitions, new **Cancelled** status |
| Stock & coupons | Overselling possible; cart removal added stock; coupon expiry / per-user limits not enforced at payment | Atomic stock, cart bug fixed, coupons fully validated |
| Custom-design checkout | Crashed | Works (garment base price + art prices) |
| Categories | Free text in 3 places, test values on the live home page, images on one laptop | One admin-managed list, home tiles + category page with filters, images on Cloudinary |
| Image storage | Files on one developer laptop (`server/uploads`), full size, SVG allowed | All uploads on Cloudinary, auto-resized, old files deleted on replace, SVG blocked |
| Address entry | Only "required" + PIN/phone digit checks in the checkout form; city could be anything; Account form barely checked | Full validation (browser + server), **📍 Use my current location**, PIN → city/state autofill |
| Docs | Default Vite README only | This document |

---

## 1. Tech stack (as built)

| Layer | Technology |
|---|---|
| Frontend | React 19 + Vite, Redux Toolkit, Tailwind CSS, React Router 7, three.js (3D garment viewer) |
| Backend | Node.js + Express (ES modules) |
| Database | **MongoDB** (Mongoose 9) + GridFS. _Note: the original spec says MySQL — the team is staying on MongoDB._ |
| Payments | Razorpay (UPI, cards, wallets) + Cash on Delivery |
| Email | Nodemailer over Gmail SMTP |
| Shipping | FedEx services (used by delivery routes) |
| Media | Local `server/uploads/`, Cloudinary dependency present |

Run locally:

```bash
cd server && npm run dev      # nodemon, port from server/.env (PORT=3001)
cd frontend && npm run dev    # Vite on http://localhost:5173 (VITE_API_URL in frontend/.env.local)
```

---

## 2. What already existed before Phase 1

### Customer side
- Landing/Home page with video banners, offer and category banners, client logos
- Product browsing: all products, category pages, single product page, favourites, reviews
- Customizer: choose garment → choose colour → design editor (text, fonts, text effects, art library, own image upload, layers, undo, front/back/sleeve views, 3D T-shirt viewer)
- Cart, Buy Now, 3-step checkout (address → summary → payment), order success, My Orders
- Account page (profile, avatar, addresses)
- About Us, Contact Us

### Admin panel (`/admin`)
- Dashboard, orders, users, reviews, transactions, sellers
- Products (single + Excel bulk upload), art designs & categories (+ bulk upload)
- Garment types and garment colour photos
- Banners (offer, video, category), offers/coupons
- Shipping rules, billing invoices (PDF), subscription plans & subscribers
- Settings: general, profile, security, appearance, maintenance mode

### Spec items NOT yet built (from the Identee spec PDF)
AI design generation (text/image → design), AI background removal (package installed, not wired), AI upscaling, DPI/print-quality checks, save design as draft/template, 360° AI virtual try-on, re-order, print-operator production panel, DTF print-file export / production queue, refunds, support tickets, role-based access beyond `isAdmin`, SMS/WhatsApp notifications.

---

## 3. Phase plan

**Phase 1 (current):** make these four flows production-ready:
1. Login (email OTP) ✅ **done**
2. Product & category browsing — ✅ **categories done** (see section 6); search & product-page fixes still open
3. Customization — 🟡 Part A (print positions) done, Parts B–D next
4. Ordering (cart → checkout → payment → order) ✅ **done** (security fixes + address validation; test payment passed)

Later phases: production/operator panel, AI features, try-on, phone/WhatsApp, analytics, etc.

---

## 4. Phase 1 — Step 1: OTP Login (DONE)

### 4.0 How login worked before
- **Register page:** name + email + password → email OTP to verify → account created. Requesting an OTP created a placeholder user named "temp" with password `temp1234`.
- **Login page:** email + password.
- **Forgot / Reset password pages:** OTP by email; the email linked to `viyavarfashions.com` (copied from another project).
- OTPs were stored in plain text on the user record and printed to the server console; no limits on attempts or resends.

### 4.1 What changed for users
- One page at **`/login`**: enter email → receive 6-digit code → enter code.
  - **Existing user** → logged straight in.
  - **New user** → asked for their name once → account created.
- **No passwords anymore.** `/register`, `/forgot-password`, `/reset-password` now redirect to `/login`.
- After login, users go back to the page they came from (e.g. checkout). Admins go to `/admin/dashboard`.
- Account page: email is shown **read-only** (it is the verified login identity).

### 4.2 API

| Method | Endpoint | Body | Result |
|---|---|---|---|
| POST | `/api/users/otp/request` | `{ identifier }` | Sends code. `{ message, channel, resendAfter }` |
| POST | `/api/users/otp/verify` | `{ identifier, otp }` | Existing user → user object + `token`. New user → `{ needsProfile: true, signupToken }` |
| POST | `/api/users/otp/complete` | `{ signupToken, name }` | Creates account → user object + `token` |

**Removed endpoints:** `POST /api/users` (register), `/login`, `/sendOtp`, `/verifyOtp`, `/forgotPassword`, `/resetPassword`.

### 4.3 Security rules
- Code: 6 digits, cryptographically random, valid **10 minutes**, **single use**, stored only as an HMAC hash (never plain text).
- Max **5 wrong attempts** per code, then a new code is required.
- Resend allowed after **30 s**; max **5 codes per 15 min** per email.
- Max **30 OTP requests per 15 min per IP** (in-memory limiter).
- Requesting a code never creates a user (pending codes live in a separate `otpchallenges` collection that auto-deletes after ~30 min).
- `signupToken` is a 15-minute JWT that only works for `/otp/complete`; it cannot access any other API.

### 4.4 What is saved in the database
- **`users` collection** — new users: `name`, `email` (lower-case), `isEmailVerified: true`, `lastLoginAt`, empty `addresses`, role flags false. No password.
- **Returning users** — `lastLoginAt` updated on every login; `isEmailVerified` set to true.
- Profile details (last name, gender, DOB, avatar, addresses) are saved later from the Account page.
- The login **token** is stored in the browser (`localStorage.userInfo`), valid 30 days. Logout removes it.
- Legacy half-finished "temp" users from the old signup flow are asked for their name on login and their old `temp1234` password is discarded.

### 4.5 Other fixes made along the way
| Problem found | Fix |
|---|---|
| Users could change their email from the profile API without verifying it (account-takeover risk) | Email/phone can no longer be changed via `PUT /api/users/profile`; password field ignored |
| Old signup created "temp" users with known password `temp1234` | Old flow removed; migration script cleans them up |
| Password-reset email linked to another company's site (viyavarfashions.com) with the OTP in the URL | Old reset flow removed; new branded IDENTEE email |
| OTP printed to server console and stored in plain text | Hashed; console only for dev mode without SMTP |
| Auth middleware logged every user's JWT; deleted users' tokens still worked | Log removed; token rejected if user no longer exists |
| Order emails would crash order placement for users without an email | `sendEmail` skips when there is no address |

### 4.6 Phone (mobile) OTP — built but switched OFF
Phone login is fully implemented and tested but disabled until an SMS provider is approved (Indian SMS requires DLT registration; no provider is free long-term).

To enable later:
```
# server/.env
PHONE_LOGIN_ENABLED=true
SMS_PROVIDER=msg91
MSG91_AUTH_KEY=...
MSG91_OTP_TEMPLATE_ID=...      # DLT-approved template with variable "otp"

# frontend/.env.local
VITE_PHONE_LOGIN=true
```
`SMS_PROVIDER=console` (default) prints codes to the server console in development only. The MSG91 integration is written but untested until an account exists.

### 4.7 Files

**New**
- `server/models/otpChallengeModel.js` — pending codes + rate-limit counters
- `server/utils/otp.js` — normalise email/phone, generate/hash/compare codes, limits
- `server/services/otpSender.js` — email sender + pluggable SMS providers
- `server/middleware/rateLimit.js` — per-IP limiter
- `server/scripts/migrateUserAuthIndexes.js` — one-off DB migration

**Changed**
- `server/controllers/userControler.js` — new OTP handlers; old register/login/reset removed; profile update hardened
- `server/routes/userRoutes.js`, `server/models/userModel.js` (email optional+sparse, `phone`, `isPhoneVerified`, `lastLoginAt`, password optional)
- `server/middleware/authMiddleware.js`, `server/utils/sendEmail.js`, `server/server.js` (`TRUST_PROXY`)
- `frontend/src/pages/LoginPage.jsx` (rewritten), `App.jsx`, `components/Navbar.jsx`, `pages/Account.jsx`, `services/authService.js`, `redux/slices/authSlice.js`

**Deleted**
- `frontend/src/pages/RegisterPage.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`
- `server/utils/registerEmailOtp.js`, `server/utils/resetEmailOtp.js`

### 4.8 Configuration

| Variable | Where | Purpose |
|---|---|---|
| `EMAIL_USER`, `EMAIL_PASS` | server/.env | Gmail account + app password used to send codes |
| `JWT_SECRET` | server/.env | Signs login tokens and hashes OTPs |
| `TRUST_PROXY=1` | server/.env | **Set in production behind nginx**, otherwise all visitors share one IP for rate limiting |
| `PHONE_LOGIN_ENABLED`, `SMS_PROVIDER`, `MSG91_*` | server/.env | Phone login (off) |
| `VITE_PHONE_LOGIN` | frontend/.env.local | Show phone option on login page (off) |

### 4.9 Deployment checklist for this step
1. Dry run the migration, then apply it:
   ```bash
   cd server && node scripts/migrateUserAuthIndexes.js
   cd server && node scripts/migrateUserAuthIndexes.js --apply --delete-temp
   ```
   (Lower-cases emails, replaces the old email index with a sparse one, creates the phone index, deletes "temp" users with no orders.)
2. Set `TRUST_PROXY=1` on the server.
3. ~~Remove the Razorpay debug `console.log` lines~~ — done in Step 2.

### 4.10 Testing done
- 18 automated API checks against a throwaway local MongoDB: new email/phone signup, returning user, mixed-case email, wrong code, lockout after 5 attempts, single-use code, resend cooldown, signup token can't access API, profile can't change email, old endpoints return 404, migration on simulated old data.
- Manual browser test of the full flow; manual test by the team with a real Gmail address ✅.

### 4.11 Known issues / to do
- **Emails land in spam (Gmail) or are blocked (college/company mail servers).** Cause: sent from a personal Gmail account with no domain authentication. **Fix before launch:** send from a domain address (e.g. `no-reply@identee.in`) via Brevo (300/day free) or Resend (3,000/month free) with SPF + DKIM DNS records. Needs: a domain with DNS access + a Brevo/Resend account.
- Users without an email (future phone users) get no order emails until an "add & verify email" option is added to the Account page.
- Admin **Settings → Security** "change password" form is now obsolete and should be removed.
- Rate limiter is in-memory — fine for one server; needs Redis if the API is scaled to multiple instances.

---

## 5. Phase 1 — Step 2: Ordering security (DONE)

### 5.1 What was wrong (before)
| Severity | Problem |
|---|---|
| Critical | Any logged-in user could create a **paid** order without paying — the server trusted any `paymentResult.id` from the browser. |
| Critical | Order items, prices, tax, shipping, total and coupon were **saved exactly as the browser sent them**. |
| Critical | Any logged-in user could change any order's status, mark any order paid, assign delivery, generate invoices, and read anyone's order (name, address, email). |
| High | Customized T-shirts couldn't be checked out (missing imports crashed the price calculation) and the order had no link to the design. |
| High | One payment could be replayed into many orders; a failed order after payment left money taken with no order. Webhook was never mounted. |
| High | Stock: checked after the order was saved, not atomic (overselling); removing a cart item **added** stock that was never taken. |
| Medium | Coupons: expiry/start date, per-user reuse and "0 = unlimited" not enforced at payment; coupon code used as a raw regex. |
| Medium | Razorpay secret key printed to the server log; error responses leaked stack traces; broken Stripe route. |

### 5.2 How checkout works now
All amounts are computed on the server (`server/services/checkoutService.js`). The browser only says **what** is bought and **where** to ship.

```
Request body (all checkout endpoints):
{ shippingAddress, couponCode,
  buyNow?: { productId, items: [{ size, qty }] }      // Buy Now product
         | { customizationId, qty, size } }          // custom design
  (no buyNow = the user's cart)
```

| Method | Endpoint | What it does |
|---|---|---|
| POST | `/api/orders/quote` | Price preview (subtotal, CGST/SGST 2.5% each, shipping by state, coupon, total). No side effects. |
| POST | `/api/orders` | **Cash on Delivery** — prices on server, takes stock, creates order (`CREATED`, unpaid). Rejects any non-COD payment method. |
| POST | `/api/orders/razorpay` | **Online** — prices on server, checks stock, creates the Razorpay order and stores a `PendingCheckout` snapshot (items + prices). |
| POST | `/api/orders/razorpay/verify` | Checks the signature, then **asks Razorpay** that the payment exists, belongs to this order, is the right amount and is captured (captures it if only authorized). Then creates the order (`CONFIRMED`, paid). |
| POST | `/api/orders/razorpay/webhook` | Same completion if the browser closes after paying. Needs `RAZORPAY_WEBHOOK_SECRET`. |

Guarantees:
- **One order per payment** — unique index on `Order.razorpayOrderId`; verify and webhook can both run safely.
- **Stock is taken atomically** at order time, for all items or none. If an item sells out while the customer is paying, the **payment is refunded automatically** and the customer sees why.
- **Coupons** re-validated at payment: active dates, total usage limit (0 = unlimited), one use per user; `usedCount`/`usedBy` updated when the order is placed.
- Cart is emptied (server + screen) only after a cart order succeeds.

### 5.3 Who can do what
| Action | Allowed |
|---|---|
| Read an order | Owner, any admin, or the assigned delivery person (others get 404) |
| Change status, mark paid, mark delivered, assign delivery, generate invoice | Admin only |
| Accept / reject / complete / return a delivery | Only the delivery person **assigned** to that order |
| Assign delivery | Only to users flagged as delivery persons, and only before the order ships |

### 5.4 Order status rules
`CREATED → CONFIRMED → PACKED → OUT_FOR_DELIVERY → DELIVERED` (forward jumps allowed, never backwards)
- `DELIVERED → RETURN_APPROVED → RETURN_COMPLETED`
- **New: `CANCELLED`** from CREATED / CONFIRMED / PACKED — puts the stock back. For an order paid online the admin sees a reminder to refund it from the Razorpay dashboard (automatic refunds on cancel are a later step).
- COD orders are marked paid automatically when delivered.

### 5.5 Files
**New:** `server/services/checkoutService.js` (pricing, coupon, stock), `server/services/orderPlacement.js` (creates orders once), `server/models/pendingCheckoutModel.js`
**Changed:** `server/controllers/orderControler.js`, `server/routes/orderRoutes.js`, `server/models/orderModel.js` (custom-design items, `CANCELLED`, `cancelledAt`, unique `razorpayOrderId`), `server/middleware/authMiddleware.js` (`admin`), `server/middleware/errorMiddleware.js`, `server/server.js` (webhook with raw body, debug logs removed), `server/controllers/productControler.js` (cart stock bugs), `server/utils/sendEmail.js` (custom items in order email); frontend `components/checkout/PaymentStep.jsx`, `CheckoutFlow.jsx`, `services/checkoutService.js`, `pages/admin/AdminOrdersPage.jsx` (Cancelled status)
**Removed:** Stripe payment route (was broken).

### 5.6 Testing done
- 32 automated API checks on a throwaway local MongoDB with Razorpay **test** keys: server pricing, tampered client prices ignored, expired/reused/regex coupons, negative qty, custom-design pricing, COD order + stock + coupon + cart, oversell rejected with no partial stock change, all access-control rules, invalid status changes, cancel returns stock, Razorpay order amount from server, forged signature, someone else's checkout, signature-valid-but-unpaid, bad webhook signature.
- Browser: Buy Now → address → summary → payment showed the server total and opened Razorpay test checkout.
- **Team test (8 Oct 2026) ✅:** real test-mode payment via **Netbanking → Success** → order `VF-2026-0021` saved as CONFIRMED / paid / payment captured, amount matched, exactly one order for the payment.

### 5.7 Before go-live
1. ~~Do a test payment~~ ✅ done. Note: Razorpay checkout no longer offers "pay with UPI ID" (UPI collect was discontinued) — in test mode use **Netbanking → any bank → Success**, or a test card from Razorpay's docs.
2. Razorpay Dashboard → Webhooks → add `https://<api-domain>/api/orders/razorpay/webhook` with events `payment.captured` and `order.paid`; put its secret in `RAZORPAY_WEBHOOK_SECRET`.
3. Switch to live keys (`rzp_live_…`) only on the production server.

### 5.8 Known gaps (later)
- Cancelling a paid order doesn't refund automatically yet (manual from Razorpay dashboard).
- Sellers (`isSeller`) can still see the full admin order list — decide what sellers should see.
- Order number prefix is still `VF-` (left over from another project) — change to an IDENTEE prefix if wanted.
- Custom-design orders still lack a print-ready file and a garment size picker → Customization step.

### 5.9 Address validation & autofill (added)
- **Before:** checkout form only checked required fields, 6-digit PIN and 10-digit phone (any digits); city accepted anything (a test order was saved with city `" a,.v ,.fv"`); the Account form only required city/state/PIN; the server only checked the state.
- **Rules** (checkout, Account page and server): door no. required; street 3–100 chars; city letters only; state must be one we ship to; PIN = 6 digits not starting with 0; phone = 10-digit Indian mobile (starts 6–9). PIN/phone inputs accept digits only.
- **📍 Use my current location** button (checkout + Account): browser GPS → OpenStreetMap Nominatim reverse lookup → fills street, landmark, city, state, PIN. The user still checks it and adds the door number. Needs HTTPS in production (browsers block location on plain HTTP, except localhost).
- **PIN autofill**: typing a 6-digit PIN fills city + state via the free India Post API (`api.postalpincode.in`) and shows "Chennai, Tamil Nadu" or "We don't deliver to … yet".
- **Server** rejects invalid addresses at checkout (`Shipping address: … Please update the address.`) and when saving new/edited addresses on the profile. Old saved addresses aren't re-validated on profile save (so they don't block other edits) but can't be used at checkout until fixed.
- Files: `frontend/src/utils/address.js`, `frontend/src/utils/usePincodeAutofill.js`, `frontend/src/components/AddressAutofill.jsx`, `components/checkout/AddressStep.jsx`, `pages/Account.jsx`, `server/utils/address.js`, `server/services/checkoutService.js`, `server/controllers/userControler.js`.
- Note: Nominatim is free but limited to ~1 request/second and asks for fair use; if traffic grows, switch to a paid geocoder (Google Maps / MapmyIndia) — only `addressFromCurrentLocation()` needs to change.

---

## 6. Phase 1 — Step 3: Categories (DONE — needs live data step)

### 6.1 Before
- "Category" was free text in three unrelated places: product `garmentStyle`, Category Banner name, Garment Type `category`. Typos and test values (`re`, `pants`, `Blacers`, duplicate `tshirt`) showed on the live home page.
- Home showed one uneven "bento" banner per garment style; navbar loaded **every product** to build its menu; the category page flashed the previous category while loading and showed each colour as a separate product; no search/filter/sort/pagination.
- Category banner images were stored on one developer's disk (`server/uploads`, not in git) — missing on every other machine.
- Garment-type admin endpoints had **no login check** (anyone could create/delete them).

### 6.2 Now
- **One `Category` list managed in Admin → Categories** (replaces "Category Banner" in the sidebar): name, web address (`/category/t-shirts`), description, **styles**, tile image (4:5), optional banner image (16:5), display order (▲▼), **Visible / Customizable / Coming soon** switches.
- **How products join a category:** a product belongs to the category whose *styles* include its Garment Style (case-insensitive). Customizer garment types match the same way. Adding a style instantly brings matching products in — no product edits needed.
- **Launch categories:** T-Shirts (Round Neck, V-Neck, Oversized, Full Sleeve) · Polos (Polo, Full Sleeve Polo) · Hoodies (Hoodie, Zip Hoodie) · Sweatshirts (Sweatshirt) · Kids' Wear (Kids T-Shirt, Kids Hoodie — shop only).
- **Home page:** category tiles (5 across desktop, 3 tablet, 2 phone) with **Design your own** (customizable categories) and **Shop**; branded garment-outline placeholder when no photo; "Coming soon" tiles greyed out.
- **Category page:** header with banner, description and "Design your own"; **style chips**; **size filter** (in stock only); **sort** (newest, popular, price ↑/↓); one card per product with colour count; OUT OF STOCK / % OFF badges; **Load more**; empty and error states; old links like `/category/Round%20Neck` redirect to `/category/t-shirts?style=Round Neck`.
- **Navbar Products menu** and the **customizer's Choose a product page** (with category chips) are built from the same list.
- **Admin product form:** Category and Garment Style dropdowns come from the categories (grouped).
- **Images on Cloudinary** (account `vy728xfe`): uploaded via the admin page, auto-resized and served as WebP; JPG/PNG/WebP only (SVG blocked), max 5 MB; replaced/removed images are deleted from Cloudinary.
- Garment-type create/edit/delete now **require an admin login**.

### 6.3 API
| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/categories` | Public — active categories in order, with product counts |
| GET | `/api/categories/:slug` | Public — one category (also resolves an old style name) |
| GET | `/api/categories/:slug/products?style=&size=&sort=&page=&limit=` | Public |
| GET | `/api/categories/:slug/garments` | Public — garment types for "Design your own" |
| GET | `/api/categories/admin/all` | Admin |
| POST / PUT / DELETE | `/api/categories`, `/api/categories/:id` (multipart: `image`, `bannerImage`) | Admin |
| PUT | `/api/categories/reorder` `{ ids }` | Admin |

### 6.4 Files
**New:** `server/models/categoryModel.js`, `server/controllers/categoryController.js`, `server/routes/categoryRoutes.js`, `server/middleware/imageUpload.js`, `server/utils/imageStorage.js`, `server/scripts/migrateCategories.js`; frontend `components/CategoryTile.jsx`, `pages/admin/CategoriesPage.jsx`, `redux/slices/categorySlice.js`, `services/categoryService.js`, `utils/imageUrl.js`
**Changed:** `server/server.js`, `server/routes/garmentTypeRoutes.js`; frontend `pages/Home.jsx`, `pages/CategoryProductsPage.jsx` (rewritten), `pages/ChooseProductPage.jsx`, `components/Navbar.jsx`, `components/AdminSidebar.jsx`, `App.jsx`, `redux/store.js`, `pages/admin/ProductUploadPage.jsx`, `services/garmentTypeService.js`
**Config:** `CLOUDINARY_NAME`, `CLOUDINARY_APIKEY`, `CLOUDINARY_SECRETKEY` in `server/.env` (IDENTEE's own account). Without them images fall back to `server/uploads/` (dev only).

### 6.5 Testing done
- 34 automated API checks on a throwaway DB incl. a real Cloudinary upload + delete: admin-only changes, SVG rejected, slugs, duplicate names, ordering, hidden categories, product grouping by colour, messy style text, style/size filters, sorting, pagination, no leakage of other styles, old-URL redirect, customizer garments, garment-type auth.
- Browser: home tiles, category page (redirect, chips, badges), admin Categories list + edit form.

### 6.6 To go live
1. Run on the real database (dry run first — already reviewed: 6 Round Neck → T-Shirts, 2 Polo → Polos, 2 Sweatshirt → Sweatshirts; Blacers/Jump Suits not shown):
   ```bash
   cd server && node scripts/migrateCategories.js --apply
   ```
2. Upload a tile photo per category in **Admin → Categories**.
3. ~~Product photos still in `server/uploads`~~ — all uploads now go to Cloudinary (section 6b); old files still need migrating.

---

## 6b. All uploads moved to Cloudinary (DONE — old files need migrating)

### Before
Every upload (products, garment photos, art, banners, videos, profile pictures, review photos, customer designs, logos) was written to `server/uploads/` on whichever computer ran the backend. That folder is not in git, so images were missing on every other machine and would be lost on redeploy. Images were served at full size; SVG uploads were accepted (can carry scripts); old files were often left behind.

### Now
- **One upload pipeline** (`server/multer/multer.js`): files are held in memory, stored by `server/utils/imageStorage.js` and the **Cloudinary URL** is saved in MongoDB. Same middleware names as before, so routes didn't change. Without Cloudinary keys it falls back to `server/uploads/` (dev only).
- **Cloudinary folders** (account `vy728xfe`, all under `identee/`): `products`, `size-charts`, `garments`, `art-categories`, `art-designs`, `banners/images`, `banners/videos`, `categories`, `profiles`, `reviews`, `designs`, `settings`.
- **Types:** JPG, PNG, WebP, AVIF, MP4/WebM/MOV videos, PDF size charts (stored as raw files). **SVG blocked.** Limits: images 10 MB (Cloudinary free plan), videos 100 MB.
- **Clean-up:** replacing or deleting a profile picture, banner, video, garment photo, art category/design or category image also **deletes the old file from Cloudinary**.
- **Bulk ZIP uploads** (products, art designs) upload each image to Cloudinary too.
- **Frontend:** all 24 places that built image addresses now use `utils/imageUrl.js`, which serves Cloudinary images resized + WebP and still understands old `uploads/...` paths. Review photos now display correctly (they used a broken relative path before).
- Removed the separate local-disk upload setups in the art, garment-photo and customizer routes (`middleware/uploadMiddleware.js` deleted).

### Existing files (migration)
`server/scripts/migrateUploadsToCloudinary.js` scans every collection for old `uploads/...` paths, uploads the file if it exists on this machine and swaps in the Cloudinary URL (dry run by default, `--apply` to do it; local files are never deleted).
Dry run on the real database (8 Oct): **154 references, only 2 files exist on this machine** — the rest (products 39, garments 44, banners 11, designs 9, art 7, profiles 3, settings 2, review 1, video 1) are on a teammate's computer.
To finish: copy the teammate's `server/uploads/` folder into `server/uploads/` here, then:
```bash
cd server && node scripts/migrateUploadsToCloudinary.js          # check "Missing here" is 0
cd server && node scripts/migrateUploadsToCloudinary.js --apply
```
Anything still missing must be re-uploaded in the admin panel.

### Testing done
12 end-to-end checks on a throwaway DB with real Cloudinary uploads: customer design, SVG rejected, art category (upload + delete removes file), garment photo (upload, replace deletes old, delete colour deletes photos), profile picture (upload, replace, remove), settings logo, nothing written to `server/uploads`. Test files were removed from Cloudinary afterwards. Frontend builds; lint has fewer problems than before.

---

## 6c. Customizer — Part A: real print positions (DONE on branch `feature-customizer-part-a`)

### Before
Element positions were % of the whole editor canvas; one hard-coded dashed box (same on every side) that constrained nothing; the admin's print area (Garment Photos) was never used; no real-world size anywhere; Google fonts in the font list were never loaded; "arc" text was a fake skew and the effect was dropped on save; design save / image upload needed no login; a refresh lost the design.

### Now
- **Print positions from the product spec** (`server/data/printPositions.js`, see `docs/PRODUCT_SPEC.md`): Centre Front, Left Chest, Right Chest (front) · Full Back · Left/Right Sleeve — with real cm sizes per size range (XS–S / M–XL / 2XL–3XL). Served at `GET /api/customizations/print-positions`.
- **Editor:** a "PRINT POSITION" chip row per side (e.g. *Centre Front · 28 × 32 cm*) + size-range selector; dashed box for each position, the active one labelled; new text/images go into the active position; elements are dragged/resized **inside their box**; EDIT panel can move an element to another position on the same side.
- **Where the boxes sit:** the main box per side (Centre Front, Full Back, sleeves) uses the admin's print area from **Admin → Garment Photos** when set (else a default), kept to the real cm proportions; chest boxes are placed and sized from the same cm scale (`frontend/src/utils/printLayout.js`). The garment photo now fills the 4:5 stage exactly like the admin page, so both line up.
- **Layout v2 saved designs:** each element stores its `position`, and x/y/width/height/fontSize as % of that print box — size-independent, so print files (Part D) can render any garment size from the same design. Older saves are `layoutVersion: 1`.
- **Text:** fonts load from Google Fonts; **Arc Up / Arc Down** drawn with real curved SVG text; effect and note are saved.
- **Security:** saving a design and uploading artwork require login (the editor sends you to login and brings you back); server validates positions, image sources (only IDENTEE Cloudinary / uploads), colours and sizes; only the owner or an admin can open a saved design.
- **Autosave:** the design is kept on the device per garment + colour, so a refresh or the login detour never loses it.
- Removed the unused, broken inch-based print-zone utils.

### Testing
15 server checks on a throwaway DB (positions + cm sizes, login required, layout v2 saved with effect, unknown position / external image / unknown garment rejected, side forced from position, owner/admin-only access, checkout pricing still works, someone else's design can't be bought). Browser: chips + size selector, fonts render, curved text added inside the Centre Front box, autosave.

### Still to do (next parts)
- **Admin calibration:** check each garment's print boxes on real blank photos (Admin → Garment Photos print area). The current test photos (tshirt/white) are not blank garments.
- **Part B:** touch/mobile, rotate handle, server drafts + reopen by link. **Part C:** size × quantity picker, cart. **Part D:** 300-DPI print files + mockup, admin download.

---

## 6d. Admin redesign — Part 1: new menu + Home (DONE on branch `feature-admin-redesign`)

**Before:** a 30-link sidebar in 7 technical groups ("Catalogue", "Commerce", "Logistics"…), 3 of them broken (Banners, Enquiries, Delivery), and a dashboard of charts with no guidance on what to do next.

**Now (as in the admin prototype):**

| Piece | What it does | Where |
|---|---|---|
| Menu | 8 plain sections — Home, Orders, Customizable, Ready-made, Design library, Storefront, Customers, Settings. Clicking a section opens its pages; the open section follows the page. Red badge = new orders. Folds to icons on small screens. Broken links removed; old URLs still work. | `frontend/src/utils/adminMenu.js`, `components/AdminSidebar.jsx` |
| Top bar | "Section › Page" so you always know where you are, ← Back, View website | `components/AdminTopbar.jsx` |
| Home | Greeting; **Set up your store** checklist (store details, Oversized Tee colours/photos/price, shipping rates, payments live/test, ready-made product — optional); **Needs your attention** (new orders to confirm, custom designs to print, reviews to approve, low stock ≤ 3); **Today** numbers; quick actions. The checklist card hides itself when all required steps are done. | `pages/admin/AdminHome.jsx` |
| Server | `GET /api/admin/home` (admin only) works all of this out from real data; `GET /api/admin/badges` for the menu badge. Payment step only reports test/live mode — never the key. | `server/controllers/adminHomeController.js`, `server/routes/adminRoutes.js` |
| Old dashboard | Kept at `/admin/reports` ("See sales report" on Home). | `App.jsx` |

**Next:** Oversized Tee setup wizard (fabrics, sizes, colours, photos, 15-area print gallery) to replace "Garment Types" + "Garment Photos" under Customizable.

## 6e. Admin redesign — Part 2: garment set-up wizard (DONE on branch `feature-garment-wizard`)

**Before:** setting up a customizable garment meant two separate pages (Garment Types for name/price/colours, Garment Photos for photos + one draggable box per colour per view), and the customizer always offered the same 6 print positions for every garment. The garment-photo upload/edit/delete endpoints had **no login check**.

**Now (as in the admin prototype):** Admin → **Customizable** lists every garment (Live / Draft, colours, photos, price) with **+ Add garment** (new ones start as drafts). Each garment opens a 6-step wizard at `/admin/customizable/<key>?step=N`:

| Step | What the admin does | Saved to |
|---|---|---|
| 1 Basics | Name, fit (oversized/regular), fabrics (240 GSM Cotton, French Terry — from the product sheet), starting price, which store category it appears in, description | `garmenttypes` (new fields: `fit`, `fabrics`, `description`) |
| 2 Sizes | Turn XS–3XL on/off; size chart (inches) pre-filled from the product sheet, editable | `sizes`, `sizeChart` |
| 3 Colours | The 12 product-sheet colours in one click, or add your own | `colors` |
| 4 Photos | Grid colour × front/back/left/right; click a box to upload/replace (saves straight to Cloudinary) | `garmentcolorimages` |
| 5 Print areas | All **15** areas from the print guide, grouped by side. Click one to see it on the photo; give it a size (cm, M–XL; XS–S −4, 2XL–3XL +4) and turn it on. Drag the blue print zone (or its corner) to line it up — saved for every colour at once | `printAreas` (+ `printArea` on each colour doc) |
| 6 Publish | Checklist with Edit links; Publish is blocked until fabrics, price, size chart, colours, all photos and ≥1 area are done; Unpublish hides it again | `isActive` |

**Customer side:** `GET /api/customizations/print-positions?garment=<key>` now returns that garment's offered areas, and the customizer shows only those (e.g. a Full Front chip appears once offered). Saving a design rejects areas the garment doesn't offer. Positions of the 9 new areas are estimates (`place` in `server/data/printPositions.js`) until the print team sends start distances.

**Security fix:** `/api/garment-images` upload, print-area and delete now require an admin login.

**Files:** `server/data/printPositions.js` (15-area catalog), `models/garmentTypeModel.js`, `controllers/garmentTypeController.js` (`updateGarmentType`, `adminGetGarmentTypes`, `adminGetGarmentType`), `controllers/garmentColorImageController.js` (`updatePrintAreaAllColours`), `controllers/customizationController.js`; frontend `pages/admin/CustomizableListPage.jsx`, `pages/admin/GarmentSetupWizard.jsx`, `pages/admin/garmentSetup/*`, `utils/productSheet.js`, `utils/printLayout.js`.

**Tested** on a local copy of the data (ports 5099/5174): every step saved, Full Front offered → appears in the customizer, zone drag saved for 12 colours, unauthenticated writes → 401, drafts hidden from the public list.

## 6f. Size-accurate print boxes (DONE on branch `feature-size-accurate-prints`)

**Before:** the customizer showed one print box size for everyone (a "Sizes M–XL" range picker only changed the cm label), so a design looked the same on an XS and a 3XL.

**Now:** the customer picks **their size** (XS–3XL, only the sizes the garment comes in; remembered in the browser). The preview is drawn to scale for that size:

- **Print size** comes from the print guide for the size range (e.g. Centre Front XS–S 24×28, M–XL 28×32, 2XL–3XL 32×36 cm).
- **Photo scale** comes from the garment's **photo ruler** (Admin → Customizable → wizard step 5: two red lines on the front photo — shoulder top and hem) and the size chart length: `cm-per-% = (hem − top) ÷ 0.8 ÷ (length″ × 2.54)`. Example Oversized Tee: M (30″) Centre Front = 29.40 % of the photo width, XS (28″, 24 cm print) = 27.00 %, 3XL (34″, 32 cm print) = 29.64 %. Within one range a longer size shows the same print a little smaller — as in real life.
- Garments without a ruler fall back to the old scale (the print zone).
- The customizer shows "M: chest 46″ · length 30″ · preview to scale".
- The chosen size is saved on the design (`customizations.size`, validated against the garment's sizes) and passed to Buy Now; checkout uses the size picked there, else the design's size, and rejects sizes the garment doesn't come in.

**To switch it on for the real Oversized Tee:** Admin → Customizable → Oversized Tee → step 5 → **Save photo ruler** (the default lines already match the generated photos: 23.6 % / 87.6 %).

**Files:** `frontend/src/utils/printLayout.js` (`rulerPerCm`, `resolvePrintBoxes(..., { group, perCm })`), `pages/CustomizePage.jsx`, `pages/admin/garmentSetup/PrintAreasStep.jsx`; server `models/garmentTypeModel.js` (`photoRuler`), `models/customizationModel.js` (`size`), `controllers/garmentTypeController.js`, `controllers/customizationController.js`, `services/checkoutService.js`.

**Tested** on a local copy: ruler saved; box widths per size match the formula in both the wizard and the customizer; design saved with size 3XL; quote line size = 3XL when "Custom", L when L chosen; 5XL / 9XL rejected.

## 6g. Admin fixes after a full page check (DONE on branch `fix-admin-pages`)

Every admin page was opened and checked. Fixed:

| Problem | Fix |
|---|---|
| **Invoices, Shipping rates, Reviews crashed** (blank page) — they called a `useTheme()` helper that doesn't exist | Use the shared `THEME` palette directly |
| Settings → **Security** (change password) — useless, login is email-code only | Removed |
| Settings → **Appearance** (light/dark) — never wired up | Removed |
| Settings opened on Profile | Opens on **Store Branding** (where Home's "Store details" step points) |
| Menu showed **Payments** and **Sellers**, which are empty placeholders | Hidden from the menu (URLs still exist) until built |
| Add a product **forced shipping weight/size/pickup address** | Optional (model + form); only the unused FedEx code needs them and now says so clearly |

Still open (bigger, later): Payments + Sellers pages, ready-made product pages redesign (and sellers can edit other sellers' products), print-file download in Orders (customizer Part D).

## 6h. Home page: two ways to shop — Customizable and Ready-made (DONE on branch `feature-home-two-sections`)

**Before:** one "Shop by Category" grid; each tile had both "Design your own" and "Shop" buttons, mixing the two ways to buy.

**Now:** the home page asks **"How would you like to shop?"** with two big cards:

| Card | Opens | What that page shows |
|---|---|---|
| **Customizable — Design your own** ("1 garment · from ₹899", Oversized Tee photo) | `/customizable` | Every live, sellable customizable garment (Admin → Customizable), **grouped by store category** (T-Shirts → Oversized Tee; later Polos → Polo …). Each card: photo, colour dots, price, sizes, fabrics, **Start designing →**; plus a "How it works" panel. `?category=<slug>` shows one category. |
| **Ready-made — Shop ready-made** ("6 categories · 11 products") | `/ready-made` | The categories the admin added (Admin → Storefront → Categories), each with its product count and **Shop now**. |

Each page links to the other ("Shop ready-made instead →"). The old `/customize/choose-product` page was replaced by `/customizable` (old links redirect, `?category=` kept). Only garments with a price and at least one colour photo show.

Files: `components/ShopChoices.jsx`, `components/ShopPageHeader.jsx`, `components/CustomizableGarments.jsx`, `components/CategoryTile.jsx`, `pages/CustomizablePage.jsx`, `pages/ReadyMadePage.jsx`, `utils/garments.js`, `pages/Home.jsx`, `App.jsx`.

**Data clean-up (same day, user's request):** deleted the 5 old test garments (jump-suits, tshirt, round-neck, blacers, sweatshirt), their 9 photo docs, 8 Cloudinary test photos and 17 test designs on them (none in orders/carts). Backup: `identee-private-assets/backup-2026-10-09-removed-garments/`.

**Top menu** (branch `feature-nav-shop-links`): Home · **Customize** (→ /customizable) · **Ready-made** (→ /ready-made, hover menu = categories + All products; replaces "Products") · About Us · Contact Us. Also deleted the 11 remaining old test designs whose garments no longer existed (backup `customizations-orphans.json`) — the designs collection is now empty.

## 6i. The 3D Design Room — studio Part 1 (DONE on branch `feature-design-room`)

`/customize/:garment` is now a full-screen **3D Design Room** (plan: `docs/CUSTOMIZER_PLAN.md` §5c):

1. **Fitting** — the garment's colours and sizes (with chest/length from its size chart); colour pre-picked from the link.
2. **The room** — warm studio, gold-rimmed plinth, the tee (real 3D oversized-tee model, CC BY 4.0) floating in the centre.
   Colour swatches change the tee smoothly; Front / Back / Left / Right glide the camera; drag to turn, pinch/scroll to zoom.
   Changing size resizes every print to its true size (print cm ÷ size length / model length).
3. **Designing** — tap a print-area chip (the garment's offered areas from Admin → Customizable) or a print on the tee:
   the camera zooms in, a gold dashed outline marks the area, and a **flat Konva editor** opens (side panel on desktop,
   bottom sheet on phones): Text (10 fonts, size, ink colours + picker, bold/italic/underline, straight/arc), Upload
   (login, JPG/PNG/WebP ≤ 10 MB, **print-quality meter** in DPI), Art library (priced add-ons), Ideas chips; drag,
   corner handles (keep proportions), rotate handle, two-finger pinch/rotate, centre snap, arrows nudge, Delete,
   Ctrl+Z / Y undo-redo (50 steps), Ctrl+D duplicate, bring forward / send back. Long text shrinks to fit. Every change
   shows **live on the 3D tee** (decals rendered from the same Konva drawing). Warning when text is hard to see on the tee colour.
4. **Review** — the tee turns slowly; mockup pictures of all 4 sides; summary (areas + cm) and price.
5. **Order** — saves the design (layout v2 + size) and goes to Buy Now, as before.

Designs autosave in the browser (`identee:design:v3:<garment>`). Devices without WebGL, and garments without a 3D model,
get the classic flat studio. The studio code loads only on this page (lazy route, ~1.25 MB).

Files: `frontend/src/studio/` (`DesignRoomPage.jsx`, `Room3D.jsx`, `AreaEditor.jsx`, `konvaRender.js`, `teeModel.js`,
`StudioRoute.jsx`, `webgl.js`, `designRoom.css`), `frontend/public/models/oversized-tee.glb` + `ATTRIBUTION.txt`; new dependency `konva`.

**Follow-ups (same day):** the Customizable page card shows the **white** tee with no colour dots and no "How it works" (colour is
chosen in the fitting step; "Start designing" opens the room in white). **"Start designing" always starts a fresh design**
(`?new=1`, dropped from the address immediately); an unfinished browser design is kept and offered in the fitting step ("Continue it"),
and is only replaced once the new design has something in it.

Next (studio Part 2): sizes × quantity + cart for custom designs, print files (Phase D).

## 6j. My designs + the designed tee in orders (DONE on branch `feature-design-room`)

**Where a designed T-shirt is stored**

| Part | Where |
|---|---|
| The design (every element: type, text/font/colour or image URL, print area, x/y/width/height in % of the print box, rotation; garment, colour, size, name) | MongoDB `customizations` (one document per design) |
| Pictures of the finished tee — front / back / left / right (640 × 800 JPEG, ~35 KB each) | Cloudinary `identee/mockups`, URLs in `customizations.mockups` |
| Photos / logos the customer uploads | Cloudinary `identee/designs` (URL in the element) |
| Art-library images | Cloudinary `identee/art` |
| In an order | `orders.orderItems[].customization` (design id) + `orderItems[].image` (front mockup) |

**New:** Design room **Save** (name the design; logged in) → saved with its 4 mockups; `/customize/<garment>?design=<id>` reopens it.
**My designs** (`/my-designs`, T-shirt icon in the top bar, mobile menu): picture, name, garment · colour · size · print areas,
Open · Duplicate · Delete, and a preview window with all 4 sides. **Ordering** saves the design (with mockups) and **locks** it
(`orderedAt`): it can't be changed (saving makes a copy), and "deleting" an ordered design only hides it (`hiddenAt`) so the order
keeps it. **My Orders** shows the designed tee as the item picture; on the order page **View your design** opens all 4 sides with
the ordered size and quantity.

API: `GET /api/customizations/mine`, `PUT /:id` (409 when ordered), `POST /:id/duplicate`, `DELETE /:id`; `POST /` and `PUT /:id`
accept `name` and `mockups` (data URLs, ≤ 800 KB each). Designs saved before this have no pictures ("No picture").

## 6k. Sizes × quantity + custom designs in the cart (DONE on branch `feature-sizes-cart`)

**Before:** one size per custom order (Buy now only); custom designs couldn't go in the cart.

**Many designs in one order** (same day): everything goes into one cart and is paid once.
- Design room: after **Add to cart** a card offers **+ Design another tee** (fresh design, the saved one stays in My designs),
  **Go to cart (N items)** or **Keep editing this one**.
- **Cart** groups lines **by design** (tee picture, name, colour, each size with −/+/Remove, "N pcs · ₹" per design,
  **Edit design / add sizes**) and shows "N designs · N pieces" with **+ Add another design**.
- **My designs**: **Add to cart** on every saved design with a sizes × quantity picker (also re-orders ordered designs).

**Now:** the Design Room's **Review** has a **Sizes & quantity** table (every size the garment comes in, with chest/length, − / +;
starts with 1 in the chosen size) and a total (pieces × price per piece). **Add to cart** saves the design (with mockups) and
adds every chosen size as its own cart line (same design + size → quantities add up), then shows **View cart**. **Buy now** saves
the design and checks out all chosen sizes at once. The **cart page** shows designs with their tee picture, name, colour, an
**Edit design** link and −/+ quantity (priced on the server). Checkout (cart or Buy now) prices each design line on the server
(garment base + paid art) and the order locks the designs, as before. Also fixed: the checkout summary's "MRP" no longer
double-counts quantity for lines without an MRP.

Server: `users.cartItems[]` can hold `customization` instead of `product`; `POST /api/customizations/:id/cart` `{ items: [{size, qty}] }`;
`PUT /api/customizations/cart/:cartItemId` `{ qty }` (0 removes); Buy now `{ customizationId, items: [...] }`; cart checkout reads
design lines. Tested on a local copy: add S×2 M×3 L×1, merge M+1, bad size refused, set/remove qty, quotes, COD order with 5 lines
from 2 designs → cart emptied, designs locked.

## 6l. Print files for the print team (DONE on branch `feature-print-files`)

**Where:** Admin → Orders → an order with custom designs shows **Designs & print files** under its item count.

**The window shows:** each design's 4 preview pictures, garment, colour (with hex), sizes × quantity, and a table of
every used print area × ordered size group with its real print size (cm) and pixel size at 300 DPI.

**Download print files (ZIP)** makes, in the admin's browser:
- one **transparent PNG per print area per ordered size group, 300 DPI**, with the DPI written inside the file (pHYs),
  so print software opens it at the true cm size. Sizes in one group share a print size (XS–S, M–XL, 2XL–3XL; ±4 cm
  rule), so they share one file — e.g. `Centre-Front_M-XL_28x32cm_300dpi.png` = 3307 × 3780 px;
- the design's preview pictures (`preview-front.jpg` …) to check the print against;
- `ORDER-SHEET.txt`: order number, customer, and per design the colour, sizes × qty, every file with its cm, the text
  used (font, colour) and warnings.

**How it is drawn:** the same Konva code as the Design Room (`studio/konvaRender.js`), but with the **original uploaded
pictures** (not the 1600 px screen copies). It refuses to make files if a picture or font fails to load (a wrong print is
worse than none). Pictures below 150 DPI at their print size are flagged ("may look blurry").

**Files:** `server/controllers/customizationController.js` (`getOrderPrintPack`, route `GET /api/customizations/admin/order/:orderId`,
admin only), `frontend/src/studio/printFiles.js`, `studio/fonts.js` (font list shared with the Design Room),
`pages/admin/OrderDesignsModal.jsx`, `AdminOrdersPage.jsx`. New package: `jszip` (loaded only when downloading).

**Tested** on a local copy (2 real designs, an order of S×2, M×3, XL×1, 2XL×1 + M×1): 16 PNGs with exact pixel sizes and
300 DPI, transparent, Anton font correct, 33 MB ZIP in ~21 s; low-resolution test photos correctly flagged.

**Note:** print sizes come from the garment's current print-area settings; until the print team answers the measurement
sheet, the cm sizes are the PDF guide's.

## 6m. Ready-made redesign — part A: admin (DONE on branch `feature-readymade-redesign`)

A ready-made product = one **group** (`productGroupId`) of Product documents, one per colour. The admin now works with
the group as one product.

| Page | What it does | Files |
|---|---|---|
| **Add a product** (`/admin/upload-product`) and **Edit** (`/admin/products/:groupId/edit`) | 5-step wizard: **Basics** (name, shop place = category → style, description, fabric, for whom, featured) · **Colours & photos** (palette chips or own name; 1–8 photos per colour, drag-and-drop, reorder, first = main photo) · **Sizes, price & stock** (size chips; selling price + optional MRP with live "28% off" preview; same price for all colours or per colour; stock table colour × size with "Fill every box") · **More details — optional** (SKU made automatically if empty, HSN 6109, age group, occasion, sub-category, combo pack, wash care, size chart, parcel size/pickup address) · **Review & publish** (shop-card preview, facts, list of what's missing with "Fix in step N"; **Publish** or **Save as hidden (draft)**). Nothing saves until the last step; warns before leaving with unsaved changes. Removing a colour that was ordered hides it ("retired") instead of deleting. | `frontend/src/pages/admin/readymade/ProductWizard.jsx`, `readymadeUi.js` |
| **All products** (`/admin/products`) | One card per product: photo, category → style (warns when the style isn't in any category), price range, stock, colours, sizes, badges (In the shop / Hidden / Low stock / Featured / "by <seller>"). Search (name, colour, code), category filter, chips All · In the shop · Hidden · Low stock with counts (`?status=low` from Admin → Home). Actions: Edit, **Restock** (colour × size boxes, red at ≤ 3), **Hide / Show in shop**, Delete (in-page confirm; refused with "hide it instead" if it was ever ordered). | `readymade/ProductsPage.jsx` |

**Server:** `controllers/productAdminController.js` + routes `/api/products/admin/…` (options, groups list/get/create/save,
visibility, delete, colour stock). New Product fields `isHidden` and `retired`; hidden products are left out of the shop
lists, category counts and filters, the product's colour list, and can't be added to a cart or bought (cart, Buy now,
checkout). Admin Home counts and low-stock ignore hidden products.

**Safety fix:** sellers could edit/delete any seller's products. Now `utils/productAccess.js` checks ownership on every
product-changing endpoint (old and new, plus review moderation): admins may change all, sellers only their own; the list
shows sellers only their own products. CORS now allows PATCH.

Old `pages/admin/ProductUploadPage.jsx` / `ProductListPage.jsx` removed. Bulk upload (spreadsheet) unchanged.

**Tested** on a local copy (photos saved locally, not Cloudinary): 22 server checks (seller 403s, create/edit/reorder/
remove colour, restock, hide → gone from shop and category count, cart refused, ordered product can't be deleted) and the
wizard + list clicked through in the browser, including phone width.

**Found:** 12 of the 13 existing products point to photo files from the old project (`uploads/products/images/…`) that
no longer exist — their photos are broken on the site. One product's style "Blacers" isn't in any category.

## 6n. Ready-made redesign — part B: customer pages (DONE on branch `feature-readymade-redesign`)

| Page | What changed | Files |
|---|---|---|
| **/ready-made** | Only the category tiles (the user's choice: one job — pick a category). Products, with all filters, are on each category page. | `pages/ReadyMadePage.jsx` |
| **/category/:slug** | Same banner header; new grid: one card per product (colours together), search, filters style · size · colour (dropdown + swatches) · price ("Under ₹999") · sort (newest, popular, price, biggest discount), removable filter pills, "Show more". Filters live in the address. In-stock products first. | `pages/CategoryProductsPage.jsx`, `components/shop/ShopGrid.jsx`, `shopStyles.js` |
| **/products** (old "All products") | Redirects to `/ready-made`. Old `AllProductsPage.jsx` removed. | `App.jsx` |
| **Product card** | Photo (2nd photo on hover), % off / Out of stock badge, name, style, colour dots (tap to see that colour), price + MRP, member price. | `components/shop/ProductCard.jsx` |
| **/product/:id** | Rebuilt: breadcrumb; gallery with thumbnails + arrows (phone: full-width swipe with dots), tap for full screen with zoom; price, MRP, % off, "Inclusive of all taxes"; colours as photo tiles; **sizes from the product's own stock** (was hard-coded S–XXL, so XS/2XL/3XL/Free Size never showed) in size order, out-of-stock crossed out, "Only N left"; size chart; quantity (up to stock, max 10); Add to cart (cart count updates, "View cart →") and Buy now with total; favourite; delivery/payment/WhatsApp notes; Description · Fabric & care · Product details · Delivery & help; reviews; "You may also like". Phone: price + Add to cart bar fixed at the bottom. Hidden products: "no longer available". The old "Customize" button (sent shoppers to a design page that doesn't exist for ready-made tees) removed. | `pages/SingleProductPage.jsx` |

**Server:** `GET /api/shop/products` (`controllers/shopController.js`, `routes/shopRoutes.js`) — live products whose style is in an
active category (coming-soon categories only on their own page), grouped per product, filters `category, style, size (in
stock), color, maxPrice, q, exclude`, sorts, paging, plus the filter options (categories with counts, styles, in-stock sizes,
colours, price range). Shared helpers `utils/colours.js` (swatch colours), `utils/money.js`.

**Tested** on a local copy with 3 test products (4, 2 and 1 colours): filters, search, chips, sort, colour swatches, product page
(size order, low stock, quantity cap, add to cart, colour switch, buy now → checkout, hidden product), phone width (no sideways
scroll on shop, category, product and admin pages).

## 6o. Home page redesign (DONE on branch `feature-home-redesign`, built on `feature-readymade-redesign`)

Approved from the prototype (claude.ai artifact "IDENTEE Home Prototype", v2) with "classy, not funky": gold instead of bright
yellow, a thin underline instead of a marker, slow motion mostly in the hero.

| Section | What it is |
|---|---|
| Hero | Stone background = the garment photos' backdrop, so the tee looks cut out. "Wear it / your way." slides up, a gold line draws under it. The customizable tee (Oversized) crossfades through its colours every 3.8 s while a print is typed on its chest (print size from the garment's centre-front area); colour dots let visitors choose. Buttons: Design your own (opens the Design Room in the shown colour) · Shop ready-made. Facts: no minimum, true to size, COD, pan-India. |
| Marquee | One slim dark band, slow, pauses on hover. |
| Two ways to shop | Photo panels: a design draws itself on the white tee; three garment photos fan out on the dark card. Counts from the store. |
| From idea to doorstep | The 3 real Design Room steps; a line runs across each in turn. |
| Featured tees | Products marked "Feature it" (topped up with the newest), only those with online photos; shown when there are 3 or more. `GET /api/shop/products?featured=1`. |
| Why IDENTEE | 4 plain promises. |
| Style outlook | The 3 videos from Admin → Video banners, with a gentle scroll depth. |
| Closing band | "Walk into the design room." with two slow columns of garment photos. |

Fonts: `index.html` now loads Bricolage Grotesque + Inter (they were referenced everywhere but never loaded, so the
site fell back to Arial); tab title "IDENTEE". Motion stops for visitors who ask for reduced motion; nothing is hidden
waiting for a scroll. Files: `pages/Home.jsx`, `components/home/HomeSections.jsx`, `home.css`, `useReveal.js`.
No longer shown: the old hero video ("hero" slot) and the "Design your own" video slot; the footer is unchanged.

## 6p. Print team's measurements: 6 more print areas, exact sizes, overlaps (DONE on branch `feature-print-areas-sizes`)

The print team's handwritten sheet (10 Oct 2026; H × W in cm, groups S–M / L–XL / 2XL–3XL):

| Area | S–M | L–XL | 2XL–3XL |
|---|---|---|---|
| Full Front | 52 × 35 | 52 × 35 | 54 × 37 |
| Vertical Front | 52 × 10 | 52 × 10 | 54 × 10 |
| Front Right Vertical | 52 × 10 | 52 × 10 | 54 × 10 |
| Top Back | 10 × 35 | 10 × 35 | 10 × 37 |
| Centre Back | 52 × 35 | 52 × 35 | 54 × 37 |
| Vertical Back | 51 × 10 | 51 × 10 | 54 × 10 |

Lower Left, Lower Right and Lower Back are crossed out (not printed). User's decisions: Vertical Back really is 51;
**XS is not sold**; the 6 older areas (Centre Front, chests, Full Back, sleeves) stay with the PDF guide's sizes and
±4 cm rule; **one print per overlapping spot**.

What changed:
- **Sizes per garment size.** `server/data/printPositions.js`: an area has either one size (`cm`, guide rule ±4 cm) or
  `bySize` (exact size per garment size). Every position now carries `cmBySize` ({ S: [w, h], … }); `cm` (three groups)
  stays for older code. Garment setting `printAreas[].bySize` (Admin → Customizable → Print areas: tick **Exact size
  for each garment size** → a table of sizes).
- **Overlaps.** Each position gets `conflicts` (areas whose rectangles overlap by more than 1 cm, from the placement
  estimates). Design Room: an empty area covered by a used one is greyed/struck through and explains why when tapped;
  Review is blocked while an older design has overlapping prints; the server refuses to save such a design.
  E.g. Full Front ↔ Centre Front, chests, both verticals; Full Back ↔ Top Back, Centre Back, Vertical Back; Top Back
  + Centre Back is allowed. (Before, Centre Front + Left Chest could both be used — existing designs with both can
  still be ordered, but must drop one before being saved again.)
- **Print files** group ordered sizes by their real print size (Full Front S+M+L → one 35 × 52 file, 2XL → 37 × 54).
- **Camera.** Opening an area frames it by its real size: tall areas show whole, small ones get a close-up (not
  closer than 1.45), centred in the space beside the editor; on phones the whole area fits above the editor sheet
  (zoom-out limit 6 → 9). This also makes the tee much bigger while designing (user's request).
- Positions of the new areas on the tee are still estimates (`place` in the catalog) until the print team says where
  each print starts.

**The user must do in the admin (real database):** Customizable → Oversized Tee → step 2 **untick XS**; step 5 turn
on the 6 new areas (they show "Off" with their sizes) → Save.

Tested on a local copy: 12 areas offered with the sheet's sizes; guide areas unchanged; overlap refused on save;
XS refused; print pack per real size; wizard table saves; Design Room on computer and phone.

## 6q. Design Room studio layout (DONE, merged 10 Oct 2026 with §6p)

Branch `feature-design-room-layout`. The user found the room "clumsy"; rebuilt as a studio:
- `DesignRoomPage.jsx`: `.dr-stage` is a grid `tools | side panel | 3D view | editor`. State `tool` (areas/text/upload/art/ideas/ai,
  null = closed) and `pickOpen` (colour + size menu in the top bar). The dock only shows in the review step.
- `addText(text, { effect, vertical, small })`; `Controls` shows only the selected item's settings (+ **Fill area** for images).
- `Room3D.jsx`: camera request takes `overlayPx`, `fill`, `lift`, `keep` (re-frames when the view resizes);
  `frameloop="demand"` while an area is open, woken by `wakeKey` changes; api `touch(areaKey)` refreshes a decal's texture
  after the drag is painted in place (`queueLive` in the page — no React render per drag frame).
- Sleeve decals: averaged sleeve normal (`sleeveNormal`), depth 0.09, `keepFacing` drops triangles turned away.
- Laptops (< 1280 px): the tool panel slides over the view and closes after adding; phones (< 760 px): bottom tool bar + sheets.

## 7. Phase 1 — remaining steps (audit findings)

### Step 3: Customization
- Design is lost on page reload (no draft saving).
- No print-ready output: only % positions are saved — no high-res file per side, no real-world size, no preview image.
- Garment size hard-coded to "Custom"; text effect not saved; no touch support on mobile; design can go outside the print area.
- Uploads: no auth, SVG allowed (XSS risk), extension-only type check.

### Step 4: Products & categories
- No real Category model (three free-text strings that drift apart).
- Navbar search does nothing; no filter/sort UI; no pagination; same product shown once per colour.
- Kids' sizes hidden on product page; pending/rejected reviews leak publicly; ~~garment-type admin routes unauthenticated~~ (fixed); sellers can edit each other's products.

---

## 8. Agreed ideas / proposals (not built yet)

### 8.1 After login
Current behaviour: users return to the page they came from (e.g. checkout); otherwise Home; admins → `/admin/dashboard`.
Proposed:
- **Welcome step (new users only, ~30 s, skippable):** "What are you here for?" (design my own / buy ready-made / team or event order) + usual size → buttons "Start designing" / "Browse products".
- **Personalised strip on Home (logged-in):** "Hi <name>", latest order status + Track, "Continue your design" (needs draft saving from Step 3), later "Picked for you".
- Later: "My Designs" gallery, team-order shortcut, profile-completion nudge.

### 8.2 Home-page categories (Step 4)
Current data is test-quality: category banners include `re`, `pants`, `tshirt` (duplicate of Round Neck), `Blacers` (typo); only Round Neck has colours; the customizer supports 6 garments (Round Neck, Oversized, V-Neck, Polo, Hoodie, Crew Sweatshirt).
Proposed launch categories (DTF-friendly):
- **Phase 1:** T-Shirts (round, V-neck, oversized, full sleeve), Polo T-Shirts, Hoodies (pullover, zip), Sweatshirts — plus **Jackets** tile marked "Coming soon".
- **Phase 2:** Jackets, Kids' T-Shirts, Tank Tops, Sports Jerseys, Uniform Shirts.
- **Phase 3:** Caps, Tote Bags, Aprons.
- Hide Blazers and Jump Suits.
Plan: real `Category` model (name, image, order, active, customizable) managed from admin; link garment types/products to it; clean test data (list shown to the team before deleting); category tiles on Home with "Design your own" / "Shop ready-made".

### 8.3 Differentiators discussed (later phases)
Group order links for schools/companies, brand-kit lock + approval for corporate clients, QR/NFC "smart garments", school uniform programmes, print-aware AI design checks, price/print-method comparison, bulk size predictor, WhatsApp ordering, photo of the real print before dispatch, AR try-on.

### 8.4 Small UI clean-ups noted
- Payment step shows separate "UPI" and "Card" options that both open the same Razorpay popup → replace with one "Pay online" option.
- Remove the obsolete admin **Settings → Security → change password** form.

---

## 9. Shop your IDENTEE — Collection maker (25 Oct 2026, branch `feature/collection-maker`)

**Before:** Shop your IDENTEE could only sell stock products (photos + stock per size). Making a new themed collection
(e.g. tees for a film release) meant designing every tee by hand.

**Now:** Admin → Shop your IDENTEE → **Collection maker (AI)**. A fixed **pipeline** (same steps every time):

| # | Step | Who / what | Cost |
|---|---|---|---|
| 1 | Prompt (+ optional example picture) | admin | – |
| 2 | Brief: theme, how many, mood, language, colours, avoid, real people (Grok) tick, budget | Gemini text (reads the example too) | ~₹0.2 |
| 3 | Admin checks / changes the brief → **Start** | admin | – |
| 4 | Facts: names, dates, famous lines | Gemini + Google Search | small (free quota first) |
| 5 | Plan each tee: idea, one of 5 tested layouts, tee colour (light art → dark tee), words, font, picture subject | Gemini text | ~₹0.2 |
| 6 | Picture, cut out, trimmed | Nano Banana; Grok only for real people and only when ticked | ₹2.9 / ₹6 each |
| 7 | Placed at true print size; words fitted; print check; 3D mockups | server + the admin's browser | free |
| 8 | Review: Publish / Unpublish / Reject / New picture / Edit name | admin | – |

- Limits: at most 10 tees and 20 pictures a run (the brief's budget), plus the monthly Google / Grok caps (Admin → Settings → AI).
  Pictures are logged as `AiUsage` kind `collection`; text steps as `AiChatUsage` kind `collection` (count in Google's cap).
- Layouts (`server/services/collectionService.js` LAYOUTS): back-poster (centre back + front right vertical words),
  front-type (big words centre front + full back picture), front-badge (centre front + top back words), back-sleeve
  (full back + left sleeve word), back-chest (centre back + right chest word).
- **Selling = print on demand:** published designs show on /ready-made ("IDENTEE designs") and /ready-made/design/:slug.
  Add to cart / Buy now makes the customer's own copy (`Customization.fromReady`) — the normal design cart, checkout,
  order lock and print sheets are used unchanged. "Change something" opens that copy in the design room. Price = the
  garment's price + the picture amount (₹699 + ₹100 = ₹799). Only while Shop your IDENTEE is open (also checked at checkout).
- Test without spending: `AI_TEXT_PROVIDER=mock` + `AI_IMAGE_PROVIDER=mock` (stand-in answers and pictures, ₹0).

**Files:** server `models/designCollectionModel.js`, `models/readyDesignModel.js`, `services/collectionService.js`,
`controllers/collectionController.js`, `controllers/readyDesignController.js`, `routes/collectionRoutes.js`,
`routes/readyDesignRoutes.js`, `tests/collection.test.mjs`; frontend `pages/admin/CollectionMakerPage.jsx` (+ css),
`pages/ReadyDesignPage.jsx`, `components/shop/ReadyDesignGrid.jsx` (+ `pages/readyDesign.css`),
`studio/MockupCamera.jsx`, `studio/designFinish.js`, `studio/mockupCrop.js`, `services/collectionService.js`,
`services/readyDesignService.js`.

**Tested (throwaway DB, stand-in AI):** brief → start → facts → plans → 3 pictures → words fitted → 3D mockups → publish;
shop closed = nothing listed / no copy / no checkout; shop open = listed, Add to cart (₹799 per piece, quote ₹1,698 for 2
with shipping), Buy now, Change something → design room; phone 360/375 and laptop 1280; both builds; 14 server + 76 shop tests.

**Update (25 Oct 2026, same branch) — the client's changes:**
- **The example picture is required.** It is only a reference: the AI writes its look into words (refNotes) and the
  planner is told to make new, original artwork; the picture itself never goes to the picture maker.
- **The AI improves the prompt:** the brief now starts with "What the AI understood" (line by line) and "The brief the
  AI wrote from your request" (editable); the planner works from that brief.
- **Missing details are asked:** if the prompt didn't say which products, how many tees or the words' language, a
  "Please answer" card asks, and Start stays locked until it is answered (server checks it too).
- **More products:** Oversized Tee, Boys Round Neck, Girls Round Neck (`GARMENTS` in collectionService.js — add more there;
  only live garments are used). Each tee gets its product; the 3D mockup uses that product's model.
- **11 layouts** (was 5): + front-poster, chest-logo, chest-words, vertical-back, front-caption, back-caption. A product
  only gets the layouts its print areas allow (Oversized 11, Boys Round Neck 8, Girls Round Neck 6).
- Tested with the stand-in AI: required picture, questions + locked Start, a 4-tee run over Oversized + Boys Round Neck,
  a 10-tee run showing 10 layouts on 3D mockups (no print-check issues), phone 375; 15 server + 76 shop tests.

**Update 2 (25 Oct 2026) — "any type of design", made to work reliably:**
- A tee is now a list of **parts** (up to 5): AI pictures (up to 3), **art library pictures** (free) and lines of words
  (straight or curved), each on any print area of its product and a place in it (whole, top, middle, bottom, small,
  band at the top / bottom). So: words-only tees, picture-only tees, a chest logo + a big back print, a picture with
  its caption… The 13 LAYOUTS are proven starting points the AI may use or not.
- Brief: **Pictures from** AI pictures / our art library / both.
- Every part is checked (the area is on that product, areas that overlap on the tee, places that overlap in one
  area, picture limits, ink that shows on the tee); what can't be used is shown on the tee as a note.
- **Change this tee** (per tee, in your own words): the AI rebuilds its parts, keeps its pictures unless asked for a
  new one; the page fits, checks and photographs it again. **New pictures** makes the AI pictures again.
- **Resume** carries on a run that stopped (server restart): tees and pictures made so far are kept.
- An art library picture whose file is gone is drawn new (when AI pictures are allowed), with a note.
- Tested with the stand-in AI: 6 tees over Oversized + Girls Round Neck with art library + AI pictures, Change it,
  New pictures, Resume (with a missing art file), phone 375; 19 server + 76 shop tests; both builds.

**Update 3 (25 Oct 2026) — the admin picks the layouts first:**
- New collection now has 3 steps: 1. Products, 2. Layouts (**Let the AI choose** or **I'll pick the layouts** — cards
  with a small front + back tee drawing: gold = a picture, dark = words; only layouts that fit the chosen products are
  shown, with "Only on: …" when one fits some of them), 3. the request + the example picture.
- With picked layouts the tees are spread over them (and, for each, over the chosen products that have its print areas);
  the AI only fills each layout's places (picture subjects / art library pictures, words) and can't move them. Each
  picture is still drawn to the shape of its place. A request that doesn't suit the picked layouts is flagged in
  "What the AI understood" (Check).
- The layouts can be changed again in the brief's details. Files: + `frontend/src/pages/admin/LayoutPicker.jsx`.
- Tested (stand-in AI): 5 tees over 3 picked layouts on Oversized + Boys Round Neck (the front-strip layout only on
  the Oversized Tee), phone 375; 21 server + 76 shop tests; both builds.

**Update 4 (25 Oct 2026) — 30 layouts** (was 13): + back only, front only, pocket logo only, front and back pictures,
back + sleeve icon, chest picture + a word on each sleeve, jersey style, title across the top of the back over the
picture, curved title over a chest picture, words down the middle of the front + chest logo, full-front poster with
its title, small emblem + big back words, logo + word on the two chests, big back words only, big chest words + a wide
picture across the top of the back, chest picture + sleeve word, logo + back picture + sleeve word.
Per product: Oversized Tee 30, Boys Round Neck 25, Girls Round Neck 19. Layouts made only of words are skipped when
the tees are to have no words. Tested (stand-in AI) with 4 of the new ones on 3D mockups; 21 server tests.

**Update 5 (25 Oct 2026) — several example pictures:** up to 10 (at least 1), added and removed with previews; the AI
reads them together (made small first) and describes what they share — still only references, never copied. Fixed on
the way: the upload code freed each picture's bytes after storing it, so the AI step got no picture (the stand-in AI
never read it, the real one would have failed); the Collection maker's upload now keeps them (`keepBuffer`).

**Update 6 (25 Oct 2026) — the first real run (Google AI, ₹9.70 in all):** "3 tees for Suriya's SCENE…" with the
admin's example picture, Oversized + Boys Round Neck, 3 picked layouts. The brief, the facts (cast, DSP Inbaraj, 6 Nov,
the teaser's "900 criminals" line, the song) and the plans were good; 3 pictures made first time. Fixed from it:
- the plan request is long: the text AI now waits up to 90 s for the brief / plan / change (was 20 s — it stopped with
  "unreachable"; Resume carried on); a stopped run now says so in plain words;
- curved words carry one line only: two lines on a curve lost the second line, so curved words are joined;
- a picture that comes back with its own background (it then prints as a rectangle) gets a note: try New pictures.
- "Change this tee" tested for real: it kept the picture and only changed the words (₹0.20).
Sheet: shop-design-samples/SCENE-real-run.jpg.

**Update 7 (25 Oct 2026) — the tees' page made tidy** (the client: "after tees are generated it looks clumsy"): each tee
card is the 3D tee, its name, product · colour and one row Publish · Change · Details (Reject beside the name); the
parts, idea, notes, Edit name and New pictures open under Details, the change box under Change (a "⚠ notes" chip points
to them). Cards no longer stretch to the tallest one (920 px → 420 px). When the run is done, the steps become one
"✓ Done · spent · tees · published" line, and the long introduction shows only on the new-collection page.

## 10. Shop your IDENTEE — Studio (25 Oct 2026, branch `feature/collection-maker`)

The client's new direction after the Collection maker (25 Oct 2026): "We are going to design the t-shirt with human
intervention only; we are just going to generate the image using AI. Before entering the design room we select the
product, after that we make one assistant." One tee at a time, designed by hand, to the standard of the Instagram
SCENE bootleg-poster tees they sent — and for any prompt, not only films.

**Where:** Admin → Shop your IDENTEE → **Studio (design a tee)** — `/admin/studio`, `/admin/studio/:id` opens a saved tee.

**Step 1 (built):**
1. **Pick the product** (every live garment with print areas; a colour swatch per card; a product without a 3D model is
   greyed out) → the room opens full-screen.
2. **The room** = the customer design room's engine, reused as it is (studio/Room3D, AreaEditor, konvaRender, teeModel,
   designCheck, fonts, MockupCamera, mockupCrop, designFinish.areaPx) with the admin's own page around it
   (`pages/admin/studio/StudioRoom.jsx`, `.dr-*` styles + `studio.css`): "Where to print" cards (true cm per size),
   the 3D tee with hotspots, the flat true-to-size editor, text tools (words, font, size, B/I/U, align, curved /
   vertical, ink, spacing, outline), pictures (upload, art library, remove background in the browser), rotate / turn /
   fill / centre / duplicate / layers / delete, Undo / Redo (Ctrl+Z / Y), colour + laid-out size popover.
   No customer-only parts (team names, linked texts, daily limits, cart).
3. **The picture assistant** (`PictureAssistant.jsx`, server `services/studioService.js`): the AI only makes
   PICTURES, one at a time, from the admin's words. Each is asked for as a **kind** — whole artwork · title lettering ·
   hero figure · background texture · small logo — with an optional **look** (the design room's styles + bootleg
   poster, vintage photo print, halftone comic, movie poster, painted portrait, chrome Y2K, retro sports), **where it
   goes** (its shape follows that print area and kind), up to **3 reference pictures** (a reference for the look only —
   the AI is told to make new artwork, never a copy), and a **Real person** switch → Grok (with a reference photo:
   Grok's edit for the likeness; costs more, so off by default — the client: "use only google"). Google refuses a named
   person → a plain message says to switch Real person on. Pictures are cut out and trimmed (a background texture stays
   a rectangle), stored under ai-designs, costed in AiUsage (kind `studio`) against the monthly caps, and listed in the
   panel: **Add to <area>** places it by its kind (whole → fills the area, title → top band, hero → middle, background
   → behind everything, logo → small at the top); "Use these words again" refills the form. A cost line in the top bar
   shows the AI spend for this tee.
4. **Review** → the four mockup pictures (off-screen 4:5 camera, so no black bars), the print check's notes, name and a
   line for the shop → **Publish to Shop your IDENTEE** (saved as a ReadyDesign with `source: "studio"`, no
   collection; the same publish / unpublish / reject routes as the Collection maker; sold print on demand like its
   tees) or **Save draft**. The tee in progress is kept in the browser ("Continue" on the Studio page), and the Studio
   page lists every Studio tee with Open / Publish / Unpublish / See in shop / Delete.

**Server:** `routes/studioRoutes.js` → `/api/studio` (setup, picture, designs CRUD); `controllers/studioController.js`;
`services/studioService.js` (KINDS, LOOKS, studioPrompt, makeStudioPicture, studioGarments);
`readyDesignModel.collectionId` is now optional (+ `source`, `createdBy`); AiUsage kind `studio`; multer
`readStudioRefs` (the reference pictures are read, not stored).

**Tested (stand-in AI, test database):** pick → room → picture made → Add to Centre Front at true size → heading →
Review (4 pictures, print-check note) → Publish → the tee appears in the public ready-designs list and its shop page
(₹799). Laptop 1366 (four columns, no overflow) and phone 375 (sheets; the tool bar along the bottom); lint clean;
21 server tests; both builds.

**Real run (25 Oct 2026, ₹11.80, user's go-ahead):** black Oversized Tee, Full Front. Hero = "Actor Suriya as the
film director from SCENE…" with Real person on → Grok (₹6): a strong likeness on a clean black background, cut out
first time. Title = "SCENE in heavy condensed capitals, cracked gold-and-cream ink" → Google (₹2.9): clean lettering,
cut out. Background = "dark moody backdrop, film grain, torn paper, black to smoky red" → Google (₹2.9): kept as a
rectangle. Added in that order (background → hero → title), Review, Publish → in the test shop at ₹799.
The print check warns all three are 1K pictures stretched to 18–35 cm (the 4K enlarge at publish is Step 3).
Sheet: shop-design-samples/STUDIO-real-run/RESULT.jpg (+ the four mockups and the three pictures).

**Step 2 (built 25 Oct 2026):**
- **Layers** — the items on the open print area listed top first (picture thumbnail or the words): tap to select, ↑ ↓ to
  reorder, ✕ to delete.
- **Line it up** — Left / Centre / Right / Top / Middle / Bottom in the area, one tap each.
- **See-through** (10–100 %) and **Mirror** (left–right, up–down) on any item. These are new element fields
  (`opacity`, `flipH`, `flipV`): studio/konvaRender.js draws them (the group fades; the drawn node is mirrored inside
  it, so the editor's handles are untouched) and the server keeps them (customizationController.cleanElement), so
  they show the same on the 3D tee, in Review, in the shop and in the print files. The customer design room does not
  offer them yet (the fields are simply absent there).
- **Copy it to another area** — the same size in cm, centred, shrunk only if the other area is smaller.
- **Change this picture** — one instruction ("make the lighting warmer") redraws the selected AI picture: Google's edit
  with the stored picture (a cut-out is put on the tee's colour first), or Grok's when "Real person" is ticked; the
  new picture takes the old one's place (same width and middle), Undo brings the old one back; costed like a new
  picture (`POST /api/studio/picture/change`).
- **Tries** — 1 / 2 / 3 pictures at once in the assistant (the cost shows ×N; each is told it is option i of N and
  to differ clearly); all are listed, the admin keeps the best.
Tested with the stand-in AI: 2 tries → both placed → layers reorder, align left, mirror, 50 % see-through, copy to
Full Back (same cm), change-by-prompt swapped the picture, Save draft kept opacity / flip on the server; phone 375 and
laptop; lint; 21 server + 76 shop tests; both builds.

**Step 3 (built 25 Oct 2026):**
- **Versions** — every Save draft keeps the state it replaces (up to 15, `ReadyDesign.versions`); "Versions · N" in the
  top bar lists them with Restore (an Undo step, so it can be taken back).
- **Sharpen for print (4K)** — in Review, every AI picture that would print under 150 DPI at its size on the tee gets a
  4K copy (`POST /api/studio/designs/:id/enlarge`: the orders page's enlarge recipe — printPrompt, the picture on a
  sheet of the nearest shape, the same part cut back out, the cut-out cleared again — stored under print-pictures as
  `printSrc` / `printW` on the element; `cleanElement` now keeps those two fields). The design is unchanged; print
  files and print sheets already use `printSrc` when it is there, and the shop's copy of the tee carries it, so every
  order of that tee prints sharp without the admin redoing it per order. About 3 × a picture each; the print check
  then stops warning.
- **DTF print rules** — `studioCheck.js`: see-through words, items under 1 cm from the edge, letters under 8 mm,
  outlines under 0.4 mm, pictures that came back with their own background — in plain sentences under "The print
  check says", and the full list of rules behind a "DTF print rules" toggle in Review.
- **Improve my words** — the text AI rewrites the admin's description as a stronger prompt for that kind of picture
  and lists what it understood ("Use these words" / "Keep mine"); `POST /api/studio/improve`, costed as one chat
  message (AiChatUsage kind `studio`); a stand-in answer with AI_TEXT_PROVIDER=mock.
- **Art library in the assistant** — a search box; a match goes straight onto the chosen area at 60 % width (free).
Tested with the stand-in AI: improve → suggestion → use; search "lion" → added to the area; align → Save → Versions · 1
→ Restore brought the old place back; Review → DTF rules list, Sharpen gave every soft picture its print copy
(mock); lint; 21 server + 76 shop tests; both builds.

**Editing after publishing (25 Oct 2026, the client: "the customer can also edit after publishing"):**
- **Customer:** the shop page of a published tee now has an **Edit this design** button beside Add to cart / Buy now
  (it was a small underlined line). It opens the customer's own copy in the design room (readyDesignService.copy →
  Customization with fromReady); the original on sale stays as it is. See-through / mirror and the 4K print copies
  come along on the copy (shared renderer; cleanElement keeps printSrc).
- **Admin:** a tee in the shop can be opened from the Studio list (**Edit**). The room shows an "In the shop" chip
  instead of Save draft: changes go live only through Review → **Update in the shop** (the save carries the new
  mockup pictures and the tee stays published; the server refuses a save without them, 409). The old state is kept
  as a version. Customers who already bought it keep their copy as it was.

**Release 25 Oct 2026 (identee-release/release-studio-25oct, SEND-TO-BOSS):** backend-changes 20 files, shop-changes
35, admin-changes 39 (+ the full zips). Checks: case scan 0; fresh `npm ci --omit=dev` of the backend zip exit 0;
Linux-style load 142/144 (the two known unused files); server.js starts; both builds point at
backend.identee.co.in, no laptop addresses, forward slashes, every asset in index.html present; shop has no admin
pages, admin has no shop pages (title "IDENTEE Admin", noindex, no razorpay); no package.json change, no new .env
setting. Steps for the user: UPDATE-25-OCT-2026-STUDIO.txt. (The old lint errors in other pages are unchanged.)

**After the release, same day (the client):** every picture the Studio's assistant makes (or changes) is kept in the
admin's **My pictures** (rememberPictures, the kind in `style`), and the assistant lists them under the art library —
tap one to put it on the open area again, free, on any tee. "Where to print" cards: the design room's 88 px tees
spilled over the Studio's 74 px cards — the panel is 236 px with 70 px tees and even card heights now.

**Collection maker parked (25 Oct 2026, night; the client: "I think the collection maker is not needed"):** taken out
of the admin menu and the routes (`/admin/collection-maker` opens the Studio); the page, its server routes
(`/api/collections`), service and tests stay — the Studio uses its publish / unpublish routes, and the pipeline can
come back as a "rough drafts for the Studio" feature. Not built into the admin site any more.

**The whole tee from one prompt (26 Oct 2026, the client: "designing the whole tee with one prompt … first analyse and ask
whether the understanding is correct, like a plan card; user control should be there"):** the assistant has two
ways in — *One picture at a time* (as before) and *Whole tee from one prompt*. The admin describes the tee in one
go → `POST /api/studio/plan` (text AI, one chat message) answers a **plan card**: what it understood (3–6 lines), a
name, a colour if asked, and the parts — AI pictures of one kind each (background / hero / title / logo / whole, with
prompt, look, real-person switch, print area) and typed words (text, font, top / middle / bottom; free). Every line
can be changed, unticked, moved to another area or added; the cost of the ticked parts is shown. **Make the tee**
then draws the pictures through the normal picture endpoint (together; each is placed as it comes back, background
→ figure → logo → title, then the words are typed in) and the admin carries on by hand; nothing is published by
itself. With AI_TEXT_PROVIDER=mock a stand-in plan is returned. (`TeePlan.jsx`, `planStudioTee`, `cleanPlan`.)
Tested with the stand-in: plan (4 parts) → Make → 3 pictures on Centre Front + the words on the Full Back; phone 375.

**Orders: "Delete selected" is back (26 Oct 2026, the client: "keep the delete button in orders page like already we
had done"):** the 21 Oct feature (56d0568) restored as it was by reversing its removal (bb88480) — tick orders →
Delete → a backup copy goes to DeletedOrder first, the stock is put back, invoice numbers can restart when none are
left (`POST /api/orders/admin/delete`). Taken out on 23 Oct at the client's request; wanted again to clear test orders.

**All products: only the ready-made categories (26 Oct 2026, the client: "in filter it is showing more categories"):**
the admin product pages listed every category, including Create your IDENTEE's "Design your own" ones (kind
customizable) — `wizardOptions` now returns the ready-made kind (and unsorted) only, and the All products filter
marks a switched-off category "(hidden from the shop)".

**Before publishing: category, sizes, colours, price (26 Oct 2026, the client: "it should be seen in a category; before
publishing it should get details like what sizes, what colours"):** the Review step has a "Before it goes in the shop"
card — **category** (the ready-made shop's categories, hidden / coming-soon ones marked; required), **sizes on sale**
(ticks, all by default), **colours on sale** (the designed colour always; each extra colour's four mockup pictures
are taken off-screen when the tee is saved / published), **price** (the garment's price + the AI picture add-on by
default, or the admin's own). `ReadyDesign` gained `category`, `sizes`, `colours [{slug, mockups}]`, `priceInr`;
`POST /api/studio/designs/:id/publish` refuses until the pictures, a category and a size are there. The shop: a
tee is listed on its category's page (`/category/<slug>`, above the products; `GET /api/ready-designs?category=`)
as well as on Shop your IDENTEE; its page shows colour dots (each colour's own pictures) and only the sizes on
sale; the customer's copy is made in the chosen colour (`copy` takes `colour`).

**Photos of a person wearing the tee (26 Oct 2026, the client: "front side and back side with some pose; if the
t-shirt can be worn by both boys and girls include both"):** Review → "Photos of a person wearing it" — man / woman
(preset from the garment: girls' → woman, boys' → man, else both), front / back, a setting (studio / street / wall)
→ "Make N photos" (₹2.9 each, confirmed first; the tee is saved first). Each photo is Google's picture AI editing
that colour's mockup of that side with strict keep-the-print instructions (`modelPhoto`, 3:4, stored under
model-photos, AiUsage kind studio). Kept per colour (`colours[].photos`, same wearer + side replaces); ✕ removes one;
saving keeps them. The shop page shows them as thumbnails after the four sides (per colour); the Shop your IDENTEE
card shows the first photo on hover. Mock-tested; the AI can alter small details, so the admin checks each one.

**AI pictures tab + "Where should it go?" (26 Oct 2026, the client: "keep the generated pictures separately near
Text, Upload, Art; if they click the picture it should ask where to add, with options"):** the editor's "What to
add" has a fourth tab, **AI pictures** — this room's pictures (newest first, "on the tee" marked) and then My
pictures. Tapping one opens the sheet (`PlacePicker.jsx`, the customer room's PlaceSheet look): **how** — Fill the
area · Big, centred · At the top · In the middle · At the bottom · Small — preset from the picture's kind, and
**where** — every print area as Free / Has a design (Add next to it / Replace it) / Covered. Nothing lands on the tee
by itself any more: a new picture goes to the tab (the editor switches to it); the whole-tee plan still places
its parts by kind. The assistant no longer lists pictures.

**All products shows the Studio's tees (26 Oct 2026, the client: "if I click All products the published products
should be seen there"):** the Studio's published and ready tees appear as cards at the top of Admin → Shop your
IDENTEE → All products, with a "Studio" badge, their category, price, colours and sizes, and Edit in Studio / See in
shop / Unpublish (or Publish). They follow the page's filters (In the shop / Hidden, category, search). They are not
stock products, so no Restock and no Delete there (delete from the Studio list). `wizardOptions` now sends the
category slug too.

**A tee shows only under its category (26 Oct 2026, the client: "it is showing in IDENTEE designs also"):** the Shop
your IDENTEE page's "IDENTEE designs" row now lists only tees **without** a category (`?category=none`); a tee with a
category appears on that category's page only.

**A published tee is a product of its category (26 Oct 2026, the client: "Shop your IDENTEE → T-Shirts → the
t-shirt should be visible [among the products]; before publishing it should ask which category, which garment
style, and everything Add a product collects"):** Publish / Update in the shop now makes **one Product per colour on
sale** (`syncStudioProduct` in studioService: `readyDesign` on the product, `productGroupId` on the design;
brandname = the tee's name, description, category name + `garmentStyle` from the chosen style, sizes with a 9999
stand-in stock since it is printed to order, price = own price or garment + AI add-on, was-price → discount, images =
the four mockups + model photos, SKU made from the name). So the category page, its filters, search and sorting treat
it like any product; the product card and `/product/:id` lead to the design's own page (`readyDesignSlug` on the
shop card and on `/api/products/:id/full`; SingleProductPage redirects). The ReadyDesignGrid row on the category
page is gone (the tee is in the grid); the Shop your IDENTEE page keeps the row for tees without a category.
Unpublish / reject / restore hide or show the products (collectionController too); delete removes them (an ordered
colour is kept hidden). Studio Review asks **category → style** (the category's styles, like Add a product; a text
box when the category has none), a **description** (the blurb when empty) and "More product details" with defaults:
for (from the garment's wearers), age range, fabric 100% Cotton, type, was-price, sub-category, SKU, HSN 6109, wash
care, weight + box, featured — saved on the design as `product` (`cleanProductDetails`). `missingForShop` adds "a
style" and "a description". The design page shows description, style, fabric and wash care. Admin All products: a
Studio product shows Edit in Studio + "Studio · printed to order" + Unpublish / Publish (acts on the design);
published designs without a product yet say "not listed among the products yet — Review → Update in the shop".
Fixed on the way: "Update in the shop" was refused since colours were added (the guard looked for `body.mockups`
only; it now accepts `colours[].mockups`), and the update path now refreshes the products. Mock-tested on laptop and
phone (375). Release -g (replaces the never-extracted -f).

**One button for the print check (26 Oct 2026, the client: "give one button, if I click it corrects all"):** under
"The print check says" in Review, **Fix all of this for me** (`fixAll` in StudioRoom, `dtfFixes` in studioCheck.js,
tested in `tests/studioCheck.test.mjs`): first the free fixes in one Undo step — designCheck's own patches (inside
the area, bigger letters, a colour that shows) and the DTF ones (every item ≥ 1 cm clear of the edge, shrunk around
its centre only when it cannot fit; letters ≥ 8.5 mm; outlines ≥ 0.45 mm; see-through words and faint items made
solid) — then every blurry picture is sharpened (4K print copy, paid; the button itself states the cost, so no
confirm; the client: "I want it big, same as it is, but the quality improved") — it is never shrunk for
sharpness; if the sharpening fails the layout fixes stay and the note says so. Then Review runs again (issues
recomputed, the four pictures retaken). `enlargeDesign` no longer refuses a published tee (a print copy changes
nothing the customer sees). The stand-in AI returns a 2,048 px picture for "4K" so laptop tests behave like the
real service. Live finding (26 Oct evening, the client: "after click it is again visible like a clickable"):
Google refuses a well-known face (the SCENE tee's Suriya picture), so the 4K copy failed and the blurry line
stayed. Now `enlargeStudioPicture` falls back to **Grok** at `resolution: "2k"` (xaiEditImage takes `resolution`;
a size Grok rejects is retried without) when Google answers 422 — Grok price + cap apply, AiUsage model = Grok's;
`byGrok` in the result. The room keeps the reason on screen (`fixNote`, red line in the issues box) and the
button reads "Try again". Release -h. The button waits
until the four pictures are in (two camera jobs at once would mix their pictures). `toReview`, `save` and `sharpen`
read `elRef.current` now, so a change made in the same tick is what gets checked, saved and sharpened. Pictures with
their own background are the one thing it cannot fix (the note stays). Mock-tested: 2 edge + 2 blurry warnings → 0.

**Category page heading (26 Oct 2026 evening, the client: "remove this, it is not nice"):** the band behind the
category heading used the tile picture (portrait) stretched wide; now only a category's `bannerImage` goes there
(`CategoryProductsPage.jsx`), otherwise the plain ink-to-gold fade. The tile picture stays on the Shop your
IDENTEE card. Release -i (shop only). The T-Shirts tile picture itself was made for the client from the SCENE
tee's mockup (shop-design-samples/T-SHIRTS-category-tile.jpg, cut out with the server's background remover).

**One tee in several categories (27 Oct 2026, the client: "publish the same t-shirt to both men and women; both
have oversized and round neck"):** the publish card's "Where it is listed" is a list of tick boxes, one per
ready-made category, each with its own style select once ticked (`product.listings = [{ category, style }]`,
cleaned in `cleanProductDetails`; the first listing is the tee's `category` and `product.style`, so the design page,
the no-category row and old code keep working; an older tee's single category + style becomes its one listing).
`syncStudioProduct` makes one product group per listing (`design.productGroups = { slug: groupId }`,
`productGroupId` = the first), one product per category × colour, keyed by group + colour; dropped categories or
colours are removed (kept hidden if ever ordered). Publish needs at least one listing with a style. **Shop fix on
the way:** `listShopProducts` decided a product's category from its STYLE name (first category with that style
won), so two categories sharing "Oversized" could never both list a product. Now `categoryOf(d)` reads the
category name written on the product first, against every active category, and falls back to the style only for
products without a known name; then the page's scope applies — each product lands in exactly one category
whichever page asks. Mock-tested: Maroon tee in T-Shirts + Women, 4 products in 2 groups, each list shows it once;
phone 375 fits. Release -j (admin + 4 backend files). Then (live finding, the client: "Women's T-shirts says 1
product but the page is empty"): `categoryController` still counted by style — `productMatch(category)` now builds
the same rule as a Mongo match (category name on the product, else style for products whose category name is not
another active category's), used by the tile count, `GET /api/categories/:slug/products`, its facets and the
admin's "N products on the website". Release -k (1 backend file). **Wearer per category (27 Oct, the client: "man
photos for the men's category, woman photos for the women's"):** `wearerFor(name + slug)` (studioService and
`frontend/src/utils/wearerFor.js`, same regex: men/boys → man, women/ladies/girls → woman, else both) — a
listing's products carry [front, that wearer's photos, back, left, right, the other photos], so the card's hover
picture is the right person; the product card links the design page with `?for=man|woman` and `photosFor` puts
that wearer's photos first there (none hidden). Tested in `tests/wearerFor.test.mjs`; the picture order itself is
not mock-tested (needs a re-publish). Release -l (shop + 2 backend files, replaces -k).

**Shop-your-IDENTEE-only colours (27 Oct 2026, the client's "Quartz set" fabrics: Grey, Bottle Green, Light Brown,
Pink, Dark Brown — "add these five colours for the oversized tee in Shop your IDENTEE"):** a garment colour has
`shopOnly` (garmentTypeModel colorSchema; kept by `updateGarmentType` and `addColor`). Wizard step 3 has a "Shop your
IDENTEE only" tick per colour and on "Add another colour"; shop-only colours need no photos (progress and the photo
table skip them, so "48 of 48" stays). The server keeps every colour in every answer (the Studio, ready designs,
copies and orders need them); the customer's design room filters them out of its pickers, except the colour the
design is already in (an "Edit this design" copy of a Studio tee keeps its colour); the garment card's colour count
skips them. Mock-tested. Release -m (admin + shop + 2 backend files). Bottle Green already existed on the garment.

**Colour dots (27 Oct 2026, release -n):** the shop's swatch colours come from a name list (`utils/colours.js`), not
from the garment. Light Brown and Dark Brown were missing (both fell back to beige), and Grey / Pink / Yellow were
other shades. Added light brown, dark brown, charcoal melange, burgundy and set grey, pink, yellow to the garments'
hexes. The 11 SCENE Studio tees went on sale the same night in the client's colours only (light designs Grey / Light
Brown / Pink, dark designs Bottle Green / Dark Brown), in Men's and Women's T-Shirts, Oversized.

**Later:** the Studio's own art-library upload, a tee from a saved tee (duplicate), a print-ready check before every publish.

## 11. Shop your IDENTEE — collections, Unisex / Men / Women, dark colours, shop prices (30 Oct 2026, branch `feature/shop-collections`)

The client: "if the user clicks Shop your IDENTEE it should open a SCENE MOVIE PRODUCTS card; if the user clicks
that, Oversized and Round Neck separate cards. No separation of women and men — a filter: Unisex, Men, Women. Keep
only the dark colours and white. The user should know they can also customize this t-shirt. Round Neck ₹499,
Oversized ₹699. Shipping free." Answers to my questions: Royal Blue and Red stay; tees left with only light colours
are hidden for now (nothing deleted); free shipping only for Shop your IDENTEE (a mixed cart pays the usual).

- **Collections:** a tee's collection is the first part of its name ("SCENE · The One" → `scene`; no " · " →
  `none`). `/ready-made` shows a card per collection (four tees' pictures); `/ready-made/:collection`
  (`CollectionPage.jsx`) shows a card per style, then the tees. Names and words of a collection's card:
  `frontend/src/utils/shopRules.js` (`scene` → "SCENE Movie Products"). The menu's Shop your IDENTEE dropdown and the
  home page's card ("1 collection · 49 tees") list collections, not the Men's / Women's categories (those pages
  still work by their address).
- **One card per tee:** `GET /api/shop/products` groups a Studio tee by design + style, so an Oversized tee listed in
  both Men's and Women's is ONE card with its colours once. `gender` per card: listed for both → Unisex, else the
  category's wearer. New query `collection=` and `gender=unisex|men|women`; new facets `collections` and `genders`
  (the genders within the chosen style). The grid shows All / Men / Women chips when there is more than one; an
  all-Unisex style says "Unisex · made to fit men and women".
- **Dark colours only:** `server/utils/shopRules.js` `LIGHT_COLOURS` (Yellow, Mustard Yellow, Grey, Light Brown, Pink,
  Baby Pink, Hot Pink, Lavender, Sky Blue, Cream) are left out of the shop list, category pages (`DARK_ONLY`), the
  design page's colours and the copy step. The colours stay on the tees; deleting a name from the list brings it back.
  Live on 30 Oct this hides 80 tee-colours and 7 tees (6 women's Round Neck that had only light colours, and the
  Oversized Crown Collage).
  Then (same day, the client: "remove royal blue in round neck"): `HIDDEN_IN_STYLE` hides Royal Blue on Round Neck
  only (`shownInShop(colour, style)`, `SHOWN_IN_SHOP` for database queries); 10 men's tees lose it, none disappears.
  The colour filter now lists only the chosen style's colours (Round Neck no longer offers Bottle Green).
- **Prices:** a Studio tee costs its garment's price (Round Neck ₹499 struck ₹699, Oversized ₹699 struck ₹899) —
  `studioPrice` no longer adds the picture add-on; the shop list works the price out from the garment when it is
  read (so the products saved at ₹599 / ₹799 show right without re-publishing). A customer's copy (`fromReady`)
  pays the add-on only for a picture that is not one of the shop tee's own (`shopTeeAddOn`); the design room gets
  those pictures from `GET /api/customizations/:id` (`readyPictures`) and prices the same way.
- **Free shipping:** quote lines carry `shopTee` (a ready-made product, or a `fromReady` copy); an order of only those
  ships free (the state is still checked). Cart items now carry `fromReady`, so the order summary says "Free shipping".
- **Customize:** the product card has a "✎ Customizable" tag; the collection page says every tee can be customized
  and ships free; the design page has a "Make it yours" box with "Customize this tee" (was "Edit this design").

Tested on a throwaway database (port 27099) seeded from the live shop's 82 listings: 49 tees (25 Oversized, 11 men's,
13 women's Round Neck), prices 699/899 and 499/699, quotes (shop tee ₹499 free shipping; + own photo ₹599; design-room
tee ₹599 + ₹100; mixed cart of 2 pays ₹100, of 3 free), light-only tee page 404; pages at 375, 360 and 1366 wide.

**Home page (same day, the client: SCENE products after "Create your IDENTEE", good designed tees, "designed by" Quindl):**
- `HomeScene` (components/home/HomeSections.jsx) sits just above "What do you want on your tee?" (the client moved it up): a stone band with a
  film-strip edge, "SCENE Movie Products", an Oversized and a Round Neck card (from ₹699 / ₹499 → the collection page
  with `?style=`), ten tees (featured first — Admin → Ready-made → "Feature it" — then the newest; Oversized, men's and
  women's Round Neck take turns), each with "✎ Customizable", and "See all N tees". Only while the shop is open.
  It replaces the old "Featured tees" row lower down (the same tees twice).
- Footer (every page): a last line "Designed by quindl.com".
- Released live the same evening (-r). Then (-s): the home tees show White first (up to 4), Black (up to 3), at most
  2 Bottle Green, each design once (utils/homeScene.js, tests/homeScene.test.mjs); a card opens the tee in its colour
  (`?colour=` on the tee page). Backend: `etag` off and `Cache-Control: no-store` on /api — a browser that had opened
  the admin kept the admin's /api/settings/public, Apache's 304 has no Access-Control header, so the shop showed
  "Coming soon" in that browser.

## 12. Design room autosave + saved chats like ChatGPT (13 Nov 2026, feedback point 9 — not committed)

The owner: "the entire design room should be auto saved including the assistant" and "if they click the chat the
entire chat history is visible". Built on the working copy of `feature/vector-print` (not committed, not live).

- **Whole room kept on this device:** besides the tee, the room copy (`identee:room:v1:<garment>`) now keeps the step
  (Review comes back, with its sizes), the open print area, the whole chat (no more "last 80 messages"), the words
  typed but not sent (`identee:typed:v1:<garment>`), a 📎 photo picked but not sent (IndexedDB, `studio/roomFiles.js`),
  the team order's switch and empty rows, and undo/redo after a reload of the tab (sessionStorage). "Start designing"
  offers "Continue it" also for a chat with nothing on the tee yet, and Continue brings everything back.
- **Leaving while a picture is made:** the back arrow and My designs ask first; the browser warns also for "Photo of it
  worn". A request cut off by leaving says so, with Try again / Something else (+ My pictures for a picture job).
- **Saved chats:** the whole chat goes to the account (a long one stays under the server's 1,000,000 limit: old idea
  cards, then the oldest version pictures go — never messages; version pictures are 128 px now). Chats opens as a
  drawer from the left (86% wide on phones, 320 px on desktop; a tap on the dimmed chat or Esc closes it) and says how
  long chats are kept.
- **No lost or mixed-up chats:** every save carries a stamp (`at`, only goes up) — the server keeps the newer copy and
  answers 409 to an older one (`server/utils/chatStamps.js`). After a reload the page first looks at the account's copy:
  newer messages from another device come in; if both devices changed it, this device's version is kept as
  "… (this device)". Nothing is sent when nothing changed (opening a chat doesn't move it up the list). Chats left
  in a browser carry their owner: signing out clears the design room, and another customer's chats are never shown or
  moved into a new login. Storage full: other garments' room copies make way, then a shorter copy (the rest comes from
  the account); a visitor is told once.
- **Limits unchanged:** 20 chats per customer, 90 days after the last change — one constant each:
  `frontend/src/studio/chatStore.js` (CHATS_KEPT, CHAT_DAYS), `server/controllers/designChatController.js` (CHATS_KEPT),
  `server/models/designChatModel.js` (CHAT_DAYS). After changing CHAT_DAYS run `node scripts/updateChatExpiry.js`
  (dry run) then `--apply` (also gives old chats their stamp) — not run yet.
- **Server:** the chat save limit counts per customer (120 a minute), not per address.
- Tests: `frontend/tests/roomSave.test.mjs`, `frontend/tests/typedBox.test.mjs`, `server/tests/designChat.test.mjs`.
  Not yet checked in a browser (phone 360/375 and desktop) — see the steps in the hand-over.

## 13. Phone / browser Back steps back inside the design room (13 Nov 2026, feedback point 8 — not committed)

The owner: Back on the phone / browser left the design room at once. Now Back steps back inside it first. Built on the
working copy of `feature/vector-print` after §12 (not committed, not live).

- **What Back does:** the newest thing closes first: a zoomed concept sheet or "Change a part", then the worn photo,
  the "Added to cart" card, "Where should it go?", Find my size, the Save box, Review (back to Design, with the
  Assistant as it was), the colour & size menu, Chats, the phone's "Where to print" sheet, the Assistant, the open
  print area, and then the design step (back to the colour & size card). Only that first screen, with nothing open,
  lets Back leave the room, as before. Forward after Back opens nothing again.
- **How:** each step into the room and each panel or pop-up adds one step to the tab's history: the same address, marked
  `{ drBack: n }`. Something closed with its own ✕ / Cancel / arrow takes its step away quietly, so no Back press is
  a dead one. The logic is in `frontend/src/studio/backSteps.js`. It is wired in `DesignRoomPage.jsx`, and the chat
  pop-ups report themselves with `useBackLayer` (`SheetCard.jsx`, `AssistantCards.jsx`).
- **Chrome's rule:** Chrome's Back skips history steps a page adds without a tap. So a step is only added right after a
  tap, one per tap. A step not added yet (one tap that opened two things, a photo that arrived later, a reload) is
  added at the next tap. Until then one Back may close two things, but the room's own entry always shows the card. A
  room that opens straight into Design (reload, link) with no tap yet still leaves on Back, as before.
- **Addresses:** the room's in-place address changes (tidying ?new / ?color, Save → ?design=, a chat opened) keep their
  step. "The same tee again" of the same garment now opens in place. A Back step that lands on an older ?design=
  never loads that older design: the tee on screen stays and the address is corrected.
- **Not covered:** the flat 2D studio (no 3D). The "Start a new design?" question inside the colour & size card is
  untouched (owner's rule), so Back there still leaves the room.
- Tests: `frontend/tests/backSteps.test.mjs` (a simulated tab history with Chrome's skip rule). Not yet checked in a
  browser: real Android Chrome (Back button / gesture), iPhone Safari swipe-back, desktop Alt+← / mouse Back, and
  that Google Analytics / Meta Pixel send no extra page views for these same-address steps.

## 14. Phone keyboard no longer hides the Assistant's question box (13 Nov 2026, feedback point 4 — not committed)

The owner: on a phone the keyboard covered the Assistant's "Describe your idea…" box, so the customer couldn't see
what they typed. Built on the working copy of `feature/vector-print` after §13 (not committed, not live).

- **Why:** a phone's keyboard covers the screen without making the page shorter. Since 21 Oct the room is moved into
  the strip above the keyboard (`.dr-app[data-kb]`, `--vv-top` / `--vv-h`), but only when the phone sent a
  visible-area event, with the numbers of that one moment. iPhones send the keyboard's height and the page's slide
  late and in steps (above all the first time), sometimes with no event at the end, so the box could stay under it.
- **Now (`frontend/src/studio/keyboardFit.js`, used by `DesignRoomPage.jsx`):** after every tap on a box, focus, key or
  visible-area change, a phone measures the room again on every frame for 2 s — every time a box is used, not only
  the first. A tap on a box that already has the focus counts too (no focus event then). The keyboard only counts
  while a box to type in (or a list) has the focus, so the room is never left squeezed after it has gone (iOS 26).
  When it closes the page is held at the top while the keyboard slides away. Numbers are written only when they
  change. Laptops: one look per event, never fitted, as before.
- **Room for the box:** while the keyboard is up (phones only), the "Edit it by hand" link, the "pictures left today"
  line and the busy note hide, and the panel header is a little slimmer; all come back when it closes. The wait card
  in the chat still has Stop. The chat keeps its newest message in sight when it gets shorter or taller (keyboard,
  box growing), but not while a box inside the chat (team note, size card) is being typed in.
- **Testing on a real phone:** on the dev server only, `?kb=1` in the address shows a small line of the numbers at the
  top left (`inner`, `vv`, `top`, `y`, `box`, `kb`). Photograph it if the box hides again. Never in the live build.
- **Not changed:** `index.html` (no `interactive-widget`: iPhone Safari ignores it, and on Android it would lift the
  shop's bottom bar on every page). The room's top bar still shows while typing; hiding it would give small iPhones
  about 60 px more chat, but it is a visible design change and waits for the owner.
- Tests: `frontend/tests/keyboardFit.test.mjs` (a stand-in phone with late and missing events). Not yet checked on a
  real iPhone / Android phone.

## 15. Talk to the Assistant, and 💡 Suggest (13 Nov 2026, feedback points 5 + 6 — not committed)

The owner: "Talk to me for design" and "Suggestions from AI". Built on the working copy of `feature/vector-print` after
§14 (not committed, not live). More detail: docs/ASSISTANT_V2_PLAN.md, "Round 9".

- **Talking (point 5):** the customer taps 🎤 and speaks; the words appear in the box and are sent by themselves 1.5 s
  after they stop ("Sending what I heard… Wait"). Wait, or a tap on the words, stops the sending so a word can be
  fixed; Send then sends it and the answer is still read out. Only words heard without a mic error are sent.
- **Answers read aloud:** the answer to a spoken message (the first reply, then the concept titles when the sheet lands)
  is read with the phone's own free voice (`studio/voiceInput.js` `speak`), with "🔊 Reading my answer… Stop / Turn
  off" over the box. The speaker button next to the mic turns it on or off, remembered on the device
  (`identee:readAloud`). Typed messages are never read out. Closing the Assistant or opening another chat stops it.
  Tamil answers are read only where the phone has a Tamil voice; else they stay written.
- **Mic problems** (not allowed, no speech, no mic, no internet, Tamil not supported) now get a plain note over the box,
  ending with the keyboard's own 🎤 where that helps. After listening, a phone's keyboard no longer jumps up.
- **💡 Suggest (point 6):** in the new Assistant's box, in place of "✨ Improve my idea" (the old chat keeps Improve).
  The Assistant looks at the tee and offers 3 next steps as chips; nothing changes until one is tapped (the page drops
  any step the AI still sends). One chat message per tap. Hidden while words are in the box or a photo waits.
- **Browse ideas** with no sheets ticked in Admin now offers "Help me start (3 taps)" and this month's starters instead
  of "No ideas to browse yet".
- **Send button fix:** the box's row now wraps, so Send can never leave the box (it did on 360/375 px phones and in
  761–1279 px laptop windows while Improve showed). Phones up to 380 px get a tighter row (4 px gaps, 36 px 📎/🎤), so
  📎 🎤 EN 🔊 💡 Suggest ➤ fits one line, also with தமிழ். Server: one new brain rule and a stand-in answer for Suggest.
- Tests: `frontend/tests/round9.test.mjs` (16, with a stand-in browser voice) and one more in
  `server/tests/assistantBrain.test.mjs`. Not yet checked: a real phone's mic and voice (Android Chrome, iPhone Safari —
  an iPhone may play the answer quietly after the mic, or not at all with the silent switch on), and Suggest with the
  real AI (about ₹0.20 a tap, owner's OK first).

## 16. Try it on me uses the back design for a back photo (13 Nov 2026, feedback point 7 — not committed)

The owner: when the customer uploads a photo of their back in "Try it on me", the AI must put the BACK design on it
(it used the front). Built on the working copy of `feature/vector-print` after §15 (not committed, not live).

- **Why:** Review already takes a picture of each side of the tee (`shots`: front, back, left, right), but both AI
  buttons always sent the front one, and the AI instructions never mentioned a side. So a back photo got the front
  print, and "Photo of it worn" could never show a back print (a tee printed only on the back came out plain).
- **Try it on me:** the tap now opens a small question under the buttons, "Which side of you does your photo show?"
  with Front / Back / Cancel. The photo picker opens from the Front / Back tap itself (phones allow that). The page
  sends that side's picture of the tee and `side` to `POST /api/ai/tryon`. For the back, the instruction keeps the
  person seen from behind (not turned round), the words the right way round, and a plain back stays plain. It always
  asks, because the answer depends on the photo, not on the design.
- **Photo of it worn:** printed on the front and the back → the same question ("Show the tee from the front or the
  back?"); printed on the back only → the back straight away; anything else → the front, as before. From behind it
  uses the Studio's back pose (back to the camera, looking over one shoulder).
- **Unchanged:** the front instructions word for word, the price (still one AI picture per tap, the same daily
  count), and an older open page that sends no side (it gets the front). The question starts closed every time Review
  opens. It is not a Back step of its own (feedback 8): the phone's Back from Review goes to Design as before, so the
  history never moves at the moment the photo picker opens. The colour + size card is not touched.
- **Release:** put the server and the website live together (or the server first). A new page with the old server
  would send the back picture with the old "facing the camera" worn instruction.
- **Layout:** the question sits in line with the buttons above it; the three buttons (84 px each) fit one row in the
  296 px a 360 px phone leaves, and wrap rather than overflow. Desktop: the 380 px Review panel.
- Code: `frontend/src/studio/teeSide.js` (new), `DesignRoomPage.jsx`, `designRoom.css`, `services/aiService.js`
  (comments), `server/services/conceptSheets.js` (`teeSide`, `side` in `wornPrompt` / `tryOnPrompt`),
  `server/controllers/assistantController.js`. Tests: `frontend/tests/teeSide.test.mjs` (4) and one more in
  `server/tests/conceptSheets.test.mjs`. Not yet checked in a browser, on a real phone (the picker must open from the
  Back tap on iPhone Safari and Android Chrome), or with the real AI (owner's OK first, about ₹3 a picture).
- **Testing on the laptop:** start the server with `$env:AI_IMAGE_PROVIDER = "mock"; $env:FILE_STORAGE = "local"`
  in the same PowerShell window. `server/.env` has no FILE_STORAGE line but has the Cloudinary keys, so without it the
  result pictures would go to the real Cloudinary.

## 17. Front and back of the tee told apart at a glance (13 Nov 2026, feedback point 1 — not committed)

The owner: you should be able to tell the front of the tee from the back by looking at it; the front neckline must
sit lower than the back one. Built on the working copy of `feature/vector-print` after §16 (not committed, not live).

- **Why:** the bought Oversized 3D model has its front collar only 2.8 cm under the back one (a real crew neck is
  about 6–8 cm), so with one plain colour and the camera straight on, Front and Back looked the same. The small tees
  on the "Where to print" cards differed by one curve number: under 2 px on a card.
- **3D Oversized tee (and Oversized Crop, same collar):** `studio/neckDip.js` (new) lowers the front of the collar by
  3 cm in a round U when the model loads (full in the middle, nothing at the shoulders, fading out 15 cm down; the
  back half never moves). The front now sits about 6 cm under the back, like the Round Neck. Settings in
  `teeModel.js` (`neckDip`). The tee's size and middle do not change, so the Review, cart, order and admin mockup
  pictures (`MockupCamera.jsx`, `mockupCrop.js`) keep their framing and simply show the new neck.
- **Front prints:** the front anchors moved down 3 cm with the collar, so every front print keeps its distance from
  the collar seam (how the print team measures). On the 3D tee they show 3 cm lower against the shoulders. Print
  files, job cards and real print sizes do not change. The anchors stay 8 cm apart (`printFiles.js` EST_START).
- **Round Neck 3D:** not changed. Its front collar is already 4.9 cm under the back. Its 2D hanger photos are being
  redone separately and were not touched.
- **Cards ("Where to print", also the admin Studio):** one outline for both sides (the back collar); Front and Sleeve
  cards add the lower front neckline with the inside of the tee showing (darker band, a light line on dark tees).
  About 4 px deep on a 58 px phone card, 6 px on desktop. Card sizes and layout do not change; no print box is
  covered (the highest starts at y 46.6, the neck ends at 23).
- **Checked:** 8 tiny triangles (under 1 cm² together) at the collar seam turn over when the collar moves; none is
  the first thing seen from any of 42 camera directions (front, sides, above). The critic tried the same function on the live page (in
  memory): no specks in the light or dark studio. Not yet opened in a browser after the change.
- Code: `frontend/src/studio/neckDip.js` (new), `Room3D.jsx` (`useTeeGeometry`), `teeModel.js`, `AreaThumb.jsx`,
  `designRoom.css`. Tests: `frontend/tests/neckDip.test.mjs` (6, on the real model files).
- **Owner question:** is 3 cm deeper right, or a little more or less? (`neckDip.by`, one number for each tee.)

## Collection themes — each Shop your IDENTEE collection gets its own look (1 Dec 2026)

Branch `feature/collection-themes` (from main 3874e96). Not committed, not live. Built from the owner-approved mock
(Theme Studio v2) and the list "these are enough build it".

- **Admin → Shop your IDENTEE → Collection themes** (`/admin/shop-themes`, `pages/admin/shop/ThemeStudioPage.jsx`,
  tabs in `ThemeTabs.jsx`). A list of collections (Plain look / Draft / Live / Waiting for its dates), then one
  collection's editor:
  - **Start:** 6 free ready-made looks + the admin's own saved looks + "the AI's theme"; or the AI makes the whole
    theme, or 3 choices to pick from.
  - **AI:** whole theme (with or without a new banner), new words / banner / colours only, rewrite shorter / more
    festive / Tamil / Malayalam / Hindi, "tell the AI" with mood chips. The cost shows on each button and is recorded
    on the AI usage page (kind "theme"). When tees were added after the AI's theme, a notice offers to refresh it
    (or "keep it as it is").
  - **Colours & font** (6 colours with a live readability check, heading font, heading size), **Banner** (AI picture /
    own upload / plain colour, words left or centre, height, focus, darkness, gentle zoom), **Words** (banner words,
    selling points, filter bar title, closing line, Make-your-own and Story boxes, up to 6 questions).
  - All settings adds **Sections** (on/off + order), **Cards & effects** (card style, corners, back on hover,
    pattern, moving effect), **Offer** (strip with coupon and end date, days-left countdown, hides itself after the
    date), **Tees** (spotlight tee, up to 12 pinned tees, default order), **Where it shows** (collection page, Shop
    home card, each tee's page; Google/WhatsApp share title + text and the share link).
  - **Publish:** the page check (hard: words/button readable — Publish waits; soft: small words, heading length for
    a phone, tagline, offer dates, banner, share words) with Fix buttons; publish now or on dates (festival
    examples); earlier versions with Restore; private preview link for a phone; copy to another collection's draft;
    save as a ready-made look; back to the plain look.
  - Undo / redo (Ctrl+Z / Ctrl+Y), Simple / All settings, the draft saves itself.
  - **Preview:** the REAL shop page in a frame (laptop 1280 px or phone 390 px), showing the draft as it changes
    (postMessage to `utils/useShopTheme.js`); Collection page / Shop home / Tee page / Before-after slider (the two
    pages scroll together).
- **Shop:** `CollectionPage.jsx` draws the theme's sections around the shop's own tee grid (`components/shop/theme/`);
  the Shop home card (`ReadyMadePage.jsx`) and a strip on tee pages (`ReadyDesignPage.jsx`). Pinned tees come first
  (`?pin=` in `shopController.js`). No theme = the page exactly as before.
- **Server:** `models/shopThemeModel.js` (draft, live, schedule, versions ≤20, preview token, the tees the AI saw),
  `utils/shopTheme.js` (cleanTheme — every value checked; the page check), `services/shopThemeService.js` (the AI
  looks at a 4×4 sheet of the tees; banner 16:9 2K → 1920×1080 in uploads/shop-themes), `controllers/
  shopThemeController.js`. Public: `GET /api/shop/themes` (cached 60 s, cleared on publish), `/themes/preview/:token`,
  `/themes/share/:key` (WhatsApp preview, then the collection). Admin routes under `/api/studio/shop/themes`.
- **Tests:** `server/tests/shopTheme.test.mjs` (8), `frontend/tests/themeLook.test.mjs` (4: presets readable, the
  website's check = the server's, offer days). Full suites: server 300/300, frontend 384+4. Both websites build.
- **Browser check (1 Dec, laptop test DB, watched):** list → editor; ready-made look, words, offer strip
  (countdown), pinned tees, Where it shows, Shop home card, tee page strip, before/after (slider + scroll together),
  page check blocks Publish (words 1.2) → Fix → Undo, publish → customer page themed (title = share title), Use the
  plain look → customer page plain, Restore a version; customer pages at 375 / 360 / 1440, admin at 375 + 1440.
  Fixed during the check: pins now match by design name (a design pinned on Oversized leads on Round Neck too);
  the preview frame's messages went to the wrong address on the laptop (scroll together failed); the Shop home card
  was 488 px in a 400 px column and its button words were unreadable; the editor's top bar hid under the admin
  heading; phone buttons ≥ 40 px and typing boxes 16 px.
- **Real AI run (1 Dec, owner's yes, laptop):** "Make the whole theme" on AYYAPPA — 44 s, ₹5.45 (one 2K banner:
  a misty forest hill shrine path with lamps, no words or people; Marcellus, temple arches, gold frames). It made up
  fabric facts ("100% Breathable Cotton", "pure black cotton"), so every AI prompt now has a facts rule
  (`factsRule` in `services/shopThemeService.js`: no fabric / material / quality / fabric-colour claims; selling points
  only from true facts — customizable with name, words or a photo; printed one by one when ordered; the collection's
  real styles), and the page check warns (never blocks) when any words make such a claim. Checked with "New words"
  (₹0.2): "Custom names and photos · Printed just for you · Round neck and oversized", no claims, 9 of 9 checks fine.
- **GTA check (1 Dec, laptop, real AI):** 3 choices, New colours, Shorter, More festive, Tamil, Malayalam, Hindi and
  "Tell the AI" all worked at ₹0.2 each (₹1.8 in all; the ask kept the banner, so no ₹5.5 picture). Game and brand
  names (e.g. "Vice City") are ALLOWED — the owner's call: no block, no AI retry, no "never use brand names" rule.
  Free parts checked on GTA: own banner upload, words centre / tall / darkness, Sections off / on / move up,
  cards (framed, square corners), palm-lines pattern, sparkles, a FAQ question, spotlight tee, save + use + delete a
  ready-made look (asks first), copy to AYYAPPA (asks first; spotlight and pins start empty), publish on future
  dates (customers still see the plain page) and on dates that include today (themed, after the 1-minute cache),
  the new-tees notice + "Keep it as it is" (gone after reload). Customer GTA page with the theme fine at 375 / 360 /
  1440 (the GTA "Put yourself in GTA" box and "Ready GTA style designs" heading read well on the dark theme).
  Small fixes: the spotlight list has a name for screen readers; the dates toast says a change can take a minute.

## Halftone designs from the Assistant (1 Dec 2026, branch feature/halftone-assistant)

A customer who types "halftone" (also "half-tone", "half tone") gets a real halftone design: the shading is made of
even round ink dots and the tee shows between them, like a screen print or an old comic.
- **How:** the picture AI draws the design with SMOOTH shading (it is never told the word "halftone" — it would draw
  its own uneven dots), then `server/services/halftoneArt.js` turns the shading into dots on a 45° screen, about 150
  dots across the picture. The tone decides the dots: on a dark tee the light parts (cream, white) print solid and the
  mid-tones (an orange, a red, any shading) become dots of their colour; on a light tee the other way round. Thin
  lines and letters stay clean; every pixel is fully solid
  or fully clear, so the print file prints exactly what the customer sees. About 1–5 s per 4K picture, no AI cost.
- **The customer's words:** "one colour" / "monochrome" / "black and white" = one ink (the colour named — "in gold",
  "cream" — else light ink on a dark tee, black on a light tee); "big dots" / "fine dots" change the dot size.
- **Where:** new drawings, the Draw card (new "Halftone" style under Street & retro), a photo redrawn as art, a new
  design inspired by a photo, a copied print ("copy it in halftone"), concept sheets and their pieces ("2 in
  halftone"), matching pieces of a halftone picture, changes and fixes. When the message says halftone, every
  picture the Assistant's answer makes is Halftone, whatever style its brain picked.
- **Changes:** each halftone picture keeps its smooth copy (`source` in My pictures); a change or fix starts from that
  copy and is dotted again, so dots are never drawn over dots. "Remove the halftone" takes the dots off.
- **Not in:** the admin's Studio and the collection maker (they don't run the dot step, so the style isn't offered
  there). Prepare for print enlarges the dotted picture as it does any other (no special handling yet).
- **Real run (1 Dec, laptop, ~₹33):** tiger drawn (first rule kept flat colours solid — no dot look — so the tone rule
  above replaced it), a green-eyes change (the Assistant made a 3-concept Halftone sheet), concept 3 made (dotted, its
  smooth copy kept), a photo as a one-colour cream portrait (found the customer's words were not sent with a photo —
  fixed: the photo plan carries them as `asked`). The Assistant's own words ("dot shading") are kept from the picture AI
  too. Known: several photos in one message don't carry the words yet.
- **Pink edge fixed (1 Dec):** the AI paints a glow as a fade INTO its magenta background (green → dusty → pink, ~200 px
  wide at 4K); the cut-out clears only plain magenta, so the fade stayed as solid pink pixels and the dots made a ring
  of pink dots. `unmixKeyFringe` (in halftoneArt.js, run before the dots, Halftone pictures only) finds each fade as a
  run of pixels that gets pinker step by step, takes the run's starting colour as the glow's true colour, takes the
  magenta out and makes the pixel as see-through as its magenta share — the glow now fades to the tee. Checked free on
  the real piece (279,819 pink dot pixels → 28,563, the rest are small pink specks inside white fur that were there
  before and are not a fade) and on 5 other real designs: 2 unchanged (no pink), mountains unchanged, the coordinates
  badge 0.09%, a man's portrait 0.9% (the pink light the AI put along his tee's edge). Rules that keep other designs
  safe (each one found the hard way): the colour is read from the picture, never guessed; a run joins only by small
  steps (a fade, not the edge between two colours); a run counts only if it ends clearly pink; under a 5% share nothing
  is touched; whites stay solid. Done on a small copy (~1.3 s, little memory). Left: a glow piece cut off from its
  colour by other artwork can keep a few peach dots. One real run after the fix (₹8.7, "make the green glow wider and
  softer" on the tiger): the smooth drawing came with 458,979 pink pixels, the dotted design has 20,681 (specks) and no
  pink ring on the tee.
- **The same fix for every new AI design (1 Dec, branch feature/pink-edge-all-designs):** a normal (not halftone)
  design with a glow had the same pink ring, only softer. `cutOutPlainBackground` now runs `unmixKeyFringe` itself, on
  the magenta key only, so every new design gets a glow that fades to the tee: the customer's designs
  (makeAiDesign), concept pieces and matching pieces (Assistant), the admin Studio's new pictures and the parked
  collection maker. And the print copies (the owner's separate yes, 1 Dec): the 4K copy Prepare for print makes of
  an under-4K design (`makeAiPrintCopy`, with its second clearing `clearKeyColour`) and of a Studio picture
  (`enlargeStudioPicture`) is drawn on magenta again, so its glow fades into magenta again — it goes through the same
  cut-out, or the print would keep the ring the screen no longer shows. Nothing else in Prepare for print changes. A
  glow is now partly see-through, so the print recipe treats it as it treats any soft part (dots). Designs and print
  files already made are not changed. Checked free on the real tiger as a normal design (458,979 pink pixels →
  21,046, on a black and a white tee: test-pictures/halftone-real-1dec/normal-design-before-after.jpg), then one real
  run (₹8.7, "remove the halftone dots, keep the soft green glow"): a normal design with 0.16% pink-tinted pixels
  (specks), no ring on the tee (realrun-normal-design.jpg). The print copy itself was not run with the real AI (the
  mocked print-copy tests pass). Working copy ~1200 px: about 1.8 s on a 4K picture, and only when the picture has
  pink in it. Tests: 2 more in `cutout.test.mjs` (317 in all).
- Tests: `server/tests/halftoneArt.test.mjs` (10) and `halftoneRequests.test.mjs` (5, through the real request with
  the free stand-in picture maker); website style / photo words tests updated.

## A copied tee photo is laid out as on that tee (4 Dec 2026, branch feature/photo-copy-placement)

"Copy the design" on a photo of a tee (a chest logo and a scene along the hem) put the whole copy on the print area as
one picture, its parts wherever the picture AI had drawn them in the frame: the chest logo at the stomach, the hem scene
above the hem. The owner, on the laptop: "same mistake occuring the image on the chest is not on chest" — the concept
sheets had it on 21 Nov, and only that route (makeDevelop) cut a side into parts and measured them.

- **Now:** `makeAiDesign` takes `layout` ("front" / "back"), `layoutCm` and `freePlaces` with a copy. The copy is cut
  into its parts (`splitParts`), each part is found on the CUSTOMER'S PHOTO (`measureParts`, photo mode) and comes back
  in `images[i].parts` with its place on the tee; the page (`chatPhotoMake`) puts each one there, a free print of its
  own (`partsAsSpots`) — the same as a concept's laid-out side. The earlier prints of that side's layout are replaced.
- **When:** `copyIsTeeSide` (assistantV2.js) — the job is copy, onto ONE of a side's big areas (Centre Front, Full
  Front, Full Back, Centre Back), and the photo reading saw a garment (its `seen` / `design` words; `seen` now travels
  with the plan). A logo for the left chest, a poster, a sticker: on its print area as before, and no measuring
  (about 10 s and one chat message's cost). A photo that turns out not to show that side: the copy goes on whole.
- **Found by the replay (real reading, the stand-in picture):** the reading answered for the scene alone, and
  `toTeeMeasure` gave part 2's box to part 1 too (it fell back to the answer's ORDER for any part with no number) — a
  logo as big as the scene, on top of it. That rule was there before today and is on the concept route too. Now: by the
  parts' own numbers; by order only when none is numbered. Also: a small photo (under 1024 px) is shown to the reader
  enlarged — it then found the logo; and a part still not found is placed from the found parts and the copy's own
  layout (`placeFromLayout`, marked `guessed`), not by the drawing's frame.
- **Replay result (laptop, ~₹1 of chat messages, no new picture):** the same two photos, the plan's own default
  (Centre Front): Front 1 the logo 12.5 × 11.8 cm, 5 cm below the collar, 8.6 cm to the wearer's left; Front 2 the scene
  38.7 × 26.9 cm from 28.2 cm down — as the tee made from words (13.2 × 12.6 at 5.9 / 9.8; 43 × 28.5 at 27.8).
- Not done: a full run with new pictures (front and back); a halftone copy is not laid out; the plan still proposes
  Centre Front for a whole front.
- Tests: `server/tests/photoCopyLayout.test.mjs` (4, through the real request), 1 more in `photoMeasure.test.mjs`,
  1 more in the website's `assistantV2.test.mjs`. Server 322, website 392.

## IDENTEE Wall — customers post their own designs, Pinterest-style (4 Dec 2026, branch feature/identee-wall)

What the owner asked for: "another feature which is like pinterest … where the users can upload the designs … the same
how pinterest functions". Decided with the owner: the name **IDENTEE Wall**; a design shows to others only **after the
admin approves it**; the first version has likes, save to boards, follow people and comments; every design has a
**"Put this on my tee"** button (the poster agrees to that with a tick); no re-posting (saving to a board is enough).

- **For customers** (`/wall`, in the top menu, the footer and a fifth tab on phones — only while the switch is on):
  - `/wall` — the feed in columns (2 on a phone, up to 5 on a wide screen), tabs New / Most liked / Following, a search
    and tag chips. The view is in the address (`?tab=&q=&tag=`), so it can be shared and Back returns to it.
  - `/wall/d/:id` — one design: Like, Save (to a board, made on the spot, public or "only me"), Share, Follow the
    maker, comments, Report, "More like this", and **Put this on my tee** (opens the Design Room on a new tee; after the
    usual colour-and-size screen it asks "Where should it go?" — `wallPictureFrom` → `PlaceSheet`).
  - `/wall/u/:id` — a maker's page (first name only, never email or phone), `/wall/b/:id` — a board,
    `/wall/me` — my designs with their state ("Waiting for approval", "On the Wall", "Not approved" + the reason) and
    my boards.
  - Post a design: a picture from the device or from My pictures, a title, an optional line and up to 5 tags, and the
    tick "this is my own design, anyone may put it on a tee". Browsing needs no login; everything else does.
- **Rules** (`server/services/wall.js` `WALL_LIMITS`): 10 posts a day, the picture at least 600 px on its longer side,
  60 comments a day, 50 boards; comments wait for approval too; the owner can delete their own design; a customer's
  picture file is never deleted from uploads (it may be on a saved tee or an order).
- **For the admin** — Storefront → **IDENTEE Wall** (`/admin/wall`): Waiting / On the Wall / Not approved / Comments /
  Reported, each with its count. Approve, "Don't approve" or "Take it down" with a reason the customer reads (ready
  reasons or your own), Delete for good, approve or hide a comment, clear a report. The admin sees the poster's name
  and contact; customers never do. A new post puts a 📌 in the admin's bell.
- **The switch** — Settings → General → "IDENTEE Wall is open" (`general.wallOpen`, **off** by default). Off: customers
  see no link and a "coming soon" page; the team ("Test as a customer") can still post and approve, to fill the Wall
  before it opens. The server keeps the same gate (`wallGate`).
- **Code**: server `routes/wallRoutes.js` (30 routes under `/api/wall`), `controllers/wallController.js`,
  `controllers/wallAdminController.js`, `services/wall.js`, models `wallPost/Like/Board/Save/Follow/Comment/Report`;
  uploads go to `uploads/wall/` (`uploadWallPicture`). Website `src/wall/` (helpers, grid, sheets, `wall.css` with
  `wl-` classes), `src/pages/wall/` (5 pages), `src/pages/admin/wall/WallModerationPage.jsx`,
  `services/wallService.js`, `utils/wallOpen.js`.
- **Checked**: server tests `wall.test.mjs` (11; 328 in all), website tests `wall.test.mjs` (10; 401 in all); a real
  run against the laptop backend and test database (57 checks: posting, approval, likes, boards, follow, comments,
  reports, limits, the switch); both builds (shop and admin); and on screen on the laptop at laptop width, 375 and
  360: feed, design page, like, follow, save to a new board, comment, report, post (too-small picture refused, the
  tick asked for), My Wall, a maker's page, the admin lists, the switch off as a customer, and Put this on my tee
  (the tiger went onto Full Back with all the edit tools). Found and fixed on screen: the maker had no comment box on
  their own design; a back link wrapped onto two lines; pale designs were hard to see on the admin page.
- **Not done / to know**: no AI is used anywhere in the Wall (no cost). Not tried on a real phone or signed out in
  the browser (signed-out reads are covered by the real run). No home-page teaser yet. A design put on a tee is not
  marked on the order as "from the Wall". Going live needs the backend + shop + admin files (no `npm ci` — no new
  packages), a Restart, then the Settings switch when the Wall has enough designs.

## Add a tee: the AI suggests where the design prints (4 Dec 2026, branch feature/ai-placements)

The owner: "if we upload the designs the AI itself should suggest what are the multiple possible positions the design
can be kept and from that the admin can select the good t-shirts and make the tees and make live in the shop".

- **Where**: Admin → Shop your IDENTEE → **Add a tee** → step 3 "Where it prints" → **AI: suggest places**.
- **How it works**:
  1. The website first works out, for free, which places each added picture fits on the first ticked style: sharp
     enough (150 dots per inch or more at the printed size) and not tiny in a wrongly shaped area (it must cover 30%
     or more of the area, so a square picture is not put in a thin strip). The places left out are listed under
     "Places left out".
  2. The AI (Gemini, one look ≈ ₹0.2, recorded on the AI usage page as kind `placement`) sees the pictures and those
     places (with sizes in cm) and suggests 4–6 different layouts, best first, each with a title, a plain reason and
     a few words for the tee's name. One picture may be used twice (small chest mark + big back). Its answer is
     checked: only the listed places, one per side (front / back / sleeves), no repeats, six at most.
  3. Each layout is pictured on the style's hanger photo in its first ticked colour (free, the same camera as "See it
     on the tee"). Click the pictures to see them big.
  4. The admin ticks the good ones, may rename each ("Tiger – Big Back"), or **Change places** by hand (the title
     follows the new places; "See it on the tee" redraws it). **Suggest more** keeps the ticked ones and adds new.
  5. **Make** makes each ticked layout as its **own tee** (its own family), in every ticked style and colour, as
     drafts — **Check and show** puts them in the shop, as before. With nothing ticked, Make uses the places picked by
     hand (unchanged). Same names are refused; a layout already made in a style is skipped.
- **Code**: server `services/shopPlaces.js` (prompt, checks, laptop stand-in), `controllers/shopPlacesController.js`,
  route `POST /api/studio/shop/places` (admin, 12 a minute), AiUsage kind `placement`. Website
  `src/studio/shopPlaces.js` (the free check, layout → tee, names), `src/pages/admin/shop/AiPlaces.jsx` (the cards,
  `ap-` classes in `shopEasy.css`), Add a tee (`ShopAddPage.jsx`), `studioService.suggestPlaces`.
- **Checked**: server tests `shopPlaces.test.mjs` (5; 338 in all), website tests `shopPlaces.test.mjs` (8; 410 in
  all), lint; on screen on the laptop with the stand-in AI (AI_CHAT_PROVIDER=mock, no cost): suggest, pictures on the
  tee, tick, rename, same-name refusal, Change places + redraw, Make 2 tees → Check and show (right names, places,
  colours, separate families, still drafts), the big view, 375 and 360 wide. Found and fixed on screen: a name
  tidy-up removed every letter "s"; a changed layout kept its old title.
- **Real AI run** (4 Dec, laptop, ₹0.2, one look recorded as `placement`): on the neon tiger head (2987×3319 PNG)
  the AI saw "a fierce roaring tiger head illustration with neon green glowing eyes and halftone accents" and
  suggested 5 tees — Centre Chest Statement (top pick), Chest Badge and Big Back, Oversized Back Graphic, Full Front
  Roar, Left Chest and Sleeve — each with a fitting reason; all 5 drawn on the tee correctly. Its name endings were
  "Back Print Combo" and "Full Back", so the prompt now asks for 1–4 words saying WHERE it prints ("Chest + Back");
  that wording change is not yet seen in a real run.
- **Not done / to know**: only on **Add a tee** (not Add many tees yet). The first picture of a run can take ~30 s
  when the style has no hanger photo for that colour (the 3D tee loads first).

## IDENTEE Wall: only finished tees, ordered as they are (4 Dec 2026, branch feature/wall-tees)

The owner: "the uploaders can only upload the mock t-shirts with their designs … they send all the designs needed for
printing to us but for other users only the t-shirt mock up … the other user cannot make any changes, they can only
change the sizes and they can order or add to cart. If other users added their design to cart or ordered their design,
mail them … for transparency … this motivates them."

Their choices: post from My designs AND from their own tee pictures, but always with 4K print files; the cart email once
per customer; the email never names the customer; only tees on the Wall (picture posts hidden; remove any that exist).

**Posting (Wall → Post a tee, or My designs → Post to the Wall)**
- From My designs: the Design Room's tee pictures are shown. Every picture on the tee must be 4K (longer side at least
  3,840 px — the same 4K as Prepare for print). A smaller one needs its 4K print file: the same picture, the same shape
  (within 3 %), kept as the element's printSrc (the tee looks the same, the print files use the 4K one). Words need nothing.
  Team designs can't be posted; one post per design.
- My own tee pictures: style + colour (not shop-only colours), then front and/or back: a picture of the tee (at least
  600 px, shown to everyone), the 4K print file (only the team sees it) and where it prints (the garment's print areas).
  The print file fills its area, centred, from the top (services/wall.js fitPrint).
- Files go up one at a time (POST /api/wall/files?kind=print|mockup, up to 60 MB) into the customer's own folder
  (uploads/wall-print/<user id>/ or uploads/wall/<user id>/); a post may only use the maker's own files (ownWallFile).
- The post keeps its own locked copy of the tee (Customization with wallSource + fromWall, hidden from My designs) and
  waits for the admin as before. Admin → IDENTEE Wall shows each tee's pictures, style, colour and its print files
  (4K mark, size, "sent by the maker" or "the design's own picture", Open). Older picture posts can't be approved —
  only deleted; customers never see them (ON_WALL = approved + kind "tee" everywhere).

**Ordering (the tee's page)**
- Pictures of each side, the price (garment price + the picture add-on, as Create your IDENTEE), sizes with quantities,
  Add to cart / Buy now. POST /api/wall/posts/:id/copy gives the buyer their own copy (fromWall, made once, used again
  until ordered), then the normal design cart / Buy now. "Put this on my tee" is gone.
- A Wall copy can't be changed: PUT / duplicate / email refuse it (WALL_LOCKED), GET gives the buyer only where things
  print (lockedView — no picture or print-file addresses), the Design Room sends it back to its Wall page, My designs
  leaves it out, the cart and the design preview link to the Wall page instead of the Design Room.
- The checkout sells it only while the Wall is open (the team always) and while the post is still approved on the Wall.

**Telling the maker (services/wallSales.js)**
- Add to cart: an email the first time each customer adds it (WallBuyer row, unique post + buyer); never for the maker's
  own tee. Order: an email on every real order with the number of tees (test orders tell nobody and count nothing).
- The email never says who: "Someone added your design … to their cart" / "Someone ordered 2 tees of your design",
  with the tee's picture, the count so far and a link to the post. The maker also sees "In N carts · M ordered" on My Wall
  and on their tee's page.

Tests: server tests/wallTees.test.mjs (12) + wall.test.mjs updated; website tests/wall.test.mjs (tee form, 4K, sizes).

**Laptop browser test (4 Dec 2026, all passed)** — posted the GTA tee from My designs (a wrong-shape and a small file
refused, the 4K files taken) and a tee from own pictures (front + back); the admin page showed both with their print
files and approved them; a customer saw only the 2 tees (older picture posts hidden), added 2 M + 1 L (one email to the
maker, no name), added 1 XL again (no second email), ordered with COD (one "Someone ordered 4 tees" email; the order's
copy prints from the maker's 4K files; counts 1 cart · 4 ordered on My Wall, the tee page and the admin card). The copy
can't be changed (403) and its read gives no picture or print-file addresses. Phone 375/360 and desktop measured.
Found and fixed in the test: the Design Room skipped its server check when the browser kept a draft under the same
address (the room puts the address's id on the customer's earlier draft) — a separate check now always asks the server,
and for a Wall tee lets the draft go of that id (the customer's own earlier work is kept) and goes to the Wall page.
Also: closing the post form takes ?post= off the address; the cart's heading says "IDENTEE Wall tee"; the admin card
says "Oversized Tee · Black"; the maker's line on the tee page says when the emails come.
Not part of this work: the shop header is 8 px wider than a 375/360 phone (already so on other pages).

**Sleeves on own tee pictures (5 Dec 2026, branch feature/wall-sleeves)** — the owner: "In my own tee pictures there is no
slots for sleeves". My own tee pictures now has Left sleeve and Right sleeve too (services/wall.js OWN_SIDES), each with a
4K print file (needed) and a picture of the sleeve (OPTIONAL — the owner's choice; shown with the tee's pictures when
given). A sleeve has one print area, so it is picked when the print file is sent. Something must show the tee: a sleeve
without a picture needs a front or back picture. A style with no sleeve areas shows no sleeve boxes. Admin print-file
lines say a sleeve once ("Left sleeve · 4096 × 3123 px"). Tests: server wallTees (13), website wall.test.mjs. Laptop
browser test passed: front + left sleeve (no picture) + right sleeve (with picture), small file refused, admin showed
3 print files, approved, the tee page shows Front + Right sleeve; 375/360/desktop.

**4K print files only after an order (7 Dec 2026, branch feature/wall-files-on-order)** — the owner: "dont ask [4K
pictures]. Ask only the t-shirt mockup. When any user ordered the t-shirt we'll get the 4k picture … Because we want to
store all designs it requires more space". Posting asks for the tee's pictures and where each side prints only (sleeves:
ticked, picture optional); from My designs nothing more at all. Each print the maker still owes is marked on the post
(prints[].wait = "own" | "bigger", index, place) and on the tee's elements (waitFile): "own" = the maker's own tee, no
picture until the file comes (no src); "bigger" = a My designs picture under 4K (it keeps its picture). The price is the
same (aiPricing counts a waiting picture). On the first real order (services/wallSales.js tellOrder) the maker's order
email also asks for the 4K file(s) — within 2 days, at least 3840 px — with a link to /wall/me?files=<tee>; a maker
ordering their own tee gets only the ask; a test order asks nobody. My Wall shows "Send the print file(s)" (FilesSheet:
each file sent as picked, the same 4K/shape checks; POST /api/wall/posts/:id/files) — the files go on the locked tee and
every buyer's copy (putTeeFiles; an own tee's picture is fitted to its print area by the file's shape; a picture the
admin already prepared keeps it), so they are sent once for all orders; the team gets a notification when all are in.
The maker can't take the tee down while an order waits for its files. Admin: the Wall card shows "4K to come" lines,
when the maker was asked, and "Ask the maker now/again" (POST /api/wall/admin/posts/:id/ask-files; a maker with no email:
the phone number is shown). The order's print-files window shows the waiting box with "Ask the designer again"; an own
tee blocks Send/Download (and the print guard refuses Prepare); a "bigger" picture is left out of Prepare all and Send
asks before preparing it from the small picture. The day's print sheets leave a waiting tee off with a warning. Tees
posted before keep their 4K files. When the team asks before any real order, the email, My Wall and the send window
don't say "ordered" (makerFiles.ordered / makerEmail ordered:false). Tests: server wallTees (17), website wall.test.mjs.
Laptop browser test 7 Dec: own tee (order → ask → small file refused → partial → all in → admin window unlocks) and a
My designs tee (3 pictures under 4K → ask → wrong-shape file refused → 3 right files in), at 375/360/desktop.
