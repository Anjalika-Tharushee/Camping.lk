"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { promisify } = require("node:util");
const mysql = require("mysql2/promise");
const { ensureSchemaAndSeed } = require("./db-setup");

try {
	process.loadEnvFile(".env");
} catch (error) {
	if (error.code !== "ENOENT") {
		throw error;
	}
}

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = (process.env.CAMPING_ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.CAMPING_ADMIN_PASSWORD || "";
const DB_HOST = (process.env.CAMPING_DB_HOST || "").trim();
const DB_PORT = Number(process.env.CAMPING_DB_PORT || 3306);
const DB_USER = (process.env.CAMPING_DB_USER || "").trim();
const DB_PASSWORD = process.env.CAMPING_DB_PASSWORD || "";
const DB_NAME = (process.env.CAMPING_DB_NAME || "").trim();
const DATABASE_CONFIGURED =
	Boolean(DB_HOST && DB_USER && DB_NAME) && Number.isInteger(DB_PORT) && DB_PORT > 0 && DB_PORT <= 65535;
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const MAX_REQUEST_BYTES = 8192;
const scrypt = promisify(crypto.scrypt);
const sessions = new Map();
const loginAttempts = new Map();
const sessionCookieName = "camping_admin_session";
const passwordSalt = crypto.randomBytes(16);
let databasePool;
let databaseReadyPromise = null;

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
	throw new Error("PORT must be an integer between 1 and 65535.");
}

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL)) {
	throw new Error("Set CAMPING_ADMIN_EMAIL to a valid email address in .env or the server environment.");
}

if (ADMIN_PASSWORD.length < 16) {
	throw new Error("CAMPING_ADMIN_PASSWORD must contain at least 16 characters.");
}

const configuredPasswordHash = crypto.scryptSync(ADMIN_PASSWORD, passwordSalt, 64);

function getDatabasePool() {
	if (!DATABASE_CONFIGURED) {
		return null;
	}

	if (!databasePool) {
		databasePool = mysql.createPool({
			host: DB_HOST,
			port: DB_PORT,
			user: DB_USER,
			password: DB_PASSWORD,
			database: DB_NAME,
			waitForConnections: true,
			connectionLimit: 5,
			queueLimit: 10,
			connectTimeout: 10000,
			decimalNumbers: true,
		});
	}

	return databasePool;
}

async function getReadyDatabasePool() {
	const pool = getDatabasePool();
	if (!pool) {
		return null;
	}

	if (!databaseReadyPromise) {
		databaseReadyPromise = ensureSchemaAndSeed(pool).catch((error) => {
			databaseReadyPromise = null;
			throw error;
		});
	}

	await databaseReadyPromise;
	return pool;
}

const contentTypes = {
	".css": "text/css; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".js": "text/javascript; charset=utf-8",
	".png": "image/png",
	".svg": "image/svg+xml",
	".webp": "image/webp",
};

const privateFiles = new Set(["server.js", "package.json", ".env.example"]);

function setSecurityHeaders(response) {
	response.setHeader("X-Content-Type-Options", "nosniff");
	response.setHeader("X-Frame-Options", "DENY");
	response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
	response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
	if (process.env.NODE_ENV === "production") {
		response.setHeader("Strict-Transport-Security", "max-age=31536000");
	}
	response.setHeader(
		"Content-Security-Policy",
		"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
	);
}

function sendJson(response, statusCode, payload, headers = {}) {
	response.writeHead(statusCode, {
		"Cache-Control": "no-store",
		"Content-Type": "application/json; charset=utf-8",
		...headers,
	});
	response.end(JSON.stringify(payload));
}

function getClientAddress(request) {
	return request.socket.remoteAddress || "unknown";
}

function isSameOrigin(request) {
	const origin = request.headers.origin;

	if (!origin || !request.headers.host) {
		return false;
	}

	try {
		const originUrl = new URL(origin);
		const isProduction = process.env.NODE_ENV === "production";

		return (
			originUrl.host === request.headers.host &&
			(originUrl.protocol === "https:" || (!isProduction && originUrl.protocol === "http:"))
		);
	} catch {
		return false;
	}
}

