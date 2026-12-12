 /* =====================================================
   VINE BEAUTYSUITE - CLOUD CONNECTED APPLICATION
   Supabase is the source of truth for business records.
   Requires supabase-config.js to load before this file.
===================================================== */

"use strict";

const STORAGE = {
    appointments: "vineAppointments",
    customers: "vineCustomers",
    services: "vineServices",
    staff: "vineStaff",
    inventory: "vineInventory",
    sales: "vineSales",
    settings: "vineSettings"
};

let appointments = [];
let customers = [];
let services = [];
let staff = [];
let inventory = [];
let sales = [];
let invoices = [];
let loyaltyTransactions = [];
let waitlistEntries = [];
let marketingCampaigns = [];
let customerReviews = [];
let settings = { name: "", phone: "", type: "Combined Business" };
let businessSettings = {};

let businessId = null;
let currentUser = null;
let businessReady = false;

const pageTitles = {
    dashboard: ["Dashboard", "Welcome to your business overview."],
    appointments: ["Appointments", "Manage customer bookings."],
    customers: ["Customers", "Manage your customer database."],
    reviews: ["Customer Reviews & Ratings", "Read, respond to and manage customer feedback."],
    services: ["Services", "Manage your business services."],
    staff: ["Staff Management", "Manage your business team."],
    inventory: ["Inventory", "Monitor your products and stock."],
    sales: ["Sales & Payments", "Track your business transactions."],
    reports: ["Reports", "Review your business performance."],
    settings: ["Settings", "Configure your business."]
};

function money(amount) {
    return "KSh " + Number(amount || 0).toLocaleString("en-KE");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function todayISO() {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
}

function showAppError(message) {
    console.error(message);
    let box = document.getElementById("vineCloudMessage");
    if (!box) {
        box = document.createElement("div");
        box.id = "vineCloudMessage";
        box.style.cssText =
            "position:fixed;left:16px;right:16px;bottom:16px;z-index:99999;" +
            "background:#fee2e2;color:#991b1b;padding:14px 18px;" +
            "border-radius:10px;box-shadow:0 4px 18px #0002;font-size:14px;";
        document.body.appendChild(box);
    }
    box.textContent = "VINE database: " + message;
}

function hideAppError() {
    const box = document.getElementById("vineCloudMessage");
    if (box) box.remove();
}

function requireSupabase() {
    if (!window.vineSupabase) {
        throw new Error("Supabase is not initialized. Check supabase-config.js and script order.");
    }
    return window.vineSupabase;
}

/* AUTHENTICATION AND BUSINESS */

async function initializeVine() {
    try {
        const supabase = requireSupabase();

        const { data: sessionData, error: sessionError } =
            await supabase.auth.getSession();

        if (sessionError) throw sessionError;

        const session = sessionData.session;
        if (!session) {
            window.location.replace("login.html");
            return;
        }

        currentUser = session.user;

        const { data: business, error: businessError } = await supabase
            .from("businesses")
            .select("id,business_name,business_type,phone")
            .eq("owner_id", currentUser.id)
            .maybeSingle();

        if (businessError) throw businessError;

        if (!business) {
            showAppError("No business profile was found for this account. Please log out and log in again.");
            return;
        }

        businessId = business.id;
        localStorage.setItem("vineBusinessId", businessId);

        // Permanent VINE access is controlled by the owner-issued licence.
        const { data: hasActiveLicense, error: licenseError } = await supabase
            .rpc("vine_has_active_license", { p_business_id: businessId });

        if (licenseError) throw licenseError;

        if (hasActiveLicense !== true) {
            showAppError("This VINE account does not currently have an active permanent licence. Please contact the VINE administrator.");
            return;
        }

        settings = {
            name: business.business_name || "",
            phone: business.phone || "",
            type: business.business_type || "Combined Business"
        };

        await loadCloudData();
        businessReady = true;
        if (typeof window.vineRenderBookingPortal === "function") {
            window.vineRenderBookingPortal(businessId);
        }

        updateDate();
        renderAll();
        if (window.location.hash === "#appointments") showPage("appointments");
        hideAppError();
        vineStartAppointmentRealtime();

        supabase.auth.onAuthStateChange((event, newSession) => {
            if (event === "SIGNED_OUT") {
                localStorage.removeItem("vineBusinessId");
                window.location.replace("login.html");
            }
        });

    } catch (error) {
        showAppError(error.message || "Could not initialize VINE.");
    }
}

/* LOAD BUSINESS DATA FROM SUPABASE */

async function loadCloudData() {
    const supabase = requireSupabase();

    const requests = await Promise.all([
        supabase.from("customers").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("services").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("staff").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("inventory").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("appointments").select("*").eq("business_id", businessId).order("appointment_date", { ascending: true }),
        supabase.from("sales").select("*").eq("business_id", businessId).order("sale_date", { ascending: false }),
        supabase.from("invoices").select("*").eq("business_id", businessId).order("invoice_date", { ascending: false }),
        supabase.from("loyalty_transactions").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("appointment_waitlist").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("marketing_campaigns").select("*").eq("business_id", businessId).order("created_at", { ascending: false }),
        supabase.from("business_settings").select("settings").eq("business_id", businessId).maybeSingle(),
        supabase.from("customer_reviews").select("*").eq("business_id", businessId).order("created_at", { ascending: false })
    ]);

    const tableNames = ["customers", "services", "staff", "inventory", "appointments", "sales", "invoices", "loyalty transactions", "appointment waitlist", "marketing campaigns", "business settings", "customer reviews"];
    for (let i = 0; i < requests.length; i++) {
        if (requests[i].error) {
            throw new Error("Could not load " + tableNames[i] + ": " + requests[i].error.message);
        }
    }

    customers = (requests[0].data || []).map(row => ({
        id: row.id,
        name: row.full_name,
        phone: row.phone || "",
        email: row.email || "",
        visits: row.visits || 0,
        notes: row.notes || "",
        dateOfBirth: row.date_of_birth || "",
        whatsappOptIn: row.whatsapp_opt_in === true
    }));

    services = (requests[1].data || []).map(row => ({
        id: row.id,
        name: row.service_name,
        category: row.category || "",
        description: row.description || "",
        price: Number(row.price || 0),
        duration: row.duration_minutes || 30
    }));

    staff = (requests[2].data || []).map(row => ({
        id: row.id,
        name: row.full_name,
        role: row.role || "",
        phone: row.phone || "",
        status: row.status || "Active",
        commissionRate: Number(row.commission_rate || 0)
    }));

    inventory = (requests[3].data || []).map(row => ({
        id: row.id,
        name: row.product_name,
        category: row.category || "",
        quantity: Number(row.quantity || 0),
        buyingPrice: Number(row.buying_price || 0),
        price: Number(row.selling_price || 0)
    }));

    appointments = (requests[4].data || []).map(row => {
        const customer = customers.find(item => item.id === row.customer_id);
        const service = services.find(item => item.id === row.service_id);
        const employee = staff.find(item => item.id === row.staff_id);

        return {
            id: row.id,
            customerId: row.customer_id,
            serviceId: row.service_id,
            staffId: row.staff_id,
            customer: customer ? customer.name : "—",
            service: service ? service.name : "—",
            staff: employee ? employee.name : "—",
            date: row.appointment_date,
            time: formatTimeForDisplay(row.appointment_time),
            status: row.status || "Pending",
            notes: row.notes || "",
            createdAt: row.created_at || ""
        };
    });

    sales = (requests[5].data || []).map(row => ({
        id: row.id,
        customerId: row.customer_id,
        description: row.description,
        amount: Number(row.amount || 0),
        method: row.payment_method || "Cash",
        reference: row.transaction_reference || "",
        date: String(row.sale_date || row.created_at || "").slice(0, 10)
    }));

    invoices = (requests[6].data || []).map(row => ({
        id: row.id, number: row.invoice_number, customerId: row.customer_id,
        customer: row.customer_name, phone: row.customer_phone || "",
        description: row.description, quantity: Number(row.quantity || 1),
        unitPrice: Number(row.unit_price || 0), subtotal: Number(row.subtotal || 0),
        discount: Number(row.discount || 0), total: Number(row.total || 0),
        paid: Number(row.amount_paid || 0), balance: Number(row.balance || 0),
        status: row.payment_status || "Unpaid", date: row.invoice_date,
        paymentMethod: row.payment_method || "", dueDate: row.due_date || "", notes: row.notes || ""
    }));

    loyaltyTransactions = requests[7].data || [];
    waitlistEntries = (requests[8].data || []).map(row => ({
        id: row.id, customerId: row.customer_id, serviceId: row.service_id,
        preferredDate: row.preferred_date || "", preferredTime: row.preferred_time || "",
        notes: row.notes || "", status: row.status || "Waiting", createdAt: row.created_at
    }));
    marketingCampaigns = requests[9].data || [];
    businessSettings = (requests[10].data && requests[10].data.settings) || {};
    customerReviews = requests[11].data || [];

}

/* NAVIGATION — DELEGATED CLICK HANDLERS */

function showPage(page) {
    if (!pageTitles[page]) return;

    document.querySelectorAll(".page-section").forEach(section => {
        section.classList.toggle("active", section.id === page);
    });

    document.querySelectorAll(".nav-item[data-page]").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    const title = document.getElementById("pageTitle");
    const subtitle = document.getElementById("pageSubtitle");

    if (title) title.textContent = pageTitles[page][0];
    if (subtitle) subtitle.textContent = pageTitles[page][1];

    document.getElementById("sidebar")?.classList.remove("open");

    renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
}function setupVineNavigation() {
    if (document.documentElement.dataset.vineNavigationReady === "true") return;
    document.documentElement.dataset.vineNavigationReady = "true";

    document.addEventListener("click", function(event) {
        const navButton = event.target.closest(".nav-item[data-page]");
        if (navButton) {
            event.preventDefault();
            showPage(navButton.dataset.page);
            return;
        }

        const menuButton = event.target.closest("#menuToggle");
        const sidebar = document.getElementById("sidebar");
        if (menuButton) {
            event.preventDefault();
            sidebar?.classList.toggle("open");
            return;
        }

        // Close the temporary drawer when the user taps outside it.
        if (sidebar?.classList.contains("open") &&
            !event.target.closest("#sidebar")) {
            sidebar.classList.remove("open");
        }
    });

    document.addEventListener("keydown", function(event) {
        if (event.key === "Escape") {
            document.getElementById("sidebar")?.classList.remove("open");
        }
    });
}

function updateDate() {
    const dateElement = document.getElementById("todayDate");
    if (dateElement) {
        dateElement.textContent = new Date().toLocaleDateString("en-KE", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    }
}

/* STATUS AND TABLE HELPERS */

function statusBadge(status) {
    const className =
        status === "Pending" ? "pending" :
        status === "Cancelled" ? "cancelled" :
        status === "No-show" ? "no-show" : "";

    return `<span class="status ${className}">${escapeHTML(status)}</span>`;
}

function emptyRow(columns, message) {
    return `<tr><td colspan="${columns}" style="text-align:center;color:#8490a3;padding:25px">${escapeHTML(message)}</td></tr>`;
}

function formatTimeForDisplay(value) {
    if (!value) return "";
    const parts = String(value).split(":");
    if (parts.length < 2) return value;
    let hour = Number(parts[0]);
    const minute = parts[1];
    const suffix = hour >= 12 ? "PM" : "AM";
    hour = hour % 12 || 12;
    return String(hour).padStart(2, "0") + ":" + minute + " " + suffix;
}

function formatTimeForDatabase(value) {
    const input = String(value || "").trim();
    const match = input.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);

    if (match) {
        let hour = Number(match[1]);
        const minute = Number(match[2]);
        const suffix = match[3].toUpperCase();

        if (hour < 1 || hour > 12 || minute > 59) {
            throw new Error("Enter a valid time, for example 10:30 AM.");
        }

        if (suffix === "AM" && hour === 12) hour = 0;
        if (suffix === "PM" && hour !== 12) hour += 12;

        return String(hour).padStart(2, "0") + ":" +
            String(minute).padStart(2, "0") + ":00";
    }

    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(input)) return input + ":00";

    throw new Error("Enter time like 10:30 AM or 14:30.");
}

async function insertRow(table, values) {
    const supabase = requireSupabase();
    const { data, error } = await supabase
        .from(table)
        .insert({ ...values, business_id: businessId })
        .select("*")
        .single();

    if (error) throw error;
    return data;
}

async function deleteRow(table, id) {
    const supabase = requireSupabase();
    const { error } = await supabase
        .from(table)
        .delete()
        .eq("id", id)
        .eq("business_id", businessId);

    if (error) throw error;
}

async function updateRow(table, id, values) {
    const supabase = requireSupabase();
    const { error } = await supabase
        .from(table)
        .update(values)
        .eq("id", id)
        .eq("business_id", businessId);

    if (error) throw error;
}

/* DASHBOARD */

function renderDashboard() {
    const today = todayISO();

    const todayAppointments = appointments.filter(item =>
        item.date === today && item.status !== "Cancelled"
    );

    const todaySales = sales
        .filter(item => item.date === today)
        .reduce((sum, item) => sum + Number(item.amount), 0);

    const revenue = document.getElementById("revenueStat");
    const appointmentCount = document.getElementById("appointmentStat");
    const customerCount = document.getElementById("customerStat");
    const staffCount = document.getElementById("staffStat");

    if (revenue) revenue.textContent = money(todaySales);
    if (appointmentCount) appointmentCount.textContent = todayAppointments.length;
    if (customerCount) customerCount.textContent = customers.length;
    if (staffCount) staffCount.textContent = staff.length;

    const recent = document.getElementById("recentAppointments");
    if (recent) {
        recent.innerHTML = appointments.slice(0, 5).map(item => `
            <tr>
                <td>${escapeHTML(item.customer)}</td>
                <td>${escapeHTML(item.service)}</td>
                <td>${escapeHTML(item.time)}</td>
                <td>${statusBadge(item.status)}</td>
            </tr>
        `).join("") || emptyRow(4, "No appointments recorded yet.");
    }
}


/* MOBILE-FRIENDLY FORM PROMPT
   Replaces browser prompt() pop-ups, which are unreliable in installed PWAs. */
function vineFormPrompt(message, defaultValue = "", inputType = "text") {
    return new Promise(resolve => {
        const existing = document.getElementById("vineInputDialog");
        if (existing) existing.remove();

        const overlay = document.createElement("div");
        overlay.id = "vineInputDialog";
        overlay.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.58);display:flex;align-items:center;justify-content:center;padding:18px;";

        const safeMessage = escapeHTML(message);
        const safeValue = escapeHTML(defaultValue);
        const isOptional = /\(optional\)/i.test(String(message || ""));
        overlay.innerHTML = `
            <form id="vineInputDialogForm" style="width:100%;max-width:430px;background:#fff;border-radius:18px;padding:22px;box-shadow:0 18px 55px #0003;color:#14243d;">
                <h3 style="margin:0 0 16px;font-size:19px;">${safeMessage}</h3>
                <input id="vineInputDialogValue" type="${inputType}" value="${safeValue}"
                    style="width:100%;box-sizing:border-box;padding:13px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;margin-bottom:18px;"
                    autocomplete="off" ${isOptional ? "" : "required"}>
                <div style="display:flex;gap:10px;justify-content:flex-end;">
                    <button type="button" id="vineInputDialogCancel" style="padding:11px 17px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#14243d;font-weight:600;">Cancel</button>
                    <button type="submit" style="padding:11px 19px;border:0;border-radius:9px;background:#14243d;color:#fff;font-weight:700;">Continue</button>
                </div>
            </form>`;

        document.body.appendChild(overlay);
        const form = document.getElementById("vineInputDialogForm");
        const input = document.getElementById("vineInputDialogValue");
        const finish = value => {
            overlay.remove();
            resolve(value);
        };
        form.addEventListener("submit", event => {
            event.preventDefault();
            finish(input.value);
        });
        document.getElementById("vineInputDialogCancel").addEventListener("click", () => finish(null));
        overlay.addEventListener("click", event => {
            if (event.target === overlay) finish(null);
        });
        input.focus();
        if (typeof input.select === "function") input.select();
    });
}

/* REUSABLE DROPDOWN PROMPT */
function vineFormSelect(message, options, defaultValue = "") {
    return new Promise(resolve => {
        const existing = document.getElementById("vineInputDialog");
        if (existing) existing.remove();
        if (!options || !options.length) {
            alert("There are no saved options to select yet.");
            resolve(null);
            return;
        }
        const overlay = document.createElement("div");
        overlay.id = "vineInputDialog";
        overlay.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.58);display:flex;align-items:center;justify-content:center;padding:18px;";
        const optionHTML = options.map(item =>
            '<option value="' + escapeHTML(item.value) + '"' +
            (String(item.value) === String(defaultValue) ? " selected" : "") + '>' +
            escapeHTML(item.label) + '</option>'
        ).join("");
        overlay.innerHTML = `
            <form id="vineInputDialogForm" style="width:100%;max-width:430px;background:#fff;border-radius:18px;padding:22px;box-shadow:0 18px 55px #0003;color:#14243d;">
                <h3 style="margin:0 0 16px;font-size:19px;">${escapeHTML(message)}</h3>
                <select id="vineInputDialogValue" required style="width:100%;box-sizing:border-box;padding:13px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;margin-bottom:18px;background:#fff;color:#14243d;">
                    <option value="">Choose an option</option>${optionHTML}
                </select>
                <div style="display:flex;gap:10px;justify-content:flex-end;">
                    <button type="button" id="vineInputDialogCancel" style="padding:11px 17px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#14243d;font-weight:600;">Cancel</button>
                    <button type="submit" style="padding:11px 19px;border:0;border-radius:9px;background:#14243d;color:#fff;font-weight:700;">Continue</button>
                </div>
            </form>`;
        document.body.appendChild(overlay);
        const form = document.getElementById("vineInputDialogForm");
        const select = document.getElementById("vineInputDialogValue");
        const finish = value => { overlay.remove(); resolve(value); };
        form.addEventListener("submit", event => { event.preventDefault(); if (select.value) finish(select.value); });
        document.getElementById("vineInputDialogCancel").addEventListener("click", () => finish(null));
        overlay.addEventListener("click", event => { if (event.target === overlay) finish(null); });
        select.focus();
    });
}

