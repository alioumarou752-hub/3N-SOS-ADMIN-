
document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const waitingCount = document.getElementById("waitingCount");
  const availableDriversCount = document.getElementById("availableDriversCount");
  const assignedCount = document.getElementById("assignedCount");
  const waitingOrdersList = document.getElementById("waitingOrdersList");
  const assignedOrdersList = document.getElementById("assignedOrdersList");
  const assignmentMessage = document.getElementById("assignmentMessage");
  const refreshButton = document.getElementById("refreshAssignments");

  let availableDrivers = [];

  function showMessage(message, error = false) {
    assignmentMessage.textContent = message;
    assignmentMessage.style.color = error ? "#dc2626" : "#15803d";
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  async function loadAssignments() {
    showMessage("Chargement des commandes...");

    waitingOrdersList.innerHTML = "";
    assignedOrdersList.innerHTML = "";

    try {
      const { data: orders, error: ordersError } = await client
        .from("delivery_orders")
        .select("*")
        .order("created_at", { ascending: false });

      if (ordersError) throw ordersError;

      const { data: drivers, error: driversError } = await client
        .from("driver_profiles")
        .select("user_id, district, vehicle_type, status, is_available")
        .eq("status", "approved")
        .eq("is_available", true);

      if (driversError) throw driversError;

      const driverIds = [...new Set([
        ...(drivers || []).map(d => d.user_id),
        ...(orders || []).map(o => o.assigned_driver_id).filter(Boolean)
      ])];

      let profiles = [];

      if (driverIds.length > 0) {
        const { data, error } = await client
          .from("profiles")
          .select("id, first_name, last_name, phone")
          .in("id", driverIds);

        if (error) throw error;
        profiles = data || [];
      }

      const profileMap = {};
      profiles.forEach(profile => {
        profileMap[profile.id] = profile;
      });

      availableDrivers = (drivers || []).map(driver => {
        const profile = profileMap[driver.user_id] || {};

        return {
          user_id: driver.user_id,
          district: driver.district,
          vehicle_type: driver.vehicle_type,
          name: `${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "Livreur sans nom",
          phone: profile.phone || "Téléphone non renseigné"
        };
      });

      const waitingOrders = (orders || []).filter(order =>
        order.status === "pending" && !order.assigned_driver_id
      );

      const assignedOrders = (orders || []).filter(order =>
        order.assigned_driver_id
      );

      waitingCount.textContent = waitingOrders.length;
      availableDriversCount.textContent = availableDrivers.length;
      assignedCount.textContent = assignedOrders.length;

      renderWaitingOrders(waitingOrders);
      renderAssignedOrders(assignedOrders, profileMap);

      showMessage(
        waitingOrders.length
          ? "Sélectionne un livreur pour chaque commande."
          : "Aucune commande en attente."
      );

    } catch (error) {
      console.error("Erreur attribution :", error);
      showMessage("Erreur de chargement : " + error.message, true);
    }
  }

  function renderWaitingOrders(orders) {
    waitingOrdersList.innerHTML = "";

    if (!orders.length) {
      waitingOrdersList.innerHTML =
        '<tr><td colspan="7">Aucune commande à attribuer.</td></tr>';
      return;
    }

    orders.forEach(order => {
      const row = document.createElement("tr");

      const options = availableDrivers.map(driver => `
        <option value="${escapeHTML(driver.user_id)}">
          ${escapeHTML(driver.name)} — ${escapeHTML(driver.phone)} — ${escapeHTML(driver.district || "Quartier non renseigné")}
        </option>
      `).join("");

      const product = order.order_type === "parcel"
        ? "Colis : " + (order.item_description || "Non précisé")
        : `${order.gas_brand || "Gaz"} ${order.gas_size || ""}`;

      row.innerHTML = `
        <td>${escapeHTML(order.customer_name)}</td>
        <td>${escapeHTML(order.customer_phone)}</td>
        <td>${escapeHTML(order.district)}</td>
        <td>${escapeHTML(order.delivery_address)}</td>
        <td>${escapeHTML(product)}</td>
        <td>${escapeHTML(order.quantity)}</td>
        <td>
          <select class="driver-select" style="max-width:220px;padding:9px;border-radius:8px;">
            <option value="">Choisir un livreur</option>
            ${options}
          </select>
          <button class="assign-btn" style="margin-top:6px;padding:9px 12px;background:#15803d;color:white;border:0;border-radius:8px;">
            Attribuer
          </button>
        </td>
      `;

      const select = row.querySelector(".driver-select");
      const button = row.querySelector(".assign-btn");

      if (!availableDrivers.length) {
        select.disabled = true;
        button.disabled = true;
        button.textContent = "Aucun livreur disponible";
      }

      button.addEventListener("click", () => {
        assignOrder(order, button, select.value);
      });

      waitingOrdersList.appendChild(row);
    });
  }

  function renderAssignedOrders(orders, profileMap) {
    assignedOrdersList.innerHTML = "";

    if (!orders.length) {
      assignedOrdersList.innerHTML =
        '<tr><td colspan="6">Aucune commande attribuée.</td></tr>';
      return;
    }

    orders.forEach(order => {
      const driver = profileMap[order.assigned_driver_id] || {};
      const driverName =
        `${driver.first_name || ""} ${driver.last_name || ""}`.trim() ||
        "Livreur";

      const row = document.createElement("tr");

      row.innerHTML = `
        <td>${escapeHTML(order.customer_name)}</td>
        <td>${escapeHTML(order.district)}</td>
        <td>${escapeHTML(driverName)}</td>
        <td>${order.distance_km == null ? "Non renseignée" : escapeHTML(order.distance_km) + " km"}</td>
        <td>${order.driver_earning == null ? "En attente" : escapeHTML(order.driver_earning) + " FCFA"}</td>
        <td>${escapeHTML(order.status)}</td>
      `;

      assignedOrdersList.appendChild(row);
    });
  }

  async function assignOrder(order, button, selectedDriverId) {
    if (!selectedDriverId) {
      showMessage("Choisis d'abord un livreur dans la liste.", true);
      return;
    }

    const driver = availableDrivers.find(d =>
      d.user_id === selectedDriverId
    );

    if (!driver) {
      showMessage("Ce livreur n'est plus disponible. Actualise la page.", true);
      return;
    }

    const distanceInput = window.prompt(
      "Quelle est la distance de livraison en kilomètres ?"
    );

    if (distanceInput === null) return;

    const distance = Number(distanceInput.replace(",", "."));

    if (!Number.isFinite(distance) || distance <= 0) {
      showMessage("Distance invalide. Saisis une distance supérieure à zéro.", true);
      return;
    }

    const earning = distance <= 9 ? 1000 : 1500;

    const confirmed = window.confirm(
      `Confirmer l'attribution ?\n\n` +
      `Livreur : ${driver.name}\n` +
      `Téléphone : ${driver.phone}\n` +
      `Commande : ${order.customer_name}\n` +
      `Distance : ${distance} km\n` +
      `Gain du livreur : ${earning} FCFA`
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Attribution...";

    let driverReserved = false;

    try {
      // Réserver le livreur s'il est toujours disponible.
      const { data: driverUpdate, error: driverError } = await client
        .from("driver_profiles")
        .update({ is_available: false })
        .eq("user_id", driver.user_id)
        .eq("status", "approved")
        .eq("is_available", true)
        .select("user_id");

      if (driverError) throw driverError;

      if (!driverUpdate || driverUpdate.length === 0) {
        throw new Error("Ce livreur vient d'être pris ou n'est plus disponible.");
      }

      driverReserved = true;

      // Attribuer la commande.
      const { data: orderUpdate, error: orderError } = await client
        .from("delivery_orders")
        .update({
          assigned_driver_id: driver.user_id,
          distance_km: distance,
          status: "accepted",
          updated_at: new Date().toISOString()
        })
        .eq("id", order.id)
        .eq("status", "pending")
        .is("assigned_driver_id", null)
        .select("id");

      if (orderError) throw orderError;

      if (!orderUpdate || orderUpdate.length === 0) {
        throw new Error("Cette commande a déjà été attribuée ou modifiée.");
      }

      driverReserved = false;

      showMessage(
        `Commande attribuée avec succès à ${driver.name}.`
      );

      await loadAssignments();

    } catch (error) {
      console.error("Erreur attribution :", error);

      // Libérer le livreur uniquement si cette opération l'avait réservé.
      if (driverReserved) {
        await client
          .from("driver_profiles")
          .update({ is_available: true })
          .eq("user_id", driver.user_id)
          .eq("status", "approved");
      }

      showMessage("Échec de l'attribution : " + error.message, true);

      button.disabled = false;
      button.textContent = "Attribuer";
      await loadAssignments();
    }
  }

  refreshButton.addEventListener("click", loadAssignments);

  loadAssignments();
});