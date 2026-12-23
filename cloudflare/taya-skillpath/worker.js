/**
 * TAYA-SkillPath — isolated SkillPath adaptation of the TAYA Worker.
 * This is a separate Worker source. It does not import, deploy, or modify Voltix.
 * Configure GEMINI_API_KEY as a Cloudflare secret before deployment.
 */
const FIREBASE_PROJECT_ID = "skillpath-b2a8c";
const ALLOWED_ORIGIN = "https://twinsync-92.github.io";
const MAX_MESSAGE_LENGTH = 30000;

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
      return json({ ok: true, service: "TAYA-SkillPath", mode: env.GEMINI_API_KEY ? "configured" : "needs_configuration" });
    }
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return json({ error: "Not found" }, 404);
    }
    if (!env.GEMINI_API_KEY) return json({ error: "TAYA is not configured yet." }, 503);
    const auth = request.headers.get("Authorization") || "";
    const match = auth.match(/^Bearer\s+(\S+)$/i);
    if (!match) return json({ error: "Sign in to use TAYA." }, 401);
    try {
      await verifySkillPathToken(match[1]);
    } catch {
      return json({ error: "Your sign-in has expired. Please sign in again." }, 401);
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > MAX_MESSAGE_LENGTH) {
      return json({ error: "Enter a message up to 30,000 characters." }, 400);
    }
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    if (history.some(item => !item || !["user", "model"].includes(item.role) || typeof item.text !== "string" || item.text.length > 12000)) {
      return json({ error: "Conversation history is invalid." }, 400);
    }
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
        return json({
          error: "Gemini could not complete the request.",
          providerStatus: response.status,
          providerCode: providerCode || null
        }, 502);
      }
      const result = await response.json();
      const answer = result.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
      if (!answer) return json({ error: "TAYA returned an empty response. Please try again." }, 502);
      return json({ ok: true, answer, provider: "gemini", service: "TAYA-SkillPath" });
    } catch (error) {
      console.error("TAYA_SKILLPATH_FAILURE", error instanceof Error ? error.name : "UnknownError");
      return json({ error: "TAYA is temporarily unavailable." }, 503);
    }
  }
};