/* APPOINTMENT CALENDAR AND UPCOMING REMINDERS */
let vineAppointmentCalendarDate = new Date();

function vineCalendarMoveMonth(amount) {
    vineAppointmentCalendarDate = new Date(vineAppointmentCalendarDate.getFullYear(), vineAppointmentCalendarDate.getMonth() + amount, 1);
    renderAppointmentCalendar();
}

function vineCalendarGoToday() {
    vineAppointmentCalendarDate = new Date();
    const filter = document.getElementById("appointmentDateFilter");
    if (filter) filter.value = "";
    renderAppointments();
}

function vineCalendarSelectDate(date) {
    const filter = document.getElementById("appointmentDateFilter");
    if (filter) filter.value = date;
    renderAppointments();
}

function renderAppointmentCalendar() {
    const calendar = document.getElementById("vineAppointmentCalendar");
    if (!calendar) return;
    const year = vineAppointmentCalendarDate.getFullYear();
    const month = vineAppointmentCalendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthName = vineAppointmentCalendarDate.toLocaleDateString("en-KE", { month: "long", year: "numeric" });
    const today = todayISO();
    const selectedDate = document.getElementById("appointmentDateFilter")?.value || "";
    const counts = {};
    appointments.forEach(item => {
        if (item.date && item.status !== "Cancelled") counts[item.date] = (counts[item.date] || 0) + 1;
    });
    let cells = "";
    for (let i = 0; i < firstDay; i++) cells += '<div class="vine-calendar-day vine-calendar-empty" aria-hidden="true"></div>';
    for (let day = 1; day <= daysInMonth; day++) {
        const date = year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
        const count = counts[date] || 0;
        const classes = ["vine-calendar-day"];
        if (date === today) classes.push("vine-calendar-today");
        if (date === selectedDate) classes.push("vine-calendar-selected");
        if (count) classes.push("vine-calendar-booked");
        cells += '<button type="button" class="' + classes.join(" ") + '" onclick="vineCalendarSelectDate(\'' + date + '\')" aria-label="' + date + ', ' + count + ' appointments" aria-pressed="' + (date === selectedDate) + '">' +
            '<strong>' + day + '</strong>' + (count ? '<small><span class="vine-calendar-dot"></span>' + count + ' booking' + (count === 1 ? "" : "s") + '</small>' : '<small class="vine-calendar-no-booking">&nbsp;</small>') + '</button>';
    }
    calendar.innerHTML = '<div class="vine-calendar-toolbar"><button type="button" class="vine-calendar-arrow" onclick="vineCalendarMoveMonth(-1)" aria-label="Previous month">‹</button>' +
        '<div class="vine-calendar-month"><span>APPOINTMENT SCHEDULE</span><strong>' + monthName + '</strong></div>' +
        '<div class="vine-calendar-toolbar-right"><button type="button" class="vine-calendar-today-btn" onclick="vineCalendarGoToday()">Today</button><button type="button" class="vine-calendar-arrow" onclick="vineCalendarMoveMonth(1)" aria-label="Next month">›</button></div></div>' +
        '<div class="vine-calendar-grid">' + ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(day => '<div class="vine-calendar-weekday">' + day + '</div>').join("") + cells + '</div>' +
        '<div class="vine-calendar-legend"><span><i class="vine-legend-today"></i> Today</span><span><i class="vine-legend-booked"></i> Has bookings</span><span>Tap a date to filter appointments</span></div>';

    const upcoming = document.getElementById("vineUpcomingAppointments");
    if (upcoming) {
        const next = appointments.filter(item => item.date >= today && item.status !== "Cancelled")
            .sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0,4);
        upcoming.innerHTML = next.length ? next.map(item =>
            '<div class="vine-upcoming-item"><div class="vine-upcoming-avatar">' + escapeHTML(String(item.customer || "?").trim().charAt(0).toUpperCase()) + '</div><div class="vine-upcoming-details"><strong>' + escapeHTML(item.customer) + '</strong><small>' +
            escapeHTML(item.service) + ' · ' + escapeHTML(item.staff) + '</small></div><div class="vine-upcoming-time"><strong>' +
            escapeHTML(item.time) + '</strong><small>' + escapeHTML(item.date) + '</small></div><button type="button" class="vine-whatsapp-btn vine-upcoming-whatsapp" onclick="vineOpenAppointmentWhatsApp(\'' + escapeHTML(item.id) + '\')">Send Confirmation</button><button type="button" class="vine-whatsapp-btn vine-upcoming-whatsapp" onclick="vineSendAppointmentReminder(\'' + escapeHTML(item.id) + '\')">Send Reminder</button><button type="button" class="vine-whatsapp-btn vine-upcoming-whatsapp" onclick="vineNotifyAssignedStaff(\'' + escapeHTML(item.id) + '\')">Notify Staff</button></div>'
        ).join("") : '<div class="vine-upcoming-empty"><span>✦</span><strong>No upcoming bookings</strong><small>New appointments will appear here.</small></div>';
    }
}

/* WHATSAPP APPOINTMENT MESSAGES — opens a prefilled message for the business to send */
function vineWhatsAppNumber(phone) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) digits = "254" + digits.slice(1);
    else if (digits.startsWith("7") || digits.startsWith("1")) digits = "254" + digits;
    else if (digits.startsWith("254")) return digits;
    return digits;
}

function vineOpenAppointmentWhatsApp(id) {
    const item = appointments.find(row => String(row.id) === String(id));
    if (!item) {
        alert("Appointment not found. Please refresh and try again.");
        return;
    }
    const customer = customers.find(row => String(row.id) === String(item.customerId));
    const number = vineWhatsAppNumber(customer?.phone || "");
    if (!number || number.length < 11) {
        alert("This customer does not have a valid phone number. Please update their phone number in Customer Management first.");
        return;
    }
    const businessName = settings.name || "our salon";
    const dateText = item.date ? new Date(item.date + "T00:00:00").toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : item.date;
    const greeting = "Hello " + item.customer + ",";
    const bookingStatus = item.status === "Confirmed"
        ? "Your appointment is confirmed."
        : "We have received your appointment request and look forward to welcoming you.";
    const message = greeting + "\n\n" +
        "Thank you for booking with " + businessName + "! ❤️\n\n" +
        bookingStatus + "\n\n" +
        "Service: " + item.service + "\n" +
        "Date: " + dateText + "\n" +
        "Time: " + item.time + "\n" +
        "Team member: " + item.staff + "\n\n" +
        "If you need to make any changes, please contact us. Thank you for choosing us!";
    const url = "https://wa.me/" + number + "?text=" + encodeURIComponent(message);
    window.open(url, "_blank", "noopener,noreferrer");
}

/* WHATSAPP APPOINTMENT REMINDER — opens a ready-to-send reminder */
function vineSendAppointmentReminder(id) {
    const item = appointments.find(row => String(row.id) === String(id));
    if (!item) {
        alert("Appointment not found. Please refresh and try again.");
        return;
    }
    if (item.status === "Cancelled") {
        alert("This appointment is cancelled. A reminder cannot be sent.");
        return;
    }
    const customer = customers.find(row => String(row.id) === String(item.customerId));
    const number = vineWhatsAppNumber(customer?.phone || "");
    if (!number || number.length < 11) {
        alert("This customer does not have a valid phone number. Please update their phone number in Customer Management first.");
        return;
    }
    const businessName = settings.name || "our salon";
    const dateText = item.date ? new Date(item.date + "T00:00:00").toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : item.date;
    const message = "Hello " + item.customer + "! ❤️\n\n" +
        "A friendly reminder from " + businessName + " about your upcoming appointment.\n\n" +
        "Service: " + item.service + "\n" +
        "Date: " + dateText + "\n" +
        "Time: " + item.time + "\n" +
        "Team member: " + item.staff + "\n\n" +
        "We look forward to seeing you! Please reply to this message if you need to make any changes. Thank you!";
    const url = "https://wa.me/" + number + "?text=" + encodeURIComponent(message);
    window.open(url, "_blank", "noopener,noreferrer");
}

/* WHATSAPP STAFF BOOKING NOTIFICATION — opens a ready-to-send message */
function vineNotifyAssignedStaff(id) {
    const item = appointments.find(row => String(row.id) === String(id));
    if (!item) { alert("Appointment not found. Please refresh and try again."); return; }
    if (!item.staffId) {
        alert("No team member is assigned to this appointment yet. Edit the appointment and assign a staff member first.");
        return;
    }
    const employee = staff.find(row => String(row.id) === String(item.staffId));
    const number = vineWhatsAppNumber(employee?.phone || "");
    if (!employee || !number || number.length < 11) {
        alert("The assigned staff member does not have a valid phone number. Update their number in Staff Management first.");
        return;
    }
    const customer = customers.find(row => String(row.id) === String(item.customerId));
    const customerNumber = customer?.phone || "Not provided";
    const dateText = item.date ? new Date(item.date + "T00:00:00").toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : item.date;
    const message = "Hello " + employee.name + "! 👋\n\n" +
        "You have a new appointment booking at " + (settings.name || "the business") + ".\n\n" +
        "Customer: " + item.customer + "\n" +
        "Service: " + item.service + "\n" +
        "Date: " + dateText + "\n" +
        "Time: " + item.time + "\n" +
        "Customer phone: " + customerNumber + "\n\n" +
        "Please confirm your availability with the business. Thank you!";
    window.open("https://wa.me/" + number + "?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer");
}

/* APPOINTMENTS — SEARCH, FILTER, RESCHEDULE AND STATUS */

function renderAppointments() {
    renderAppointmentCalendar();
    vineRenderAppointmentAlertUI();
    const tbody = document.getElementById("appointmentsTable");
    if (!tbody) return;

    const search = (document.getElementById("appointmentSearch")?.value || "").trim().toLowerCase();
    const statusFilter = document.getElementById("appointmentStatusFilter")?.value || "";
    const dateFilter = document.getElementById("appointmentDateFilter")?.value || "";

    const filtered = appointments.filter(item => {
        const matchesSearch = [item.customer, item.service, item.staff, item.notes]
            .some(value => String(value || "").toLowerCase().includes(search));
        const matchesStatus = !statusFilter || item.status === statusFilter;
        const matchesDate = !dateFilter || item.date === dateFilter;
        return matchesSearch && matchesStatus && matchesDate;
    });

    const count = document.getElementById("appointmentCount");
    if (count) count.textContent = filtered.length + " shown / " + appointments.length + " total";

    tbody.innerHTML = filtered.map(item => `
        <tr>
            <td><strong>${escapeHTML(item.customer)}</strong></td>
            <td>${escapeHTML(item.service)}</td>
            <td>${escapeHTML(item.staff)}</td>
            <td>${escapeHTML(item.date)}</td>
            <td>${escapeHTML(item.time)}</td>
            <td>
                ${statusBadge(item.status)}
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
                    <button class="action-btn" onclick="editAppointment('${escapeHTML(item.id)}')">Edit</button>
                    <button class="action-btn" onclick="changeAppointmentStatus('${escapeHTML(item.id)}')">Status</button>
                    <button class="action-btn" style="color:#b42318;border-color:#f2c6c2" onclick="deleteAppointment('${escapeHTML(item.id)}')">Delete</button>
                    <button type="button" class="vine-whatsapp-btn vine-whatsapp-inline" onclick="vineOpenAppointmentWhatsApp('${escapeHTML(item.id)}')">Send Confirmation</button>
                    <button type="button" class="vine-whatsapp-btn vine-whatsapp-inline" onclick="vineSendAppointmentReminder('${escapeHTML(item.id)}')">Send Reminder</button>
                    <button type="button" class="vine-whatsapp-btn vine-whatsapp-inline" onclick="vineNotifyAssignedStaff('${escapeHTML(item.id)}')">Notify Staff</button>
                </div>
            </td>
            <td class="vine-whatsapp-cell">
                <button type="button" class="vine-whatsapp-btn" onclick="vineOpenAppointmentWhatsApp('${escapeHTML(item.id)}')"><span aria-hidden="true">●</span> WhatsApp</button>
                <button type="button" class="vine-whatsapp-btn" onclick="vineSendAppointmentReminder('${escapeHTML(item.id)}')">Remind</button>
                <button type="button" class="vine-whatsapp-btn" onclick="vineNotifyAssignedStaff('${escapeHTML(item.id)}')">Staff</button>
            </td>
        </tr>
    `).join("") || emptyRow(7, search || statusFilter || dateFilter ? "No appointments match these filters." : "No appointments available.");
}

function vineValidAppointmentDate(value) {
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(year, month - 1, day);
    return parsed.getFullYear() === year &&
        parsed.getMonth() === month - 1 &&
        parsed.getDate() === day;
}

function vineHasAppointmentConflict(staffId, date, time, ignoreId = null) {
    const normalizedTime = formatTimeForDatabase(time).slice(0, 5);
    return appointments.some(item =>
        String(item.id) !== String(ignoreId) &&
        String(item.staffId) === String(staffId) &&
        item.date === date &&
        formatTimeForDatabase(item.time).slice(0, 5) === normalizedTime &&
        item.status !== "Cancelled"
    );
}

async function addAppointment() {
    try {
        if (!customers.length || !services.length || !staff.length) {
            alert("Please add at least one customer, one service and one staff member before booking an appointment.");
            return;
        }
        const customerId = await vineFormSelect("Choose customer", customers.map(x => ({ value: x.id, label: x.name + (x.phone ? " — " + x.phone : "") })));
        if (!customerId) return;
        const serviceId = await vineFormSelect("Choose service", services.map(x => ({ value: x.id, label: x.name + " — " + money(x.price) })));
        if (!serviceId) return;
        const staffId = await vineFormSelect("Choose staff member", staff.map(x => ({ value: x.id, label: x.name + (x.role ? " — " + x.role : "") })));
        if (!staffId) return;
        const date = await vineFormPrompt("Appointment date (YYYY-MM-DD):", todayISO(), "date");
        if (date === null || !vineValidAppointmentDate(date.trim())) {
            if (date !== null) alert("Please enter a real date in YYYY-MM-DD format.");
            return;
        }
        const time = await vineFormPrompt("Appointment time:", "10:00");
        if (time === null || !time.trim()) return;
        const repeat = await vineFormPrompt("Repeat weekly for how many weeks? Enter 0 for a one-time booking (maximum 12):", "0", "number");
        if (repeat === null) return;
        const repeatWeeks = Number(repeat);
        if (!Number.isInteger(repeatWeeks) || repeatWeeks < 0 || repeatWeeks > 12) {
            alert("Enter a whole number from 0 to 12.");
            return;
        }

        const cleanTime = formatTimeForDatabase(time);
        const dates = Array.from({ length: repeatWeeks + 1 }, (_, index) => {
            const d = new Date(date.trim() + "T12:00:00");
            d.setDate(d.getDate() + index * 7);
            return d.toISOString().slice(0, 10);
        });
        for (const bookingDate of dates) {
            if (!vineValidAppointmentDate(bookingDate) || vineHasAppointmentConflict(staffId, bookingDate, cleanTime)) {
                alert("A staff member already has a booking at " + bookingDate + " " + time + ". No recurring bookings were saved. Choose another time.");
                return;
            }
        }
        for (const bookingDate of dates) {
            await insertRow("appointments", {
                customer_id: customerId, service_id: serviceId, staff_id: staffId,
                appointment_date: bookingDate, appointment_time: cleanTime, status: "Pending"
            });
        }
        await loadCloudData();
        renderAll();
        alert(repeatWeeks ? (repeatWeeks + 1) + " weekly appointments saved successfully." : "Appointment saved to VINE cloud database!");
    } catch (error) {
        showAppError(error.message);
        alert("Could not save appointment: " + error.message);
    }
}

async function editAppointment(id) {
    const item = appointments.find(row => String(row.id) === String(id));
    if (!item) return;
    try {
        const customerId = await vineFormSelect("Choose customer", customers.map(x => ({ value: x.id, label: x.name + (x.phone ? " — " + x.phone : "") })), item.customerId);
        if (!customerId) return;
        const serviceId = await vineFormSelect("Choose service", services.map(x => ({ value: x.id, label: x.name + " — " + money(x.price) })), item.serviceId);
        if (!serviceId) return;
        const staffId = await vineFormSelect("Choose staff member", staff.map(x => ({ value: x.id, label: x.name + (x.role ? " — " + x.role : "") })), item.staffId);
        if (!staffId) return;
        const date = await vineFormPrompt("Appointment date (YYYY-MM-DD):", item.date || todayISO());
        if (date === null || !vineValidAppointmentDate(date.trim())) {
            if (date !== null) alert("Please enter a real date in YYYY-MM-DD format.");
            return;
        }
        const time = await vineFormPrompt("Appointment time (e.g. 10:30 AM):", item.time || "10:00 AM");
        if (time === null || !time.trim()) return;
        const cleanDate = date.trim();
        const cleanTime = formatTimeForDatabase(time);
        if (vineHasAppointmentConflict(staffId, cleanDate, cleanTime, item.id)) {
            alert("This staff member already has another appointment at that date and time.");
            return;
        }

        await updateRow("appointments", item.id, {
            customer_id: customerId,
            service_id: serviceId,
            staff_id: staffId,
            appointment_date: cleanDate,
            appointment_time: cleanTime
        });
        await loadCloudData();
        renderAll();
        alert("Appointment updated successfully.");
    } catch (error) {
        showAppError(error.message);
        alert("Could not update appointment: " + error.message);
    }
}

async function deleteAppointment(id) {
    const item = appointments.find(row => String(row.id) === String(id));
    if (!item) { alert("Appointment not found. Please refresh and try again."); return; }
    const confirmed = confirm(
        "Delete this appointment permanently?\n\nCustomer: " + item.customer +
        "\nService: " + item.service +
        "\nDate: " + item.date +
        "\nTime: " + item.time +
        "\n\nThis action cannot be undone."
    );
    if (!confirmed) return;
    try {
        await deleteRow("appointments", item.id);
        await loadCloudData();
        renderAll();
        alert("Appointment deleted successfully.");
    } catch (error) {
        showAppError(error.message);
        alert("Could not delete appointment: " + error.message);
    }
}
async function changeAppointmentStatus(id) {
    try {
        const item = appointments.find(row => String(row.id) === String(id));
        if (!item) return;
        const choice = await vineFormSelect("Choose appointment status", [
            { value: "Pending", label: "Pending" },
            { value: "Confirmed", label: "Confirmed" },
            { value: "Completed", label: "Completed" },
            { value: "No-show", label: "No-show" },
            { value: "Cancelled", label: "Cancelled" }
        ], item.status);
        if (!choice) return;
        await updateRow("appointments", item.id, { status: choice });
        await loadCloudData();
        renderAll();
    } catch (error) {
        showAppError(error.message);
        alert("Could not update appointment status: " + error.message);
    }
}

