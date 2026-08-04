/* ==========================================================
   VaultQ by IntelX
   js/supabase.js

   Single shared Supabase client for the Electron renderer.
   Both login.js and app.js do:
       const supabase = require("./js/supabase");
   This file did not exist before, which is why the app
   crashed on load with a "Cannot find module" error before
   any UI logic ever ran.
========================================================== */

const { createClient } = require("@supabase/supabase-js");

// Same project/anon key already used in reset.js.
// This is the PUBLIC anon key — safe to ship in the app as long as
// Row Level Security (RLS) is enabled on every table (see notes below).
const SUPABASE_URL = "https://nknfyfbtproqcjeykkmf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_9LYRj1Hda_roMfGJlev_fA_ZpPULzJg";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
        // Persist the session to disk between app launches so the user
        // doesn't have to log in every time they open VaultQ.
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false // no browser URL in Electron renderer
    }
});

module.exports = supabase;

/*
  SECURITY NOTE (read this before going further):

  For the passwords table, make sure RLS is ON and you have policies like:

    alter table passwords enable row level security;

    create policy "Users can view own passwords"
      on passwords for select
      using (auth.uid() = user_id);

    create policy "Users can insert own passwords"
      on passwords for insert
      with check (auth.uid() = user_id);

    create policy "Users can update own passwords"
      on passwords for update
      using (auth.uid() = user_id);

    create policy "Users can delete own passwords"
      on passwords for delete
      using (auth.uid() = user_id);

  Without these, the anon key lets ANY signed-in user read/write
  ANY row in the table, not just their own.
*/
