// The parcel label (8 Dec 2026): what goes on the sticker on top of the box.
import { test } from "node:test";
import assert from "node:assert/strict";
import { labelFor, labelPages, labelSize, shopFrom } from "../src/utils/parcelLabel.js";

const order = {
  _id: "6b16f28e87550278faa9c29e",
  invoiceNumber: "VF-2026-0031",
  createdAt: "2026-12-07T10:00:00Z",
  paymentMethod: "COD",
  isPaid: false,
  totalPrice: 1198,
  invoiceDetails: { invoiceNumber: "IDT-2026-000031" },
  shippingAddress: { firstName: "Priya", lastName: " Raman ", doorNo: "12", street: "4th Cross Street", nearestLandmark: "near Murugan Temple", city: "Chennai", state: "Tamil Nadu", pin: 600040, phoneNumber: 9876543210, secondaryPhone: "" },
  orderItems: [
    { name: "Oversized Tee", size: "L", qty: 2 },
    { name: "Round Neck Tee", size: "M", qty: 1 },
  ],
};

test("a cash-on-delivery order: who it goes to, the cash to collect, what is inside", () => {
  const l = labelFor(order);
  assert.equal(l.name, "Priya Raman");
  assert.deepEqual(l.lines, ["12, 4th Cross Street", "Near Murugan Temple"]);
  assert.equal(l.cityLine, "Chennai, Tamil Nadu");
  assert.equal(l.pin, "600040");
  assert.deepEqual(l.phones, ["9876543210"]);
  assert.deepEqual(l.pay, { cod: true, words: "COD", amount: "Collect ₹1,198" });
  assert.equal(l.orderNo, "VF-2026-0031");
  assert.equal(l.invoiceNo, "IDT-2026-000031");
  assert.equal(l.pieces, 3);
  assert.equal(l.placed, "07 Dec 2026");
  assert.deepEqual(l.missing, []);
  assert.equal(l.test, false);
});

test("paid orders say prepaid; a COD order already paid collects nothing", () => {
  assert.equal(labelFor({ ...order, paymentMethod: "RAZORPAY", isPaid: true }).pay.words, "PREPAID");
  assert.equal(labelFor({ ...order, isPaid: true }).pay.cod, false);
  assert.equal(labelFor({ ...order, isPaid: true }).pay.amount, "Do not collect cash");
});

test("what the courier needs and the order doesn't have is listed; a test or cancelled order is marked", () => {
  const l = labelFor({ ...order, isTest: true, orderStatus: "CANCELLED", shippingAddress: { city: "", pin: 6000, phoneNumber: null } });
  assert.deepEqual(l.missing, ["the customer's name", "the street address", "the city", "a 6-digit PIN code", "a phone number"]);
  assert.equal(l.test, true);
  assert.equal(l.cancelled, true);
  // (an account name is used when the address has none; an order with no invoice number shows its id's end)
  const b = labelFor({ _id: "6b16f28e87550278faa9c29e", user: { name: "Arun" }, shippingAddress: {} });
  assert.equal(b.name, "Arun");
  assert.equal(b.orderNo, "FAA9C29E");
});

test("two phone numbers are both shown, once", () => {
  assert.deepEqual(labelFor({ ...order, shippingAddress: { ...order.shippingAddress, secondaryPhone: "9123456780" } }).phones, ["9876543210", "9123456780"]);
  assert.deepEqual(labelFor({ ...order, shippingAddress: { ...order.shippingAddress, secondaryPhone: "9876543210" } }).phones, ["9876543210"]);
});

test("the return address comes from the General settings", () => {
  const s = shopFrom({ "general.storeName": "IDENTEE", "general.businessAddress": " 5, Main Road,\n Erode ", "general.phoneNumber": "8870008311", "general.gstin": "33ABCDE1234F1Z5" }, "Makaliamman Traders");
  assert.deepEqual(s, { name: "IDENTEE (Makaliamman Traders)", address: "5, Main Road, Erode", phone: "8870008311", gstin: "33ABCDE1234F1Z5" });
  assert.equal(shopFrom({}).name, "IDENTEE");
});

test("labels are put on pages: one per 4×6 sticker, four per A4 sheet", () => {
  const six = [1, 2, 3, 4, 5, 6];
  assert.equal(labelPages(six, labelSize("4x6").perPage).length, 6);
  assert.deepEqual(labelPages(six, labelSize("a4").perPage), [[1, 2, 3, 4], [5, 6]]);
  assert.equal(labelSize("nonsense").id, "4x6");
});
