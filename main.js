if (window.location.protocol === "file:") {
	const pageName = window.location.pathname.split("/").pop() || "login.html";
	const targetUrl = `http://localhost:3000/${pageName}${window.location.search}${window.location.hash}`;
	fetch("http://localhost:3000/api/health", { mode: "no-cors" })
		.then(() => {
			window.location.replace(targetUrl);
		})
		.catch(() => {
			// Server is not running; keep current page.
		});
}

const yearElement = document.getElementById("year");

if (yearElement) {
	yearElement.textContent = new Date().getFullYear();
}

const memberLoginForm = document.getElementById("member-login-form");
const memberLoginMessage = document.getElementById("member-login-message");
const memberRegisterForm = document.getElementById("member-register-form");
const memberRegisterMessage = document.getElementById("member-register-message");
const memberLoginTitle = document.getElementById("member-login-title");
const memberLoginIntro = document.querySelector(".member-login-intro");
const loginSwitch = document.getElementById("login-switch");
const registerSwitch = document.getElementById("register-switch");
const showRegisterButton = document.getElementById("show-register");
const showLoginButton = document.getElementById("show-login");

function continueToHome(messageElement) {
	try {
		sessionStorage.setItem("campingLkSignedIn", "true");
		window.location.assign("index.html");
	} catch {
		messageElement.textContent = "Unable to start a sign-in session in this browser. Please enable site storage and try again.";
	}
}

if (memberLoginForm && memberLoginMessage) {
	memberLoginForm.addEventListener("submit", async (event) => {
		event.preventDefault();

		if (!memberLoginForm.reportValidity()) {
			return;
		}

		const emailInput = document.getElementById("member-email");
		const passwordInput = document.getElementById("member-password");
		const submitButton = memberLoginForm.querySelector('button[type="submit"]');

		if (window.location.protocol !== "file:" && emailInput && passwordInput) {
			if (submitButton) {
				submitButton.disabled = true;
			}
			memberLoginMessage.textContent = "Signing in...";

			try {
				const response = await fetch("/api/admin/login", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						email: emailInput.value,
						password: passwordInput.value,
					}),
				});
				const contentType = response.headers.get("content-type") || "";
				if (response.ok && contentType.includes("application/json")) {
					const result = await response.json();
					if (result.authenticated) {
						window.location.assign("/admin-dashboard.html");
						return;
					}
				}
			} catch {
				// Fall back to regular visitor sign-in when server is unavailable.
			} finally {
				if (submitButton) {
					submitButton.disabled = false;
				}
			}
		}

		continueToHome(memberLoginMessage);
	});
}

if (
	memberLoginForm &&
	memberRegisterForm &&
	memberLoginTitle &&
	memberLoginIntro &&
	loginSwitch &&
	registerSwitch &&
	showRegisterButton &&
	showLoginButton
) {
	showRegisterButton.addEventListener("click", () => {
		memberLoginForm.hidden = true;
		loginSwitch.hidden = true;
		memberRegisterForm.hidden = false;
		registerSwitch.hidden = false;
		memberLoginTitle.textContent = "Join the adventure.";
		memberLoginIntro.textContent = "Create your account and get ready for your next escape.";
		document.getElementById("member-name").focus();
	});

	showLoginButton.addEventListener("click", () => {
		memberRegisterForm.hidden = true;
		registerSwitch.hidden = true;
		memberLoginForm.hidden = false;
		loginSwitch.hidden = false;
		memberLoginTitle.textContent = "Let’s get you out there.";
		memberLoginIntro.textContent = "Sign in to explore the gear and plan your next escape.";
		document.getElementById("member-email").focus();
	});

	memberRegisterForm.addEventListener("submit", (event) => {
		event.preventDefault();

		if (!memberRegisterForm.reportValidity()) {
			return;
		}

		const password = document.getElementById("register-password").value;
		const passwordConfirmation = document.getElementById("register-password-confirm").value;

		if (password !== passwordConfirmation) {
			memberRegisterMessage.textContent = "Your passwords do not match. Please try again.";
			document.getElementById("register-password-confirm").focus();
			return;
		}

		continueToHome(memberRegisterMessage);
	});
}
