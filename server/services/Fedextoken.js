import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

/**
 * Get FedEx OAuth Token
 **/
const getFedExToken = async () => {
  // (14 Dec 2026) This used to print the FedEx client id and account number
  // into the server log on every call. Secrets and ids are no longer logged.
  try {
    const response = await axios.post(
      process.env.FEDEX_AUTH_URL,
      new URLSearchParams({
        grant_type: "client_credentials",
        client_id: process.env.FEDEX_CLIENT_ID,
        client_secret: process.env.FEDEX_CLIENT_SECRET,
      }),
      {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );
    return response.data.access_token;
  } catch (error) {
    // (14 Dec 2026) Short error only (status + FedEx error codes), never the
    // whole response body.
    const codes = fedexErrorCodes(error);
    console.error(
      "FedEx Authentication Error:",
      error.response?.status || "",
      codes || error.message
    );
    throw new Error(
      `Failed to authenticate with FedEx API: ${codes || error.message}`
    );
  }
};

// (14 Dec 2026) Pick only FedEx's error codes out of a failed call, so logs
// never carry tokens, addresses or account numbers.
const fedexErrorCodes = (error) => {
  const errs = error?.response?.data?.errors;
  if (!Array.isArray(errs) || !errs.length) return "";
  return errs
    .map((e) => String(e?.code || "").slice(0, 80))
    .filter(Boolean)
    .join(", ");
};

export { getFedExToken, fedexErrorCodes };
