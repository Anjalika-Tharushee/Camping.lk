# Camping.lk
Discover top-quality camping equipment for rent, enjoy hassle-free bookings, affordable prices, and make every outdoor adventure safe, fun, and memorable

## Admin pages

The admin portal uses the Node.js server for sign-in and protects `admin-dashboard.html`. Admin registration is intentionally restricted: the initial admin account is configured by the site owner, not created through public self-registration. After sign-in, the dashboard reads orders, rentals, payments, products, and customers from MySQL/MariaDB and shows the latest 100 records in each section.

1. Install Node.js 22.12 or newer.
2. Import `camping_lk.sql` into your MySQL/MariaDB database. The dump defines the schema but contains no customer or order records.
3. Set `CAMPING_ADMIN_EMAIL`, a unique `CAMPING_ADMIN_PASSWORD` of at least 16 characters, and the `CAMPING_DB_*` connection settings in `.env`.
4. Give the dashboard database user read-only (`SELECT`) access to the required tables, then run `npm start` and open `http://localhost:3000/admin-login.html`.

The `.env` file is ignored by Git. Never commit it or put credentials in browser JavaScript. Production hosting must provide the same environment variables, set `NODE_ENV=production`, and use HTTPS; sessions are held in memory and expire after eight hours or when the server restarts. If database settings are missing or the database is unreachable, the dashboard shows a clear connection error instead of sample figures.

## Visitor sign-in

`login.html` is the welcome page shown before the home page. Its demo sign-in accepts any valid email and non-empty password, and its registration form checks the required fields and matching passwords. Both continue into the site for the current browser tab, but registration details are not saved and this is not account authentication; connect a secure server-side sign-in before using real accounts.
