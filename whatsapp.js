/* =========================================
   VINE BEAUTYSUITE - WHATSAPP INVOICE SHARING
   Shares the latest saved invoice with a customer
========================================= */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const supabase = window.vineSupabase;

    if (!supabase) {
        console.error("VINE Supabase connection not found.");
        return;
    }

    const invoiceSection = document.getElementById("invoices");

    if (!invoiceSection) {
        console.error("VINE invoice section not found.");
        return;
    }

    if (document.getElementById("vineWhatsAppShare")) return;

    const button = document.createElement("button");

    button.id = "vineWhatsAppShare";
    button.type = "button";
    button.innerHTML = "🟢 Share Latest Invoice via WhatsApp";

    button.style.cssText = `
        background: #25D366;
        color: white;
        border: none;
        padding: 12px 20px;
        border-radius: 9px;
        font-weight: 700;
        cursor: pointer;
        margin: 12px 0 18px;
        font-size: 14px;
    `;

    const heading = invoiceSection.querySelector("h1, h2, h3");

    if (heading) {
        heading.insertAdjacentElement("afterend", button);
    } else {
        invoiceSection.prepend(button);
    }

    button.addEventListener("click", async () => {
        const originalText = button.innerHTML;

        try {
            button.disabled = true;
            button.innerHTML = "Preparing invoice...";

            const {
                data: { user },
                error: authError
            } = await supabase.auth.getUser();

            if (authError || !user) {
                throw new Error("Please log in again.");
            }

            const { data: business, error: businessError } =
                await supabase
                    .from("businesses")
                    .select("id, name")
                    .eq("owner_id", user.id)
                    .single();

            if (businessError || !business) {
                throw new Error("Your business account could not be found.");
            }

            const { data: invoice, error: invoiceError } =
                await supabase
                    .from("invoices")
                    .select("*")
                    .eq("business_id", business.id)
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle();

            if (invoiceError || !invoice) {
                throw new Error("No saved invoices were found.");
            }

            if (!invoice.customer_phone) {
                throw new Error("This invoice has no customer phone number.");
            }

            let phone = String(invoice.customer_phone).replace(/\D/g, "");

            if (phone.startsWith("0")) {
                phone = "254" + phone.substring(1);
            } else if (phone.startsWith("7") || phone.startsWith("1")) {
                phone = "254" + phone;
            }

            if (!phone.startsWith("254") || phone.length !== 12) {
                throw new Error("The customer's phone number is invalid.");
            }

            const money = value =>
                "Ksh " + Number(value || 0).toLocaleString("en-KE", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                });

            const message = [
                `Hello ${invoice.customer_name},`,
                "",
                `Thank you for choosing ${business.name || "VINE BeautySuite"}.`,
                "",
                "Here is your invoice:",
                `Invoice Number: ${invoice.invoice_number}`,
                `Description: ${invoice.description}`,
                `Quantity: ${invoice.quantity}`,
                `Subtotal: ${money(invoice.subtotal)}`,
                `Discount: ${money(invoice.discount)}`,
                `Total: ${money(invoice.total)}`,
                `Amount Paid: ${money(invoice.amount_paid)}`,
                `Balance: ${money(invoice.balance)}`,
                `Payment Status: ${invoice.payment_status}`,
                "",
                "Thank you for your business!"
            ].join("\n");

            const whatsappURL =
                "https://wa.me/" + phone +
                "?text=" + encodeURIComponent(message);

            window.open(whatsappURL, "_blank", "noopener,noreferrer");

        } catch (error) {
            alert(error.message || "Unable to share invoice.");
        } finally {
            button.disabled = false;
            button.innerHTML = originalText;
        }
    });
});