#!/usr/bin/env node
import { generateKeyPairSync } from "node:crypto";

const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const publicJwk = pair.publicKey.export({ format: "jwk" });
const privateJwk = pair.privateKey.export({ format: "jwk" });
const publicKey = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(publicJwk.x, "base64url"),
  Buffer.from(publicJwk.y, "base64url")
]).toString("base64url");
const privateKey = Buffer.from(privateJwk.d, "base64url").toString("base64url");

console.log("Generate a new VAPID key pair. Keep the private key secret.");
console.log("");
console.log("VITE_VAPID_PUBLIC_KEY=" + publicKey);
console.log("VAPID_PUBLIC_KEY=" + publicKey);
console.log("VAPID_PRIVATE_KEY=" + privateKey);
console.log("VAPID_SUBJECT=mailto:admin@example.com");
