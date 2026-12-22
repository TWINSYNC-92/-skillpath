const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const crypto = require("node:crypto");

initializeApp();
const db = getFirestore();

const PAYHERE_MERCHANT_ID = defineSecret("PAYHERE_MERCHANT_ID");
const PAYHERE_MERCHANT_SECRET = defineSecret("PAYHERE_MERCHANT_SECRET");

// Server-owned prices. Never accept an amount supplied by the browser.
const PLANS = Object.freeze({
  pro: { title: "SkillPath Pro", amount: "350.00", currency: "LKR" },
  max: { title: "SkillPath Max", amount: "750.00", currency: "LKR" }
});

function md5Upper(value) {
  return crypto.createHash("md5").update(String(value), "utf8").digest("hex").toUpperCase();
}

function makeCheckoutHash(merchantId, orderId, amount, currency, merchantSecret) {
  return md5Upper(merchantId + orderId + amount + currency + md5Upper(merchantSecret));
}

function verifyNotification(body, merchantSecret) {
  const expected = md5Upper(
    String(body.merchant_id || "") +
    String(body.order_id || "") +
    String(body.payhere_amount || "") +
    String(body.payhere_currency || "") +
    String(body.status_code || "") +
    md5Upper(merchantSecret)
  );
  const supplied = String(body.md5sig || "").toUpperCase();
  return supplied.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

exports.createPayHereCheckout = onCall(
  { secrets: [PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in before starting checkout.");
    }

    const planKey = String(request.data?.plan || "").toLowerCase();
    const plan = PLANS[planKey];
    if (!plan) throw new HttpsError("invalid-argument", "Choose a valid plan.");

    const merchantId = PAYHERE_MERCHANT_ID.value();
    const merchantSecret = PAYHERE_MERCHANT_SECRET.value();
    if (!merchantId || !merchantSecret) {
      throw new HttpsError("failed-precondition", "PayHere Sandbox credentials are not configured.");
    }

    const uid = request.auth.uid;
    const userRecord = await getAuth().getUser(uid);
    const email = userRecord.email;
    if (!email) throw new HttpsError("failed-precondition", "Your account needs a verified email address.");

    const orderRef = db.collection("paymentOrders").doc();
    const orderId = orderRef.id;
    const amount = plan.amount;
    const hash = makeCheckoutHash(merchantId, orderId, amount, plan.currency, merchantSecret);

    await orderRef.set({
      uid,
      plan: planKey,
      amount,
      currency: plan.currency,
      status: "created",
      createdAt: FieldValue.serverTimestamp()
    });

    // Customer fields are returned for the browser to complete the hosted checkout form.
    // The merchant secret is never returned to the client.
    const displayName = userRecord.displayName || "SkillPath Learner";
    const parts = displayName.trim().split(/\\s+/);
    return {
      actionUrl: "https://sandbox.payhere.lk/pay/checkout",
      fields: {
        merchant_id: merchantId,
        return_url: "https://twinsync-92.github.io/-skillpath/payment-return.html",
        cancel_url: "https://twinsync-92.github.io/-skillpath/payment-cancel.html",
        notify_url: "SET_PUBLIC_FUNCTION_NOTIFY_URL_AFTER_DEPLOYMENT",
        first_name: parts[0] || "SkillPath",
        last_name: parts.slice(1).join(" ") || "Learner",
        email,
        phone: "",
        address: "Not provided",
        city: "Not provided",
        country: "Sri Lanka",
        order_id: orderId,
        items: plan.title,
        currency: plan.currency,
        amount,
        hash
      }
    };
  }
);

exports.payhereNotify = onRequest(
  { secrets: [PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET], cors: false },
  async (req, res) => {
    if (req.method !== "POST") return res.status(405).send("Method not allowed");

    const body = req.body || {};
    const merchantId = PAYHERE_MERCHANT_ID.value();
    const merchantSecret = PAYHERE_MERCHANT_SECRET.value();

    if (String(body.merchant_id || "") !== merchantId ||
        !verifyNotification(body, merchantSecret)) {
      return res.status(400).send("Invalid notification");
    }

    const orderRef = db.collection("paymentOrders").doc(String(body.order_id || ""));
    try {
      await db.runTransaction(async (tx) => {
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) throw new Error("Unknown order");
        const order = orderSnap.data();

        // Ignore duplicate callbacks after an order has already been finalized.
        if (order.status === "paid") return;

        if (String(body.payhere_amount) !== order.amount ||
            String(body.payhere_currency) !== order.currency) {
          throw new Error("Amount or currency mismatch");
        }

        const statusCode = Number(body.status_code);
        if (statusCode === 2) {
          tx.update(orderRef, {
            status: "paid",
            paymentId: String(body.payment_id || ""),
            paidAt: FieldValue.serverTimestamp()
          });
          tx.set(db.collection("subscriptions").doc(order.uid), {
            plan: order.plan,
            status: "active",
            sourceOrderId: orderRef.id,
            updatedAt: FieldValue.serverTimestamp()
          });
        } else {
          const statusMap = { 0: "pending", "-1": "cancelled", "-2": "failed", "-3": "charged_back" };
          tx.update(orderRef, {
            status: statusMap[statusCode] || "unknown",
            paymentId: String(body.payment_id || ""),
            updatedAt: FieldValue.serverTimestamp()
          });
          if (statusCode === -3) {
            tx.set(db.collection("subscriptions").doc(order.uid), {
              status: "suspended",
              updatedAt: FieldValue.serverTimestamp()
            }, { merge: true });
          }
        }
      });
      return res.status(200).send("OK");
    } catch (error) {
      console.error("PayHere notification processing failed:", error.message);
      return res.status(400).send("Notification rejected");
    }
  }
);
