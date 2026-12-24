import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { THEME } from "../theme/theme";
import orderService from "../services/orderService";
import reviewService from "../services/reviewServices";
import WriteReviewModal from "../components/WriteReviewmodal"; // (exact file name, for Linux)
import { imageUrl } from "../utils/imageUrl";
import { orderPaymentSummary } from "../utils/fc2aPageHelpers";
import DesignPreview from "../components/DesignPreview";
import customizationService from "../services/customizationService";
import { arrivesIn, designKind } from "../utils/policyRules";


// Product/order images are stored as relative paths (e.g. "uploads/xyz.jpg").
// This resolves them against the backend origin instead of the frontend's.
function getImageUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return imageUrl(path.replace(/^\/+/, ""));
}

// ✅ NEW — banner copy now depends on the order's CURRENT status, not just
// "was just placed". This page is also what a customer lands on when they
// revisit an order from My Orders, so it needs to reflect reality — e.g.
// once the admin marks an order DELIVERED, this should say so (and prompt
// for a review) instead of permanently saying "Order Placed Successfully!".
const STATUS_BANNER = {
  CREATED: {
    title: "Order Placed Successfully!",
    subtitle: "We've received your order and will confirm it shortly.",
  },
  CONFIRMED: {
    title: "Order Confirmed!",
    subtitle: "Your order has been confirmed and is being prepared.",
  },
  PACKED: {
    title: "Your Order is Packed",
    subtitle: "It's boxed up and waiting to be handed off for delivery.",
  },
  OUT_FOR_DELIVERY: {
    title: "Your Order is Out for Delivery",
    subtitle: "It should reach you soon.",
  },
  DELIVERED: {
    title: "Order Delivered!",
    subtitle: "We hope you love it — let us know what you think below.",
  },
  RETURN_APPROVED: {
    title: "Return Approved",
    subtitle: "Your return request has been approved.",
  },
  RETURN_COMPLETED: {
    title: "Return Completed",
    subtitle: "Your return has been processed.",
  },
  CANCELLED: {
    title: "Order Cancelled",
    subtitle: "This order was cancelled. If you paid online, the amount goes back to the same payment method.",
  },
};

