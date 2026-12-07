// Admin → Orders → "Parcel label" (8 Dec 2026): the label stuck on top of the box, like Flipkart's and Amazon's —
// who it goes to (big PIN), cash to collect or prepaid, the order number, what is inside, a space for the courier's
// tracking number, and where to send it back. Black and white, so any printer prints it. (No barcode: the owner chose
// to leave it off — nothing reads it, and the courier sticks its own.)
// /admin/labels?ids=<order>,<order>… — opened in its own tab (outside the admin menu) so only the labels print.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import orderService from "../../services/orderService";
import settingService from "../../services/settingService";
import { getUserInfo } from "../../apps/common";
import { LEGAL_ENTITY } from "../../utils/legalEntity";
import { SHOP_URL } from "../../utils/siteUrls";
import { LABEL_SIZES, labelSize, labelFor, labelPages, shopFrom } from "../../utils/parcelLabel";

const SIZE_KEY = "identee-label-size";
const rememberedSize = () => {
  try {
    return localStorage.getItem(SIZE_KEY) || "4x6";
  } catch {
    return "4x6";
  }
};

// scanned by the customer: their orders on the shop
function Qr({ text }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(text, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then((s) => live && setSvg(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [text]);
  return <div className="pl-qr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Label({ l, shop, ordersLink }) {
  return (
    <article className="pl-label" aria-label={`Parcel label for ${l.orderNo}`}>
      <header className="pl-head">
        <div>
          <div className="pl-brand">{(shop.store || "IDENTEE").toUpperCase()}</div>
          {l.test ? <div className="pl-warn">TEST ORDER — DO NOT SHIP</div> : l.cancelled ? <div className="pl-warn">CANCELLED — DO NOT SHIP</div> : null}
        </div>
        <div className={`pl-pay${l.pay.cod ? " cod" : ""}`}>
          <b>{l.pay.words}</b>
          <span>{l.pay.amount}</span>
        </div>
      </header>

      <section className="pl-to">
        <small>SHIP TO</small>
        <div className="pl-name">{l.name || "—"}</div>
        {l.lines.map((x) => (
          <div key={x}>{x}</div>
        ))}
        {l.cityLine && <div>{l.cityLine}</div>}
        <div className="pl-pinrow">
          <span className="pl-pin">PIN {l.pin || "______"}</span>
          {l.phones.length > 0 && <span className="pl-phone">Ph {l.phones.join(" / ")}</span>}
        </div>
      </section>

      <section className="pl-codes">
        <div className="pl-order">
          <small>Order no.</small>
          <div className="pl-orderno">{l.orderNo}</div>
          <small>
            {l.placed && `Placed ${l.placed}`}
            {l.invoiceNo && ` · Invoice ${l.invoiceNo}`}
          </small>
        </div>
        <div className="pl-qrbox">
          <Qr text={ordersLink} />
          <small>Scan: your orders</small>
        </div>
      </section>

      <section className="pl-items">
        <div className="pl-items-head">
          <b>WHAT'S INSIDE</b>
          <b>
            {l.pieces} piece{l.pieces === 1 ? "" : "s"}
          </b>
        </div>
        {l.items.slice(0, 4).map((i, n) => (
          <div className="pl-item" key={n}>
            <span>{i.name}</span>
            <span>
              {i.size || "—"} × {i.qty}
            </span>
          </div>
        ))}
        {l.items.length > 4 && <div className="pl-item">+ {l.items.length - 4} more (see the invoice inside)</div>}
      </section>

      <section className="pl-courier">
        <div>
          <small>Courier</small>
          <div className="pl-line" />
        </div>
        <div>
          <small>AWB / tracking no.</small>
          <div className="pl-line" />
        </div>
      </section>

      <section className="pl-from">
        <b>If not delivered, return to:</b> {shop.name}
        {shop.address && `, ${shop.address}`}
        {shop.phone && ` · Ph ${shop.phone}`}
        {shop.gstin && ` · GSTIN ${shop.gstin}`}
      </section>
      <footer className="pl-foot">Made one by one for you. Thank you for wearing IDENTEE.</footer>
    </article>
  );
}

export default function ParcelLabelsPage() {
  const [params] = useSearchParams();
  const ids = useMemo(() => [...new Set((params.get("ids") || "").split(",").map((s) => s.trim()).filter((s) => /^[a-f0-9]{24}$/i.test(s)))], [params]);
  const [size, setSize] = useState(() => (LABEL_SIZES.some((s) => s.id === params.get("size")) ? params.get("size") : rememberedSize()));
  const [orders, setOrders] = useState(null); // null while loading
  const [failed, setFailed] = useState([]);
  const [settings, setSettings] = useState({});
  const [scale, setScale] = useState(1);
  const wrapRef = useRef(null);

  useEffect(() => {
    document.title = "Parcel labels · IDENTEE";
  }, []);

  useEffect(() => {
    const token = getUserInfo()?.token;
    let live = true;
    Promise.allSettled(ids.map((id) => orderService.getOrderById(id, token))).then((rs) => {
      if (!live) return;
      setOrders(rs.filter((r) => r.status === "fulfilled").map((r) => r.value));
      setFailed(ids.filter((_, i) => rs[i].status !== "fulfilled"));
    });
    settingService
      .getSettings("general", token)
      .then((rows) => {
        if (!live) return;
        const list = Array.isArray(rows) ? rows : rows?.settings || [];
        setSettings(Object.fromEntries(list.map((s) => [s.key, s.value])));
      })
      .catch(() => {}); // (the label still prints; the return address is then the name only)
    return () => {
      live = false;
    };
  }, [ids]);

  const pick = (id) => {
    setSize(id);
    try {
      localStorage.setItem(SIZE_KEY, id);
    } catch {
      /* not remembered */
    }
  };

  const kind = labelSize(size);
  const labels = useMemo(() => (orders || []).map(labelFor), [orders]);
  const pages = labelPages(labels, kind.perPage);
  const shop = { ...shopFrom(settings, LEGAL_ENTITY.name), store: settings["general.storeName"] };
  const ordersLink = `${SHOP_URL || "https://identee.co.in"}/orders`;
  const problems = labels.filter((l) => l.missing.length || l.test || l.cancelled);

  // on screen the sheet shrinks to fit the window (a 4-inch label is wider than a phone); it prints at full size
  const pageWidthMm = size === "a4" ? 210 : 101.6;
  useEffect(() => {
    const fit = () => {
      const room = (wrapRef.current?.clientWidth || window.innerWidth) - 2;
      setScale(Math.min(1, room / ((pageWidthMm / 25.4) * 96)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [pageWidthMm]);

  return (
    <div className={`pl-root size-${size}`}>
      <div className="pl-bar">
        <div>
          <h1>Parcel labels</h1>
          <p>
            {orders === null ? "Loading the orders…" : `${labels.length} label${labels.length === 1 ? "" : "s"}`} · stick one on top of each box. Black and white — any printer is fine.
          </p>
        </div>
        <div className="pl-actions">
          <label>
            Print on
            <select value={size} onChange={(e) => pick(e.target.value)}>
              {LABEL_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="pl-print" onClick={() => window.print()} disabled={!labels.length}>
            Print
          </button>
        </div>
        <p className="pl-tip">
          {size === "a4"
            ? "In the print window: paper A4, scale 100% (or “Actual size”), margins None. Cut along the dashed lines."
            : "In the print window: pick the label printer, paper 4 × 6 in (100 × 150 mm), scale 100%, margins None."}
        </p>
        {!ids.length && <p className="pl-alert">No orders picked. Go back to Orders and press “Parcel label”.</p>}
        {failed.length > 0 && <p className="pl-alert">{failed.length} order{failed.length === 1 ? "" : "s"} could not be loaded and {failed.length === 1 ? "is" : "are"} left out.</p>}
        {problems.map((l) => (
          <p className="pl-alert" key={l.id}>
            <b>{l.orderNo}:</b> {l.test ? "a test order — don't ship it. " : ""}
            {l.cancelled ? "this order is cancelled — don't ship it. " : ""}
            {l.missing.length ? `the address has no ${l.missing.join(", no ")} — call the customer before sending.` : ""}
          </p>
        ))}
      </div>

      <div className="pl-sheets" ref={wrapRef}>
        {pages.map((page, i) => (
          <div className="pl-sheet" key={i} style={{ "--fit": scale }}>
            {page.map((l) => (
              <div className="pl-cell" key={l.id}>
                <Label l={l} shop={shop} ordersLink={ordersLink} />
              </div>
            ))}
          </div>
        ))}
      </div>

      <style>{`
        @page { size: ${size === "a4" ? "A4" : "4in 6in"}; margin: 0; }
        .pl-root { min-height: 100vh; background: #EDEBE6; color: #141110; font-family: Arial, Helvetica, sans-serif; padding: 16px; box-sizing: border-box; }
        .pl-root *, .pl-root *::before, .pl-root *::after { box-sizing: border-box; }
        .pl-bar { max-width: 820px; margin: 0 auto 16px; display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; justify-content: space-between; }
        .pl-bar h1 { margin: 0; font-size: 22px; }
        .pl-bar p { margin: 4px 0 0; font-size: 13px; color: #5c574d; }
        .pl-actions { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
        .pl-actions label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; color: #5c574d; }
        .pl-actions select { font: inherit; font-size: 14px; font-weight: 400; padding: 8px 10px; border-radius: 8px; border: 1px solid #c9c3b6; background: #fff; color: #141110; max-width: 100%; }
        .pl-print { font: inherit; font-size: 15px; font-weight: 700; padding: 10px 26px; border-radius: 999px; border: 0; background: #141110; color: #F0D585; cursor: pointer; }
        .pl-print:disabled { opacity: .45; cursor: default; }
        .pl-tip { flex-basis: 100%; }
        .pl-alert { flex-basis: 100%; background: #FDF3E1; border: 1px solid #F0D49B; border-radius: 8px; padding: 8px 12px; color: #6b4a07 !important; }
        .pl-sheets { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; align-items: center; gap: 16px; }
        .pl-sheet { zoom: var(--fit, 1); background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.15); display: grid; }
        .size-4x6 .pl-sheet { width: 4in; height: 6in; padding: 2.5mm; }
        .size-a4 .pl-sheet { width: 210mm; height: 297mm; grid-template-columns: 105mm 105mm; grid-template-rows: 148.5mm 148.5mm; }
        .size-a4 .pl-cell { padding: 3mm; outline: 1px dashed #9a9a9a; outline-offset: -0.5px; }
        .pl-cell { min-width: 0; min-height: 0; display: flex; }
        .pl-label { flex: 1; display: flex; flex-direction: column; border: 2px solid #000; color: #000; background: #fff; font-size: 9.5pt; line-height: 1.3; overflow: hidden; }
        .pl-label small { font-size: 7.5pt; }
        .pl-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 2mm 2.5mm; border-bottom: 2px solid #000; }
        .pl-brand { font-size: 17pt; font-weight: 700; letter-spacing: 2px; }
        .pl-warn { font-size: 8pt; font-weight: 700; background: #000; color: #fff; padding: 0.5mm 1.5mm; margin-top: 1mm; display: inline-block; }
        .pl-pay { border: 2px solid #000; padding: 1mm 2mm; text-align: center; display: flex; flex-direction: column; }
        .pl-pay b { font-size: 13pt; }
        .pl-pay span { font-size: 9pt; font-weight: 700; }
        .pl-pay.cod { background: #000; color: #fff; }
        .pl-to { padding: 2mm 2.5mm; border-bottom: 1px solid #000; }
        .pl-name { font-size: 13pt; font-weight: 700; }
        .pl-pinrow { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 0 6px; margin-top: 1mm; }
        .pl-pin { font-size: 16pt; font-weight: 700; letter-spacing: 1px; }
        .pl-phone { font-weight: 700; }
        .pl-codes { display: flex; border-bottom: 1px solid #000; }
        .pl-order { flex: 1; min-width: 0; padding: 2mm 2.5mm; border-right: 1px solid #000; display: flex; flex-direction: column; justify-content: center; gap: 1mm; }
        .pl-orderno { font-family: "Courier New", monospace; font-size: 16pt; font-weight: 700; letter-spacing: 0.5px; overflow-wrap: anywhere; }
        .pl-qrbox { width: 25mm; padding: 2mm; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1mm; }
        .pl-qr, .pl-qr svg { width: 19mm; height: 19mm; display: block; }
        .pl-items { padding: 1.5mm 2.5mm; border-bottom: 1px solid #000; flex: 1; min-height: 0; overflow: hidden; }
        .pl-items-head { display: flex; justify-content: space-between; font-size: 8pt; }
        .pl-item { display: flex; justify-content: space-between; gap: 6px; font-size: 8.5pt; }
        .pl-item span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pl-item span:last-child { white-space: nowrap; font-weight: 700; }
        .pl-courier { display: flex; border-bottom: 1px solid #000; }
        .pl-courier > div { flex: 1; padding: 1.5mm 2.5mm; }
        .pl-courier > div + div { border-left: 1px solid #000; }
        .pl-line { height: 5mm; border-bottom: 1px dotted #000; }
        .pl-from { padding: 1.5mm 2.5mm; font-size: 7.5pt; line-height: 1.25; }
        .pl-foot { border-top: 2px solid #000; padding: 1.2mm 2.5mm; text-align: center; font-size: 8pt; font-weight: 700; }
        @media print {
          .pl-root { background: #fff; padding: 0; min-height: 0; }
          .pl-bar { display: none; }
          .pl-sheets { display: block; max-width: none; margin: 0; }
          .pl-sheet { zoom: 1; box-shadow: none; break-after: page; page-break-after: always; }
          .pl-sheet:last-child { break-after: auto; page-break-after: auto; }
          .size-a4 .pl-cell { outline-color: #bbb; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
    </div>
  );
}
