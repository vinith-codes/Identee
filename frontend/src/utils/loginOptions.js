// utils/loginOptions.js — which logins the page offers (29 Dec 2026): mobile number first, then Google, then the email
// code. The backend says which are switched on, so they can be switched without a new website build. Until it answers,
// and whenever it can't, there is always the email code.
const KEY = "identee-login-options";
export const EMAIL_ONLY = { email: true, phone: false, google: "" };

export const cleanOptions = (d) => ({
  email: true,
  phone: d?.phone === true,
  google: typeof d?.google === "string" && /^[\w-]+\.apps\.googleusercontent\.com$/.test(d.google) ? d.google : "",
});

/** what the backend said last time, so the page opens without a wait */
export const keptOptions = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved ? cleanOptions(saved) : null;
  } catch {
    return null;
  }
};
export const keepOptions = (o) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    /* storage full or blocked: asked again next time */
  }
};

/** Google refuses to log anyone in inside another app's own browser (a link opened in Instagram, Facebook …) */
export const insideAnApp = (ua = navigator.userAgent) => /Instagram|FBAN|FBAV|FB_IAB|Line\/|Twitter|Snapchat|LinkedInApp|; wv\)/i.test(ua);

let loading = null;
/** Google's own button script, asked for only when the login page shows the button */
export const loadGoogle = () => {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("no google")));
    s.onerror = () => {
      loading = null; // blocked or offline: tried again next time the page opens
      s.remove();
      reject(new Error("no google"));
    };
    document.head.appendChild(s);
  });
  return loading;
};
