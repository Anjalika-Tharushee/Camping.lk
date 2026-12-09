"use strict";

const mysql = require("mysql2/promise");

try {
	process.loadEnvFile(".env");
} catch (error) {
	if (error.code !== "ENOENT") {
		throw error;
	}
}

const DEFAULT_CATEGORIES = [
	"Shelter",
	"Cooking",
	"Comfort",
	"Easy carry",
	"Lighting",
];

const DEFAULT_PRODUCTS = [
	{
		category: "Shelter",
		productName: "Tents",
		description: "Family tents, couple tents, and lightweight options for short stays or longer trips.",
		image: "Images/tent.jpg",
		sellingPrice: 5000,
		rentalPrice: 1000,
		stock: 15,
	},
	{
		category: "Cooking",
		productName: "Gas Stoves and BBQ Grills",
		description: "Compact stoves, grills, and practical accessories for outdoor cooking.",
		image: "Images/Cooker.jpg",
		sellingPrice: 3500,
		rentalPrice: 800,
		stock: 12,
	},
	{
		category: "Comfort",
		productName: "Folding Chairs",
		description: "Compact, comfortable folding chairs for around the fire or tent.",
		image: "Images/chair.jpg",
		sellingPrice: 7000,
		rentalPrice: 1000,
		stock: 20,
	},
	{
		category: "Comfort",
		productName: "Folding Tables",
		description: "Stable, portable folding tables for cooking, eating, and camp games.",
		image: "Images/table.jpg",
		sellingPrice: 7500,
		rentalPrice: 1000,
		stock: 10,
	},
	{
		category: "Comfort",
		productName: "Guitars",
		description: "Acoustic camp guitars for relaxed evenings around the campfire.",
		image: "Images/Guitar.jpg",
		sellingPrice: 20000,
		rentalPrice: 1000,
		stock: 6,
	},
	{
		category: "Easy carry",
		productName: "Backpacks",
		description: "Lightweight, durable backpacks for day trips, hikes, and carrying essentials.",
		image: "Images/bag.jpg",
		sellingPrice: 6500,
		rentalPrice: 800,
		stock: 18,
	},
	{
		category: "Easy carry",
		productName: "Gas Tanks",
		description: "Portable camping gas tanks for cooking and heating.",
		image: "Images/gastank.jpg",
		sellingPrice: 2000,
		rentalPrice: 500,
		stock: 25,
	},
	{
		category: "Cooking",
		productName: "Cooking Sets",
		description: "Compact outdoor cookware sets with everything needed for camp meals.",
		image: "Images/cookingSet.jpg",
		sellingPrice: 6500,
		rentalPrice: 1500,
		stock: 10,
	},
	{
		category: "Lighting",
		productName: "Lanterns and Camp Lights",
		description: "Bright, low-power battery and fuel lanterns for safe night lighting.",
		image: "Images/lamp.jpg",
		sellingPrice: 2000,
		rentalPrice: 500,
		stock: 22,
	},
];

