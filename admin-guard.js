
document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;

  if (!client) {
    window.location.replace("connexion.html");
    return;
  }

  try {
    const { data: authData, error: authError } =
      await client.auth.getUser();

    if (authError || !authData.user) {
      window.location.replace("connexion.html");
      return;
    }

    const { data: admin, error } = await client
      .from("admin_users")
      .select("user_id")
      .eq("user_id", authData.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (error || !admin) {
      await client.auth.signOut();
      window.location.replace("connexion.html");
      return;
    }

    document.body.classList.remove("auth-checking");

    const logoutButton = document.getElementById("logoutButton");

    if (logoutButton) {
      logoutButton.addEventListener("click", async () => {
        logoutButton.disabled = true;
        logoutButton.textContent = "Déconnexion...";

        await client.auth.signOut();
        window.location.replace("connexion.html");
      });
    }

    document.dispatchEvent(new Event("adminAuthorized"));

  } catch (error) {
    console.error("Erreur de vérification administrateur :", error);
    window.location.replace("connexion.html");
  }
});
