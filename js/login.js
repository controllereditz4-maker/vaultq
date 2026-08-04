const supabase = require("./js/supabase");

// =======================
// ELEMENTS
// =======================

const loginScreen = document.getElementById("login-screen");
const app = document.querySelector(".app");
const loginMessage = document.getElementById("loginMessage");

// Views
const welcomeView = document.getElementById("welcomeView");
const loginView = document.getElementById("loginView");
const signupView = document.getElementById("signupView");

// Welcome
const showLoginBtn = document.getElementById("showLoginBtn");
const showSignupBtn = document.getElementById("showSignupBtn");

// Back
const backFromLogin = document.getElementById("backFromLogin");
const backFromSignup = document.getElementById("backFromSignup");
const forgotPasswordBtn = document.getElementById("forgotPasswordBtn");

// Login
const loginEmail =  document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const toggleLoginPassword = document.getElementById("toggleLoginPassword");
const loginBtn = document.getElementById("loginBtn");
// Signup
const signupEmail = document.getElementById("signupEmail");
const signupPassword = document.getElementById("signupPassword");
const confirmPassword = document.getElementById("confirmPassword");
const createAccountBtn = document.getElementById("createAccountBtn");

app.style.display = "none";

// =======================
// VIEW FUNCTIONS
// =======================

function hideAllViews() {

welcomeView.classList.add("hidden");
loginView.classList.add("hidden");
signupView.classList.add("hidden");

}

function showView(view) {

    console.log("Showing view:", view.id);

    hideAllViews();

    view.classList.remove("hidden");

    loginMessage.textContent = "";

}   

function showApp() {

    loginScreen.style.display = "none";
    app.style.display = "flex";

}

function showError(message) {

    loginMessage.textContent = message;

}

function clearError() {

    loginMessage.textContent = "";

}

// =======================
// SHOW / HIDE LOGIN PASSWORD
// =======================

toggleLoginPassword.addEventListener("click", () => {

    const showing = loginPassword.type === "text";
    loginPassword.type = showing ? "password" : "text";
    toggleLoginPassword.innerHTML = showing
        ? '<i class="fas fa-eye"></i>'
        : '<i class="fas fa-eye-slash"></i>';

});

// =======================
// NAVIGATION
// =======================

showLoginBtn.addEventListener("click", () => {

    showView(loginView);

});

showSignupBtn.addEventListener("click", () => {

    showView(signupView);

});

backFromLogin.addEventListener("click", () => {

    showView(welcomeView);

});

backFromSignup.addEventListener("click", () => {

    showView(welcomeView);

});
forgotPasswordBtn.addEventListener("click", async () => {

    clearError();

    const email = loginEmail.value.trim();

    if (!email) {

        showError("Enter your email first.");

        return;

    }

    try {

        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: "https://resetvaultq.netlify.app"
        });

        if (error) {

            showError(error.message);

            return;

        }

        showError("Password reset email sent! Check your inbox.");

    } catch (err) {

        console.error(err);

        showError("Failed to send reset email.");

    }

});
// =======================
// SESSION CHECK
// =======================

async function checkSession() {

    try {

        const {
            data,
            error
        } = await supabase.auth.getSession();

        if (error) {

            console.error(error);
            return;

        }

        if (data.session) {

            showApp();

        } else {

            showView(welcomeView);

        }

    } catch (err) {

        console.error(err);

        showView(welcomeView);

    }

}

// =======================
// LOGIN
// =======================


loginBtn.addEventListener("click", async () => {

    clearError();

    const email = loginEmail.value.trim();
    const password = loginPassword.value;

    if (!email || !password) {

        showError("Enter your email and password.");
        return;

    }

    loginBtn.disabled = true;
    loginBtn.textContent = "Signing In...";

    try {

        const { error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) {

            showError(error.message);
            return;

        }

        showApp();

    } catch (err) {

        console.error(err);
        showError("Login failed.");

    } finally {

        loginBtn.disabled = false;
        loginBtn.textContent = "Login";

    }

});

// =======================
// SIGNUP
// =======================

createAccountBtn.addEventListener("click", async () => {

    clearError();

    const email = signupEmail.value.trim();
    const password = signupPassword.value;
    const confirm = confirmPassword.value;

    if (!email || !password || !confirm) {

        showError("Fill in all fields.");

        return;

    }

    if (password !== confirm) {

        showError("Passwords do not match.");

        return;

    }

    createAccountBtn.disabled = true;
    createAccountBtn.textContent = "Creating...";

    try {

        const { data, error } = await supabase.auth.signUp({
    email,
    password
});

if (error) {

    showError(error.message);

    return;

}

if (data.session) {

    // Email confirmation disabled — Supabase returned a session
    // immediately, so the user is logged in right away.
    showApp();

} else {

    // Email confirmation is actually enabled on the Supabase project
    // (or was re-enabled) — no session yet, don't fake it.
    showError("Account created! Check your email to confirm before logging in.");
    showView(welcomeView);

}

    } catch (err) {

        console.error(err);

        showError("Signup failed.");

    } finally {

        createAccountBtn.disabled = false;
        createAccountBtn.textContent = "Continue";

    }

});

// =======================
// AUTH EVENTS
// =======================

supabase.auth.onAuthStateChange((event, session) => {

    console.log("AUTH EVENT:", event);

    if (event === "SIGNED_OUT") {

        app.style.display = "none";
        loginScreen.style.display = "flex";
        showView(welcomeView);

    }

    // SIGNED_IN is already handled by the login/signup button handlers
    // calling showApp() directly, so no action needed here for that case.

});

// =======================
// LOGOUT
// =======================

async function logout() {

    await supabase.auth.signOut();

}

// Make it available globally
window.logout = logout;

// =======================
// STARTUP
// =======================

document.addEventListener("DOMContentLoaded", () => {

    checkSession();

});