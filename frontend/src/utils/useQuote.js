// utils/useQuote.js (24 Dec 2026)
//
// The server's own price for what is being bought (POST /api/orders/quote): the cart and the Order Summary show its
// delivery charge and total, so the amount can't change on the payment step. Nothing is worked out here.
import { useEffect, useState } from "react";
import checkoutService from "../services/checkoutService";

/**
 * @param checkout  what the payment step sends ({ shippingAddress, couponCode, buyNow }); null = nothing to price
 * @param token     the login
 * @param stamp     changes when the server's cart changed (the cart is priced on the server, not sent)
 * @returns { price, loading, error, retry } — price = quote.priceBreakdown for exactly this checkout, or null
 */
export function useQuote(checkout, token, stamp = "") {
  const body = checkout && token ? JSON.stringify(checkout) : "";
  const key = body && `${body}|${stamp}`;
  const [got, setGot] = useState({ key: "", price: null, error: "" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    checkoutService
      .getQuote(JSON.parse(body), token)
      .then((q) => alive && setGot({ key, price: q.priceBreakdown, error: "" }))
      .catch((err) => alive && setGot({ key, price: null, error: err.response?.data?.message || "Couldn't work out the total." }));
    return () => {
      alive = false;
    };
  }, [key, body, token, tries]);
  const now = got.key === key ? got : null; // (an older answer is never shown for a changed cart)
  const retry = () => {
    setGot({ key: "", price: null, error: "" });
    setTries((n) => n + 1);
  };
  return { price: now?.price || null, error: now?.error || "", loading: Boolean(key) && !now, retry };
}
