 
/* =====================================================
   VINE BEAUTYSUITE
   SUBSCRIPTIONS + EXPIRY DETECTION
   Manual M-Pesa workflow preserved
===================================================== */

(function () {
    "use strict";

    const db = window.vineSupabase;

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function formatDate(value) {
        if (!value) return "Not set";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "Not set";

        return date.toLocaleDateString("en-KE", {
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    }

    function getEffectiveStatus(subscription) {
        if (!subscription) return "No subscription";

        const status = String(subscription.status || "")
            .trim()
            .toLowerCase();

        if (status !== "active") {
            return status
                ? status.charAt(0).toUpperCase() + status.slice(1)
                : "Unknown";
        }

        if (subscription.ends_at) {
            const expiry = new Date(subscription.ends_at);

            if (!Number.isNaN(expiry.getTime()) && expiry < new Date()) {
                return "Expired";
            }
        }

        return "Active";
    }

    function showSubscriptionPage() {
        const allPages = document.querySelectorAll(".page-section");
        const subscriptionPage = document.getElementById("subscriptions");

        if (!subscriptionPage) {
            console.error("VINE: Subscriptions section not found.");
            return;
        }

        allPages.forEach(page => {
            page.classList.remove("active");
            page.style.display = "none";
        });

        subscriptionPage.classList.add("active");
        subscriptionPage.style.display = "block";

        document.querySelectorAll(".nav-item").forEach(button => {
            button.classList.remove("active");
        });

        const subscriptionButton = document.querySelector(
            '.nav-item[data-page="subscriptions"]'
        );

        if (subscriptionButton) {
            subscriptionButton.classList.add("active");
        }

        const pageTitle = document.getElementById("pageTitle");

        if (pageTitle) {
            pageTitle.textContent = "Subscriptions";
        }

        loadSubscriptionContent();
    }

    async function loadSubscriptionContent() {
        const plansContainer =
            document.getElementById("subscriptionPlans");

        const currentContainer =
            document.getElementById("currentSubscription");

        const paymentsTable =
            document.getElementById("subscriptionPaymentsTable");

        if (!plansContainer) return;

        plansContainer.innerHTML = "<p>Loading subscription plans...</p>";

        if (!db) {
            plansContainer.textContent =
                "Supabase connection unavailable.";
            return;
        }

        // LOAD ACTIVE PLANS
        try {
            const { data: plans, error } = await db
                .from("subscription_plans")
                .select("*")
                .eq("is_active", true)
                .order("monthly_price", { ascending: true });

            if (error) throw error;

            if (!plans || plans.length === 0) {
                plansContainer.textContent =
                    "No active subscription plans found.";
            } else {
                plansContainer.innerHTML = "";

                plans.forEach(plan => {
                    const card = document.createElement("div");

                    card.style.cssText = `
                        background:white;
                        padding:24px;
                        border-radius:15px;
                        border:1px solid #eadde5;
                        box-shadow:0 5px 20px rgba(20,36,61,.07);
                        display:flex;
                        flex-direction:column;
                        gap:12px;
                    `;

                    const features = Array.isArray(plan.features)
                        ? plan.features
                        : [];

                    card.innerHTML = `
                        <h3 style="font-size:22px;color:#14243d;">
                            ${escapeHTML(plan.name)}
                        </h3>

                        <p style="color:#64748b;">
                            ${escapeHTML(plan.description)}
                        </p>

                        <h2 style="color:#d66a91;">
                            KSh ${Number(plan.monthly_price).toLocaleString("en-KE")}
                            <small style="font-size:13px;color:#64748b;">
                                /month
                            </small>
                        </h2>

                        <p style="color:#475569;">
                            Yearly: KSh ${Number(plan.yearly_price).toLocaleString("en-KE")}
                        </p>

                        <p style="color:#475569;">
                            Maximum staff: ${escapeHTML(plan.max_staff)}<br>
                            Maximum customers: ${Number(plan.max_customers).toLocaleString("en-KE")}
                        </p>

                        <div style="line-height:1.8;color:#475569;">
                            ${features.map(feature => `
                                <div>✓ ${escapeHTML(feature)}</div>
                            `).join("")}
                        </div>
                    `;

                    const link = document.createElement("a");

                    link.href =
                        "subscription-checkout.html?plan=" +
                        encodeURIComponent(plan.id);

                    link.textContent = "Choose " + plan.name;

                    link.style.cssText = `
                        display:block;
                        text-align:center;
                        text-decoration:none;
                        background:#14243d;
                        color:white;
                        padding:14px;
                        border-radius:9px;
                        font-weight:bold;
                        margin-top:auto;
                        cursor:pointer;
                        position:relative;
                        z-index:10;
                    `;

                    card.appendChild(link);
                    plansContainer.appendChild(card);
                });
            }
        } catch (error) {
            console.error("VINE subscription plans:", error);

            plansContainer.textContent =
                "Could not load plans: " + error.message;
        }

        // LOAD SIGNED-IN BUSINESS
        try {
            const { data: authData, error: authError } =
                await db.auth.getUser();

            if (authError) throw authError;

            if (!authData.user) {
                if (currentContainer) {
                    currentContainer.textContent =
                        "Please sign in to view your subscription.";
                }
                return;
            }

            const { data: business, error: businessError } =
                await db
                    .from("businesses")
                    .select("id")
                    .eq("owner_id", authData.user.id)
                    .maybeSingle();

            if (businessError) throw businessError;

            if (!business) {
                if (currentContainer) {
                    currentContainer.textContent =
                        "Your business account was not found.";
                }
                return;
            }

            // LOAD LATEST SUBSCRIPTION
            let latestSubscription = null;

            const { data: subscriptions, error: subscriptionError } =
                await db
                    .from("business_subscriptions")
                    .select("*")
                    .eq("business_id", business.id)
                    .order("created_at", { ascending: false })
                    .limit(1);

            if (subscriptionError) throw subscriptionError;

            if (subscriptions && subscriptions.length) {
                latestSubscription = subscriptions[0];
            }

            if (currentContainer) {
                currentContainer.innerHTML = "";

                if (!latestSubscription) {
                    currentContainer.innerHTML = `
                        <p>You do not have a subscription yet.</p>
                    `;
                } else {
                    const status = getEffectiveStatus(latestSubscription);

                    const colors = {
                        Active: "#15803d",
                        Pending: "#b45309",
                        Expired: "#dc2626",
                        Rejected: "#dc2626"
                    };

                    const statusColor = colors[status] || "#64748b";

                    const statusCard = document.createElement("div");

                    statusCard.style.cssText = `
                        padding:18px;
                        border-radius:12px;
                        background:#fff0f5;
                        border:1px solid #eadde5;
                        margin-bottom:15px;
                    `;

                    statusCard.innerHTML = `
                        <h3 style="color:#14243d;margin-bottom:12px;">
                            Your Current Subscription
                        </h3>

                        <p style="margin:7px 0;">
                            Status:
                            <strong style="color:${statusColor};">
                                ${escapeHTML(status)}
                            </strong>
                        </p>

                        <p style="margin:7px 0;">
                            Plan type:
                            <strong>\${latestSubscription.trial_ends_at || latestSubscription.trial_ends ? "24-hour Free Trial" : escapeHTML(latestSubscription.billing_cycle || "-")}</strong>
                        </p>
                        \${ 
                            latestSubscription.trial_ends_at || latestSubscription.trial_ends
                                ? '<p style="margin:7px 0;">Free trial ends: <strong>' + escapeHTML(new Date(latestSubscription.trial_ends_at || latestSubscription.trial_ends).toLocaleString("en-KE")) + '</strong></p>'
                                : ""
                        }

                        <p style="margin:7px 0;">
                            Start date:
                            ${escapeHTML(formatDate(latestSubscription.starts_at))}
                        </p>

                        <p style="margin:7px 0;">
                            Expiry date:
                            ${escapeHTML(formatDate(latestSubscription.ends_at))}
                        </p>

                        ${
                            status === "Expired"
                                ? '<p style="color:#dc2626;font-weight:bold;margin-top:12px;">Your subscription has expired. Please renew to continue using paid features.</p>'
                                : status === "Pending"
                                    ? '<p style="color:#b45309;margin-top:12px;">Your payment is awaiting administrator verification.</p>'
                                    : ""
                        }
                    `;

                    currentContainer.appendChild(statusCard);
                }
            }

            // LOAD SUBSCRIPTION PAYMENT HISTORY
            if (paymentsTable) {
                const { data: payments, error: paymentError } =
                    await db
                        .from("subscription_payments")
                        .select("*")
                        .eq("business_id", business.id)
                        .order("created_at", { ascending: false });

                if (paymentError) throw paymentError;

                paymentsTable.innerHTML =
                    payments && payments.length
                        ? payments.map(payment => `
                            <tr>
                                <td>${escapeHTML(
                                    payment.created_at
                                        ? new Date(payment.created_at).toLocaleDateString("en-KE")
                                        : "-"
                                )}</td>
                                <td>${escapeHTML(payment.amount ?? "-")}</td>
                                <td>${escapeHTML(payment.payment_method ?? "-")}</td>
                                <td>${escapeHTML(payment.status ?? "-")}</td>
                                <td>${escapeHTML(
                                    payment.reference ??
                                    payment.mpesa_receipt ??
                                    "-"
                                )}</td>
                            </tr>
                        `).join("")
                        : '<tr><td colspan="5">No subscription payments yet.</td></tr>';
            }

        } catch (error) {
            console.error("VINE subscription account:", error);

            if (currentContainer) {
                currentContainer.textContent =
                    "Could not load subscription information: " +
                    error.message;
            }

            if (paymentsTable) {
                paymentsTable.innerHTML =
                    '<tr><td colspan="5">Could not load payment history.</td></tr>';
            }
        }
    }

    // SIDEBAR NAVIGATION
    document.addEventListener("click", function (event) {
        const button = event.target.closest(
            '.nav-item[data-page="subscriptions"]'
        );

        if (!button) return;

        event.preventDefault();
        event.stopImmediatePropagation();

        showSubscriptionPage();
    }, true);

    window.loadVineSubscriptionPage = showSubscriptionPage;

})();
