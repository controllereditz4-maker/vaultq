/* ==========================================================
   VaultQ by IntelX
   app.js

   Fixed from the original:
   - Passwords are now keyed by their real Supabase row `id`,
     not array index. Array index breaks the moment you filter/
     search/sort, and silently mismatches edit/delete targets.
   - Edit and Delete now actually hit Supabase via vault.js,
     instead of only mutating the local array (the old
     behavior meant a restart would resurrect "deleted" rows
     and edits never persisted).
   - Encryption is handled transparently inside vault.js.
========================================================== */

const appSupabase = require("./js/supabase");
const {
    loadPasswords,
    savePassword: savePasswordToCloud,
    updatePassword: updatePasswordInCloud,
    deletePassword: deletePasswordFromCloud
} = require("./js/vault");

console.log("VaultQ Ready");

/* ==========================
      NAVIGATION
========================== */

const menuItems = document.querySelectorAll(".menu-item");
const pages = document.querySelectorAll(".page");

function showPage(pageId) {

    pages.forEach(page => page.classList.add("hidden"));
    document.getElementById(pageId).classList.remove("hidden");

    menuItems.forEach(item => {
        item.classList.toggle("active", item.dataset.page === pageId);
    });

}

menuItems.forEach(item => {
    item.addEventListener("click", () => showPage(item.dataset.page));
});

/* ==========================
      ELEMENTS
========================== */

const website = document.getElementById("website");
const username = document.getElementById("username");
const password = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const savePasswordBtn = document.getElementById("savePassword");
const passwordList = document.getElementById("passwordList");
const passwordCount = document.getElementById("passwordCount");
const securityScore = document.getElementById("securityScore");
const searchPassword = document.getElementById("searchPassword");

/* ==========================
      STATE
========================== */

let passwords = [];   // [{ id, website, username, password }] — mirrors Supabase, keyed by real id
let editingId = null; // set when the user is editing an existing entry instead of creating a new one
let currentUserId = null;

/* ==========================
      SHOW / HIDE PASSWORD
========================== */

togglePassword.addEventListener("click", () => {

    const showing = password.type === "text";
    password.type = showing ? "password" : "text";
    togglePassword.innerHTML = showing
        ? '<i class="fas fa-eye"></i>'
        : '<i class="fas fa-eye-slash"></i>';

});

/* ==========================
      RENDER PASSWORDS
========================== */

function renderPasswords(filterText = "") {

    passwordList.innerHTML = "";
    passwordCount.textContent = passwords.length;

    let score = 100 - (passwords.length * 2);
    if (score < 60) score = 60;
    securityScore.textContent = score + "%";

    const search = filterText.toLowerCase();

    passwords
        .filter(item =>
            !search ||
            item.website.toLowerCase().includes(search) ||
            item.username.toLowerCase().includes(search)
        )
        .forEach(item => {

            const card = document.createElement("div");
            card.className = "password-card";

            card.innerHTML = `
                <h3>🌐 ${escapeHtml(item.website)}</h3>
                <p><strong>User:</strong> ${escapeHtml(item.username)}</p>
                <p><strong>Password:</strong> ••••••••••••</p>
                <div class="password-actions">
                    <button class="copy-btn" data-id="${item.id}">
                        <i class="fas fa-copy"></i> Copy
                    </button>
                    <button class="edit-btn" data-id="${item.id}">
                        <i class="fas fa-pen"></i> Edit
                    </button>
                    <button class="delete-btn" data-id="${item.id}">
                        <i class="fas fa-trash"></i> Delete
                    </button>
                </div>
            `;

            passwordList.appendChild(card);

        });

}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}

// Event delegation for card buttons (safer than inline onclick with dynamic ids)
passwordList.addEventListener("click", async (e) => {

    const btn = e.target.closest("button[data-id]");
    if (!btn) return;

    const id = btn.dataset.id; // Supabase ids are UUIDs (strings) — do not coerce to Number

    if (btn.classList.contains("copy-btn")) {
        copyPassword(id);
    } else if (btn.classList.contains("edit-btn")) {
        startEditPassword(id);
    } else if (btn.classList.contains("delete-btn")) {
        await deletePasswordEntry(id);
    }

});

/* ==========================
      SAVE / UPDATE PASSWORD
========================== */

