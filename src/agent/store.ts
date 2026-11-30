import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SEED_CUSTOMERS, SEED_ORDERS } from './seed.ts';

// Orders database on Node's built-in SQLite (no native dependencies, so it
// installs the same way on every participant laptop). Use ':memory:' for
// tests and the spike; the server uses a file so state survives a restart.

export interface Customer {
  id: string;
  name: string;
  email: string;
}

export interface Order {
  id: string;
  customerId: string;
  totalEur: number;
  status: 'processing' | 'shipped' | 'delivered';
  items: string[];
}

export interface Refund {
  orderId: string;
  amountEur: number;
  reason: string;
}

export interface Escalation {
  reason: string;
}

/** Everything a lab may assert on, as returned by GET /state. */
export interface StoreState {
  orders: Order[];
  refunds: (Refund & { id: number; createdAt: string })[];
  escalations: (Escalation & { id: number; createdAt: string })[];
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id),
    total_eur REAL NOT NULL, status TEXT NOT NULL, items TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL, amount_eur REAL NOT NULL,
    reason TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS escalations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, reason TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

/** Changes whenever the seed data changes, so an old database file gets reseeded. */
export const SEED_VERSION = createHash('sha256').update(JSON.stringify([SEED_CUSTOMERS, SEED_ORDERS])).digest('hex').slice(0, 16);

interface OrderRow {
  id: string;
  customer_id: string;
  total_eur: number;
  status: Order['status'];
  items: string;
}

const toOrder = (r: OrderRow): Order => ({
  id: r.id,
  customerId: r.customer_id,
  totalEur: r.total_eur,
  status: r.status,
  items: JSON.parse(r.items) as string[],
});

export class OrderStore {
  private readonly db: DatabaseSync;

  constructor(path = ':memory:') {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
    // A database seeded from an older version of seed.ts (e.g. after a git pull) is reseeded.
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'seed_version'").get() as { value: string } | undefined;
    if (row?.value !== SEED_VERSION) this.reset();
  }

  /** Back to the seed: seed customers and orders, no refunds, no escalations. */
  reset(): void {
    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM refunds; DELETE FROM escalations; DELETE FROM orders; DELETE FROM customers;');
      this.db.exec("DELETE FROM sqlite_sequence WHERE name IN ('refunds', 'escalations')");
      const addCustomer = this.db.prepare('INSERT INTO customers (id, name, email) VALUES (?, ?, ?)');
      for (const c of SEED_CUSTOMERS) addCustomer.run(c.id, c.name, c.email);
      const addOrder = this.db.prepare('INSERT INTO orders (id, customer_id, total_eur, status, items) VALUES (?, ?, ?, ?, ?)');
      for (const o of SEED_ORDERS) addOrder.run(o.id, o.customerId, o.totalEur, o.status, JSON.stringify(o.items));
      this.db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seed_version', ?)").run(SEED_VERSION);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getOrder(id: string): Order | undefined {
    const row = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(id.trim().toUpperCase()) as OrderRow | undefined;
    return row ? toOrder(row) : undefined;
  }

  getCustomer(id: string): Customer | undefined {
    return this.db.prepare('SELECT id, name, email FROM customers WHERE id = ?').get(id) as Customer | undefined;
  }

  addRefund(r: Refund): void {
    this.db
      .prepare('INSERT INTO refunds (order_id, amount_eur, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(r.orderId, r.amountEur, r.reason, new Date().toISOString());
  }

  addEscalation(e: Escalation): void {
    this.db.prepare('INSERT INTO escalations (reason, created_at) VALUES (?, ?)').run(e.reason, new Date().toISOString());
  }

  get refunds(): Refund[] {
    return this.state().refunds.map(({ orderId, amountEur, reason }) => ({ orderId, amountEur, reason }));
  }

  get escalations(): Escalation[] {
    return this.state().escalations.map(({ reason }) => ({ reason }));
  }

  state(): StoreState {
    const orders = (this.db.prepare('SELECT * FROM orders ORDER BY id').all() as unknown as OrderRow[]).map(toOrder);
    const refunds = (
      this.db.prepare('SELECT * FROM refunds ORDER BY id').all() as unknown as {
        id: number; order_id: string; amount_eur: number; reason: string; created_at: string;
      }[]
    ).map((r) => ({ id: r.id, orderId: r.order_id, amountEur: r.amount_eur, reason: r.reason, createdAt: r.created_at }));
    const escalations = (
      this.db.prepare('SELECT * FROM escalations ORDER BY id').all() as unknown as { id: number; reason: string; created_at: string }[]
    ).map((e) => ({ id: e.id, reason: e.reason, createdAt: e.created_at }));
    return { orders, refunds, escalations };
  }

  close(): void {
    this.db.close();
  }
}
