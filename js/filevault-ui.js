/* ==========================================================
   VaultQ by IntelX
   js/filevault-ui.js

   DOM wiring for the File Vault page. All actual Supabase/
   crypto work lives in js/filevault.js — this file only
   handles rendering and button clicks, same split as
   app.js / js/vault.js for passwords.
========================================================== */

const filevaultSupabase = require("./js/supabase");
const {
    listFiles,
    uploadFile,
    downloadFile,
    fetchFileForPreview,
    deleteFile,
    renameFile,
    pickFileToUpload,
    pickSaveLocation,
    MAX_FILE_SIZE_BYTES
} = require("./js/filevault");

window.filevaultPickFile = pickFileToUpload;
window.filevaultPickSaveLocation = pickSaveLocation;

/* ==========================
      ELEMENTS
========================== */

const uploadFileBtn = document.getElementById("uploadFileBtn");
const uploadProgress = document.getElementById("uploadProgress");
const searchFiles = document.getElementById("searchFiles");
const fileList = document.getElementById("fileList");

const filePreviewModal = document.getElementById("filePreviewModal");
const closePreviewModal = document.getElementById("closePreviewModal");
const previewFileName = document.getElementById("previewFileName");
const previewBody = document.getElementById("previewBody");

/* ==========================
      STATE
      (declared first, before anything else touches it)
========================== */

let files = [];
let currentFileVaultUserId = null;

/* ==========================
      FORMAT HELPERS
========================== */

function formatFileSize(bytes) {

    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

}

function formatDate(isoString) {

    return new Date(isoString).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
    });

}

function iconForExtension(ext) {

    const map = {
        pdf: "fa-file-pdf",
        doc: "fa-file-word",
        docx: "fa-file-word",
        xls: "fa-file-excel",
        xlsx: "fa-file-excel",
        ppt: "fa-file-powerpoint",
        pptx: "fa-file-powerpoint",
        jpg: "fa-file-image",
        jpeg: "fa-file-image",
        png: "fa-file-image",
        gif: "fa-file-image",
        zip: "fa-file-zipper",
        txt: "fa-file-lines",
        mp4: "fa-file-video",
        mov: "fa-file-video"
    };

    return map[ext] || "fa-file";

}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}

/* ==========================
      RENDER FILE LIST
========================== */

function renderFiles(filterText = "") {

    fileList.innerHTML = "";

    const search = filterText.toLowerCase();

    const filtered = files.filter(f =>
        !search || f.file_name.toLowerCase().includes(search)
    );

    if (filtered.length === 0) {

        fileList.innerHTML = `
            <div class="coming-soon">
                <i class="fas fa-folder-open"></i>
                <h2>No Files Yet</h2>
                <p>Upload your first file to get started.</p>
            </div>
        `;
        return;

    }

    filtered.forEach(file => {

        const card = document.createElement("div");
        card.className = "file-card";

        card.innerHTML = `
            <div class="file-card-info">
                <div class="file-card-icon">
                    <i class="fas ${iconForExtension(file.file_extension)}"></i>
                </div>
                <div class="file-card-details">
                    <h3>${escapeHtml(file.file_name)}</h3>
                    <p>${formatFileSize(file.file_size)} · Uploaded ${formatDate(file.created_at)}</p>
                </div>
            </div>
            <div class="file-card-actions">
                <button class="file-preview-btn" data-id="${file.id}">
                    <i class="fas fa-eye"></i> Preview
                </button>
                <button class="file-download-btn" data-id="${file.id}">
                    <i class="fas fa-download"></i> Download
                </button>
                <button class="file-rename-btn" data-id="${file.id}">
                    <i class="fas fa-pen"></i> Rename
                </button>
                <button class="file-delete-btn" data-id="${file.id}">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </div>
        `;

        fileList.appendChild(card);

    });

}

/* ==========================
      LOAD FILES
========================== */

async function initializeFileVault(userId) {

    currentFileVaultUserId = userId;

    try {

        files = await listFiles(userId);
        renderFiles();

    } catch (err) {

        console.error(err);
        fileList.innerHTML = `<p class="settings-message error">Failed to load files.</p>`;

    }

}

// Called from app.js once the session/user is confirmed, same pattern
// as window.renderSettingsAccountInfo.
window.initializeFileVault = initializeFileVault;

/* ==========================
      UPLOAD
========================== */

uploadFileBtn.addEventListener("click", async () => {

    if (!currentFileVaultUserId) {
        uploadProgress.textContent = "You must be logged in to upload files.";
        uploadProgress.className = "settings-message error";
        return;
    }

    const filePath = await window.filevaultPickFile();

    if (!filePath) return; // user cancelled

    uploadFileBtn.disabled = true;
    uploadProgress.textContent = "Encrypting and uploading...";
    uploadProgress.className = "settings-message";

    try {

        await uploadFile(currentFileVaultUserId, filePath);

        uploadProgress.textContent = "File uploaded successfully.";
        uploadProgress.className = "settings-message success";

        files = await listFiles(currentFileVaultUserId);
        renderFiles(searchFiles.value);

    } catch (err) {

        console.error(err);
        uploadProgress.textContent = err.message || "Upload failed.";
        uploadProgress.className = "settings-message error";

    } finally {

        uploadFileBtn.disabled = false;

    }

});

