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

		if (window.location.protocol === "file:") {
			adminLoginMessage.textContent =
				"Open this page via the Camping.lk server (http://localhost:3000/admin-login.html), not directly as a file.";
			submitButton.disabled = false;
			return;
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
				adminLoginMessage.textContent =
					"Wrong server. Open http://localhost:3000/admin-login.html (do not use Live Server).";
				return;
			}
			const result = await response.json();

			if (!response.ok) {
				adminLoginMessage.textContent = result.error || "Unable to sign in.";
				return;
			}

			window.location.assign("/admin-dashboard.html");
		} catch {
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
