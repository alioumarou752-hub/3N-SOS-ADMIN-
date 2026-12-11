
document.addEventListener("adminAuthorized", () => {
  const client = window.supabaseClient;

  const driverList = document.getElementById("driverFinanceList");
  const historyList = document.getElementById("financeHistoryList");
  const message = document.getElementById("financeMessage");
  const refreshButton = document.getElementById("refreshFinance");

  if (!client || !driverList || !historyList || !message || !refreshButton) {
    console.error("Éléments du module financier introuvables.");
    return;
  }

  let financeRows = [];

  function formatMoney(value) {
    return Math.round(Number(value) || 0).toLocaleString("fr-FR") + " FCFA";
  }

  function formatDate(value) {
    if (!value) return "Non renseignée";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "Date inconnue"
      : date.toLocaleString("fr-FR");
  }

  function createCell(value) {
    const td = document.createElement("td");
    td.textContent =
      value === null || value === undefined || value === ""
        ? "Non renseigné"
        : String(value);
    return td;
  }

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.display = "block";
    message.style.color = isError ? "#b42318" : "#718078";
  }

  function renderDrivers(summary) {
    driverList.innerHTML = "";

    if (summary.length === 0) {
      const row = document.createElement("tr");
      const td = createCell("Aucun gain enregistré.");
      td.colSpan = 4;
      row.appendChild(td);
      driverList.appendChild(row);
      return;
    }

    summary.sort((a, b) => b.earnings - a.earnings);

    summary.forEach(driver => {
      const row = document.createElement("tr");

      row.append(
        createCell(driver.name),
        createCell(driver.count),
        createCell(driver.distance.toLocaleString("fr-FR") + " km"),
        createCell(formatMoney(driver.earnings))
      );

      driverList.appendChild(row);
    });
  }

  function renderHistory(rows) {
    historyList.innerHTML = "";

    if (rows.length === 0) {
      const row = document.createElement("tr");
      const td = createCell("Aucune livraison terminée.");
      td.colSpan = 6;
      row.appendChild(td);
      historyList.appendChild(row);
      return;
    }

    rows.forEach(order => {
      const row = document.createElement("tr");

      row.append(
        createCell(order.customer_name),
        createCell(order.driver_name),
        createCell(
          order.distance_km !== null
            ? order.distance_km + " km"
            : "Non renseignée"
        ),
        createCell(
          order.driver_earning !== null
            ? formatMoney(order.driver_earning)
            : "Non calculé"
        ),
        createCell(formatMoney(order.company_commission)),
        createCell(formatDate(order.updated_at || order.created_at))
      );

      historyList.appendChild(row);
    });
  }

  async function loadFinances() {
    showMessage("Chargement des données financières...");
    driverList.innerHTML = "";
    historyList.innerHTML = "";

    try {
      const { data: orders, error } = await client
        .from("delivery_orders")
        .select(`
          id,
          customer_name,
          assigned_driver_id,
          distance_km,
          driver_earning,
          company_commission,
          status,
          created_at,
          updated_at
        `)
        .eq("status", "delivered")
        .not("assigned_driver_id", "is", null)
        .order("updated_at", { ascending: false });

      if (error) throw error;

      financeRows = orders || [];

      const driverIds = [
        ...new Set(
          financeRows.map(order => order.assigned_driver_id)
        )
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

      const summaryMap = new Map();

      let totalDriverEarnings = 0;
      let totalCompanyRevenue = 0;
      let totalDistance = 0;
      let validEarningCount = 0;

      const history = financeRows.map(order => {
        const earning = Number(order.driver_earning || 0);
        const commission = Number(order.company_commission ?? 300);
        const distance = Number(order.distance_km || 0);
        const driverId = order.assigned_driver_id;

        totalDriverEarnings += earning;
        totalCompanyRevenue += commission;
        totalDistance += distance;

        if (order.driver_earning !== null) {
          validEarningCount++;
        }

        if (!summaryMap.has(driverId)) {
          summaryMap.set(driverId, {
            name: profileMap.get(driverId) || "Livreur inconnu",
            count: 0,
            distance: 0,
            earnings: 0
          });
        }

        const driver = summaryMap.get(driverId);

        driver.count++;
        driver.distance += distance;
        driver.earnings += earning;

        return {
          ...order,
          company_commission: commission,
          driver_name:
            profileMap.get(driverId) || "Livreur inconnu"
        };
      });

      const summary = [...summaryMap.values()];

      const averageEarning = validEarningCount > 0
        ? totalDriverEarnings / validEarningCount
        : 0;

      document.getElementById("totalCompanyRevenue").textContent =
        formatMoney(totalCompanyRevenue);

      document.getElementById("totalDriverEarnings").textContent =
        formatMoney(totalDriverEarnings);

      document.getElementById("completedDeliveries").textContent =
        financeRows.length.toLocaleString("fr-FR");

      document.getElementById("totalDistance").textContent =
        totalDistance.toLocaleString("fr-FR") + " km";

      document.getElementById("averageEarning").textContent =
        formatMoney(averageEarning);

      renderDrivers(summary);
      renderHistory(history);

      if (financeRows.length === 0) {
        showMessage("Aucune livraison terminée pour le moment.");
      } else {
        showMessage(
          "Données chargées : seules les livraisons terminées sont comptabilisées. Les revenus 3N SOS représentent les commissions calculées, pas les paiements encaissés."
        );
      }

    } catch (error) {
      console.error("Erreur financière :", error);

      showMessage(
        "Impossible de charger les finances : " + error.message,
        true
      );
    }
  }

  refreshButton.addEventListener("click", loadFinances);

  loadFinances();
});
