const encoder = new TextEncoder();

function concatBytes(...parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function hkdf(material, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info },
    key,
    length * 8
  );
  return new Uint8Array(derived);
}

async function createVapidToken(endpoint, env, nowSeconds) {
  const publicBytes = base64UrlDecode(env.VAPID_PUBLIC_KEY);
  const privateBytes = base64UrlDecode(env.VAPID_PRIVATE_KEY);
  if (publicBytes.length !== 65 || publicBytes[0] !== 4 || privateBytes.length !== 32) {
    throw new Error("INVALID_VAPID_KEYS");
  }
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(publicBytes.slice(1, 33)),
    y: base64UrlEncode(publicBytes.slice(33, 65)),
    d: base64UrlEncode(privateBytes),
    ext: true,
    key_ops: ["sign"]
  };
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64UrlEncode(encoder.encode(JSON.stringify({
    aud: endpoint.origin,
    exp: nowSeconds + 12 * 60 * 60,
    sub: env.VAPID_SUBJECT
  })));
  const unsigned = header + "." + claims;
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    encoder.encode(unsigned)
  ));
  return unsigned + "." + base64UrlEncode(signature);
}

export async function buildWebPushRequest(subscription, payload, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error("INVALID_PUSH_SUBSCRIPTION");
  }
  if (!env?.VAPID_PUBLIC_KEY || !env?.VAPID_PRIVATE_KEY || !env?.VAPID_SUBJECT) {
    throw new Error("VAPID_NOT_CONFIGURED");
  }
  const endpoint = new URL(subscription.endpoint);
  if (endpoint.protocol !== "https:") throw new Error("PUSH_ENDPOINT_MUST_USE_HTTPS");

  const userPublic = base64UrlDecode(subscription.keys.p256dh);
  const authSecret = base64UrlDecode(subscription.keys.auth);
  if (userPublic.length !== 65 || userPublic[0] !== 4 || authSecret.length !== 16) {
    throw new Error("INVALID_PUSH_KEYS");
  }

  const serverKeys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const serverPublic = new Uint8Array(await crypto.subtle.exportKey("raw", serverKeys.publicKey));
  const userPublicKey = await crypto.subtle.importKey(
    "raw",
    userPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: userPublicKey },
    serverKeys.privateKey,
    256
  ));

  const keyInfo = concatBytes(
    encoder.encode("WebPush: info\0"),
    userPublic,
    serverPublic
  );
  const inputKeyMaterial = await hkdf(sharedSecret, authSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await hkdf(
    inputKeyMaterial,
    salt,
    encoder.encode("Content-Encoding: aes128gcm\0"),
    16
  );
  const nonce = await hkdf(
    inputKeyMaterial,
    salt,
    encoder.encode("Content-Encoding: nonce\0"),
    12
  );
  const plaintext = concatBytes(
    encoder.encode(JSON.stringify(payload)),
    new Uint8Array([2])
  );
  const aesKey = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 },
    aesKey,
    plaintext
  ));

  // RFC 8188 aes128gcm record header: salt, record size (4096), key-id length, key-id.
  const recordSize = new Uint8Array([0, 0, 16, 0]);
  const body = concatBytes(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, ciphertext);
  const token = await createVapidToken(endpoint, env, nowSeconds);
  return {
    url: endpoint.toString(),
    method: "POST",
    headers: {
      Authorization: "vapid t=" + token + ", k=" + env.VAPID_PUBLIC_KEY,
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "86400",
      Urgency: "normal"
    },
    body
  };
}

export async function sendWebPush(subscription, payload, env) {
  const request = await buildWebPushRequest(subscription, payload, env);
  return fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body
  });
}
