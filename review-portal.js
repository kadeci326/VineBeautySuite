"use strict";

(function () {
    const params = new URLSearchParams(window.location.search);
    const businessId = params.get("business") || "";
    const businessName = params.get("name") || "Share your experience";
    const form = document.getElementById("vinePublicReviewForm");
    const message = document.getElementById("reviewMessage");
    const submitButton = document.getElementById("reviewSubmitButton");
    const heading = document.getElementById("reviewBusinessName");
    if (heading) heading.textContent = businessName;

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(businessId)) {
        form.hidden = true;
        message.className = "review-message error";
        message.textContent = "This review link is incomplete or invalid. Please ask the business for a new link.";
        return;
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        message.className = "review-message";
        message.textContent = "";
        if (!window.vineSupabase) {
            message.className = "review-message error";
            message.textContent = "The review form could not connect. Please refresh and try again.";
            return;
        }
        const customerName = document.getElementById("reviewCustomerName").value.trim();
        const serviceName = document.getElementById("reviewServiceName").value.trim();
        const rating = Number(form.querySelector('input[name="rating"]:checked')?.value || 0);
        const reviewText = document.getElementById("reviewText").value.trim();
        if (customerName.length < 2 || serviceName.length < 2 || rating < 1 || rating > 5 || reviewText.length < 5) {
            message.className = "review-message error";
            message.textContent = "Please complete all fields and choose a star rating.";
            return;
        }
        submitButton.disabled = true;
        submitButton.textContent = "Submitting...";
        try {
            const { error } = await window.vineSupabase.from("customer_reviews").insert({
                business_id: businessId,
                customer_name: customerName,
                service_name: serviceName,
                rating: rating,
                review_text: reviewText
            });
            if (error) throw error;
            form.reset();
            form.hidden = true;
            message.className = "review-message success";
            message.textContent = "Thank you, " + customerName + "! Your review has been submitted and is awaiting approval. We appreciate your feedback.";
        } catch (error) {
            message.className = "review-message error";
            message.textContent = "We could not submit your review right now. Please try again later.";
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = "Submit my review";
        }
    });
})();
