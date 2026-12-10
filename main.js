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

	memberRegisterForm.addEventListener("submit", async (event) => {
		event.preventDefault();

		if (!memberRegisterForm.reportValidity()) {
			return;
		}

		const name = document.getElementById("member-name").value.trim();
		const email = document.getElementById("register-email").value.trim().toLowerCase();
		const password = document.getElementById("register-password").value;
		const passwordConfirmation = document.getElementById("register-password-confirm").value;

		if (password !== passwordConfirmation) {
			memberRegisterMessage.textContent = "Your passwords do not match. Please try again.";
			document.getElementById("register-password-confirm").focus();
			return;
		}

		const submitButton = memberRegisterForm.querySelector('button[type="submit"]');
		if (submitButton) submitButton.disabled = true;
		memberRegisterMessage.textContent = "Creating account...";

		// Save locally for static preview fallback.
		try {
			const raw = localStorage.getItem("campingLkCustomers");
			const list = raw ? JSON.parse(raw) : [];
			const parts = name.split(/\s+/);
			const nextList = Array.isArray(list) ? list : [];
			if (!nextList.some((c) => String(c.email || "").toLowerCase() === email)) {
				nextList.unshift({
					userId: nextList.length + 1,
					firstName: parts[0] || name,
					lastName: parts.slice(1).join(" "),
					email,
					phone: "",
					address: "",
					createdAt: new Date().toISOString(),
				});
				localStorage.setItem("campingLkCustomers", JSON.stringify(nextList));
			}
		} catch {
			// Ignore localStorage errors.
		}

		if (window.location.protocol !== "file:") {
			try {
				const response = await fetch("/api/customers/register", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ name, email, password }),
				});
				const contentType = response.headers.get("content-type") || "";
				if (contentType.includes("application/json")) {
					const result = await response.json();
					if (!response.ok && response.status !== 503) {
						memberRegisterMessage.textContent = result.error || "Unable to create account.";
						if (submitButton) submitButton.disabled = false;
						return;
					}
				}
			} catch {
				// Fall back to continuing when server is unavailable.
			}
		}

		if (submitButton) submitButton.disabled = false;
		continueToHome(memberRegisterMessage);
	});
}


// --- Cart & Order Management ---
const CART_STORAGE_KEY = "campingLkCart";
const ORDERS_STORAGE_KEY = "campingLkOrders";

const GEAR_CATALOG = {
	"gears/tent.html": {
		id: "tent",
		name: "Tents",
		image: "Images/tent.jpg",
		rentPrice: 1000,
		buyPrice: 5000,
	},
	"gears/cooker.html": {
		id: "cooker",
		name: "Gas Stoves and BBQ Grills",
		image: "Images/Cooker.jpg",
		rentPrice: 800,
		buyPrice: 3500,
	},
	"gears/chair.html": {
		id: "chair",
		name: "Folding Chairs",
		image: "Images/chair.jpg",
		rentPrice: 1000,
		buyPrice: 7000,
	},
	"gears/table.html": {
		id: "table",
		name: "Folding Tables",
		image: "Images/table.jpg",
		rentPrice: 1000,
		buyPrice: 7500,
	},
	"gears/guitar.html": {
		id: "guitar",
		name: "Guitars",
		image: "Images/Guitar.jpg",
		rentPrice: 1000,
		buyPrice: 20000,
	},
	"gears/backpack.html": {
		id: "backpack",
		name: "Backpacks",
		image: "Images/bag.jpg",
		rentPrice: 800,
		buyPrice: 6500,
	},
	"gears/gasTank.html": {
		id: "gasTank",
		name: "Gas Tanks",
		image: "Images/gastank.jpg",
		rentPrice: 500,
		buyPrice: 2000,
	},
	"gears/cookingSet.html": {
		id: "cookingSet",
		name: "Cooking Sets",
		image: "Images/cookingSet.jpg",
		rentPrice: 1500,
		buyPrice: 6500,
	},
	"gears/lamp.html": {
		id: "lamp",
		name: "Lanterns and Camp Lights",
		image: "Images/lamp.jpg",
		rentPrice: 500,
		buyPrice: 2000,
	},
};

function getBasePrefix() {
	return window.location.pathname.includes("/gears/") ? "../" : "";
}

