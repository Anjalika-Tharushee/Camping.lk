const adminLoginForm = document.getElementById("admin-login-form");
const adminLoginMessage = document.getElementById("admin-login-message");

if (adminLoginForm && adminLoginMessage) {
	adminLoginForm.addEventListener("submit", async (event) => {
		event.preventDefault();

		if (!adminLoginForm.reportValidity()) {
			return;
		}

		const submitButton = adminLoginForm.querySelector('button[type="submit"]');
		submitButton.disabled = true;
		adminLoginMessage.textContent = "Signing in...";

		const isLocalHost =
			window.location.protocol === "file:" ||
			["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

		if (window.location.protocol === "file:") {
			try {
				await fetch("http://localhost:3000/api/health", { mode: "no-cors" });
				window.location.assign("http://localhost:3000/admin-login.html");
				return;
			} catch {
				sessionStorage.setItem("campingLkAdminPreview", "true");
				window.location.assign("admin-dashboard.html");
				return;
			}
		}

		try {
			const response = await fetch("/api/admin/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: document.getElementById("admin-email").value,
					password: document.getElementById("admin-password").value,
				}),
			});
			const contentType = response.headers.get("content-type") || "";
			if (!contentType.includes("application/json")) {
				if (isLocalHost && window.location.port !== "3000") {
					try {
						await fetch("http://localhost:3000/api/health", { mode: "no-cors" });
						window.location.assign("http://localhost:3000/admin-login.html");
						return;
					} catch {
						// Fall through to static preview mode when Node server isn't running.
					}
				}
				sessionStorage.setItem("campingLkAdminPreview", "true");
				window.location.assign("admin-dashboard.html");
				return;
			}
			const result = await response.json();

			if (!response.ok) {
				adminLoginMessage.textContent = result.error || "Unable to sign in.";
				return;
			}

			sessionStorage.removeItem("campingLkAdminPreview");
			window.location.assign("/admin-dashboard.html");
		} catch {
			if (!isLocalHost) {
				sessionStorage.setItem("campingLkAdminPreview", "true");
				window.location.assign("admin-dashboard.html");
				return;
			}
			adminLoginMessage.textContent =
				"Could not reach the server. Run `npm start` and open http://localhost:3000/admin-login.html.";
		} finally {
			submitButton.disabled = false;
		}
	});
}

const adminLoginTitle = document.getElementById("login-title");
const adminLoginIntro = document.getElementById("admin-login-intro");
const adminLoginSwitch = document.getElementById("admin-login-switch");
const adminRegisterSwitch = document.getElementById("admin-register-switch");
const adminRegisterPanel = document.getElementById("admin-register-panel");
const showAdminRegisterButton = document.getElementById("show-admin-register");
const showAdminLoginButton = document.getElementById("show-admin-login");

if (
	adminLoginForm &&
	adminRegisterPanel &&
	adminLoginTitle &&
	adminLoginIntro &&
	adminLoginSwitch &&
	adminRegisterSwitch &&
	showAdminRegisterButton &&
	showAdminLoginButton
) {
	showAdminRegisterButton.addEventListener("click", () => {
		adminLoginForm.hidden = true;
		adminLoginSwitch.hidden = true;
		adminRegisterPanel.hidden = false;
		adminRegisterSwitch.hidden = false;
		adminLoginTitle.textContent = "Request admin access.";
		adminLoginIntro.textContent = "Admin access can only be created by the site owner.";
	});

	showAdminLoginButton.addEventListener("click", () => {
		adminRegisterPanel.hidden = true;
		adminRegisterSwitch.hidden = true;
		adminLoginForm.hidden = false;
		adminLoginSwitch.hidden = false;
		adminLoginTitle.textContent = "Sign in to your account";
		adminLoginIntro.textContent = "Enter your admin email and password to continue.";
		document.getElementById("admin-email").focus();
	});
}
