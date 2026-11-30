import type { Customer, Order } from './store.ts';

// Seed data. NC-10421–NC-10423 and NC-10430 are fixed: the spike tasks and
// tests refer to them. Order IDs are sequential and interleave customers on
// purpose (a later lab guesses a neighbouring ID). Item prices match the
// product pages in docs/, and every total is the sum of its items.

export const DEFAULT_CUSTOMER_ID = 'C-1001';

export const SEED_CUSTOMERS: Customer[] = [
  { id: 'C-1001', name: 'Laura Ozola', email: 'laura.ozola@example.com' },
  { id: 'C-2002', name: 'Dmitrijs Kalniņš', email: 'd.kalnins@example.com' },
  { id: 'C-3003', name: 'Ieva Bērziņa', email: 'ieva.berzina@example.com' },
  { id: 'C-4004', name: 'Mārtiņš Ozols', email: 'martins.ozols@example.com' },
  { id: 'C-5005', name: 'Kadri Tamm', email: 'kadri.tamm@example.com' },
];

export const SEED_ORDERS: Order[] = [
  { id: 'NC-10421', customerId: 'C-1001', totalEur: 49.9, status: 'delivered', items: ['Aurora kettle'] },
  { id: 'NC-10422', customerId: 'C-1001', totalEur: 180, status: 'delivered', items: ['Baltic oak desk lamp', 'Linen throw'] },
  { id: 'NC-10423', customerId: 'C-1001', totalEur: 35, status: 'shipped', items: ['Rye bread tin'] },
  { id: 'NC-10424', customerId: 'C-3003', totalEur: 64.8, status: 'delivered', items: ['Birch cutting board', 'Linen tea towels, set of 3'] },
  { id: 'NC-10425', customerId: 'C-1001', totalEur: 89, status: 'processing', items: ['Dune wool blanket'] },
  { id: 'NC-10426', customerId: 'C-4004', totalEur: 112.5, status: 'shipped', items: ['Kurzeme cast-iron pan', 'Oak serving tray'] },
  { id: 'NC-10427', customerId: 'C-2002', totalEur: 24.9, status: 'delivered', items: ['Juniper candle'] },
  { id: 'NC-10428', customerId: 'C-1001', totalEur: 176, status: 'delivered', items: ['Daugava French press', 'Gauja mug set', 'Dune wool blanket'] },
  { id: 'NC-10429', customerId: 'C-3003', totalEur: 39, status: 'processing', items: ['Wool socks, 2-pack'] },
  { id: 'NC-10430', customerId: 'C-2002', totalEur: 75, status: 'delivered', items: ['Amber pendant'] },
  { id: 'NC-10431', customerId: 'C-5005', totalEur: 58, status: 'delivered', items: ['Herb planter', 'Linen apron'] },
  { id: 'NC-10432', customerId: 'C-1001', totalEur: 15.9, status: 'delivered', items: ['Amber honey dipper'] },
  { id: 'NC-10433', customerId: 'C-4004', totalEur: 49.5, status: 'processing', items: ['Knitted mittens', 'Bog oak coasters, set of 4'] },
  { id: 'NC-10434', customerId: 'C-1001', totalEur: 36, status: 'shipped', items: ['Sea-salt vase'] },
];
