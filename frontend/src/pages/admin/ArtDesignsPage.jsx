import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import { fetchArtCategories } from "../../redux/slices/artCategorySlice";
import {
  fetchAllArtDesignsAdmin,
  createArtDesign,
  deleteArtDesign,
  setArtDesignVisibility,
} from "../../redux/slices/artDesignSlice";
import { imageUrl } from "../../utils/imageUrl";


const C = {
  bg: "#0B0B0C",
  panel: "#151516",
  ink: "#F3EFE6",
  muted: "#8A877F",
  border: "#2B2B30",
  gold: "#C9A24B",
  danger: "#C2503A",
};

function imgUrl(path) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return imageUrl(path.replace(/^\//, ""));
}

export default function ArtDesignsPage() {
  const dispatch = useDispatch();
  const { items: categories } = useSelector((s) => s.artCategory);
  const { adminItems: designs, isUploading } = useSelector((s) => s.artDesign);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    dispatch(fetchArtCategories());
    dispatch(fetchAllArtDesignsAdmin());
  }, [dispatch]);

  useEffect(() => {
    if (categories.length > 0 && !categoryId) setCategoryId(categories[0]._id);
  }, [categories, categoryId]);

  // (14 Dec 2026) the preview's blob URL is freed when it is replaced or the page closes (it used to stay in memory)
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  // (14 Dec 2026) wait for the upload: the form used to be cleared at once, so a failed upload (a big
  // file, the network) lost the admin's name, price and picture with no message at all
  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim() || !categoryId || price === "" || !file) return;
    try {
      await dispatch(createArtDesign({ name: name.trim(), category: categoryId, price, imageFile: file })).unwrap();
    } catch (err) {
      toast.error(`The design didn't upload${err?.message ? ` (${err.message})` : ""}. Please try again.`);
      return;
    }
    toast.success("Design added.");
    setName("");
    setPrice("");
    setFile(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.ink, padding: "32px 40px", fontFamily: "'Inter', sans-serif" }}>
      <p style={{ margin: 0, fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: C.gold }}>Admin</p>
      <h1 style={{ margin: "4px 0 24px", fontSize: 26, fontWeight: 600, fontFamily: "'Bricolage Grotesque', 'Helvetica Neue', Arial, sans-serif" }}>Art Designs</h1>

      {categories.length === 0 && (
        <p style={{ color: C.muted, fontSize: 13, marginBottom: 20 }}>
          No categories yet — add one from Admin → Art Categories first.
        </p>
      )}

      {categories.length > 0 && (
        <form onSubmit={handleCreate} style={{ display: "flex", gap: 12, marginBottom: 28, alignItems: "center", flexWrap: "wrap" }}>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} style={{ padding: "10px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.panel, color: C.ink, fontSize: 13 }}>
            {categories.map((c) => (
              <option key={c._id} value={c._id}>{c.name}</option>
            ))}
          </select>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Design name (e.g. Iron Man Mask)"
            style={{ padding: "10px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.panel, color: C.ink, fontSize: 13, minWidth: 220 }}
          />
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Price (₹)"
            style={{ padding: "10px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.panel, color: C.ink, fontSize: 13, width: 110 }}
          />
          <input ref={fileRef} type="file" accept="image/*" onChange={handleFileChange} style={{ display: "none" }} />
          <button type="button" onClick={() => fileRef.current?.click()} style={{ padding: "10px 16px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.panel, color: C.ink, fontSize: 12, cursor: "pointer" }}>
            {preview ? "Change Image" : "Choose Image"}
          </button>
          {preview && <img src={preview} alt="" style={{ width: 40, height: 40, borderRadius: 6, objectFit: "cover" }} />}
          <button type="submit" disabled={isUploading} style={{ padding: "10px 18px", borderRadius: 8, border: "none", background: C.gold, color: "#0B0B0C", fontWeight: 700, fontSize: 12, cursor: isUploading ? "wait" : "pointer" }}>
            {isUploading ? "Uploading…" : "Add Design"}
          </button>
        </form>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 16 }}>
        {[...designs]
          .sort((x, y) => Number(y.isActive !== false) - Number(x.isActive !== false))
          .map((d) => (
            <ArtCard key={d._id} d={d}
              onDelete={() => dispatch(deleteArtDesign(d._id)).unwrap()}
              onVisible={(isActive) => dispatch(setArtDesignVisibility({ id: d._id, isActive })).unwrap()} />
          ))}
      </div>
    </div>
  );
}

// One art design. Hidden ones (not shown to customers) are marked, and a
// picture that no longer exists shows a "Picture missing" tile instead of
// a broken image (files saved before the move to Cloudinary were lost).
// Delete asks first; the server refuses when customer designs use the picture, and Hide is offered instead.
function ArtCard({ d, onDelete, onVisible }) {
  const [missing, setMissing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const hidden = d.isActive === false;
  const run = async (job) => {
    setBusy(true);
    setNote("");
    try {
      await job();
      setAsking(false);
    } catch (err) {
      setNote(typeof err === "string" ? err : "That didn't work. Please try again.");
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };
  const btn = { width: "100%", padding: "6px 0", borderRadius: 6, fontSize: 11, cursor: busy ? "wait" : "pointer", background: "none" };
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, textAlign: "center", opacity: hidden ? 0.75 : 1 }}>
      {missing || !d.imageUrl ? (
        <div style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, marginBottom: 10, background: "#1F1F21", border: `1px dashed ${C.border}`, display: "grid", placeContent: "center", gap: 4, color: C.muted, fontSize: 11.5, padding: 8 }}>
          <b style={{ color: C.ink, fontSize: 12.5 }}>Picture missing</b>
          Delete it and add it again with its picture.
        </div>
      ) : (
        <img src={imgUrl(d.imageUrl)} alt={d.name} onError={() => setMissing(true)} style={{ width: "100%", aspectRatio: "1/1", objectFit: "contain", borderRadius: 8, marginBottom: 10, background: "#fff" }} />
      )}
      <p style={{ margin: "0 0 2px", fontSize: 13, fontWeight: 600 }}>{d.name}</p>
      <p style={{ margin: "0 0 4px", fontSize: 11, color: C.muted }}>{d.category?.name}</p>
      <p style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 700, color: C.gold }}>₹{d.price}</p>
      <p style={{ margin: "0 0 10px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: hidden ? C.danger : "#7BC59A" }}>
        {hidden ? "Hidden from customers" : "Shown in the Design Room"}
      </p>
      {note && <p role="alert" style={{ margin: "0 0 8px", fontSize: 11, color: C.ink, textAlign: "left", lineHeight: 1.35 }}>{note}</p>}
      {asking ? (
        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 11, color: C.ink }}>Delete for good? This can't be undone.</span>
          <button type="button" disabled={busy} onClick={() => run(onDelete)} style={{ ...btn, border: "none", background: C.danger, color: "#fff", fontWeight: 700 }}>Yes, delete</button>
          <button type="button" disabled={busy} onClick={() => setAsking(false)} style={{ ...btn, border: `1px solid ${C.border}`, color: C.ink }}>Keep</button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 6 }}>
          <button type="button" disabled={busy} onClick={() => run(() => onVisible(hidden))} style={{ ...btn, border: `1px solid ${C.border}`, color: C.ink }}>
            {hidden ? "Show to customers" : "Hide from customers"}
          </button>
          <button type="button" disabled={busy} onClick={() => { setNote(""); setAsking(true); }} style={{ ...btn, border: `1px solid ${C.danger}`, color: C.danger }}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
