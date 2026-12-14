// services/fc2ReadyCopy.js — (14 Dec 2026) the customer's copy of a Shop your IDENTEE tee to CHANGE in the Design Room
// ("Customize this tee", "Put my photo on it"). It goes back to the copy they were changing; "Add to cart" / "Buy now"
// use readyDesignService.copy, which now always gives a copy still exactly as the tee shown
// (server: controllers/readyDesignController.js pickReadyCopy).
import axios from "axios";

const BACKEND_URL = import.meta.env?.VITE_API_URL || "http://localhost:5000";
const API = `${BACKEND_URL}/api/ready-designs`;

const auth = () => {
  try {
    const token = JSON.parse(localStorage.getItem("userInfo") || "{}").token;
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  } catch {
    return {};
  }
};

// -> { customizationId, garmentType }
export const copyToChange = async (slug, colour) =>
  (await axios.post(`${API}/${encodeURIComponent(slug)}/copy`, { ...(colour ? { colour } : {}), forChange: true }, auth())).data;
