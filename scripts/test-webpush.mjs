import assert from "node:assert/strict";
import { webcrypto, generateKeyPairSync, randomBytes } from "node:crypto";

globalThis.crypto = webcrypto;
const { buildWebPushRequest } = await import("../worker/src/webpush.js");
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(value) {
  return new Uint8Array(Buffer.from(value, "base64url"));
}

function concat(...parts) {
  return Buffer.concat(parts.map(part => Buffer.from(part)));
}

async function hkdf(material, salt, info, length) {
  const key = await webcrypto.subtle.importKey("raw", material, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await webcrypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8
  ));
}

const vapidPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const vapidPrivate = vapidPair.privateKey.export({ format: "jwk" });
const vapidPublic = vapidPair.publicKey.export({ format: "jwk" });
const publicKeyBytes = concat(Buffer.from([4]), Buffer.from(vapidPublic.x, "base64url"), Buffer.from(vapidPublic.y, "base64url"));
const privateKeyBytes = Buffer.from(vapidPrivate.d, "base64url");

const clientPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const clientPrivateJwk = clientPair.privateKey.export({ format: "jwk" });
const clientPublicJwk = clientPair.publicKey.export({ format: "jwk" });
const clientPublicBytes = concat(Buffer.from([4]), Buffer.from(clientPublicJwk.x, "base64url"), Buffer.from(clientPublicJwk.y, "base64url"));
const authSecret = randomBytes(16);

const env = {
  VAPID_PUBLIC_KEY: toBase64Url(publicKeyBytes),
  VAPID_PRIVATE_KEY: toBase64Url(privateKeyBytes),
  VAPID_SUBJECT: "mailto:test@example.test"
};
const payload = { title: "Secret Santa test", body: "Web Push encryption test", url: "/", tag: "test" };
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test-subscription",
  keys: {
    p256dh: toBase64Url(clientPublicBytes),
    auth: toBase64Url(authSecret)
  }
};

const now = 1_800_000_000;
const request = await buildWebPushRequest(subscription, payload, env, now);
assert.equal(request.method, "POST");
assert.equal(request.headers["Content-Encoding"], "aes128gcm");
assert.equal(request.headers.TTL, "86400");
assert.equal(request.body[20], 65);
assert.equal(Buffer.from(request.body.slice(16, 20)).readUInt32BE(0), 4096);

const authorization = request.headers.Authorization;
const match = authorization.match(/^vapid t=([^,]+), k=(.+)$/);
assert.ok(match, "VAPID authorization header should be present");
assert.equal(match[2], env.VAPID_PUBLIC_KEY);
const jwtParts = match[1].split(".");
assert.equal(jwtParts.length, 3);
const claims = JSON.parse(decoder.decode(fromBase64Url(jwtParts[1])));
assert.equal(claims.aud, "https://fcm.googleapis.com");
assert.equal(claims.exp, now + 12 * 60 * 60);
assert.equal(claims.sub, env.VAPID_SUBJECT);
const verifyKey = await webcrypto.subtle.importKey(
  "jwk",
  { kty: "EC", crv: "P-256", x: vapidPublic.x, y: vapidPublic.y, ext: true },
  { name: "ECDSA", namedCurve: "P-256" },
  false,
  ["verify"]
);
const validSignature = await webcrypto.subtle.verify(
  { name: "ECDSA", hash: "SHA-256" },
  verifyKey,
  fromBase64Url(jwtParts[2]),
  encoder.encode(jwtParts[0] + "." + jwtParts[1])
);
assert.equal(validSignature, true, "VAPID ES256 signature should verify");

const salt = request.body.slice(0, 16);
const keyLength = request.body[20];
const serverPublicBytes = request.body.slice(21, 21 + keyLength);
const ciphertext = request.body.slice(21 + keyLength);
const clientPrivateKey = await webcrypto.subtle.importKey(
  "jwk",
  { ...clientPrivateJwk, ext: true, key_ops: ["deriveBits"] },
  { name: "ECDH", namedCurve: "P-256" },
  false,
  ["deriveBits"]
);
const serverPublicKey = await webcrypto.subtle.importKey(
  "raw",
  serverPublicBytes,
  { name: "ECDH", namedCurve: "P-256" },
  false,
  []
);
const sharedSecret = new Uint8Array(await webcrypto.subtle.deriveBits(
  { name: "ECDH", public: serverPublicKey }, clientPrivateKey, 256
));
const keyInfo = concat(
  encoder.encode("WebPush: info\0"),
  clientPublicBytes,
  serverPublicBytes
);
const ikm = await hkdf(sharedSecret, authSecret, keyInfo, 32);
const contentKey = await hkdf(ikm, salt, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
const nonce = await hkdf(ikm, salt, encoder.encode("Content-Encoding: nonce\0"), 12);
const aesKey = await webcrypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["decrypt"]);
const plaintext = new Uint8Array(await webcrypto.subtle.decrypt(
  { name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, ciphertext
));
assert.equal(plaintext.at(-1), 2, "aes128gcm record delimiter should be present");
assert.deepEqual(JSON.parse(decoder.decode(plaintext.slice(0, -1))), payload);

console.log("Web Push passed: VAPID signature and aes128gcm payload round-trip verified.");
