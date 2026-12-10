
document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const waitingList = document.getElementById("waitingOrdersList");
  const assignedList = document.getElementById("assignedOrdersList");
  const message = document.getElementById("assignmentMessage");
  const refreshButton = document.getElementById("refreshAssignments");

  if (!client || !waitingList || !assignedList || !message) {
    console.error("Éléments de la page d'attribution introuvables.");
    return;
  }

  let waitingOrders = [];
  let assignedOrders = [];
  let availableDrivers = [];

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.display = "block";
    message.style.color = isError ? "#b42318" : "#718078";
  }

  function cell(value) {
    const td = document.createElement("td");
    td.textContent =
      value === null || value === undefined || value === ""
        ? "Non renseigné"
        : String(value);
    return td;
  }

  function updateCounters() {
    document.getElementById("waitingCount").textContent =
      waitingOrders.length;

    document.getElementById("availableDriversCount").textContent =
      availableDrivers.length;

    document.getElementById("assignedCount").textContent =
      assignedOrders.length;
  }

  function statusLabel(status) {
    const labels = {
      assigned: "Attribuée",
      accepted: "Acceptée",
      in_delivery: "En livraison",
      delivered: "Livrée",
      cancelled: "Annulée"
    };

    return labels[status] || status;
  }

  function renderWaitingOrders() {
    waitingList.innerHTML = "";

    if (waitingOrders.length === 0) {
      const row = document.createElement("tr");
      const td = cell("Aucune commande en attente.");
      td.colSpan = 7;
      row.appendChild(td);
      waitingList.appendChild(row);
      return;
    }

    waitingOrders.forEach(order => {
      const row = document.createElement("tr");

      const actionCell = document.createElement("td");
      const button = document.createElement("button");

      button.type = "button";
      button.className = "driver-action approve";
      button.textContent = "Attribuer";

      button.addEventListener("click", () => {
        assignOrder(order, button);
      });

      actionCell.appendChild(button);

      row.append(
        cell(order.customer_name),
        cell(order.customer_phone),
        cell(order.district),
        cell(order.delivery_address),
        cell(order.gas_size),
        cell(order.quantity),
        actionCell
      );

      waitingList.appendChild(row);
    });
  }

  function renderAssignedOrders() {
    assignedList.innerHTML = "";

    if (assignedOrders.length === 0) {
      const row = document.createElement("tr");
      const td = cell("Aucune commande attribuée.");
      td.colSpan = 6;
      row.appendChild(td);
      assignedList.appendChild(row);
      return;
    }

    assignedOrders.forEach(order => {
      const row = document.createElement("tr");

      row.append(
        cell(order.customer_name),
        cell(order.district),
        cell(order.driver_name || "Livreur non identifié"),
        cell(
          order.distance_km !== null
            ? order.distance_km + " km"
            : "Non renseignée"
        ),
        cell(
          order.driver_earning !== null
            ? order.driver_earning + " FCFA"
            : "Non calculé"
        ),
        cell(statusLabel(order.status))
      );

      assignedList.appendChild(row);
    });
  }

  async function loadAssignments() {
    showMessage("Chargement des données...");
    waitingList.innerHTML = "";
    assignedList.innerHTML = "";

    try {
      const [ordersResult, driversResult] = await Promise.all([
        client
          .from("delivery_orders")
          .select("*")
          .order("created_at", { ascending: false }),

        client
          .from("driver_profiles")
          .select("user_id, district, vehicle_type, status, is_available")
          .eq("status", "approved")
          .eq("is_available", true)
      ]);

      if (ordersResult.error) throw ordersResult.error;
      if (driversResult.error) throw driversResult.error;

      const orders = ordersResult.data || [];
      const drivers = driversResult.data || [];

      waitingOrders = orders.filter(
        order => order.status === "pending"
      );

      assignedOrders = orders.filter(
        order =>
          order.assigned_driver_id &&
          order.status !== "pending" &&
          order.status !== "cancelled"
      );

      availableDrivers = [];

      if (drivers.length > 0) {
        const ids = drivers.map(driver => driver.user_id);

        const { data: profiles, error } = await client
          .from("profiles")
          .select("id, first_name, last_name, phone")
          .in("id", ids);

        if (error) throw error;

        const profileMap = new Map(
          (profiles || []).map(profile => [profile.id, profile])
        );

        availableDrivers = drivers.map(driver => {
          const profile = profileMap.get(driver.user_id) || {};

          return {
            ...driver,
            name: [
              profile.first_name,
              profile.last_name
            ].filter(Boolean).join(" ") || "Livreur sans nom",
            phone: profile.phone || "Téléphone non renseigné"
          };
        });
      }

      const allDriversResult = await client
        .from("driver_profiles")
        .select("user_id")
        .eq("status", "approved");

      if (allDriversResult.error) throw allDriversResult.error;

      const allDriverIds = (allDriversResult.data || [])
        .map(driver => driver.user_id);

      let allProfiles = [];

      if (allDriverIds.length > 0) {
        const { data, error } = await client
          .from("profiles")
          .select("id, first_name, last_name")
          .in("id", allDriverIds);

        if (error) throw error;
        allProfiles = data || [];
      }

      const names = new Map(
        allProfiles.map(profile => [
          profile.id,
          [profile.first_name, profile.last_name]
            .filter(Boolean).join(" ") || "Livreur sans nom"
        ])
      );

      assignedOrders = assignedOrders.map(order => ({
        ...order,
        driver_name: names.get(order.assigned_driver_id) || "Livreur inconnu"
      }));

      updateCounters();
      renderWaitingOrders();
      renderAssignedOrders();

      if (waitingOrders.length === 0) {
        showMessage("Aucune commande en attente.");
      } else {
        message.style.display = "none";
      }

    } catch (error) {
      console.error("Erreur de chargement :", error);
      showMessage(
        "Impossible de charger les données : " + error.message,
        true
      );
    }
  }

  async function assignOrder(order, button) {
    if (availableDrivers.length === 0) {
      showMessage(
        "Aucun livreur approuvé et disponible actuellement.",
        true
      );
      return;
    }

    const choices = availableDrivers.map((driver, index) =>
      `${index + 1}. ${driver.name} — ${driver.phone} — ${driver.district || "Quartier non renseigné"}`
    );

    const answer = window.prompt(
      "Choisis le numéro du livreur :\n\n" + choices.join("\n")
    );

    if (answer === null) return;

    const selectedIndex = Number(answer) - 1;

    if (
      !Number.isInteger(selectedIndex) ||
      selectedIndex < 0 ||
      selectedIndex >= availableDrivers.length
    ) {
      showMessage("Numéro de livreur invalide.", true);
      return;
    }

    const driver = availableDrivers[selectedIndex];

    const distanceAnswer = window.prompt(
      "Saisis la distance du trajet en kilomètres.\n\n" +
      "Jusqu'à 9 km : 1 000 FCFA\n" +
      "Au-delà de 9 km : 1 500 FCFA"
    );

    if (distanceAnswer === null) return;

    const distance = Number(distanceAnswer.replace(",", "."));

    if (!Number.isFinite(distance) || distance <= 0) {
      showMessage("Distance invalide. Recommence.", true);
      return;
    }

    const earning = distance <= 9 ? 1000 : 1500;

    const confirmation = window.confirm(
      "CONFIRMATION DE L'ATTRIBUTION\n\n" +
      "Client : " + order.customer_name + "\n" +
      "Livreur : " + driver.name + "\n" +
      "Distance : " + distance + " km\n" +
      "Gain prévu : " + earning + " FCFA\n\n" +
      "Confirmer cette attribution ?"
    );

    if (!confirmation) return;

    button.disabled = true;
    button.textContent = "Attribution...";

    try {
      // Réserver d'abord le livreur.
      const { data: driverUpdate, error: driverError } = await client
        .from("driver_profiles")
        .update({ is_available: false })
        .eq("user_id", driver.user_id)
        .eq("status", "approved")
        .eq("is_available", true)
        .select("user_id");

      if (driverError) throw driverError;

      if (!driverUpdate || driverUpdate.length === 0) {
        throw new Error(
          "Ce livreur n'est plus disponible. Actualise la page."
        );
      }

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
        throw new Error(
          "La commande a déjà été modifiée. Actualise la page."
        );
      }

      showMessage(
        "Commande attribuée à " + driver.name +
        ". Gain prévu : " + earning + " FCFA."
      );

      await loadAssignments();

    } catch (error) {
      console.error("Erreur d'attribution :", error);

      // En cas d'échec, tenter de libérer le livreur.
      await client
        .from("driver_profiles")
        .update({ is_available: true })
        .eq("user_id", driver.user_id)
        .eq("status", "approved");

      showMessage(
        "Attribution non confirmée : " + error.message,
        true
      );

      button.disabled = false;
      button.textContent = "Attribuer";
      await loadAssignments();
    }
  }

  refreshButton.addEventListener("click", loadAssignments);

  loadAssignments();
});