export default function OrderSuccessPage() {
  const { id } = useParams();
  const [designView, setDesignView] = useState(null); // { id, size, qty }
  const { user } = useSelector((state) => state.auth);

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ✅ NEW — per-product review eligibility, only fetched once the order is
  // DELIVERED. Keyed by productId so each order item can look up its own
  // "canReview" / "alreadyReviewed" state.
  const [eligibility, setEligibility] = useState({});
  const [reviewItem, setReviewItem] = useState(null); // item currently open in WriteReviewModal

  const fetchOrder = async () => {
    try {
      const data = await orderService.getOrderById(id, user.token);
      setOrder(data);
      return data;
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't load order details");
      return null;
    } finally {
      setLoading(false);
    }
  };

  // (24 Dec 2026) when it arrives, until it is on its way. A team order takes longer, and only the design itself says
  // that it is one (its players): asked for each design in the order. If that fails, nothing is said.
  const [arrives, setArrives] = useState("");
  const waiting = ["CREATED", "CONFIRMED", "PACKED"].includes(order?.orderStatus);
  useEffect(() => {
    if (!waiting) return undefined;
    let alive = true;
    const ids = [...new Set(order.orderItems.map((it) => it.customization?._id || it.customization).filter(Boolean))];
    Promise.all(ids.map((d) => customizationService.getCustomizationById(d)))
      .then((designs) => alive && setArrives(arrivesIn([...designs.map(designKind), ...(order.orderItems.some((it) => it.product) ? ["ready"] : [])])))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [waiting, order]);

  const fetchEligibility = async () => {
    try {
      const data = await reviewService.getReviewEligibility(id, user.token);
      const map = {};
      (data.items || []).forEach((it) => {
        map[it.productId] = it;
      });
      setEligibility(map);
    } catch {
      // Non-fatal — the page still works without review CTAs.
    }
  };

  useEffect(() => {
    fetchOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user.token]);

  useEffect(() => {
    if (order?.orderStatus === "DELIVERED") {
      fetchEligibility();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.orderStatus]);

  if (loading) {
    return (
      <Centered>
        <p style={{ color: THEME.textMuted, fontFamily: THEME.fontBody }}>
          Loading your order…
        </p>
      </Centered>
    );
  }

  if (error || !order) {
    return (
      <Centered>
        <p
          style={{
            color: THEME.danger,
            fontFamily: THEME.fontBody,
            marginBottom: 16,
          }}
        >
          {error || "Order not found"}
        </p>
        <Link to="/" style={linkBtnStyle}>
          Back to Home
        </Link>
      </Centered>
    );
  }

  const addr = order.shippingAddress;
  const fullName = [addr?.firstName, addr?.lastName].filter(Boolean).join(" ");
  const addressLine = [
    addr?.doorNo,
    addr?.street,
    addr?.nearestLandmark,
    addr?.city,
    addr?.state,
    addr?.pin,
  ]
    .filter(Boolean)
    .join(", ");

  const summary = orderPaymentSummary(order); // the Payment Summary's rows (utils/fc2aPageHelpers.js)
  const isDelivered = order.orderStatus === "DELIVERED";
  const banner = STATUS_BANNER[order.orderStatus] || STATUS_BANNER.CREATED;

  return (
    <div
      style={{ minHeight: "100vh", background: THEME.bg, padding: "48px 20px" }}
    >
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        {/* Status banner */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <svg
            width="72"
            height="72"
            viewBox="0 0 72 72"
            style={{ margin: "0 auto 16px", display: "block" }}
          >
            <circle
              cx="36"
              cy="36"
              r="33"
              fill="none"
              stroke="#2E7D32"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="207"
              strokeDashoffset="207"
              style={{
                animation: "successCircle 0.6s ease-out forwards",
                transformOrigin: "center",
              }}
            />
            <path
              d="M22 37 L32 47 L50 27"
              fill="none"
              stroke="#2E7D32"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="40"
              strokeDashoffset="40"
              style={{
                animation: "successCheck 0.35s 0.5s ease-out forwards",
              }}
            />
          </svg>
          <style>{`
            @keyframes successCircle {
              from { stroke-dashoffset: 207; }
              to { stroke-dashoffset: 0; }
            }
            @keyframes successCheck {
              from { stroke-dashoffset: 40; }
              to { stroke-dashoffset: 0; }
            }
          `}</style>
          <h1
            style={{
              margin: 0,
              fontSize: 24,
              fontWeight: 600,
              fontFamily: THEME.fontDisplay,
              color: THEME.text,
            }}
          >
            {banner.title}
          </h1>
          <p
            style={{
              margin: "6px 0 0",
              fontSize: 14,
              color: THEME.textMuted,
              fontFamily: THEME.fontBody,
            }}
          >
            {banner.subtitle}
          </p>
          {waiting && arrives && (
            <p style={{ margin: "12px 0 0", fontSize: 14, lineHeight: 1.45, color: THEME.text, fontFamily: THEME.fontBody }}>
              Usually arrives in <b>{arrives}</b> after you order
              {order.createdAt ? ` (ordered ${new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })})` : ""}.
            </p>
          )}
          <p
            style={{
              margin: "10px 0 0",
              fontSize: 13,
              color: THEME.textMuted,
              fontFamily: THEME.fontBody,
            }}
          >
            {order.invoiceNumber ? `Invoice ${order.invoiceNumber} · ` : ""}
            Order ID: {order._id}
          </p>
        </div>

        {/* Order items */}
        <Section title="Order Items">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {order.orderItems.map((item, i) => {
              const productId = item.product?._id;
              // custom design: id of the saved design (populated or not)
              const designId = item.customization?._id || item.customization || null;
              const itemEligibility = productId ? eligibility[productId] : null;

              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    gap: 14,
                    alignItems: "center",
                    paddingBottom: 14,
                    borderBottom:
                      i < order.orderItems.length - 1
                        ? `1px solid ${THEME.border}`
                        : "none",
                    flexWrap: "wrap",
                  }}
                >
                  <img
                    src={getImageUrl(item.image || item.product?.images?.[0])}
                    alt={item.name}
                    onClick={designId ? () => setDesignView({ id: designId, size: item.size, qty: item.qty }) : undefined}
                    title={designId ? "View your design" : undefined}
                    style={{
                      width: designId ? 72 : 60,
                      height: designId ? 90 : 60,
                      objectFit: "cover",
                      borderRadius: 8,
                      border: `1px solid ${THEME.border}`,
                      background: THEME.surface2,
                      cursor: designId ? "pointer" : "default",
                    }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Crect width='60' height='60' fill='%23f1ede2'/%3E%3C/svg%3E";
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <p
                      style={{
                        margin: 0,
                        fontWeight: 600,
                        fontSize: 14,
                        color: THEME.text,
                        fontFamily: THEME.fontBody,
                      }}
                    >
                      {item.name}
                    </p>
                    <p
                      style={{
                        margin: "2px 0 0",
                        fontSize: 12,
                        color: THEME.textMuted,
                      }}
                    >
                      Size: {item.size} · Qty: {item.qty}
                    </p>
                    {designId && (
                      <button
                        type="button"
                        onClick={() => setDesignView({ id: designId, size: item.size, qty: item.qty })}
                        style={{
                          marginTop: 8,
                          background: THEME.ink,
                          color: "#fff",
                          border: 0,
                          borderRadius: 999,
                          padding: "6px 14px",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                          fontFamily: THEME.fontBody,
                        }}
                      >
                        View your design
                      </button>
                    )}

                    {/* ✅ NEW — review CTA, only once delivered */}
                    {isDelivered && itemEligibility && (
                      <div style={{ marginTop: 8 }}>
                        {itemEligibility.canReview && (
                          <button
                            type="button"
                            onClick={() =>
                              setReviewItem({
                                productId,
                                productName: item.name,
                                productImage:
                                  item.image || item.product?.images?.[0],
                              })
                            }
                            style={{
                              background: "none",
                              border: `1px solid ${THEME.gold}`,
                              color: THEME.goldDeep,
                              borderRadius: 6,
                              padding: "5px 12px",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                              fontFamily: THEME.fontBody,
                            }}
                          >
                            Write a Review
                          </button>
                        )}
                        {itemEligibility.alreadyReviewed && (
                          <span
                            style={{
                              fontSize: 12,
                              color:
                                itemEligibility.reviewStatus === "APPROVED"
                                  ? "#1e7d3c"
                                  : THEME.textMuted,
                              fontFamily: THEME.fontBody,
                            }}
                          >
                            {itemEligibility.reviewStatus === "APPROVED"
                              ? "✓ You reviewed this product"
                              : "Review submitted — awaiting approval"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontWeight: 700,
                      color: THEME.goldDeep,
                      fontFamily: THEME.fontBody,
                    }}
                  >
                    ₹{item.price}
                  </p>
                </div>
              );
            })}
          </div>
        </Section>

        {/* Shipping address */}
        <Section title="Shipping To">
          <p
            style={{
              margin: 0,
              fontWeight: 600,
              fontSize: 14,
              color: THEME.text,
              fontFamily: THEME.fontBody,
            }}
          >
            {fullName || "—"}
          </p>
          <p
            style={{
              margin: "4px 0 0",
              fontSize: 13,
              color: THEME.textMuted,
              fontFamily: THEME.fontBody,
            }}
          >
            {addressLine || "—"}
          </p>
          <p
            style={{
              margin: "4px 0 0",
              fontSize: 13,
              color: THEME.textMuted,
              fontFamily: THEME.fontBody,
            }}
          >
            {addr?.phoneNumber}
            {addr?.secondaryPhone ? ` · ${addr.secondaryPhone}` : ""}
          </p>
        </Section>

        {/* Price breakdown */}
        <Section title="Payment Summary">
          {/* (14 Dec 2026) an "Items" row first, and on GST-inclusive orders the tax is shown as what the price
              includes — the rows (CGST, SGST, shipping) used to not add up to the grand total (₹699 tee + ₹100
              shipping showed CGST ₹16.64, SGST ₹16.64, Shipping ₹100, Total ₹799) */}
          <Row label={summary.taxIncluded ? "Items (incl. GST)" : "Items"} value={summary.items} />
          {/* another state than the business's: the GST is IGST */}
          {order.igstPrice > 0 ? (
            <Row label={summary.taxIncluded ? "includes IGST" : "IGST"} value={order.igstPrice} sub={summary.taxIncluded} />
          ) : (
            <>
              <Row label={summary.taxIncluded ? "includes CGST" : "CGST"} value={order.cgstPrice} sub={summary.taxIncluded} />
              <Row label={summary.taxIncluded ? "includes SGST" : "SGST"} value={order.sgstPrice} sub={summary.taxIncluded} />
            </>
          )}
          {order.coupon?.code && (
            <Row
              label={`Discount (${order.coupon.code})`}
              value={order.coupon.discountAmount}
              negative
            />
          )}
          <Row label="Shipping" value={order.shippingPrice} />
          <div
            style={{ borderTop: `1px solid ${THEME.border}`, margin: "10px 0" }}
          />
          <Row label="Grand Total" value={order.totalPrice} bold />

          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            {/* (14 Dec 2026) a cash-on-delivery order says so in a calm colour — it used to show a red
                "Payment Pending" right after it was placed */}
            <StatusPill label={summary.payment.label} tone={summary.payment.tone} />
            <StatusPill label={order.orderStatus} tone="neutral" />
          </div>
        </Section>

        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 12,
            marginTop: 28,
          }}
        >
          <Link to="/orders" style={linkBtnStyle}>
            View My Orders
          </Link>
          <Link
            to="/"
            style={{
              ...linkBtnStyle,
              background: "transparent",
              border: `1px solid ${THEME.border}`,
              color: THEME.textMuted,
            }}
          >
            Continue Shopping
          </Link>
        </div>
      </div>

      {/* ✅ NEW — review modal, shared across all order items */}
      <WriteReviewModal
        open={Boolean(reviewItem)}
        onClose={() => setReviewItem(null)}
        productId={reviewItem?.productId}
        productName={reviewItem?.productName}
        productImage={reviewItem?.productImage}
        orderId={order._id}
        onSubmitted={fetchEligibility}
      />

      {/* custom design: pictures of the designed tee, every side */}
      {designView && (
        <DesignPreview designId={designView.id} extra={{ size: designView.size, qty: designView.qty }} onClose={() => setDesignView(null)} />
      )}
    </div>
  );
}

// ── small local helpers ──────────────────────────────────────────────────

function Centered({ children }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: THEME.bg,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      {children}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div
      style={{
        background: THEME.surface,
        border: `1px solid ${THEME.border}`,
        borderRadius: 12,
        padding: 24,
        boxShadow: THEME.shadow,
        marginBottom: 16,
      }}
    >
      <p
        style={{
          margin: "0 0 14px",
          fontSize: 12,
          fontWeight: 700,
          color: THEME.gold,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          fontFamily: THEME.fontBody,
        }}
      >
        {title}
      </p>
      {children}
    </div>
  );
}

function Row({ label, value, bold, negative, sub }) {
  // sub: a "what it includes" line under the row above, smaller and indented (not added to the total)
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: sub ? "2px 0 2px 12px" : "6px 0",
        ...(sub ? { fontStyle: "italic" } : null),
      }}
    >
      <span
        style={{
          fontSize: sub ? 12 : 13,
          color: bold ? THEME.text : THEME.textMuted,
          fontWeight: bold ? 700 : 400,
          fontFamily: THEME.fontBody,
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontSize: bold ? 16 : sub ? 12 : 13,
          color: negative ? THEME.danger : bold ? THEME.goldDeep : sub ? THEME.textMuted : THEME.text,
          fontWeight: bold ? 700 : 500,
          fontFamily: THEME.fontBody,
        }}
      >
        {negative ? "− " : ""}₹{value}
      </span>
    </div>
  );
}

function StatusPill({ label, tone }) {
  const colors = {
    gold: { bg: THEME.goldBg, border: THEME.goldBorder, text: THEME.goldDeep },
    danger: {
      bg: THEME.dangerBg,
      border: THEME.dangerBorder,
      text: THEME.danger,
    },
    neutral: {
      bg: THEME.surface2,
      border: THEME.border,
      text: THEME.textMuted,
    },
  }[tone];

  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: "4px 10px",
        borderRadius: 999,
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        color: colors.text,
        fontFamily: THEME.fontBody,
        textTransform: "capitalize",
      }}
    >
      {label}
    </span>
  );
}

const linkBtnStyle = {
  padding: "10px 24px",
  borderRadius: 8,
  border: "none",
  background: `linear-gradient(135deg, ${THEME.gold}, ${THEME.goldBright})`,
  color: "#0B0B0C",
  fontSize: 13,
  fontWeight: 700,
  fontFamily: THEME.fontBody,
  textDecoration: "none",
};
