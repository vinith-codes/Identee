// IDENTEE Wall (4 Dec 2026): the calls to /api/wall — see server/routes/wallRoutes.js.
import axios from "axios";

const BACKEND_URL = import.meta.env?.VITE_API_URL || "http://localhost:5000";
const API_URL = `${BACKEND_URL}/api/wall`;
const auth = () => {
  try {
    const token = JSON.parse(localStorage.getItem("userInfo") || "{}").token;
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  } catch {
    return {};
  }
};
const get = async (path, params) => (await axios.get(`${API_URL}${path}`, { ...auth(), params, timeout: 20000 })).data;
const post = async (path, body = {}) => (await axios.post(`${API_URL}${path}`, body, { ...auth(), timeout: 20000 })).data;
const put = async (path, body = {}) => (await axios.put(`${API_URL}${path}`, body, { ...auth(), timeout: 20000 })).data;
const del = async (path) => (await axios.delete(`${API_URL}${path}`, { ...auth(), timeout: 20000 })).data;

/** The words to show when a call fails (the server's own, else plain ones). */
export const wallError = (err, fallback = "That didn’t work just now. Please try again.") => err?.response?.data?.message || (err?.code === "ECONNABORTED" ? "That took too long. Please try again." : fallback);

const feed = (q) => get("/posts", q);
const tags = () => get("/tags");
const one = (id) => get(`/posts/${id}`);
const mine = () => get("/mine");
/**
 * Post a tee (4 Dec 2026): { title, about, tags, agree, from: "design", design }
 * or { …, from: "own", garmentType, color, sides: [{ side, mockup, position }] } — the pictures sent first (sendFile).
 * (7 Dec 2026) No print files with a post: they are asked for when the tee is ordered (sendTeeFiles).
 */
const create = (body) => post("/posts", body);
/** (7 Dec 2026) The maker sends the 4K print files an ordered tee needs: { <picture index>: url } (each sent first). */
const sendTeeFiles = (id, files) => post(`/posts/${id}/files`, { files });
/** One file for a tee: a 4K print file (kind "print", only the team sees it) or a picture of the tee ("mockup"). */
const sendFile = async (file, kind, onProgress) => {
  const form = new FormData();
  form.append("file", file);
  return (await axios.post(`${API_URL}/files`, form, { ...auth(), params: { kind }, timeout: 300000, onUploadProgress: (e) => onProgress?.(e.total ? e.loaded / e.total : 0) })).data;
};
/** A My designs tee before it is posted: its pictures and which still need a 4K print file. */
const checkDesign = (id) => get(`/designs/${id}`);
/** Add to cart / Buy now on a Wall tee: the buyer's own copy of it → { customizationId, garmentType }. */
const copy = (id) => post(`/posts/${id}/copy`);
const remove = (id) => del(`/posts/${id}`);
const like = (id) => post(`/posts/${id}/like`);
const report = (id, reason, comment) => post(`/posts/${id}/report`, { reason, ...(comment ? { comment } : {}) });
const comments = (id) => get(`/posts/${id}/comments`);
const addComment = (id, text) => post(`/posts/${id}/comments`, { text });
const removeComment = (id) => del(`/comments/${id}`);
const boards = (postId) => get("/boards", postId ? { post: postId } : undefined);
const board = (id, page) => get(`/boards/${id}`, { page });
const createBoard = (name, isPublic = true) => post("/boards", { name, isPublic });
const updateBoard = (id, change) => put(`/boards/${id}`, change);
const removeBoard = (id) => del(`/boards/${id}`);
const save = (id, target) => post(`/posts/${id}/save`, target); // { board } or { name, isPublic }
const unsave = (id, boardId) => del(`/posts/${id}/save/${boardId}`);
const maker = (id) => get(`/users/${id}`);
const makerPosts = (id, page) => get(`/users/${id}/posts`, { page });
const follow = (id) => post(`/users/${id}/follow`);

// the admin's side (Admin → Storefront → IDENTEE Wall)
const adminCounts = () => get("/admin/counts");
const adminPosts = (status, page) => get("/admin/posts", { status, page });
const adminCheckPost = (id, action, reason) => put(`/admin/posts/${id}`, { action, ...(reason ? { reason } : {}) });
const adminRemovePost = (id) => del(`/admin/posts/${id}`);
const adminAskFiles = (id) => post(`/admin/posts/${id}/ask-files`); // (7 Dec 2026) email the maker for the 4K print files
const adminComments = (status, page) => get("/admin/comments", { status, page });
const adminCheckComment = (id, action) => put(`/admin/comments/${id}`, { action });
const adminReports = () => get("/admin/reports");
const adminClearReport = (postId, commentId) => put("/admin/reports", { post: postId, ...(commentId ? { comment: commentId } : {}) });

export default { feed, tags, one, mine, create, sendTeeFiles, sendFile, checkDesign, copy, remove, like, report, comments, addComment, removeComment, boards, board, createBoard, updateBoard, removeBoard, save, unsave, maker, makerPosts, follow, adminCounts, adminPosts, adminCheckPost, adminRemovePost, adminAskFiles, adminComments, adminCheckComment, adminReports, adminClearReport };
