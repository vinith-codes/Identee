import { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation, useSearchParams } from "react-router-dom";
import { THEME } from "../../theme/theme";
import { fetchCart } from "../../redux/slices/cartWishlistSlice";
import EmptyState from "../EmptyState";
import CheckoutStepper from "./CheckoutStepper";
import AddressStep from "./AddressStep";
import OrderSummaryStep from "./OrderSummaryStep";
import PaymentStep from "./PaymentStep";
import { checkoutSavedFor } from "../../utils/fc2Shop";
import { checkoutStarted } from "../../utils/shopSteps";

// items/buyNow are optional overrides for the "Buy Now" flow.
// Leave both undefined for normal cart checkout (falls back to redux cart).
// The address and coupon survive a reload (this browser tab only); the step lives in the URL (?step=2), so the
// browser's Back button goes to the previous step instead of leaving checkout. Buy Now isn't kept: its items
// come with the page and are gone after a reload anyway.
// (14 Dec 2026) They are kept with the id of the account that chose them, and only that account gets them back. They
// used to come back for whoever logged in next in this tab (a login that ran out, or a sign-out in another tab, left
// them behind), so the next customer saw the last one's address and coupon — and could ship an order to it.
const SAVE_KEY = "identee:checkout:v1";
const readSaved = (userId) => {
  try {
    return checkoutSavedFor(JSON.parse(sessionStorage.getItem(SAVE_KEY) || "null"), userId);
  } catch {
    return {};
  }
};

export default function CheckoutFlow({ items: itemsProp, buyNow: buyNowProp }) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const userId = useSelector((s) => s.auth?.user?._id || null);
  const [saved] = useState(() => (itemsProp ? {} : readSaved(userId)));
  const [shippingAddress, setShippingAddress] = useState(saved.shippingAddress || null);
  const [coupon, setCoupon] = useState(saved.coupon || null);
  const wanted = Math.min(3, Math.max(1, Number(params.get("step")) || 1));
  const step = wanted >= 2 && !shippingAddress ? 1 : wanted; // a later step needs the address first
  // Buy Now hands its tee over in the page's history state (BuyNowPage): changing the step must carry it along,
  // or the next step finds nothing ("No order details found" after "Continue to summary", 19 Oct - 6 Nov 2026)
  const setStep = (n) =>
    setParams(
      (p) => {
        const q = new URLSearchParams(p);
        q.set("step", String(n));
        return q;
      },
      { state: location.state },
    );
  useEffect(() => {
    if (itemsProp || !userId) return;
    try {
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({ owner: userId, shippingAddress, coupon }));
    } catch {
      /* storage blocked: the form just starts over after a reload */
    }
  }, [itemsProp, userId, shippingAddress, coupon]);

  // Local, editable copy of the Buy Now items — this is what lets the +/−
  // quantity controls in OrderSummaryStep actually change something. Cart
  // checkout (itemsProp undefined) is untouched — OrderSummaryStep/
  // PaymentStep still fall back to the redux cart in that case.
  // Start over only when a DIFFERENT tee comes in: the Buy Now page rebuilds the same items on every step change, and
  // taking those would undo the customer's +/- changes before the payment step.
  const itemsKey = itemsProp ? JSON.stringify(itemsProp.map((it) => [it._id, it.size, it.qty])) : "";
  const [items, setItems] = useState(itemsProp || null);
  const [itemsFor, setItemsFor] = useState(itemsKey);
  if (itemsKey !== itemsFor) {
    setItemsFor(itemsKey);
    setItems(itemsProp || null);
  }

  // Cart checkout: load the cart fresh, and with nothing in it show a way back
  // to the shop instead of the address form.
  const dispatch = useDispatch();
  const token = useSelector((s) => s.auth?.user?.token);
  const cartItems = useSelector((s) => s.cartWishlist?.cartItems);
  const cartCount = cartItems?.length || 0;
  const [cartChecked, setCartChecked] = useState(false);
  useEffect(() => {
    if (itemsProp || !token) return;
    Promise.resolve(dispatch(fetchCart(token))).finally(() => setCartChecked(true));
  }, [itemsProp, token, dispatch]);
  const emptyCart = !itemsProp && cartChecked && cartCount === 0 && step < 3;

  // Google Analytics (25 Dec 2026): checkout started — once, and not again for a reload of a later step
  const startTold = useRef(step > 1);
  const buying = itemsProp ? items : cartChecked ? cartItems : null;
  useEffect(() => {
    if (startTold.current || !buying?.length) return;
    startTold.current = true;
    checkoutStarted(buying);
  }, [buying]);

  // What the server should price (it never trusts client prices). Rebuilt
  // from the editable items so the quote always matches what's on screen.
  //   product:       { productId, items: [{ size, qty }] }
  //   custom design: { customizationId, items: [{ size, qty }] } (one design, many sizes)
  const buyNow = !buyNowProp
    ? null
    : buyNowProp.isCustomization
      ? {
          customizationId: buyNowProp.productId,
          items: (items || []).map((it) => ({ size: it.size, qty: it.qty })),
        }
      : {
          productId: buyNowProp.productId,
          items: (items || []).map((it) => ({ size: it.size, qty: it.qty })),
        };

  if (emptyCart) {
    return (
      <div style={{ minHeight: "60vh", background: THEME.bg }}>
        <EmptyState title="Nothing to check out yet" text="Your cart is empty. Add a tee to your cart, then come back here." />
      </div>
    );
  }

  return (
    <div
      style={{ minHeight: "100vh", background: THEME.bg, padding: "48px 20px" }}
    >
      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <CheckoutStepper currentStep={step} />

        {step === 1 && (
          <AddressStep
            selectedAddress={shippingAddress}
            onContinue={(addr) => {
              setShippingAddress(addr);
              setStep(2);
            }}
          />
        )}

        {step === 2 && (
          <OrderSummaryStep
            items={items}
            buyNow={buyNow}
            onItemsChange={setItems}
            shippingAddress={shippingAddress}
            onChangeAddress={() => setStep(1)}
            coupon={coupon}
            setCoupon={setCoupon}
            onBack={() => setStep(1)}
            onContinue={() => setStep(3)}
          />
        )}

        {step === 3 && (
          <PaymentStep
            buyNow={buyNow}
            shippingAddress={shippingAddress}
            coupon={coupon}
            onBack={() => setStep(2)}
          />
        )}
      </div>
    </div>
  );
}
