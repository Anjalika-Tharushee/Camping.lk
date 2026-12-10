const dashboardState = document.getElementById("dashboard-data-state");
const dashboardTitle = document.getElementById("dashboard-data-title");
const dashboardMessage = document.getElementById("dashboard-data-message");
const refreshButton = document.getElementById("dashboard-refresh");

function displayValue(value) {
	return value === null || value === undefined || value === "" ? "—" : String(value);
}

function formatCurrency(value) {
	if (value === null || value === undefined || value === "") {
		return "—";
	}

	const amount = Number(value);
	return Number.isFinite(amount)
		? new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" }).format(amount)
		: "—";
}

function formatDate(value, includeTime = false) {
	if (!value) {
		return "—";
	}

	const date = value instanceof Date ? value : new Date(String(value).replace(" ", "T"));
	if (Number.isNaN(date.getTime())) {
		return String(value);
	}

	const options = includeTime
		? { dateStyle: "medium", timeStyle: "short" }
		: { dateStyle: "medium" };
	return new Intl.DateTimeFormat("en-LK", options).format(date);
}

function personCell(name, email, phone) {
	const cell = document.createElement("div");
	const strong = document.createElement("strong");
	strong.textContent = displayValue(name);
	cell.append(strong);

	const details = [email, phone].filter(Boolean).join(" · ");
	if (details) {
		const secondary = document.createElement("span");
		secondary.textContent = details;
		cell.append(secondary);
	}

	return cell;
}

function statusCell(status) {
	const value = displayValue(status);
	const normalized = value.toLowerCase();
	const badge = document.createElement("span");
	badge.classList.add("admin-status");

	if (["cancelled", "failed", "no"].includes(normalized)) {
		badge.classList.add("status-cancelled");
	} else if (["confirmed", "booked", "picked up", "paid", "yes"].includes(normalized)) {
		badge.classList.add("status-confirmed");
	} else if (["completed", "returned"].includes(normalized)) {
		badge.classList.add("status-complete");
	} else {
		badge.classList.add("status-pending");
	}

	badge.textContent = value;
	return badge;
}

function renderTable(bodyId, rows, columns, emptyMessage) {
	const body = document.getElementById(bodyId);
	body.replaceChildren();

	if (!rows.length) {
		const row = document.createElement("tr");
		const cell = document.createElement("td");
		cell.className = "admin-empty-state";
		cell.colSpan = columns.length;
		cell.textContent = emptyMessage;
		row.append(cell);
		body.append(row);
		return;
	}

	for (const record of rows) {
		const row = document.createElement("tr");

		for (const column of columns) {
			const cell = document.createElement("td");
			const value = column.render(record);

			if (typeof value === "string") {
				cell.textContent = value;
			} else if (value) {
				cell.append(value);
			}

			row.append(cell);
		}

		body.append(row);
	}
}

function setStat(id, value) {
	document.getElementById(id).textContent = displayValue(value);
}

function renderDashboard(data) {
	const overview = data.overview || {};
	setStat("stat-order-count", overview.orderCount);
	setStat("stat-pending-orders", overview.pendingOrderCount);
	setStat("stat-active-rentals", overview.activeRentalCount);
	setStat("stat-paid-revenue", formatCurrency(overview.paidRevenue));

	renderTable(
		"orders-table-body",
		data.orders || [],
		[
			{
				render: (order) => {
					const cell = document.createElement("div");
					const strong = document.createElement("strong");
					strong.textContent = `#${displayValue(order.orderId)}`;
					const date = document.createElement("span");
					date.textContent = formatDate(order.orderDate, true);
					cell.append(strong, date);
					return cell;
				},
			},
			{ render: (order) => personCell(order.customerName, order.customerEmail, order.customerPhone) },
			{ render: (order) => displayValue(order.items) },
			{ render: (order) => formatCurrency(order.totalAmount) },
			{ render: (order) => statusCell(order.status) },
		],
		"No orders found.",
	);

	renderTable(
		"rentals-table-body",
		data.rentals || [],
		[
			{ render: (rental) => `#${displayValue(rental.rentalId)}` },
			{ render: (rental) => personCell(rental.customerName, rental.customerEmail, rental.customerPhone) },
			{ render: (rental) => displayValue(rental.productName) },
			{ render: (rental) => formatDate(rental.startDate) },
			{ render: (rental) => formatDate(rental.endDate) },
			{ render: (rental) => displayValue(rental.totalDays) },
			{ render: (rental) => formatCurrency(rental.totalPrice) },
			{ render: (rental) => statusCell(rental.status) },
		],
		"No rentals found.",
	);

	renderTable(
		"payments-table-body",
		data.payments || [],
		[
			{ render: (payment) => `#${displayValue(payment.paymentId)}` },
			{ render: (payment) => displayValue(payment.customerName) },
			{
				render: (payment) =>
					payment.orderId
						? `Order #${payment.orderId}`
						: payment.rentalId
							? `Rental #${payment.rentalId}`
							: "—",
			},
			{ render: (payment) => formatCurrency(payment.amount) },
			{ render: (payment) => displayValue(payment.paymentMethod) },
			{ render: (payment) => statusCell(payment.paymentStatus) },
			{ render: (payment) => formatDate(payment.paymentDate, true) },
		],
		"No payments found.",
	);

	renderTable(
		"products-table-body",
		data.products || [],
		[
			{
				render: (product) => {
					const cell = document.createElement("div");
					const strong = document.createElement("strong");
					strong.textContent = displayValue(product.productName);
					const id = document.createElement("span");
					id.textContent = `Product #${displayValue(product.productId)}`;
					cell.append(strong, id);
					return cell;
				},
			},
			{ render: (product) => displayValue(product.categoryName) },
			{ render: (product) => formatCurrency(product.sellingPrice) },
			{ render: (product) => formatCurrency(product.rentalPrice) },
			{ render: (product) => displayValue(product.stock) },
			{ render: (product) => statusCell(product.available) },
		],
		"No products found.",
	);

	renderTable(
		"customers-table-body",
		data.customers || [],
		[
			{
				render: (customer) => {
					const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ");
					const cell = document.createElement("div");
					const strong = document.createElement("strong");
					strong.textContent = name || `Customer #${displayValue(customer.userId)}`;
					cell.append(strong);
					return cell;
				},
			},
			{ render: (customer) => displayValue(customer.email) },
			{ render: (customer) => displayValue(customer.phone) },
			{ render: (customer) => displayValue(customer.address) },
			{ render: (customer) => formatDate(customer.createdAt, true) },
		],
		"No customers found.",
	);
}