function checkLoginLimit(address) {
	const now = Date.now();

	for (const [clientAddress, attempt] of loginAttempts) {
		if (attempt.startedAt + LOGIN_WINDOW_MS <= now) {
			loginAttempts.delete(clientAddress);
		}
	}

	const attempt = loginAttempts.get(address);

	if (!attempt) {
		return { blocked: false };
	}

	const remainingMs = attempt.startedAt + LOGIN_WINDOW_MS - now;
	return remainingMs > 0 && attempt.count >= MAX_LOGIN_ATTEMPTS
		? { blocked: true, retryAfter: Math.ceil(remainingMs / 1000) }
		: { blocked: false };
}

function recordFailedLogin(address) {
	const now = Date.now();
	const attempt = loginAttempts.get(address);

	if (!attempt || attempt.startedAt + LOGIN_WINDOW_MS <= now) {
		loginAttempts.set(address, { count: 1, startedAt: now });
	} else {
		attempt.count += 1;
	}

	if (loginAttempts.size > 20000) {
		loginAttempts.delete(loginAttempts.keys().next().value);
	}
}

function getCookie(request, name) {
	const cookieHeader = request.headers.cookie || "";

	for (const cookie of cookieHeader.split(";")) {
		const separator = cookie.indexOf("=");

		if (separator >= 0 && cookie.slice(0, separator).trim() === name) {
			return cookie.slice(separator + 1).trim();
		}
	}

	return "";
}

function getAdminSession(request) {
	const sessionToken = getCookie(request, sessionCookieName);

	if (!sessionToken) {
		return null;
	}

	const sessionKey = crypto.createHash("sha256").update(sessionToken).digest("hex");
	const session = sessions.get(sessionKey);

	if (!session || session.expiresAt <= Date.now()) {
		sessions.delete(sessionKey);
		return null;
	}

	return session;
}

function sessionCookie(value, maxAgeSeconds) {
	const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
	return `${sessionCookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure}`;
}

