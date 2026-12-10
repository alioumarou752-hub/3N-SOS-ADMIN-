
(function () {
  if (!window.supabase || !window.APP_CONFIG) {
    console.error("Configuration Supabase introuvable.");
    return;
  }

  window.supabaseClient = window.supabase.createClient(
    window.APP_CONFIG.SUPABASE_URL,
    window.APP_CONFIG.SUPABASE_PUBLISHABLE_KEY
  );

  console.log("Connexion Supabase ADMIN initialisée.");
})();