savePasswordBtn.addEventListener("click", async () => {

    const websiteValue = website.value.trim();
    const usernameValue = username.value.trim();
    const passwordValue = password.value.trim();

    if (!websiteValue || !usernameValue || !passwordValue) {
        alert("Please fill in all fields.");
        return;
    }

    if (!currentUserId) {
        alert("You must be logged in to save passwords.");
        return;
    }

    savePasswordBtn.disabled = true;

    try {

        if (editingId) {

            await updatePasswordInCloud(currentUserId, editingId, {
                website: websiteValue,
                username: usernameValue,
                password: passwordValue
            });

            const entry = passwords.find(p => p.id === editingId);
            if (entry) {
                entry.website = websiteValue;
                entry.username = usernameValue;
                entry.password = passwordValue;
            }

            editingId = null;
            savePasswordBtn.innerHTML = '<i class="fas fa-floppy-disk"></i> Save Password';

        } else {

            const newId = await savePasswordToCloud(currentUserId, {
                website: websiteValue,
                username: usernameValue,
                password: passwordValue
            });

            passwords.unshift({
                id: newId,
                website: websiteValue,
                username: usernameValue,
                password: passwordValue
            });

        }

        website.value = "";
        username.value = "";
        password.value = "";
        renderPasswords(searchPassword.value);

    } catch (err) {

        console.error(err);
        alert(err.message || "Failed to save password.");

    } finally {

        savePasswordBtn.disabled = false;

    }

});

/* ==========================
      COPY PASSWORD
========================== */

function copyPassword(id) {

    const entry = passwords.find(p => p.id === id);
    if (!entry) return;

    navigator.clipboard.writeText(entry.password);
    alert("Password copied!");

}

/* ==========================
      EDIT PASSWORD
========================== */

function startEditPassword(id) {

    const entry = passwords.find(p => p.id === id);
    if (!entry) return;

    website.value = entry.website;
    username.value = entry.username;
    password.value = entry.password;

    editingId = id;
    savePasswordBtn.innerHTML = '<i class="fas fa-floppy-disk"></i> Update Password';

    showPage("password-page");
    website.focus();

}

/* ==========================
      DELETE PASSWORD
========================== */

async function deletePasswordEntry(id) {

    const confirmDelete = confirm("Delete this password?");
    if (!confirmDelete) return;

    try {

        await deletePasswordFromCloud(currentUserId, id);
        passwords = passwords.filter(p => p.id !== id);
        renderPasswords(searchPassword.value);

    } catch (err) {

        console.error(err);
        alert(err.message || "Failed to delete password.");

    }

}

/* ==========================
      LIVE SEARCH
========================== */

searchPassword.addEventListener("input", () => {
    renderPasswords(searchPassword.value);
});

/* ==========================
      PASSWORD GENERATOR
========================== */

const generatePasswordBtn = document.getElementById("generatePassword");
const generatedPassword = document.getElementById("generatedPassword");

generatePasswordBtn.addEventListener("click", () => {

    const chars =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-=";

    let result = "";
    for (let i = 0; i < 16; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    generatedPassword.textContent = result;

});

/* ==========================
      START APP
========================== */

async function initializeVault() {

    const { data: sessionData } = await appSupabase.auth.getSession();
    const user = sessionData.session?.user;

    if (!user) {
        renderPasswords();
        return;
    }

    currentUserId = user.id;

    const welcomeHeading = document.getElementById("welcomeHeading");
    if (welcomeHeading && user.email) {
        welcomeHeading.innerHTML = `Welcome back,<br><span style="font-size:0.6em; color:#B8C6E3;">${escapeHtml(user.email)}</span>`;
    }

    if (window.renderSettingsAccountInfo) {
        window.renderSettingsAccountInfo(user);
    }

    if (window.initializeFileVault) {
        window.initializeFileVault(user.id);
    }

    try {

        passwords = await loadPasswords(user.id);
        renderPasswords();

    } catch (err) {

        console.error(err);
        alert("Failed to load your cloud vault.");

    }

}

initializeVault();

// Re-run when auth state changes (e.g. after login completes in login.js)
appSupabase.auth.onAuthStateChange((_event, session) => {

    if (session?.user) {
        currentUserId = session.user.id;
        initializeVault();
    } else {
        currentUserId = null;
        passwords = [];
        renderPasswords();
    }

});

console.log("VaultQ Loaded Successfully");

/* ==========================
      DASHBOARD BUTTONS
========================== */

const lockVault = document.getElementById("lockVault");
const quickAddPassword = document.getElementById("quickAddPassword");
const quickGeneratePassword = document.getElementById("quickGeneratePassword");
const quickLockVault = document.getElementById("quickLockVault");

async function handleLock() {
    await appSupabase.auth.signOut();
    location.reload();
}

lockVault.addEventListener("click", handleLock);
quickLockVault.addEventListener("click", handleLock);

quickAddPassword.addEventListener("click", () => showPage("password-page"));
quickGeneratePassword.addEventListener("click", () => showPage("generator-page"));

// Fired by settings.js after "Delete All Passwords" succeeds, so the
// Password Vault page reflects the wipe without needing a restart.
window.addEventListener("vaultq:passwords-wiped", () => {
    passwords = [];
    renderPasswords(searchPassword.value);
});