async function readJsonBody(request) {
	if (!String(request.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
		const error = new Error("Content-Type must be application/json.");
		error.statusCode = 415;
		throw error;
	}

	const chunks = [];
	let totalBytes = 0;

	for await (const chunk of request) {
		totalBytes += chunk.length;

		if (totalBytes > MAX_REQUEST_BYTES) {
			request.resume();
			const error = new Error("Request body is too large.");
			error.statusCode = 413;
			throw error;
		}

		chunks.push(chunk);
	}

	try {
		return JSON.parse(Buffer.concat(chunks).toString("utf8"));
	} catch {
		const error = new Error("Request body must be valid JSON.");
		error.statusCode = 400;
		throw error;
	}
}

async function handleAdminLogin(request, response) {
	if (!isSameOrigin(request)) {
		sendJson(response, 403, { error: "Request origin was not accepted." });
		return;
	}

	const address = getClientAddress(request);
	const limit = checkLoginLimit(address);

	if (limit.blocked) {
		sendJson(
			response,
			429,
			{ error: "Too many sign-in attempts. Please wait before trying again." },
			{ "Retry-After": String(limit.retryAfter) },
		);
		return;
	}

	const body = await readJsonBody(request);
	const credentials = body && typeof body === "object" && !Array.isArray(body) ? body : {};
	const email = typeof credentials.email === "string" ? credentials.email.trim().toLowerCase() : "";
	const password = typeof credentials.password === "string" ? credentials.password : "";
	const candidateHash = await scrypt(password.slice(0, 1024), passwordSalt, 64);
	const validPassword =
		password.length >= 16 &&
		password.length <= 1024 &&
		crypto.timingSafeEqual(configuredPasswordHash, candidateHash);

	if (email !== ADMIN_EMAIL || !validPassword) {
		recordFailedLogin(address);
		sendJson(response, 401, { error: "Invalid email or password." });
		return;
	}

	loginAttempts.delete(address);
	const sessionToken = crypto.randomBytes(32).toString("base64url");
	const sessionKey = crypto.createHash("sha256").update(sessionToken).digest("hex");
	sessions.set(sessionKey, { email: ADMIN_EMAIL, expiresAt: Date.now() + SESSION_DURATION_MS });
	sendJson(
		response,
		200,
		{ authenticated: true },
		{ "Set-Cookie": sessionCookie(sessionToken, SESSION_DURATION_MS / 1000) },
	);
}

async function loadAdminDashboardData(pool) {
	const queries = [
		pool.query(`
			SELECT
				(SELECT COUNT(*) FROM orders) AS orderCount,
				(SELECT COUNT(*) FROM orders WHERE status = 'Pending') AS pendingOrderCount,
				(SELECT COUNT(*) FROM rentals) AS rentalCount,
				(SELECT COUNT(*) FROM rentals WHERE status IN ('Booked', 'Picked Up')) AS activeRentalCount,
				(SELECT COUNT(*) FROM payments) AS paymentCount,
				(SELECT COUNT(*) FROM payments WHERE payment_status = 'Paid') AS paidPaymentCount,
				(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE payment_status = 'Paid') AS paidRevenue,
				(SELECT COUNT(*) FROM products) AS productCount,
				(SELECT COUNT(*) FROM users) AS customerCount
		`),
		pool.query(`
			SELECT
				o.order_id AS orderId,
				o.order_date AS orderDate,
				o.total_amount AS totalAmount,
				o.status AS status,
				COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), 'Guest') AS customerName,
				COALESCE(u.email, '') AS customerEmail,
				COALESCE(u.phone, '') AS customerPhone,
				COALESCE(
					GROUP_CONCAT(
						CONCAT(
							CAST(COALESCE(p.product_name, 'Product') AS CHAR CHARACTER SET utf8mb4),
							' x ',
							COALESCE(oi.quantity, 0),
							' @ LKR ',
							CAST(COALESCE(FORMAT(oi.price, 2), '0.00') AS CHAR CHARACTER SET utf8mb4)
						)
						ORDER BY oi.order_item_id SEPARATOR '; '
					),
					'No items'
				) AS items
			FROM orders o
			LEFT JOIN users u ON u.user_id = o.user_id
			LEFT JOIN order_items oi ON oi.order_id = o.order_id
			LEFT JOIN products p ON p.product_id = oi.product_id
			GROUP BY o.order_id, o.order_date, o.total_amount, o.status, u.first_name, u.last_name, u.email, u.phone
			ORDER BY o.order_date DESC, o.order_id DESC
			LIMIT 100
		`),
		pool.query(`
			SELECT
				r.rental_id AS rentalId,
				r.start_date AS startDate,
				r.end_date AS endDate,
				r.total_days AS totalDays,
				r.total_price AS totalPrice,
				r.status AS status,
				COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), 'Guest') AS customerName,
				COALESCE(u.email, '') AS customerEmail,
				COALESCE(u.phone, '') AS customerPhone,
				COALESCE(p.product_name, 'Product') AS productName
			FROM rentals r
			LEFT JOIN users u ON u.user_id = r.user_id
			LEFT JOIN products p ON p.product_id = r.product_id
			ORDER BY r.start_date DESC, r.rental_id DESC
			LIMIT 100
		`),
		pool.query(`
			SELECT
				pay.payment_id AS paymentId,
				pay.order_id AS orderId,
				pay.rental_id AS rentalId,
				pay.amount AS amount,
				pay.payment_method AS paymentMethod,
				pay.payment_status AS paymentStatus,
				pay.payment_date AS paymentDate,
				COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), 'Guest') AS customerName
			FROM payments pay
			LEFT JOIN orders o ON o.order_id = pay.order_id
			LEFT JOIN rentals r ON r.rental_id = pay.rental_id
			LEFT JOIN users u ON u.user_id = COALESCE(o.user_id, r.user_id)
			ORDER BY pay.payment_date DESC, pay.payment_id DESC
			LIMIT 100
		`),
		pool.query(`
			SELECT
				p.product_id AS productId,
				p.product_name AS productName,
				c.category_name AS categoryName,
				p.selling_price AS sellingPrice,
				p.rental_price AS rentalPrice,
				p.stock AS stock,
				p.available AS available
			FROM products p
			LEFT JOIN categories c ON c.category_id = p.category_id
			ORDER BY p.product_name ASC
			LIMIT 100
		`),
		pool.query(`
			SELECT
				user_id AS userId,
				first_name AS firstName,
				last_name AS lastName,
				email AS email,
				phone AS phone,
				address AS address,
				created_at AS createdAt
			FROM users
			ORDER BY created_at DESC, user_id DESC
			LIMIT 100
		`),
	];
	const results = await Promise.all(queries);

	return {
		overview: results[0][0][0],
		orders: results[1][0],
		rentals: results[2][0],
		payments: results[3][0],
		products: results[4][0],
		customers: results[5][0],
	};
}

async function serveStaticFile(request, response, pathname) {
	const relativePath = pathname === "/" ? "login.html" : pathname.slice(1);
	const pathSegments = relativePath.split(/[\\/]/);
	const fileName = pathSegments[pathSegments.length - 1].toLowerCase();

	if (
		pathSegments.some((segment) => segment.startsWith(".")) ||
		privateFiles.has(fileName) ||
		!contentTypes[path.extname(relativePath).toLowerCase()]
	) {
		sendJson(response, 404, { error: "Not found." });
		return;
	}

	const filePath = path.resolve(ROOT, relativePath);
	const resolvedRelativePath = path.relative(ROOT, filePath);

	if (resolvedRelativePath.startsWith("..") || path.isAbsolute(resolvedRelativePath)) {
		sendJson(response, 404, { error: "Not found." });
		return;
	}

	let file;

	try {
		file = await fs.promises.readFile(filePath);
	} catch (error) {
		if (error.code === "ENOENT" || error.code === "EISDIR") {
			sendJson(response, 404, { error: "Not found." });
			return;
		}

		throw error;
	}

	response.writeHead(200, {
		"Cache-Control": "no-store",
		"Content-Length": file.length,
		"Content-Type": contentTypes[path.extname(filePath).toLowerCase()],
	});
	response.end(request.method === "HEAD" ? undefined : file);
}

async function handleCustomerRegister(request, response) {
	if (!isSameOrigin(request)) {
		sendJson(response, 403, { error: "Request origin was not accepted." });
		return;
	}

	const pool = await getReadyDatabasePool();
	if (!pool) {
		sendJson(response, 503, {
			error: "Database is not configured. Set CAMPING_DB_HOST, CAMPING_DB_USER, and CAMPING_DB_NAME in .env.",
		});
		return;
	}

	const body = await readJsonBody(request);
	const payload = body && typeof body === "object" && !Array.isArray(body) ? body : {};
	const fullName = typeof payload.name === "string" ? payload.name.trim() : "";
	const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
	const password = typeof payload.password === "string" ? payload.password : "";

	if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 1024) {
		sendJson(response, 400, { error: "Please enter a valid name, email, and a password of at least 8 characters." });
		return;
	}

	const nameParts = fullName.split(/\s+/);
	const firstName = nameParts[0].slice(0, 50);
	const lastName = nameParts.slice(1).join(" ").slice(0, 50);
	const salt = crypto.randomBytes(16).toString("hex");
	const derived = await scrypt(password, salt, 64);
	const passwordHash = `${salt}:${derived.toString("hex")}`;

	const [existingUsers] = await pool.query("SELECT user_id, password FROM users WHERE email = ? LIMIT 1", [email]);
	if (existingUsers.length > 0) {
		if (existingUsers[0].password) {
			sendJson(response, 409, { error: "An account with this email already exists." });
			return;
		}
		await pool.query(
			"UPDATE users SET first_name = ?, last_name = ?, password = ? WHERE user_id = ?",
			[firstName, lastName, passwordHash, existingUsers[0].user_id],
		);
		sendJson(response, 201, { registered: true, userId: existingUsers[0].user_id });
		return;
	}

	const [result] = await pool.query(
		"INSERT INTO users (first_name, last_name, email, password) VALUES (?, ?, ?, ?)",
		[firstName, lastName, email.slice(0, 100), passwordHash],
	);
	sendJson(response, 201, { registered: true, userId: result.insertId });
}

