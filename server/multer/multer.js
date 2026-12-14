import multer from "multer";
import { uploadFile } from "../utils/imageStorage.js";
import { isRealPicture, DAMAGED_PICTURE } from "../utils/realPicture.js";

/*
 * Shared upload middleware for the whole API.
 *
 * Files are held in memory, then stored via utils/imageStorage.js
 * (Cloudinary, or server/uploads/ in development without Cloudinary keys).
 * Afterwards every uploaded file has:
 *   file.path     -> the URL to save in the database (Cloudinary https URL,
 *                    or "/uploads/..." for the local fallback)
 *   file.filename -> same value (some older controllers read this)
 *   file.publicId -> Cloudinary id ("" locally)
 */

/* ==========================
   WHERE EACH FILE GOES (folder under identee/ in Cloudinary)
========================== */
const folderFor = (req, file) => {
  if (req.originalUrl.includes("/api/collections")) return "collections"; // the Collection maker's example pictures
  if (req.originalUrl.includes("/shop/themes")) return "shop-themes"; // a collection theme's own banner (1 Dec 2026)
  if (req.originalUrl.includes("/api/wall")) return "wall"; // a design posted on IDENTEE Wall (4 Dec 2026)
  if (file.fieldname === "profilePicture") return "profiles";
  if (file.fieldname === "bannerImage") return "banners/images";
  if (file.fieldname === "images" && req.originalUrl.includes("/reviews")) return "reviews";
  if (file.fieldname === "images") return "products";
  if (file.fieldname === "sizeChart") return "size-charts";
  if (file.fieldname === "design") return "designs";
  if (file.fieldname === "settingsAsset") return "settings";
  if (file.fieldname === "photo") return "garments";
  if (file.fieldname === "thumbnail") return "art-categories";
  if (file.fieldname === "image" && req.originalUrl.includes("/art-designs")) return "art-designs";
  if (
    file.fieldname === "image" &&
    (req.originalUrl.includes("/api/banners") || req.originalUrl.includes("/api/categorybanner"))
  ) {
    return "banners/images";
  }
  if (file.mimetype.startsWith("video/")) return "banners/videos";
  if (file.mimetype === "application/pdf") return "pdfs";
  return "others";
};

/* ==========================
   FILE FILTER (SVG is not accepted — it can carry scripts)
========================== */
const ALLOWED = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/webp",
  "image/avif",
  "image/jfif",
  "video/mp4",
  "video/avi",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "application/pdf",
];

const fileFilter = (req, file, cb) => {
  if (ALLOWED.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(Object.assign(new Error(`Unsupported file type: ${file.mimetype}`), { status: 400 }), false);
  }
};

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  // Videos up to 100 MB (Cloudinary free plan limit); images are capped at
  // 10 MB by Cloudinary itself and rejected with a clear message.
  limits: { fileSize: 100 * 1024 * 1024 },
});

// The customer's own pictures (15 Nov 2026): kept at their full size for printing — the phone no longer shrinks them
// below 8,000 px — so a big photo may be up to 25 MB; anything larger is refused with plain words.
export const DESIGN_MAX_MB = 25;
const designUpload = multer({ storage: multer.memoryStorage(), fileFilter, limits: { fileSize: DESIGN_MAX_MB * 1024 * 1024 } });

/* ==========================
   STORE FILES, THEN SET file.path TO THE SAVED URL
========================== */
const allFiles = (req) => {
  if (req.file) return [req.file];
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") return Object.values(req.files).flat();
  return [];
};

// keepBuffer: the file's bytes stay on it after storing (for a route that also reads the picture itself — the
// Collection maker sends its example pictures to the AI); otherwise they are let go to free memory
const storeFilesWith = ({ keepBuffer = false } = {}) => async (req, res, next) => {
  try {
    await Promise.all(
      allFiles(req).map(async (f) => {
        const { url, publicId } = await uploadFile(f.buffer, f.mimetype, folderFor(req, f), f.originalname);
        f.path = url;
        f.filename = url;
        f.publicId = publicId;
        if (!keepBuffer) f.buffer = undefined; // free memory
      }),
    );
    next();
  } catch (err) {
    res.status(err.status || 502);
    next(err);
  }
};

// Wraps a multer handler so its errors (size limit, file type) become 400s.
const withErrors = (handler, tooBig = "File is too large (max 100 MB)") => (req, res, next) =>
  handler(req, res, (err) => {
    if (!err) return next();
    res.status(err.status || 400);
    next(
      err.code === "LIMIT_FILE_SIZE" ? new Error(tooBig) : err,
    );
  });

