 
// ==========================================
// VINE BEAUTYSUITE - SUPABASE CONNECTION
// ==========================================

const VINE_SUPABASE_URL = "https://nzexceenbcmkjxhqmszx.supabase.co";

const VINE_SUPABASE_KEY = "sb_publishable_Ip6rmOGAEnXgSd1hUN95SA_yhN3YdLg";

window.vineSupabase = window.supabase.createClient(
    VINE_SUPABASE_URL,
    VINE_SUPABASE_KEY,
    {
        auth: {
            // Keep client sessions across page reloads and browser restarts.
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storage: window.localStorage,
            storageKey: "vine-beautysuite-auth"
        }
    }
);
