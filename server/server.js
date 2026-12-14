import dotenv from "dotenv";
dotenv.config();
import path from "path";
import express from "express";
import connectDB from "./config/db.js";
import morgan from "morgan";
import userRoutes from "./routes/userRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import deliveryRoutes from "./routes/deliveryRoutes.js";
import transactionRoutes from "./routes/transactionRoutes.js";
import bannerRoutes from "./routes/bannerRoutes.js";
import categoryBannerRoutes from "./routes/categoryBannerRoutes.js";
import subscriptionsRoutes from "./routes/subscriptionRoutes.js";
import offerRoutes from "./routes/offerRoutes.js";
import shippingRoutes from "./routes/shippingRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import waitlistRoutes from "./routes/waitlistRoutes.js";
import designChatRoutes from "./routes/designChatRoutes.js";
import myPictureRoutes from "./routes/myPictureRoutes.js";
import collectionRoutes from "./routes/collectionRoutes.js";
import readyDesignRoutes from "./routes/readyDesignRoutes.js";
import studioRoutes from "./routes/studioRoutes.js";
import printFileRoutes from "./routes/printFileRoutes.js";
import { uploadsRouter } from "./utils/uploadsServer.js";
import enquiryRoutes from "./routes/Enquiryroutes.js";
import customizationRoutes from "./routes/customizationRoutes.js";
import { notFound, errorHandler } from "./middleware/errorMiddleware.js";
import garmentColorImageRoutes from "./routes/garmentColorImageRoutes.js";
import garmentTypeRoutes from "./routes/garmentTypeRoutes.js";
import artCategoryRoutes from "./routes/artCategoryRoutes.js";
import artDesignRoutes from "./routes/artDesignRoutes.js";
import settingRoutes from "./routes/settingRoutes.js";
import { checkMaintenanceMode } from "./middleware/maintenanceMiddleware.js";
import { waitForDatabase } from "./utils/dbReady.js";
import cors from "cors";
import "./utils/subscriptionCron.js";
import "./utils/razorpayInstance.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import groupPollRoutes from "./routes/groupPollRoutes.js";
import shareRoutes from "./routes/shareRoutes.js";
import { shareDailyCap } from "./utils/scShareCap.js";
import wallRoutes from "./routes/wallRoutes.js";
import { prepareBackgroundRemoval } from "./services/backgroundService.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import shopRoutes from "./routes/shopRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { razorpayWebhook } from "./controllers/orderControler.js";
connectDB();
const app = express();
// Behind nginx/a load balancer set TRUST_PROXY=1 so req.ip is the real client
// IP — otherwise every visitor shares one IP and per-IP rate limits misfire.
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
} else {
  // not set: trust only a proxy on this same machine (the web server in front of the backend on the live server
  // forwards each request from 127.0.0.1 with the visitor's address) — so the per-visitor limits (contact form 5 per
  // 15 min, login codes) count each visitor, not everyone together; a request from outside can't fake its address
  app.set("trust proxy", "loopback");
}
// Which website addresses may call this API. On the live server: CORS_ORIGIN in .env, comma-separated, e.g.
//   CORS_ORIGIN=https://identee.co.in,https://www.identee.co.in
// The local dev addresses are always allowed while NODE_ENV is not "production".
const DEV_ORIGINS = ["http://localhost:5173", "http://localhost:5174"];
const allowedOrigins = [
  ...String(process.env.CORS_ORIGIN || "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean),
  ...(process.env.NODE_ENV === "production" ? [] : DEV_ORIGINS),
];
if (process.env.NODE_ENV === "production" && !process.env.CORS_ORIGIN) {
  console.warn("⚠️  CORS_ORIGIN is not set — the website will not be able to call the API. Set it in .env.");
}
const corsOptions = {
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};
app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

// The shop and the admin site ask for the same answers (e.g. /api/settings/public). A browser that opened both kept
// the admin's copy, re-checked it, got Apache's "304 Not Modified" — which carries no Access-Control header — and
// refused it on the shop: the shop showed "Coming soon" (30 Oct 2026). So: no ETags (no 304s), and API answers are
// not kept unless a route says so (a few public lists keep theirs for a minute).
app.set("etag", false);
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
// every API request waits for the database while the backend is starting (utils/dbReady.js, 13 Nov 2026)
app.use("/api", waitForDatabase);

// Razorpay webhook needs the exact raw body for its signature, so it is
// mounted before express.json.
app.post(
  "/api/orders/razorpay/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  razorpayWebhook,
);

// The biggest normal request is saving a design with its 4 tee pictures (at most ~4.3 MB); photos and bulk files
// come as uploads, which have their own limits. It was 500 MB — a request that big could slow or crash the
// server (21 Oct 2026).
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ limit: "15mb", extended: true }));

