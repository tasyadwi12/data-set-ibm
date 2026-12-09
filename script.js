(() => {
  "use strict";

  const CSV_URL = "./200_sales_data.csv";
  const COLORS = ["#625bf6", "#31b9a2", "#ffae58", "#5a9cf5", "#f1789b", "#9a7cf8"];
  const REGION_NAMES = ["East", "North", "South", "West"];
  const REPRESENTATIVES = ["Alice", "Bob", "Charlie", "David", "Eve"];
  const CATEGORY_NAMES = ["Clothing", "Electronics", "Food", "Furniture"];
  const CUSTOMER_TYPES = ["New", "Returning"];
  const CHANNEL_NAMES = ["Online", "Retail"];
  const PAYMENT_METHODS = ["Bank Transfer", "Cash", "Credit Card"];

  const chartInstances = {};
  let salesRows = [];
  let rejectedRows = 0;

  const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const integerFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

  // Parse quoted CSV fields as well as ordinary comma-separated values.
  function parseCsv(text) {
    const records = [];
    let row = [];
    let field = "";
    let quoted = false;

    for (let i = 0; i < text.length; i += 1) {
      const character = text[i];
      if (character === '"') {
        if (quoted && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = !quoted;
        }
      } else if (character === "," && !quoted) {
        row.push(field.trim());
        field = "";
      } else if ((character === "\n" || character === "\r") && !quoted) {
        if (character === "\r" && text[i + 1] === "\n") i += 1;
        row.push(field.trim());
        if (row.some((value) => value !== "")) records.push(row);
        row = [];
        field = "";
      } else {
        field += character;
      }
    }

    if (field !== "" || row.length > 0) {
      row.push(field.trim());
      if (row.some((value) => value !== "")) records.push(row);
    }

    if (quoted) throw new Error("CSV memiliki tanda kutip yang tidak berpasangan.");
    if (records.length < 2) throw new Error("CSV tidak berisi baris transaksi.");

    const headers = records[0].map((header, index) =>
      (index === 0 ? header.replace(/^\uFEFF/, "") : header).trim()
    );

    return records.slice(1).map((values) => {
      const record = {};
      headers.forEach((header, index) => {
        if (header) record[header] = values[index] || "";
      });
      return record;
    });
  }

  function parseNumber(value) {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    const parsed = Number(String(value).replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseSaleDate(value) {
    const match = String(value || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return null;
    const date = new Date(Number(match[3]), Number(match[1]) - 1, Number(match[2]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function cleanRows(records) {
    let rejected = 0;
    const cleaned = [];

    records.forEach((record) => {
      const composite = String(record.Region_and_Sales_Rep || "").trim().split("-");
      const compositeRegion = REGION_NAMES.includes(composite[0]) ? composite[0] : "";
      const compositeRep = REPRESENTATIVES.includes(composite[1]) ? composite[1] : "";
      const rawRegion = String(record.wilayah || "").trim();
      const rawRep = String(record["Sales Report"] || "").trim();
      const region = REGION_NAMES.includes(rawRegion) ? rawRegion : compositeRegion;
      const representative = REPRESENTATIVES.includes(rawRep) ? rawRep : compositeRep;
      const revenue = parseNumber(record.Sales_Amount);
      const quantity = parseNumber(record.Quantity_Sold);
      const discount = parseNumber(record.Discount);
      const date = parseSaleDate(record.Sale_Date);
      const category = String(record.Product_Category || "").trim();
      const customerType = String(record.Customer_Type || "").trim();
      const channel = String(record.Sales_Channel || "").trim();
      const paymentMethod = String(record.Payment_Method || "").trim();

      const complete =
        date &&
        revenue !== null &&
        quantity !== null &&
        discount !== null &&
        region &&
        representative &&
        CATEGORY_NAMES.includes(category) &&
        CUSTOMER_TYPES.includes(customerType) &&
        CHANNEL_NAMES.includes(channel) &&
        PAYMENT_METHODS.includes(paymentMethod);

      if (!complete) {
        rejected += 1;
        return;
      }

      cleaned.push({
        id: String(record.Product_ID || "").trim(),
        date,
        revenue,
        quantity,
        discount,
        region,
        representative,
        category,
        customerType,
        channel,
        paymentMethod,
      });
    });

    rejectedRows = rejected;
    return cleaned;
  }

  function populateSelect(id, values) {
    const select = document.getElementById(id);
    values.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    });
  }

  function getFilteredRows() {
    const filters = {
      region: document.getElementById("filter-region").value,
      category: document.getElementById("filter-category").value,
      customerType: document.getElementById("filter-customer").value,
      channel: document.getElementById("filter-channel").value,
    };

    return salesRows.filter((row) =>
      (!filters.region || row.region === filters.region) &&
      (!filters.category || row.category === filters.category) &&
      (!filters.customerType || row.customerType === filters.customerType) &&
      (!filters.channel || row.channel === filters.channel)
    );
  }

  function sumBy(rows, key, valueKey) {
    return rows.reduce((totals, row) => {
      totals[row[key]] = (totals[row[key]] || 0) + (valueKey ? row[valueKey] : 1);
      return totals;
    }, {});
  }

  function sortedEntries(totals, preferredOrder) {
    const labels = preferredOrder
      ? preferredOrder.filter((label) => Object.prototype.hasOwnProperty.call(totals, label))
      : Object.keys(totals).sort((a, b) => a.localeCompare(b));
    return { labels, values: labels.map((label) => totals[label]) };
  }

  function showNoDataMessage(message, isError) {
    const element = document.getElementById("status-message");
    element.textContent = message;
    element.className = `mb-5 rounded-xl border px-4 py-3 text-sm ${
      isError
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-amber-200 bg-amber-50 text-amber-800"
    }`;
  }

  function hideStatusMessage() {
    const element = document.getElementById("status-message");
    element.textContent = "";
    element.className = "mb-5 hidden rounded-xl border px-4 py-3 text-sm";
  }

  function chartOptions(extra = {}) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: extra.indexAxis,
      animation: { duration: 350 },
      plugins: {
        legend: {
          display: extra.legend === true,
          position: "bottom",
          labels: { usePointStyle: true, pointStyle: "circle", padding: 18, color: "#778198", font: { size: 11 } },
        },
        tooltip: {
          backgroundColor: "#172033",
          padding: 11,
          cornerRadius: 9,
          titleFont: { weight: "600" },
          callbacks: extra.tooltipCallbacks || {},
        },
      },
      scales: extra.scales,
    };
  }

  function renderChart(id, config) {
    if (chartInstances[id]) chartInstances[id].destroy();
    chartInstances[id] = new Chart(document.getElementById(id), config);
  }

  function renderDashboard(rows) {
    const totalRevenue = rows.reduce((total, row) => total + row.revenue, 0);
    const totalQuantity = rows.reduce((total, row) => total + row.quantity, 0);
    const averageDiscount = rows.length
      ? rows.reduce((total, row) => total + row.discount, 0) / rows.length
      : 0;

    document.getElementById("kpi-revenue").textContent = numberFormat.format(totalRevenue);
    document.getElementById("kpi-transactions").textContent = integerFormat.format(rows.length);
    document.getElementById("kpi-quantity").textContent = integerFormat.format(totalQuantity);
    document.getElementById("kpi-discount").textContent = `${(averageDiscount * 100).toFixed(1)}%`;
    document.getElementById("data-summary").textContent =
      `${integerFormat.format(rows.length)} transaksi ditampilkan` +
      ` · ${integerFormat.format(rejectedRows)} baris CSV tidak lengkap/valid diabaikan`;

    if (!rows.length) {
      Object.keys(chartInstances).forEach((id) => {
        chartInstances[id].destroy();
        delete chartInstances[id];
      });
      showNoDataMessage("Tidak ada transaksi yang cocok dengan kombinasi filter ini.", false);
      return;
    }
    hideStatusMessage();

    const moneyAxis = {
      beginAtZero: true,
      grid: { color: "#f0f2f7", drawBorder: false },
      ticks: { color: "#8a93a6", font: { size: 10 }, callback: (value) => numberFormat.format(value) },
    };
    const countAxis = {
      beginAtZero: true,
      grid: { color: "#f0f2f7", drawBorder: false },
      ticks: { color: "#8a93a6", font: { size: 10 } },
    };
    const noGridAxis = { grid: { display: false, drawBorder: false }, ticks: { color: "#778198", font: { size: 10 } } };

    const monthTotals = {};
    rows.forEach((row) => {
      const month = `${row.date.getFullYear()}-${String(row.date.getMonth() + 1).padStart(2, "0")}`;
      monthTotals[month] = (monthTotals[month] || 0) + row.revenue;
    });
    const months = Object.keys(monthTotals).sort();
    const monthLabels = months.map((month) =>
      new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)
        .toLocaleDateString("en-US", { month: "short", year: "2-digit" })
    );

    renderChart("sales-trend", {
      type: "line",
      data: {
        labels: monthLabels,
        datasets: [{
          label: "Revenue",
          data: months.map((month) => monthTotals[month]),
          borderColor: COLORS[0],
          backgroundColor: "rgba(98, 91, 246, 0.10)",
          fill: true,
          tension: 0.36,
          pointRadius: 3,
          pointHoverRadius: 6,
          pointBackgroundColor: "#fff",
          pointBorderWidth: 2,
        }],
      },
      options: chartOptions({ scales: { x: noGridAxis, y: moneyAxis }, tooltipCallbacks: { label: (context) => ` Revenue: ${numberFormat.format(context.parsed.y)}` } }),
    });

    const region = sortedEntries(sumBy(rows, "region", "revenue"), REGION_NAMES);
    renderChart("region-revenue", {
      type: "polarArea",
      data: {
        labels: region.labels,
        datasets: [{
          data: region.values,
          backgroundColor: region.labels.map((_, index) => COLORS[index % COLORS.length]),
          borderColor: "#fff",
          borderWidth: 2,
          hoverBorderWidth: 3,
        }],
      },
      options: chartOptions({
        legend: true,
        scales: {
          r: {
            beginAtZero: true,
            grid: { color: "#f0f2f7" },
            angleLines: { color: "#e9edf4" },
            ticks: {
              color: "#8a93a6",
              font: { size: 9 },
              backdropColor: "transparent",
              callback: (value) => numberFormat.format(value),
            },
          },
        },
        tooltipCallbacks: {
          label: (context) => ` Revenue: ${numberFormat.format(context.parsed.r)}`,
        },
      }),
    });

    const categories = sortedEntries(sumBy(rows, "category", "revenue"), CATEGORY_NAMES);
    renderChart("category-revenue", {
      type: "bar",
      data: { labels: categories.labels, datasets: [{ data: categories.values, backgroundColor: COLORS.slice(0, categories.labels.length), borderRadius: 7, maxBarThickness: 34 }] },
      options: chartOptions({ indexAxis: "y", scales: { x: moneyAxis, y: noGridAxis } }),
    });

    const reps = sortedEntries(sumBy(rows, "representative", "revenue"), REPRESENTATIVES);
    renderChart("rep-sales", {
      type: "bar",
      data: { labels: reps.labels, datasets: [{ data: reps.values, backgroundColor: COLORS[3], borderRadius: 7, maxBarThickness: 34 }] },
      options: chartOptions({ scales: { x: noGridAxis, y: moneyAxis } }),
    });

    const doughnutConfig = (labels, values) => ({
      type: "doughnut",
      data: {
        labels,
        datasets: [{ data: values, backgroundColor: COLORS.slice(0, labels.length), borderColor: "#fff", borderWidth: 3, hoverOffset: 6 }],
      },
      options: chartOptions({
        legend: true,
        scales: {},
        tooltipCallbacks: { label: (context) => ` ${context.label}: ${integerFormat.format(context.parsed)} transaksi` },
      }),
    });

    const customers = sortedEntries(sumBy(rows, "customerType"), CUSTOMER_TYPES);
    renderChart("customer-type", doughnutConfig(customers.labels, customers.values));
    const payments = sortedEntries(sumBy(rows, "paymentMethod"), PAYMENT_METHODS);
    renderChart("payment-method", doughnutConfig(payments.labels, payments.values));
    const channels = sortedEntries(sumBy(rows, "channel"), CHANNEL_NAMES);
    renderChart("sales-channel", doughnutConfig(channels.labels, channels.values));

    renderChart("discount-sales", {
      type: "scatter",
      data: {
        datasets: [{
          label: "Transaksi",
          data: rows.map((row) => ({ x: row.discount * 100, y: row.revenue, transaction: row.id })),
          backgroundColor: "rgba(98, 91, 246, 0.55)",
          borderColor: "rgba(98, 91, 246, 0.8)",
          pointRadius: 4,
          pointHoverRadius: 6,
        }],
      },
      options: chartOptions({
        scales: {
          x: { ...countAxis, title: { display: true, text: "Discount (%)", color: "#778198", font: { size: 10 } } },
          y: { ...moneyAxis, title: { display: true, text: "Sales amount", color: "#778198", font: { size: 10 } } },
        },
        tooltipCallbacks: {
          label: (context) => ` Discount: ${context.parsed.x.toFixed(1)}% · Sales: ${numberFormat.format(context.parsed.y)}`,
        },
      }),
    });

    const topRows = [...rows].sort((a, b) => b.revenue - a.revenue).slice(0, 10).reverse();
    renderChart("top-sales", {
      type: "bar",
      data: {
        labels: topRows.map((row) => `#${row.id || "—"} · ${row.region}`),
        datasets: [{ data: topRows.map((row) => row.revenue), backgroundColor: COLORS[1], borderRadius: 6, maxBarThickness: 20 }],
      },
      options: chartOptions({ indexAxis: "y", scales: { x: moneyAxis, y: noGridAxis } }),
    });

    const quantities = sortedEntries(sumBy(rows, "category", "quantity"), CATEGORY_NAMES);
    renderChart("quantity-category", {
      type: "bar",
      data: { labels: quantities.labels, datasets: [{ data: quantities.values, backgroundColor: COLORS[2], borderRadius: 7, maxBarThickness: 34 }] },
      options: chartOptions({ scales: { x: noGridAxis, y: countAxis } }),
    });
  }

  function initializeFilters() {
    populateSelect("filter-region", REGION_NAMES);
    populateSelect("filter-category", CATEGORY_NAMES);
    populateSelect("filter-customer", CUSTOMER_TYPES);
    populateSelect("filter-channel", CHANNEL_NAMES);

    ["filter-region", "filter-category", "filter-customer", "filter-channel"].forEach((id) => {
      document.getElementById(id).addEventListener("change", () => renderDashboard(getFilteredRows()));
    });

    document.getElementById("reset-filters").addEventListener("click", () => {
      ["filter-region", "filter-category", "filter-customer", "filter-channel"].forEach((id) => {
        document.getElementById(id).value = "";
      });
      renderDashboard(getFilteredRows());
    });
  }

  async function loadDashboard() {
    try {
      const response = await fetch(CSV_URL);
      if (!response.ok) throw new Error(`CSV tidak dapat dimuat (HTTP ${response.status}).`);
      salesRows = cleanRows(parseCsv(await response.text()));
      if (!salesRows.length) throw new Error("Tidak ada baris CSV yang memiliki data lengkap untuk dashboard.");
      initializeFilters();
      renderDashboard(salesRows);
    } catch (error) {
      showNoDataMessage(
        `Gagal memuat dashboard: ${error.message} Pastikan file CSV berada di folder yang sama dan buka halaman melalui local web server (bukan file://).`,
        true
      );
      document.getElementById("data-summary").textContent = "Data belum tersedia.";
      ["kpi-revenue", "kpi-transactions", "kpi-quantity", "kpi-discount"].forEach((id) => {
        document.getElementById(id).textContent = "—";
      });
    }
  }

  loadDashboard();
})();
