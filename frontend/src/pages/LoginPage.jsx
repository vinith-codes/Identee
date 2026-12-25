import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useDispatch } from "react-redux";
import authService from "../services/authService";
import { setCredentials } from "../redux/slices/authSlice";
import { APP, adminHref } from "../utils/siteUrls";
import { isTeamAccount } from "../utils/teamAccount";
import { safeNextPath } from "../utils/fc2aPageHelpers";
import { loginWhy } from "../utils/loginWhy";
import { isMobile, MOBILE_MSG, typedMobile } from "../utils/mobileNumber";

const gold = "#C9A24B";
const goldBright = "#F0D585";

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Mirrors normalizeIdentifier on the server (10-digit Indian mobile, optional +91/0).
const PHONE_RX = /^(?:\+?91|0)?[6-9]\d{9}$/;

// Phone login is built but off until an SMS provider is set up (see server
// PHONE_LOGIN_ENABLED). Set VITE_PHONE_LOGIN=true to show it.
const PHONE_LOGIN = import.meta.env.VITE_PHONE_LOGIN === "true";
const ID_LABEL = PHONE_LOGIN ? "Email or mobile number" : "Email address";
const ID_ERROR = PHONE_LOGIN
  ? "Enter a valid email address or 10-digit mobile number."
  : "Enter a valid email address.";

const isValidIdentifier = (value) => {
  const v = value.trim();
  if (!PHONE_LOGIN) return EMAIL_RX.test(v);
  return v.includes("@")
    ? EMAIL_RX.test(v)
    : PHONE_RX.test(v.replace(/[\s\-()]/g, ""));
};

const apiError = (err) =>
  err.response?.data?.message || err.message || "Something went wrong";

const inputStyle = (hasError) => ({
  background: "#1F1F24",
  color: "#F3EFE6",
  borderColor: hasError ? "#E2574C" : "#3A3A40",
});

const Label = ({ children, htmlFor }) => (
  <label
    htmlFor={htmlFor}
    className="block text-xs font-medium uppercase tracking-wider mb-1.5"
    style={{ color: "#8A877F" }}
  >
    {children}
  </label>
);

const ErrorText = ({ children }) =>
  children ? (
    <p className="text-xs mt-1" style={{ color: "#E2574C" }}>
      {children}
    </p>
  ) : null;

const PrimaryButton = ({ onClick, loading, children, loadingText }) => (
  <button
    onClick={onClick}
    disabled={loading}
    className="w-full py-2.5 text-sm font-medium rounded-lg transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
    style={{
      background: `linear-gradient(135deg, ${gold}, ${goldBright})`,
      color: "#0B0B0C",
    }}
  >
    {loading ? (
      <span className="flex items-center justify-center gap-2">
        <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8v8z"
          />
        </svg>
        {loadingText}
      </span>
    ) : (
      children
    )}
  </button>
);

