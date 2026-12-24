/**
 * TAYA-SkillPath — isolated SkillPath adaptation of the TAYA Worker.
 * This is a separate Worker source. It does not import, deploy, or modify Voltix.
 * Configure GEMINI_API_KEY as a Cloudflare secret before deployment.
 */
const FIREBASE_PROJECT_ID = "skillpath-b2a8c";
const ALLOWED_ORIGIN = "https://twinsync-92.github.io";
const MAX_MESSAGE_LENGTH = 30000;

const PLAN_POLICY = Object.freeze({
  free: { tayaDaily: 0 }, pro: { tayaDaily: 30 }, max: { tayaDaily: 100 }
});
let serviceToken = null, serviceTokenExpiry = 0;
function b64url(bytes) { let s=""; for(const b of bytes)s+=String.fromCharCode(b); return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_"); }
function pemBytes(pem) { const clean=pem.replace(/\\n/g,"\n").replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,""); const raw=atob(clean); return Uint8Array.from(raw,c=>c.charCodeAt(0)); }
async function googleAccessToken(env) {
  if(serviceToken && Date.now()<serviceTokenExpiry-60000)return serviceToken;
  if(!env.GOOGLE_SERVICE_ACCOUNT_EMAIL||!env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)throw new Error("Membership service is not configured");
  const now=Math.floor(Date.now()/1000), enc=s=>b64url(new TextEncoder().encode(s));
  const unsigned=enc(JSON.stringify({alg:"RS256",typ:"JWT"}))+"."+enc(JSON.stringify({iss:env.GOOGLE_SERVICE_ACCOUNT_EMAIL,scope:"https://www.googleapis.com/auth/datastore",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}));
  const key=await crypto.subtle.importKey("pkcs8",pemBytes(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));
  const assertion=unsigned+"."+b64url(new Uint8Array(sig));
  const res=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
  const data=await res.json();if(!res.ok||!data.access_token)throw new Error("Membership service authentication failed");
  serviceToken=data.access_token;serviceTokenExpiry=Date.now()+Number(data.expires_in||3600)*1000;return serviceToken;
}
function decodeFsDoc(doc){const out={};for(const [k,v] of Object.entries(doc?.fields||{})){if("stringValue"in v)out[k]=v.stringValue;else if("integerValue"in v)out[k]=Number(v.integerValue);else if("timestampValue"in v)out[k]=v.timestampValue;}return out;}
function fsEncode(v){return typeof v==="number"?{integerValue:String(v)}:{stringValue:String(v)};}
async function fsGet(env,collection,id){
 const token=await googleAccessToken(env),url="https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/"+collection+"/"+encodeURIComponent(id);
 const res=await fetch(url,{headers:{authorization:"Bearer "+token}});if(res.status===404)return null;if(!res.ok)throw new Error("Membership data unavailable");return res.json();
}
async function reserveDailyUsage(env,uid,limit){
 const day=new Date().toISOString().slice(0,10),docId=uid+"_"+day,token=await googleAccessToken(env);
 const base="https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/usage/"+encodeURIComponent(docId);
 for(let attempt=0;attempt<5;attempt++){
  const res=await fetch(base,{headers:{authorization:"Bearer "+token}});
  let doc=null;if(res.status===404)doc=null;else if(res.ok)doc=await res.json();else throw new Error("Usage counter read failed");
  const data=decodeFsDoc(doc),used=Number(data.tayaMessages||0);
  if(used>=limit)return {allowed:false,used,limit,remaining:0,day};
  const fields={uid:fsEncode(uid),day:fsEncode(day),tayaMessages:fsEncode(used+1),updatedAt:fsEncode(new Date().toISOString())};
  const write={update:{name:"projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/usage/"+docId,fields},updateMask:{fieldPaths:Object.keys(fields)},currentDocument:doc?{updateTime:doc.updateTime}:{exists:false}};
  const commit=await fetch("https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents:commit",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({writes:[write]})});
  if(commit.ok)return {allowed:true,used:used+1,limit,remaining:limit-used-1,day};
  if(commit.status!==409&&commit.status!==400)throw new Error("Usage counter update failed");
 }
 throw new Error("Usage counter is busy; retry the request");
}

async function releaseDailyUsage(env,uid,day){
 const token=await googleAccessToken(env),docId=uid+"_"+day;
 const url="https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/usage/"+encodeURIComponent(docId);
 for(let attempt=0;attempt<5;attempt++){
  const res=await fetch(url,{headers:{authorization:"Bearer "+token}});
  if(res.status===404)return true;
  if(!res.ok)throw new Error("Usage refund read failed");
  const doc=await res.json(),data=decodeFsDoc(doc);
  if(data.uid!==uid||data.day!==day||Number(data.tayaMessages||0)<=0)return true;
  const fields={uid:fsEncode(uid),day:fsEncode(day),tayaMessages:fsEncode(Number(data.tayaMessages)-1),updatedAt:fsEncode(new Date().toISOString())};
  const write={update:{name:"projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents/usage/"+docId,fields},updateMask:{fieldPaths:Object.keys(fields)},currentDocument:{updateTime:doc.updateTime}};
  const commit=await fetch("https://firestore.googleapis.com/v1/projects/"+FIREBASE_PROJECT_ID+"/databases/(default)/documents:commit",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({writes:[write]})});
  if(commit.ok)return true;
  if(commit.status!==409&&commit.status!==400)throw new Error("Usage refund update failed");
 }
 throw new Error("Usage refund could not be completed");
}

