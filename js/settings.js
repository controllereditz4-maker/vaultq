/* ==========================================================
   VaultQ by IntelX
   js/settings.js

   Settings page logic: account info, change password,
   and Danger Zone actions (delete all passwords, delete all
   files, sign out everywhere).

   Delete Account (full auth user deletion) is intentionally
   NOT implemented here — that requires a service_role key,
   which must never ship inside the Electron app. The button
   exists in the UI as disabled/"Coming Soon" until a proper
   backend (Supabase Edge Function) exists to handle it safely.
========================================================== */

const settingsSupabase = require("./js/supabase");
const { deleteAllFiles } = require("./js/filevault");

const DELETE_ACCOUNT_URL = "https://nknfyfbtproqcjeykkmf.supabase.co/functions/v1/delete-account";

/* ==========================
      ELEMENTS
========================== */

const settingsEmail = document.getElementById("settingsEmail");
const settingsCreatedAt = document.getElementById("settingsCreatedAt");
const settingsLogout = document.getElementById("settingsLogout");

const openChangePassword = document.getElementById("openChangePassword");
const changePasswordCard = document.getElementById("changePasswordCard");
const newAccountPassword = document.getElementById("newAccountPassword");
const confirmAccountPassword = document.getElementById("confirmAccountPassword");
const submitChangePassword = document.getElementById("submitChangePassword");
const cancelChangePassword = document.getElementById("cancelChangePassword");
const changePasswordMessage = document.getElementById("changePasswordMessage");

const deleteAllPasswordsBtn = document.getElementById("deleteAllPasswords");
const deleteAllFilesBtn = document.getElementById("deleteAllFiles");
const signOutEverywhereBtn = document.getElementById("signOutEverywhere");
const dangerZoneMessage = document.getElementById("dangerZoneMessage");

/* ==========================
      LOAD ACCOUNT INFO
      (called from app.js once the session/user is known)
========================== */

function renderAccountInfo(user) {

    if (!user) return;

    settingsEmail.textContent = user.email || "—";

    if (user.created_at) {
        const date = new Date(user.created_at);
        settingsCreatedAt.textContent = date.toLocaleDateString(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric"
        });
    }

}

// Expose so app.js can call this after it loads the session.
window.renderSettingsAccountInfo = renderAccountInfo;

/* ==========================
      LOGOUT (same as Lock Vault)
========================== */

settingsLogout.addEventListener("click", async () => {

    await settingsSupabase.auth.signOut();
    location.reload();

});

/* ==========================
      CHANGE PASSWORD
========================== */

openChangePassword.addEventListener("click", () => {

    changePasswordCard.classList.remove("hidden");
    changePasswordMessage.textContent = "";
    newAccountPassword.value = "";
    confirmAccountPassword.value = "";

});

cancelChangePassword.addEventListener("click", () => {

    changePasswordCard.classList.add("hidden");

});

submitChangePassword.addEventListener("click", async () => {

    changePasswordMessage.textContent = "";
    changePasswordMessage.className = "settings-message";

    const pw1 = newAccountPassword.value;
    const pw2 = confirmAccountPassword.value;

    if (!pw1 || !pw2) {
        changePasswordMessage.textContent = "Please fill in both fields.";
        changePasswordMessage.classList.add("error");
        return;
    }

    if (pw1 !== pw2) {
        changePasswordMessage.textContent = "Passwords do not match.";
        changePasswordMessage.classList.add("error");
        return;
    }

    if (pw1.length < 8) {
        changePasswordMessage.textContent = "Password must be at least 8 characters.";
        changePasswordMessage.classList.add("error");
        return;
    }

    submitChangePassword.disabled = true;
    submitChangePassword.textContent = "Updating...";

    try {

        const { error } = await settingsSupabase.auth.updateUser({ password: pw1 });

        if (error) {
            changePasswordMessage.textContent = error.message;
            changePasswordMessage.classList.add("error");
            return;
        }

        changePasswordMessage.textContent = "Password updated successfully.";
        changePasswordMessage.classList.add("success");
        newAccountPassword.value = "";
        confirmAccountPassword.value = "";

    } catch (err) {

        console.error(err);
        changePasswordMessage.textContent = "Failed to update password.";
        changePasswordMessage.classList.add("error");

    } finally {

        submitChangePassword.disabled = false;
        submitChangePassword.textContent = "Update Password";

    }

});

/* ==========================
      DANGER ZONE
========================== */

function showDangerMessage(text, isError = false) {

    dangerZoneMessage.textContent = text;
    dangerZoneMessage.className = "settings-message" + (isError ? " error" : " success");

}

