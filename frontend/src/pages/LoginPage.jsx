import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useDispatch } from "react-redux";
import authService from "../services/authService";
import { setCredentials } from "../redux/slices/authSlice";
import { APP, adminHref } from "../utils/siteUrls";
import { isTeamAccount } from "../utils/teamAccount";
import { safeNextPath } from "../utils/fc2aPageHelpers";
import { loginWhy } from "../utils/loginWhy";
import { isMobile, MOBILE_MSG, showMobile, typedMobile } from "../utils/mobileNumber";
import { cleanOptions, EMAIL_ONLY, insideAnApp, keepOptions, keptOptions } from "../utils/loginOptions";
import GoogleButton from "../components/GoogleButton";

const gold = "#C9A24B";
const goldBright = "#F0D585";

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// (29 Dec 2026, the owner) the mobile number is the main login in the shop; Google and an email code are the other two.
// The backend says which are switched on (utils/loginOptions.js); with none of the new ones on, this is the email page
// as before. The admin website always logs in with email.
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

// a mobile number: to log in with, or (25 Dec 2026) the one the shop reaches the customer on
function MobileBox({ inputRef, value, onChange, onEnter, error, note, autoFocus }) {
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
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(typedMobile(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && onEnter()}
          placeholder="98765 43210"
          aria-invalid={!!error}
          aria-describedby={note ? "login-mobile-note" : undefined}
          className="flex-1 min-w-0 px-3.5 py-2.5 text-sm outline-none"
          style={{ background: "transparent", color: "#F3EFE6" }}
        />
      </div>
      <ErrorText>{error}</ErrorText>
      {note && (
        <p id="login-mobile-note" className="text-xs mt-1.5" style={{ color: "#B9B4A8" }}>
          {note}
        </p>
      )}
    </>
  );
}

const OffersTick = ({ on, onChange }) => (
  <label className="flex items-center gap-2.5 text-sm mt-2 cursor-pointer" style={{ color: "#F3EFE6", padding: "10px 0" }}>
    <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, accentColor: gold, flexShrink: 0 }} />
    Send me offers on WhatsApp
  </label>
);

const SecondButton = ({ onClick, disabled, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="w-full text-sm font-medium rounded-lg transition-all active:scale-[0.98] disabled:opacity-60"
    style={{ minHeight: 44, background: "transparent", border: "1px solid #3A3A40", color: "#F3EFE6", cursor: "pointer" }}
  >
    {children}
  </button>
);

const TextButton = ({ onClick, disabled, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="mt-3 w-full text-sm underline underline-offset-4"
    style={{ background: "none", border: 0, padding: "12px 0", color: "#F3EFE6", cursor: "pointer" }}
  >
    {children}
  </button>
);

// MSG91 can take 10 seconds and more to answer: say so, or the customer thinks it hangs and goes away
function SlowNote() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 3000);
    return () => clearTimeout(t);
  }, []);
  return (
    <p role="status" className="text-sm text-center mt-3" style={{ color: "#F0D585", minHeight: 20 }}>
      {show ? "Sending your SMS. This can take up to 20 seconds." : ""}
    </p>
  );
}

const Or = () => (
  <div className="flex items-center gap-3 my-5 text-xs" style={{ color: "#B9B4A8" }}>
    <span className="flex-1" style={{ height: 1, background: "#3A3A40" }} />
    or
    <span className="flex-1" style={{ height: 1, background: "#3A3A40" }} />
  </div>
);