/* CUSTOMERS — CUSTOMER PROFILES, LOYALTY AND SPENDING HISTORY */

function vineCustomerMetrics(customer) {
    const customerAppointments = appointments.filter(item => String(item.customerId) === String(customer.id));
    const completedAppointments = customerAppointments.filter(item => String(item.status || "").toLowerCase() === "completed");
    const customerSales = sales.filter(item => String(item.customerId) === String(customer.id));
    const customerInvoices = invoices.filter(item => String(item.customerId) === String(customer.id));
    const salesSpend = customerSales.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const invoiceSpend = customerInvoices.reduce((sum, item) => sum + Number(item.paid || 0), 0);
    const completedVisits = completedAppointments.length;
    const recordedVisits = Math.max(Number(customer.visits || 0), completedVisits);
    const dates = completedAppointments.map(item => item.date).filter(Boolean).sort();
    const lastVisit = dates.length ? dates[dates.length - 1] : "";
    const loyalty = completedVisits >= 5 ? "Regular customer" : completedVisits >= 2 ? "Returning customer" : "New customer";
    const points = loyaltyTransactions
        .filter(row => String(row.customer_id) === String(customer.id))
        .reduce((sum, row) => sum + Number(row.points_delta || 0), 0);
    return {
        appointments: customerAppointments,
        completedAppointments,
        sales: customerSales,
        invoices: customerInvoices,
        spend: salesSpend + invoiceSpend,
        visits: recordedVisits,
        completedVisits,
        lastVisit,
        loyalty,
        points: Math.max(0, points)
    };
}

function renderCustomers() {
    const table = document.getElementById("customersTable");
    if (!table) return;

    const search = (document.getElementById("customerSearch")?.value || "").trim().toLowerCase();
    const loyaltyFilter = document.getElementById("customerLoyaltyFilter")?.value || "";
    const enriched = customers.map(customer => ({ customer, metrics: vineCustomerMetrics(customer) }));
    const filtered = enriched.filter(({ customer, metrics }) => {
        const matchesSearch = [customer.name, customer.phone, customer.email].some(value =>
            String(value || "").toLowerCase().includes(search)
        );
        const matchesLoyalty = !loyaltyFilter ||
            (loyaltyFilter === "regular" && metrics.completedVisits >= 5) ||
            (loyaltyFilter === "returning" && metrics.completedVisits >= 2 && metrics.completedVisits < 5) ||
            (loyaltyFilter === "new" && metrics.completedVisits < 2);
        return matchesSearch && matchesLoyalty;
    });

    const count = document.getElementById("customerCount");
    if (count) count.textContent = customers.length + (customers.length === 1 ? " customer" : " customers");
    const returningCount = enriched.filter(x => x.metrics.completedVisits >= 2).length;
    const regularCount = enriched.filter(x => x.metrics.completedVisits >= 5).length;
    const spendTotal = enriched.reduce((sum, x) => sum + x.metrics.spend, 0);
    const returningEl = document.getElementById("returningCustomerCount");
    const regularEl = document.getElementById("regularCustomerCount");
    const spendEl = document.getElementById("customerLifetimeSpend");
    if (returningEl) returningEl.textContent = returningCount;
    if (regularEl) regularEl.textContent = regularCount;
    if (spendEl) spendEl.textContent = money(spendTotal);

    table.innerHTML = filtered.map(({ customer, metrics }) => `
        <tr>
            <td>
                <strong>${escapeHTML(customer.name)}</strong>
                ${customer.email ? `<div style="font-size:12px;color:#8490a3;margin-top:3px">${escapeHTML(customer.email)}</div>` : ""}
            </td>
            <td>${escapeHTML(customer.phone || "—")}</td>
            <td><strong>${metrics.visits}</strong><div style="font-size:11px;color:#8490a3">${metrics.completedVisits} completed</div></td>
            <td><span class="vine-customer-loyalty ${metrics.completedVisits >= 5 ? "regular" : metrics.completedVisits >= 2 ? "returning" : "new"}">${escapeHTML(metrics.loyalty)}</span></td>
            <td><strong>${money(metrics.spend)}</strong></td>
            <td>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button class="action-btn" onclick="viewCustomer('${escapeHTML(customer.id)}')">View Profile</button>
                    <button class="action-btn" onclick="editCustomer('${escapeHTML(customer.id)}')">Edit</button>
                    <button class="action-btn" onclick="deleteCustomer('${escapeHTML(customer.id)}')">Delete</button>
                </div>
            </td>
        </tr>
    `).join("") || emptyRow(6, search || loyaltyFilter ? "No customers match these filters." : "No customers registered yet.");
}

async function addCustomer() {
    try {
        const name = await vineFormPrompt("Customer full name:");
        if (name === null || !name.trim()) return;
        const phone = await vineFormPrompt("Customer phone number:", "");
        if (phone === null) return;
        const email = await vineFormPrompt("Customer email address (optional):", "");
        if (email === null) return;
        const dateOfBirth = await vineFormPrompt("Date of birth (optional, YYYY-MM-DD):", "", "date");
        if (dateOfBirth === null) return;
        const row = await insertRow("customers", {
            full_name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            date_of_birth: dateOfBirth.trim() || null,
            visits: 0
        });
        customers.unshift({
            id: row.id, name: row.full_name, phone: row.phone || "",
            email: row.email || "", visits: Number(row.visits || 0),
            dateOfBirth: row.date_of_birth || "", whatsappOptIn: row.whatsapp_opt_in === true
        });
        renderAll();
        alert("Customer successfully saved to VINE cloud database.");
    } catch (error) {
        showAppError(error.message);
        alert("Could not save customer: " + error.message);
    }
}

async function editCustomer(id) {
    const customer = customers.find(item => String(item.id) === String(id));
    if (!customer) return;
    try {
        const name = await vineFormPrompt("Edit customer full name:", customer.name || "");
        if (name === null || !name.trim()) return;
        const phone = await vineFormPrompt("Edit phone number:", customer.phone || "");
        if (phone === null) return;
        const email = await vineFormPrompt("Edit email address:", customer.email || "");
        if (email === null) return;
        const dateOfBirth = await vineFormPrompt("Edit date of birth (optional, YYYY-MM-DD):", customer.dateOfBirth || "", "date");
        if (dateOfBirth === null) return;
        await updateRow("customers", customer.id, {
            full_name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            date_of_birth: dateOfBirth.trim() || null
        });
        await loadCloudData();
        renderAll();
        alert("Customer details updated successfully.");
    } catch (error) {
        showAppError(error.message);
        alert("Could not update customer: " + error.message);
    }
}

function viewCustomer(id) {
    const customer = customers.find(item => String(item.id) === String(id));
    if (!customer) return;
    const metrics = vineCustomerMetrics(customer);
    const customerAppointments = [...metrics.appointments].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const customerSales = [...metrics.sales].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const customerInvoices = [...metrics.invoices].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const serviceCounts = {};
    metrics.completedAppointments.forEach(item => {
        const name = item.service || "Service";
        serviceCounts[name] = (serviceCounts[name] || 0) + 1;
    });
    const serviceRows = Object.entries(serviceCounts).sort((a, b) => b[1] - a[1]).map(([name, visits]) =>
        `<tr><td>${escapeHTML(name)}</td><td>${visits}</td></tr>`
    ).join("") || '<tr><td colspan="2" style="text-align:center;padding:12px;color:#8490a3">No completed services yet.</td></tr>';
    const appointmentRows = customerAppointments.map(item =>
        `<tr><td>${escapeHTML(item.date || "—")}</td><td>${escapeHTML(item.time || "—")}</td><td>${escapeHTML(item.service || "—")}</td><td>${escapeHTML(item.staff || "—")}</td><td>${escapeHTML(item.status || "—")}</td></tr>`
    ).join("") || '<tr><td colspan="5" style="text-align:center;padding:12px;color:#8490a3">No appointments recorded.</td></tr>';
    const salesRows = customerSales.map(item =>
        `<tr><td>${escapeHTML(item.date || "—")}</td><td>${escapeHTML(item.description || "Sale")}</td><td>${money(item.amount)}</td><td>${money(item.amount)}</td><td>Sale</td></tr>`
    ).join("");
    const invoiceRows = customerInvoices.map(item =>
        `<tr><td>${escapeHTML(item.date || "—")}</td><td>${escapeHTML(item.number || "Invoice")}</td><td>${money(item.total)}</td><td>${money(item.paid)}</td><td>${escapeHTML(item.status || "—")}</td></tr>`
    ).join("");
    const paymentRows = salesRows + invoiceRows;
    const existing = document.getElementById("vineCustomerDetail");
    if (existing) existing.remove();
    const overlay = document.createElement("div");
    overlay.id = "vineCustomerDetail";
    overlay.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto";
    overlay.innerHTML = `
        <div style="background:#fff;color:#14243d;border-radius:18px;padding:22px;width:100%;max-width:920px;max-height:92vh;overflow:auto;box-shadow:0 18px 55px #0003">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
                <div><p style="margin:0;color:#d66a91;font-size:12px;font-weight:700;letter-spacing:1px">CUSTOMER PROFILE</p><h2 style="margin:5px 0 12px">${escapeHTML(customer.name)}</h2><span class="vine-customer-loyalty ${metrics.completedVisits >= 5 ? "regular" : metrics.completedVisits >= 2 ? "returning" : "new"}">${escapeHTML(metrics.loyalty)}</span></div>
                <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary" onclick="vineRebookCustomer('${escapeHTML(customer.id)}')">Book Again</button><button class="action-btn" onclick="document.getElementById('vineCustomerDetail').remove()">Close</button></div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:18px 0">
                <div class="vine-profile-stat"><small>Phone</small><strong>${escapeHTML(customer.phone || "Not provided")}</strong></div>
                <div class="vine-profile-stat"><small>Email</small><strong>${escapeHTML(customer.email || "Not provided")}</strong></div>
                <div class="vine-profile-stat"><small>Date of birth</small><strong>${escapeHTML(customer.dateOfBirth || "Not provided")}</strong></div>
                <div class="vine-profile-stat"><small>Completed visits</small><strong>${metrics.completedVisits}</strong></div>
                <div class="vine-profile-stat"><small>Loyalty points</small><strong>${metrics.points}</strong></div>
                <div class="vine-profile-stat"><small>Lifetime spend</small><strong>${money(metrics.spend)}</strong></div>
                <div class="vine-profile-stat"><small>Last completed visit</small><strong>${escapeHTML(metrics.lastVisit || "Not yet")}</strong></div>
            </div>
            <h3 style="margin:20px 0 8px">Services received</h3>
            <div class="table-responsive"><table><thead><tr><th>Service</th><th>Completed visits</th></tr></thead><tbody>${serviceRows}</tbody></table></div>
            <h3 style="margin:20px 0 8px">Appointment history</h3>
            <div class="table-responsive"><table><thead><tr><th>Date</th><th>Time</th><th>Service</th><th>Staff</th><th>Status</th></tr></thead><tbody>${appointmentRows}</tbody></table></div>
            <h3 style="margin:20px 0 8px">Sales and invoice history</h3>
            <div class="table-responsive"><table><thead><tr><th>Date</th><th>Record</th><th>Invoice total / Sale</th><th>Amount paid</th><th>Status</th></tr></thead><tbody>${paymentRows || '<tr><td colspan="5" style="text-align:center;padding:12px;color:#8490a3">No sales or invoices recorded.</td></tr>'}</tbody></table></div>
        </div>`;
    overlay.addEventListener("click", event => {
        if (event.target === overlay) overlay.remove();
    });
    document.body.appendChild(overlay);
}

async function deleteCustomer(id) {
    const customer = customers.find(item => String(item.id) === String(id));
    if (!customer || !confirm("Delete " + customer.name + "? This cannot be undone.")) return;
    try {
        await deleteRow("customers", customer.id);
        await loadCloudData();
        renderAll();
        alert("Customer deleted.");
    } catch (error) {
        showAppError(error.message);
        alert("This customer could not be deleted. They may have linked appointments, invoices or sales. Keep the customer record so their history remains safe. Details: " + error.message);
    }
}

/* SERVICES */

function renderServices() {
    const grid = document.getElementById("servicesGrid");
    if (!grid) return;

    grid.innerHTML = services.map((service, index) => `
        <div class="service-card">
            <span class="stat-icon pink">✦</span>
            <h3>${escapeHTML(service.name)}</h3>
            <p>${escapeHTML(service.category)}</p>
            <div class="service-price">${money(service.price)}</div>
            <button class="action-btn" onclick="deleteService(${index})">Remove Service</button>
        </div>
    `).join("") || "<p>No services added yet.</p>";
}

