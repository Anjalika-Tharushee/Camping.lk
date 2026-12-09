const adminLoginForm = document.getElementById("admin-login-form");
const adminLoginMessage = document.getElementById("admin-login-message");

if (adminLoginForm && adminLoginMessage) {
	adminLoginForm.addEventListener("submit", (event) => {
		event.preventDefault();
		adminLoginMessage.textContent =
			"Sign-in is not connected yet. Add server-side authentication before using admin accounts.";
	});
}