function readStorageArray(key) {
	try {
		const raw = localStorage.getItem(key);
		const parsed = raw ? JSON.parse(raw) : [];
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

function writeStorageArray(key, items) {
	try {
		localStorage.setItem(key, JSON.stringify(items));
	} catch {
		// Ignore storage quota errors.
	}
}

function formatLkr(amount) {
	return `LKR ${Number(amount || 0).toLocaleString("en-LK")}`;
}

function getCartCount(cart) {
	return cart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
}

function calculateItemTotal(item) {
	const qty = Math.max(1, Number(item.qty) || 1);
	if (item.mode === "buy") {
		return (Number(item.buyPrice) || 0) * qty;
	}
	const days = Math.max(1, Number(item.days) || 1);
	return (Number(item.rentPrice) || 0) * qty * days;
}

function updateNavCartBadge() {
	const nav = document.querySelector(".site-header .nav");
	if (!nav) {
		return;
	}

	const prefix = getBasePrefix();
	let cartLink = nav.querySelector('a[href$="cart.html"]');
	if (!cartLink) {
		cartLink = document.createElement("a");
		cartLink.href = `${prefix}cart.html`;
		cartLink.textContent = "Cart";
		nav.appendChild(cartLink);
	}

	let ordersLink = nav.querySelector('a[href$="order.html"]');
	if (!ordersLink) {
		ordersLink = document.createElement("a");
		ordersLink.href = `${prefix}order.html`;
		ordersLink.textContent = "Orders";
		nav.appendChild(ordersLink);
	}

	cartLink.classList.add("nav-cart-link");
	let badge = cartLink.querySelector(".cart-count-badge");
	if (!badge) {
		badge = document.createElement("span");
		badge.className = "cart-count-badge";
		cartLink.appendChild(badge);
	}

	const count = getCartCount(readStorageArray(CART_STORAGE_KEY));
	badge.textContent = String(count);
	badge.hidden = count === 0;
}

function showCartToast(itemName, mode = "rent") {
	const existing = document.querySelector(".cart-toast");
	if (existing) {
		existing.remove();
	}

	const prefix = getBasePrefix();
	const toast = document.createElement("div");
	toast.className = "cart-toast";
	toast.setAttribute("role", "status");

	const label = document.createElement("span");
	label.textContent = `${itemName} (${mode === "buy" ? "Buy" : "Rent"}) added to cart.`;

	const link = document.createElement("a");
	link.href = `${prefix}cart.html`;
	link.textContent = "View Cart";

	toast.append(label, link);
	document.body.appendChild(toast);

	setTimeout(() => {
		toast.remove();
	}, 3200);
}

function addItemToCart(itemData, mode = "rent") {
	const selectedMode = mode === "buy" ? "buy" : "rent";
	const cart = readStorageArray(CART_STORAGE_KEY);
	const existing = cart.find((entry) => entry.id === itemData.id && entry.mode === selectedMode);
	if (existing) {
		existing.qty = (Number(existing.qty) || 1) + 1;
	} else {
		cart.push({
			...itemData,
			mode: selectedMode,
			qty: 1,
			days: 1,
		});
	}

	writeStorageArray(CART_STORAGE_KEY, cart);
	updateNavCartBadge();
	showCartToast(itemData.name, selectedMode);
}

function initAddToCartButtons() {
	const gearCards = document.querySelectorAll(".gear-card");
	gearCards.forEach((card) => {
		const addButton = card.querySelector(".card-actions .btn-primary");
		const detailLink = card.querySelector('.card-actions a[href^="gears/"]');
		const actions = card.querySelector(".card-actions");
		if (!addButton || !detailLink || !actions) {
			return;
		}

		const href = detailLink.getAttribute("href");
		const catalogItem = GEAR_CATALOG[href];
		if (!catalogItem) {
			return;
		}

		const rentButton = document.createElement("button");
		rentButton.type = "button";
		rentButton.className = "btn btn-primary";
		rentButton.textContent = `Rent · Rs.${catalogItem.rentPrice}/d`;
		rentButton.addEventListener("click", () => addItemToCart(catalogItem, "rent"));

		const buyButton = document.createElement("button");
		buyButton.type = "button";
		buyButton.className = "btn btn-buy";
		buyButton.textContent = `Buy · Rs.${catalogItem.buyPrice}`;
		buyButton.addEventListener("click", () => addItemToCart(catalogItem, "buy"));

		addButton.replaceWith(rentButton, buyButton);
	});

	// Add separate Rent and Buy buttons on individual gear detail pages (gears/*.html)
	const detailContainer = document.querySelector(".category-content");
	if (detailContainer && window.location.pathname.includes("/gears/")) {
		const pageFile = window.location.pathname.split("/").pop();
		const catalogItem = GEAR_CATALOG[`gears/${pageFile}`];
		const actionButtons = detailContainer.querySelector(".action-buttons");
		if (catalogItem && actionButtons && !detailContainer.querySelector(".detail-cart-actions")) {
			const cartRow = document.createElement("div");
			cartRow.className = "action-buttons detail-cart-actions";
			cartRow.style.marginBottom = "12px";

			const rentBtn = document.createElement("button");
			rentBtn.type = "button";
			rentBtn.className = "btn btn-primary";
			rentBtn.style.flex = "1";
			rentBtn.style.minHeight = "48px";
			rentBtn.textContent = `Rent · Rs.${catalogItem.rentPrice}/day`;
			rentBtn.addEventListener("click", () => addItemToCart(catalogItem, "rent"));

			const buyBtn = document.createElement("button");
			buyBtn.type = "button";
			buyBtn.className = "btn btn-buy";
			buyBtn.style.flex = "1";
			buyBtn.style.minHeight = "48px";
			buyBtn.textContent = `Buy · Rs.${catalogItem.buyPrice}`;
			buyBtn.addEventListener("click", () => addItemToCart(catalogItem, "buy"));

			cartRow.append(rentBtn, buyBtn);
			actionButtons.parentNode.insertBefore(cartRow, actionButtons);
		}
	}
}

function renderCartPage() {
	const container = document.getElementById("cart-items-container");
	if (!container) {
		return;
	}

	const clearBtn = document.getElementById("clear-cart-btn");
	const countEl = document.getElementById("summary-item-count");
	const rentEl = document.getElementById("summary-rent-subtotal");
	const buyEl = document.getElementById("summary-buy-subtotal");
	const totalEl = document.getElementById("summary-total");
	const proceedBtn = document.getElementById("proceed-checkout-btn");

	const cart = readStorageArray(CART_STORAGE_KEY);
	container.innerHTML = "";

	if (cart.length === 0) {
		const empty = document.createElement("div");
		empty.className = "empty-state";
		empty.innerHTML = `
			<h3>Your cart is empty</h3>
			<p>Browse our camping gear categories and add tents, stoves, chairs, or lanterns to get started.</p>
			<a href="categories.html" class="btn btn-primary">Explore Gear</a>
		`;
		container.appendChild(empty);
		if (clearBtn) clearBtn.hidden = true;
		if (proceedBtn) proceedBtn.style.pointerEvents = "none";
		if (proceedBtn) proceedBtn.style.opacity = "0.55";
	} else {
		if (clearBtn) clearBtn.hidden = false;
		if (proceedBtn) proceedBtn.style.pointerEvents = "";
		if (proceedBtn) proceedBtn.style.opacity = "";

		const rows = cart.map((item, index) => {
			const row = document.createElement("article");
			row.className = "cart-item";

			const img = document.createElement("img");
			img.className = "cart-item-img";
			img.src = item.image;
			img.alt = item.name;

			const info = document.createElement("div");
			info.className = "cart-item-info";

			const title = document.createElement("h3");
			title.textContent = item.name;

			const unitText = document.createElement("p");
			unitText.textContent =
				item.mode === "buy"
					? `Purchase · ${formatLkr(item.buyPrice)} each`
					: `Rent · ${formatLkr(item.rentPrice)} / day`;

			const controls = document.createElement("div");
			controls.className = "cart-controls";

			const modeToggle = document.createElement("div");
			modeToggle.className = "mode-toggle";

			const rentBtn = document.createElement("button");
			rentBtn.type = "button";
			rentBtn.className = `mode-btn${item.mode !== "buy" ? " active" : ""}`;
			rentBtn.textContent = "Rent";
			rentBtn.addEventListener("click", () => {
				cart[index].mode = "rent";
				writeStorageArray(CART_STORAGE_KEY, cart);
				renderCartPage();
				updateNavCartBadge();
			});

			const buyBtn = document.createElement("button");
			buyBtn.type = "button";
			buyBtn.className = `mode-btn${item.mode === "buy" ? " active" : ""}`;
			buyBtn.textContent = "Buy";
			buyBtn.addEventListener("click", () => {
				cart[index].mode = "buy";
				writeStorageArray(CART_STORAGE_KEY, cart);
				renderCartPage();
				updateNavCartBadge();
			});

			modeToggle.append(rentBtn, buyBtn);

			const qtyBox = document.createElement("div");
			qtyBox.className = "qty-control";
			qtyBox.innerHTML = `<span>Qty</span>`;

			const qtyMinus = document.createElement("button");
			qtyMinus.type = "button";
			qtyMinus.className = "qty-btn";
			qtyMinus.textContent = "−";
			qtyMinus.addEventListener("click", () => {
				if (cart[index].qty > 1) {
					cart[index].qty -= 1;
				} else {
					cart.splice(index, 1);
				}
				writeStorageArray(CART_STORAGE_KEY, cart);
				renderCartPage();
				updateNavCartBadge();
			});

			const qtyVal = document.createElement("span");
			qtyVal.textContent = String(item.qty || 1);

			const qtyPlus = document.createElement("button");
			qtyPlus.type = "button";
			qtyPlus.className = "qty-btn";
			qtyPlus.textContent = "+";
			qtyPlus.addEventListener("click", () => {
				cart[index].qty = (Number(cart[index].qty) || 1) + 1;
				writeStorageArray(CART_STORAGE_KEY, cart);
				renderCartPage();
				updateNavCartBadge();
			});

			qtyBox.append(qtyMinus, qtyVal, qtyPlus);
			controls.append(modeToggle, qtyBox);

			if (item.mode !== "buy") {
				const daysBox = document.createElement("div");
				daysBox.className = "qty-control";
				daysBox.innerHTML = `<span>Days</span>`;

				const daysMinus = document.createElement("button");
				daysMinus.type = "button";
				daysMinus.className = "qty-btn";
				daysMinus.textContent = "−";
				daysMinus.addEventListener("click", () => {
					if ((cart[index].days || 1) > 1) {
						cart[index].days -= 1;
						writeStorageArray(CART_STORAGE_KEY, cart);
						renderCartPage();
					}
				});

				const daysVal = document.createElement("span");
				daysVal.textContent = String(item.days || 1);

				const daysPlus = document.createElement("button");
				daysPlus.type = "button";
				daysPlus.className = "qty-btn";
				daysPlus.textContent = "+";
				daysPlus.addEventListener("click", () => {
					cart[index].days = (Number(cart[index].days) || 1) + 1;
					writeStorageArray(CART_STORAGE_KEY, cart);
					renderCartPage();
				});

				daysBox.append(daysMinus, daysVal, daysPlus);
				controls.appendChild(daysBox);
			}

			info.append(title, unitText, controls);

			const priceCol = document.createElement("div");
			priceCol.className = "cart-item-price";

			const lineTotal = document.createElement("span");
			lineTotal.className = "cart-item-total";
			lineTotal.textContent = formatLkr(calculateItemTotal(item));

			const removeBtn = document.createElement("button");
			removeBtn.type = "button";
			removeBtn.className = "remove-btn";
			removeBtn.textContent = "Remove";
			removeBtn.addEventListener("click", () => {
				cart.splice(index, 1);
				writeStorageArray(CART_STORAGE_KEY, cart);
				renderCartPage();
				updateNavCartBadge();
			});

			priceCol.append(lineTotal, removeBtn);
			row.append(img, info, priceCol);
			row.dataset.mode = item.mode === "buy" ? "buy" : "rent";
			return row;
		});

		const rentRows = rows.filter((row) => row.dataset.mode === "rent");
		const buyRows = rows.filter((row) => row.dataset.mode === "buy");
		const rentGroupSubtotal = cart
			.filter((item) => item.mode !== "buy")
			.reduce((sum, item) => sum + calculateItemTotal(item), 0);
		const buyGroupSubtotal = cart
			.filter((item) => item.mode === "buy")
			.reduce((sum, item) => sum + calculateItemTotal(item), 0);

		const appendGroup = (titleText, subtotalAmount, groupRows) => {
			if (groupRows.length === 0) {
				return;
			}
			const group = document.createElement("div");
			group.className = "cart-group";
			const head = document.createElement("div");
			head.className = "cart-group-head";
			head.innerHTML = `<h3 class="cart-group-title">${titleText}</h3><span class="cart-group-subtotal">${formatLkr(subtotalAmount)}</span>`;
			group.appendChild(head);
			groupRows.forEach((row) => group.appendChild(row));
			container.appendChild(group);
		};

		appendGroup("Rental Items (Rent)", rentGroupSubtotal, rentRows);
		appendGroup("Purchase Items (Buy)", buyGroupSubtotal, buyRows);
	}

	const rentSubtotal = cart
		.filter((item) => item.mode !== "buy")
		.reduce((sum, item) => sum + calculateItemTotal(item), 0);
	const buySubtotal = cart
		.filter((item) => item.mode === "buy")
		.reduce((sum, item) => sum + calculateItemTotal(item), 0);

	if (countEl) countEl.textContent = String(getCartCount(cart));
	if (rentEl) rentEl.textContent = formatLkr(rentSubtotal);
	if (buyEl) buyEl.textContent = formatLkr(buySubtotal);
	if (totalEl) totalEl.textContent = formatLkr(rentSubtotal + buySubtotal);

	if (clearBtn && !clearBtn.dataset.bound) {
		clearBtn.dataset.bound = "true";
		clearBtn.addEventListener("click", () => {
			writeStorageArray(CART_STORAGE_KEY, []);
			renderCartPage();
			updateNavCartBadge();
		});
	}
}

function renderOrderPage() {
	const form = document.getElementById("order-checkout-form");
	if (!form) {
		return;
	}

	const summaryContainer = document.getElementById("order-summary-items");
	const summaryTotal = document.getElementById("order-summary-total");
	const historyContainer = document.getElementById("order-history-list");
	const confirmBox = document.getElementById("order-confirmation-box");
	const confirmText = document.getElementById("order-confirmation-text");
	const formMessage = document.getElementById("order-form-message");
	const dateInput = document.getElementById("order-date");

	if (dateInput && !dateInput.value) {
		dateInput.value = new Date().toISOString().split("T")[0];
	}

	function drawSummary() {
		const cart = readStorageArray(CART_STORAGE_KEY);
		if (!summaryContainer || !summaryTotal) {
			return;
		}
		summaryContainer.innerHTML = "";

		if (cart.length === 0) {
			const emptyRow = document.createElement("div");
			emptyRow.className = "summary-row";
			emptyRow.innerHTML = `<span>No items in cart</span><a href="categories.html" style="color: var(--accent);">Add gear</a>`;
			summaryContainer.appendChild(emptyRow);
			summaryTotal.textContent = formatLkr(0);
			return;
		}

		let total = 0;
		cart.forEach((item) => {
			const lineTotal = calculateItemTotal(item);
			total += lineTotal;
			const row = document.createElement("div");
			row.className = "summary-row";
			const detail =
				item.mode === "buy"
					? `${item.name} × ${item.qty} (Buy)`
					: `${item.name} × ${item.qty} (${item.days || 1}d Rent)`;
			row.innerHTML = `<span>${detail}</span><span>${formatLkr(lineTotal)}</span>`;
			summaryContainer.appendChild(row);
		});

		summaryTotal.textContent = formatLkr(total);
	}

	function drawHistory() {
		if (!historyContainer) {
			return;
		}
		const orders = readStorageArray(ORDERS_STORAGE_KEY);
		historyContainer.innerHTML = "";

		if (orders.length === 0) {
			historyContainer.innerHTML = `<p style="color: var(--muted); margin: 0;">No orders placed yet.</p>`;
			return;
		}

		orders.forEach((order) => {
			const card = document.createElement("article");
			card.className = "order-history-card";

			const top = document.createElement("div");
			top.className = "order-history-top";
			top.innerHTML = `
				<strong>Order #${order.orderId} · ${order.customerName}</strong>
				<span class="order-badge">${order.status}</span>
			`;

			const meta = document.createElement("div");
			meta.style.color = "var(--muted)";
			meta.style.fontSize = "0.9rem";
			meta.textContent = `${order.fulfillment} · ${order.paymentMethod} · ${order.preferredDate} · Total: ${formatLkr(order.total)}`;

			const itemsLine = document.createElement("div");
			itemsLine.style.fontSize = "0.9rem";
			itemsLine.textContent = order.items
				.map((i) => (i.mode === "buy" ? `${i.name} × ${i.qty} (Buy)` : `${i.name} × ${i.qty} (${i.days}d Rent)`))
				.join(", ");

			card.append(top, meta, itemsLine);
			historyContainer.appendChild(card);
		});
	}

	drawSummary();
	drawHistory();

	if (!form.dataset.bound) {
		form.dataset.bound = "true";
		form.addEventListener("submit", async (event) => {
			event.preventDefault();
			if (!form.reportValidity()) {
				return;
			}

			const cart = readStorageArray(CART_STORAGE_KEY);
			if (cart.length === 0) {
				if (formMessage) {
					formMessage.textContent = "Your cart is empty. Add at least one item before confirming your order.";
				}
				return;
			}

			const submitBtn = document.getElementById("place-order-btn");
			if (submitBtn) submitBtn.disabled = true;
			if (formMessage) formMessage.textContent = "Submitting order...";

			const payload = {
				customerName: document.getElementById("order-name").value.trim(),
				phone: document.getElementById("order-phone").value.trim(),
				email: document.getElementById("order-email").value.trim(),
				fulfillment: document.getElementById("order-fulfillment").value,
				paymentMethod: document.getElementById("order-payment").value,
				preferredDate: document.getElementById("order-date").value,
				address: document.getElementById("order-address").value.trim(),
				items: cart,
			};

			let total = cart.reduce((sum, item) => sum + calculateItemTotal(item), 0);
			let orderRef = `CLK-${Date.now().toString().slice(-6)}`;
			let savedToDb = false;

			try {
				const response = await fetch("/api/orders", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
				});
				const contentType = response.headers.get("content-type") || "";
				if (response.ok && contentType.includes("application/json")) {
					const result = await response.json();
					total = Number(result.total) || total;
					const refs = [];
					if (result.orderId) refs.push(`Order #${result.orderId}`);
					if (Array.isArray(result.rentalIds) && result.rentalIds.length > 0) {
						refs.push(`Rental #${result.rentalIds.join(", #")}`);
					}
					if (refs.length > 0) orderRef = refs.join(" & ");
					savedToDb = true;
				}
			} catch {
				// Fall back to local order history when server/DB is unavailable.
			} finally {
				if (submitBtn) submitBtn.disabled = false;
			}

			const newOrder = {
				orderId: orderRef,
				...payload,
				total,
				status: savedToDb ? "Saved to Database" : "Confirmed (Local)",
				createdAt: new Date().toISOString(),
			};

			const orders = readStorageArray(ORDERS_STORAGE_KEY);
			orders.unshift(newOrder);
			writeStorageArray(ORDERS_STORAGE_KEY, orders);
			writeStorageArray(CART_STORAGE_KEY, []);

			if (confirmBox && confirmText) {
				confirmText.textContent = `${orderRef} for ${formatLkr(total)} has been recorded (${newOrder.fulfillment}).`;
				confirmBox.hidden = false;
			}
			if (formMessage) {
				formMessage.textContent = "";
			}

			form.reset();
			if (dateInput) {
				dateInput.value = new Date().toISOString().split("T")[0];
			}
			drawSummary();
			drawHistory();
			updateNavCartBadge();
		});
	}
}

updateNavCartBadge();
initAddToCartButtons();
renderCartPage();
renderOrderPage();

// --- Brand Logo & Favicon ---
(function initBrandLogo() {
	const prefix = getBasePrefix();
	if (!document.querySelector('link[rel="icon"]')) {
		const favicon = document.createElement("link");
		favicon.rel = "icon";
		favicon.type = "image/svg+xml";
		favicon.href = `${prefix}Images/logo.svg`;
		document.head.appendChild(favicon);
	}

	const logoSvg = `
		<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
			<path d="M10 47L23 26L31 37L42 22L54 47H10Z" fill="#09120f" fill-opacity="0.22" />
			<path d="M45.5 14.5a5.2 5.2 0 1 0 4.8 7.1 4.2 4.2 0 0 1-4.8-7.1Z" fill="#09120f" />
			<circle cx="20" cy="18" r="1.8" fill="#09120f" />
			<path d="M32 19L15 48H49L32 19Z" fill="#0d1912" stroke="#09120f" stroke-width="2" stroke-linejoin="round" />
			<path d="M29 14L35 24M35 14L29 24" stroke="#09120f" stroke-width="2.2" stroke-linecap="round" />
			<path d="M32 31L24.5 48H39.5L32 31Z" fill="#b1eb9f" />
			<path d="M32 31V48" stroke="#09120f" stroke-width="1.8" stroke-linecap="round" />
			<path d="M12 48H52" stroke="#09120f" stroke-width="2.4" stroke-linecap="round" />
		</svg>
	`;

	document.querySelectorAll(".brand-mark, .admin-card-icon").forEach((mark) => {
		mark.innerHTML = logoSvg;
	});
})();