deleteAllPasswordsBtn.addEventListener("click", async () => {

    const { data: sessionData } = await settingsSupabase.auth.getSession();
    const user = sessionData.session?.user;

    if (!user) {
        showDangerMessage("You must be logged in.", true);
        return;
    }

    const confirmed = confirm(
        "Delete ALL saved passwords? This cannot be undone."
    );

    if (!confirmed) return;

    deleteAllPasswordsBtn.disabled = true;

    try {

        const { error } = await settingsSupabase
            .from("passwords")
            .delete()
            .eq("user_id", user.id);

        if (error) {
            showDangerMessage(error.message, true);
            return;
        }

        showDangerMessage("All passwords deleted.");

        // Tell app.js to clear its in-memory list + re-render, instead of
        // requiring a full app restart to reflect the wipe.
        window.dispatchEvent(new CustomEvent("vaultq:passwords-wiped"));

    } catch (err) {

        console.error(err);
        showDangerMessage("Failed to delete passwords.", true);

    } finally {

        deleteAllPasswordsBtn.disabled = false;

    }

});

deleteAllFilesBtn.addEventListener("click", async () => {

    const { data: sessionData } = await settingsSupabase.auth.getSession();
    const user = sessionData.session?.user;

    if (!user) {
        showDangerMessage("You must be logged in.", true);
        return;
    }

    const confirmed = confirm(
        "Delete ALL uploaded files? This cannot be undone."
    );

    if (!confirmed) return;

    deleteAllFilesBtn.disabled = true;

    try {

        const count = await deleteAllFiles(user.id);

        showDangerMessage(
            count > 0 ? `Deleted ${count} file(s).` : "No files to delete."
        );

        // Tell filevault-ui.js to clear its in-memory list + re-render.
        window.dispatchEvent(new CustomEvent("vaultq:files-wiped"));

    } catch (err) {

        console.error(err);
        showDangerMessage(err.message || "Failed to delete files.", true);

    } finally {

        deleteAllFilesBtn.disabled = false;

    }

});

signOutEverywhereBtn.addEventListener("click", async () => {

    const confirmed = confirm(
        "Sign out of VaultQ on ALL devices? You'll need to log in again everywhere."
    );

    if (!confirmed) return;

    signOutEverywhereBtn.disabled = true;

    try {

        // scope: 'global' revokes every refresh token for this user,
        // not just the current device's session.
        const { error } = await settingsSupabase.auth.signOut({ scope: "global" });

        if (error) {
            showDangerMessage(error.message, true);
            return;
        }

        location.reload();

    } catch (err) {

        console.error(err);
        showDangerMessage("Failed to sign out everywhere.", true);
        signOutEverywhereBtn.disabled = false;

    }

});

/* ==========================
      DELETE ACCOUNT
      Calls the delete-account Supabase Edge Function, which is the
      only place the service_role key exists — never in this app.
      See supabase/functions/delete-account/index.ts for the backend.

      Uses an inline confirmation input instead of window.prompt() —
      Electron's renderer does not support prompt(), it throws
      "prompt() is not supported" and silently aborts the flow.
========================== */

const deleteAccountBtn = document.getElementById("deleteAccount");
const deleteAccountConfirmCard = document.getElementById("deleteAccountConfirmCard");
const deleteAccountConfirmInput = document.getElementById("deleteAccountConfirmInput");
const confirmDeleteAccountBtn = document.getElementById("confirmDeleteAccountBtn");
const cancelDeleteAccountBtn = document.getElementById("cancelDeleteAccountBtn");

deleteAccountBtn.addEventListener("click", () => {

    const confirmed = confirm(
        "Delete your VaultQ account permanently? This removes your login, " +
        "all saved passwords, and all files. This CANNOT be undone."
    );

    if (!confirmed) return;

    deleteAccountConfirmCard.classList.remove("hidden");
    deleteAccountConfirmInput.value = "";
    deleteAccountConfirmInput.focus();

});

cancelDeleteAccountBtn.addEventListener("click", () => {

    deleteAccountConfirmCard.classList.add("hidden");
    deleteAccountConfirmInput.value = "";

});

confirmDeleteAccountBtn.addEventListener("click", async () => {

    const typed = deleteAccountConfirmInput.value.trim();

    if (typed !== "DELETE") {
        showDangerMessage('Type DELETE exactly (all caps) to confirm.', true);
        return;
    }

    const { data: sessionData } = await settingsSupabase.auth.getSession();
    const session = sessionData.session;

    if (!session) {
        showDangerMessage("You must be logged in.", true);
        return;
    }

    confirmDeleteAccountBtn.disabled = true;
    showDangerMessage("Deleting your account...");

    try {

        const response = await fetch(DELETE_ACCOUNT_URL, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${session.access_token}`,
                "Content-Type": "application/json"
            }
        });

        const result = await response.json();

        if (!response.ok || result.error) {
            throw new Error(result.error || "Failed to delete account.");
        }

        // Account is gone server-side — clear the local session and
        // reload back to the login screen.
        await settingsSupabase.auth.signOut();
        alert("Your account has been permanently deleted.");
        location.reload();

    } catch (err) {

        console.error(err);
        showDangerMessage(err.message || "Failed to delete account.", true);
        confirmDeleteAccountBtn.disabled = false;

    }

});