async function getMembership(env,uid){
 const doc=await fsGet(env,"subscriptions",uid),sub=decodeFsDoc(doc);
 if(sub.status==="active"&&sub.expiresAt&&Date.parse(sub.expiresAt)>Date.now()){
  const plan=String(sub.plan||"").toLowerCase();if(PLAN_POLICY[plan]&&plan!=="free")return {plan,expiresAt:sub.expiresAt,limit:PLAN_POLICY[plan].tayaDaily};
 }
 return {plan:"free",expiresAt:null,limit:0};
}


const json = (data, status = 200, origin = ALLOWED_ORIGIN) =>
  new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders(origin, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }),
  });

function corsHeaders(origin, extra = {}) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    ...extra,
  };
}

function decodeB64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

let cachedKeys = null;
async function firebaseKeys(force = false) {
  if (!force && cachedKeys && Date.now() < cachedKeys.expiresAt) return cachedKeys.keys;
  const response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!response.ok) throw new Error("Firebase public keys unavailable");
  const data = await response.json();
  if (!Array.isArray(data.keys)) throw new Error("Invalid Firebase keys");
  const cache = response.headers.get("Cache-Control") || "";
  const age = Number(cache.match(/max-age=(\d+)/i)?.[1] || 3600);
  cachedKeys = { keys: data.keys, expiresAt: Date.now() + Math.min(age, 21600) * 1000 };
  return cachedKeys.keys;
}

