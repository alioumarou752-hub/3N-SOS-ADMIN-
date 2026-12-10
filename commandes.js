
document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const list = document.getElementById("ordersList");
  const message = document.getElementById("ordersMessage");
  const searchInput = document.getElementById("orderSearch");
  const statusFilter = document.getElementById("orderStatusFilter");
  const refreshButton = document.getElementById("refreshOrders");

  if (!client || !list || !message) {
    console.error("Configuration ou éléments de la page introuvables.");
    return;
  }

  let allOrders = [];

  const statusLabels = {
    pending: "En attente",
    assigned: "Attribuée",
    accepted: "Acceptée",
    in_delivery: "En livraison",
    delivered: "Livrée",
    cancelled: "Annulée"
  };

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.display = "block";
    message.style.color = isError ? "#b42318" : "#718078";
  }

  function formatDate(date) {
    if (!date) return "Non renseignée";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Date inconnue";
    }

    return parsedDate.toLocaleString("fr-FR");
  }

  function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent =
      value === null || value === undefined || value === ""
        ? "Non renseigné"
        : String(value);

    return cell;
  }

  function updateCounters() {
    document.getElementById("totalOrders").textContent =
      allOrders.length;

    document.getElementById("pendingOrders").textContent =
      allOrders.filter(order => order.status === "pending").length;

    document.getElementById("assignedOrders").textContent =
      allOrders.filter(order =>
        ["assigned", "accepted", "in_delivery"].includes(order.status)
      ).length;

    document.getElementById("deliveredOrders").textContent =
      allOrders.filter(order => order.status === "delivered").length;
  }

  function showOrderDetails(order) {
    const details = [
      "COMMANDE 3N SOS",
      "-------------------------",
      "Client : " + order.customer_name,
      "Téléphone : " + order.customer_phone,
      "Adresse : " + order.delivery_address,
      "Quartier : " + order.district,
      "Gaz : " + order.gas_size,
      "Quantité : " + order.quantity,
      "Statut : " + (statusLabels[order.status] || order.status),
      "Distance : " +
        (order.distance_km !== null
          ? order.distance_km + " km"
          : "Non renseignée"),
      "Gain livreur : " +
        (order.driver_earning !== null
          ? order.driver_earning + " FCFA"
          : "Non calculé"),
      "ID livreur : " +
        (order.assigned_driver_id || "Aucun livreur attribué"),
      "Notes : " + (order.notes || "Aucune"),
      "Créée le : " + formatDate(order.created_at)
    ];

    window.alert(details.join("\n"));
  }

  function renderOrders() {
    const search = searchInput.value.trim().toLowerCase();
    const filter = statusFilter.value;

    const filtered = allOrders.filter(order => {
      const searchable = [
        order.customer_name,
        order.customer_phone,
        order.delivery_address,
        order.district,
        order.gas_size
      ].join(" ").toLowerCase();

      const matchesSearch = searchable.includes(search);
      const matchesStatus =
        filter === "all" || order.status === filter;

      return matchesSearch && matchesStatus;
    });

    list.innerHTML = "";

    if (filtered.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");

      cell.colSpan = 8;
      cell.textContent = "Aucune commande correspondante.";

      row.appendChild(cell);
      list.appendChild(row);
      return;
    }

    filtered.forEach(order => {
      const row = document.createElement("tr");

      const nameCell = createCell(order.customer_name);
      const phoneCell = createCell(order.customer_phone);
      const addressCell = createCell(
        order.delivery_address + " — " + order.district
      );
      const gasCell = createCell(order.gas_size);
      const quantityCell = createCell(order.quantity);

      const statusCell = document.createElement("td");
      const badge = document.createElement("span");

      badge.className = "order-status " +
        (order.status === "delivered"
          ? "delivered"
          : order.status === "cancelled"
            ? "cancelled"
            : order.status === "pending"
              ? "pending"
              : "assigned");

      badge.textContent =
        statusLabels[order.status] || "Statut inconnu";

      statusCell.appendChild(badge);

      const dateCell = createCell(formatDate(order.created_at));

      const actionsCell = document.createElement("td");
      const detailsButton = document.createElement("button");

      detailsButton.type = "button";
      detailsButton.textContent = "Voir détails";
      detailsButton.className = "driver-action approve";

      detailsButton.addEventListener("click", () => {
        showOrderDetails(order);
      });

      actionsCell.appendChild(detailsButton);

      row.append(
        nameCell,
        phoneCell,
        addressCell,
        gasCell,
        quantityCell,
        statusCell,
        dateCell,
        actionsCell
      );

      list.appendChild(row);
    });
  }

  async function loadOrders() {
    showMessage("Chargement des commandes...");
    list.innerHTML = "";

    try {
      const { data, error } = await client
        .from("delivery_orders")
        .select(`
          id,
          customer_id,
          customer_name,
          customer_phone,
          delivery_address,
          district,
          gas_size,
          quantity,
          notes,
          status,
          assigned_driver_id,
          created_at,
          updated_at,
          distance_km,
          driver_earning
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;

      allOrders = data || [];

      updateCounters();
      renderOrders();

      message.style.display = "none";

      if (allOrders.length === 0) {
        showMessage("Aucune commande enregistrée pour le moment.");
      }

    } catch (error) {
      console.error("Erreur de chargement :", error);

      showMessage(
        "Impossible de charger les commandes : " + error.message,
        true
      );
    }
  }

  searchInput.addEventListener("input", renderOrders);
  statusFilter.addEventListener("change", renderOrders);
  refreshButton.addEventListener("click", loadOrders);

  loadOrders();
});