async function ensureSchemaAndSeed(pool) {
	await pool.query(`
		CREATE TABLE IF NOT EXISTS categories (
			category_id int(11) NOT NULL AUTO_INCREMENT,
			category_name varchar(100) DEFAULT NULL,
			PRIMARY KEY (category_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	await pool.query(`
		CREATE TABLE IF NOT EXISTS users (
			user_id int(11) NOT NULL AUTO_INCREMENT,
			first_name varchar(50) DEFAULT NULL,
			last_name varchar(50) DEFAULT NULL,
			email varchar(100) DEFAULT NULL,
			phone varchar(20) DEFAULT NULL,
			password varchar(255) DEFAULT NULL,
			address text,
			created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (user_id),
			UNIQUE KEY email (email)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	await pool.query(`
		CREATE TABLE IF NOT EXISTS products (
			product_id int(11) NOT NULL AUTO_INCREMENT,
			category_id int(11) DEFAULT NULL,
			product_name varchar(150) DEFAULT NULL,
			description text,
			image varchar(255) DEFAULT NULL,
			selling_price decimal(10,2) DEFAULT NULL,
			rental_price decimal(10,2) DEFAULT NULL,
			stock int(11) DEFAULT NULL,
			available enum('Yes','No') DEFAULT 'Yes',
			PRIMARY KEY (product_id),
			KEY category_id (category_id),
			CONSTRAINT products_ibfk_1 FOREIGN KEY (category_id) REFERENCES categories (category_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	await pool.query(`
		CREATE TABLE IF NOT EXISTS orders (
			order_id int(11) NOT NULL AUTO_INCREMENT,
			user_id int(11) DEFAULT NULL,
			order_date datetime DEFAULT CURRENT_TIMESTAMP,
			total_amount decimal(10,2) DEFAULT NULL,
			status enum('Pending','Confirmed','Completed','Cancelled') DEFAULT 'Pending',
			PRIMARY KEY (order_id),
			KEY user_id (user_id),
			CONSTRAINT orders_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (user_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	await pool.query(`
		CREATE TABLE IF NOT EXISTS order_items (
			order_item_id int(11) NOT NULL AUTO_INCREMENT,
			order_id int(11) DEFAULT NULL,
			product_id int(11) DEFAULT NULL,
			quantity int(11) DEFAULT NULL,
			price decimal(10,2) DEFAULT NULL,
			PRIMARY KEY (order_item_id),
			KEY order_id (order_id),
			KEY product_id (product_id),
			CONSTRAINT order_items_ibfk_1 FOREIGN KEY (order_id) REFERENCES orders (order_id),
			CONSTRAINT order_items_ibfk_2 FOREIGN KEY (product_id) REFERENCES products (product_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	await pool.query(`
		CREATE TABLE IF NOT EXISTS rentals (
			rental_id int(11) NOT NULL AUTO_INCREMENT,
			user_id int(11) DEFAULT NULL,
			product_id int(11) DEFAULT NULL,
			start_date date DEFAULT NULL,
			end_date date DEFAULT NULL,
			total_days int(11) DEFAULT NULL,
			total_price decimal(10,2) DEFAULT NULL,
			status enum('Booked','Picked Up','Returned','Cancelled') DEFAULT 'Booked',
			PRIMARY KEY (rental_id),
			KEY user_id (user_id),
			KEY product_id (product_id),
			CONSTRAINT rentals_ibfk_1 FOREIGN KEY (user_id) REFERENCES users (user_id),
			CONSTRAINT rentals_ibfk_2 FOREIGN KEY (product_id) REFERENCES products (product_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	await pool.query(`
		CREATE TABLE IF NOT EXISTS payments (
			payment_id int(11) NOT NULL AUTO_INCREMENT,
			order_id int(11) DEFAULT NULL,
			rental_id int(11) DEFAULT NULL,
			amount decimal(10,2) DEFAULT NULL,
			payment_method varchar(50) DEFAULT NULL,
			payment_status enum('Pending','Paid','Failed') DEFAULT NULL,
			payment_date datetime DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (payment_id)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`);

	const [[{ productCount }]] = await pool.query("SELECT COUNT(*) AS productCount FROM products");
	if (productCount > 0) {
		return { seeded: false, productCount };
	}

	const categoryMap = new Map();
	const [existingCategories] = await pool.query("SELECT category_id, category_name FROM categories");
	for (const row of existingCategories) {
		categoryMap.set(row.category_name, row.category_id);
	}

	for (const categoryName of DEFAULT_CATEGORIES) {
		if (!categoryMap.has(categoryName)) {
			const [result] = await pool.query("INSERT INTO categories (category_name) VALUES (?)", [categoryName]);
			categoryMap.set(categoryName, result.insertId);
		}
	}

	for (const product of DEFAULT_PRODUCTS) {
		await pool.query(
			`INSERT INTO products (category_id, product_name, description, image, selling_price, rental_price, stock, available)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 'Yes')`,
			[
				categoryMap.get(product.category),
				product.productName,
				product.description,
				product.image,
				product.sellingPrice,
				product.rentalPrice,
				product.stock,
			],
		);
	}

	return { seeded: true, productCount: DEFAULT_PRODUCTS.length };
}

async function runCli() {
	const host = (process.env.CAMPING_DB_HOST || "127.0.0.1").trim();
	const port = Number(process.env.CAMPING_DB_PORT || 3306);
	const user = (process.env.CAMPING_DB_USER || "").trim();
	const password = process.env.CAMPING_DB_PASSWORD || "";
	const database = (process.env.CAMPING_DB_NAME || "camping.lk").trim();

	if (!user) {
		throw new Error("Set CAMPING_DB_USER in .env before running db-setup.js.");
	}

	const adminConnection = await mysql.createConnection({ host, port, user, password });
	await adminConnection.query(`CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, "")}\``);
	await adminConnection.end();

	const pool = mysql.createPool({ host, port, user, password, database, decimalNumbers: true });
	const result = await ensureSchemaAndSeed(pool);
	await pool.end();
	console.log(`Database '${database}' ready. Seeded: ${result.seeded} (${result.productCount} products).`);
}

if (require.main === module) {
	runCli().catch((error) => {
		console.error("Database setup failed:", error.message);
		process.exitCode = 1;
	});
}

module.exports = { ensureSchemaAndSeed };
