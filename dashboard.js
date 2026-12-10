
/* =========================================
   3N SOS ADMIN — TABLEAU DE BORD
   Connexion Supabase + statistiques + graphique
========================================= */

(function () {
  "use strict";

  const supabaseClient = window.supabaseClient;

  let ordersChart = null;
  let dashboardStarted = false;
  let isLoading = false;

  const $ = (id) => document.getElementById(id);

  // Protection contre l'injection HTML
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function showMessage(message, type = "info") {
    const element = $("dashboardMessage");
    if (!element) return;

    element.textContent = message;
    element.dataset.type = type;
  }

  function formatDate(value) {
    if (!value) return "Date inconnue";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Date inconnue";
    }

    return date.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  function statusLabel(status) {
    const labels = {
      pending: "En attente",
      assigned: "Attribuée",
      accepted: "Acceptée",
      in_delivery: "En livraison",
      delivered: "Livrée",
      cancelled: "Annulée"
    };

    return labels[status] || status || "Inconnu";
  }

  function statusClass(status) {
    const classes = {
      pending: "pending",
      assigned: "assigned",
      accepted: "accepted",
      in_delivery: "in-progress",
      delivered: "delivered",
      cancelled: "cancelled"
    };

    return classes[status] || "unknown";
  }

  // Compter les résultats avec Supabase
  async function getCount(query) {
    const { count, error } = await query;

    if (error) throw error;

    return count ?? 0;
  }

  // Charger les statistiques
  async function loadStatistics() {
    const [
      totalOrders,
      pendingOrders,
      activeOrders,
      deliveredOrders,
      totalDrivers,
      approvedDrivers,
      pendingDrivers,
      availableDrivers
    ] = await Promise.all([

      getCount(
        supabaseClient
          .from("delivery_orders")
          .select("id", { count: "exact", head: true })
      ),

      getCount(
        supabaseClient
          .from("delivery_orders")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
      ),

      getCount(
        supabaseClient
          .from("delivery_orders")
          .select("id", { count: "exact", head: true })
          .in("status", ["assigned", "accepted", "in_delivery"])
      ),

      getCount(
        supabaseClient
          .from("delivery_orders")
          .select("id", { count: "exact", head: true })
          .eq("status", "delivered")
      ),

      getCount(
        supabaseClient
          .from("driver_profiles")
          .select("user_id", { count: "exact", head: true })
      ),

      getCount(
        supabaseClient
          .from("driver_profiles")
          .select("user_id", { count: "exact", head: true })
          .eq("status", "approved")
      ),

      getCount(
        supabaseClient
          .from("driver_profiles")
          .select("user_id", { count: "exact", head: true })
          .eq("status", "pending")
      ),

      getCount(
        supabaseClient
          .from("driver_profiles")
          .select("user_id", { count: "exact", head: true })
          .eq("status", "approved")
          .eq("is_available", true)
      )
    ]);

    $("totalOrders").textContent = totalOrders;
    $("pendingOrders").textContent = pendingOrders;
    $("activeOrders").textContent = activeOrders;
    $("deliveredOrders").textContent = deliveredOrders;

    $("totalDrivers").textContent = totalDrivers;
    $("approvedDrivers").textContent = approvedDrivers;
    $("pendingDrivers").textContent = pendingDrivers;

    const availableElement = $("availableDrivers");
    if (availableElement) {
      availableElement.textContent = availableDrivers;
    }
  }

  // Charger les six dernières commandes
  async function loadRecentOrders() {
    const tbody = $("recentOrders");

    const { data, error } = await supabaseClient
      .from("delivery_orders")
      .select("id, customer_name, delivery_address, status, created_at")
      .order("created_at", { ascending: false })
      .limit(6);

    if (error) throw error;

    if (!data || data.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">Aucune commande enregistrée pour le moment.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = data.map((order) => {
      const reference = order.id
        ? String(order.id).slice(0, 8).toUpperCase()
        : "—";

      const status = escapeHTML(order.status);

      return `
        <tr>
          <td>#${escapeHTML(reference)}</td>
          <td>${escapeHTML(order.customer_name)}</td>
          <td>${escapeHTML(order.delivery_address)}</td>
          <td>
            <span class="status-badge ${statusClass(status)}">
              ${escapeHTML(statusLabel(status))}
            </span>
          </td>
          <td>${escapeHTML(formatDate(order.created_at))}</td>
        </tr>
      `;
    }).join("");
  }

  // Préparer les sept derniers jours
  function getLastSevenDays() {
    const days = [];
    const today = new Date();

    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - i);

      const key = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
      ].join("-");

      days.push({
        key,
        label: date.toLocaleDateString("fr-FR", {
          weekday: "short",
          day: "numeric"
        }),
        total: 0
      });
    }

    return days;
  }

  // Graphique des commandes
  async function loadOrdersChart() {
    const chartMessage = $("chartMessage");

    if (typeof Chart === "undefined") {
      if (chartMessage) {
        chartMessage.textContent =
          "Le graphique ne peut pas être chargé. Vérifiez votre connexion.";
      }
      return;
    }

    const days = getLastSevenDays();

    const firstDay = new Date();
    firstDay.setHours(0, 0, 0, 0);
    firstDay.setDate(firstDay.getDate() - 6);

    const { data, error } = await supabaseClient
      .from("delivery_orders")
      .select("created_at")
      .gte("created_at", firstDay.toISOString());

    if (error) throw error;

    // Regrouper les commandes par jour
    (data || []).forEach((order) => {
      if (!order.created_at) return;

      const date = new Date(order.created_at);

      const key = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
      ].join("-");

      const day = days.find((item) => item.key === key);

      if (day) day.total++;
    });

    const canvas = $("ordersTrendChart");
    if (!canvas) return;

    if (ordersChart) {
      ordersChart.destroy();
    }

    ordersChart = new Chart(canvas, {
      type: "line",

      data: {
        labels: days.map((day) => day.label),

        datasets: [{
          label: "Commandes",
          data: days.map((day) => day.total),
          borderColor: "#087b49",
          backgroundColor: "rgba(8, 123, 73, 0.12)",
          borderWidth: 3,
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointHoverRadius: 7,
          pointBackgroundColor: "#087b49"
        }]
      },

      options: {
        responsive: true,
        maintainAspectRatio: false,

        plugins: {
          legend: {
            display: false
          },

          tooltip: {
            callbacks: {
              label: (context) =>
                `${context.parsed.y} commande(s)`
            }
          }
        },

        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              precision: 0
            },
            grid: {
              color: "rgba(0,0,0,0.06)"
            }
          },

          x: {
            grid: {
              display: false
            }
          }
        }
      }
    });

    if (chartMessage) {
      chartMessage.textContent = data.length
        ? "Évolution des commandes sur les sept derniers jours."
        : "Aucune commande enregistrée sur cette période.";
    }
  }

  // Actualisation générale
  async function loadDashboard() {
    if (isLoading) return;

    if (!supabaseClient) {
      showMessage(
        "Connexion Supabase introuvable. Vérifiez supabase.js.",
        "error"
      );
      return;
    }

    isLoading = true;

    const refreshButton = $("refreshButton");

    if (refreshButton) {
      refreshButton.disabled = true;
      refreshButton.textContent = "Chargement...";
    }

    showMessage("Actualisation des données...");

    try {
      await Promise.all([
        loadStatistics(),
        loadRecentOrders(),
        loadOrdersChart()
      ]);

      showMessage(
        "Tableau de bord actualisé avec succès.",
        "success"
      );

    } catch (error) {
      console.error("Erreur tableau de bord :", error);

      showMessage(
        "Impossible de charger certaines données. Vérifiez votre connexion et les autorisations Supabase.",
        "error"
      );

    } finally {
      isLoading = false;

      if (refreshButton) {
        refreshButton.disabled = false;
        refreshButton.textContent = "↻ Actualiser";
      }
    }
  }

  // Démarrage après autorisation administrateur
  document.addEventListener("adminAuthorized", () => {
    if (dashboardStarted) return;

    dashboardStarted = true;
    loadDashboard();
  });

  // Bouton d'actualisation
  document.addEventListener("DOMContentLoaded", () => {
    const refreshButton = $("refreshButton");

    if (refreshButton) {
      refreshButton.addEventListener("click", loadDashboard);
    }
  });

})();
