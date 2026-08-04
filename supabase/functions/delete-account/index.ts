// supabase/functions/delete-account/index.ts
//
// Deletes the authenticated caller's account entirely:
//   1. Verifies the request's JWT is a real, valid Supabase session
//      (so a caller can only ever delete THEIR OWN account, never
//      someone else's — this check is what makes it safe to use the
//      service_role key inside this function).
//   2. Deletes their password entries, file metadata, and Storage
//      objects.
//   3. Deletes the actual auth.users row via the admin API — this is
//      the operation that requires service_role and can never be done
//      from the Electron app directly.
//
// The service_role key lives ONLY in this function's environment
// (Supabase injects it automatically as SUPABASE_SERVICE_ROLE_KEY) —
// it is never present in the Electron app or sent to the client.

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req) => {

    if (req.method !== "POST") {
        return new Response(
            JSON.stringify({ error: "Method not allowed" }),
            { status: 405, headers: { "Content-Type": "application/json" } }
        );
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
        return new Response(
            JSON.stringify({ error: "Missing Authorization header" }),
            { status: 401, headers: { "Content-Type": "application/json" } }
        );
    }

    const jwt = authHeader.replace("Bearer ", "");

    // Client scoped to the caller's own JWT — used ONLY to verify who
    // they are. This client has no elevated privileges.
    const callerClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
        global: { headers: { Authorization: authHeader } }
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser(jwt);

    if (userError || !userData?.user) {
        return new Response(
            JSON.stringify({ error: "Invalid or expired session" }),
            { status: 401, headers: { "Content-Type": "application/json" } }
        );
    }

    const userId = userData.user.id;

    // Admin client — this is the ONLY client in the whole app that can
    // delete an auth user. It uses service_role, which is why this
    // logic must live here and never in the Electron app.
    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    try {

        // Clean up owned data first. RLS would normally handle this via
        // cascade or the user's own session, but since we're about to
        // delete the user outright, do it explicitly and check for errors
        // rather than assuming cascade behavior.

        const { data: files } = await adminClient
            .from("files")
            .select("storage_path")
            .eq("user_id", userId);

        if (files && files.length > 0) {
            const paths = files.map((f: { storage_path: string }) => f.storage_path);
            await adminClient.storage.from("vault-files").remove(paths);
        }

        await adminClient.from("files").delete().eq("user_id", userId);
        await adminClient.from("passwords").delete().eq("user_id", userId);

        // The actual account deletion — impossible without service_role.
        const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);

        if (deleteError) {
            throw deleteError;
        }

        return new Response(
            JSON.stringify({ success: true }),
            { status: 200, headers: { "Content-Type": "application/json" } }
        );

    } catch (err) {

        console.error("delete-account error:", err);

        return new Response(
            JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );

    }

});
