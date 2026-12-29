import { mailer, fromAddress } from "../utils/mailer.js";
import axios from "axios";

// Delivers login OTPs by email or SMS.
//
// SMS provider is picked with SMS_PROVIDER in .env:
//   console (default) — prints the code to the server console. Development only;
//                       in production phone login is reported as unavailable.
//   msg91widget       — (29 Dec 2026) MSG91's OTP widget, called from this server. MSG91 makes the code, sends it and
//                       checks it; its default message works before our own is DLT-approved. Needs MSG91_WIDGET_ID and
//                       MSG91_WIDGET_TOKEN, and "Mobile integration" ON in the widget. (Their website script is not
//                       used on purpose: it loads a tracker of another company and hands it the customer's number.)
//   msg91             — needs MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID (a DLT-approved
//                       template whose variable is named "otp").
// To add another provider, add a function to smsProviders below.

const isProduction = process.env.NODE_ENV === "production";

export class OtpDeliveryError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

/* ---------------- EMAIL ---------------- */

// The email setup (Gmail, Zoho, Brevo …) lives in utils/mailer.js, shared by every email the site sends.

const sendEmailOtp = async (email, code) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    if (isProduction) {
      throw new OtpDeliveryError("Email delivery is not configured", 503);
    }
    console.log(`[OTP][email:dev] ${email} -> ${code}`);
    return;
  }

  try {
    await mailer().sendMail({
      from: fromAddress(),
      to: email,
      subject: `${code} is your IDENTEE login code`,
      text: `Your IDENTEE login code is ${code}. It expires in 10 minutes. If you didn't request it, you can ignore this email.`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;line-height:1.6;">
          <h2 style="color:#8A6F2E;margin-bottom:4px;">IDENTEE</h2>
          <p>Your login code is:</p>
          <p style="font-size:28px;font-weight:bold;letter-spacing:6px;background:#f5f1e6;padding:12px 18px;display:inline-block;border-radius:8px;">${code}</p>
          <p>It expires in <strong>10 minutes</strong>. Never share this code with anyone.</p>
          <p style="color:gray;font-size:12px;">If you didn't request this, you can safely ignore this email.</p>
        </div>`,
    });
  } catch (err) {
    console.error("[OTP] email send failed:", err.message);
    throw new OtpDeliveryError("Couldn't send the email. Please try again.");
  }
};

/* ---------------- SMS ---------------- */

const smsProviders = {
  console: async (phone, code) => {
    if (isProduction) {
      throw new OtpDeliveryError(
        "Login with mobile number isn't available yet. Please use your email.",
        503,
      );
    }
    console.log(`[OTP][sms:dev] ${phone} -> ${code}`);
  },

  msg91: async (phone, code) => {
    const { MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID } = process.env;
    if (!MSG91_AUTH_KEY || !MSG91_OTP_TEMPLATE_ID) {
      throw new OtpDeliveryError("SMS delivery is not configured", 503);
    }
    try {
      await axios.post(
        "https://control.msg91.com/api/v5/flow",
        {
          template_id: MSG91_OTP_TEMPLATE_ID,
          short_url: "0",
          recipients: [{ mobiles: phone.replace("+", ""), otp: code }],
        },
        { headers: { authkey: MSG91_AUTH_KEY }, timeout: 10000 },
      );
    } catch (err) {
      console.error("[OTP] MSG91 send failed:", err.response?.data || err.message);
      throw new OtpDeliveryError("Couldn't send the SMS. Please try again.");
    }
  },
};

/* ---- MSG91's widget: it keeps the code, we keep its request id ---- */

const WIDGET_API = "https://control.msg91.com/api/v5/widget";
const providerName = () => String(process.env.SMS_PROVIDER || "console").trim().toLowerCase();
const env = (name) => String(process.env[name] || "").trim();

export const widgetSends = () => providerName() === "msg91widget";

/** is the SMS side really set up? (a half-finished setup must not show a mobile login that can't work) */
export const smsReady = () => {
  if (widgetSends()) return Boolean(env("MSG91_WIDGET_ID") && env("MSG91_WIDGET_TOKEN"));
  if (providerName() === "msg91") return Boolean(env("MSG91_AUTH_KEY") && env("MSG91_OTP_TEMPLATE_ID"));
  return providerName() === "console" && !isProduction;
};

// Mobile login shows only when it is switched on AND the SMS side is set up. The website asks for this
// (GET /api/users/login-options), so switching it needs no new website build.
export const phoneLoginEnabled = () => env("PHONE_LOGIN_ENABLED") === "true" && smsReady();

const widgetCall = async (path, body, timeout) => {
  const { data } = await axios.post(
    `${WIDGET_API}/${path}`,
    { widgetId: env("MSG91_WIDGET_ID"), tokenAuth: env("MSG91_WIDGET_TOKEN"), ...body },
    // (it answers some refusals with 200 and some with 4xx: both are read the same way)
    { timeout, validateStatus: (s) => s < 500 },
  );
  return data && typeof data === "object" ? data : {};
};
const said = (d) => `${d.code || ""} ${typeof d.message === "string" ? d.message : JSON.stringify(d.message || d.errors || "")}`.trim().slice(0, 200);

/** @returns {Promise<string>} MSG91's id for this code */
export const startWidgetOtp = async (phone) => {
  let d;
  try {
    // (29 Dec 2026, measured on the live server: 12.3 seconds.) Giving up early is the worst answer: the SMS is paid for
    // and still arrives, but its code can't be used because we never got MSG91's id for it.
    d = await widgetCall("sendOtpMobile", { identifier: phone.replace("+", "") }, 40000);
  } catch (err) {
    console.error("[OTP] MSG91 send failed:", err.message);
    throw new OtpDeliveryError("Couldn't send the SMS. Please try again, or use your email.");
  }
  // ("invisible" checking has no code to type: it would prove this server's network, not the customer's phone)
  if (d.type !== "success" || typeof d.message !== "string" || !d.message || d.invisibleVerified) {
    console.error("[OTP] MSG91 refused to send:", said(d));
    throw new OtpDeliveryError("Couldn't send the SMS. Please try again, or use your email.");
  }
  return d.message;
};

/** @returns {Promise<boolean>} was that the code? */
export const checkWidgetOtp = async (requestId, code) => {
  let d;
  try {
    d = await widgetCall("verifyOtp", { reqId: requestId, otp: String(code) }, 15000);
  } catch (err) {
    console.error("[OTP] MSG91 check failed:", err.message);
    throw new OtpDeliveryError("Couldn't check the code just now. Please try again.");
  }
  if (d.type === "success") return true;
  console.warn("[OTP] MSG91 didn't accept a code:", said(d));
  return false;
};

const sendSmsOtp = async (phone, code) => {
  const name = providerName();
  const provider = smsProviders[name];
  if (!provider) throw new OtpDeliveryError(`Unknown SMS_PROVIDER "${name}"`, 500);
  await provider(phone, code);
};

export const deliverOtp = (channel, identifier, code) =>
  channel === "email" ? sendEmailOtp(identifier, code) : sendSmsOtp(identifier, code);