const storeFiles = storeFilesWith();

// A picture for printing is opened before it is kept: a file that only has a picture's name (damaged, cut short,
// or something else renamed to .jpg) is refused with plain words. Before 12 Nov 2026 such a file went onto the tee
// as an invisible picture, passed the print check and reached the cart.
const realPictures = async (req, res, next) => {
  for (const f of allFiles(req)) {
    if (f.mimetype.startsWith("image/") && !(await isRealPicture(f.buffer))) {
      res.status(400);
      return next(new Error(DAMAGED_PICTURE));
    }
  }
  next();
};
const pipeline = (handler, opts) => [withErrors(handler), opts ? storeFilesWith(opts) : storeFiles];

/* ==========================
   EXPORTS (names unchanged — routes keep working)
========================== */
export const uploadSingleImage = pipeline(upload.single("image"));
export const uploadSingleVideo = pipeline(upload.single("video"));
// (14 Dec 2026) a customer's review photos and profile picture: real pictures only, up to 10 MB each. They took any
// allowed file (videos, PDFs) up to 100 MB and were never opened to check — any customer could fill the server's disk.
export const CUSTOMER_PHOTO_MAX_MB = 10;
const PICTURE_TYPES = ALLOWED.filter((t) => t.startsWith("image/"));
const picturesOnly = (req, file, cb) =>
  PICTURE_TYPES.includes(file.mimetype)
    ? cb(null, true)
    : cb(Object.assign(new Error("Please choose a photo (JPG, PNG or WebP)."), { status: 400 }), false);
const customerPhoto = multer({ storage: multer.memoryStorage(), fileFilter: picturesOnly, limits: { fileSize: CUSTOMER_PHOTO_MAX_MB * 1024 * 1024 } });
const photoTooBig = `This photo is too large (over ${CUSTOMER_PHOTO_MAX_MB} MB). Please choose a smaller one.`;
export const uploadReviewImages = [withErrors(customerPhoto.array("images", 5), photoTooBig), realPictures, storeFiles];
export const uploadProfileImage = [withErrors(customerPhoto.single("profilePicture"), photoTooBig), realPictures, storeFiles];
// Variant image replacement — up to 5 files
export const uploadMultipleImages = pipeline(upload.array("images", 5));
// the Collection maker's example pictures (25 Oct 2026: as many as the admin likes, up to 10)
export const uploadCollectionImages = pipeline(upload.array("images", 10), { keepBuffer: true });
// the Studio's reference pictures only go to the AI — they are read into memory, not stored (25 Oct 2026)
export const readStudioRefs = withErrors(upload.array("images", 3));
// Product create/update — "images" and "sizeChart"
export const uploadProductFiles = pipeline(
  upload.fields([
    { name: "images", maxCount: 50 },
    { name: "sizeChart", maxCount: 1 },
  ]),
);
// Customer artwork uploaded in the customizer
export const uploadDesignFile = [withErrors(designUpload.single("design"), `This picture is too large (over ${DESIGN_MAX_MB} MB). Please choose a smaller one.`), realPictures, storeFiles];
// A design posted on IDENTEE Wall (4 Dec 2026): a real picture, the same size limit as a customer's own artwork.
// (A post may also be one of the customer's own stored pictures, sent as its address: then there is no file.)
export const uploadWallPicture = [withErrors(designUpload.single("picture"), `This picture is too large (over ${DESIGN_MAX_MB} MB). Please choose a smaller one.`), realPictures, storeFiles];
// (4 Dec 2026) a Wall tee's file — a 4K print file or a picture of the tee — read and checked here, kept by the Wall
// controller in the customer's own folder (a 4K PNG with see-through parts can be large: up to 60 MB)
export const WALL_FILE_MAX_MB = 60;
const wallFileUpload = multer({ storage: multer.memoryStorage(), fileFilter, limits: { fileSize: WALL_FILE_MAX_MB * 1024 * 1024 } });
export const readWallFile = [withErrors(wallFileUpload.single("file"), `This file is too large (over ${WALL_FILE_MAX_MB} MB). Please save it smaller (a PNG at 4K is usually 10–40 MB).`), realPictures];
// Settings — store logo / favicon
export const uploadSettingsAsset = pipeline(upload.single("settingsAsset"));
// Customizer garment photos (Admin → Garment Photos)
export const uploadGarmentPhoto = pipeline(upload.single("photo"));
// Art library (Admin → Art Categories / Art Designs)
export const uploadArtThumbnail = pipeline(upload.single("thumbnail"));
export const uploadArtImage = pipeline(upload.single("image"));