/* ==========================
      SEARCH
========================== */

searchFiles.addEventListener("input", () => {
    renderFiles(searchFiles.value);
});

/* ==========================
      CARD ACTIONS (event delegation)
========================== */

fileList.addEventListener("click", async (e) => {

    const btn = e.target.closest("button[data-id]");
    if (!btn) return;

    const id = btn.dataset.id;
    const fileRecord = files.find(f => f.id === id);
    if (!fileRecord) return;

    if (btn.classList.contains("file-preview-btn")) {
        await openPreview(fileRecord);
    } else if (btn.classList.contains("file-download-btn")) {
        await handleDownload(fileRecord);
    } else if (btn.classList.contains("file-rename-btn")) {
        await handleRename(fileRecord);
    } else if (btn.classList.contains("file-delete-btn")) {
        await handleDelete(fileRecord);
    }

});

/* ==========================
      DOWNLOAD
========================== */

async function handleDownload(fileRecord) {

    const savePath = await window.filevaultPickSaveLocation(fileRecord.file_name);
    if (!savePath) return; // user cancelled

    try {

        await downloadFile(currentFileVaultUserId, fileRecord, savePath);
        alert("File downloaded successfully.");

    } catch (err) {

        console.error(err);
        alert(err.message || "Download failed.");

    }

}

/* ==========================
      RENAME
========================== */

async function handleRename(fileRecord) {

    const newName = prompt("Rename file:", fileRecord.file_name);
    if (!newName || newName === fileRecord.file_name) return;

    try {

        await renameFile(currentFileVaultUserId, fileRecord.id, newName);
        files = await listFiles(currentFileVaultUserId);
        renderFiles(searchFiles.value);

    } catch (err) {

        console.error(err);
        alert(err.message || "Rename failed.");

    }

}

/* ==========================
      DELETE
========================== */

async function handleDelete(fileRecord) {

    const confirmed = confirm(`Delete "${fileRecord.file_name}"? This cannot be undone.`);
    if (!confirmed) return;

    try {

        await deleteFile(currentFileVaultUserId, fileRecord);
        files = files.filter(f => f.id !== fileRecord.id);
        renderFiles(searchFiles.value);

    } catch (err) {

        console.error(err);
        alert(err.message || "Delete failed.");

    }

}

/* ==========================
      PREVIEW
========================== */

const PREVIEWABLE_IMAGE_EXT = ["jpg", "jpeg", "png", "gif", "webp"];
const PREVIEWABLE_TEXT_EXT = ["txt", "md", "json", "csv", "log"];

async function openPreview(fileRecord) {

    previewFileName.textContent = fileRecord.file_name;
    previewBody.innerHTML = `<p class="preview-unsupported">Loading preview...</p>`;
    filePreviewModal.classList.remove("hidden");

    try {

        const decryptedBuffer = await fetchFileForPreview(currentFileVaultUserId, fileRecord);
        const ext = fileRecord.file_extension;

        if (PREVIEWABLE_IMAGE_EXT.includes(ext)) {

            const blob = new Blob([decryptedBuffer], { type: `image/${ext === "jpg" ? "jpeg" : ext}` });
            const url = URL.createObjectURL(blob);
            previewBody.innerHTML = `<img src="${url}" alt="${escapeHtml(fileRecord.file_name)}">`;

        } else if (ext === "pdf") {

            const blob = new Blob([decryptedBuffer], { type: "application/pdf" });
            const url = URL.createObjectURL(blob);
            previewBody.innerHTML = `<iframe src="${url}"></iframe>`;

        } else if (PREVIEWABLE_TEXT_EXT.includes(ext)) {

            const text = new TextDecoder().decode(decryptedBuffer);
            previewBody.innerHTML = `<pre>${escapeHtml(text)}</pre>`;

        } else {

            previewBody.innerHTML = `
                <div class="preview-unsupported">
                    <i class="fas fa-file" style="font-size:40px; margin-bottom:16px;"></i>
                    <p>Preview isn't supported for .${escapeHtml(ext)} files yet.</p>
                    <p>Download the file to view it.</p>
                </div>
            `;

        }

    } catch (err) {

        console.error(err);
        previewBody.innerHTML = `<p class="preview-unsupported">Failed to load preview.</p>`;

    }

}

closePreviewModal.addEventListener("click", () => {
    filePreviewModal.classList.add("hidden");
    previewBody.innerHTML = ""; // release any object URLs / large content
});

filePreviewModal.addEventListener("click", (e) => {
    if (e.target === filePreviewModal) {
        filePreviewModal.classList.add("hidden");
        previewBody.innerHTML = "";
    }
});

// Fired by settings.js after "Delete All Files" succeeds.
window.addEventListener("vaultq:files-wiped", () => {
    files = [];
    renderFiles(searchFiles.value);
});
