const sqlite3 = require('sqlite3').verbose()
const path = require('path')
const dbPath = path.join(__dirname, '..', 'cyberstore.db')
const db = new sqlite3.Database(dbPath)
db.serialize(() => {
  db.run('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT, created_at TEXT)')
  db.run('CREATE TABLE IF NOT EXISTS admins (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, password TEXT)')
  db.run('CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_email TEXT, product TEXT, price REAL, method TEXT, status TEXT, created_at TEXT)')
  db.run('CREATE TABLE IF NOT EXISTS product_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, user_email TEXT, product TEXT, key_value TEXT UNIQUE, created_at TEXT, FOREIGN KEY(order_id) REFERENCES orders(id))')
})
module.exports = db