// Steps: "identifier" -> "otp" -> logged in, or one of
//   "profile"  a new customer: name, and the email or mobile number that is still missing
//   "phone"    an email / Google customer without a mobile login: asked for the number ("Later" is fine) -> "confirm"
//   "mine"     the email is on somebody's mobile account, only typed there: is that their number?
// `held` is a login proved on the way (a number or an email) that goes on the account they log in to next.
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
  const [waiting, setWaiting] = useState(null); // logged in, being asked for a number (steps "phone" and "confirm")
  const [options, setOptions] = useState(() => (APP === "admin" ? EMAIL_ONLY : keptOptions()));
  const [picked, setPicked] = useState(""); // "phone" / "email" once they chose; before that the main login
  const [loginMobile, setLoginMobile] = useState("");
  const [email, setEmail] = useState(""); // a mobile customer's email, for the order emails
  const [emailError, setEmailError] = useState("");
  const [emailTaken, setEmailTaken] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const [signup, setSignup] = useState({ channel: "email" }); // { channel, knownNumber, notMine }
  const [phoneHint, setPhoneHint] = useState("");
  const [held, setHeld] = useState(null); // { token, channel, text }
  const touched = useRef(false); // typed or chose something: the page doesn't change under their fingers
  const emailRef = useRef(null);
  const [signupToken, setSignupToken] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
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
    if (APP === "admin") return;
    let left = false;
    const use = (o) => !left && !touched.current && setOptions(o);
    const slow = setTimeout(() => setOptions((o) => o || EMAIL_ONLY), 2500); // the email code always works
    authService
      .loginOptions()
      .then((d) => {
        const o = cleanOptions(d);
        keepOptions(o);
        use(o);
      })
      .catch((err) => use(err.response?.status === 404 ? EMAIL_ONLY : keptOptions() || EMAIL_ONLY)) // (404: a backend from before this)
      .finally(() => clearTimeout(slow));
    return () => {
      left = true;
      clearTimeout(slow);
    };
  }, []);

  const way = picked || (options?.phone && held?.channel !== "phone" ? "phone" : "email");
  const loginWith = way === "phone" ? loginMobile : identifier.trim();
  const googleOn = Boolean(options?.google) && held?.channel !== "email" && !insideAnApp();

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step === "otp" || step === "confirm") otpRef.current?.focus();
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

  const send = async (to, nextStep) => {
    setSendingSms(!to.includes("@"));
    let data;
    try {
      data = await authService.requestOtp(to);
    } finally {
      setSendingSms(false);
    }
    setSentTo(data.message);
    setResendIn(data.resendAfter || 30);
    setOtp("");
    setStep(nextStep);
  };

  const sendCode = async () => {
    if (way === "phone" ? !isMobile(loginMobile) : !EMAIL_RX.test(loginWith)) {
      setError(way === "phone" ? `${MOBILE_MSG}.` : "Enter a valid email address.");
      return;
    }
    setError("");
    setGoogleError("");
    setLoading(true);
    try {
      await send(loginWith, "otp");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  // what the backend says after a code or a Google login that was right
  const goOn = async (data) => {
    if (data.usesPhone) {
      setHeld(null);
      setSignupToken(data.signupToken);
      setPhoneHint(data.phoneHint);
      if (data.suggestName) setName((n) => n || data.suggestName);
      return setStep("mine");
    }
    if (data.needsProfile) {
      setSignupToken(data.signupToken);
      setSignup({ channel: data.channel || "email", knownNumber: data.knownNumber });
      if (data.suggestName) setName((n) => n || data.suggestName);
      if (held?.channel === "phone") setMobile(held.text);
      setMobileError("");
      setEmailError("");
      setEmailTaken(false);
      return setStep("profile");
    }
    const { askPhone, confirmPhone, suggestPhone, ...loggedIn } = data;
    let user = loggedIn;
    let ask = askPhone && APP !== "admin";
    if (held && !isTeamAccount(user)) {
      try {
        user = { ...user, ...(await authService.linkLogin(user.token, held.token)) };
        if (user.phone) ask = false;
      } catch (err) {
        showToast(apiError(err)); // they are logged in all the same
      }
      setHeld(null);
    }
    if (!ask) return finishLogin(user);
    // a customer without a mobile login: asked, "Later" is fine
    setWaiting({ user, confirm: Boolean(confirmPhone) });
    setMobile(typedMobile(suggestPhone));
    setMobileError("");
    setStep("phone");
  };

  const verifyCode = async (typed) => {
    const code = typeof typed === "string" ? typed : otp;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code.");
      return;
    }
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      if (step === "confirm") {
        const proof = await authService.provePhone(mobile, code);
        finishLogin({ ...waiting.user, ...(await authService.linkLogin(waiting.user.token, proof)) });
      } else await goOn(await authService.verifyOtp(loginWith, code));
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  const googleTicket = async (credential) => {
    touched.current = true;
    setError("");
    setGoogleError("");
    setLoading(true);
    try {
      await goOn(await authService.google(credential));
    } catch (err) {
      setGoogleError(apiError(err));
    } finally {
      setLoading(false);
    }
  };

  const createAccount = async () => {
    const byPhone = signup.channel === "phone";
    const noName = name.trim().length < 2;
    const noOther = byPhone ? !EMAIL_RX.test(email.trim()) : !isMobile(mobile);
    setError(noName ? "Please enter your name." : "");
    setEmailTaken(false);
    setMobileError(noOther && !byPhone ? `${MOBILE_MSG}.` : "");
    setEmailError(noOther && byPhone ? "Enter a valid email address." : "");
    if (noName || noOther) {
      (noName ? nameRef : byPhone ? emailRef : mobileRef).current?.focus();
      return;
    }
    setLoading(true);
    try {
      const user = await authService.completeSignup(signupToken, {
        name: name.trim(),
        whatsappOffers: offers,
        ...(byPhone ? { email: email.trim() } : { contactPhone: mobile }),
        ...(held?.channel === "phone" ? { heldToken: held.token } : {}),
        ...(signup.notMine ? { notMine: true } : {}),
      });
      finishLogin(user);
    } catch (err) {
      const msg = apiError(err);
      if (err.response?.data?.emailTaken) {
        setEmailTaken(true);
        setEmailError(msg);
        return;
      }
      // Signup token expired — start over.
      if (err.response?.status === 401) {
        setStep("identifier");
        setOtp("");
        setSignupToken("");
        setHeld(null);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // a new number, but they have an account already: they log in to it, and the number goes on it
  const haveAccount = () => {
    setHeld({ token: signupToken, channel: "phone", text: loginMobile });
    setIdentifier(emailTaken ? email.trim() : "");
    setPicked("email");
    setGoogleError("");
    changeIdentifier();
  };
  // an email that is on their own mobile account: they log in with the number, and the email is confirmed on it
  const isMine = () => {
    setHeld({ token: signupToken, channel: "email", text: identifier.trim() });
    setPicked("phone");
    changeIdentifier();
  };
  const notMine = () => {
    setSignup({ channel: "email", notMine: true });
    setMobileError("");
    setError("");
    setStep("profile");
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
      await authService.saveContactPhone(waiting.user.token, { contactPhone: mobile, whatsappOffers: offers });
      if (!waiting.confirm) return finishLogin(waiting.user);
      setError("");
      await send(mobile, "confirm");
    } catch (err) {
      setMobileError(`${apiError(err)}. Try again, or tap Later.`.replace("..", "."));
    } finally {
      setLoading(false);
    }
  };
  const resendConfirm = async () => {
    setError("");
    setLoading(true);
    try {
      await send(mobile, "confirm");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  };
  const skipMobile = () => {
    authService.saveContactPhone(waiting.user.token, { later: true }).catch(() => {}); // not saved: asked again next login
    finishLogin(waiting.user);
  };

  const changeIdentifier = () => {
    setStep("identifier");
    setOtp("");
    setError("");
  };
  const startAgain = () => {
    setHeld(null);
    setPicked("");
    changeIdentifier();
  };
  const changeWay = (to) => {
    touched.current = true;
    setPicked(to);
    setError("");
    setGoogleError("");
  };

  const onEnter = (action) => (e) => {
    if (e.key === "Enter") action();
  };

  const headings = {
    // (the admin website: only the team logs in there — a new account is made by an admin, Customers → Add an admin)
    identifier:
      APP === "admin"
        ? ["IDENTEE Admin", "Team members log in with their email"]
        : held?.channel === "phone"
          ? ["Log in to your account", `We add ${showMobile(held.text)} to it, so next time your number is enough`]
          : held
            ? ["Log in with your number", "We confirm your email on that account, so both work next time"]
            : ["Welcome", way === "phone" ? "Log in or sign up with your mobile number" : "Log in or sign up with your email address"],
    otp: ["Enter the code", sentTo],
    profile: ["Almost there", signup.channel === "phone" ? "Your name and email, and your account is ready" : "Your name and mobile number, and your account is ready"],
    phone: ["Your mobile number", waiting?.confirm ? "Confirm it once, and next time you can log in with it" : "So we can reach you about your order. You still log in with your email."],
    confirm: ["Enter the code", sentTo],
    mine: ["Is this your number?", `This email is on an account that logs in with ${phoneHint}`],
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

          {APP !== "admin" && !["team", "phone", "confirm"].includes(step) && (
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
          {APP !== "admin" && why.reason && !["team", "phone", "confirm"].includes(step) && (
            <p role="status" className="text-sm mb-6" style={{ color: "#F3EFE6", background: "#C9A24B1A", border: "1px solid #C9A24B55", borderRadius: 10, padding: "10px 12px", lineHeight: 1.5 }}>
              <strong style={{ color: "#F0D585" }}>{why.reason}</strong> {why.then}
            </p>
          )}
          {expired && step === "identifier" && (
            <p role="status" className="text-sm mb-6" style={{ color: "#F0D585", background: "#C9A24B1A", border: "1px solid #C9A24B55", borderRadius: 10, padding: "10px 12px", lineHeight: 1.5 }}>
              {APP === "admin" ? "Your login has expired — please log in again." : "Your login has expired — please log in again. Anything you were designing is still here."}
            </p>
          )}

          {step === "identifier" && !options && (
            <div role="status" aria-label="Loading" className="animate-pulse" style={{ height: 118, borderRadius: 10, background: "#16161A" }} />
          )}

          {step === "identifier" && options && (
            <>
              <div className="mb-6">
                {way === "phone" ? (
                  <MobileBox
                    key="login"
                    value={loginMobile}
                    onChange={(v) => {
                      touched.current = true;
                      setLoginMobile(v);
                    }}
                    onEnter={sendCode}
                    error={error}
                    autoFocus
                  />
                ) : (
                  <>
                    <Label htmlFor="login-email">Email address</Label>
                    <input
                      id="login-email"
                      value={identifier}
                      onChange={(e) => {
                        touched.current = true;
                        setIdentifier(e.target.value);
                      }}
                      onKeyDown={onEnter(sendCode)}
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="username"
                      autoFocus
                      className="w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none transition-all"
                      style={inputStyle(!!error)}
                    />
                    <ErrorText>{error}</ErrorText>
                  </>
                )}
              </div>
              <PrimaryButton
                onClick={sendCode}
                loading={loading}
                loadingText={sendingSms || !options.google ? "Sending code…" : "Please wait…"}
              >
                {way === "phone" ? "Get code by SMS" : "Continue"}
              </PrimaryButton>
              {sendingSms && <SlowNote />}
              {(googleOn || (options.phone && !held)) && <Or />}
              {googleOn && (
                <div className="mb-3">
                  <GoogleButton clientId={options.google} onTicket={googleTicket} busy={loading} />
                  <ErrorText>{googleError}</ErrorText>
                </div>
              )}
              {options.phone && !held && (
                <SecondButton onClick={() => changeWay(way === "phone" ? "email" : "phone")} disabled={loading}>
                  {way === "phone" ? "Use email instead" : "Use mobile number instead"}
                </SecondButton>
              )}
              {held ? (
                <TextButton onClick={startAgain} disabled={loading}>
                  Start again
                </TextButton>
              ) : (
                <p
                  className="text-xs text-center mt-6 leading-relaxed"
                  style={{ color: "#B9B4A8" }} // (24 Dec 2026) was #5A5852, 2.8 : 1 on this black: hard to read
                >
                  {APP === "admin"
                    ? "Not on the team list yet? Ask an IDENTEE admin to add your email."
                    : "New to IDENTEE? We'll create your account after you verify the code."}
                </p>
              )}
            </>
          )}

          {(step === "otp" || step === "confirm") && (
            <>
              <div className="mb-6">
                <div className="flex justify-between items-baseline">
                  <Label htmlFor="login-code">6-digit code</Label>
                  <button
                    type="button"
                    onClick={step === "confirm" ? () => setStep("phone") : changeIdentifier}
                    className="text-xs hover:underline"
                    style={{ color: goldBright, padding: "14px 0 14px 24px", margin: "-14px 0 -8px" }}
                  >
                    Change
                  </button>
                </div>
                <input
                  id="login-code"
                  ref={otpRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => {
                    const code = e.target.value.replace(/\D/g, "");
                    setOtp(code);
                    // the phone fills the code in from the SMS: nothing more to press
                    if (code.length === 6 && otp.length < 6) verifyCode(code);
                  }}
                  onKeyDown={onEnter(verifyCode)}
                  placeholder="••••••"
                  className="w-full px-3.5 py-2.5 rounded-lg border text-lg tracking-[0.5em] text-center outline-none transition-all"
                  style={inputStyle(!!error)}
                />
                <ErrorText>{error}</ErrorText>
                <div className="flex justify-end mt-2">
                  {resendIn > 0 ? (
                    <span className="text-xs" style={{ color: "#B9B4A8" }}>
                      Resend code in {resendIn}s
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={step === "confirm" ? resendConfirm : sendCode}
                      disabled={loading}
                      className="text-xs hover:underline disabled:opacity-60"
                      style={{ color: goldBright, padding: "14px 0 14px 24px", margin: "-14px 0" }}
                    >
                      Resend code
                    </button>
                  )}
                </div>
              </div>
              <PrimaryButton
                onClick={verifyCode}
                loading={loading}
                loadingText={sendingSms ? "Sending code…" : "Verifying…"}
              >
                Verify & continue
              </PrimaryButton>
              {sendingSms && <SlowNote />}
              {step === "confirm" && (
                <TextButton onClick={skipMobile} disabled={loading}>
                  Later
                </TextButton>
              )}
              {step === "otp" && way === "phone" && !held && (
                <TextButton
                  onClick={() => {
                    changeWay("email");
                    changeIdentifier();
                  }}
                  disabled={loading}
                >
                  No SMS? Use email instead
                </TextButton>
              )}
            </>
          )}

          {step === "profile" && (
            <>
              {signup.knownNumber && (
                <p role="status" className="text-sm mb-5" style={{ color: "#F3EFE6", background: "#C9A24B1A", border: "1px solid #C9A24B55", borderRadius: 10, padding: "10px 12px", lineHeight: 1.5 }}>
                  This number is already written on an IDENTEE account. If it is yours, tap <strong style={{ color: "#F0D585" }}>I already have an account</strong> below, and your orders and designs stay together.
                </p>
              )}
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
                    if (signup.channel === "phone" ? email : mobile) createAccount();
                    else (signup.channel === "phone" ? emailRef : mobileRef).current?.focus();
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
                {signup.channel === "phone" ? (
                  <>
                    <Label htmlFor="signup-email">Email address</Label>
                    <input
                      id="signup-email"
                      ref={emailRef}
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setEmailTaken(false);
                        setEmailError("");
                      }}
                      onKeyDown={(e) => e.key === "Enter" && createAccount()}
                      placeholder="you@example.com"
                      autoComplete="email"
                      maxLength={254}
                      aria-invalid={!!emailError}
                      className="w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none transition-all"
                      style={inputStyle(!!emailError)}
                    />
                    <ErrorText>{emailError}</ErrorText>
                    <p className="text-xs mt-1.5" style={{ color: "#B9B4A8" }}>
                      {emailTaken ? "Is it yours? Tap “I already have an account” below." : "For your order confirmation and updates."}
                    </p>
                  </>
                ) : (
                  <MobileBox key="signup" inputRef={mobileRef} value={mobile} onChange={setMobile} onEnter={createAccount} error={mobileError} note="For delivery updates about your order." />
                )}
                <OffersTick on={offers} onChange={setOffers} />
              </div>
              <PrimaryButton
                onClick={createAccount}
                loading={loading}
                loadingText="Creating account…"
              >
                Create account
              </PrimaryButton>
              {signup.channel === "phone" && (
                <div className="mt-3">
                  <SecondButton onClick={haveAccount} disabled={loading}>
                    I already have an account
                  </SecondButton>
                </div>
              )}
              {/* a way back from the name step: wrong email or number, or someone else's */}
              <TextButton onClick={startAgain} disabled={loading}>
                Not you? Start again
              </TextButton>
            </>
          )}

          {step === "phone" && (
            <>
              <div className="mb-4">
                <MobileBox key="ask" inputRef={mobileRef} value={mobile} onChange={setMobile} onEnter={saveMobile} error={mobileError} note={waiting?.confirm ? "We send a code by SMS to confirm it. Also used for delivery updates." : "For delivery updates about your order."} />
                <OffersTick on={offers} onChange={setOffers} />
              </div>
              <PrimaryButton onClick={saveMobile} loading={loading} loadingText={waiting?.confirm ? "Sending code…" : "Saving…"}>
                {waiting?.confirm ? "Get code by SMS" : "Save and continue"}
              </PrimaryButton>
              {sendingSms && <SlowNote />}
              <TextButton onClick={skipMobile} disabled={loading}>
                Later
              </TextButton>
            </>
          )}

          {step === "mine" && (
            <>
              <PrimaryButton onClick={isMine}>Yes, log in with that number</PrimaryButton>
              <div className="mt-3">
                <SecondButton onClick={notMine}>No, that isn't my number</SecondButton>
              </div>
              <TextButton onClick={startAgain}>Start again</TextButton>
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
                  startAgain();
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
