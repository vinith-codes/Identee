import Order, { LIVE_ORDERS } from "../models/orderModel.js";
import asyncHandler from "express-async-handler";
import { EARNED } from "../utils/sbOrderMoney.js";

// (14 Dec 2026) The start of the chosen period (Day / Week / Month / Year), worked out ONCE; null = all time.
// "Week" used to move the shared date back 7 more days for every order it checked (now.setDate inside the filter),
// so with 50 orders the 50th was compared with a date 350 days back and "this week" took in months of old orders.
export const periodStart = (filter, now = new Date()) => {
  switch (filter) {
    case "Day":
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    case "Week":
      return new Date(now.getTime() - 7 * 24 * 3600 * 1000);
    case "Month":
      return new Date(now.getFullYear(), now.getMonth(), 1);
    case "Year":
      return new Date(now.getFullYear(), 0, 1);
    default:
      return null;
  }
};

// the period's orders, picked by the database (it used to load every order ever made and filter them here)
export const periodQuery = (filter, extra = {}, now = new Date()) => {
  const since = periodStart(filter, now);
  return { ...LIVE_ORDERS, ...extra, ...(since ? { createdAt: { $gte: since } } : {}) };
};

// (14 Dec 2026) Sales and revenue: money the shop keeps — not cancelled/refunded or returned orders (they used to
// count), and not an online order that was never paid. Cash on delivery counts before it is paid, as before.
export const SOLD = Object.freeze({ ...EARNED, $or: [{ isPaid: true }, { paymentMethod: "COD" }] });

// @desc Get sales data
// @route GET /api/dashboard/sales
// @access Private/Admin
const getSalesData = asyncHandler(async (req, res) => {
  const { filter } = req.query;
  const filteredOrders = await Order.find(periodQuery(filter, SOLD));

  const salesData = filteredOrders.map((order) => ({
    label: new Date(order.createdAt).toLocaleDateString(),
    value: order.orderItems.reduce((acc, item) => acc + item.qty, 0), // Total products sold
  }));

  res.json(salesData);
});

// @desc Get revenue data
// @route GET /api/dashboard/revenue
// @access Private/Admin
const getRevenueData = asyncHandler(async (req, res) => {
  const { filter } = req.query;
  const filteredOrders = await Order.find(periodQuery(filter, SOLD));

  const revenueData = filteredOrders.map((order) => ({
    label: new Date(order.createdAt).toLocaleDateString(),
    value: order.totalPrice,
  }));

  res.json(revenueData);
});

// @desc Get total orders
// @route GET /api/dashboard/totalOrders
// @access Private/Admin
const getTotalOrders = asyncHandler(async (req, res) => {
  const { filter } = req.query;
  const totalOrdersCount = await Order.countDocuments(periodQuery(filter)); // every order placed in the period
  res.json(totalOrdersCount);
});
// @desc Get latest orders
// @route GET /api/dashboard/orders
// @access Private/Admin
// const getLatestOrders = asyncHandler(async (req, res) => {
//   const orders = await Order.find({})
//     .sort({ createdAt: -1 })
//     .limit(10)
//     .populate("user", "name email createdAt")
//     .populate({
//       path: "orderItems.product",
//       select: "name images price", // Select the images field
// });
//   const latestOrders = orders.map((order) => ({
//     _id: order._id,
//     customerName: order.user.name,
//     total: order.totalPrice,
//     status: getOrderStatus(order),
//     createdAt: order.createdAt
//       ? new Date(order.createdAt).toLocaleDateString()
//       : "N/A",
//     paidAt: order.paidAt ? new Date(order.paidAt).toLocaleDateString() : "N/A", // Add payment date if needed
//     orderItems: order.orderItems.map((item) => ({
//       productName: item.product.name,
//       productImage: item.product.images,
//       productPrice: item.product.price,
//       quantity: item.quantity,
//       productId: item.product._id, // Make sure productId is added if you need it
//     })),
//   }));

//   res.json(latestOrders);
// });

// Function to get order status

const getLatestOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find(LIVE_ORDERS)
    .sort({ createdAt: -1 })
    .limit(10)
    .populate("user", "name email createdAt")
    .populate({
      path: "orderItems.product",
      select: "brandname images price",
    });

  // (14 Dec 2026) the fields below are the order's real ones: it used to read item.quantity (the order has qty),
  // product.name (products have brandname; designs have no product at all) and isDelivered/isPacked/... (orders
  // have orderStatus), so every order showed "Ordered", no quantity and "Deleted Product"
  const latestOrders = orders.map((order) => ({
    _id: order._id,
    customerName: order.user?.name || "Unknown",
    total: order.totalPrice,
    status: getOrderStatus(order),
    createdAt: order.createdAt
      ? new Date(order.createdAt).toLocaleDateString()
      : "N/A",
    paidAt: order.paidAt ? new Date(order.paidAt).toLocaleDateString() : "N/A",
    orderItems: order.orderItems.map((item) => ({
      productName: item.name || item.product?.brandname || "Deleted Product",
      productImage: item.product?.images?.length ? item.product.images : item.image ? [item.image] : [],
      productPrice: item.qty > 0 ? Math.round((item.price / item.qty) * 100) / 100 : item.price || 0,
      quantity: item.qty,
      productId: item.product?._id || null,
    })),
  }));

  res.json(latestOrders);
});

// (14 Dec 2026) from orderStatus (see getLatestOrders)
const STATUS_LABELS = {
  CREATED: { label: "Ordered", color: "gray" },
  CONFIRMED: { label: "Confirmed", color: "gray" },
  PACKED: { label: "Packed", color: "orange" },
  OUT_FOR_DELIVERY: { label: "Shipped", color: "blue" },
  DELIVERED: { label: "Delivered", color: "green" },
  RETURN_APPROVED: { label: "Return approved", color: "red" },
  RETURN_COMPLETED: { label: "Returned", color: "red" },
  CANCELLED: { label: "Cancelled", color: "red" },
};
export const getOrderStatus = (order) => STATUS_LABELS[order?.orderStatus] || STATUS_LABELS.CREATED;

const getTopCustomers = asyncHandler(async (req, res) => {
  const topCustomers = await Order.aggregate([
    { $match: LIVE_ORDERS },
    {
      $group: {
        _id: "$user",
        totalOrders: { $sum: 1 },
      },
    },
    { $sort: { totalOrders: -1 } },
    { $limit: 6 },
    {
      $lookup: {
        from: "users",
        localField: "_id",
        foreignField: "_id",
        as: "user",
      },
    },
    { $unwind: "$user" },
    {
      $project: {
        _id: "$user._id",
        name: "$user.name",
        profilePicture: "$user.profilePicture",
        totalOrders: 1,
      },
    },
  ]);

  res.json(topCustomers);
});

export { getSalesData, getRevenueData, getLatestOrders, getTotalOrders,getTopCustomers };