function buildStaticFallbackData() {
	let localOrders = [];
	let localCustomers = [];
	try {
		const rawOrders = localStorage.getItem("campingLkOrders");
		const parsedOrders = rawOrders ? JSON.parse(rawOrders) : [];
		localOrders = Array.isArray(parsedOrders) ? parsedOrders : [];
	} catch {
		localOrders = [];
	}
	try {
		const rawCustomers = localStorage.getItem("campingLkCustomers");
		const parsedCustomers = rawCustomers ? JSON.parse(rawCustomers) : [];
		localCustomers = Array.isArray(parsedCustomers) ? parsedCustomers : [];
	} catch {
		localCustomers = [];
	}

	const mappedOrders = localOrders.map((o) => ({
		orderId: o.orderId || "—",
		customerName: o.customerName || "Guest",
		customerEmail: o.email || "",
		customerPhone: o.phone || "",
		items: Array.isArray(o.items)
			? o.items
					.map((i) => (i.mode === "buy" ? `${i.name} × ${i.qty}` : `${i.name} × ${i.qty} (${i.days || 1}d)`))
					.join("; ")
			: "—",
		totalAmount: o.total || 0,
		status: o.status || "Pending",
		orderDate: o.createdAt || new Date().toISOString(),
	}));

	const staticProducts = [
		{ productId: 1, productName: "Tents", categoryName: "Shelter", sellingPrice: 5000, rentalPrice: 1000, stock: 15, available: "Yes" },
		{ productId: 2, productName: "Gas Stoves and BBQ Grills", categoryName: "Cooking", sellingPrice: 3500, rentalPrice: 800, stock: 12, available: "Yes" },
		{ productId: 3, productName: "Folding Chairs", categoryName: "Comfort", sellingPrice: 7000, rentalPrice: 1000, stock: 20, available: "Yes" },
		{ productId: 4, productName: "Folding Tables", categoryName: "Comfort", sellingPrice: 7500, rentalPrice: 1000, stock: 10, available: "Yes" },
		{ productId: 5, productName: "Guitars", categoryName: "Comfort", sellingPrice: 20000, rentalPrice: 1000, stock: 6, available: "Yes" },
		{ productId: 6, productName: "Backpacks", categoryName: "Easy carry", sellingPrice: 6500, rentalPrice: 800, stock: 18, available: "Yes" },
		{ productId: 7, productName: "Gas Tanks", categoryName: "Easy carry", sellingPrice: 2000, rentalPrice: 500, stock: 25, available: "Yes" },
		{ productId: 8, productName: "Cooking Sets", categoryName: "Cooking", sellingPrice: 6500, rentalPrice: 1500, stock: 10, available: "Yes" },
		{ productId: 9, productName: "Lanterns and Camp Lights", categoryName: "Lighting", sellingPrice: 2000, rentalPrice: 500, stock: 22, available: "Yes" },
	];

	return {
		overview: {
			orderCount: mappedOrders.length,
			pendingOrderCount: mappedOrders.length,
			rentalCount: 0,
			activeRentalCount: 0,
			paymentCount: 0,
			paidPaymentCount: 0,
			paidRevenue: 0,
			productCount: staticProducts.length,
			customerCount: localCustomers.length,
		},
		orders: mappedOrders,
		rentals: [],
		payments: [],
		products: staticProducts,
		customers: localCustomers,
	};
}

async function loadDashboard() {
	refreshButton.disabled = true;
	dashboardState.dataset.state = "loading";
	dashboardTitle.textContent = "Loading database data";
	dashboardMessage.textContent = "Connecting to the Camping.lk MySQL database…";

	try {
		const response = await fetch("/api/admin/dashboard");

		if (response.status === 401) {
			window.location.assign("/admin-login.html");
			return;
		}

		const contentType = response.headers.get("content-type") || "";
		if (!contentType.includes("application/json")) {
			renderDashboard(buildStaticFallbackData());
			dashboardState.dataset.state = "ready";
			dashboardTitle.textContent = "Static preview mode";
			dashboardMessage.textContent =
				"Node.js backend is not active on this host. Showing local browser orders and catalog items.";
			return;
		}

		const result = await response.json();
		if (!response.ok) {
			throw new Error(result.error || "Unable to load dashboard data.");
		}

		renderDashboard(result);
		dashboardState.dataset.state = "ready";
		dashboardTitle.textContent = "Live database data";
		dashboardMessage.textContent = "Showing the latest 100 records in each section. Use Refresh data to reload.";
	} catch (error) {
		dashboardState.dataset.state = "error";
		dashboardTitle.textContent = "Dashboard data unavailable";
		dashboardMessage.textContent = error.message || "Could not connect to the database.";
	} finally {
		refreshButton.disabled = false;
	}
}

refreshButton.addEventListener("click", loadDashboard);
loadDashboard();
