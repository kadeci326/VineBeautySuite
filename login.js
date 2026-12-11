(function () {
  "use strict";

  const button = document.getElementById("loginBtn");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const message = document.getElementById("message");
  const status = document.getElementById("sessionStatus");

  function showMessage(text, success) {
    message.style.display = "block";
    message.style.background = success ? "#dcfce7" : "#fee2e2";
    message.style.color = success ? "#166534" : "#991b1b";
    message.textContent = text;
  }

  function showStatus(text) {
    status.style.display = "block";
    status.textContent = text;
  }

  window.vineLoginNow = async function () {
    if (button.disabled) return;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    message.style.display = "none";
    if (!email || !password) {
      showMessage("Please enter both your email and password.");
      return;
    }
    if (!emailInput.checkValidity()) {
      showMessage("Please enter a valid email address.");
      emailInput.focus();
      return;
    }

    button.disabled = true;
    button.textContent = "Signing in...";
    showStatus("Connecting to your VINE account...");

    try {
      const client = window.vineSupabase;
      if (!client || !client.auth) {
        throw new Error("The secure VINE connection did not load. Refresh the page and try again.");
      }

      const result = await client.auth.signInWithPassword({ email: email, password: password });
      if (result.error) throw result.error;
      if (!result.data || !result.data.user || !result.data.session) {
        throw new Error("VINE did not receive a valid login session. Please try again.");
      }

      const user = result.data.user;
      if (!user.email_confirmed_at) {
        await client.auth.signOut({ scope: "local" });
        throw new Error("Please confirm your email address before logging in.");
      }

      showStatus("Login accepted. Loading your business account...");
      const businessResult = await client
        .from("businesses")
        .select("id")
        .eq("owner_id", user.id)
        .limit(1);

      if (businessResult.error) throw businessResult.error;
      const business = businessResult.data && businessResult.data[0];
      if (!business) {
        throw new Error("Your email and password are correct, but no business profile is linked to this account. Please contact VINE support.");
      }

      localStorage.setItem("vineBusinessId", business.id);
      showStatus("Login successful. Opening your dashboard...");
      window.location.href = "./dashboard.html?login=" + Date.now();
    } catch (error) {
      console.error("VINE login error:", error);
      status.style.display = "none";
      showMessage(error && error.message ? error.message : "Login failed. Please try again.");
      emailInput.value = email;
      button.disabled = false;
      button.textContent = "Login to Your Account";
    }
  };

  if (button) {
    button.addEventListener("click", function () {
      window.vineLoginNow();
    });
  }

  if (!window.vineSupabase) {
    showMessage("VINE's secure sign-in connection did not load. Check your internet connection and refresh this page.");
  }
})();