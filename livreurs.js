document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const list = document.getElementById("driversList");
  const message = document.getElementById("driversMessage");
  const searchInput = document.getElementById("driverSearch");
  const statusFilter = document.getElementById("driverStatusFilter");
  const refreshButton = document.getElementById("refreshDrivers");

  let allDrivers = [];

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.display = "block";
    message.style.color = isError ? "#b42318" : "#16833b";
  }

  function statusText(status) {
    const labels = {
      pending: "En attente",
      approved: "Approuvé",
      suspended: "Suspendu"
    };

    return labels[status] || "Inconnu";
  }

  function updateCounters() {
    document.getElementById("driversTotal").textContent =
      allDrivers.length;

    document.getElementById("driversPending").textContent =
      allDrivers.filter(d => d.status === "pending").length;

    document.getElementById("driversApproved").textContent =
      allDrivers.filter(d => d.status === "approved").length;

    document.getElementById("driversSuspended").textContent =
      allDrivers.filter(d => d.status === "suspended").length;
  }

  function createCell(text) {
    const cell = document.createElement("td");
    cell.textContent = text || "Non renseigné";
    return cell;
  }

  function createActionButton(text, className, userId, action) {
    const button = document.createElement("button");

    button.className = "driver-action " + className;
    button.textContent = text;
    button.dataset.id = userId;
    button.dataset.action = action;

    return button;
  }

  function renderDrivers() {
    const search = searchInput.value.trim().toLowerCase();
    const filter = statusFilter.value;

    const filtered = allDrivers.filter(driver => {
      const fullName = (
        (driver.first_name || "") + " " +
        (driver.last_name || "")
      ).toLowerCase();

      const matchesSearch =
        fullName.includes(search) ||
        (driver.phone || "").toLowerCase().includes(search) ||
        (driver.district || "").toLowerCase().includes(search);

      const matchesStatus =
        filter === "all" || driver.status === filter;

      return matchesSearch && matchesStatus;
    });

    list.innerHTML = "";

    if (filtered.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");

      cell.colSpan = 7;
      cell.textContent = "Aucun livreur correspondant.";

      row.appendChild(cell);
      list.appendChild(row);
      return;
    }

    filtered.forEach(driver => {
      const row = document.createElement("tr");

      const nameCell = createCell(
        [driver.first_name, driver.last_name]
          .filter(Boolean)
          .join(" ") || "Livreur sans nom"
      );

      const phoneCell = createCell(driver.phone);
      const districtCell = createCell(driver.district);

      const vehicleCell = createCell(
        driver.vehicle_type === "Moto"
          ? "Moto"
          : driver.vehicle_type
      );

      const availabilityCell = createCell(
        driver.status !== "approved"
          ? "Non disponible"
          : driver.is_available
            ? "Disponible"
            : "Indisponible"
      );

      const statusCell = document.createElement("td");
      const statusBadge = document.createElement("span");

      statusBadge.className =
        "order-status " +
        (driver.status === "approved"
          ? "delivered"
          : driver.status === "suspended"
            ? "cancelled"
            : "pending");

      statusBadge.textContent = statusText(driver.status);
      statusCell.appendChild(statusBadge);

      const actionsCell = document.createElement("td");
      actionsCell.className = "driver-actions";

      if (driver.status === "pending") {
        actionsCell.appendChild(
          createActionButton(
            "Approuver",
            "approve",
            driver.user_id,
            "approve"
          )
        );
      }

      if (driver.status === "approved") {
        if (driver.is_available) {
          actionsCell.appendChild(
            createActionButton(
              "Rendre indisponible",
              "suspend",
              driver.user_id,
              "unavailable"
            )
          );
        } else {
          actionsCell.appendChild(
            createActionButton(
              "Rendre disponible",
              "approve",
              driver.user_id,
              "available"
            )
          );
        }

        actionsCell.appendChild(
          createActionButton(
            "Suspendre",
            "suspend",
            driver.user_id,
            "suspend"
          )
        );
      }

      if (driver.status === "suspended") {
        actionsCell.appendChild(
          createActionButton(
            "Réactiver",
            "approve",
            driver.user_id,
            "restore"
          )
        );
      }

      row.append(
        nameCell,
        phoneCell,
        districtCell,
        vehicleCell,
        availabilityCell,
        statusCell,
        actionsCell
      );

      list.appendChild(row);
    });
  }

  async function loadDrivers() {
    refreshButton.disabled = true;
    showMessage("Chargement des livreurs...");
    list.innerHTML = "";

    try {
      const { data: driverRows, error: driverError } =
        await client
          .from("driver_profiles")
          .select("user_id, district, vehicle_type, status, is_available")
          .order("created_at", { ascending: false });

      if (driverError) throw driverError;

      if (!driverRows || driverRows.length === 0) {
        allDrivers = [];
        updateCounters();
        renderDrivers();
        showMessage("Aucun livreur inscrit pour le moment.");
        return;
      }

      const userIds = driverRows.map(driver => driver.user_id);

      const { data: profiles, error: profileError } =
        await client
          .from("profiles")
          .select("id, first_name, last_name, phone")
          .in("id", userIds);

      if (profileError) throw profileError;

      const profileMap = new Map(
        (profiles || []).map(profile => [profile.id, profile])
      );

      allDrivers = driverRows.map(driver => {
        const profile = profileMap.get(driver.user_id) || {};

        return {
          ...driver,
          first_name: profile.first_name || "",
          last_name: profile.last_name || "",
          phone: profile.phone || ""
        };
      });

      updateCounters();
      renderDrivers();
      message.style.display = "none";

    } catch (error) {
      console.error("Erreur de chargement :", error);

      showMessage(
        "Impossible de charger les livreurs : " + error.message,
        true
      );
    } finally {
      refreshButton.disabled = false;
    }
  }

  list.addEventListener("click", async event => {
    const button = event.target.closest("button[data-id][data-action]");

    if (!button) return;

    const userId = button.dataset.id;
    const action = button.dataset.action;

    const driver = allDrivers.find(
      item => item.user_id === userId
    );

    if (!driver) return;

    let updateData = {};
    let confirmation = "";

    if (action === "approve") {
      updateData = {
        status: "approved",
        is_available: false
      };

      confirmation =
        "Confirmer l'approbation de ce livreur ?";
    }

    if (action === "restore") {
      updateData = {
        status: "approved",
        is_available: false
      };

      confirmation =
        "Réactiver ce livreur ? Il sera initialement indisponible.";
    }

    if (action === "suspend") {
      updateData = {
        status: "suspended",
        is_available: false
      };

      confirmation =
        "Confirmer la suspension de ce livreur ?";
    }

    if (action === "available") {
      updateData = {
        is_available: true
      };

      confirmation =
        "Rendre ce livreur disponible pour recevoir des commandes ?";
    }

    if (action === "unavailable") {
      updateData = {
        is_available: false
      };

      confirmation =
        "Rendre ce livreur indisponible ?";
    }

    if (!window.confirm(confirmation)) return;

    button.disabled = true;
    button.textContent = "Traitement...";

    try {
      const { error } = await client
        .from("driver_profiles")
        .update(updateData)
        .eq("user_id", userId);

      if (error) throw error;

      showMessage("Modification enregistrée avec succès.");

      await loadDrivers();

    } catch (error) {
      console.error("Erreur de modification :", error);

      showMessage(
        "Modification impossible : " + error.message,
        true
      );

      button.disabled = false;
      renderDrivers();
    }
  });

  searchInput.addEventListener("input", renderDrivers);
  statusFilter.addEventListener("change", renderDrivers);
  refreshButton.addEventListener("click", loadDrivers);

  loadDrivers();
});