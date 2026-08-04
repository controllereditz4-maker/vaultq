/* ==========================================================
   VaultQ by IntelX
   js/vault.js

   All Supabase reads/writes for the password vault go through
   here. app.js does:
       const { loadPasswords, savePassword, deletePassword } = require("./js/vault");
   (app.js is loaded via <script src="js/app.js"> so ITS requires
   resolve relative to index.html's folder — hence "./js/vault".
   This file, vault.js, is only ever require()'d by other files
   already sitting in js/, so its OWN requires below use no prefix.)

   Encryption is transparent: callers pass/receive plaintext,
   this module handles encrypt() on the way in and decrypt() on
   the way out.
========================================================== */

const supabase = require("./supabase");
const { encrypt, decrypt } = require("./crypto");

/**
 * Load all passwords for a user, decrypted and ready to render.
 * Returns [{ id, website, username, password }]
 */
async function loadPasswords(userId) {

    const { data, error } = await supabase
        .from("passwords")
        .select("id, website, username, password")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

    if (error) {
        throw error;
    }

    const decrypted = [];

    for (const row of data) {

        let plainPassword;

        try {
            plainPassword = await decrypt(row.password, userId);
        } catch (err) {
            // Entries saved before encryption was added will fail to
            // decrypt (they're plaintext, not ciphertext). Fall back to
            // showing them as-is instead of crashing the whole list.
            console.warn(`Could not decrypt entry ${row.id}, showing raw value.`, err);
            plainPassword = row.password;
        }

        decrypted.push({
            id: row.id,
            website: row.website,
            username: row.username,
            password: plainPassword
        });

    }

    return decrypted;

}

/**
 * Insert a new password entry. Encrypts before sending to Supabase.
 * Returns the inserted row's id.
 */
async function savePassword(userId, { website, username, password }) {

    const encryptedPassword = await encrypt(password, userId);

    const { data, error } = await supabase
        .from("passwords")
        .insert([{
            user_id: userId,
            website,
            username,
            password: encryptedPassword
        }])
        .select("id")
        .single();

    if (error) {
        throw error;
    }

    return data.id;

}

/**
 * Update an existing password entry by id. Encrypts before sending.
 */
async function updatePassword(userId, id, { website, username, password }) {

    const encryptedPassword = await encrypt(password, userId);

    const { error } = await supabase
        .from("passwords")
        .update({ website, username, password: encryptedPassword })
        .eq("id", id)
        .eq("user_id", userId); // belt-and-suspenders alongside RLS

    if (error) {
        throw error;
    }

}

/**
 * Delete a password entry by id.
 */
async function deletePassword(userId, id) {

    const { error } = await supabase
        .from("passwords")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);

    if (error) {
        throw error;
    }

}

module.exports = {
    loadPasswords,
    savePassword,
    updatePassword,
    deletePassword
};
