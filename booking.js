"use strict";

(function () {
  const params = new URLSearchParams(window.location.search);
  let businessId = params.get("business_id");
  const bookingSlug = params.get("slug");
  const endpoint = "https://nzexceenbcmkjxhqmszx.supabase.co/functions/v1/vine-public-booking";
  const publishableKey = "sb_publishable_Ip6rmOGAEnXgSd1hUN95SA_yhN3YdLg";

  const form = document.getElementById("bookingForm");
  const message = document.getElementById("bookingMessage");
  const submitButton = document.getElementById("bookingSubmit");
  const serviceSelect = document.getElementById("serviceSelect");
  const staffSelect = document.getElementById("staffSelect");
  const dateInput = document.getElementById("appointmentDate");

  function showMessage(text, type) {
    message.textContent = text;
    message.className = "message " + type;
  }

  function localDate(date) {
    const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return adjusted.toISOString().slice(0, 10);
  }

  function setupDateLimits() {
    const today = new Date();
    const maximum = new Date(today);
    maximum.setDate(maximum.getDate() + 90);
    dateInput.min = localDate(today);
    dateInput.max = localDate(maximum);
  }

  async function request(path, options) {
    const response = await fetch(endpoint + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "apikey": publishableKey,
        ...(options && options.headers ? options.headers : {})
      }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Could not connect to the booking service.");
    return result;
  }

  async function loadBookingOptions() {
    if (!businessId && !bookingSlug) throw new Error("This booking link is incomplete. Please ask the business for its latest booking link.");
    const lookupQuery = businessId
      ? "?business_id=" + encodeURIComponent(businessId)
      : "?slug=" + encodeURIComponent(bookingSlug);
    const result = await request(lookupQuery, { method: "GET" });
    businessId = result.business.id;

    document.getElementById("brandName").textContent = result.business.name || "VINE BEAUTYSUITE";
    document.title = "Book an Appointment | " + (result.business.name || "VINE BeautySuite");

    const contact = document.getElementById("businessContact");
    if (result.business.phone) {
      contact.textContent = "Need help? Contact " + result.business.name + " on " + result.business.phone + ".";
      contact.style.display = "block";
    }

    serviceSelect.innerHTML = '<option value="">Select a service</option>';
    (result.services || []).forEach(service => {
      const option = document.createElement("option");
      option.value = service.id;
      option.textContent = service.service_name + " — KSh " + Number(service.price || 0).toLocaleString("en-KE") +
        (service.duration_minutes ? " · " + service.duration_minutes + " min" : "");
      serviceSelect.appendChild(option);
    });

    staffSelect.innerHTML = '<option value="">Select a team member</option>';
    (result.staff || []).forEach(person => {
      const option = document.createElement("option");
      option.value = person.id;
      option.textContent = person.full_name + (person.role ? " — " + person.role : "");
      staffSelect.appendChild(option);
    });

    if (!result.services || !result.services.length) throw new Error("This business has not added any services yet.");
    if (!result.staff || !result.staff.length) throw new Error("This business is not accepting online bookings because no active team members are available.");
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    message.className = "message";
    submitButton.disabled = true;
    submitButton.textContent = "Sending booking request...";

    const payload = {
      business_id: businessId,
      customer_name: document.getElementById("customerName").value.trim(),
      customer_phone: document.getElementById("customerPhone").value.trim(),
      customer_email: document.getElementById("customerEmail").value.trim(),
      whatsapp_opt_in: document.getElementById("whatsappOptIn").checked,
      service_id: serviceSelect.value,
      staff_id: staffSelect.value,
      appointment_date: dateInput.value,
      appointment_time: document.getElementById("appointmentTime").value,
      website: document.getElementById("website").value
    };

    try {
      const result = await request("", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      document.getElementById("bookingContent").style.display = "none";
      document.getElementById("bookingSuccess").style.display = "block";
      document.getElementById("successText").textContent = result.message;
      document.getElementById("bookingReference").textContent = "Booking reference: " + String(result.booking_reference).slice(0, 8).toUpperCase();
    } catch (error) {
      showMessage(error.message || "Your booking could not be submitted. Please try again.", "error");
      submitButton.disabled = false;
      submitButton.textContent = "Request Appointment";
    }
  });

  setupDateLimits();
  loadBookingOptions().catch(error => {
    showMessage(error.message || "This booking page could not be loaded.", "error");
    form.style.display = "none";
  });
})();