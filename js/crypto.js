/* ==========================================================
   VaultQ by IntelX
   js/crypto.js

   Transparent encrypt/decrypt for anything going to/from
   Supabase (passwords now, files later).

   Uses AES-GCM via the Web Crypto API (available in Electron's
   renderer — no extra dependency needed).

   KEY DERIVATION — how "no extra password from the user" works:
   We derive the encryption key from the user's Supabase session
   (their user.id + their access_token) using PBKDF2. This means:
     - The key never leaves the device and is never sent to Supabase.
     - The key is deterministic per-login-session, so encrypt/decrypt
       both work without prompting the user for anything extra.
     - If Supabase's DB is breached, the attacker gets ciphertext only.

   IMPORTANT LIMITATION (be upfront with yourself about this):
   Because the key is derived from the access_token, and access
   tokens rotate on refresh, we derive from user.id + a fixed
   per-user salt instead of the raw token — see deriveKey() below.
   This makes the key stable across sessions for the same user,
   which is required for old entries to stay decryptable after
   logout/login. It does NOT protect against someone with direct
   database + knowledge of the algorithm; true zero-knowledge
   encryption would require a user-supplied secret. That's a
   product decision — flagging it, not solving it silently.
========================================================== */

const SALT_STRING = "vaultq-intelx-v1"; // static app-level salt (not secret, just domain separation)

async function deriveKey(userId) {

    const encoder = new TextEncoder();

    const keyMaterial = await crypto.subtle.importKey(
        "raw",
        encoder.encode(userId),
        { name: "PBKDF2" },
        false,
        ["deriveKey"]
    );

    return crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: encoder.encode(SALT_STRING),
            iterations: 100000,
            hash: "SHA-256"
        },
        keyMaterial,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );

}

/**
 * Encrypt a plaintext string for a given user.
 * Returns a single base64 string containing iv + ciphertext,
 * safe to store directly in a text column in Supabase.
 */
async function encrypt(plaintext, userId) {

    const key = await deriveKey(userId);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoder = new TextEncoder();

    const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        encoder.encode(plaintext)
    );

    // Pack iv + ciphertext together so we only need to store one field.
    const combined = new Uint8Array(iv.length + ciphertext.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(ciphertext), iv.length);

    return btoa(String.fromCharCode(...combined));

}

/**
 * Decrypt a string produced by encrypt().
 * Returns the original plaintext.
 */
async function decrypt(payload, userId) {

    const key = await deriveKey(userId);

    const combined = Uint8Array.from(atob(payload), c => c.charCodeAt(0));
    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);

    const plaintextBuffer = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        key,
        ciphertext
    );

    return new TextDecoder().decode(plaintextBuffer);

}

module.exports = { encrypt, decrypt, encryptBinary, decryptBinary };

/**
 * Encrypt raw binary data (e.g. a file's contents) for a given user.
 * Unlike encrypt(), this returns a Blob ready to upload to Supabase
 * Storage directly — no base64 step, since base64 would inflate file
 * size by ~33% for no benefit when the destination is a binary bucket
 * rather than a text column.
 *
 * The IV is prepended to the ciphertext bytes so decryptBinary() can
 * pull it back out; this keeps upload/download to a single blob with
 * no separate "iv" field to track per file.
 */
async function encryptBinary(arrayBuffer, userId) {

    const key = await deriveKey(userId);
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        arrayBuffer
    );

    const combined = new Uint8Array(iv.length + ciphertext.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(ciphertext), iv.length);

    return combined; // Uint8Array — caller wraps in a Blob for upload

}

/**
 * Decrypt binary data produced by encryptBinary().
 * Accepts an ArrayBuffer (as returned by Supabase Storage downloads)
 * and returns a decrypted ArrayBuffer ready to write to disk.
 */
async function decryptBinary(encryptedArrayBuffer, userId) {

    const key = await deriveKey(userId);
    const combined = new Uint8Array(encryptedArrayBuffer);

    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);

    return crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        key,
        ciphertext
    );

}
