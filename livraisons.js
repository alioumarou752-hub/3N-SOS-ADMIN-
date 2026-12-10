
document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const list = document.getElementById("deliveriesList");
  const message = document.getElementById("deliveriesMessage");
  const searchInput = document.getElementById("deliverySearch");
  const statusFilter = document.getElementById("deliveryStatusFilter");
  const refreshButton = document.getElementById("refreshDeliveries");

  if (!client || !list || !message) {
    console.error("Éléments de suivi introuvables.");
    return;
  }

  let allDeliveries = [];

  const labels = {
    accepted: "Acceptée",
    in_delivery: "En livraison",
    delivered: "Terminée"
  };

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.display = "block";
    message.style.color = isError ? "#b42318" : "#718078";
  }

  function createCell(value) {
    const td = document.createElement("td");
    td.textContent =
      value === null || value === undefined || value === ""
        ? "Non renseigné"
        : String(value);
    return td;
  }

  function formatDate(value) {
    if (!value) return "Non renseignée";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "Date inconnue"
      : date.toLocaleString("fr-FR");
  }

  function updateCounters() {
    document.getElementById("deliveryTotal").textContent =
      allDeliveries.length;

    document.getElementById("deliveryAccepted").textContent =
      allDeliveries.filter(d => d.status === "accepted").length;

    document.getElementById("deliveryInProgress").textContent =
      allDeliveries.filter(d => d.status === "in_delivery").length;

    document.getElementById("deliveryCompleted").textContent =
      allDeliveries.filter(d => d.status === "delivered").length;
  }

  function renderDeliveries() {
    const search = searchInput.value.trim().toLowerCase();
    const filter = statusFilter.value;

    const filtered = allDeliveries.filter(delivery => {
      const text = [
        delivery.customer_name,
        delivery.customer_phone,
        delivery.district,
        delivery.driver_name
      ].join(" ").toLowerCase();

      return (
        text.includes(search) &&
        (filter === "all" || delivery.status === filter)
      );
    });

    list.innerHTML = "";

    if (filtered.length === 0) {
      const row = document.createElement("tr");
      const td = createCell("Aucune livraison correspondante.");
      td.colSpan = 8;
      row.appendChild(td);
      list.appendChild(row);
      return;
    }

    filtered.forEach(delivery => {
      const row = document.createElement("tr");

      const statusCell = document.createElement("td");
      const badge = document.createElement("span");

      badge.className =
        "order-status " +
        (delivery.status === "delivered"
          ? "delivered"
          : delivery.status === "in_delivery"
            ? "assigned"
            : "pending");

      badge.textContent = labels[delivery.status] || delivery.status;
      statusCell.appendChild(badge);

      row.append(
        createCell(delivery.customer_name),
        createCell(delivery.customer_phone),
        createCell(delivery.district),
        createCell(delivery.driver_name),
        createCell(
          delivery.distance_km !== null
            ? delivery.distance_km + " km"
            : "Non renseignée"
        ),
        createCell(
          delivery.driver_earning !== null
            ? delivery.driver_earning + " FCFA"
            : "Non calculé"
        ),
        statusCell,
        createCell(formatDate(delivery.updated_at || delivery.created_at))
      );

      list.appendChild(row);
    });
  }

  async function loadDeliveries() {
    showMessage("Chargement des livraisons...");
    list.innerHTML = "";

    try {
      const { data: orders, error } = await client
        .from("delivery_orders")
        .select(`
          id,
          customer_name,
          customer_phone,
          district,
          status,
          assigned_driver_id,
          distance_km,
          driver_earning,
          created_at,
          updated_at
        `)
        .in("status", ["accepted", "in_delivery", "delivered"])
        .not("assigned_driver_id", "is", null)
        .order("updated_at", { ascending: false });

      if (error) throw error;

      const rows = orders || [];

      const driverIds = [
        ...new Set(rows.map(order => order.assigned_driver_id))
      ];

      let profileMap = new Map();

      if (driverIds.length > 0) {
        const { data: profiles, error: profileError } = await client
          .from("profiles")
          .select("id, first_name, last_name")
          .in("id", driverIds);

        if (profileError) throw profileError;

        profileMap = new Map(
          (profiles || []).map(profile => [
            profile.id,
            [profile.first_name, profile.last_name]
              .filter(Boolean)
              .join(" ") || "Livreur sans nom"
          ])
        );
      }

      allDeliveries = rows.map(order => ({
        ...order,
        driver_name:
          profileMap.get(order.assigned_driver_id) || "Livreur inconnu"
      }));

      updateCounters();
      renderDeliveries();

      if (allDeliveries.length === 0) {
        showMessage("Aucune livraison attribuée pour le moment.");
      } else {
        message.style.display = "none";
      }

    } catch (error) {
      console.error("Erreur de suivi :", error);
      showMessage(
        "Impossible de charger les livraisons : " + error.message,
        true
      );
    }
  }

  searchInput.addEventListener("input", renderDeliveries);
  statusFilter.addEventListener("change", renderDeliveries);
  refreshButton.addEventListener("click", loadDeliveries);

  loadDeliveries();
});