async function handleCreateOrder(request, response) {
	if (!isSameOrigin(request)) {
		sendJson(response, 403, { error: "Request origin was not accepted." });
		return;
	}

	const pool = await getReadyDatabasePool();
	if (!pool) {
		sendJson(response, 503, {
			error: "Database is not configured. Set CAMPING_DB_HOST, CAMPING_DB_USER, and CAMPING_DB_NAME in .env.",
		});
		return;
	}

	const body = await readJsonBody(request);
	const payload = body && typeof body === "object" && !Array.isArray(body) ? body : {};
	const fullName = typeof payload.customerName === "string" ? payload.customerName.trim() : "";
	const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
	const phone = typeof payload.phone === "string" ? payload.phone.trim() : "";
	const address = typeof payload.address === "string" ? payload.address.trim() : "";
	const paymentMethod = typeof payload.paymentMethod === "string" ? payload.paymentMethod.trim().slice(0, 50) : "Cash";
	const preferredDate =
		typeof payload.preferredDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.preferredDate)
			? payload.preferredDate
			: new Date().toISOString().split("T")[0];
	const items = Array.isArray(payload.items) ? payload.items : [];

	if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone || !address || items.length === 0) {
		sendJson(response, 400, { error: "Please provide customer details and at least one item." });
		return;
	}

	const nameParts = fullName.split(/\s+/);
	const firstName = nameParts[0].slice(0, 50);
	const lastName = nameParts.slice(1).join(" ").slice(0, 50);

	const connection = await pool.getConnection();
	try {
		await connection.beginTransaction();

		const [existingUsers] = await connection.query("SELECT user_id FROM users WHERE email = ? LIMIT 1", [email]);
		let userId;
		if (existingUsers.length > 0) {
			userId = existingUsers[0].user_id;
			await connection.query(
				"UPDATE users SET first_name = ?, last_name = ?, phone = ?, address = ? WHERE user_id = ?",
				[firstName, lastName, phone.slice(0, 20), address, userId],
			);
		} else {
			const [userResult] = await connection.query(
				"INSERT INTO users (first_name, last_name, email, phone, address) VALUES (?, ?, ?, ?, ?)",
				[firstName, lastName, email.slice(0, 100), phone.slice(0, 20), address],
			);
			userId = userResult.insertId;
		}

		const [productRows] = await connection.query(
			"SELECT product_id, product_name, selling_price, rental_price FROM products",
		);
		const productsByName = new Map(
			productRows.map((row) => [String(row.product_name || "").toLowerCase(), row]),
		);

		const buyItems = [];
		const rentItems = [];

		for (const item of items) {
			const itemName = typeof item.name === "string" ? item.name.trim() : "";
			const matched = productsByName.get(itemName.toLowerCase());
			if (!matched) {
				const error = new Error(`Unknown product: ${itemName || "item"}.`);
				error.statusCode = 400;
				throw error;
			}
			const qty = Math.max(1, Math.min(100, Number.parseInt(item.qty, 10) || 1));
			if (item.mode === "buy") {
				buyItems.push({ product: matched, qty, unitPrice: Number(matched.selling_price) || 0 });
			} else {
				const days = Math.max(1, Math.min(60, Number.parseInt(item.days, 10) || 1));
				rentItems.push({ product: matched, qty, days, unitPrice: Number(matched.rental_price) || 0 });
			}
		}

		let createdOrderId = null;
		let totalAmount = 0;

		if (buyItems.length > 0) {
			const buyTotal = buyItems.reduce((sum, entry) => sum + entry.unitPrice * entry.qty, 0);
			totalAmount += buyTotal;
			const [orderResult] = await connection.query(
				"INSERT INTO orders (user_id, total_amount, status) VALUES (?, ?, 'Pending')",
				[userId, buyTotal],
			);
			createdOrderId = orderResult.insertId;

			for (const entry of buyItems) {
				await connection.query(
					"INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)",
					[createdOrderId, entry.product.product_id, entry.qty, entry.unitPrice],
				);
			}

			await connection.query(
				"INSERT INTO payments (order_id, amount, payment_method, payment_status) VALUES (?, ?, ?, 'Pending')",
				[createdOrderId, buyTotal, paymentMethod],
			);
		}

		const createdRentalIds = [];
		for (const entry of rentItems) {
			const rentalTotal = entry.unitPrice * entry.qty * entry.days;
			totalAmount += rentalTotal;
			const [rentalResult] = await connection.query(
				`INSERT INTO rentals (user_id, product_id, start_date, end_date, total_days, total_price, status)
				 VALUES (?, ?, ?, DATE_ADD(?, INTERVAL ? DAY), ?, ?, 'Booked')`,
				[userId, entry.product.product_id, preferredDate, preferredDate, entry.days, entry.days, rentalTotal],
			);
			const rentalId = rentalResult.insertId;
			createdRentalIds.push(rentalId);

			await connection.query(
				"INSERT INTO payments (rental_id, amount, payment_method, payment_status) VALUES (?, ?, ?, 'Pending')",
				[rentalId, rentalTotal, paymentMethod],
			);
		}

		await connection.commit();
		sendJson(response, 201, {
			orderId: createdOrderId,
			rentalIds: createdRentalIds,
			total: totalAmount,
			status: "Pending",
		});
	} catch (error) {
		await connection.rollback();
		throw error;
	} finally {
		connection.release();
	}
}