app.use(checkMaintenanceMode);

if (process.env.NODE_ENV === "development") {
  app.use(morgan("dev"));
}

app.get("/", (req, res) => {
  res.send("Backend is running!");
});
app.use("/api/products", productRoutes);
app.use("/api/settings", settingRoutes);
app.use("/api/users", userRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", bannerRoutes);
app.use("/api/categorybanner", categoryBannerRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/shop", shopRoutes);
app.use("/api/delivery", deliveryRoutes);
app.use("/api/subscriptions", subscriptionsRoutes);
// app.use("/api/users", subscriptionPaymentRoutes);
// app.use("/api/transactions", transactionRoutes);
app.use("/api", transactionRoutes);
app.use("/api/offers", offerRoutes);
app.use("/api/enquiry", enquiryRoutes);
app.use("/api/shipping", shippingRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/waitlist", waitlistRoutes); // "Notify me" (22 Oct 2026)
app.use("/api/chats", designChatRoutes); // the design room's saved Assistant chats (23 Oct 2026)
app.use("/api/my-pictures", myPictureRoutes); // "My pictures": earlier AI pictures and photos (23 Oct 2026)
app.use("/api/collections", collectionRoutes); // Admin → Collection maker (25 Oct 2026)
app.use("/api/ready-designs", readyDesignRoutes); // Shop your IDENTEE's ready designs (25 Oct 2026)
app.use("/api/studio", studioRoutes);
app.use("/api/print-files", printFileRoutes); // print-ready pictures + Send to print team (6 Nov 2026) // Admin → Studio: a tee designed by hand, AI pictures on request (25 Oct 2026)
app.use("/api/customizations", customizationRoutes);
app.use("/api/garment-images", garmentColorImageRoutes);
app.use("/api/garment-types", garmentTypeRoutes);
app.use("/api/art-categories", artCategoryRoutes);
app.use("/api/art-designs", artDesignRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/groups", groupPollRoutes); // one link for a team: friends vote and fill in name + size
// "Share my tee" → a WhatsApp link with the tee as its preview (17 Nov 2026). (14 Dec 2026) Making a share is capped per
// day (utils/scShareCap.js): with no login and nothing ever removed, a script could fill the server's disk with shares.
app.use("/api/share", shareDailyCap(), shareRoutes);
app.use("/api/wall", wallRoutes); // IDENTEE Wall: customers post designs, everyone browses, likes, saves (4 Dec 2026)
app.get("/api/config/paypal", (req, res) =>
  res.send(process.env.PAYPAL_CLIENT_ID),
);
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename); // ← always the folder server.js is IN
// this server's own pictures, with small copies on request (?w=600) — utils/uploadsServer.js (6 Nov 2026)
app.use("/uploads", uploadsRouter());

// if (process.env.NODE_ENV === "production") {
// app.use(express.static(path.join(__dirname, "/frontend/build")));
// //   app.get("*", (req, res) =>
// //     res.sendFile(path.resolve(__dirname, "frontend", "build", "index.html"))
// //   );
// // } else {
// app.get("*", (req, res) => {
//   res.sendFile(path.join(__dirname, "frontend/build", "index.html"));
// });
// }
app.use(notFound);
app.use(errorHandler);
// (14 Dec 2026) Safety net: a promise that fails with nothing to catch it (e.g. a route handler not wrapped in
// asyncHandler) used to stop the whole server — one customer request could take the site down. Now it is written
// to the log with its line and the server keeps running.
process.on("unhandledRejection", (reason) => {
  console.error("💥 UNHANDLED REJECTION (server kept running):", reason?.stack || reason);
});
const PORT = process.env.PORT;
app.listen(
  PORT,
  console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`),
);
// the photo background remover's model file: fetched now, in the background, not when the first customer needs it
prepareBackgroundRemoval();

//runingin
// In server.js — add AFTER all routes
app.use((err, req, res, next) => {
  console.error("💥 SERVER ERROR:", err.stack); // ← shows exact line
  res.status(500).json({
    message: err.message,
    stack: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
});
