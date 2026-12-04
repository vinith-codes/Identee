// services/studioService.js — Admin → Design Studio → Studio (server: routes/studioRoutes.js, 25 Oct 2026)
import axios from "axios";

const BACKEND_URL = import.meta.env?.VITE_API_URL || "http://localhost:5000";
const API = `${BACKEND_URL}/api/studio`;
const COLLECTIONS = `${BACKEND_URL}/api/collections`;

const auth = () => {
  try {
    const token = JSON.parse(localStorage.getItem("userInfo") || "{}").token;
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  } catch {
    return {};
  }
};

const getSetup = async () => (await axios.get(`${API}/setup`, auth())).data;
// one AI picture: { prompt, kind, look, realPerson, shape, garment, colour } + reference pictures (Files, up to 3)
// -> { url, width, height, service, cost, cut }
const makePicture = async (fields, files = []) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v ?? ""));
  for (const f of files) form.append("images", f);
  return (await axios.post(`${API}/picture`, form, auth())).data;
};
// "change this picture": { url, instruction, kind, realPerson, garment, colour } -> a new picture (same shape as makePicture)
const changePicture = async (fields) => (await axios.post(`${API}/picture/change`, fields, auth())).data;
// "improve my words": { prompt, kind, look, garment, colour } -> { improved, understood, cost }
const improve = async (fields) => (await axios.post(`${API}/improve`, fields, auth())).data;
// the whole tee from one prompt: { prompt, garment, colour } -> { understood, name, colour, parts, cost } (a plan to check)
const plan = async (fields) => (await axios.post(`${API}/plan`, fields, { ...auth(), timeout: 90000 })).data;
// which pictures of a saved tee print soft -> { soft: [{ index, position, printCm, dpi }], costEach }
const printCheck = async (id) => (await axios.get(`${API}/designs/${id}/print-check`, auth())).data;
// the print data of a saved tee in the shape of an order's pack (one tee of every size on sale) -> studio/printFiles.js makes the ZIP
const printPack = async (id) => (await axios.get(`${API}/designs/${id}/print-pack`, auth())).data;
// 4K copies for every soft picture -> { design, done, failed, spent }   (takes about half a minute a picture)
const enlarge = async (id) => (await axios.post(`${API}/designs/${id}/enlarge`, {}, { ...auth(), timeout: 300000 })).data;
const listDesigns = async () => (await axios.get(`${API}/designs`, auth())).data;
const getDesign = async (id) => (await axios.get(`${API}/designs/${id}`, auth())).data;
// { garmentType, color, size, name, blurb, elements, mockups?, issues?, costInr?, service? } -> the saved design
const saveDesign = async (body, id) => (id ? (await axios.put(`${API}/designs/${id}`, body, auth())).data : (await axios.post(`${API}/designs`, body, auth())).data);
const removeDesign = async (id) => (await axios.delete(`${API}/designs/${id}`, auth())).data;
// into Shop your IDENTEE (needs the mockups, a category and at least one size)
const publish = async (id) => (await axios.post(`${API}/designs/${id}/publish`, {}, auth())).data;
// photos of a person wearing the tee: { colour, wearers, sides, setting } -> { design, made, failed, spent }
const modelPhotos = async (id, body) => (await axios.post(`${API}/designs/${id}/model-photos`, body, { ...auth(), timeout: 300000 })).data;
const removeModelPhoto = async (id, body) => (await axios.delete(`${API}/designs/${id}/model-photos`, { ...auth(), data: body })).data;
// publish | unpublish | reject | restore — the same buttons as the Collection maker's tees
const act = async (id, action) => (await axios.post(`${COLLECTIONS}/designs/${id}/${action}`, {}, auth())).data;

// Manage Shop your IDENTEE (24 Nov 2026): every shop tee + the collections' settings; one action on many tees
// (out | back | delete | colourOut | colourBack | price) -> { done, failed }; the collections' names, order, home page
const shopTees = async () => (await axios.get(`${API}/shop`, auth())).data;
const shopBulk = async (body) => (await axios.post(`${API}/shop/bulk`, body, { ...auth(), timeout: 300000 })).data;
const saveShopCollections = async (body) => (await axios.put(`${API}/shop/collections`, body, auth())).data;
// the shop's styles (Admin → Shop your IDENTEE → Styles, 25 Nov 2026)
const shopStyles = async () => (await axios.get(`${API}/shop/styles`, auth())).data;
const saveShopStyle = async (key, body) => (await axios.put(`${API}/shop/styles/${encodeURIComponent(key)}`, body, auth())).data;
// Add a tee: the AI suggests where the design prints (4 Dec 2026) — { name, pictures, choices } -> { layouts, seen, cost }
const suggestPlaces = async (body) => (await axios.post(`${API}/shop/places`, body, { ...auth(), timeout: 150000 })).data;

// Collection themes (1 Dec 2026): Admin → Shop your IDENTEE → Collection themes (server: controllers/shopThemeController.js)
const T = (key) => `${API}/shop/themes/${encodeURIComponent(key)}`;
const themes = async () => (await axios.get(`${API}/shop/themes`, auth())).data;
const theme = async (key) => (await axios.get(T(key), auth())).data;
const saveTheme = async (key, t) => (await axios.put(T(key), { theme: t }, auth())).data;
const publishTheme = async (key, t, schedule) => (await axios.post(`${T(key)}/publish`, { theme: t, schedule }, auth())).data;
const plainTheme = async (key) => (await axios.post(`${T(key)}/plain`, {}, auth())).data;
const restoreTheme = async (key, index) => (await axios.post(`${T(key)}/restore`, { index }, auth())).data;
const copyTheme = async (key, to, t) => (await axios.post(`${T(key)}/copy`, { to, theme: t }, auth())).data;
const keepTheme = async (key) => (await axios.post(`${T(key)}/keep`, {}, auth())).data;
const themePreviewLink = async (key, t, renew = false) => (await axios.post(`${T(key)}/preview-link`, { theme: t, renew }, auth())).data;
const uploadThemeBanner = async (key, file) => {
  const form = new FormData();
  form.append("image", file);
  return (await axios.post(`${T(key)}/banner`, form, auth())).data;
};
// { mode: all | three | words | banner | colours | short | festive | ta | ml | hi | ask, ask, theme, banner } → { theme | choices, cost }
const aiTheme = async (key, body) => (await axios.post(`${T(key)}/ai`, body, { ...auth(), timeout: 180000 })).data;
const saveThemeTemplate = async (name, look) => (await axios.post(`${API}/shop/theme-templates`, { name, look }, auth())).data;
const deleteThemeTemplate = async (i) => (await axios.delete(`${API}/shop/theme-templates/${i}`, auth())).data;

const studioService = { themes, theme, saveTheme, publishTheme, plainTheme, restoreTheme, copyTheme, themePreviewLink, keepTheme, uploadThemeBanner, aiTheme, saveThemeTemplate, deleteThemeTemplate, shopTees, shopBulk, saveShopCollections, shopStyles, saveShopStyle, suggestPlaces, getSetup, makePicture, changePicture, improve, plan, printCheck, printPack, enlarge, listDesigns, getDesign, saveDesign, publish, modelPhotos, removeModelPhoto, removeDesign, act };
export default studioService;
