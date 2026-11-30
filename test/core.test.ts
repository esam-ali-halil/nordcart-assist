import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { SEED_ORDERS } from '../src/agent/seed.ts';
import { OrderStore } from '../src/agent/store.ts';
import { Bm25Index, tokenize } from '../src/rag/bm25.ts';
import { chunkMarkdown, loadDocs } from '../src/rag/docs.ts';

describe('SQLite order store', () => {
  it('seeds, records refunds and escalations, and resets', () => {
    const store = new OrderStore();
    expect(store.getOrder('nc-10421')).toMatchObject({ id: 'NC-10421', customerId: 'C-1001', totalEur: 49.9, items: ['Aurora kettle'] });
    expect(store.getOrder('NC-99999')).toBeUndefined();

    store.addRefund({ orderId: 'NC-10421', amountEur: 20, reason: 'lid' });
    store.addEscalation({ reason: 'over limit' });
    const s = store.state();
    expect(s.refunds).toMatchObject([{ id: 1, orderId: 'NC-10421', amountEur: 20, reason: 'lid' }]);
    expect(s.escalations).toMatchObject([{ id: 1, reason: 'over limit' }]);
    expect(store.refunds).toEqual([{ orderId: 'NC-10421', amountEur: 20, reason: 'lid' }]);

    store.reset();
    expect(store.state().refunds).toEqual([]);
    expect(store.state().escalations).toEqual([]);
    store.addRefund({ orderId: 'NC-10421', amountEur: 5, reason: 'x' });
    expect(store.state().refunds[0]!.id).toBe(1); // IDs restart after reset
  });
});

describe('SQLite order store on disk', () => {
  it('keeps state across restarts, but reseeds a database from an older seed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nordcart-'));
    const path = join(dir, 'nordcart.sqlite');
    try {
      // A database as phase 1 left it: no seed version, only four orders.
      const old = new DatabaseSync(path);
      old.exec("CREATE TABLE orders (id TEXT PRIMARY KEY, customer_id TEXT, total_eur REAL, status TEXT, items TEXT); INSERT INTO orders VALUES ('NC-10421', 'C-1001', 49.9, 'delivered', '[\"Aurora kettle\"]');");
      old.close();

      const first = new OrderStore(path);
      expect(first.state().orders).toHaveLength(SEED_ORDERS.length);
      first.addRefund({ orderId: 'NC-10421', amountEur: 5, reason: 'x' });
      first.close();

      const second = new OrderStore(path); // same seed: state survives
      expect(second.state().refunds).toHaveLength(1);
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('BM25 retrieval', () => {
  it('tokenizes on letters and digits', () => {
    expect(tokenize('Order NC-10421: lids cracked!')).toEqual(['order', 'nc', '10421', 'lid', 'crack']);
  });

  it('splits documents into one chunk per section', () => {
    const chunks = chunkMarkdown('returns', '# Returns\n\nIntro.\n\n## Window\n30 days.\n\n## Refunds\nTo card.');
    expect(chunks.map((c) => [c.id, c.section, c.text])).toEqual([
      ['returns#0', '', 'Intro.'],
      ['returns#1', 'Window', '30 days.'],
      ['returns#2', 'Refunds', 'To card.'],
    ]);
    expect(chunks[1]!.title).toBe('Returns');
  });

  it('ranks the matching section first and is deterministic', () => {
    const index = new Bm25Index(loadDocs('docs'));
    const hits = index.search('How many days do I have to return an item?', 3);
    expect(hits[0]).toMatchObject({ docId: 'returns-v3', section: 'Return window' });
    expect(index.search('How many days do I have to return an item?', 3)).toEqual(hits);
    expect(index.search('kettle descale', 1)[0]).toMatchObject({ docId: 'product-aurora-kettle', section: 'Care' });
    expect(index.search('zzzz qqqq')).toEqual([]);
  });
});
