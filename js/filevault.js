/* ==========================================================
   VaultQ by IntelX
   js/filevault.js

   File Vault: upload (encrypt -> Storage), download
   (fetch -> decrypt -> save to disk), delete, list, search.

   Mirrors the pattern used by js/vault.js for passwords:
   this module owns all Supabase calls, the UI file
   (app.js-equivalent below) only calls these functions.
========================================================== */

const fs = require("fs");
const path = require("path");
const nodeCrypto = require("crypto");
const { ipcRenderer } = require("electron");
const supabase = require("./supabase");
const { encryptBinary, decryptBinary } = require("./crypto");

const BUCKET = "vault-files";
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB cap, per product decision

/**
 * List all files for a user (metadata only, not the file content).
 * Returns [{ id, file_name, file_extension, file_size, storage_path, created_at }]
 */
async function listFiles(userId) {

    const { data, error } = await supabase
        .from("files")
        .select("id, file_name, file_extension, file_size, storage_path, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

    if (error) {
        throw error;
    }

    return data;

}

/**
 * Upload a file: reads it from disk, encrypts it, uploads the
 * encrypted blob to Storage under the user's folder, and records
 * metadata in the `files` table.
 *
 * @param {string} userId
 * @param {string} localFilePath - absolute path to the file on disk
 *                                 (from the Electron file picker)
 */
async function uploadFile(userId, localFilePath) {

    const stats = fs.statSync(localFilePath);

    if (stats.size > MAX_FILE_SIZE_BYTES) {
        throw new Error(
            `File is too large. VaultQ supports files up to ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB.`
        );
    }

    const fileName = path.basename(localFilePath);
    const fileExtension = path.extname(fileName).replace(".", "").toLowerCase() || "unknown";

    const rawBuffer = fs.readFileSync(localFilePath);
    const encryptedBytes = await encryptBinary(rawBuffer.buffer.slice(
        rawBuffer.byteOffset,
        rawBuffer.byteOffset + rawBuffer.byteLength
    ), userId);

    // Storage path convention: <user_id>/<uuid>-<original filename>
    // The user_id folder prefix is what the RLS storage policy checks against.
    const uniquePrefix = nodeCrypto.randomUUID();
    const storagePath = `${userId}/${uniquePrefix}-${fileName}`;

    const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, encryptedBytes, {
            contentType: "application/octet-stream", // always opaque — it's encrypted
            upsert: false
        });

    if (uploadError) {
        throw uploadError;
    }

    const { data, error: insertError } = await supabase
        .from("files")
        .insert([{
            user_id: userId,
            file_name: fileName,
            file_extension: fileExtension,
            file_size: stats.size,
            storage_path: storagePath,
            encrypted: true
        }])
        .select("id")
        .single();

    if (insertError) {
        // Metadata insert failed after upload succeeded — clean up the
        // orphaned Storage object so it doesn't sit there untracked.
        await supabase.storage.from(BUCKET).remove([storagePath]);
        throw insertError;
    }

    return data.id;

}

/**
 * Download a file: fetches the encrypted blob from Storage,
 * decrypts it, and writes it to the given destination path on disk.
 *
 * @param {string} userId
 * @param {object} fileRecord - a row from listFiles() (needs storage_path, file_name)
 * @param {string} destinationPath - absolute path to save the decrypted file to
 */
async function downloadFile(userId, fileRecord, destinationPath) {

    const { data, error } = await supabase.storage
        .from(BUCKET)
        .download(fileRecord.storage_path);

    if (error) {
        throw error;
    }

    const encryptedArrayBuffer = await data.arrayBuffer();
    const decryptedArrayBuffer = await decryptBinary(encryptedArrayBuffer, userId);

    fs.writeFileSync(destinationPath, Buffer.from(decryptedArrayBuffer));

}

/**
 * Fetch and decrypt a file into memory (for previewing images/PDFs/text
 * inline instead of writing to disk first).
 * Returns a decrypted ArrayBuffer.
 */
async function fetchFileForPreview(userId, fileRecord) {

    const { data, error } = await supabase.storage
        .from(BUCKET)
        .download(fileRecord.storage_path);

    if (error) {
        throw error;
    }

    const encryptedArrayBuffer = await data.arrayBuffer();
    return decryptBinary(encryptedArrayBuffer, userId);

}

/**
 * Delete a file: removes the Storage object and its metadata row.
 */
async function deleteFile(userId, fileRecord) {

    const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .remove([fileRecord.storage_path]);

    if (storageError) {
        throw storageError;
    }

    const { error: dbError } = await supabase
        .from("files")
        .delete()
        .eq("id", fileRecord.id)
        .eq("user_id", userId);

    if (dbError) {
        throw dbError;
    }

}

/**
 * Rename a file (metadata only — the underlying Storage path stays
 * the same, only file_name in the DB row changes).
 */
async function renameFile(userId, fileId, newFileName) {

    const newExtension = path.extname(newFileName).replace(".", "").toLowerCase() || "unknown";

    const { error } = await supabase
        .from("files")
        .update({ file_name: newFileName, file_extension: newExtension })
        .eq("id", fileId)
        .eq("user_id", userId);

    if (error) {
        throw error;
    }

}

/**
 * Delete ALL files for a user (Danger Zone action in Settings).
 */
async function deleteAllFiles(userId) {

    const files = await listFiles(userId);

    if (files.length === 0) {
        return 0;
    }

    const paths = files.map(f => f.storage_path);

    const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .remove(paths);

    if (storageError) {
        throw storageError;
    }

    const { error: dbError } = await supabase
        .from("files")
        .delete()
        .eq("user_id", userId);

    if (dbError) {
        throw dbError;
    }

    return files.length;

}

module.exports = {
    listFiles,
    uploadFile,
    downloadFile,
    fetchFileForPreview,
    deleteFile,
    renameFile,
    deleteAllFiles,
    pickFileToUpload,
    pickSaveLocation,
    MAX_FILE_SIZE_BYTES
};

/**
 * Opens the native "choose a file" dialog (main process) and returns
 * the picked absolute path, or null if the user cancelled.
 */
async function pickFileToUpload() {
    return ipcRenderer.invoke("filevault:open-file-dialog");
}

/**
 * Opens the native "save as" dialog (main process) pre-filled with
 * suggestedName, returns the chosen absolute path, or null if cancelled.
 */
async function pickSaveLocation(suggestedName) {
    return ipcRenderer.invoke("filevault:save-file-dialog", suggestedName);
}
