
/* =========================================
   VINE BEAUTYSUITE
   M-PESA PAYMENT HISTORY & RECONCILIATION
========================================= */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const supabase = window.vineSupabase;
    const invoiceSection = document.getElementById("invoices");

    if (!supabase || !invoiceSection) {
        console.error("VINE payment history could not initialize.");
        return;
    }

    if (document.getElementById("vineMpesaHistory")) return;

    const panel = document.createElement("div");
    panel.id = "vineMpesaHistory";

    panel.style.cssText = `
        background:#fff;
        border:1px solid #e5e7eb;
        border-radius:15px;
        padding:22px;
        margin:24px 0;
        box-shadow:0 5px 20px rgba(20,36,61,.05);
    `;

    panel.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px;">
            <div>
                <h3 style="color:#14243d;margin:0 0 5px;">M-Pesa Payment History</h3>
                <p style="color:#64748b;font-size:13px;margin:0;">
                    Track and reconcile your M-Pesa transactions.
                </p>
            </div>
            <button id="vineMpesaRefresh"
                style="background:#14243d;color:white;border:0;padding:11px 16px;border-radius:8px;cursor:pointer;font-weight:600;">
                ↻ Refresh
            </button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:18px;">
            <div style="background:#f0fdf4;padding:15px;border-radius:10px;">
                <small style="color:#166534;">Successful</small>
                <h3 id="vineMpesaSuccessful" style="margin:7px 0;color:#166534;">0</h3>
                <small id="vineMpesaSuccessfulAmount">Ksh 0.00</small>
            </div>
            <div style="background:#fffbeb;padding:15px;border-radius:10px;">
                <small style="color:#92400e;">Pending</small>
                <h3 id="vineMpesaPending" style="margin:7px 0;color:#92400e;">0</h3>
            </div>
            <div style="background:#fef2f2;padding:15px;border-radius:10px;">
                <small style="color:#991b1b;">Failed</small>
                <h3 id="vineMpesaFailed" style="margin:7px 0;color:#991b1b;">0</h3>
            </div>
            <div style="background:#eff6ff;padding:15px;border-radius:10px;">
                <small style="color:#1e40af;">Total Transactions</small>
                <h3 id="vineMpesaTotal" style="margin:7px 0;color:#1e40af;">0</h3>
            </div>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
            <input id="vineMpesaSearch"
                type="search"
                placeholder="Search phone or receipt number..."
                style="flex:1;min-width:200px;padding:11px;border:1px solid #d1d5db;border-radius:8px;">

            <select id="vineMpesaFilter"
                style="padding:11px;border:1px solid #d1d5db;border-radius:8px;">
                <option value="All">All statuses</option>
                <option value="Successful">Successful</option>
                <option value="Pending">Pending</option>
                <option value="Failed">Failed</option>
            </select>
        </div>

        <p id="vineMpesaHistoryMessage"
            style="font-size:13px;color:#64748b;"></p>

        <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;min-width:700px;">
                <thead>
                    <tr style="background:#f8fafc;text-align:left;">
                        <th style="padding:12px;">Date</th>
                        <th style="padding:12px;">Phone</th>
                        <th style="padding:12px;">Receipt</th>
                        <th style="padding:12px;">Amount</th>
                        <th style="padding:12px;">Status</th>
                    </tr>
                </thead>
                <tbody id="vineMpesaHistoryRows">
                    <tr>
                        <td colspan="5" style="padding:20px;text-align:center;">
                            Loading transactions...
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;

    const paymentPanel = document.getElementById("vineMpesaPanel");

    if (paymentPanel) {
        paymentPanel.insertAdjacentElement("afterend", panel);
    } else {
        invoiceSection.appendChild(panel);
    }

    let transactions = [];

    const money = value =>
        "Ksh " + Number(value || 0).toLocaleString("en-KE", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    const escapeHTML = value =>
        String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);

    function renderTransactions() {
        const search = document
            .getElementById("vineMpesaSearch")
            .value.toLowerCase().trim();

        const filter = document.getElementById("vineMpesaFilter").value;

        const filtered = transactions.filter(transaction => {
            const matchesStatus =
                filter === "All" || transaction.status === filter;

            const matchesSearch =
                String(transaction.phone_number || "").toLowerCase().includes(search) ||
                String(transaction.mpesa_receipt_number || "").toLowerCase().includes(search) ||
                String(transaction.checkout_request_id || "").toLowerCase().includes(search);

            return matchesStatus && matchesSearch;
        });

        const successful = transactions.filter(t => t.status === "Successful");
        const pending = transactions.filter(t => t.status === "Pending");
        const failed = transactions.filter(t => t.status === "Failed");

        document.getElementById("vineMpesaSuccessful").textContent =
            successful.length;

        document.getElementById("vineMpesaSuccessfulAmount").textContent =
            money(successful.reduce((sum, t) => sum + Number(t.amount || 0), 0));

        document.getElementById("vineMpesaPending").textContent =
            pending.length;

        document.getElementById("vineMpesaFailed").textContent =
            failed.length;

        document.getElementById("vineMpesaTotal").textContent =
            transactions.length;

        const tbody = document.getElementById("vineMpesaHistoryRows");

        if (!filtered.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="padding:25px;text-align:center;color:#64748b;">
                        No matching transactions found.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = filtered.map(transaction => {
            const date = transaction.transaction_date || transaction.created_at;

            const formattedDate = date
                ? new Date(date).toLocaleString("en-KE")
                : "Not available";

            const colors = {
                Successful: "#15803d",
                Pending: "#b45309",
                Failed: "#dc2626"
            };

            const statusColor = colors[transaction.status] || "#64748b";

            return `
                <tr style="border-top:1px solid #e5e7eb;">
                    <td style="padding:12px;">${escapeHTML(formattedDate)}</td>
                    <td style="padding:12px;">${escapeHTML(transaction.phone_number)}</td>
                    <td style="padding:12px;">${escapeHTML(transaction.mpesa_receipt_number || transaction.checkout_request_id || "Pending")}</td>
                    <td style="padding:12px;font-weight:600;">${money(transaction.amount)}</td>
                    <td style="padding:12px;">
                        <span style="background:${statusColor}18;color:${statusColor};padding:6px 10px;border-radius:20px;font-size:12px;font-weight:700;">
                            ${escapeHTML(transaction.status)}
                        </span>
                    </td>
                </tr>
            `;
        }).join("");
    }

    async function loadHistory() {
        const message = document.getElementById("vineMpesaHistoryMessage");
        const tbody = document.getElementById("vineMpesaHistoryRows");

        message.textContent = "Loading payment history...";

        const { data, error } = await supabase
            .from("mpesa_transactions")
            .select("id, phone_number, amount, checkout_request_id, mpesa_receipt_number, status, transaction_date, created_at")
            .order("created_at", { ascending: false });

        if (error) {
            console.error("M-Pesa history error:", error);
            message.textContent = "Could not load transactions. Check your connection and permissions.";
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="padding:20px;text-align:center;color:#dc2626;">
                        Unable to load payment history.
                    </td>
                </tr>
            `;
            return;
        }

        transactions = data || [];
        message.textContent = `${transactions.length} transaction(s) found.`;

        renderTransactions();
    }

    document.getElementById("vineMpesaRefresh")
        .addEventListener("click", loadHistory);

    document.getElementById("vineMpesaSearch")
        .addEventListener("input", renderTransactions);

    document.getElementById("vineMpesaFilter")
        .addEventListener("change", renderTransactions);

    loadHistory();
});
