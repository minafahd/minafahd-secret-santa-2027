#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const DEFAULT_ADMIN_USERNAME = "superadmin";
const DEFAULT_ADMIN_PASSWORD = "admin12345678";
const ROOT = process.cwd();

function readEnvFile(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line && !line.startsWith("#") && line.includes("="))
      .map(line => {
        const index = line.indexOf("=");
        return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^["']|["']$/g, "")];
      })
  );
}

const env = {
  ...readEnvFile(resolve(ROOT, ".env.local")),
  ...readEnvFile(resolve(ROOT, ".env.production"))
};

function ask(rl, prompt, fallback = "") {
  return rl.question(fallback ? `${prompt} [${fallback}]: ` : `${prompt}: `).then(value => value.trim() || fallback);
}

async function main() {
  if (!existsSync(resolve(ROOT, "package.json"))) {
    throw new Error("Run this command from the project root folder.");
  }

  const apiBase = (env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  if (!apiBase || apiBase.includes("127.0.0.1") || apiBase.includes("localhost")) {
    throw new Error("Set VITE_API_BASE_URL in .env.production to the NEW Cloudflare Worker URL before bootstrapping.");
  }

  const rl = createInterface({ input, output });
  try {
    output.write("\nFirst Super Admin setup for a fresh installation\n");
    output.write("This creates the public default account only for a new, empty event. Do not run it against your existing production event.\n\n");
    output.write(`Default login: ${DEFAULT_ADMIN_USERNAME}\nDefault password: ${DEFAULT_ADMIN_PASSWORD}\n\n`);
    const setupKey = await ask(rl, "INITIAL_ADMIN_SETUP_KEY (the secret you created in Cloudflare)");
    const fullName = await ask(rl, "Admin full name");
    const phone = await ask(rl, "Egyptian mobile number");
    const birthDate = await ask(rl, "Birth date (YYYY-MM-DD)");
    const genderInput = (await ask(rl, "Gender: male or female", "male")).toLowerCase();
    const initialWishlist = await ask(rl, "Initial profile note", "حساب إدارة الحدث");
    const consent = (await ask(rl, "Confirm that you accept the event privacy/consent terms (yes/no)", "no")).toLowerCase();

    if (!setupKey || setupKey.length < 32) throw new Error("Setup key is missing or too short.");
    if (fullName.length < 2 || fullName.length > 100) throw new Error("Full name must contain 2-100 characters.");
    if (!/^\+?20?1[0125][0-9]{8}$|^01[0125][0-9]{8}$/.test(phone.replace(/[\s-]/g, ""))) throw new Error("Enter a valid Egyptian mobile number.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw new Error("Birth date must use YYYY-MM-DD.");
    if (!["male", "female"].includes(genderInput)) throw new Error("Gender must be male or female.");
    if (initialWishlist.length < 3 || initialWishlist.length > 2000) throw new Error("Profile note must contain 3-2000 characters.");
    if (consent !== "yes" && consent !== "y") throw new Error("Consent confirmation is required.");

    const response = await fetch(apiBase + "/auth/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Initial-Admin-Key": setupKey
      },
      body: JSON.stringify({
        username: DEFAULT_ADMIN_USERNAME,
        password: DEFAULT_ADMIN_PASSWORD,
        fullName,
        phone,
        birthDate,
        gender: genderInput,
        initialWishlist,
        consentAccepted: true
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      const message = result.message || result.error || "The Worker did not create the default account.";
      throw new Error(`Account creation failed (${response.status}): ${message}`);
    }

    if (result.sessionToken) {
      await fetch(apiBase + "/auth/logout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + result.sessionToken
        },
        body: "{}"
      }).catch(() => {});
    }

    output.write("\nFirebase Authentication account and initial profile created.\n");
    output.write("Next, promote it to Super Admin in your NEW D1 database.\n\n");
    const promotion = spawnSync("bash", ["scripts/bootstrap-super-admin.sh"], { cwd: ROOT, stdio: "inherit" });
    if (promotion.error) {
      output.write("\nThe account exists, but the D1 role step did not run. From Cloud Shell, run: bash scripts/bootstrap-super-admin.sh\n");
      throw promotion.error;
    }
    if (promotion.status !== 0) {
      output.write("\nThe account exists, but the D1 role step needs attention. You can retry: bash scripts/bootstrap-super-admin.sh\n");
      process.exitCode = promotion.status || 1;
      return;
    }

    output.write("\nDefault Super Admin is ready.\n");
    output.write(`Username: ${DEFAULT_ADMIN_USERNAME}\nPassword: ${DEFAULT_ADMIN_PASSWORD}\n`);
    output.write("Change this public default password before sharing the new site with participants.\n");
  } finally {
    rl.close();
  }
}

main().catch(error => {
  process.stderr.write("\nSetup failed: " + (error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
});
