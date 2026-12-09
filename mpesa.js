
/* =========================================
   VINE BEAUTYSUITE - M-PESA PAYMENTS
   Safaricom Daraja STK Push integration
========================================= */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const supabase = window.vineSupabase;
    const invoiceSection = document.getElementById("invoices");

    if (!supabase || !invoiceSection) {
        console.error("VINE payment setup could not initialize.");
        return;
    }

    if (document.getElementById("vineMpesaPanel")) return;

    const panel = document.createElement("div");
    panel.id = "vineMpesaPanel";

    panel.style.cssText = `
        background: #ffffff;
        border: 1px solid #e5e7eb;
        border-radius: 15px;
        padding: 22px;
        margin: 20px 0;
        box-shadow: 0 5px 20px rgba(20,36,61,0.06);
        max-width: 650px;
    `;

    panel.innerHTML = `
        <h3 style="color:#14243d;margin:0 0 8px;">
            🟢 M-Pesa Payments
        </h3>

        <p style="color:#64748b;font-size:14px;margin-bottom:18px;">
            Request an M-Pesa payment directly from your customer's phone.
        </p>

        <form id="vineMpesaForm">

            <label style="display:block;font-weight:600;margin-bottom:6px;">
                Select Invoice
            </label>

            <select id="vineMpesaInvoice"
                style="width:100%;padding:12px;border:1px solid #d1d5db;border-radius:8px;margin-bottom:15px;">
                <option value="">Loading invoices...</option>
            </select>

            <label style="display:block;font-weight:600;margin-bottom:6px;">
                Customer Phone Number
            </label>

            <input id="vineMpesaPhone"
                type="tel"
                placeholder="07XXXXXXXX"
                required
                style="width:100%;padding:12px;border:1px solid #d1d5db;border-radius:8px;margin-bottom:15px;">

            <label style="display:block;font-weight:600;margin-bottom:6px;">
                Amount (Ksh)
            </label>

            <input id="vineMpesaAmount"
                type="number"
                min="1"
                step="1"
                required
                placeholder="Enter amount"
                style="width:100%;padding:12px;border:1px solid #d1d5db;border-radius:8px;margin-bottom:18px;">

            <button type="submit" id="vineMpesaButton"
                style="background:#25D366;color:white;border:0;padding:13px 20px;border-radius:9px;font-weight:700;cursor:pointer;width:100%;">
                Request M-Pesa Payment
            </button>

            <p id="vineMpesaMessage"
                style="margin-top:14px;font-size:14px;font-weight:600;">
            </p>

        </form>
    `;

    const existingForm = invoiceSection.querySelector("#invoiceFormPanel");

    if (existingForm) {
        existingForm.insertAdjacentElement("afterend", panel);
    } else {
        invoiceSection.prepend(panel);
    }

    const invoiceSelect = document.getElementById("vineMpesaInvoice");
    const phoneInput = document.getElementById("vineMpesaPhone");
    const amountInput = document.getElementById("vineMpesaAmount");
    const message = document.getElementById("vineMpesaMessage");
    const button = document.getElementById("vineMpesaButton");

    let invoices = [];

    async function loadInvoices() {
        invoiceSelect.innerHTML = '<option value="">Select an invoice</option>';

        const { data, error } = await supabase
            .from("invoices")
            .select("id, invoice_number, customer_name, customer_phone, balance")
            .order("created_at", { ascending: false });

        if (error) {
            invoiceSelect.innerHTML =
                '<option value="">Could not load invoices</option>';
            console.error(error);
            return;
        }

        invoices = (data || []).filter(
            invoice => Number(invoice.balance) > 0
        );

        invoices.forEach(invoice => {
            const option = document.createElement("option");
            option.value = invoice.id;
            option.textContent =
                `${invoice.invoice_number} - ${invoice.customer_name} - Ksh ${Number(invoice.balance).toFixed(2)}`;

            invoiceSelect.appendChild(option);
        });

        if (!invoices.length) {
            invoiceSelect.innerHTML =
                '<option value="">No unpaid invoices available</option>';
        }
    }

    // Refresh unpaid invoices after the callback updates an invoice balance.
    window.vineRefreshMpesaInvoices = loadInvoices;

    let paymentPollTimer = null;
    async function monitorPayment(checkoutRequestId) {
        let attempts = 0;
        if (paymentPollTimer) clearInterval(paymentPollTimer);
        paymentPollTimer = setInterval(async () => {
            attempts += 1;
            try {
                const { data: transaction, error } = await supabase
                    .from("mpesa_transactions")
                    .select("status, mpesa_receipt_number, result_description")
                    .eq("checkout_request_id", checkoutRequestId)
                    .maybeSingle();
                if (error) throw error;
                if (transaction?.status === "Successful") {
                    clearInterval(paymentPollTimer);
                    paymentPollTimer = null;
                    message.textContent = "Payment confirmed! M-Pesa receipt: " +
                        (transaction.mpesa_receipt_number || "recorded") +
                        ". The invoice balance has been refreshed.";
                    message.style.color = "#15803d";
                    await loadInvoices();
                    if (window.vineRefreshMpesaHistory) await window.vineRefreshMpesaHistory();
                    return;
                }
                if (transaction?.status === "Failed") {
                    clearInterval(paymentPollTimer);
                    paymentPollTimer = null;
                    message.textContent = transaction.result_description ||
                        "M-Pesa payment was not completed. You can try again.";
                    message.style.color = "#dc2626";
                    if (window.vineRefreshMpesaHistory) await window.vineRefreshMpesaHistory();
                    return;
                }
            } catch (pollError) {
                console.warn("VINE M-Pesa status check:", pollError);
            }
            if (attempts >= 12) {
                clearInterval(paymentPollTimer);
                paymentPollTimer = null;
                message.textContent = "Payment is still pending. Use Refresh in M-Pesa Payment History before requesting another payment.";
                message.style.color = "#b45309";
                if (window.vineRefreshMpesaHistory) await window.vineRefreshMpesaHistory();
            }
        }, 8000);
    }

    invoiceSelect.addEventListener("change", () => {
        const invoice = invoices.find(
            item => item.id === invoiceSelect.value
        );

        if (!invoice) return;

        phoneInput.value = invoice.customer_phone || "";
        amountInput.value = Math.floor(Number(invoice.balance));
    });

    document.getElementById("vineMpesaForm")
        .addEventListener("submit", async event => {

        event.preventDefault();

        const invoiceId = invoiceSelect.value;
        const phoneNumber = phoneInput.value.trim();
        const amount = Number(amountInput.value);

        if (!invoiceId) {
            message.textContent = "Please select an unpaid invoice.";
            message.style.color = "#dc2626";
            return;
        }

        if (!phoneNumber || !Number.isInteger(amount) || amount < 1) {
            message.textContent = "Enter a valid phone number and amount.";
            message.style.color = "#dc2626";
            return;
        }

        const selectedInvoice = invoices.find(
            item => item.id === invoiceId
        );

        if (!selectedInvoice || amount > Number(selectedInvoice.balance)) {
            message.textContent = "Amount cannot exceed the invoice balance.";
            message.style.color = "#dc2626";
            return;
        }

        button.disabled = true;
        button.textContent = "Sending payment request...";
        message.textContent = "Please wait...";
        message.style.color = "#64748b";

        try {
            const { data, error } = await supabase.functions.invoke(
                "mpesa-stk-push",
                {
                    body: {
                        invoiceId,
                        phoneNumber,
                        amount
                    }
                }
            );

            if (error) {
                throw new Error(
                    data?.error || error.message || "Payment request failed."
                );
            }

            if (!data || !data.success) {
                throw new Error(data?.error || "Payment request failed.");
            }

            message.textContent =
                "M-Pesa request accepted. Ask the customer to check their phone and enter their PIN. VINE is waiting for Safaricom's payment confirmation.";
            message.style.color = "#b45309";

            if (data.checkoutRequestId) monitorPayment(data.checkoutRequestId);
            if (window.vineRefreshMpesaHistory) await window.vineRefreshMpesaHistory();

        } catch (error) {
            console.error("VINE M-Pesa:", error);

            message.textContent =
                error.message || "Unable to request payment.";

            message.style.color = "#dc2626";

        } finally {
            button.disabled = false;
            button.textContent = "Request M-Pesa Payment";
        }
    });

    loadInvoices();
});
