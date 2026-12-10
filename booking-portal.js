"use strict";

(function () {
  let bookingLinkReady = false;
  let personalBookingLinkReady = false;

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

  function setPersonalStatus(message, isError) {
    const status = document.getElementById("vinePersonalBookingStatus");
    if (!status) return;
    status.textContent = message;
    status.style.color = isError ? "#b42318" : "#718096";
  }

  function makeSlug(name, businessId) {
    let base = String(name || "my-business").normalize("NFKD")
      .replace(/[\\u0300-\\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/g, "");
    if (!base) base = "my-business";
    return base + "-" + String(businessId).replace(/-/g, "").slice(-5);
  }

  function setPersonalBookingLink(slug) {
    const input = document.getElementById("vinePersonalBookingUrl");
    if (!input || !slug) return false;
    const link = new URL("booking.html", window.location.href);
    link.searchParams.set("slug", slug);
    input.value = link.toString();
    personalBookingLinkReady = true;
    setPersonalStatus("Your personalised booking link is ready. Share this shorter link with customers.");
    return true;
  }

  async function initializeBookingLink(preferredBusinessId) {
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

        let businessQuery = supabase
          .from("businesses")
          .select("id,business_name,booking_slug")
          .eq("owner_id", user.id);

        // Use the exact business ID selected by the dashboard. This prevents a
        // duplicate business profile from receiving the wrong public booking link.
        if (preferredBusinessId) {
          businessQuery = businessQuery.eq("id", preferredBusinessId);
        }

        const { data: business, error } = await businessQuery.maybeSingle();

        if (error) throw error;
        if (!business || !business.id) {
          setStatus("We could not find a business profile for this account. Please log out and log in again.", true);
          setPersonalStatus("We could not find your business profile.", true);
          return;
        }

        setBookingLink(business.id);

        let slug = business.booking_slug;
        if (!slug) {
          slug = makeSlug(business.business_name, business.id);
          const { error: slugSaveError } = await supabase
            .from("businesses")
            .update({ booking_slug: slug })
            .eq("id", business.id)
            .eq("owner_id", user.id);
          if (slugSaveError) {
            setPersonalStatus("Your standard link is ready, but we could not save the personalised link: " + slugSaveError.message, true);
            return;
          }
        }
        setPersonalBookingLink(slug);
        return;
      } catch (error) {
        setStatus("Could not prepare your booking link: " + (error.message || "Please refresh and try again."), true);
        return;
      }
    }

    setStatus("VINE is still connecting. Please wait a moment and refresh if this message remains.");
  }

  window.vineRenderBookingPortal = function (businessId) {
    if (businessId) {
      setBookingLink(businessId);
      initializeBookingLink(businessId);
    } else {
      initializeBookingLink();
    }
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

  function personalAction(action) {
    const input = document.getElementById("vinePersonalBookingUrl");
    if (!input || !input.value || !personalBookingLinkReady) {
      alert("Your personalised booking link is still being prepared. Please wait and try again.");
      return;
    }
    if (action === "open") {
      window.open(input.value, "_blank", "noopener,noreferrer");
    } else if (action === "share") {
      const message = "Book your appointment with us here: " + input.value;
      window.open("https://wa.me/?text=" + encodeURIComponent(message), "_blank", "noopener,noreferrer");
    } else {
      copyLinkValue(input, "Personalised booking link copied. You can now share it with your customers.");
    }
  }

  async function copyLinkValue(input, successMessage) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(input.value);
      } else {
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);
        if (!document.execCommand("copy")) throw new Error("Copy was not available.");
      }
      alert(successMessage);
    } catch (error) {
      input.focus();
      input.select();
      alert("Your booking link is ready. Please copy the selected link manually.");
    }
  }

  window.vineOpenPersonalBookingLink = () => personalAction("open");
  window.vineSharePersonalBookingLink = () => personalAction("share");
  window.vineCopyPersonalBookingLink = () => personalAction("copy");

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeBookingLink);
  } else {
    initializeBookingLink();
  }
})();