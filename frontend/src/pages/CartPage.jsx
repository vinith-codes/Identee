// Route this at: <Route path="/cart" element={<CartPage />} />

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchCart,
  updateCartItemQty,
  removeCartItem,
} from "../redux/slices/cartWishlistSlice";
import { imageUrl } from "../utils/imageUrl";
import customizationService from "../services/customizationService";
import EmptyState from "../components/EmptyState";
import { useShopOpen } from "../utils/shopOpen";
import { useShippingRule } from "../utils/sitePricing";
import { moreForFree } from "../utils/fc2Shop";
import { useQuote } from "../utils/useQuote";
import { arrivesIn, itemKind } from "../utils/policyRules";


const C = {
  bg: "#FFFFFF",
  ink: "#15130F",
  muted: "#71695B",
  border: "#ECE4D2",
  gold: "#C9A24B",
  danger: "#DC2626",
};

// (14 Dec 2026, phone check) 26 → 34 px: the − and + were hard to hit with a thumb (and the Remove link next to them is
// given a bigger tap area below, its look unchanged)
const qtyBtnStyle = {
  width: 34,
  height: 34,
  borderRadius: 6,
  border: `1px solid ${C.border}`,
  background: "#FAFAF7",
  fontWeight: 700,
  fontSize: 14,
  color: C.ink,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};

