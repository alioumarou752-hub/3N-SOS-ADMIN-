
document.addEventListener("DOMContentLoaded", () => {
  const client = window.supabaseClient;
  const form = document.getElementById("adminLoginForm");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const togglePassword = document.getElementById("togglePassword");
  const message = document.getElementById("loginMessage");
  const loginButton = document.getElementById("loginButton");

  if (!client || !form || !emailInput || !passwordInput) {
    console.error("Initialisation de la connexion administrateur impossible.");
    return;
  }

  function showMessage(text) {
    message.textContent = text;
    message.hidden = false;
  }

  function hideMessage() {
    message.textContent = "";
    message.hidden = true;
  }

  async function verifyAdministrator(user) {
    const { data, error } = await client
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      console.error("Vérification administrateur :", error);
      return false;
    }

    return Boolean(data);
  }

  if (togglePassword) {
    togglePassword.addEventListener("click", () => {
      const isHidden = passwordInput.type === "password";
      passwordInput.type = isHidden ? "text" : "password";
      togglePassword.textContent = isHidden ? "Masquer" : "Afficher";
    });
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    hideMessage();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      showMessage("Veuillez remplir tous les champs.");
      return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "Vérification en cours...";

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password
      });

      if (error || !data.user) {
  console.error("Erreur Supabase :", error);
  showMessage(
    error ? error.message : "Utilisateur introuvable."
  );
  return;
      }

      const authorized = await verifyAdministrator(data.user);

      if (!authorized) {
        await client.auth.signOut();
        showMessage("Accès refusé. Ce compte n'est pas autorisé à administrer 3N SOS.");
        return;
      }

      window.location.replace("tableau-de-bord.html");

    } catch (error) {
      console.error("Erreur de connexion :", error);
      showMessage("Une erreur est survenue. Vérifiez votre connexion Internet.");
    } finally {
      loginButton.disabled = false;
      loginButton.innerHTML = 'Se connecter <span aria-hidden="true">→</span>';
    }
  });
});
