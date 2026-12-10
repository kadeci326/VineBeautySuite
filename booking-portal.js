"use strict";

(function () {
  let bookingLinkReady = false;

  function setStatus(message, isError) {
    const status = document.getElementById("vineBookingPortalStatus");
    if (!status) return;
    status.textContent = message;
    status.style.color = isError ? "#b42318" : "#718096";
  }

  function setBookingLink(businessId) {
    const input = document.getElementById("vineBookingPortalUrl");
    if (!input || !businessId) return false;

    const link = new URL("booking.html", window.location.href);
    link.searchParams.set("business_id", businessId);
    input.value = link.toString();
    bookingLinkReady = true;
    setStatus("Your public booking link is ready. Share it with customers to receive appointment requests.");
    return true;
  }

  async function initializeBookingLink() {
    const input = document.getElementById("vineBookingPortalUrl");
    if (!input) return;

    if (window.vineSupabase) {
      try {
        const supabase = window.vineSupabase;
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        const user = sessionData.session && sessionData.session.user;
        if (!user) {
          setStatus("Please log in to VINE to create your business booking link.", true);
          return;
        }

        const { data: business, error } = await supabase
          .from("businesses")
          .select("id")
          .eq("owner_id", user.id)
          .maybeSingle();

        if (error) throw error;
        if (!business || !business.id) {
          setStatus("We could not find a business profile for this account. Please log out and log in again.", true);
          return;
        }

        setBookingLink(business.id);
        return;
      } catch (error) {
        setStatus("Could not prepare your booking link: " + (error.message || "Please refresh and try again."), true);
        return;
      }
    }

    setStatus("VINE is still connecting. Please wait a moment and refresh if this message remains.");
  }

  window.vineRenderBookingPortal = function (businessId) {
    if (businessId) setBookingLink(businessId);
    else initializeBookingLink();
  };

  window.vineOpenBookingPortalLink = function () {
    const input = document.getElementById("vineBookingPortalUrl");
    if (!input || !input.value || !bookingLinkReady) {
      alert("Your booking link is still being prepared. Please wait a moment and try again.");
      return;
    }
    window.open(input.value, "_blank", "noopener,noreferrer");
  };

  window.vineShareBookingPortalLink = function () {
    const input = document.getElementById("vineBookingPortalUrl");
    if (!input || !input.value || !bookingLinkReady) {
      alert("Your booking link is still being prepared. Please wait a moment and try again.");
      return;
    }
    const message = "Book your appointment with us here: " + input.value;
    window.open("https://wa.me/?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer");
  };

  window.vineCopyBookingPortalLink = async function () {
    const input = document.getElementById("vineBookingPortalUrl");
    if (!input || !input.value || !bookingLinkReady) {
      await initializeBookingLink();
      if (!input || !input.value || !bookingLinkReady) {
        alert("Your booking link could not be prepared yet. Check the message below the link, then refresh the dashboard.");
        return;
      }
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(input.value);
      } else {
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);
        if (!document.execCommand("copy")) throw new Error("Copy was not available.");
      }
      alert("Online booking link copied. You can now share it with your customers.");
    } catch (error) {
      input.focus();
      input.select();
      alert("Your booking link is ready. Please copy the selected link manually.");
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeBookingLink);
  } else {
    initializeBookingLink();
  }
})();