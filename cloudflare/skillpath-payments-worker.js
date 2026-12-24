/**
 * SkillPath PayHere backend — Cloudflare Worker
 * Deploy this file's contents as the NEW SkillPath payments Worker.
 * Required bindings:
 * Secrets: PAYHERE_MERCHANT_ID, PAYHERE_MERCHANT_SECRET,
 *          GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
 * Text:    FIREBASE_PROJECT_ID, FIREBASE_API_KEY
 */
const ALLOWED_ORIGIN = "https://twinsync-92.github.io";
const PAYHERE_SANDBOX_CHECKOUT = "https://sandbox.payhere.lk/pay/checkout";
const PAYHERE_LIVE_CHECKOUT = "https://www.payhere.lk/pay/checkout";
// Live mode is opt-in and fails closed unless separate live credentials are configured.
function gatewayConfig(env) {
  const live = String(env.PAYHERE_MODE || "sandbox").toLowerCase() === "live";
  const merchantId = live ? env.PAYHERE_LIVE_MERCHANT_ID : env.PAYHERE_MERCHANT_ID;
  const merchantSecret = live ? env.PAYHERE_LIVE_MERCHANT_SECRET : env.PAYHERE_MERCHANT_SECRET;
  if (!merchantId || !merchantSecret) {
    throw new Error(live
      ? "Live PayHere is not activated: separate live merchant credentials are missing."
      : "Sandbox PayHere merchant credentials are not configured.");
  }
  return {
    mode: live ? "live" : "sandbox",
    merchantId,
    merchantSecret,
    checkoutUrl: live ? PAYHERE_LIVE_CHECKOUT : PAYHERE_SANDBOX_CHECKOUT
  };
}
const CURRENCY = "LKR";
const PRICES = Object.freeze({ pro: 350, max: 750 });
const PAYMENT_METHOD_KEYS = Object.freeze(["visa","mastercard","amex","discover","helapay","frimi","genie","ipay","qplus","sampath_vishwa"]);
const PAYHERE_DIRECT_METHODS = Object.freeze({
  visa:"VISA", mastercard:"MASTER", amex:"AMEX",
  helapay:"HELAPAY", frimi:"FRIMI", qplus:"QPLUS"
});
let cachedAccessToken = null;
let cachedAccessTokenExpiry = 0;

