
document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const list = document.getElementById("ordersList");
  const message = document.getElementById("ordersMessage");
  const searchInput = document.getElementById("orderSearch");
  const statusFilter = document.getElementById("orderStatusFilter");
  const refreshButton = document.getElementById("refreshOrders");

  if (!client || !list || !message || !searchInput || !statusFilter) {
    console.error("Configuration ou éléments de la page introuvables.");
    return;
  }

  let allOrders = [];
  let messageTimer = null;

  const statusLabels = {
    pending: "En attente",
    assigned: "Attribuée",
    accepted: "Acceptée",
    in_delivery: "En livraison",
    delivered: "Livrée",
    cancelled: "Annulée"
  };

  function showMessage(text, isError = false, temporary = false) {
    message.textContent = text;
    message.style.display = "block";
    message.style.color = isError ? "#b42318" : "#16794b";

    if (messageTimer) clearTimeout(messageTimer);

    if (temporary) {
      messageTimer = setTimeout(() => {
        message.style.display = "none";
      }, 7000);
    }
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
    const total = document.getElementById("totalOrders");
    const pending = document.getElementById("pendingOrders");
    const assigned = document.getElementById("assignedOrders");
    const delivered = document.getElementById("deliveredOrders");

    if (total) total.textContent = allOrders.length;

    if (pending) {
      pending.textContent =
        allOrders.filter(order => order.status === "pending").length;
    }

    if (assigned) {
      assigned.textContent =
        allOrders.filter(order =>
          ["assigned", "accepted", "in_delivery"].includes(order.status)
        ).length;
    }

    if (delivered) {
      delivered.textContent =
        allOrders.filter(order => order.status === "delivered").length;
    }
  }

  function upsertOrder(order) {
    if (!order || !order.id) return;

    const index = allOrders.findIndex(item => item.id === order.id);

    if (index === -1) {
      allOrders.unshift(order);
    } else {
      const oldOrder = allOrders[index];

      const oldDate = new Date(oldOrder.updated_at || oldOrder.created_at || 0);
      const newDate = new Date(order.updated_at || order.created_at || 0);

      if (newDate >= oldDate) {
        allOrders[index] = { ...oldOrder, ...order };
      }
    }

    allOrders.sort((a, b) =>
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    updateCounters();
    renderOrders();
  }

  function showOrderDetails(order) {
    const details = [
      "COMMANDE 3N SOS",
      "-------------------------",
      "Client : " + order.customer_name,
      "Téléphone : " + order.customer_phone,
      "Adresse : " + order.delivery_address,
      "Quartier : " + order.district,
      "Gaz : " + (order.gas_size || "Non renseigné"),
      "Quantité : " + order.quantity,
      "Statut : " + (statusLabels[order.status] || order.status),
      "Distance : " +
        (order.distance_km !== null && order.distance_km !== undefined
          ? order.distance_km + " km"
          : "Non renseignée"),
      "Gain livreur : " +
        (order.driver_earning !== null &&
        order.driver_earning !== undefined
          ? order.driver_earning + " FCFA"
          : "Non calculé"),
      "Commission 3N SOS : " +
        (order.company_commission ?? 300) + " FCFA",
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
        (order.delivery_address || "") +
        " — " +
        (order.district || "")
      );

      const gasCell = createCell(order.gas_size);
      const quantityCell = createCell(order.quantity);

      const statusCell = document.createElement("td");
      const badge = document.createElement("span");

      badge.className =
        "order-status " +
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
          driver_earning,
          company_commission
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;

      (data || []).forEach(order => upsertOrder(order));

      renderOrders();
      updateCounters();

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

  // Réception automatique des nouvelles commandes et des modifications.
  const realtimeChannel = client
    .channel("admin-delivery-orders")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "delivery_orders"
      },
      payload => {
        console.log("Événement Realtime :", payload);

        if (payload.eventType === "INSERT") {
          const newOrder = payload.new;

          upsertOrder(newOrder);

          showMessage(
            "🔔 Nouvelle commande reçue de " +
            (newOrder.customer_name || "un client") +
            " !",
            false,
            true
          );

          // Vibration facultative sur les téléphones compatibles.
          if (navigator.vibrate) {
            navigator.vibrate([200, 100, 200]);
          }
        }

        if (payload.eventType === "UPDATE") {
          upsertOrder(payload.new);
          showMessage(
            "Une commande vient d'être mise à jour.",
            false,
            true
          );
        }

        if (payload.eventType === "DELETE") {
          const deletedId = payload.old && payload.old.id;

          if (deletedId) {
            allOrders = allOrders.filter(
              order => order.id !== deletedId
            );

            updateCounters();
            renderOrders();
          }
        }
      }
    )
    .subscribe(status => {
      console.log("État Realtime :", status);

      if (status === "SUBSCRIBED") {
        showMessage(
          "✓ Réception automatique des commandes activée.",
          false,
          true
        );
      }

      if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        showMessage(
          "Connexion temps réel interrompue. Vérifie ta connexion Internet.",
          true
        );
      }
    });

  searchInput.addEventListener("input", renderOrders);
  statusFilter.addEventListener("change", renderOrders);

  if (refreshButton) {
    refreshButton.addEventListener("click", loadOrders);
  }

  // Chargement initial des commandes.
  loadOrders();
});