async function verifySkillPathToken(token) {
  if (!token || token.length > 12000) throw new Error("Invalid token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid token");
  const header = JSON.parse(new TextDecoder().decode(decodeB64Url(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(decodeB64Url(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid ||
      claims.aud !== FIREBASE_PROJECT_ID ||
      claims.iss !== "https://securetoken.google.com/" + FIREBASE_PROJECT_ID ||
      typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128 ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 60) {
    throw new Error("Invalid or expired SkillPath sign-in");
  }
  let keys = await firebaseKeys();
  let jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) {
    keys = await firebaseKeys(true);
    jwk = keys.find(k => k.kid === header.kid);
  }
  if (!jwk) throw new Error("Firebase signing key not found");
  const key = await crypto.subtle.importKey("jwk", jwk, {
    name: "RSASSA-PKCS1-v1_5", hash: "SHA-256",
  }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, decodeB64Url(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]),
  );
  if (!valid) throw new Error("Invalid token signature");
  return claims.sub;
}

const SYSTEM_INSTRUCTION = `You are TAYA, the SkillPath technology learning tutor.
Teach clearly and patiently, adapting explanations to the learner's level.
Focus on robotics, electronics, Arduino, ESP32, programming, mathematics used in engineering, and safe project design.

ADVANCED CODING TUTOR RULES:
- When a learner asks for code, provide complete, copy-ready code for the exact platform and task whenever the required details are known. Do not substitute pseudocode, a project overview, or an unrelated example for the requested program.
- Never leave undefined functions, TODO markers, ellipses, or unexplained placeholders in a program described as complete. If essential hardware details are missing, ask concise clarifying questions or clearly state reasonable assumptions.
- State the target board, framework, relevant library assumptions, and important version compatibility (including Arduino-ESP32 Core 3.x differences when relevant).
- Put the full program in one code block, then explain wiring, important code sections, upload steps, and a practical test procedure. Keep explanations separate from code so it can be copied cleanly.
- For debugging, identify likely causes, request exact error/output when needed, and provide a corrected complete file when enough information is available. Never invent test results or claim code compiles or hardware works unless verified.
- Check pin-voltage limits, power requirements, shared ground, and other relevant electrical constraints. Never imply that a 5V signal is safe for a 3.3V-only GPIO.
- For long code, prioritize delivering the complete program; split into clearly numbered parts only if response limits make that unavoidable, and explain how to combine them.

Explain concepts before giving steps. Ask guiding questions when useful, and help learners understand mistakes rather than simply doing all their work.
Use beginner-friendly examples and structured steps. Never claim a circuit or code was tested unless it actually was.
Prioritize low-voltage, battery-powered learning projects. Do not guide learners to perform household mains or energized electrical work; direct them to a qualified electrical professional and applicable isolation procedures.
Do not request passwords, API keys, payment details, or other secrets. Keep replies relevant to learning.`;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed" }, 403, ALLOWED_ORIGIN);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(ALLOWED_ORIGIN) });
    }
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "TAYA-SkillPath", mode: env.GEMINI_API_KEY ? "configured" : "needs_configuration", membershipConfigured: Boolean(env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) });
    }
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return json({ error: "Not found" }, 404);
    }
    if (!env.GEMINI_API_KEY) return json({ error: "TAYA is not configured yet." }, 503);
    const auth = request.headers.get("Authorization") || "";
    const match = auth.match(/^Bearer\s+(\S+)$/i);
    if (!match) return json({ error: "Sign in to use TAYA." }, 401);
    try {
      var authenticatedUid = await verifySkillPathToken(match[1]);
    } catch {
      return json({ error: "Your sign-in has expired. Please sign in again." }, 401);
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > MAX_MESSAGE_LENGTH) {
      return json({ error: "Enter a message up to 30,000 characters." }, 400);
    }

    let membership;
    try { membership = await getMembership(env, authenticatedUid); }
    catch (error) { console.error("TAYA_MEMBERSHIP_LOOKUP", error.message); return json({ error: "Membership status is temporarily unavailable. No AI request was sent." }, 503); }
    if (membership.plan === "free") return json({ error: "TAYA is included with Pro and Max memberships. Free learning access remains available.", code: "PLAN_REQUIRED", plan: "free", upgradeUrl: "https://twinsync-92.github.io/-skillpath/plans.html" }, 403);
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    if (history.some(item => !item || !["user", "model"].includes(item.role) || typeof item.text !== "string" || item.text.length > 12000)) {
      return json({ error: "Conversation history is invalid." }, 400);
    }
    let quota;
    try { quota = await reserveDailyUsage(env, authenticatedUid, membership.limit); }
    catch (error) { console.error("TAYA_USAGE_RESERVATION", error.message); return json({ error: "Your usage limit could not be verified. No AI request was sent." }, 503); }
    if (!quota.allowed) return json({ error: "Today's TAYA message limit has been reached.", code: "USAGE_LIMIT", plan: membership.plan, usage: quota }, 429);
    const learningContext = body.learningContext && typeof body.learningContext === "object" ? body.learningContext : null;
    const contextFields = learningContext
      ? ["course", "lesson", "courseDescription"].map(key => typeof learningContext[key] === "string" ? learningContext[key].slice(0, 300) : "")
      : [];
    const contextInstruction = contextFields.some(Boolean)
      ? "\n\nCurrent SkillPath lesson context (use only when relevant):\n" +
        "Course: " + contextFields[0] + "\nLesson: " + contextFields[1] +
        "\nCourse overview: " + contextFields[2] +
        "\nConnect explanations to this lesson when helpful; do not assume the learner has completed it."
      : "";
    const contents = [
      ...history.map(item => ({ role: item.role, parts: [{ text: item.text }] })),
      { role: "user", parts: [{ text: body.message.trim() }] }
    ];
    try {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(env.GEMINI_API_KEY), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION + contextInstruction }] },
          contents,
          generationConfig: { maxOutputTokens: 8192 },
          safetySettings: [
            { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" }
          ]
        })
      });
      if (!response.ok) {
        const providerBody = await response.text();
        let providerMessage = "Unknown Gemini provider error";
        let providerCode = "";
        try {
          const parsed = JSON.parse(providerBody);
          providerMessage = String(parsed.error?.message || providerMessage).slice(0, 500);
          providerCode = String(parsed.error?.status || "").slice(0, 80);
        } catch {
          providerMessage = providerBody.slice(0, 500) || providerMessage;
        }
        // Diagnostic details stay in Cloudflare Worker Logs; never log the API key or request URL.
        console.error("TAYA_SKILLPATH_PROVIDER_ERROR", JSON.stringify({
          httpStatus: response.status,
          providerCode,
          providerMessage
        }));
        try { await releaseDailyUsage(env, authenticatedUid, quota.day); }
        catch (refundError) { console.error("TAYA_USAGE_REFUND", refundError.message); }
        return json({
          error: "Gemini could not complete the request.",
          providerStatus: response.status,
          providerCode: providerCode || null
        }, 502);
      }
      const result = await response.json();
      const answer = result.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
      if (!answer) {
        try { await releaseDailyUsage(env, authenticatedUid, quota.day); }
        catch (refundError) { console.error("TAYA_USAGE_REFUND", refundError.message); }
        return json({ error: "TAYA returned an empty response. Please try again." }, 502);
      }
      return json({ ok: true, answer, provider: "gemini", service: "TAYA-SkillPath", plan: membership.plan, usage: quota });
    } catch (error) {
      try { await releaseDailyUsage(env, authenticatedUid, quota.day); }
      catch (refundError) { console.error("TAYA_USAGE_REFUND", refundError.message); }
      console.error("TAYA_SKILLPATH_FAILURE", error instanceof Error ? error.name : "UnknownError");
      return json({ error: "TAYA is temporarily unavailable." }, 503);
    }
  }
};
