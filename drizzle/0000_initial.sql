CREATE TABLE properties (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner TEXT, title TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL,
 kind TEXT NOT NULL, price INTEGER NOT NULL, rooms INTEGER NOT NULL, area REAL NOT NULL,
 floor TEXT NOT NULL, condition TEXT NOT NULL, amenities TEXT NOT NULL,
 description TEXT NOT NULL, phone TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('pending','published','hidden','archived')),
 views INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE favorites (user_id TEXT NOT NULL, property_id INTEGER NOT NULL REFERENCES properties(id), PRIMARY KEY(user_id, property_id));
--> statement-breakpoint
CREATE TABLE inquiries (
 id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER REFERENCES properties(id),
 user_id TEXT, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
 email TEXT NOT NULL, message TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','confirmed','closed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE app_meta (key TEXT PRIMARY KEY);