async function addService() {
    try {
        const name = await vineFormPrompt("Enter service name:");
        if (!name || !name.trim()) return;

        const category = await vineFormSelect("Choose service category", [
            { value: "Hair", label: "Hair" }, { value: "Barbering", label: "Barbering" },
            { value: "Nails", label: "Nails" }, { value: "Makeup", label: "Makeup" },
            { value: "Skincare", label: "Skincare" }, { value: "Waxing", label: "Waxing" },
            { value: "Massage", label: "Massage" }, { value: "Other", label: "Other" }
        ]);
        if (!category || !category.trim()) return;

        const price = Number(await vineFormPrompt("Enter service price in KSh:"));
        if (!Number.isFinite(price) || price <= 0) {
            alert("Please enter a valid price.");
            return;
        }

        const row = await insertRow("services", {
            service_name: name.trim(),
            category: category.trim(),
            price,
            duration_minutes: 30
        });

        services.unshift({
            id: row.id, name: row.service_name, category: row.category || "",
            price: Number(row.price), duration: row.duration_minutes || 30
        });

        renderAll();
        alert("Service saved to VINE cloud database!");
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

async function deleteService(index) {
    const service = services[index];
    if (!service || !confirm("Remove this service?")) return;

    try {
        await deleteRow("services", service.id);
        await loadCloudData();
        renderAll();
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

/* STAFF */

function vineStaffCommission(person) {
    return appointments
        .filter(item => String(item.staffId) === String(person.id) && item.status === "Completed")
        .reduce((total, item) => {
            const service = services.find(row => String(row.id) === String(item.serviceId));
            return total + Number(service?.price || 0) * Number(person.commissionRate || 0) / 100;
        }, 0);
}

function renderStaff() {
    if (typeof vineEnsureUpgradeStyles === "function") vineEnsureUpgradeStyles();
    const table = document.getElementById("staffTable");
    if (!table) return;

    const active = staff.filter(person => person.status === "Active").length;
    const commissionTotal = staff.reduce((sum, person) => sum + vineStaffCommission(person), 0);
    let overview = document.getElementById("vineStaffOverview");
    if (!overview) {
        overview = document.createElement("div");
        overview.id = "vineStaffOverview";
        overview.className = "vine-report-grid";
        const section = document.getElementById("staff");
        const panel = section?.querySelector(".dashboard-panel");
        if (panel) panel.insertAdjacentElement("beforebegin", overview);
    }
    if (overview) overview.innerHTML = `
      <div class="vine-report-card"><span>Total team members</span><strong>${staff.length}</strong></div>
      <div class="vine-report-card"><span>Active staff</span><strong>${active}</strong></div>
      <div class="vine-report-card"><span>Estimated commissions</span><strong>${money(commissionTotal)}</strong></div>`;

    table.innerHTML = staff.map(person => `
        <tr>
            <td><strong>${escapeHTML(person.name)}</strong></td>
            <td>${escapeHTML(person.role)}</td>
            <td>${escapeHTML(person.phone)}</td>
            <td>${Number(person.commissionRate || 0)}%</td>
            <td><strong>${money(vineStaffCommission(person))}</strong><div style="font-size:11px;color:#8490a3">Completed services estimate</div></td>
            <td>
                <span class="status">${escapeHTML(person.status)}</span>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
                    <button class="action-btn" onclick="editStaff('${escapeHTML(person.id)}')">Edit</button>
                    <button class="action-btn" onclick="toggleStaffStatus('${escapeHTML(person.id)}')">${person.status === "Active" ? "Deactivate" : "Activate"}</button>
                    <button class="action-btn" onclick="deleteStaffById('${escapeHTML(person.id)}')">Remove</button>
                </div>
            </td>
        </tr>
    `).join("") || emptyRow(6, "No staff registered.");
}

async function addStaff() {
    try {
        const name = await vineFormPrompt("Enter employee name:");
        if (!name || !name.trim()) return;
        const role = await vineFormSelect("Choose employee role", [
            { value: "Stylist", label: "Stylist" }, { value: "Barber", label: "Barber" },
            { value: "Beautician", label: "Beautician" }, { value: "Nail Technician", label: "Nail Technician" },
            { value: "Lash Tech", label: "Lash Tech" }, { value: "Ear Piercing", label: "Ear Piercing" },
            { value: "Makeup Artist", label: "Makeup Artist" }, { value: "Receptionist", label: "Receptionist" },
            { value: "Manager", label: "Manager" }, { value: "Other", label: "Other" }
        ]);
        if (!role) return;
        const phone = await vineFormPrompt("Enter employee phone number:", "");
        if (phone === null) return;
        const rateInput = await vineFormPrompt("Commission percentage (enter 0 if none):", "0", "number");
        if (rateInput === null) return;
        const commissionRate = Number(rateInput);
        if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
            alert("Commission must be between 0 and 100 percent.");
            return;
        }

        const row = await insertRow("staff", {
            full_name: name.trim(), role: role.trim(), phone: phone.trim(),
            status: "Active", commission_rate: commissionRate
        });
        staff.unshift({
            id: row.id, name: row.full_name, role: row.role || "",
            phone: row.phone || "", status: row.status || "Active",
            commissionRate: Number(row.commission_rate || 0)
        });
        renderAll();
        alert("Staff member saved successfully.");
    } catch (error) {
        showAppError(error.message);
        alert("Could not save staff member: " + error.message);
    }
}

async function editStaff(id) {
    const person = staff.find(item => String(item.id) === String(id));
    if (!person) return;
    try {
        const name = await vineFormPrompt("Employee name:", person.name || "");
        if (name === null || !name.trim()) return;
        const role = await vineFormPrompt("Employee role:", person.role || "");
        if (role === null) return;
        const phone = await vineFormPrompt("Employee phone:", person.phone || "");
        if (phone === null) return;
        const rateInput = await vineFormPrompt("Commission percentage (0 to 100):", String(person.commissionRate || 0), "number");
        if (rateInput === null) return;
        const commissionRate = Number(rateInput);
        if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
            alert("Commission must be between 0 and 100 percent.");
            return;
        }
        await updateRow("staff", person.id, {
            full_name: name.trim(), role: role.trim(), phone: phone.trim(),
            commission_rate: commissionRate
        });
        await loadCloudData();
        renderAll();
        alert("Staff details updated.");
    } catch (error) {
        showAppError(error.message);
        alert("Could not update staff member: " + error.message);
    }
}

async function toggleStaffStatus(id) {
    const person = staff.find(item => String(item.id) === String(id));
    if (!person) return;
    const nextStatus = person.status === "Active" ? "Inactive" : "Active";
    try {
        await updateRow("staff", person.id, { status: nextStatus });
        await loadCloudData();
        renderAll();
    } catch (error) {
        showAppError(error.message);
        alert("Could not update staff status: " + error.message);
    }
}

async function deleteStaffById(id) {
    const person = staff.find(item => String(item.id) === String(id));
    if (!person || !confirm("Remove " + person.name + "? This may be blocked if appointment history refers to this employee.")) return;
    try {
        await deleteRow("staff", person.id);
        await loadCloudData();
        renderAll();
    } catch (error) {
        showAppError(error.message);
        alert("Could not remove staff member: " + error.message);
    }
}

// Backwards-compatible handler for older staff table buttons.
async function deleteStaff(index) {
    const person = staff[index];
    if (person) await deleteStaffById(person.id);
}

/* INVENTORY */

function renderInventory() {
    vineEnsureUpgradeStyles();
    const table = document.getElementById("inventoryTable");
    if (!table) return;

    const lowStock = inventory.filter(product => Number(product.quantity) <= 5).length;
    const stockValue = inventory.reduce((sum, product) => sum + Number(product.quantity || 0) * Number(product.buyingPrice || 0), 0);
    let summary = document.getElementById("vineInventorySummary");
    if (!summary) {
        summary = document.createElement("div");
        summary.id = "vineInventorySummary";
        summary.className = "vine-report-grid";
        const section = document.getElementById("inventory");
        const panel = section?.querySelector(".dashboard-panel");
        if (panel) panel.parentNode.insertBefore(summary, panel);
    }
    if (summary) summary.innerHTML = `
        <div class="vine-report-card"><span>Products</span><strong>${inventory.length}</strong></div>
        <div class="vine-report-card"><span>Low-stock products (5 or less)</span><strong>${lowStock}</strong></div>
        <div class="vine-report-card"><span>Estimated stock cost value</span><strong>${money(stockValue)}</strong></div>`;

    table.innerHTML = inventory.map(product => `
        <tr>
            <td>${escapeHTML(product.name)}</td>
            <td>${escapeHTML(product.category)}</td>
            <td>${Number(product.quantity)}</td>
            <td>${money(product.buyingPrice)}</td>
            <td>${money(product.price)}</td>
            <td>${Number(product.quantity) <= 5
                ? '<span class="status pending">Low Stock</span>'
                : '<span class="status">In Stock</span>'}</td>
            <td>
                <button class="action-btn" onclick="adjustProductStock('${escapeHTML(product.id)}')">Adjust Stock</button>
                <button class="action-btn" onclick="editProduct('${escapeHTML(product.id)}')">Edit</button>
                <button class="action-btn" onclick="deleteProductById('${escapeHTML(product.id)}')">Remove</button>
            </td>
        </tr>
    `).join("") || emptyRow(7, "No products in inventory.");
}

async function addProduct() {
    try {
        const name = await vineFormPrompt("Enter product name:");
        if (!name || !name.trim()) return;
        const category = await vineFormSelect("Choose product category", [
            { value: "Hair Products", label: "Hair Products" }, { value: "Skincare", label: "Skincare" },
            { value: "Cosmetics", label: "Cosmetics" }, { value: "Nail Products", label: "Nail Products" },
            { value: "Barbering Products", label: "Barbering Products" }, { value: "Other", label: "Other" }
        ]);
        if (!category) return;
        const quantity = Number(await vineFormPrompt("Enter opening stock quantity:", "0", "number"));
        const buyingPrice = Number(await vineFormPrompt("Enter buying price per item (KSh):", "0", "number"));
        const price = Number(await vineFormPrompt("Enter selling price per item (KSh):", "", "number"));
        if (!Number.isInteger(quantity) || quantity < 0 || !Number.isFinite(buyingPrice) || buyingPrice < 0 ||
            !Number.isFinite(price) || price <= 0) {
            alert("Enter a whole-number quantity and valid non-negative buying price and positive selling price.");
            return;
        }
        const row = await insertRow("inventory", {
            product_name: name.trim(), category: category.trim(), quantity,
            buying_price: buyingPrice, selling_price: price
        });
        inventory.unshift({
            id: row.id, name: row.product_name, category: row.category || "",
            quantity: Number(row.quantity), buyingPrice: Number(row.buying_price || 0),
            price: Number(row.selling_price || 0)
        });
        renderAll();
        alert("Product saved successfully!");
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

async function editProduct(id) {
    const product = inventory.find(item => String(item.id) === String(id));
    if (!product) return;
    try {
        const name = await vineFormPrompt("Product name:", product.name);
        if (name === null || !name.trim()) return;
        const category = await vineFormPrompt("Category:", product.category);
        if (category === null || !category.trim()) return;
        const quantity = Number(await vineFormPrompt("Current quantity:", String(product.quantity), "number"));
        const buyingPrice = Number(await vineFormPrompt("Buying price per item (KSh):", String(product.buyingPrice), "number"));
        const price = Number(await vineFormPrompt("Selling price per item (KSh):", String(product.price), "number"));
        if (!Number.isInteger(quantity) || quantity < 0 || !Number.isFinite(buyingPrice) || buyingPrice < 0 ||
            !Number.isFinite(price) || price <= 0) {
            alert("Please enter valid quantity and prices.");
            return;
        }
        await updateRow("inventory", product.id, {
            product_name: name.trim(), category: category.trim(), quantity,
            buying_price: buyingPrice, selling_price: price
        });
        await loadCloudData();
        renderAll();
        alert("Product details updated.");
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

async function adjustProductStock(id) {
    const product = inventory.find(item => String(item.id) === String(id));
    if (!product) return;
    try {
        const action = await vineFormSelect("Choose stock adjustment", [
            { value: "add", label: "Add stock received" },
            { value: "remove", label: "Remove damaged / used stock" }
        ]);
        if (!action) return;
        const amount = Number(await vineFormPrompt("How many units?", "1", "number"));
        if (!Number.isInteger(amount) || amount <= 0) {
            alert("Enter a whole number greater than zero.");
            return;
        }
        const nextQuantity = action === "add" ? Number(product.quantity) + amount : Number(product.quantity) - amount;
        if (nextQuantity < 0) {
            alert("You cannot remove more stock than is currently available.");
            return;
        }
        await updateRow("inventory", product.id, { quantity: nextQuantity });
        await loadCloudData();
        renderAll();
        alert("Stock quantity updated.");
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

async function deleteProductById(id) {
    const product = inventory.find(item => String(item.id) === String(id));
    if (!product || !confirm("Remove " + product.name + " from inventory?")) return;
    try {
        await deleteRow("inventory", product.id);
        await loadCloudData();
        renderAll();
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

async function deleteProduct(index) {
    const product = inventory[index];
    if (product) await deleteProductById(product.id);
}
/* SALES */

function renderSales() {
    const total = sales.reduce((sum, item) => sum + Number(item.amount), 0);

    const totalElement = document.getElementById("salesTotal");
    const countElement = document.getElementById("transactionCount");
    const table = document.getElementById("salesTable");

    if (totalElement) totalElement.textContent = money(total);
    if (countElement) countElement.textContent = sales.length;

    if (table) {
        table.innerHTML = sales.map(item => `
            <tr>
                <td>${escapeHTML(item.description)}</td>
                <td>${money(item.amount)}</td>
                <td>${escapeHTML(item.method)}</td>
                <td>${escapeHTML(item.date)}</td>
            </tr>
        `).join("") || emptyRow(4, "No sales recorded yet.");
    }
}

async function addSale() {
    try {
        const description = await vineFormPrompt("Enter sale description:");
        if (!description || !description.trim()) return;

        const amount = Number(await vineFormPrompt("Enter amount in KSh:"));
        if (!Number.isFinite(amount) || amount <= 0) {
            alert("Please enter a valid amount.");
            return;
        }

        const method = await vineFormPrompt("Enter payment method: Cash, M-Pesa or Card", "M-Pesa");
        if (!method || !method.trim()) return;

        const row = await insertRow("sales", {
            description: description.trim(),
            amount,
            payment_method: method.trim(),
            sale_date: new Date().toISOString()
        });

        sales.unshift({
            id: row.id, description: row.description, amount: Number(row.amount),
            method: row.payment_method || "Cash",
            date: String(row.sale_date || row.created_at).slice(0, 10)
        });

        renderAll();
        alert("Sale saved to VINE cloud database!");
    } catch (error) {
        showAppError(error.message);
        alert(error.message);
    }
}

/* INVOICE MANAGEMENT */
function showInvoiceForm() {
 const panel=document.getElementById("invoiceFormPanel"), select=document.getElementById("invoiceCustomer");
 if(!businessReady||!panel||!select)return;
 select.innerHTML='<option value="">Select customer</option>'+customers.map(c=>'<option value="'+escapeHTML(c.id)+'">'+escapeHTML(c.name)+'</option>').join("");
 const description=document.getElementById("invoiceDescription");
 const field=description?.closest(".form-group");
 if(field && !document.getElementById("invoiceSavedItem")) {
   const picker=document.createElement("div");
   picker.className="form-group full-width";
   picker.innerHTML='<label for="invoiceSavedItem">Choose saved service or product (optional)</label><select id="invoiceSavedItem"></select>';
   field.parentNode.insertBefore(picker,field);
   document.getElementById("invoiceSavedItem").addEventListener("change",()=>{
     const [kind,id]=document.getElementById("invoiceSavedItem").value.split(":");
     const list=kind==="service"?services:inventory;
     const item=list.find(x=>String(x.id)===id);
     if(item){document.getElementById("invoiceDescription").value=item.name;document.getElementById("invoiceUnitPrice").value=item.price;updateInvoicePreview();}
   });
 }
 const saved=document.getElementById("invoiceSavedItem");
 if(saved) saved.innerHTML='<option value="">Select saved item to fill description and price</option><optgroup label="Services">'+services.map(x=>'<option value="service:'+escapeHTML(x.id)+'">'+escapeHTML(x.name)+' — '+money(x.price)+'</option>').join("")+'</optgroup><optgroup label="Products">'+inventory.map(x=>'<option value="product:'+escapeHTML(x.id)+'">'+escapeHTML(x.name)+' — '+money(x.price)+'</option>').join("")+'</optgroup>';
 panel.style.display="block"; panel.scrollIntoView({behavior:"smooth",block:"start"}); bindInvoiceForm();
}
function hideInvoiceForm(){const p=document.getElementById("invoiceFormPanel");if(p)p.style.display="none";document.getElementById("invoiceForm")?.reset();updateInvoicePreview();}
function updateInvoicePreview(){const q=Number(document.getElementById("invoiceQuantity")?.value||0),p=Number(document.getElementById("invoiceUnitPrice")?.value||0),d=Number(document.getElementById("invoiceDiscount")?.value||0),o=document.getElementById("invoiceTotalPreview");if(o)o.textContent=money(Math.max(0,q*p-d));}
function bindInvoiceForm(){const f=document.getElementById("invoiceForm");if(!f||f.dataset.vineBound==="true")return;f.dataset.vineBound="true";["invoiceQuantity","invoiceUnitPrice","invoiceDiscount"].forEach(id=>document.getElementById(id)?.addEventListener("input",updateInvoicePreview));f.addEventListener("submit",saveInvoice);updateInvoicePreview();}
async function saveInvoice(event){
 event.preventDefault();const b=document.querySelector('#invoiceForm button[type="submit"]');if(b)b.disabled=true;
 try{
  const customer=customers.find(c=>c.id===document.getElementById("invoiceCustomer").value),description=document.getElementById("invoiceDescription").value.trim(),quantity=Number(document.getElementById("invoiceQuantity").value),unitPrice=Number(document.getElementById("invoiceUnitPrice").value),discount=Number(document.getElementById("invoiceDiscount").value||0),amountPaid=Number(document.getElementById("invoiceAmountPaid").value||0),paymentMethod=document.getElementById("invoicePaymentMethod").value||null,dueDate=document.getElementById("invoiceDueDate").value||null,subtotal=quantity*unitPrice,total=Math.max(0,subtotal-discount);
  if(!customer)throw new Error("Please select a customer.");if(!description)throw new Error("Enter an invoice description.");if(!Number.isInteger(quantity)||quantity<1)throw new Error("Quantity must be at least 1.");if(!Number.isFinite(unitPrice)||unitPrice<0)throw new Error("Enter a valid price.");if(!Number.isFinite(discount)||discount<0||discount>subtotal)throw new Error("Discount cannot exceed subtotal.");if(!Number.isFinite(amountPaid)||amountPaid<0||amountPaid>total)throw new Error("Amount paid cannot exceed invoice total.");
  const balance=total-amountPaid,status=balance===0?"Paid":amountPaid>0?"Partial":"Unpaid",number="VINE-"+todayISO().replace(/-/g,"")+"-"+Math.random().toString(36).slice(2,7).toUpperCase();
  await insertRow("invoices",{invoice_number:number,customer_id:customer.id,customer_name:customer.name,customer_phone:customer.phone||null,description,quantity,unit_price:unitPrice,subtotal,discount,total,amount_paid:amountPaid,balance,payment_status:status,payment_method:paymentMethod,invoice_date:todayISO(),due_date:dueDate});
  await loadCloudData();renderAll();hideInvoiceForm();alert("Invoice saved successfully.");
 }catch(error){showAppError(error.message);alert(error.message);}finally{if(b)b.disabled=false;}
}
function renderInvoices(){
 const t=document.getElementById("invoicesTable");if(!t)return;
 const paid=invoices.filter(i=>i.status==="Paid").length,unpaid=invoices.filter(i=>i.balance>0).length,balance=invoices.reduce((s,i)=>s+i.balance,0);
 if(document.getElementById("invoiceCount"))document.getElementById("invoiceCount").textContent=invoices.length;
 if(document.getElementById("paidInvoiceCount"))document.getElementById("paidInvoiceCount").textContent=paid;
 if(document.getElementById("unpaidInvoiceCount"))document.getElementById("unpaidInvoiceCount").textContent=unpaid;
 if(document.getElementById("invoiceOutstanding"))document.getElementById("invoiceOutstanding").textContent=money(balance);
 t.innerHTML=invoices.map((i,index)=>'<tr><td>'+escapeHTML(i.number)+'</td><td>'+escapeHTML(i.customer)+'</td><td>'+escapeHTML(i.date)+'</td><td>'+money(i.total)+'</td><td>'+money(i.paid)+'</td><td>'+money(i.balance)+'</td><td>'+statusBadge(i.status)+'</td><td><button type="button" class="action-btn" onclick="printInvoice('+index+')">Print Invoice</button> <button type="button" class="action-btn" '+(i.paid>0?'onclick="printInvoiceReceipt('+index+')"':'disabled title="Record a payment before printing a receipt"')+'>Receipt</button></td></tr>').join("")||emptyRow(8,"No invoices created yet.");bindInvoiceForm();
}

/* PRINT INVOICE AND RECEIPT INSIDE THE INSTALLED APP
   Avoids window.open(), which can be blocked or unreliable in installed PWAs. */
function vineOpenPrintDocument(title, content) {
    const oldArea = document.getElementById("vinePrintArea");
    if (oldArea) oldArea.remove();

    let printStyle = document.getElementById("vinePrintStyle");
    if (!printStyle) {
        printStyle = document.createElement("style");
        printStyle.id = "vinePrintStyle";
        printStyle.textContent = `
            @media print {
                body > *:not(#vinePrintArea) { display: none !important; }
                #vinePrintArea {
                    display: block !important;
                    position: static !important;
                    width: 100% !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #fff !important;
                }
                #vinePrintArea .sheet {
                    max-width: none !important;
                    margin: 0 auto !important;
                    border: 0 !important;
                    border-radius: 0 !important;
                    box-shadow: none !important;
                }
                @page { size: auto; margin: 12mm; }
            }
        `;
        document.head.appendChild(printStyle);
    }

    const area = document.createElement("section");
    area.id = "vinePrintArea";
    area.style.cssText = "position:fixed;inset:0;z-index:1000000;overflow:auto;background:#fff;padding:18px;color:#14243d;";
    area.innerHTML = `
        <div style="max-width:760px;margin:0 auto 16px;display:flex;gap:10px;justify-content:flex-end;" class="no-print">
            <button type="button" id="vinePrintNow" style="padding:12px 20px;border:0;border-radius:9px;background:#14243d;color:white;font-weight:700;">Print / Save PDF</button>
            <button type="button" id="vinePrintClose" style="padding:12px 20px;border:1px solid #cbd5e1;border-radius:9px;background:white;color:#14243d;font-weight:700;">Close</button>
        </div>
        <div class="vine-print-content">${content}</div>`;
    document.body.appendChild(area);

    const printButton = document.getElementById("vinePrintNow");
    const closeButton = document.getElementById("vinePrintClose");
    const printStyleForButtons = document.createElement("style");
    printStyleForButtons.textContent = "@media print {.no-print{display:none!important}}";
    printStyleForButtons.id = "vinePrintButtonStyle";
    document.head.appendChild(printStyleForButtons);

    const close = () => {
        area.remove();
        printStyleForButtons.remove();
        window.removeEventListener("afterprint", close);
    };
    closeButton.addEventListener("click", close);
    printButton.addEventListener("click", () => window.print());
    window.addEventListener("afterprint", close, { once: true });

    // Show the document in-app first; user can tap Print / Save PDF.
    area.scrollIntoView({ behavior: "smooth", block: "start" });
}
function vineInvoicePrintMarkup(item, receiptMode) {
    const receiptTitle = receiptMode ? "PAYMENT RECEIPT" : "INVOICE";
    const details = [
        ["Invoice number", item.number], ["Date", item.date], ["Customer", item.customer],
        ["Phone", item.phone || "—"], ["Description", item.description],
        ["Quantity", item.quantity], ["Unit price", money(item.unitPrice)],
        ["Subtotal", money(item.subtotal)], ["Discount", money(item.discount)]
    ];
    const detailRows = details.map(([label, value]) =>
        '<div class="line"><span>' + escapeHTML(label) + '</span><strong>' + escapeHTML(value) + '</strong></div>'
    ).join("");
    const paymentRows = receiptMode
        ? '<div class="line"><span>Payment received</span><strong>' + money(item.paid) + '</strong></div><div class="line"><span>Payment method</span><strong>' + escapeHTML(item.paymentMethod || "Not specified") + '</strong></div><div class="line"><span>Remaining balance</span><strong>' + money(item.balance) + '</strong></div>'
        : '<div class="line"><span>Amount paid</span><strong>' + money(item.paid) + '</strong></div><div class="line"><span>Balance due</span><strong>' + money(item.balance) + '</strong></div><div class="line"><span>Payment status</span><strong>' + escapeHTML(item.status) + '</strong></div><div class="line"><span>Due date</span><strong>' + escapeHTML(item.dueDate || "Not specified") + '</strong></div>';
    return '<style>.sheet{max-width:720px;margin:0 auto;border:1px solid #e5e7eb;padding:30px;border-radius:12px;font:14px Arial,sans-serif;color:#14243d;line-height:1.5}.sheet h1{letter-spacing:3px;margin:0;color:#14243d}.sheet h2{margin:4px 0 22px;color:#d66a91;font-size:17px}.sheet .muted{color:#68758a;font-size:12px}.sheet .top{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #e889ae;padding-bottom:18px}.sheet .line{display:flex;justify-content:space-between;gap:20px;padding:11px 0;border-bottom:1px solid #edf0f5}.sheet .total{font-size:18px;font-weight:bold}.sheet .notice{margin-top:22px;padding:14px;background:#fff0f5;border-radius:8px}.sheet .footer{text-align:center;margin-top:35px;color:#68758a;font-size:12px}</style>' +
        '<div class="sheet"><div class="top"><div><h1>VINE</h1><div class="muted">BEAUTYSUITE</div><p>' + escapeHTML(settings.name || "Beauty Business") + '<br>' + escapeHTML(settings.phone || "") + '</p></div><div style="text-align:right"><h2>' + receiptTitle + '</h2><strong>' + escapeHTML(item.number) + '</strong></div></div><h3>Customer & item details</h3>' + detailRows + '<div class="line total"><span>Invoice total</span><strong>' + money(item.total) + '</strong></div>' + paymentRows + '<div class="footer">' + (receiptMode ? "Thank you. This document confirms the payment recorded above." : "Please keep this invoice for your records.") + '<br>Beauty business. Brilliantly managed.</div></div>';
}
function printInvoice(index) {
    const item = invoices[index];
    if (!item) { alert("Invoice not found. Refresh the page and try again."); return; }
    vineOpenPrintDocument("VINE Invoice " + item.number, vineInvoicePrintMarkup(item, false));
}
function printInvoiceReceipt(index) {
    const item = invoices[index];
    if (!item) { alert("Receipt not found. Refresh the page and try again."); return; }
    if (!(Number(item.paid) > 0)) { alert("No payment has been recorded for this invoice yet. Record a payment before printing a receipt."); return; }
    vineOpenPrintDocument("VINE Payment Receipt " + item.number, vineInvoicePrintMarkup(item, true));
}

/* REPORTS */

function vineReportRows(period) {
    const now = new Date();
    const start = new Date(now);
    if (period === "7") start.setDate(now.getDate() - 6);
    else if (period === "30") start.setDate(now.getDate() - 29);
    else if (period === "month") start.setDate(1);
    else return { sales: sales.slice(), appointments: appointments.slice() };
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const inRange = value => {
        if (!value) return false;
        const date = new Date(String(value).slice(0, 10) + "T00:00:00");
        return !Number.isNaN(date.getTime()) && date >= start && date <= end;
    };
    return {
        sales: sales.filter(item => inRange(item.date)),
        appointments: appointments.filter(item => inRange(item.date))
    };
}

function renderReports() {
    const reportCustomers = document.getElementById("reportCustomers");
    const reportServices = document.getElementById("reportServices");
    const reportAppointments = document.getElementById("reportAppointments");
    const summary = document.getElementById("businessSummary");
    const period = document.getElementById("vineReportPeriod")?.value || "month";
    const data = vineReportRows(period);
    const totalSales = data.sales.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const totalAppointments = data.appointments.length;
    const completed = data.appointments.filter(item => item.status === "Completed").length;
    const cancelled = data.appointments.filter(item => item.status === "Cancelled").length;
    const pending = data.appointments.filter(item => item.status === "Pending").length;
    const confirmed = data.appointments.filter(item => item.status === "Confirmed").length;

    if (reportCustomers) reportCustomers.textContent = customers.length;
    if (reportServices) reportServices.textContent = services.length;
    const reportSales = document.getElementById("reportSales");
    if (reportSales) reportSales.textContent = money(totalSales);
    if (reportAppointments) reportAppointments.textContent = totalAppointments;

    if (summary) {
        summary.textContent = `For the selected period, VINE recorded ${data.sales.length} sales worth ${money(totalSales)} and ${totalAppointments} appointments. There are ${customers.length} registered customers and ${services.length} available services.`;
    }

    const section = document.getElementById("reports");
    if (!section) return;
    let panel = document.getElementById("vineAdvancedReports");
    if (!panel) {
        panel = document.createElement("div");
        panel.id = "vineAdvancedReports";
        panel.className = "vine-report-extra";
        const summaryPanel = summary?.closest(".dashboard-panel");
        if (summaryPanel) summaryPanel.insertAdjacentElement("afterend", panel);
        else section.appendChild(panel);
    }

    const serviceCounts = {};
    data.appointments.forEach(item => {
        const name = item.service || "Unspecified service";
        serviceCounts[name] = (serviceCounts[name] || 0) + 1;
    });
    const topServices = Object.entries(serviceCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxServiceCount = Math.max(1, ...topServices.map(item => item[1]));

    const methodTotals = {};
    data.sales.forEach(item => {
        const method = item.method || "Other";
        methodTotals[method] = (methodTotals[method] || 0) + Number(item.amount || 0);
    });
    const methods = Object.entries(methodTotals).sort((a, b) => b[1] - a[1]);

    const label = period === "7" ? "Last 7 days" : period === "30" ? "Last 30 days" : period === "month" ? "This month" : "All records";
    panel.innerHTML = `
      <div class="dashboard-panel">
        <div class="panel-header" style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap">
          <div><h3>Performance Overview</h3><p>Sales and bookings for ${label.toLowerCase()}.</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <select id="vineReportPeriod" onchange="renderReports()" aria-label="Report date range" style="padding:10px;border:1px solid #dce2eb;border-radius:9px;background:#fff;color:#14243d">
              <option value="7" ${period === "7" ? "selected" : ""}>Last 7 days</option>
              <option value="30" ${period === "30" ? "selected" : ""}>Last 30 days</option>
              <option value="month" ${period === "month" ? "selected" : ""}>This month</option>
              <option value="all" ${period === "all" ? "selected" : ""}>All records</option>
            </select>
            <button class="btn btn-secondary" type="button" onclick="exportVineReports()">Export CSV</button>
          </div>
        </div>
        <div class="vine-report-grid">
          <div class="vine-report-card"><span>Sales revenue</span><strong>${money(totalSales)}</strong></div>
          <div class="vine-report-card"><span>Appointments</span><strong>${totalAppointments}</strong></div>
          <div class="vine-report-card"><span>Completed bookings</span><strong>${completed}</strong></div>
          <div class="vine-report-card"><span>Pending bookings</span><strong>${pending}</strong></div>
          <div class="vine-report-card"><span>Confirmed bookings</span><strong>${confirmed}</strong></div>
          <div class="vine-report-card"><span>Cancelled bookings</span><strong>${cancelled}</strong></div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px">
          <div class="dashboard-panel">
            <h3>Most Booked Services</h3>
            ${topServices.length ? topServices.map(([name,count]) => `
              <div style="margin:14px 0">
                <div style="display:flex;justify-content:space-between;gap:10px;font-size:13px;margin-bottom:6px"><strong>${escapeHTML(name)}</strong><span>${count} bookings</span></div>
                <div style="height:9px;background:#f1f3f8;border-radius:20px;overflow:hidden"><div style="height:100%;width:${Math.round(count / maxServiceCount * 100)}%;background:#e889ae;border-radius:20px"></div></div>
              </div>`).join("") : '<p style="color:#8490a3">No appointment data for this period.</p>'}
          </div>
          <div class="dashboard-panel">
            <h3>Sales by Payment Method</h3>
            ${methods.length ? methods.map(([method,amount]) => `
              <div style="display:flex;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #edf0f5"><span>${escapeHTML(method)}</span><strong>${money(amount)}</strong></div>`).join("") : '<p style="color:#8490a3">No sales data for this period.</p>'}
          </div>
        </div>
      </div>`;
}

function exportVineReports() {
    const period = document.getElementById("vineReportPeriod")?.value || "month";
    const data = vineReportRows(period);
    const rows = [
        ["Type", "Date", "Description", "Status or payment method", "Amount"],
        ...data.sales.map(item => ["Sale", item.date || "", item.description || "", item.method || "", Number(item.amount || 0)]),
        ...data.appointments.map(item => ["Appointment", item.date || "", [item.customer, item.service, item.staff].filter(Boolean).join(" / "), item.status || "", ""])
    ];
    const csv = rows.map(row => row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vine-business-report-" + todayISO() + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

/* SETTINGS — BUSINESS PROFILE, OPERATIONS AND PREFERENCES */
const vineSettingDefaults = {
  email:"",location:"",logo:"",primary:"#14243d",accent:"#e889ae",
  hours:{Monday:{open:true,start:"09:00",end:"18:00"},Tuesday:{open:true,start:"09:00",end:"18:00"},Wednesday:{open:true,start:"09:00",end:"18:00"},Thursday:{open:true,start:"09:00",end:"18:00"},Friday:{open:true,start:"09:00",end:"18:00"},Saturday:{open:true,start:"09:00",end:"17:00"},Sunday:{open:false,start:"09:00",end:"17:00"}},
  specialHours:"",appointmentInterval:30,advanceBookingDays:60,minimumNoticeHours:2,defaultAppointmentDuration:30,
  requireApproval:true,allowCancellation:true,preventDoubleBooking:true,
  payments:{Cash:true,"M-Pesa":true,Card:false,"Bank Transfer":false},defaultPaymentMethod:"Cash",taxRate:0,
  staffPermissions:{viewSales:false,viewReports:false,manageInventory:false,deleteRecords:false},
  notifications:{booking:true,reminder:true,lowStock:true,payment:true,birthday:true,whatsapp:true},
  invoicePrefix:"VINE",receiptFooter:"Thank you for choosing us!",invoiceTerms:"",invoiceShowLogo:true,invoiceShowContact:true
};
function vineDisplayStorageKey(){return "vineDisplayPreferences_"+(businessId||"default");}
function vineReadDisplayPreferences(){
  const defaults={mode:"light",fontSize:"medium",sidebar:"expanded",theme:"pink",reduceMotion:false};
  try{return Object.assign(defaults,JSON.parse(localStorage.getItem(vineDisplayStorageKey())||"{}"));}catch(error){return defaults;}
}
function vineApplyDisplayPreferences(save){
  const cfg=vineReadDisplayPreferences();
  const get=id=>document.getElementById(id);
  if(save){
    cfg.mode=get("vineDisplayMode")?.value||cfg.mode;
    cfg.fontSize=get("vineFontSize")?.value||cfg.fontSize;
    cfg.sidebar=get("vineSidebarStyle")?.value||cfg.sidebar;
    cfg.theme=get("vineColourTheme")?.value||cfg.theme;
    cfg.reduceMotion=!!get("vineReduceMotion")?.checked;
    localStorage.setItem(vineDisplayStorageKey(),JSON.stringify(cfg));
  }
  document.body.classList.toggle("vine-dark",cfg.mode==="dark");
  document.body.classList.toggle("vine-compact-sidebar",cfg.sidebar==="compact");
  document.body.classList.toggle("vine-reduce-motion",!!cfg.reduceMotion);
  document.documentElement.style.fontSize=cfg.fontSize==="small"?"14px":cfg.fontSize==="large"?"18px":"16px";
  const themes={
    pink:{navy:"#14243d",pink:"#e889ae",pinkDark:"#d66a91",pinkLight:"#fff0f5"},
    blue:{navy:"#12324a",pink:"#55a6d8",pinkDark:"#347eae",pinkLight:"#eaf6ff"},
    purple:{navy:"#30234d",pink:"#a78bdf",pinkDark:"#8063bd",pinkLight:"#f3efff"},
    green:{navy:"#173c35",pink:"#65b99b",pinkDark:"#398e70",pinkLight:"#eaf8f1"}
  };
  const theme=themes[cfg.theme]||themes.pink;
  document.documentElement.style.setProperty("--navy",theme.navy);
  document.documentElement.style.setProperty("--navy-light",theme.navy);
  document.documentElement.style.setProperty("--pink",theme.pink);
  document.documentElement.style.setProperty("--pink-dark",theme.pinkDark);
  document.documentElement.style.setProperty("--pink-light",theme.pinkLight);
  if(!save){
    if(get("vineDisplayMode"))get("vineDisplayMode").value=cfg.mode;
    if(get("vineFontSize"))get("vineFontSize").value=cfg.fontSize;
    if(get("vineSidebarStyle"))get("vineSidebarStyle").value=cfg.sidebar;
    if(get("vineColourTheme"))get("vineColourTheme").value=cfg.theme;
    if(get("vineReduceMotion"))get("vineReduceMotion").checked=!!cfg.reduceMotion;
  }
}

function vineSettingsValue() {
  return Object.assign({},vineSettingDefaults,businessSettings||{},{
    hours:Object.assign({},vineSettingDefaults.hours,(businessSettings||{}).hours||{}),
    payments:Object.assign({},vineSettingDefaults.payments,(businessSettings||{}).payments||{}),
    staffPermissions:Object.assign({},vineSettingDefaults.staffPermissions,(businessSettings||{}).staffPermissions||{}),
    notifications:Object.assign({},vineSettingDefaults.notifications,(businessSettings||{}).notifications||{})
  });
}
function vineSetValue(id,value){const el=document.getElementById(id);if(el)el.value=value??"";}
function vineSetCheck(id,value){const el=document.getElementById(id);if(el)el.checked=!!value;}
function renderSettings() {
  const cfg=vineSettingsValue();
  vineApplyDisplayPreferences(false);
  document.documentElement.style.setProperty("--navy",cfg.primary||"#14243d");
  document.documentElement.style.setProperty("--pink",cfg.accent||"#e889ae");
  const logo=document.querySelector(".sidebar-brand img");if(logo&&cfg.logo)logo.src=cfg.logo;
  vineSetValue("businessName",settings.name);vineSetValue("businessPhone",settings.phone);vineSetValue("businessType",settings.type);
  ["businessEmail","businessLocation","businessLogo","brandPrimary","brandAccent","specialHours","appointmentInterval","advanceBookingDays","minimumNoticeHours","defaultAppointmentDuration","defaultPaymentMethod","defaultTaxRate","invoicePrefix","receiptFooter","invoiceTerms"].forEach(id=>{
    const map={businessEmail:cfg.email,businessLocation:cfg.location,businessLogo:cfg.logo,brandPrimary:cfg.primary,brandAccent:cfg.accent,specialHours:cfg.specialHours,appointmentInterval:cfg.appointmentInterval,advanceBookingDays:cfg.advanceBookingDays,minimumNoticeHours:cfg.minimumNoticeHours,defaultAppointmentDuration:cfg.defaultAppointmentDuration,defaultPaymentMethod:cfg.defaultPaymentMethod,defaultTaxRate:cfg.taxRate,invoicePrefix:cfg.invoicePrefix,receiptFooter:cfg.receiptFooter,invoiceTerms:cfg.invoiceTerms};
    vineSetValue(id,map[id]);
  });
  ["requireApproval","allowCancellation","preventDoubleBooking","invoiceShowLogo","invoiceShowContact"].forEach(id=>vineSetCheck(id,cfg[id]));
  [["payCash",cfg.payments.Cash],["payMpesa",cfg.payments["M-Pesa"]],["payCard",cfg.payments.Card],["payBank",cfg.payments["Bank Transfer"]],
   ["staffViewSales",cfg.staffPermissions.viewSales],["staffViewReports",cfg.staffPermissions.viewReports],["staffManageInventory",cfg.staffPermissions.manageInventory],["staffDeleteRecords",cfg.staffPermissions.deleteRecords],
   ["notifyBooking",cfg.notifications.booking],["notifyReminder",cfg.notifications.reminder],["notifyLowStock",cfg.notifications.lowStock],["notifyPayment",cfg.notifications.payment],["notifyBirthday",cfg.notifications.birthday],["notifyWhatsapp",cfg.notifications.whatsapp]].forEach(x=>vineSetCheck(x[0],x[1]));
  const rows=document.getElementById("vineBusinessHoursRows");
  if(rows) rows.innerHTML=Object.keys(vineSettingDefaults.hours).map(day=>{
    const h=cfg.hours[day]||vineSettingDefaults.hours[day];
    return '<div class="vine-hours-row"><b>'+day+'</b><label class="vine-hours-check"><input type="checkbox" id="hours_'+day+'_open" '+(h.open?'checked':'')+'> Open</label><input type="time" id="hours_'+day+'_start" value="'+escapeHTML(h.start)+'"><input type="time" id="hours_'+day+'_end" value="'+escapeHTML(h.end)+'"></div>';
  }).join("");
}
function vineReadValue(id){return document.getElementById(id)?.value?.trim()||"";}
function vineReadCheck(id){return !!document.getElementById(id)?.checked;}
function vineReadNumber(id,fallback,min,max){const n=Number(vineReadValue(id));return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;}
async function saveSettings() {
  const status=document.getElementById("vineSettingsStatus");
  try {
    const name=vineReadValue("businessName"),phone=vineReadValue("businessPhone"),type=vineReadValue("businessType");
    if(!name){alert("Please enter your business name.");return;}
    const hours={};
    Object.keys(vineSettingDefaults.hours).forEach(day=>{hours[day]={open:vineReadCheck("hours_"+day+"_open"),start:vineReadValue("hours_"+day+"_start")||"09:00",end:vineReadValue("hours_"+day+"_end")||"18:00"};});
    for(const day of Object.keys(hours)){if(hours[day].open&&hours[day].start>=hours[day].end){alert("Please check the opening and closing times for "+day+".");return;}}
    const payments={Cash:vineReadCheck("payCash"),"M-Pesa":vineReadCheck("payMpesa"),Card:vineReadCheck("payCard"),"Bank Transfer":vineReadCheck("payBank")};
    const defaultPaymentMethod=vineReadValue("defaultPaymentMethod");
    if(!payments[defaultPaymentMethod]){alert("Please enable the selected default payment method.");return;}
    const cfg={
      email:vineReadValue("businessEmail"),location:vineReadValue("businessLocation"),logo:vineReadValue("businessLogo"),primary:vineReadValue("brandPrimary")||"#14243d",accent:vineReadValue("brandAccent")||"#e889ae",
      hours,specialHours:vineReadValue("specialHours"),appointmentInterval:vineReadNumber("appointmentInterval",30,5,120),advanceBookingDays:vineReadNumber("advanceBookingDays",60,1,365),minimumNoticeHours:vineReadNumber("minimumNoticeHours",2,0,720),defaultAppointmentDuration:vineReadNumber("defaultAppointmentDuration",30,5,600),
      requireApproval:vineReadCheck("requireApproval"),allowCancellation:vineReadCheck("allowCancellation"),preventDoubleBooking:vineReadCheck("preventDoubleBooking"),
      payments,defaultPaymentMethod,taxRate:vineReadNumber("defaultTaxRate",0,0,100),
      staffPermissions:{viewSales:vineReadCheck("staffViewSales"),viewReports:vineReadCheck("staffViewReports"),manageInventory:vineReadCheck("staffManageInventory"),deleteRecords:vineReadCheck("staffDeleteRecords")},
      notifications:{booking:vineReadCheck("notifyBooking"),reminder:vineReadCheck("notifyReminder"),lowStock:vineReadCheck("notifyLowStock"),payment:vineReadCheck("notifyPayment"),birthday:vineReadCheck("notifyBirthday"),whatsapp:vineReadCheck("notifyWhatsapp")},
      invoicePrefix:vineReadValue("invoicePrefix")||"VINE",receiptFooter:vineReadValue("receiptFooter"),invoiceTerms:vineReadValue("invoiceTerms"),invoiceShowLogo:vineReadCheck("invoiceShowLogo"),invoiceShowContact:vineReadCheck("invoiceShowContact")
    };
    if(status)status.textContent="Saving all settings...";
    const supabase=requireSupabase();
    const {error:profileError}=await supabase.from("businesses").update({business_name:name,phone,business_type:type}).eq("id",businessId).eq("owner_id",currentUser.id);
    if(profileError)throw profileError;
    const {error:settingsError}=await supabase.from("business_settings").upsert({business_id:businessId,settings:cfg,updated_at:new Date().toISOString()},{onConflict:"business_id"});
    if(settingsError)throw settingsError;
    settings={name,phone,type};businessSettings=cfg;
    const brand=document.querySelector(".sidebar-brand img");
    if(brand&&cfg.logo)brand.src=cfg.logo;
    document.documentElement.style.setProperty("--navy",cfg.primary);
    document.documentElement.style.setProperty("--pink",cfg.accent);
    if(status)status.textContent="All settings saved successfully to your secure business account.";
    alert("All VINE business settings have been saved!");
  } catch(error) {
    if(status)status.textContent="Could not save settings: "+error.message;
    showAppError(error.message);alert("Could not save settings: "+error.message);
  }
}
window.vineExportSettings=function(){
  const blob=new Blob([JSON.stringify({business:settings,settings:vineSettingsValue(),exportedAt:new Date().toISOString()},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="vine-settings-backup.json";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
};
window.vineChangeAccountPassword=async function(){
  const input=document.getElementById("newAccountPassword"),password=input?.value||"";
  if(password.length<8){alert("Please enter a password with at least 8 characters.");return;}
  try{const {error}=await requireSupabase().auth.updateUser({password});if(error)throw error;input.value="";alert("Your account password has been updated.");}
  catch(error){alert("Password update failed: "+error.message);}
};


/* RENDER EVERYTHING */

function renderAll() {
    if (!businessReady) return;

    renderDashboard();
    renderAppointments();
    renderCustomers();
    renderCustomerReviews();
    renderServices();
    renderStaff();
    renderInventory();
    renderSales();
    renderInvoices();
    renderReports();
    renderSettings();
    renderVineWaitlist();
    renderVineLoyaltyPanel();
    renderVineMarketingPanel();
    renderVineGrowthInsights();
}

/* =====================================================
   VINE BEAUTYSUITE - FINAL SALES, RECEIPTS & REPORTS UPGRADE
   Uses existing Supabase tables and known column names.
===================================================== */

function vineEnsureUpgradeStyles() {
    if (document.getElementById('vineUpgradeStyles')) return;
    const style = document.createElement('style');
    style.id = 'vineUpgradeStyles';
    style.textContent = `
      .vine-modal-backdrop{position:fixed;inset:0;background:#101a2dcc;z-index:100000;display:grid;place-items:center;padding:18px}
      .vine-modal{background:#fff;width:min(620px,100%);max-height:92vh;overflow:auto;border-radius:18px;padding:24px;box-shadow:0 20px 70px #0004;color:#14243d}
      .vine-modal h2{margin:0 0 6px}.vine-modal p{color:#718096;margin:0 0 18px;font-size:13px}
      .vine-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:13px}
      .vine-field{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}.vine-field label{font-size:12px;font-weight:700;color:#536176}
      .vine-field input,.vine-field select,.vine-field textarea{width:100%;box-sizing:border-box;padding:12px;border:1px solid #dce2eb;border-radius:9px;font:inherit;background:#fff;color:#14243d}
      .vine-total-preview{background:#fff0f5;border:1px solid #f6d5e2;border-radius:12px;padding:14px;margin:10px 0 18px;display:flex;justify-content:space-between;align-items:center;font-weight:700}
      .vine-modal-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}.vine-secondary{border:1px solid #d7deea;background:#fff;color:#34445b;padding:11px 17px;border-radius:9px;cursor:pointer;font-weight:700}
      .vine-modal .primary-btn{border:0;cursor:pointer}.vine-report-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:18px 0}
      .vine-report-card{background:#fff;border:1px solid #edf0f5;border-radius:14px;padding:17px}.vine-report-card span{font-size:12px;color:#7b8798}.vine-report-card strong{display:block;font-size:21px;color:#14243d;margin-top:8px}
      .vine-report-extra{margin-top:18px}.vine-payment-chip{display:inline-block;padding:4px 9px;border-radius:20px;background:#f3f5fa;font-size:11px}
      .vine-sale-actions button{margin:2px}.vine-receipt{font-family:Arial,sans-serif;color:#17243a;max-width:420px;margin:25px auto;padding:22px;border:1px dashed #9aa4b2}
      .vine-receipt h2,.vine-receipt p{text-align:center}.vine-receipt table{width:100%;border-collapse:collapse;margin:20px 0}.vine-receipt td{padding:8px 0;border-bottom:1px solid #e5e7eb}
      @media(max-width:650px){.vine-form-grid,.vine-report-grid{grid-template-columns:1fr}.vine-modal{padding:18px}}
      @media print{body *{visibility:hidden!important}#vinePrintArea,#vinePrintArea *{visibility:visible!important}#vinePrintArea{position:absolute;left:0;top:0;width:100%}}
    `;
    document.head.appendChild(style);
}

function vinePeriodTotal(period) {
    const now = new Date();
    return sales.filter(item => {
        const d = new Date((item.date || todayISO()) + 'T00:00:00');
        if (period === 'today') return item.date === todayISO();
        if (period === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
        const start = new Date(now); start.setDate(now.getDate() - 6); start.setHours(0,0,0,0);
        return d >= start && d <= now;
    }).reduce((sum, item) => sum + Number(item.amount || 0), 0);
}

function renderSales() {
    const total = sales.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const totalElement = document.getElementById('salesTotal');
    const countElement = document.getElementById('transactionCount');
    const table = document.getElementById('salesTable');
    if (totalElement) totalElement.textContent = money(total);
    if (countElement) countElement.textContent = sales.length;
    if (table) {
        table.innerHTML = sales.map((item, index) => `
          <tr><td>${escapeHTML(item.description)}</td><td>${money(item.amount)}</td>
          <td><span class="vine-payment-chip">${escapeHTML(item.method)}</span></td>
          <td>${escapeHTML(item.date)}</td>
          <td class="vine-sale-actions">
            <button class="action-btn" onclick="printSaleReceipt(${index})">Receipt</button>
            <button class="action-btn" style="background:#fee2e2;color:#991b1b;margin-left:6px" onclick="deleteSaleRecord('${escapeHTML(item.id)}')">Delete</button>
          </td></tr>
        `).join('') || emptyRow(5, 'No sales recorded yet.');
        const head = table.closest('table')?.querySelector('thead tr');
        if (head && head.children.length === 4) head.insertAdjacentHTML('beforeend','<th>Actions</th>');
        else if (head && head.children.length === 5 && head.lastElementChild.textContent.trim() === 'Receipt') head.lastElementChild.textContent = 'Actions';
    }
    let summary = document.getElementById('vineSalesPeriodSummary');
    const section = document.getElementById('sales');
    if (section && !summary) {
        summary = document.createElement('div'); summary.id = 'vineSalesPeriodSummary'; summary.className = 'vine-report-grid';
        const panel = section.querySelector('.panel');
        if (panel) panel.parentNode.insertBefore(summary, panel);
    }
    if (summary) summary.innerHTML = `
      <div class="vine-report-card"><span>Today's sales</span><strong>${money(vinePeriodTotal('today'))}</strong></div>
      <div class="vine-report-card"><span>Last 7 days</span><strong>${money(vinePeriodTotal('week'))}</strong></div>
      <div class="vine-report-card"><span>This month</span><strong>${money(vinePeriodTotal('month'))}</strong></div>`;
}

async function deleteSaleRecord(id) {
    const sale = sales.find(item => String(item.id) === String(id));
    if (!sale) return;
    if (!confirm('Delete this sale record for ' + money(sale.amount) + '? This cannot be undone.')) return;
    try {
        await deleteRow('sales', sale.id);
        await loadCloudData();
        renderAll();
        alert('Sale record deleted successfully.');
    } catch (error) {
        showAppError(error.message);
        alert('Could not delete this sale record: ' + error.message);
    }
}

function addSale() {
    vineEnsureUpgradeStyles();
    if (document.getElementById('vineSaleModal')) return;
    const backdrop = document.createElement('div'); backdrop.className = 'vine-modal-backdrop'; backdrop.id = 'vineSaleModal';
    const customerOptions = customers.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`).join('');
    const serviceOptions = services.map(x => `<option value="${escapeHTML(x.id)}" data-price="${Number(x.price)}">${escapeHTML(x.name)} — ${money(x.price)}</option>`).join('');
    const productOptions = inventory.map(x => `<option value="${escapeHTML(x.id)}" data-price="${Number(x.price)}" data-stock="${Number(x.quantity)}">${escapeHTML(x.name)} (${Number(x.quantity)} in stock) — ${money(x.price)}</option>`).join('');
    backdrop.innerHTML = `<div class="vine-modal" role="dialog" aria-modal="true" aria-labelledby="vineSaleTitle">
      <h2 id="vineSaleTitle">Record a Sale</h2><p>Record a service or product payment in your business account.</p>
      <form id="vineSaleForm">
        <div class="vine-form-grid">
          <div class="vine-field"><label for="vineSaleType">Sale type</label><select id="vineSaleType"><option value="service">Service</option><option value="product">Product</option><option value="other">Other</option></select></div>
          <div class="vine-field"><label for="vineSaleCustomer">Customer (optional)</label><select id="vineSaleCustomer"><option value="">Walk-in customer</option>${customerOptions}</select></div>
        </div>
        <div class="vine-field" id="vineSaleServiceWrap"><label for="vineSaleService">Choose service</label><select id="vineSaleService">${serviceOptions || '<option value="">No services added yet</option>'}</select></div>
        <div class="vine-field" id="vineSaleProductWrap" hidden><label for="vineSaleProduct">Choose product</label><select id="vineSaleProduct">${productOptions || '<option value="">No products in inventory</option>'}</select></div>
        <div class="vine-form-grid"><div class="vine-field"><label for="vineSaleQuantity">Quantity</label><input id="vineSaleQuantity" type="number" min="1" step="1" value="1" required></div>
        <div class="vine-field"><label for="vineSaleAmount">Unit price (KSh)</label><input id="vineSaleAmount" type="number" min="0.01" step="0.01" required></div></div>
        <div class="vine-field" id="vineSaleDescriptionWrap" hidden><label for="vineSaleDescription">Description</label><input id="vineSaleDescription" type="text" placeholder="Enter sale description"></div>
        <div class="vine-form-grid"><div class="vine-field"><label for="vineSaleMethod">Payment method</label><select id="vineSaleMethod"><option>M-Pesa</option><option>Cash</option><option>Card</option><option>Bank Transfer</option></select></div>
        <div class="vine-field"><label for="vineSaleReference">Payment reference (optional)</label><input id="vineSaleReference" type="text" placeholder="e.g. M-Pesa code"></div></div>
        <div class="vine-total-preview"><span>Total to record</span><strong id="vineSaleTotal">KSh 0</strong></div>
        <div class="vine-modal-actions"><button type="button" class="vine-secondary" onclick="closeSaleModal()">Cancel</button><button type="submit" class="primary-btn">Save Sale & Print Receipt</button></div>
      </form></div>`;
    document.body.appendChild(backdrop);
    const $ = id => document.getElementById(id);
    const type = $('vineSaleType'), service = $('vineSaleService'), product = $('vineSaleProduct'), qty = $('vineSaleQuantity'), price = $('vineSaleAmount');
    function update() {
      const t = type.value;
      $('vineSaleServiceWrap').hidden = t !== 'service'; $('vineSaleProductWrap').hidden = t !== 'product'; $('vineSaleDescriptionWrap').hidden = t !== 'other';
      if (t === 'service' && service.selectedOptions[0]) price.value = service.selectedOptions[0].dataset.price || '';
      if (t === 'product' && product.selectedOptions[0]) price.value = product.selectedOptions[0].dataset.price || '';
      const q = Math.max(0, Number(qty.value || 0)), p = Math.max(0, Number(price.value || 0));
      $('vineSaleTotal').textContent = money(q*p);
    }
    type.addEventListener('change', update); service.addEventListener('change', update); product.addEventListener('change', update); qty.addEventListener('input', update); price.addEventListener('input', update);
    update();
    $('vineSaleForm').addEventListener('submit', saveSaleFromModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeSaleModal(); });
}

function closeSaleModal() { document.getElementById('vineSaleModal')?.remove(); }

async function saveSaleFromModal(event) {
    event.preventDefault();
    const type = document.getElementById('vineSaleType').value;
    const quantity = Number(document.getElementById('vineSaleQuantity').value);    const unitPrice = Number(document.getElementById('vineSaleAmount').value);
    const method = document.getElementById('vineSaleMethod').value;
    const reference = document.getElementById('vineSaleReference').value.trim();
    const customerId = document.getElementById('vineSaleCustomer').value || null;
    if (!Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice <= 0) { alert('Enter a valid quantity and unit price.'); return; }
    let description = '', product = null, service = null;
    if (type === 'service') {
      service = services.find(x => String(x.id) === document.getElementById('vineSaleService').value);
      if (!service) { alert('Add a service before recording a service sale.'); return; }
      description = `Service: ${service.name} x${quantity}`;
    } else if (type === 'product') {
      product = inventory.find(x => String(x.id) === document.getElementById('vineSaleProduct').value);
      if (!product) { alert('Add a product before recording a product sale.'); return; }
      if (product.quantity < quantity) { alert(`Not enough stock. Available quantity: ${product.quantity}`); return; }
      description = `Product: ${product.name} x${quantity}`;
    } else {
      description = document.getElementById('vineSaleDescription').value.trim();
      if (!description) { alert('Enter a sale description.'); return; }
    }
    const amount = quantity * unitPrice;
    const submit = document.querySelector('#vineSaleForm button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Saving...'; }
    try {
      const saleValues = { description, amount, payment_method: method, transaction_reference: reference || null, sale_date: new Date().toISOString() };
      if (customerId) saleValues.customer_id = customerId;
      const row = await insertRow('sales', saleValues);
      let stockWarning = '';
      if (product) {
        try {
          await updateRow('inventory', product.id, { quantity: product.quantity - quantity });
        } catch (stockError) {
          stockWarning = ` Sale was saved, but stock could not be updated: ${stockError.message}`;
        }
      }
      await loadCloudData(); renderAll(); closeSaleModal();
      const saved = sales.find(x => x.id === row.id) || { id: row.id, description, amount, method, reference, date: todayISO() };
      printReceiptForSale(saved, stockWarning);
      if (stockWarning) alert(stockWarning);
    } catch (error) {
      if (submit) { submit.disabled = false; submit.textContent = 'Save Sale & Print Receipt'; }
      showAppError(error.message); alert('Could not save sale: ' + error.message);
    }
}

function printSaleReceipt(index) { const item = sales[index]; if (item) printReceiptForSale(item); }

function printReceiptForSale(item, note = '') {
    const customer = customers.find(c => String(c.id) === String(item.customerId));
    const receiptWindow = window.open('', '_blank', 'width=650,height=750');
    if (!receiptWindow) { alert('Please allow pop-ups to print the receipt.'); return; }
    const receiptNo = item.id ? String(item.id).slice(0,8).toUpperCase() : 'VINE-' + Date.now();
    receiptWindow.document.write(`<!doctype html><html><head><title>VINE Receipt</title><meta charset="utf-8"><style>body{font:14px Arial;color:#17243a;padding:25px}.receipt{max-width:420px;margin:auto;border:1px dashed #9aa4b2;padding:25px}h1,p{text-align:center}h1{letter-spacing:3px;color:#14243d}.muted{color:#697586;font-size:12px}.line{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #e5e7eb}.total{font-size:20px;font-weight:bold}.thanks{text-align:center;margin-top:25px}@media print{button{display:none}}</style></head><body><div class="receipt"><h1>VINE</h1><p>BEAUTYSUITE</p><p class="muted">${escapeHTML(settings.name || 'Beauty Business')}<br>${escapeHTML(settings.phone || '')}</p><hr><div class="line"><span>Receipt No.</span><b>${escapeHTML(receiptNo)}</b></div><div class="line"><span>Date</span><b>${escapeHTML(item.date || todayISO())}</b></div><div class="line"><span>Customer</span><b>${escapeHTML(customer?.name || 'Walk-in')}</b></div><div class="line"><span>Description</span><b>${escapeHTML(item.description)}</b></div><div class="line"><span>Payment</span><b>${escapeHTML(item.method || 'Cash')}</b></div><div class="line"><span>Reference</span><b>${escapeHTML(item.reference || '—')}</b></div><div class="line total"><span>Total paid</span><b>${money(item.amount)}</b></div><p class="thanks">Thank you for choosing us!<br><small>Beauty business. Brilliantly managed.</small></p><p class="muted">${escapeHTML(note)}</p><button onclick="window.print()">Print Receipt</button></div><script>window.onload=()=>window.print()<\/script></body></html>`);
    receiptWindow.document.close();
}

function renderReports() {
    const totalSales = sales.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    set('reportCustomers', customers.length); set('reportServices', services.length); set('reportSales', money(totalSales)); set('reportAppointments', appointments.length);
    const summary = document.getElementById('businessSummary');
    if (summary) summary.textContent = `${settings.name || 'Your business'} has ${customers.length} customers, ${services.length} services, ${staff.length} staff members, ${appointments.length} appointments and ${sales.length} recorded sales worth ${money(totalSales)}.`;
    let panel = document.getElementById('vineDetailedReports');
    const section = document.getElementById('reports');
    if (section && !panel) { panel = document.createElement('div'); panel.id = 'vineDetailedReports'; panel.className = 'vine-report-extra'; section.appendChild(panel); }
    if (panel) {
      const methods = {};
      sales.forEach(s => { const key = s.method || 'Other'; methods[key] = (methods[key] || 0) + Number(s.amount || 0); });
      const methodRows = Object.entries(methods).map(([name, amount]) => `<tr><td>${escapeHTML(name)}</td><td>${money(amount)}</td></tr>`).join('') || emptyRow(2, 'No payment data yet.');
      const low = inventory.filter(p => Number(p.quantity) <= 5);
      panel.innerHTML = `<div class="vine-report-grid"><div class="vine-report-card"><span>Today's revenue</span><strong>${money(vinePeriodTotal('today'))}</strong></div><div class="vine-report-card"><span>Last 7 days</span><strong>${money(vinePeriodTotal('week'))}</strong></div><div class="vine-report-card"><span>This month's revenue</span><strong>${money(vinePeriodTotal('month'))}</strong></div></div><div class="panel"><h3>Payment Breakdown</h3><div class="table-wrapper"><table><thead><tr><th>Payment Method</th><th>Recorded Revenue</th></tr></thead><tbody>${methodRows}</tbody></table></div></div><div class="panel" style="margin-top:16px"><h3>Stock Alerts</h3><p>${low.length ? `${low.length} product(s) have 5 or fewer units remaining: ${low.map(p => escapeHTML(p.name) + ' (' + Number(p.quantity) + ')').join(', ')}.` : 'No low-stock alerts. Your recorded stock levels look good.'}</p></div><p style="font-size:12px;color:#7b8798;margin-top:12px">Revenue figures are based on recorded sales. Profit is not calculated because expenses and historical product costs are not currently recorded.</p>`;
    }
}

function vineEnsureSettingsExtras() {
    const panel = document.querySelector('#settings .settings-panel');
    if (!panel || document.getElementById('vineSettingsNote')) return;
    const note = document.createElement('div'); note.id = 'vineSettingsNote'; note.style.cssText = 'margin-top:18px;padding:14px;border-radius:10px;background:#fff0f5;color:#5d4350;font-size:12px;line-height:1.6';
    note.innerHTML = '<strong>Business & receipt settings</strong><br>Your business name and phone number appear on printed customer receipts. Keep them up to date.';
    panel.appendChild(note);
}

const originalRenderSettings = renderSettings;
renderSettings = function() { originalRenderSettings(); vineEnsureSettingsExtras(); };


/* MAKE FUNCTIONS AVAILABLE TO EXISTING HTML onclick BUTTONS */

Object.assign(window, {
    showPage,
    addAppointment,
    changeAppointmentStatus,
    addCustomer,
    deleteCustomer,
    addService,
    deleteService,
    addStaff,
    deleteStaff,
    addProduct,
    deleteProduct,
    addSale,
    saveSettings
});

/* START APPLICATION */

function startVineApplication() {
    setupVineNavigation();
    updateDate();
    initializeVine();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startVineApplication, { once: true });
} else {
    startVineApplication();
}

/* =====================================================
   VINE GROWTH SUITE — LOYALTY, WAITLIST, MARKETING & INSIGHTS
===================================================== */

async function vineRebookCustomer(customerId) {
    const customer=customers.find(c=>String(c.id)===String(customerId));
    if(!customer)return;
    if(!services.length||!staff.length)return alert("Add at least one service and staff member before booking.");
    try{
      const serviceId=await vineFormSelect("Choose a service for "+customer.name,services.map(s=>({value:s.id,label:s.name+" — "+money(s.price)})));
      if(!serviceId)return;
      const staffId=await vineFormSelect("Choose staff member",staff.map(s=>({value:s.id,label:s.name})));
      if(!staffId)return;
      const date=await vineFormPrompt("New appointment date (YYYY-MM-DD):",todayISO(),"date");
      if(date===null||!vineValidAppointmentDate(date.trim()))return alert("Enter a valid date.");
      const time=await vineFormPrompt("Appointment time:","10:00");
      if(time===null||!time.trim())return;
      const cleanTime=formatTimeForDatabase(time);
      if(vineHasAppointmentConflict(staffId,date.trim(),cleanTime))return alert("That staff member is already booked at this time.");
      await insertRow("appointments",{customer_id:customerId,service_id:serviceId,staff_id:staffId,appointment_date:date.trim(),appointment_time:cleanTime,status:"Pending"});
      await loadCloudData();renderAll();
      document.getElementById("vineCustomerDetail")?.remove();
      alert("New appointment booked for "+customer.name+".");
    }catch(error){showAppError(error.message);alert("Could not rebook customer: "+error.message);}
}

function vineCustomerPoints(customerId) {
    return Math.max(0, loyaltyTransactions
        .filter(row => String(row.customer_id) === String(customerId))
        .reduce((sum, row) => sum + Number(row.points_delta || 0), 0));
}

function renderVineLoyaltyPanel() {
    const section = document.getElementById("customers");
    if (!section) return;
    let panel = document.getElementById("vineLoyaltyPanel");
    if (!panel) {
        panel = document.createElement("div");
        panel.id = "vineLoyaltyPanel";
        panel.className = "dashboard-panel vine-growth-panel";
        const stats = section.querySelector(".stats-grid");
        if (stats) stats.insertAdjacentElement("afterend", panel);
        else section.appendChild(panel);
    }
    const totalPoints = loyaltyTransactions.reduce((sum, row) => sum + Number(row.points_delta || 0), 0);
    const customersWithPoints = customers.filter(c => vineCustomerPoints(c.id) > 0).length;
    const earned = loyaltyTransactions.filter(row => row.transaction_type === "earned").reduce((sum,row)=>sum+Number(row.points_delta||0),0);
    const redeemed = Math.abs(loyaltyTransactions.filter(row => row.transaction_type === "redeemed").reduce((sum,row)=>sum+Number(row.points_delta||0),0));
    panel.innerHTML = `
      <div class="vine-growth-heading"><div><span class="vine-eyebrow">CUSTOMER RETENTION</span><h3>Loyalty & Rewards</h3><p>Customers earn 1 point per KSh 100 of service value, with at least 1 point per completed appointment.</p></div><div class="vine-loyalty-summary"><strong>${earned.toLocaleString("en-KE")}</strong><small>Points earned</small></div></div>
      <div class="vine-growth-metrics">
        <div><small>Customers with points</small><strong>${customersWithPoints}</strong></div>
        <div><small>Points issued</small><strong>${earned.toLocaleString("en-KE")}</strong></div>
        <div><small>Points redeemed</small><strong>${redeemed.toLocaleString("en-KE")}</strong></div>
      </div>
      <div class="vine-loyalty-table"><table><thead><tr><th>Customer</th><th>Points balance</th><th>Reward</th><th>Action</th></tr></thead><tbody>
        ${customers.map(c=>{const pts=vineCustomerPoints(c.id);return `<tr><td><strong>${escapeHTML(c.name)}</strong></td><td>${pts}</td><td>${pts>=100?"KSh "+Math.floor(pts/100)*100+" eligible":"100 points = KSh 100"}</td><td><button class="action-btn" ${pts<100?"disabled":""} onclick="vineRedeemCustomerPoints('${escapeHTML(c.id)}')">Redeem</button></td></tr>`}).join("") || '<tr><td colspan="4">Add customers to start the loyalty programme.</td></tr>'}
      </tbody></table></div>
      <p class="vine-growth-note">Rewards are recorded in the cloud ledger. A redemption of 100 points represents KSh 100 off a future bill; apply the discount when creating the next invoice.</p>`;
}

async function vineRedeemCustomerPoints(customerId) {
    const customer = customers.find(c=>String(c.id)===String(customerId));
    if (!customer) return;
    const balance = vineCustomerPoints(customerId);
    if (balance < 100) return alert("This customer needs at least 100 points.");
    const answer = await vineFormPrompt("How many points should " + customer.name + " redeem? (Multiples of 100)", "100", "number");
    if (answer === null) return;
    const points = Number(answer);
    if (!Number.isInteger(points) || points < 100 || points % 100 !== 0 || points > balance) {
        alert("Enter a valid amount in multiples of 100, up to the available balance of " + balance + ".");
        return;
    }
    try {
        await insertRow("loyalty_transactions", {
            customer_id: customerId, points_delta: -points, transaction_type: "redeemed",
            description: "Redeemed for KSh " + points + " invoice discount"
        });
        await loadCloudData(); renderAll();
        alert(points + " points redeemed. Apply KSh " + points + " discount to the customer's next invoice.");
    } catch(error) { showAppError(error.message); alert("Could not redeem points: "+error.message); }
}

function renderVineWaitlist() {
    const section=document.getElementById("appointments");
    if(!section) return;
    let panel=document.getElementById("vineWaitlistPanel");
    if(!panel){
        panel=document.createElement("div"); panel.id="vineWaitlistPanel"; panel.className="dashboard-panel vine-growth-panel";
        const overview=section.querySelector(".vine-appointment-overview");
        if(overview) overview.insertAdjacentElement("afterend",panel); else section.appendChild(panel);
    }
    const active=waitlistEntries.filter(x=>x.status==="Waiting"||x.status==="Contacted");
    panel.innerHTML=`
      <div class="vine-growth-heading"><div><span class="vine-eyebrow">FILL OPEN SLOTS</span><h3>Appointment Waiting List</h3><p>Record customers who want an earlier or unavailable appointment slot.</p></div><button class="btn btn-primary" onclick="vineAddToWaitlist()">+ Add to Waiting List</button></div>
      <div class="vine-growth-metrics"><div><small>Active requests</small><strong>${active.length}</strong></div><div><small>Contacted</small><strong>${waitlistEntries.filter(x=>x.status==="Contacted").length}</strong></div><div><small>Booked from list</small><strong>${waitlistEntries.filter(x=>x.status==="Booked").length}</strong></div></div>
      <div class="table-responsive"><table><thead><tr><th>Customer</th><th>Service</th><th>Preferred date</th><th>Time</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      ${waitlistEntries.map(row=>{const c=customers.find(x=>String(x.id)===String(row.customerId));const svc=services.find(x=>String(x.id)===String(row.serviceId));return `<tr><td>${escapeHTML(c?.name||"Customer")}</td><td>${escapeHTML(svc?.name||"Any service")}</td><td>${escapeHTML(row.preferredDate||"Flexible")}</td><td>${escapeHTML(row.preferredTime||"Any")}</td><td>${escapeHTML(row.status)}</td><td><div class="vine-row-actions">${row.status==="Waiting"?`<button class="action-btn" onclick="vineUpdateWaitlist('${row.id}','Contacted')">Mark contacted</button>`:""}${row.status!=="Booked"&&row.status!=="Cancelled"?`<button class="action-btn" onclick="vineBookWaitlist('${row.id}')">Book</button><button class="action-btn" onclick="vineUpdateWaitlist('${row.id}','Cancelled')">Remove</button>`:"—"}</div></td></tr>`}).join("")||'<tr><td colspan="6">No waiting-list requests yet.</td></tr>'}
      </tbody></table></div>`;
}

async function vineAddToWaitlist() {
    if(!customers.length) return alert("Add a customer first.");
    try{
      const customerId=await vineFormSelect("Choose customer",customers.map(c=>({value:c.id,label:c.name+(c.phone?" — "+c.phone:"")})));
      if(!customerId)return;
      const serviceId=await vineFormSelect("Preferred service",[{value:"any",label:"Any service"},...services.map(s=>({value:s.id,label:s.name}))]);
      if(!serviceId)return;
      const date=await vineFormPrompt("Preferred date (optional, YYYY-MM-DD):","","date");
      if(date===null)return;
      const time=await vineFormPrompt("Preferred time (optional):","");
      if(time===null)return;
      const notes=await vineFormPrompt("Additional details (optional):","");
      if(notes===null)return;
      await insertRow("appointment_waitlist",{customer_id:customerId,service_id:serviceId==="any"?null:serviceId,preferred_date:date.trim()||null,preferred_time:time.trim()||null,notes:notes.trim(),status:"Waiting"});
      await loadCloudData();renderAll();
    }catch(error){showAppError(error.message);alert("Could not add waiting-list request: "+error.message);}
}

async function vineUpdateWaitlist(id,status) {
    try{await updateRow("appointment_waitlist",id,{status});await loadCloudData();renderAll();}
    catch(error){showAppError(error.message);alert(error.message);}
}

async function vineBookWaitlist(id) {
    const entry=waitlistEntries.find(x=>String(x.id)===String(id));if(!entry)return;
    try{
      if(!staff.length)return alert("Add a staff member before booking.");
      const staffId=await vineFormSelect("Choose staff member",staff.map(s=>({value:s.id,label:s.name})));
      if(!staffId)return;
      const date=await vineFormPrompt("Booking date (YYYY-MM-DD):",entry.preferredDate||todayISO(),"date");
      if(date===null||!vineValidAppointmentDate(date.trim()))return alert("Enter a valid date.");
      const time=await vineFormPrompt("Booking time:",entry.preferredTime||"10:00");
      if(time===null||!time.trim())return;
      const cleanTime=formatTimeForDatabase(time);
      if(vineHasAppointmentConflict(staffId,date.trim(),cleanTime))return alert("That staff member is already booked at this time.");
      await insertRow("appointments",{customer_id:entry.customerId,service_id:entry.serviceId,staff_id:staffId,appointment_date:date.trim(),appointment_time:cleanTime,status:"Pending"});
      await updateRow("appointment_waitlist",entry.id,{status:"Booked"});
      await loadCloudData();renderAll();alert("Waiting-list customer successfully booked.");
    }catch(error){showAppError(error.message);alert("Could not create booking: "+error.message);}
}

function vineCampaignAudience(type) {
    const now=new Date();
    return customers.filter(c=>{
      if(!c.whatsappOptIn||!c.phone)return false;
      if(type==="birthday"){
        if(!c.dateOfBirth)return false;
        const dob=new Date(c.dateOfBirth+"T12:00:00");
        return dob.getMonth()===now.getMonth();
      }
      if(type==="winback"){
        const completed=appointments.filter(a=>String(a.customerId)===String(c.id)&&a.status==="Completed");
        if(!completed.length)return true;
        const last=completed.map(a=>a.date).sort().pop();
        const days=(now-new Date(last+"T12:00:00"))/86400000;
        return days>=60;
      }
      return true;
    });
}

function renderVineMarketingPanel() {
    const section=document.getElementById("customers");if(!section)return;
    let panel=document.getElementById("vineMarketingPanel");
    if(!panel){panel=document.createElement("div");panel.id="vineMarketingPanel";panel.className="dashboard-panel vine-growth-panel";const loyalty=document.getElementById("vineLoyaltyPanel");if(loyalty)loyalty.insertAdjacentElement("afterend",panel);else section.appendChild(panel);}
    const recent=marketingCampaigns.slice(0,5);
    panel.innerHTML=`
      <div class="vine-growth-heading"><div><span class="vine-eyebrow">CUSTOMER RELATIONSHIPS</span><h3>Marketing & Customer Follow-ups</h3><p>Create campaign drafts for customers who explicitly opted in to WhatsApp updates. Sending remains manual until official WhatsApp API setup is completed.</p></div><button class="btn btn-primary" onclick="vineCreateCampaign()">+ Create Campaign</button></div>
      <div class="vine-growth-metrics"><div><small>WhatsApp opted-in customers</small><strong>${customers.filter(c=>c.whatsappOptIn&&c.phone).length}</strong></div><div><small>Birthday audience this month</small><strong>${vineCampaignAudience("birthday").length}</strong></div><div><small>Win-back audience</small><strong>${vineCampaignAudience("winback").length}</strong></div></div>
      <div class="vine-campaign-list">${recent.map(c=>`<div class="vine-campaign-item"><div><strong>${escapeHTML(c.campaign_name)}</strong><small>${escapeHTML(c.campaign_type)} · ${c.audience_count} opted-in recipients · ${escapeHTML(c.status)}</small></div><button class="action-btn" onclick="vineOpenCampaign('${c.id}')">Prepare messages</button></div>`).join("")||'<p class="vine-growth-note">No campaign drafts yet. Create a birthday, win-back or promotion campaign to get started.</p>'}</div>`;
}

async function vineCreateCampaign() {
    try{
      const name=await vineFormPrompt("Campaign name:","VINE Customer Special");
      if(name===null||!name.trim())return;
      const type=await vineFormSelect("Choose campaign type",[
        {value:"birthday",label:"Birthday offer"},{value:"winback",label:"Win-back inactive customers"},{value:"promotion",label:"Special promotion"},{value:"general",label:"General update"}
      ]);
      if(!type)return;
      const defaults={
        birthday:"Happy birthday! 🎉 Enjoy a special treat on your next visit to "+(settings.name||"our salon")+". Reply to book your appointment.",
        winback:"We miss you! 💗 It has been a while since your last visit to "+(settings.name||"our salon")+". Book again and enjoy a special welcome-back offer.",
        promotion:"A little beauty treat from "+(settings.name||"our salon")+"! Contact us to learn about our latest offer and book your next visit.",
        general:"Hello from "+(settings.name||"our salon")+"! We would love to welcome you back. Contact us to book your next appointment."
      };
      const message=await vineFormPrompt("Campaign message (you can edit this):",defaults[type]);
      if(message===null||!message.trim())return;
      const audience=vineCampaignAudience(type);
      const row=await insertRow("marketing_campaigns",{campaign_name:name.trim(),campaign_type:type,message:message.trim(),audience_count:audience.length,status:"Prepared"});
      await loadCloudData();renderAll();
      alert("Campaign draft saved for "+audience.length+" opted-in customers. You can prepare messages individually; nothing has been sent automatically.");
      if(audience.length)vineOpenCampaign(row.id);
    }catch(error){showAppError(error.message);alert("Could not save campaign: "+error.message);}
}

function vineOpenCampaign(id) {
    const campaign=marketingCampaigns.find(c=>String(c.id)===String(id));if(!campaign)return;
    const audience=vineCampaignAudience(campaign.campaign_type);
    const existing=document.getElementById("vineCampaignModal");if(existing)existing.remove();
    const overlay=document.createElement("div");overlay.id="vineCampaignModal";overlay.className="vine-modal-backdrop";
    overlay.innerHTML=`<div class="vine-modal"><div class="vine-growth-heading"><div><span class="vine-eyebrow">MANUAL WHATSAPP CAMPAIGN</span><h2>${escapeHTML(campaign.campaign_name)}</h2><p>Only customers with recorded WhatsApp opt-in are listed. Click each customer to open a pre-filled WhatsApp message.</p></div><button class="vine-secondary" onclick="document.getElementById('vineCampaignModal').remove()">Close</button></div><div class="vine-campaign-recipients">${audience.map(c=>`<div class="vine-campaign-item"><div><strong>${escapeHTML(c.name)}</strong><small>${escapeHTML(c.phone)}</small></div><button class="vine-whatsapp-btn" onclick="vineSendCampaignToCustomer('${campaign.id}','${c.id}')">Open WhatsApp</button></div>`).join("")||'<p>No opted-in customers match this campaign audience yet.</p>'}</div></div>`;
    overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.body.appendChild(overlay);
}

function vineSendCampaignToCustomer(campaignId,customerId) {
    const campaign=marketingCampaigns.find(c=>String(c.id)===String(campaignId));
    const customer=customers.find(c=>String(c.id)===String(customerId));
    if(!campaign||!customer||!customer.whatsappOptIn)return alert("This customer has not opted in to WhatsApp updates.");
    const number=vineWhatsAppNumber(customer.phone||"");
    if(!number||number.length<11)return alert("Customer phone number is invalid.");
    const message=campaign.message.replace(/\{name\}/gi,customer.name);
    window.open("https://wa.me/"+number+"?text="+encodeURIComponent(message),"_blank","noopener,noreferrer");
}

function renderVineGrowthInsights() {
    const section=document.getElementById("reports");if(!section)return;
    let panel=document.getElementById("vineGrowthInsights");
    if(!panel){panel=document.createElement("div");panel.id="vineGrowthInsights";panel.className="dashboard-panel vine-growth-panel";const advanced=document.getElementById("vineAdvancedReports");if(advanced)advanced.insertAdjacentElement("afterend",panel);else section.appendChild(panel);}
    const completed=appointments.filter(a=>a.status==="Completed");
    const noShows=appointments.filter(a=>a.status==="No-show");
    const eligible=customers.filter(c=>vineCustomerMetrics(c).completedVisits>0);
    const returning=eligible.filter(c=>vineCustomerMetrics(c).completedVisits>=2).length;
    const retention=eligible.length?Math.round(returning/eligible.length*100):0;
    const nonCancelled=appointments.filter(a=>a.status!=="Cancelled");
    const noShowRate=nonCancelled.length?Math.round(noShows.length/nonCancelled.length*100):0;
    const staffRows=staff.map(member=>({name:member.name,count:completed.filter(a=>String(a.staffId)===String(member.id)).length})).sort((a,b)=>b.count-a.count).slice(0,6);
    const maxStaff=Math.max(1,...staffRows.map(x=>x.count));
    const topCustomers=customers.map(c=>({customer:c,metrics:vineCustomerMetrics(c)})).sort((a,b)=>b.metrics.spend-a.metrics.spend).slice(0,5);
    panel.innerHTML=`
      <div class="vine-growth-heading"><div><span class="vine-eyebrow">BUSINESS INTELLIGENCE</span><h3>Customer Retention & Team Performance</h3><p>Insights are calculated from the appointment, sales and invoice records currently in VINE.</p></div></div>
      <div class="vine-growth-metrics"><div><small>Returning-customer rate</small><strong>${retention}%</strong></div><div><small>No-show rate</small><strong>${noShowRate}%</strong></div><div><small>Completed visits</small><strong>${completed.length}</strong></div><div><small>No-shows recorded</small><strong>${noShows.length}</strong></div></div>
      <div class="vine-insight-columns"><div><h4>Completed appointments by staff</h4>${staffRows.map(x=>`<div class="vine-insight-bar"><div><span>${escapeHTML(x.name)}</span><strong>${x.count}</strong></div><i><b style="width:${Math.round(x.count/maxStaff*100)}%"></b></i></div>`).join("")||'<p>No staff performance data yet.</p>'}</div><div><h4>Top customers by recorded spend</h4>${topCustomers.map(x=>`<div class="vine-campaign-item"><strong>${escapeHTML(x.customer.name)}</strong><b>${money(x.metrics.spend)}</b></div>`).join("")||'<p>No customer spending data yet.</p>'}</div></div>
      <p class="vine-growth-note">Revenue is based on recorded sales and paid invoices. VINE does not label this as net profit because product-level cost allocation is not yet recorded consistently.</p>`;
}


/* CUSTOMER REVIEWS & RATINGS */

function vineCustomerReviewLink() {
    const reviewPath = window.location.pathname.replace(/dashboard\.html$/i, "review.html");
    const url = new URL(reviewPath, window.location.origin);
    url.searchParams.set("business", businessId || "");
    url.searchParams.set("name", settings.name || "Your beauty business");
    return url.toString();
}

async function vineCopyCustomerReviewLink() {
    const link = vineCustomerReviewLink();
    const field = document.getElementById("vineReviewShareLink");
    if (field) field.value = link;
    try {
        await navigator.clipboard.writeText(link);
        alert("Customer review link copied. Share it with your customers!");
    } catch (error) {
        if (field) {
            field.focus();
            field.select();
            alert("Select and copy the review link from the box.");
        } else {
            prompt("Copy your customer review link:", link);
        }
    }
}

function renderCustomerReviews() {
    const list = document.getElementById("vineCustomerReviewsList");
    if (!list) return;
    const published = customerReviews.filter(review => review.status === "published");
    const pending = customerReviews.filter(review => review.status === "pending");
    const average = published.length
        ? (published.reduce((sum, review) => sum + Number(review.rating || 0), 0) / published.length).toFixed(1)
        : "—";
    const averageEl = document.getElementById("vineReviewAverage");
    const publishedEl = document.getElementById("vineReviewPublishedCount");
    const pendingEl = document.getElementById("vineReviewPendingCount");
    const linkEl = document.getElementById("vineReviewShareLink");
    if (averageEl) averageEl.textContent = average + (published.length ? " / 5" : "");
    if (publishedEl) publishedEl.textContent = published.length;
    if (pendingEl) pendingEl.textContent = pending.length;
    if (linkEl) linkEl.value = vineCustomerReviewLink();

    if (!customerReviews.length) {
        list.innerHTML = '<div class="vine-review-empty"><strong>No reviews yet</strong><p>Copy your review link and share it with customers after their appointments.</p></div>';
        return;
    }

    list.innerHTML = customerReviews.map(review => {
        const rating = Math.max(0, Math.min(5, Number(review.rating || 0)));
        const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
        const status = review.status || "pending";
        const date = review.created_at ? new Date(review.created_at).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "";
        const safeId = escapeHTML(review.id);
        const nextAction = status === "published"
            ? '<button class="action-btn" onclick="vineSetCustomerReviewStatus(\'' + safeId + '\',\'hidden\')">Hide review</button>'
            : '<button class="action-btn" onclick="vineSetCustomerReviewStatus(\'' + safeId + '\',\'published\')">Publish review</button>';
        return '<article class="vine-review-card">' +
            '<div class="vine-review-card-head"><div><strong>' + escapeHTML(review.customer_name) + '</strong><span class="vine-review-service">' + escapeHTML(review.service_name) + ' · ' + escapeHTML(date) + '</span></div>' +
            '<span class="vine-review-status ' + escapeHTML(status) + '">' + escapeHTML(status) + '</span></div>' +
            '<div class="vine-review-stars" aria-label="' + rating + ' out of 5 stars">' + stars + '</div>' +
            '<p class="vine-review-text">' + escapeHTML(review.review_text) + '</p>' +
            '<label for="vineReviewReply_' + safeId + '">Your response</label>' +
            '<textarea id="vineReviewReply_' + safeId + '" rows="2" maxlength="1200" placeholder="Thank the customer or respond to their feedback...">' + escapeHTML(review.owner_reply || "") + '</textarea>' +
            '<div class="vine-review-actions"><button class="action-btn" onclick="vineSaveCustomerReviewReply(\'' + safeId + '\')">Save response</button>' +
            nextAction + '<button class="action-btn danger" onclick="vineDeleteCustomerReview(\'' + safeId + '\')">Delete</button></div>' +
            (review.owner_reply ? '<div class="vine-review-owner-reply"><strong>Your response</strong><p>' + escapeHTML(review.owner_reply) + '</p></div>' : "") +
            '</article>';
    }).join("");
}

async function vineSetCustomerReviewStatus(id, status) {
    if (!["published", "hidden"].includes(status)) return;
    try {
        await updateRow("customer_reviews", id, { status: status });
        await loadCloudData();
        renderCustomerReviews();
    } catch (error) {
        alert("Could not update review: " + error.message);
    }
}

async function vineSaveCustomerReviewReply(id) {
    const field = document.getElementById("vineReviewReply_" + id);
    if (!field) return;
    const reply = field.value.trim();
    if (reply.length > 1200) return alert("Your response is too long.");
    try {
        await updateRow("customer_reviews", id, {
            owner_reply: reply || null,
            replied_at: reply ? new Date().toISOString() : null
        });
        await loadCloudData();
        renderCustomerReviews();
        alert("Your response has been saved.");
    } catch (error) {
        alert("Could not save response: " + error.message);
    }
}

async function vineDeleteCustomerReview(id) {
    if (!confirm("Delete this customer review permanently?")) return;
    try {
        await deleteRow("customer_reviews", id);
        await loadCloudData();
        renderCustomerReviews();
    } catch (error) {
        alert("Could not delete review: " + error.message);
    }
}


/* REAL-TIME APPOINTMENT ALERTS */
let vineAppointmentChannel=null, vineAlertAudioContext=null;
const vineSeenAppointmentAlerts=new Set();
function vineRenderAppointmentAlertUI(){
 const pending=appointments.filter(x=>String(x.status||"Pending").toLowerCase()==="pending").sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
 const count=pending.length;
 ["vinePendingAppointmentBadge","vinePendingAlertBadge"].forEach(id=>{const el=document.getElementById(id);if(el){el.hidden=!count;el.textContent=count>99?"99+":String(count);}});
 const summary=document.getElementById("vineAlertsSummary");if(summary)summary.textContent=count+" pending booking"+(count===1?"":"s");
 const list=document.getElementById("vineRecentAppointmentAlerts");if(!list)return;
 if(!count){list.innerHTML='<p class="vine-alerts-empty">You are all caught up. New bookings will appear here.</p>';return;}
 list.innerHTML=pending.slice(0,6).map(x=>{const d=x.date?new Date(x.date+"T00:00:00").toLocaleDateString("en-KE",{day:"numeric",month:"short"}):"";return '<button type="button" class="vine-alert-item" onclick="vineOpenAppointmentsFromAlert()"><span class="vine-alert-item-icon">✦</span><span><strong>'+escapeHTML(x.customer)+'</strong><small>'+escapeHTML(x.service)+' · '+escapeHTML(d)+' · '+escapeHTML(x.time)+'</small></span><span class="vine-alert-item-status">Pending</span></button>';}).join("");
}
function vineToggleAppointmentAlerts(force){const p=document.getElementById("vineAlertsPanel"),b=document.getElementById("vineAlertsButton");if(!p||!b)return;const open=typeof force==="boolean"?force:p.hidden;p.hidden=!open;b.setAttribute("aria-expanded",String(open));}
function vineOpenAppointmentsFromAlert(){vineToggleAppointmentAlerts(false);showPage("appointments");}
function vineUnlockAppointmentAudio(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;if(!vineAlertAudioContext)vineAlertAudioContext=new C();if(vineAlertAudioContext.state==="suspended")vineAlertAudioContext.resume();return vineAlertAudioContext;}catch(e){return null;}}
function vinePlayAppointmentAlertSound(){const c=vineUnlockAppointmentAudio();if(!c)return;try{const t=c.currentTime;[0,.22].forEach((offset,i)=>{const o=c.createOscillator(),g=c.createGain();o.type="sine";o.frequency.value=i?1175:880;g.gain.setValueAtTime(.0001,t+offset);g.gain.exponentialRampToValueAtTime(.12,t+offset+.025);g.gain.exponentialRampToValueAtTime(.0001,t+offset+.18);o.connect(g);g.connect(c.destination);o.start(t+offset);o.stop(t+offset+.19);});}catch(e){}}
async function vineEnableDesktopAlerts(){vineUnlockAppointmentAudio();if(!("Notification"in window)){alert("This browser does not support desktop notifications. Keep VINE open for live alerts.");return;}try{const p=await Notification.requestPermission();if(p==="granted"){alert("Desktop appointment alerts are enabled on this browser.");vinePlayAppointmentAlertSound();}else alert("Allow notifications for this site in your browser settings to receive desktop alerts.");}catch(e){alert("Could not enable desktop alerts. Check browser permissions.");}}
function vineTestAppointmentSound(){vineUnlockAppointmentAudio();vinePlayAppointmentAlertSound();}
function vineDismissAppointmentToast(){document.getElementById("vineAppointmentToast")?.remove();}
function vineShowAppointmentToast(x){let t=document.getElementById("vineAppointmentToast");if(!t){t=document.createElement("div");t.id="vineAppointmentToast";t.className="vine-appointment-toast";document.body.appendChild(t);}t.innerHTML='<div class="vine-toast-icon">✦</div><div class="vine-toast-copy"><strong>New appointment booking!</strong><span>'+escapeHTML(x.customer)+' booked '+escapeHTML(x.service)+' for '+escapeHTML(x.date)+' at '+escapeHTML(x.time)+'.</span></div><button type="button" onclick="vineOpenAppointmentsFromAlert()">View</button><button type="button" aria-label="Dismiss" onclick="vineDismissAppointmentToast()">×</button>';if(t._hideTimer)clearTimeout(t._hideTimer);t._hideTimer=setTimeout(()=>t.remove(),12000);}
async function vineShowDesktopAppointmentNotification(x){if(!("Notification"in window)||Notification.permission!=="granted")return;const title="New appointment booking",body=x.customer+" · "+x.service+" · "+x.date+" at "+x.time;try{const reg=await navigator.serviceWorker?.getRegistration();if(reg&&reg.showNotification)await reg.showNotification(title,{body,icon:"./vine-icon.svg",badge:"./vine-icon.svg",tag:"vine-appointment-"+x.id,renotify:true,data:{url:new URL("dashboard.html#appointments",location.href).toString()}});else new Notification(title,{body,tag:"vine-appointment-"+x.id});}catch(e){try{new Notification(title,{body});}catch(ignored){}}}
async function vineHandleNewAppointment(payload){const row=payload&&payload.new;if(!row||!row.id||vineSeenAppointmentAlerts.has(row.id))return;vineSeenAppointmentAlerts.add(row.id);try{await loadCloudData();renderAll();}catch(e){console.error("Could not refresh new appointment:",e);}const x=appointments.find(a=>String(a.id)===String(row.id));if(!x||document.getElementById("notifyBooking")?.checked===false)return;vineShowAppointmentToast(x);vinePlayAppointmentAlertSound();vineShowDesktopAppointmentNotification(x);}
function vineStartAppointmentRealtime(){if(!businessId||vineAppointmentChannel)return;document.addEventListener("click",vineUnlockAppointmentAudio,{once:true});vineAppointmentChannel=requireSupabase().channel("vine-appointments-"+businessId).on("postgres_changes",{event:"INSERT",schema:"public",table:"appointments",filter:"business_id=eq."+businessId},payload=>vineHandleNewAppointment(payload)).subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("VINE live appointment alerts:",status);});}
window.addEventListener("beforeunload",()=>{if(vineAppointmentChannel&&window.vineSupabase){window.vineSupabase.removeChannel(vineAppointmentChannel);vineAppointmentChannel=null;}});