// (25 Dec 2026) the mobile number the shop reaches the customer on — not a login and not checked with a code
function MobileBox({ inputRef, value, onChange, onEnter, error, offers, onOffers }) {
  return (
    <>
      <Label htmlFor="login-mobile">Mobile number</Label>
      <div className="flex rounded-lg border overflow-hidden" style={inputStyle(!!error)}>
        <span className="flex items-center px-3 text-sm" style={{ color: "#B9B4A8", borderRight: "1px solid #3A3A40" }}>+91</span>
        <input
          id="login-mobile"
          ref={inputRef}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={value}
          onChange={(e) => onChange(typedMobile(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && onEnter()}
          placeholder="98765 43210"
          aria-invalid={!!error}
          aria-describedby="login-mobile-note"
          className="flex-1 min-w-0 px-3.5 py-2.5 text-sm outline-none"
          style={{ background: "transparent", color: "#F3EFE6" }}
        />
      </div>
      <ErrorText>{error}</ErrorText>
      <p id="login-mobile-note" className="text-xs mt-1.5" style={{ color: "#B9B4A8" }}>
        For delivery updates about your order.
      </p>
      <label className="flex items-center gap-2.5 text-sm mt-2 cursor-pointer" style={{ color: "#F3EFE6", padding: "10px 0" }}>
        <input type="checkbox" checked={offers} onChange={(e) => onOffers(e.target.checked)} style={{ width: 18, height: 18, accentColor: gold, flexShrink: 0 }} />
        Send me offers on WhatsApp
      </label>
    </>
  );
}

// Steps: "identifier" -> "otp" -> ("profile" for new users, "phone" once for customers without a number)
export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  const [step, setStep] = useState("identifier");
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [offers, setOffers] = useState(false); // never ticked for them
  const [mobileError, setMobileError] = useState("");
  const [waiting, setWaiting] = useState(null); // logged in, being asked for a number (step "phone")
  const [signupToken, setSignupToken] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState({ show: false, msg: "" });
  const [teamWho, setTeamWho] = useState(""); // a team account that tried the shop's login (step "team")

  const otpRef = useRef(null);
  // came here because the saved login expired (utils/sessionExpiry.js): say so, and go back there afterwards
  const params = new URLSearchParams(location.search);
  const expired = params.get("expired") === "1";
  const nextRaw = params.get("next") || "";
  // (only a page of this site) (14 Dec 2026) a backslash is refused too: browsers read "/\host" as "//host" (another
  // site), so such a link used to pass the check and the login then stuck on this page with an error after "Welcome"
  const next = safeNextPath(nextRaw);
  const nameRef = useRef(null);
  const mobileRef = useRef(null);
  // (24 Dec 2026) why the login is asked for, and the way back to the page it was asked on
  const why = loginWhy(location.state);
  const goBack = () => (why.reason && window.history.state?.idx > 0 ? navigate(-1) : navigate(why.back.to, { replace: true }));

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step === "otp") otpRef.current?.focus();
    if (step === "profile") nameRef.current?.focus();
    if (step === "phone") mobileRef.current?.focus();
  }, [step]);

  const showToast = (msg) => {
    setToast({ show: true, msg });
    setTimeout(() => setToast({ show: false, msg: "" }), 3000);
  };

  const finishLogin = (user) => {
    // the shop is for customers only (23 Oct 2026), the same way the admin website is for the team only: an admin
    // or seller is not logged in here and is sent to the admin website instead
    if (APP === "shop" && isTeamAccount(user)) {
      setTeamWho(user.email || user.phone || user.name || "");
      setStep("team");
      return;
    }
    dispatch(setCredentials(user));
    window.dispatchEvent(new Event("storage")); // Navbar reads localStorage
    showToast(`Welcome, ${user.name}!`);

    const from = location.state?.from;
    setTimeout(() => {
      // the shop website (identee.co.in): everyone stays in the shop — the team's pages are a separate website
      // with its own login (utils/siteUrls.js), so an admin shopping here is treated like any customer
      if (APP === "shop") return navigate(next || from || "/", { replace: true });
      // the admin website: a customer has nothing here
      if (APP === "admin" && !user.isAdmin && !user.isSeller) return navigate("/no-access", { replace: true });
      // (after an expired login: back to that page — an admin to an admin page, a seller to a seller page)
      if (user.isAdmin) navigate(next.startsWith("/admin") ? next : "/admin/dashboard", { replace: true });
      else if (user.isSeller) navigate(next.startsWith("/seller") ? next : "/seller/dashboard", { replace: true });
      else navigate(next && !next.startsWith("/admin") ? next : from || "/", { replace: true });
    }, 600);
  };

  const sendCode = async () => {
    if (!isValidIdentifier(identifier)) {
      setError(ID_ERROR);
      return;
    }
    setError("");
    setLoading(true);
    try {
      const data = await authService.requestOtp(identifier.trim());
      setSentTo(data.message);
      setResendIn(data.resendAfter || 30);
      setOtp("");
      setStep("otp");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async () => {
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the 6-digit code.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const data = await authService.verifyOtp(identifier.trim(), otp);
      if (data.needsProfile) {
        setSignupToken(data.signupToken);
        setMobileError("");
        setStep("profile");
      } else if (data.askPhone && APP !== "admin") {
        // a customer from before 25 Dec 2026: asked once, "Later" is fine
        setWaiting({ ...data, askPhone: undefined, suggestPhone: undefined });
        setMobile(typedMobile(data.suggestPhone));
        setMobileError("");
        setStep("phone");
      } else {
        finishLogin(data);
      }
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  const createAccount = async () => {
    const noName = name.trim().length < 2;
    const noMobile = !isMobile(mobile);
    setError(noName ? "Please enter your name." : "");
    setMobileError(noMobile ? `${MOBILE_MSG}.` : "");
    if (noName || noMobile) {
      (noName ? nameRef : mobileRef).current?.focus();
      return;
    }
    setLoading(true);
    try {
      const user = await authService.completeSignup(signupToken, name.trim(), mobile, offers);
      finishLogin(user);
    } catch (err) {
      const msg = apiError(err);
      // Signup token expired — start over.
      if (err.response?.status === 401) {
        setStep("identifier");
        setOtp("");
        setSignupToken("");
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // step "phone": they are logged in already, so nothing here may keep them from going on
  const saveMobile = async () => {
    if (!isMobile(mobile)) {
      setMobileError(`${MOBILE_MSG}, or tap Later.`);
      mobileRef.current?.focus();
      return;
    }
    setMobileError("");
    setLoading(true);
    try {
      await authService.saveContactPhone(waiting.token, { contactPhone: mobile, whatsappOffers: offers });
      finishLogin(waiting);
    } catch (err) {
      setMobileError(`${apiError(err)}. Try again, or tap Later.`.replace("..", "."));
    } finally {
      setLoading(false);
    }
  };
  const skipMobile = () => {
    authService.saveContactPhone(waiting.token, { later: true }).catch(() => {}); // not saved: asked again next login
    finishLogin(waiting);
  };

  const changeIdentifier = () => {
    setStep("identifier");
    setOtp("");
    setError("");
  };

  const onEnter = (action) => (e) => {
    if (e.key === "Enter") action();
  };

  const headings = {
    // (the admin website: only the team logs in there — a new account is made by an admin, Customers → Add an admin)
    identifier: APP === "admin" ? ["IDENTEE Admin", "Team members log in with their email"] : ["Welcome", `Log in or sign up with your ${ID_LABEL.toLowerCase()}`],
    otp: ["Enter the code", sentTo],
    profile: ["Almost there", "Your name and mobile number, and your account is ready"],
    phone: ["Your mobile number", "So we can reach you about your order. You still log in with your email."],
    team: ["This is a team account", "IDENTEE team accounts log in on the admin website, not in the shop"],
  };

  return (
    <div
      className="min-h-screen flex font-sans"
      style={{ background: "#0B0B0C" }}
    >
      {/* Left Panel */}
      <div
        className="hidden md:flex w-5/12 flex-col justify-between p-12 relative overflow-hidden"
        style={{ background: "#101012" }}
      >
        <div
          className="absolute -top-16 -right-16 w-56 h-56 rounded-full"
          style={{ border: `40px solid ${gold}0d` }}
        />
        <div
          className="absolute -bottom-10 -left-10 w-40 h-40 rounded-full"
          style={{ border: `30px solid ${gold}0d` }}
        />

        <div className="flex items-center gap-3 z-10">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center font-serif font-bold"
            style={{
              background: `linear-gradient(135deg, ${gold}, ${goldBright})`,
              color: "#0B0B0C",
            }}
          >
            ID
          </div>
          <span
            className="text-xl font-semibold tracking-tight"
            style={{ color: "#F3EFE6" }}
          >
            IDENTEE
          </span>
        </div>

        <div className="z-10">
          <p
            className="text-3xl leading-snug font-light italic opacity-90"
            style={{
              color: "#F3EFE6",
              fontFamily: "'Cormorant Garamond', Georgia, 'Times New Roman', serif",
            }}
          >
            Your style, your story,
            <br />
            your{" "}
            <span
              className="not-italic font-semibold"
              style={{ color: goldBright }}
            >
              identity.
            </span>
          </p>
          <p
            className="text-sm mt-4 leading-relaxed"
            style={{ color: "#8A877F" }}
          >
            Sign in to manage orders, designs,
            <br />
            and your custom collection.
          </p>
        </div>

        <div className="flex gap-10 z-10">
          {/* (14 Dec 2026) the shop's real rules here — this used to show made-up numbers ("24k+ Orders · 1.2k
              Sellers · 98% Uptime") that a new shop can't claim */}
          {[
            ["GST", "Included"],
            ["3+ tees", "Free delivery"],
            ["XS–5XL", "Sizes"],
          ].map(([val, label]) => (
            <div key={label}>
              <p className="text-xl font-semibold" style={{ color: "#F3EFE6" }}>
                {val}
              </p>
              <p
                className="text-xs uppercase tracking-wider mt-1"
                style={{ color: "#8A877F" }}
              >
                {label}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Right Panel */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2 mb-8 md:hidden">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold"
              style={{
                background: `linear-gradient(135deg, ${gold}, ${goldBright})`,
                color: "#0B0B0C",
              }}
            >
              ID
            </div>
            <span
              className="text-lg font-semibold tracking-tight"
              style={{ color: "#F3EFE6" }}
            >
              IDENTEE
            </span>
          </div>

          {APP !== "admin" && step !== "team" && step !== "phone" && (
            <button type="button" onClick={goBack} className="text-sm mb-4 hover:underline" style={{ background: "none", border: 0, padding: "10px 0", color: goldBright, cursor: "pointer" }}>
              ← {why.back.label}
            </button>
          )}

          {/* the site's heading font (Cormorant Garamond is never loaded, so it showed as Times) */}
          <h2
            className="text-2xl font-bold mb-1"
            style={{
              color: "#F3EFE6",
              fontFamily: "'Bricolage Grotesque', 'Helvetica Neue', Arial, sans-serif",
              letterSpacing: "-0.01em",
            }}
          >
            {headings[step][0]}
          </h2>
          <p className="text-sm mb-8" style={{ color: "#8A877F" }}>
            {headings[step][1]}
          </p>
          {APP !== "admin" && why.reason && step !== "team" && step !== "phone" && (
            <p role="status" className="text-sm mb-6" style={{ color: "#F3EFE6", background: "#C9A24B1A", border: "1px solid #C9A24B55", borderRadius: 10, padding: "10px 12px", lineHeight: 1.5 }}>
              <strong style={{ color: "#F0D585" }}>{why.reason}</strong> {why.then}
            </p>
          )}
          {expired && step === "identifier" && (
            <p role="status" className="text-sm mb-6" style={{ color: "#F0D585", background: "#C9A24B1A", border: "1px solid #C9A24B55", borderRadius: 10, padding: "10px 12px", lineHeight: 1.5 }}>
              {APP === "admin" ? "Your login has expired — please log in again." : "Your login has expired — please log in again. Anything you were designing is still here."}
            </p>
          )}

          {step === "identifier" && (
            <>
              <div className="mb-6">
                <Label>{ID_LABEL}</Label>
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onKeyDown={onEnter(sendCode)}
                  type={PHONE_LOGIN ? "text" : "email"}
                  placeholder={
                    PHONE_LOGIN ? "you@example.com or 98765 43210" : "you@example.com"
                  }
                  autoComplete="username"
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none transition-all"
                  style={inputStyle(!!error)}
                />
                <ErrorText>{error}</ErrorText>
              </div>
              <PrimaryButton
                onClick={sendCode}
                loading={loading}
                loadingText="Sending code…"
              >
                Continue
              </PrimaryButton>
              <p
                className="text-xs text-center mt-6 leading-relaxed"
                style={{ color: "#B9B4A8" }} // (24 Dec 2026) was #5A5852, 2.8 : 1 on this black: hard to read
              >
                {APP === "admin"
                  ? "Not on the team list yet? Ask an IDENTEE admin to add your email."
                  : "New to IDENTEE? We'll create your account after you verify the code."}
              </p>
            </>
          )}

          {step === "otp" && (
            <>
              <div className="mb-6">
                <div className="flex justify-between items-baseline">
                  <Label>6-digit code</Label>
                  <button
                    type="button"
                    onClick={changeIdentifier}
                    className="text-xs hover:underline mb-1.5"
                    style={{ color: goldBright }}
                  >
                    Change
                  </button>
                </div>
                <input
                  ref={otpRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={onEnter(verifyCode)}
                  placeholder="••••••"
                  className="w-full px-3.5 py-2.5 rounded-lg border text-lg tracking-[0.5em] text-center outline-none transition-all"
                  style={inputStyle(!!error)}
                />
                <ErrorText>{error}</ErrorText>
                <div className="flex justify-end mt-2">
                  {resendIn > 0 ? (
                    <span className="text-xs" style={{ color: "#5A5852" }}>
                      Resend code in {resendIn}s
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={sendCode}
                      disabled={loading}
                      className="text-xs hover:underline disabled:opacity-60"
                      style={{ color: goldBright }}
                    >
                      Resend code
                    </button>
                  )}
                </div>
              </div>
              <PrimaryButton
                onClick={verifyCode}
                loading={loading}
                loadingText="Verifying…"
              >
                Verify & continue
              </PrimaryButton>
            </>
          )}

          {step === "profile" && (
            <>
              <div className="mb-5">
                <Label htmlFor="login-name">Your name</Label>
                <input
                  id="login-name"
                  ref={nameRef}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    if (mobile) createAccount();
                    else mobileRef.current?.focus();
                  }}
                  placeholder="Full name"
                  autoComplete="name"
                  maxLength={50}
                  className="w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none transition-all"
                  style={inputStyle(!!error)}
                />
                <ErrorText>{error}</ErrorText>
              </div>
              <div className="mb-4">
                <MobileBox inputRef={mobileRef} value={mobile} onChange={setMobile} onEnter={createAccount} error={mobileError} offers={offers} onOffers={setOffers} />
              </div>
              <PrimaryButton
                onClick={createAccount}
                loading={loading}
                loadingText="Creating account…"
              >
                Create account
              </PrimaryButton>
              {/* a way back from the name step: wrong email or number, or someone else's */}
              <button
                type="button"
                onClick={changeIdentifier}
                disabled={loading}
                className="mt-4 w-full text-sm underline underline-offset-4"
                style={{ background: "none", border: 0, color: "#6B6559", cursor: "pointer" }}
              >
                Not you? Start again
              </button>
            </>
          )}

          {step === "phone" && (
            <>
              <div className="mb-4">
                <MobileBox inputRef={mobileRef} value={mobile} onChange={setMobile} onEnter={saveMobile} error={mobileError} offers={offers} onOffers={setOffers} />
              </div>
              <PrimaryButton onClick={saveMobile} loading={loading} loadingText="Saving…">
                Save and continue
              </PrimaryButton>
              <button
                type="button"
                onClick={skipMobile}
                disabled={loading}
                className="mt-3 w-full text-sm underline underline-offset-4"
                style={{ background: "none", border: 0, padding: "12px 0", color: "#F3EFE6", cursor: "pointer" }}
              >
                Later
              </button>
            </>
          )}

          {step === "team" && (
            <>
              <p className="text-sm mb-6" style={{ color: "#B9B4A8", lineHeight: 1.6, overflowWrap: "anywhere" }}>
                <strong style={{ color: "#F3EFE6" }}>{teamWho}</strong> is an admin or seller account, so it isn't logged
                in here. To shop as a customer, use a different email.
              </p>
              <a
                href={adminHref("/login")}
                className="block w-full py-2.5 text-sm font-medium rounded-lg text-center transition-all active:scale-[0.98]"
                style={{ background: `linear-gradient(135deg, ${gold}, ${goldBright})`, color: "#0B0B0C", textDecoration: "none" }}
              >
                Go to the admin website
              </a>
              <button
                type="button"
                onClick={() => {
                  setIdentifier("");
                  setTeamWho("");
                  changeIdentifier();
                }}
                className="mt-4 w-full text-sm underline underline-offset-4"
                style={{ background: "none", border: 0, color: "#8A877F", cursor: "pointer" }}
              >
                Log in with another email
              </button>
            </>
          )}
        </div>
      </div>

      {/* Toast */}
      <div
        className={`fixed top-5 right-5 text-sm px-4 py-3 rounded-xl shadow-lg transition-all duration-300 z-50 max-w-xs
          ${toast.show ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-2 pointer-events-none"}`}
        style={{
          background: "#16161A",
          border: `1px solid ${gold}44`,
          color: "#F3EFE6",
        }}
      >
        {toast.msg}
      </div>
    </div>
  );
}
