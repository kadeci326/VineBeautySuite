"use strict";

window.vineRenderBookingPortal = function (businessId) {
  const input = document.getElementById("vineBookingPortalUrl");
  const status = document.getElementById("vineBookingPortalStatus");
  if (!input || !businessId) return;

  const link = new URL("booking.html", window.location.href);
  link.searchParams.set("business_id", businessId);
  input.value = link.toString();

  if (status) status.textContent = "Customers can use this link to request appointments. New requests appear as Pending.";
};

window.vineCopyBookingPortalLink = async function () {
  const input = document.getElementById("vineBookingPortalUrl");
  if (!input || !input.value) {
    alert("Your booking link is not ready yet. Please refresh the dashboard.");
    return;
  }

  try {
    await navigator.clipboard.writeText(input.value);
  } catch (error) {
    input.focus();
    input.select();
    const copied = document.execCommand("copy");
    if (!copied) {
      alert("Please select and copy the booking link.");
      return;
    }
  }
  alert("Online booking link copied. You can now share it with your customers.");
};