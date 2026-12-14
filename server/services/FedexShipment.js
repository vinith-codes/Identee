import axios from "axios";
import dotenv from "dotenv";
import { getFedExToken, fedexErrorCodes } from "./Fedextoken.js";
dotenv.config();

// Create Shipment through Fedex
const createfedexshipment = async (
  senderDetails,
  recipientDetails,
  packageDetails,
  totalPrice
) => {
  // (14 Dec 2026) This used to log the sender and customer addresses, the
  // FedEx token, the full request (with the account number) and the full
  // response. Now only a short error line is logged, with no secrets.
  try {
    const token = await getFedExToken();
    const requestBody = {
      labelResponseOptions: "URL_ONLY",
      requestedShipment: {
        shipper: senderDetails,
        recipients: [recipientDetails],
        shipDatestamp: "2025-02-28",
        serviceType: "STANDARD_OVERNIGHT",
        packagingType: "YOUR_PACKAGING",
        pickupType: "DROPOFF_AT_FEDEX_LOCATION",
        blockInsightVisibility: false,
        shippingChargesPayment: {
          paymentType: "SENDER",
        },
        shipmentSpecialServices: {
          specialServiceTypes: ["DELIVERY_ON_INVOICE_ACCEPTANCE", "COD"],
          shipmentCODDetail: {
            codCollectionAmount: {
              amount: totalPrice,
              currency: "INR",
            },
            codCollectionType: "CASH",
            codRecipient: recipientDetails,
          },
          deliveryOnInvoiceAcceptanceDetail: {
            recipient: recipientDetails,
          },
        },
        labelSpecification: {
          imageType: "PDF",
          labelStockType: "PAPER_85X11_TOP_HALF_LABEL",
        },
        customsClearanceDetail: {
          isDocumentOnly: false,
          dutiesPayment: {
            paymentType: "SENDER",
          },
          commercialInvoice: {
            shipmentPurpose: "SOLD",
          },
          freightOnValue: "CARRIER_RISK",
          commodities: [
            {
              description: "Clothing",
              countryOfManufacture: "IN",
              weight: packageDetails.weight,
              quantity: 1,
              quantityUnits: "PCS",
              unitPrice: {
                amount: totalPrice,
                currency: "INR",
              },
              customsValue: {
                amount: totalPrice,
                currency: "INR",
              },
            },
          ],
        },
        requestedPackageLineItems: [packageDetails],
      },
      accountNumber: {
        value: process.env.FEDEX_ACCOUNT_NUMBER,
      },
    };
    const response = await axios.post(
      `${process.env.FEDEX_SHIP_API_URL}/ship/v1/shipments`,
      requestBody,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    return response.data;
  } catch (error) {
    console.error(
      "FedEx API Error:",
      error.response?.status || "",
      fedexErrorCodes(error) || error.message
    );
    throw new Error("Failed to create shipment from FedEx");
  }
};

export { createfedexshipment };