const getUserInfo = () => {
  try {
    const raw = localStorage.getItem("userInfo");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export default function CartPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { cartItems } = useSelector((s) => s.cartWishlist);
  const user = getUserInfo();
  const shop = useShopOpen(); // the empty cart's words follow "Shop your IDENTEE" (coming soon or open)
  // (24 Dec 2026) delivery in the cart too: the server's own price for this cart (it goes by the saved address), so the
  // total here is the one on the payment step. Without a saved address it can't be priced yet: the rule is said instead.
  const { price, loading: pricing } = useQuote(cartItems.length ? {} : null, user?.token, cartItems.map((it) => `${it._id}:${it.qty}`).join());
  const shipRule = useShippingRule();

  // (14 Dec 2026) the page keeps its own "loading / loaded / failed" for the cart. It used to read the slice's
  // `loading`, which only the favourites set — so opening the cart flashed "Your cart is empty" until the list came,
  // and a failed load (bad network) showed an empty cart with no word, as if the cart was lost.
  const [cartState, setCartState] = useState(user?.token ? "loading" : "ok"); // loading | ok | error
  const askForCart = () =>
    dispatch(fetchCart(user.token))
      .unwrap()
      .then(() => setCartState("ok"))
      .catch(() => setCartState("error"));
  const loadCart = () => {
    setCartState("loading");
    askForCart();
  };
  useEffect(() => {
    if (user?.token) askForCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  const getMaxStock = (item) => {
    if (item.customization) return 99; // custom designs are printed to order
    const stockBySize = item.product?.productdetails?.stockBySize || [];
    const entry = stockBySize.find((s) => s.size === item.size);
    return entry ? entry.stock : 99;
  };

  const handleQtyChange = (item, delta) => {
    const maxStock = getMaxStock(item);
    const newQty = Math.min(Math.max(item.qty + delta, 1), maxStock);
    if (newQty === item.qty) return;
    // (14 Dec 2026) a change the server refuses (not enough stock, a team order …) is said in the note bar — it used
    // to be ignored silently, so the number just didn't move. (The design cards losing their details after +/- on a
    // ready-made tee was the server's answer leaving the designs out: fixed in productControler.js addToCart.)
    dispatch(
      updateCartItemQty({
        productId: item.product?._id || null,
        cartItemId: item._id,
        size: item.size,
        qty: newQty,
        token: user.token,
      }),
    )
      .unwrap()
      .catch((msg) => setNote(typeof msg === "string" && msg ? msg : "Couldn't change that. Please try again."));
  };

  // Removed by mistake? An "Undo" bar puts it back for a few seconds: what was removed and how to re-add it.
  const [undo, setUndo] = useState(null); // { text, restore: () => Promise }
  const undoTimer = useRef(null);
  const offerUndo = (text, restore) => {
    clearTimeout(undoTimer.current);
    setUndo({ text, restore });
    undoTimer.current = setTimeout(() => setUndo(null), 9000);
  };
  const runUndo = async () => {
    const u = undo;
    setUndo(null);
    clearTimeout(undoTimer.current);
    try {
      await u.restore();
      dispatch(fetchCart(user.token));
    } catch (err) {
      setNote(err.response?.data?.message || "Couldn't put that back. Please add it again.");
    }
  };
  const [note, setNote] = useState("");

  // (14 Dec 2026) Remove waits for the server's yes before saying "Removed" — a refused or failed remove used to
  // still show "Removed…" (and the line stayed), so the customer was told something that hadn't happened.
  const handleRemove = async (item) => {
    try {
      await dispatch(removeCartItem({ cartItemId: item._id, token: user.token })).unwrap();
    } catch (msg) {
      setUndo(null);
      setNote(typeof msg === "string" && msg ? msg : "Couldn't remove that. Please try again.");
      return;
    }
    const what = item.customization ? `${item.customization.name || "Your design"} · ${item.size}` : `${item.product?.brandname || "Item"} · ${item.size}`;
    offerUndo(`Removed ${what}.`, () =>
      item.customization
        ? customizationService.addDesignToCart(item.customization._id, [{ size: item.size, qty: item.qty }])
        : dispatch(updateCartItemQty({ productId: item.product?._id, cartItemId: null, size: item.size, qty: item.qty, token: user.token })).unwrap(),
    );
  };

  // a team order goes as a whole (every size line of the design), after a Yes
  const [confirmTeam, setConfirmTeam] = useState(null); // the design's id
  const removeTeam = async (g) => {
    setConfirmTeam(null);
    // (14 Dec 2026) same as Remove: "Removed the team order" only after the server agreed (it used to show either way)
    try {
      await dispatch(updateCartItemQty({ productId: null, cartItemId: g.items[0]._id, size: g.items[0].size, qty: 0, token: user.token })).unwrap();
    } catch (msg) {
      setUndo(null);
      setNote(typeof msg === "string" && msg ? msg : "Couldn't remove that team order. Please try again.");
      return;
    }
    // a team design goes back in as its player list (the server ignores the sizes)
    offerUndo(`Removed the team order "${g.design.name || "Team design"}".`, () => customizationService.addDesignToCart(g.design._id, []));
  };

  if (!user) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: C.muted }}>
        Please log in to view your cart.
      </div>
    );
  }
  if (cartState === "loading" && cartItems.length === 0) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: C.muted }}>
        Loading your cart…
      </div>
    );
  }
  if (cartState === "error" && cartItems.length === 0) {
    return (
      <div role="alert" style={{ padding: 40, textAlign: "center", color: C.muted }}>
        <p style={{ margin: "0 0 12px" }}>Couldn't load your cart. Please check your connection.</p>
        <button type="button" onClick={loadCart}
          style={{ border: 0, borderRadius: 999, padding: "10px 20px", background: C.ink, color: "#fff", fontWeight: 700, cursor: "pointer", fontSize: 14 }}>
          Try again
        </button>
      </div>
    );
  }
  if (cartItems.length === 0) {
    return <EmptyState title="Your cart is empty" text={shop.open ? "Create a tee of your own, or shop a finished one." : "Create a tee of your own, or one for your whole team."} />;
  }

  const total = price?.subtotal ?? cartItems.reduce((sum, item) => sum + item.price, 0);
  const pieces = cartItems.reduce((n, it) => n + it.qty, 0);
  const kinds = cartItems.map(itemKind);
  const deliveryRule = kinds.every((k) => k === "ready")
    ? "Free"
    : shipRule
      ? pieces >= shipRule.freeFrom ? "Free" : `₹${shipRule.rate}, added at checkout`
      : "Added at checkout";

  // group design lines by design (one card each); keep cart order
  const designGroups = [];
  for (const item of cartItems) {
    if (!item.customization) continue;
    const id = item.customization._id || item.customization;
    let g = designGroups.find((x) => x.design._id === id);
    if (!g) designGroups.push((g = { design: typeof item.customization === "object" ? item.customization : { _id: id }, items: [] }));
    g.items.push(item);
  }

  return (
    <div style={{ minHeight: "100vh", background: C.bg, padding: "40px 24px" }}>
      <div style={{ maxWidth: 700, margin: "0 auto" }}>
        <h1
          style={{
            fontSize: 24,
            fontWeight: 700,
            color: C.ink,
            marginBottom: 24,
          }}
        >
          My Cart
        </h1>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, margin: "-12px 0 8px", flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: C.muted }}>
            {designGroups.length ? `${designGroups.length} design${designGroups.length === 1 ? "" : "s"} · ` : ""}
            {pieces} pieces
          </span>
          <Link to="/customizable" style={{ fontSize: 13, fontWeight: 700, color: C.ink, border: `1px solid ${C.border}`, borderRadius: 999, padding: "7px 14px", textDecoration: "none" }}>
            + Add another design
          </Link>
        </div>

        {(undo || note) && (
          <div role="status" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 14px", marginBottom: 12, borderRadius: 12, background: C.ink, color: "#fff", fontSize: 13.5 }}>
            <span style={{ flex: 1, minWidth: 0 }}>{undo ? undo.text : note}</span>
            {undo && (
              <button type="button" onClick={runUndo} style={{ border: 0, borderRadius: 999, padding: "6px 14px", background: C.gold, color: C.ink, fontWeight: 800, cursor: "pointer", fontSize: 13 }}>
                Undo
              </button>
            )}
            <button type="button" onClick={() => { setUndo(null); setNote(""); }} aria-label="Dismiss" style={{ border: 0, background: "none", color: "#fff", fontSize: 18, lineHeight: 1, cursor: "pointer", padding: 0 }}>×</button>
          </div>
        )}
        {/* custom designs: one card per design, its sizes listed under it */}
        {designGroups.map((g) => (
          <div
            key={g.design._id}
            style={{ display: "flex", gap: 16, padding: "16px 0", borderBottom: `1px solid ${C.border}`, alignItems: "flex-start" }}
          >
            {g.design.mockups?.front ? (
              <img src={imageUrl(g.design.mockups.front, 240)} alt={g.design.name || "Your design"} style={{ width: 88, height: 110, borderRadius: 10, objectFit: "cover", background: "#F3F1EC" }} />
            ) : (
              <div style={{ width: 88, height: 110, borderRadius: 10, background: "#F3F1EC" }} />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontWeight: 700, color: C.ink }}>{g.design.name || "Custom design"}</p>
              <p style={{ margin: "2px 0 8px", fontSize: 12.5, color: C.muted, textTransform: "capitalize" }}>
                {g.design.fromWall ? "IDENTEE Wall tee" : "Your design"} · {g.design.garmentType?.replace(/-/g, " ")} · {g.design.color?.replace(/-/g, " ")}
              </p>
              {/* the IDENTEE woven label sewn inside the back neck, close up (13–14 Nov 2026; older designs have none) */}
              {g.design.mockups?.label && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 0 8px" }}>
                  <div style={{ width: 88, height: 48, borderRadius: 8, overflow: "hidden", background: "#F3F1EC", flex: "none" }}>
                    <img src={imageUrl(g.design.mockups.label, 240)} alt="The IDENTEE label sewn inside the neck" style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scale(1.5)", display: "block" }} />
                  </div>
                  <span style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.35 }}>IDENTEE woven neck label inside, with each tee’s size</span>
                </div>
              )}
              {/* a team order: one tee per player, so sizes change in the design, not here */}
              {g.design.players?.length > 0 && (
                <div style={{ padding: "2px 0 4px" }}>
                  <p style={{ margin: 0, fontSize: 13, color: C.ink }}>
                    <b>Team order · {g.design.players.length} player{g.design.players.length === 1 ? "" : "s"}</b>, each with their own name and number
                  </p>
                  <p style={{ margin: "2px 0 6px", fontSize: 12.5, color: C.muted }}>
                    {g.design.players.slice(0, 6).map((p) => [p.number, p.name].filter(Boolean).join(" ")).join(", ")}
                    {g.design.players.length > 6 ? ` and ${g.design.players.length - 6} more` : ""}
                  </p>
                  {g.items.map((item) => (
                    <div key={item._id} style={{ display: "flex", gap: 10, padding: "2px 0", fontSize: 13 }}>
                      <span style={{ color: C.ink, fontWeight: 700, minWidth: 34 }}>{item.size}</span>
                      <span style={{ color: C.muted }}>× {item.qty}</span>
                      <span style={{ marginLeft: "auto", fontWeight: 700, color: C.ink }}>₹ {item.price}</span>
                    </div>
                  ))}
                  {confirmTeam === g.design._id ? (
                    <div role="group" aria-label="Remove this team order?" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 6, fontSize: 12.5 }}>
                      <span style={{ color: C.ink }}>Remove all {g.items.reduce((n, it) => n + (it.qty || 0), 0)} tees of this team order?</span>
                      <button type="button" onClick={() => removeTeam(g)}
                        style={{ border: 0, borderRadius: 999, padding: "5px 12px", background: C.danger, color: "#fff", fontWeight: 700, cursor: "pointer", fontSize: 12 }}>
                        Yes, remove
                      </button>
                      <button type="button" onClick={() => setConfirmTeam(null)}
                        style={{ border: `1px solid ${C.border}`, borderRadius: 999, padding: "5px 12px", background: "#fff", color: C.ink, fontWeight: 600, cursor: "pointer", fontSize: 12 }}>
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmTeam(g.design._id)}
                      style={{ background: "none", border: "none", color: C.danger, fontSize: 12, cursor: "pointer", textDecoration: "underline", padding: 0, marginTop: 4 }}>
                      Remove this team order
                    </button>
                  )}
                </div>
              )}
              {!g.design.players?.length && g.items.map((item) => (
                <div key={item._id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, color: C.ink, fontWeight: 700, minWidth: 34 }}>{item.size}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button type="button" disabled={item.qty <= 1} onClick={() => handleQtyChange(item, -1)} aria-label={`One less ${item.size}`}
                      style={{ ...qtyBtnStyle, opacity: item.qty <= 1 ? 0.5 : 1, cursor: item.qty <= 1 ? "not-allowed" : "pointer" }}>−</button>
                    <span style={{ minWidth: 18, textAlign: "center", fontWeight: 700, fontSize: 13 }}>{item.qty}</span>
                    <button type="button" onClick={() => handleQtyChange(item, 1)} aria-label={`One more ${item.size}`} style={qtyBtnStyle}>+</button>
                  </div>
                  <button type="button" onClick={() => handleRemove(item)}
                    style={{ background: "none", border: "none", color: C.danger, fontSize: 12, cursor: "pointer", textDecoration: "underline", padding: "11px 6px", margin: "-11px -6px" }}>
                    Remove
                  </button>
                  <span style={{ marginLeft: "auto", fontWeight: 700, color: C.ink }}>₹ {item.price}</span>
                </div>
              ))}
              <div style={{ display: "flex", gap: 14, marginTop: 8, fontSize: 12.5 }}>
                {/* (4 Dec 2026) a tee from the IDENTEE Wall is ordered as it is: its page, not the Design Room */}
                {g.design.fromWall ? (
                  <Link to={`/wall/d/${g.design.fromWall}`} style={{ color: C.gold, fontWeight: 700 }}>
                    IDENTEE Wall tee · add sizes
                  </Link>
                ) : (
                  <Link to={`/customize/${g.design.garmentType}?design=${g.design._id}`} style={{ color: C.gold, fontWeight: 700 }}>
                    {g.design.orderedAt ? "Edit as a new design" : g.design.players?.length ? "Edit design / players" : "Edit design / add sizes"}
                  </Link>
                )}
                <span style={{ color: C.muted }}>
                  {g.items.reduce((n, it) => n + it.qty, 0)} pcs · ₹ {g.items.reduce((n, it) => n + it.price, 0)}
                </span>
              </div>
            </div>
          </div>
        ))}

        {cartItems.filter((item) => !item.customization).map((item, i) => {
          const maxStock = getMaxStock(item);
          return (
            <div
              key={item._id || i}
              style={{
                display: "flex",
                gap: 16,
                padding: "16px 0",
                borderBottom: `1px solid ${C.border}`,
                alignItems: "center",
              }}
            >
              {(item.product?.images?.[0] || item.customization?.mockups?.front) && (
                <img
                  src={item.customization ? imageUrl(item.customization.mockups.front, 240) : imageUrl(item.product.images[0])}
                  alt={item.customization ? item.customization.name || "Your design" : item.product.brandname}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 8,
                    objectFit: "cover",
                  }}
                />
              )}
              <div style={{ flex: 1 }}>
                {item.customization ? (
                  <>
                    <p style={{ margin: 0, fontWeight: 600, color: C.ink }}>
                      {item.customization.name || "Custom design"}
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 12.5, color: C.muted, textTransform: "capitalize" }}>
                      {item.customization.fromWall ? "IDENTEE Wall tee" : "Your design"} · {item.customization.garmentType?.replace(/-/g, " ")} · {item.customization.color?.replace(/-/g, " ")} ·{" "}
                      {item.customization.fromWall ? (
                        <Link to={`/wall/d/${item.customization.fromWall}`} style={{ color: C.gold, fontWeight: 600 }}>
                          See it
                        </Link>
                      ) : (
                        <Link to={`/customize/${item.customization.garmentType}?design=${item.customization._id}`} style={{ color: C.gold, fontWeight: 600 }}>
                          Edit design
                        </Link>
                      )}
                    </p>
                  </>
                ) : (
                  <p style={{ margin: 0, fontWeight: 600, color: C.ink }}>
                    {item.product?.brandname}
                  </p>
                )}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 6,
                  }}
                >
                  <span style={{ fontSize: 13, color: C.muted }}>
                    Size: {item.size}
                  </span>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <button
                      type="button"
                      disabled={item.qty <= 1}
                      onClick={() => handleQtyChange(item, -1)}
                      style={{
                        ...qtyBtnStyle,
                        opacity: item.qty <= 1 ? 0.5 : 1,
                        cursor: item.qty <= 1 ? "not-allowed" : "pointer",
                      }}
                    >
                      −
                    </button>
                    <span
                      style={{
                        minWidth: 18,
                        textAlign: "center",
                        fontWeight: 700,
                        fontSize: 13,
                      }}
                    >
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      disabled={item.qty >= maxStock}
                      onClick={() => handleQtyChange(item, 1)}
                      style={{
                        ...qtyBtnStyle,
                        opacity: item.qty >= maxStock ? 0.5 : 1,
                        cursor:
                          item.qty >= maxStock ? "not-allowed" : "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(item)}
                    style={{
                      background: "none",
                      border: "none",
                      color: C.danger,
                      fontSize: 12,
                      cursor: "pointer",
                      textDecoration: "underline",
                      // (14 Dec 2026) a thumb-sized tap area, the link where it was
                      padding: "11px 6px",
                      margin: "-11px -6px -11px -2px",
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
              <p style={{ fontWeight: 700, color: C.ink }}>₹ {item.price}</p>
            </div>
          );
        })}

        {/* (24 Dec 2026) the delivery line and when it arrives (the cart used to say neither) */}
        <div style={{ paddingTop: 18, fontSize: 14, color: C.muted }}>
          {price && (
            <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
              <span>Your tees</span>
              <span style={{ color: C.ink }}>₹ {total}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "3px 0" }}>
            <span>Delivery</span>
            <span style={{ color: C.ink, textAlign: "right" }}>{price ? (price.shippingAmount ? `₹ ${price.shippingAmount}` : "Free") : pricing ? "…" : deliveryRule}</span>
          </div>
          {(price ? price.shippingAmount > 0 : !pricing && deliveryRule !== "Free") && moreForFree(shipRule, pieces) && (
            <p style={{ margin: "2px 0 0", fontSize: 13 }}>{moreForFree(shipRule, pieces)}</p>
          )}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            padding: "12px 0 8px",
            fontWeight: 700,
            color: C.ink,
            fontSize: 18,
          }}
        >
          <span>{price || pricing || deliveryRule === "Free" ? "Total" : "Total before delivery"}</span>
          <span>{pricing ? "…" : `₹ ${price ? price.total : total}`}</span>
        </div>
        <p style={{ margin: "0 0 18px", fontSize: 13.5, lineHeight: 1.45, color: C.muted }}>
          Usually arrives in <b style={{ color: C.ink }}>{arrivesIn(kinds)}</b> after you order.
        </p>

        <button
          onClick={() => navigate("/checkout")}
          style={{
            display: "block",
            width: "100%",
            textAlign: "center",
            padding: "14px 0",
            borderRadius: 999,
            background: C.ink,
            color: "#FFFFFF",
            fontWeight: 700,
            border: "none",
            cursor: "pointer",
            fontSize: 15,
          }}
        >
          PROCEED TO CHECKOUT
        </button>

        <Link
          to="/"
          style={{
            display: "block",
            textAlign: "center",
            marginTop: 12,
            padding: "14px 0",
            borderRadius: 999,
            background: C.gold,
            color: C.ink,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          CONTINUE SHOPPING
        </Link>
      </div>
    </div>
  );
}