function json(data, status = 200, origin = "") {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "Origin" };
  if (origin === ALLOWED_ORIGIN) {
    headers["access-control-allow-origin"] = ALLOWED_ORIGIN;
    headers["access-control-allow-methods"] = "POST, GET, OPTIONS";
    headers["access-control-allow-headers"] = "Content-Type, Authorization";
  }
  return new Response(JSON.stringify(data), { status, headers });
}
function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function utf8b64url(s) { return b64url(new TextEncoder().encode(s)); }
function pemBytes(pem) {
  const clean = pem.replace(/\\n/g, "\n").replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const raw = atob(clean);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function serviceAccessToken(env) {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpiry - 60000) return cachedAccessToken;
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !key) throw new Error("Missing Google service-account Worker secrets.");
  const now = Math.floor(Date.now() / 1000);
  const header = utf8b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = utf8b64url(JSON.stringify({
    iss: email, scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  }));
  const unsigned = header + "." + claim;
  const cryptoKey = await crypto.subtle.importKey("pkcs8", pemBytes(key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + b64url(new Uint8Array(signature));
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Google service-account token request failed: " + (data.error_description || data.error || response.status));
  cachedAccessToken = data.access_token;
  cachedAccessTokenExpiry = Date.now() + Number(data.expires_in || 3600) * 1000;
  return cachedAccessToken;
}
function fsValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  return { stringValue: String(value) };
}
function fsFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = fsValue(v);
  return fields;
}
function fromFs(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  return v;
}
function decodeDoc(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = fromFs(v);
  return out;
}
function docUrl(env, collection, id) {
  return "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(env.FIREBASE_PROJECT_ID) +
    "/databases/(default)/documents/" + collection + "/" + encodeURIComponent(id);
}
async function fsRequest(env, path, options = {}) {
  const token = await serviceAccessToken(env);
  const response = await fetch(path, {
    ...options,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...(options.headers || {}) }
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) {
    const message = data.error?.message || ("Firestore request failed (" + response.status + ")");
    const error = new Error(message); error.status = response.status; throw error;
  }
  return data;
}
async function fsGet(env, collection, id) {
  try { return await fsRequest(env, docUrl(env, collection, id)); }
  catch (e) { if (e.status === 404) return null; throw e; }
}
async function fsCreate(env, collection, id, values) {
  const url = docUrl(env, collection, id) + "?currentDocument.exists=false";
  return fsRequest(env, url, { method: "PATCH", body: JSON.stringify({ fields: fsFields(values) }) });
}
async function fsPatch(env, collection, id, values, updateTime) {
  const params = new URLSearchParams();
  for (const key of Object.keys(values)) params.append("updateMask.fieldPaths", key);
  if (updateTime) params.set("currentDocument.updateTime", updateTime);
  return fsRequest(env, docUrl(env, collection, id) + "?" + params.toString(), {
    method: "PATCH", body: JSON.stringify({ fields: fsFields(values) })
  });
}
async function fsUpsert(env, collection, id, values) {
  const existing = await fsGet(env, collection, id);
  if (!existing) {
    try { return await fsCreate(env, collection, id, values); }
    catch (e) {
      if (e.status !== 409 && e.status !== 412) throw e;
      const raced = await fsGet(env, collection, id);
      if (!raced) throw e;
      return fsPatch(env, collection, id, values, raced.updateTime);
    }
  }
  return fsPatch(env, collection, id, values, existing.updateTime);
}
async function verifyFirebaseUser(env, idToken) {
  if (!idToken) throw new Error("Sign in with Google first.");
  const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(env.FIREBASE_API_KEY), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken })
  });
  const data = await response.json();
  if (!response.ok || !data.users?.[0]?.localId) throw new Error("Your sign-in session is invalid or expired. Please sign in again.");
  return data.users[0];
}
function md5(input) {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >>> 6) + 1) * 64;
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes); msg[bytes.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const shifts = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = Array.from({length:64}, (_,i) => Math.floor(Math.abs(Math.sin(i+1)) * 4294967296) >>> 0);
  const rot = (x,n) => (x << n) | (x >>> (32-n));
  for (let offset=0; offset<paddedLen; offset+=64) {
    const M = new Uint32Array(16);
    for (let i=0;i<16;i++) M[i]=view.getUint32(offset+i*4,true);
    let A=a0,B=b0,C=c0,D=d0;
    for (let i=0;i<64;i++) {
      let F,g;
      if (i<16) { F=(B&C)|(~B&D); g=i; }
      else if (i<32) { F=(D&B)|(~D&C); g=(5*i+1)%16; }
      else if (i<48) { F=B^C^D; g=(3*i+5)%16; }
      else { F=C^(B|~D); g=(7*i)%16; }
      const temp=D; D=C; C=B;
      B=(B + rot((A + F + K[i] + M[g])|0, shifts[i]))|0; A=temp;
    }
    a0=(a0+A)|0; b0=(b0+B)|0; c0=(c0+C)|0; d0=(d0+D)|0;
  }
  const hex = n => [0,8,16,24].map(s => ((n>>>s)&255).toString(16).padStart(2,"0")).join("");
  return hex(a0)+hex(b0)+hex(c0)+hex(d0);
}
function safeEqual(a,b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff=0; for(let i=0;i<a.length;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function payhereHash(merchantId, orderId, amount, currency, statusCode, secret) {
  const secretHash = md5(secret).toUpperCase();
  return md5(merchantId + orderId + amount + currency + statusCode + secretHash).toUpperCase();
}
async function checkout(request, env, origin) {
  const body = await request.json();
  const user = await verifyFirebaseUser(env, body.idToken);
  const plan = typeof body.plan === "string" ? body.plan.toLowerCase() : "";
  if (!Object.prototype.hasOwnProperty.call(PRICES, plan)) return json({ error: "Choose a valid paid plan." }, 400, origin);
  const paymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod.toLowerCase() : "";
  if (!PAYMENT_METHOD_KEYS.includes(paymentMethod)) return json({ error: "Choose a valid payment method." }, 400, origin);
  const customer = body.customer && typeof body.customer === "object" && !Array.isArray(body.customer) ? body.customer : {};
  const email = typeof user.email === "string" ? user.email.trim() : "";
  if (!email) return json({ error: "Your Google account needs an email address." }, 400, origin);
  const fieldLimits = { first_name: 80, last_name: 80, phone: 30, address: 200, city: 80, country: 80 };
  const details = {};
  for (const [key, limit] of Object.entries(fieldLimits)) {
    const value = typeof customer[key] === "string" ? customer[key].trim() : "";
    if (!value) return json({ error: "Please provide your " + key.replace("_"," ") + "." }, 400, origin);
    if (value.length > limit) return json({ error: "The " + key.replace("_"," ") + " field is too long." }, 400, origin);
    details[key] = value;
  }
  const orderId = "SP-" + crypto.randomUUID();
  const amount = PRICES[plan].toFixed(2);
  const gateway = gatewayConfig(env);
  const merchantId = gateway.merchantId;
  const hash = payhereHash(merchantId, orderId, amount, CURRENCY, "", gateway.merchantSecret);
  await fsCreate(env, "paymentOrders", orderId, {
    uid: user.localId, plan, amount: PRICES[plan], currency: CURRENCY,
    status: "pending", email, gatewayMode: gateway.mode,
    requestedPaymentMethod: paymentMethod,
    directPaymentMethod: PAYHERE_DIRECT_METHODS[paymentMethod] || "",
    createdAt: new Date().toISOString()
  });
  const base = ALLOWED_ORIGIN + "/-skillpath/";
  return json({
    action: gateway.checkoutUrl,
    fields: {
      merchant_id: merchantId, return_url: base + "payment-return.html",
      cancel_url: base + "payment-cancel.html",
      notify_url: "https://" + new URL(request.url).host + "/api/payhere/notify",
      first_name: details.first_name, last_name: details.last_name,
      email, phone: details.phone, address: details.address,
      city: details.city, country: details.country,
      order_id: orderId, items: "SkillPath " + plan.toUpperCase() + " monthly subscription",
      currency: CURRENCY, amount, hash, custom_1: user.localId, custom_2: plan,
      ...(PAYHERE_DIRECT_METHODS[paymentMethod] ? { payment_method: PAYHERE_DIRECT_METHODS[paymentMethod] } : {})
    }
  }, 200, origin);
}
async function applyPaidSubscription(env, order, orderId, paymentId) {
  const uid = String(order.uid || "");
  const currentDoc = await fsGet(env, "subscriptions", uid);
  const current = currentDoc ? decodeDoc(currentDoc) : null;
  const orderCreated = Date.parse(order.createdAt || "");
  if (current?.paymentOrderId && current.paymentOrderId !== orderId) {
    const previousOrderDoc = await fsGet(env, "paymentOrders", String(current.paymentOrderId));
    const previousOrder = previousOrderDoc ? decodeDoc(previousOrderDoc) : null;
    const previousCreated = Date.parse(previousOrder?.createdAt || current.updatedAt || "");
    if (Number.isFinite(orderCreated) && Number.isFinite(previousCreated) && previousCreated > orderCreated) return false;
  }
  const paidAt = Date.parse(order.notifiedAt || new Date().toISOString());
  const currentExpiry = Date.parse(current?.expiresAt || "");
  const baseTime = Number.isFinite(currentExpiry) && currentExpiry > paidAt ? currentExpiry : paidAt;
  const expiresAt = new Date(baseTime + 30 * 86400000).toISOString();
  await fsUpsert(env, "subscriptions", uid, {
    plan: String(order.plan), status: "active", amount: Number(order.amount),
    currency: CURRENCY, paymentOrderId: orderId, paymentId,
    expiresAt, updatedAt: new Date().toISOString(), renewal: "manual"
  });
  return true;
}
async function applyChargebackSuspension(env, order, orderId, paymentId) {
  const uid = String(order.uid || "");
  const currentDoc = await fsGet(env, "subscriptions", uid);
  if (!currentDoc) return false;
  const current = decodeDoc(currentDoc);
  // A chargeback only suspends the membership created by that exact payment.
  // Never let an old callback suspend a newer or unrelated membership.
  if (String(current.paymentOrderId || "") !== orderId) return false;
  await fsUpsert(env, "subscriptions", uid, {
    plan: String(order.plan), status: "suspended", amount: Number(order.amount),
    currency: CURRENCY, paymentOrderId: orderId,
    paymentId: String(paymentId || order.paymentId || ""),
    updatedAt: new Date().toISOString(), renewal: "manual"
  });
  return true;
}
async function notify(request, env) {
  const form = await request.formData();
  const p = Object.fromEntries(form.entries());
  const orderId = String(p.order_id || "");
  if (!orderId) return new Response("Missing order", {status:400});
  const orderDoc = await fsGet(env, "paymentOrders", orderId);
  if (!orderDoc) return new Response("Unknown order", {status:404});
  const order = decodeDoc(orderDoc);
  // Use the gateway credentials belonging to the environment that created this order.
  const orderMode = order.gatewayMode === "live" ? "live" : "sandbox";
  const gateway = orderMode === "live"
    ? { merchantId: env.PAYHERE_LIVE_MERCHANT_ID || "", merchantSecret: env.PAYHERE_LIVE_MERCHANT_SECRET || "" }
    : { merchantId: env.PAYHERE_MERCHANT_ID || "", merchantSecret: env.PAYHERE_MERCHANT_SECRET || "" };
  if (!gateway.merchantId || !gateway.merchantSecret) return new Response("Gateway credentials unavailable", {status:503});
  if (!safeEqual(String(p.merchant_id || ""), gateway.merchantId)) return new Response("Invalid merchant", {status:400});
  const expected = payhereHash(gateway.merchantId, orderId, String(p.payhere_amount || ""),
    String(p.payhere_currency || ""), String(p.status_code || ""), gateway.merchantSecret);
  if (!safeEqual(String(p.md5sig || "").toUpperCase(), expected)) return new Response("Invalid signature", {status:400});
  const amount = Number(p.payhere_amount);
  if (String(p.payhere_currency) !== CURRENCY || !Number.isFinite(amount) || Math.abs(amount - Number(order.amount)) > 0.001) {
    return new Response("Order amount or currency mismatch", {status:400});
  }
  const statusCode = String(p.status_code);
  const paymentId = String(p.payment_id || "");
  if (order.status === "chargeback") {
    await applyChargebackSuspension(env, order, orderId, paymentId);
    return new Response("Chargeback state retained", {status:200});
  }
  if (order.status === "paid" && statusCode === "2") {
    // Recover safely if the order was marked paid but the subscription write failed.
    // Never let a duplicate callback for an older order overwrite a newer membership.
    const applied = await applyPaidSubscription(env, order, orderId, String(order.paymentId || paymentId));
    return new Response(applied ? "Already processed" : "Older payment callback ignored", {status:200});
  }
  if (order.status === "paid" && statusCode !== "-3") {
    return new Response("Paid order state retained", {status:200});
  }
  const nextStatus = statusCode === "2" ? "paid" : statusCode === "0" ? "pending" : statusCode === "-3" ? "chargeback" : "failed";
  try {
    await fsPatch(env, "paymentOrders", orderId, {
      status: nextStatus, paymentId, payhereStatusCode: statusCode,
      notifiedAt: new Date().toISOString()
    }, orderDoc.updateTime);
  } catch (e) {
    if (e.status === 409 || e.status === 412) {
      const latestDoc = await fsGet(env, "paymentOrders", orderId);
      if (latestDoc) {
        const latest = decodeDoc(latestDoc);
        if (latest.status === "chargeback") {
          await applyChargebackSuspension(env, latest, orderId, paymentId);
        } else if (latest.status === "paid" && statusCode === "2") {
          await applyPaidSubscription(env, latest, orderId, String(latest.paymentId || paymentId));
        }
      }
      return new Response("Notification already processed", {status:200});
    }
    throw e;
  }
  if (nextStatus === "paid") {
    await applyPaidSubscription(env, order, orderId, paymentId);
  } else if (nextStatus === "chargeback") {
    await applyChargebackSuspension(env, order, orderId, paymentId);
  }
  return new Response("OK", {status:200});
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      if (origin !== ALLOWED_ORIGIN) return new Response(null, {status:403});
      return new Response(null, {status:204, headers:{
        "access-control-allow-origin": ALLOWED_ORIGIN,
        "access-control-allow-methods":"POST, GET, OPTIONS",
        "access-control-allow-headers":"Content-Type, Authorization",
        "access-control-max-age":"86400", "vary":"Origin"
      }});
    }
    if (origin && origin !== ALLOWED_ORIGIN && url.pathname !== "/api/payhere/notify") return json({error:"Origin not allowed"},403);
    try {
      if (url.pathname === "/health" && request.method === "GET") {
        const mode = String(env.PAYHERE_MODE || "sandbox").toLowerCase() === "live" ? "live" : "sandbox";
        const result = {
          ok:true,service:"SkillPath payments",mode,
          configuration:{
            activeMerchant:Boolean(mode === "live" ? env.PAYHERE_LIVE_MERCHANT_ID && env.PAYHERE_LIVE_MERCHANT_SECRET : env.PAYHERE_MERCHANT_ID && env.PAYHERE_MERCHANT_SECRET),
            liveCredentials:Boolean(env.PAYHERE_LIVE_MERCHANT_ID && env.PAYHERE_LIVE_MERCHANT_SECRET),
            firebase:Boolean(env.FIREBASE_PROJECT_ID && env.FIREBASE_API_KEY),
            serviceAccount:Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)
          }
        };
        if (url.searchParams.get("verify") === "1") {
          let tokenOk = false;
          let stage = "service_account_token";
          try {
            await serviceAccessToken(env);
            tokenOk = true;
            stage = "firestore_read";
            await fsGet(env, "paymentOrders", "skillpath-health-probe-readonly");
            result.runtime = { serviceAccountToken:true, firestoreRead:true };
          } catch (e) {
            const safeMessage = String(e?.message || "Runtime verification failed").slice(0,240);
            console.error("Health verification failed at", stage, safeMessage);
            result.runtime = {
              serviceAccountToken:tokenOk,
              firestoreRead:false,
              failedStage:stage,
              diagnostic:safeMessage
            };
          }
        }
        return json(result,200,origin);
      }
      if (url.pathname === "/api/checkout" && request.method === "POST") return await checkout(request,env,origin);
      if (url.pathname === "/api/payhere/notify" && request.method === "POST") return await notify(request,env);
      return json({error:"Not found"},404,origin);
    } catch (e) {
      console.error("SkillPath payments error:", e.message);
      return json({error:"Payment service error",detail:e.message},500,origin);
    }
  }
};