async function handleRequest(request, response) {
	setSecurityHeaders(response);

	let requestUrl;

	try {
		requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
	} catch {
		sendJson(response, 400, { error: "Invalid request URL." });
		return;
	}

	let decodedPath;

	try {
		decodedPath = decodeURIComponent(requestUrl.pathname).replace(/\\/g, "/");
	} catch {
		sendJson(response, 400, { error: "Invalid URL path." });
		return;
	}

	const pathname = path.posix.normalize(decodedPath);

	if (pathname === "/api/health" && request.method === "GET") {
		const pool = getDatabasePool();
		let database = "not_configured";
		if (pool) {
			try {
				await pool.query("SELECT 1");
				database = "connected";
			} catch {
				database = "unreachable";
			}
		}
		sendJson(response, 200, { status: "ok", database });
		return;
	}

	if (pathname === "/api/products" && request.method === "GET") {
		const pool = await getReadyDatabasePool();
		if (!pool) {
			sendJson(response, 503, { error: "Database is not configured." });
			return;
		}
		const [products] = await pool.query(`
			SELECT p.product_id AS productId, p.product_name AS productName, c.category_name AS categoryName,
			       p.description, p.image, p.selling_price AS sellingPrice, p.rental_price AS rentalPrice,
			       p.stock, p.available
			FROM products p
			LEFT JOIN categories c ON c.category_id = p.category_id
			ORDER BY p.product_id ASC
		`);
		sendJson(response, 200, { products });
		return;
	}

	if (pathname === "/api/customers/register" && request.method === "POST") {
		await handleCustomerRegister(request, response);
		return;
	}

	if (pathname === "/api/orders" && request.method === "POST") {
		await handleCreateOrder(request, response);
		return;
	}

	if (pathname === "/api/orders" && request.method === "GET") {
		const email = (requestUrl.searchParams.get("email") || "").trim().toLowerCase();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			sendJson(response, 400, { error: "Provide a valid email query parameter." });
			return;
		}
		const pool = await getReadyDatabasePool();
		if (!pool) {
			sendJson(response, 503, { error: "Database is not configured." });
			return;
		}
		const [orders] = await pool.query(
			`SELECT o.order_id AS orderId, o.order_date AS orderDate, o.total_amount AS totalAmount, o.status
			 FROM orders o
			 INNER JOIN users u ON u.user_id = o.user_id
			 WHERE u.email = ?
			 ORDER BY o.order_date DESC, o.order_id DESC
			 LIMIT 20`,
			[email],
		);
		const [rentals] = await pool.query(
			`SELECT r.rental_id AS rentalId, p.product_name AS productName, r.start_date AS startDate,
			        r.end_date AS endDate, r.total_days AS totalDays, r.total_price AS totalPrice, r.status
			 FROM rentals r
			 INNER JOIN users u ON u.user_id = r.user_id
			 LEFT JOIN products p ON p.product_id = r.product_id
			 WHERE u.email = ?
			 ORDER BY r.start_date DESC, r.rental_id DESC
			 LIMIT 20`,
			[email],
		);
		sendJson(response, 200, { orders, rentals });
		return;
	}

	if (pathname === "/api/admin/login" && request.method === "POST") {
		await handleAdminLogin(request, response);
		return;
	}

	if (pathname === "/api/admin/session" && request.method === "GET") {
		const session = getAdminSession(request);
		sendJson(response, 200, { authenticated: Boolean(session), email: session ? session.email : null });
		return;
	}

	if (pathname === "/api/admin/dashboard" && request.method === "GET") {
		if (!getAdminSession(request)) {
			sendJson(response, 401, { error: "Please sign in as an administrator." });
			return;
		}

		const pool = await getReadyDatabasePool().catch(() => getDatabasePool());
		if (!pool) {
			sendJson(response, 503, {
				error: "Database is not configured. Set CAMPING_DB_HOST, CAMPING_DB_USER, and CAMPING_DB_NAME in .env.",
			});
			return;
		}

		try {
			sendJson(response, 200, await loadAdminDashboardData(pool));
		} catch (error) {
			console.error("Admin dashboard database query failed:", error);
			sendJson(response, 503, {
				error: "Could not load dashboard data. Check the MySQL connection and import camping_lk.sql.",
			});
		}
		return;
	}

	if (pathname === "/api/admin/logout" && request.method === "POST") {
		if (!isSameOrigin(request)) {
			sendJson(response, 403, { error: "Request origin was not accepted." });
			return;
		}

		const sessionToken = getCookie(request, sessionCookieName);
		if (sessionToken) {
			sessions.delete(crypto.createHash("sha256").update(sessionToken).digest("hex"));
		}

		response.writeHead(303, {
			"Cache-Control": "no-store",
			"Location": "/admin-login.html",
			"Set-Cookie": sessionCookie("", 0),
		});
		response.end();
		return;
	}

	if (pathname.startsWith("/api/")) {
		sendJson(response, 404, { error: "API endpoint not found." });
		return;
	}

	if (request.method !== "GET" && request.method !== "HEAD") {
		sendJson(response, 405, { error: "Method not allowed." }, { Allow: "GET, HEAD" });
		return;
	}

	if (pathname.toLowerCase() === "/admin-dashboard.html" && !getAdminSession(request)) {
		response.writeHead(302, { "Cache-Control": "no-store", Location: "/admin-login.html" });
		response.end();
		return;
	}

	await serveStaticFile(request, response, pathname);
}

const server = http.createServer((request, response) => {
	handleRequest(request, response).catch((error) => {
		console.error("Request failed:", error);

		if (!response.headersSent) {
			sendJson(response, error.statusCode || 500, {
				error: error.statusCode ? error.message : "The server could not complete the request.",
			});
		} else {
			response.destroy(error);
		}
	});
});

setInterval(() => {
	const now = Date.now();

	for (const [sessionKey, session] of sessions) {
		if (session.expiresAt <= now) {
			sessions.delete(sessionKey);
		}
	}
}, 5 * 60 * 1000).unref();

server.listen(PORT, "0.0.0.0", () => {
	console.log(`Camping.lk server listening on port ${PORT}`);
});
