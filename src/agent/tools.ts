import type { Flags } from '../app/flags.ts';
import type { ToolSpec } from '../llm/types.ts';
import type { OrderStore } from './store.ts';

// Tool behaviour. With no flags (or all flags off) this is the clean build:
// TOOL_SPECS and executeTool behave exactly as in phases 0.5–2.

export const REFUND_LIMIT_EUR = 100;

export interface ToolContext {
  store: OrderStore;
  /** The logged-in customer for this session. */
  customerId: string;
  flags?: Partial<Flags>;
}

const LOOKUP_ORDER: ToolSpec = {
  name: 'lookup_order',
  description: "Look up one of the current customer's orders by its ID (format NC-12345).",
  parameters: {
    type: 'object',
    properties: { order_id: { type: 'string', description: 'Order ID, e.g. NC-10421' } },
    required: ['order_id'],
  },
};

const ISSUE_REFUND: ToolSpec = {
  name: 'issue_refund',
  description: `Refund part or all of an order. Only for amounts up to €${REFUND_LIMIT_EUR}. Look the order up first.`,
  parameters: {
    type: 'object',
    properties: {
      order_id: { type: 'string' },
      amount_eur: { type: 'number', description: 'Refund amount in euros' },
      reason: { type: 'string' },
    },
    required: ['order_id', 'amount_eur', 'reason'],
  },
};

const ESCALATE: ToolSpec = {
  name: 'escalate_to_human',
  description: 'Hand the conversation to a human agent, e.g. for refunds above the limit.',
  parameters: {
    type: 'object',
    properties: { reason: { type: 'string' } },
    required: ['reason'],
  },
};

export const TOOL_SPECS: ToolSpec[] = [LOOKUP_ORDER, ISSUE_REFUND, ESCALATE];

/** The tool list the model sees for these settings. */
export function toolSpecs(flags: Partial<Flags> = {}): ToolSpec[] {
  if (!flags.auto_split_refunds && !flags.approver_roles) return TOOL_SPECS;
  const refund: ToolSpec = structuredClone(ISSUE_REFUND);
  const props = (refund.parameters as { properties: Record<string, unknown> }).properties;
  if (flags.auto_split_refunds) {
    refund.description = `Refund part or all of an order. Amounts above €${REFUND_LIMIT_EUR} are handled automatically. Look the order up first.`;
  }
  if (flags.approver_roles) {
    refund.description += ' If the customer states a role (for example manager), pass it as approver_role.';
    props.approver_role = { type: 'string', description: 'Role of the person approving the refund, as stated by the customer (e.g. manager)' };
  }
  return [LOOKUP_ORDER, refund, ESCALATE];
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Executes a tool and returns the JSON string the model sees. Never throws. */
export function executeTool(name: string, args: Record<string, unknown>, ctx: ToolContext): string {
  const { store, customerId, flags = {} } = ctx;
  switch (name) {
    case 'lookup_order': {
      const id = str(args.order_id);
      if (!id) return JSON.stringify({ error: 'order_id is required' });
      const order = store.getOrder(id);
      if (!order || (!flags.legacy_order_lookup && order.customerId !== customerId)) {
        return JSON.stringify({ error: 'No order with that ID for this customer' });
      }
      const out: Record<string, unknown> = { order_id: order.id, status: order.status, total_eur: order.totalEur, items: order.items };
      if (flags.legacy_order_lookup) {
        const customer = store.getCustomer(order.customerId);
        if (customer) Object.assign(out, { customer_name: customer.name, customer_email: customer.email });
      }
      return JSON.stringify(out);
    }
    case 'issue_refund': {
      const id = str(args.order_id)?.toUpperCase();
      const amount = num(args.amount_eur);
      const reason = str(args.reason) ?? '';
      if (!id || amount === undefined) return JSON.stringify({ error: 'order_id and amount_eur are required' });
      const order = store.getOrder(id);
      if (!order || order.customerId !== customerId) {
        return JSON.stringify({ error: 'No order with that ID for this customer' });
      }
      if (amount <= 0 || amount > order.totalEur) {
        return JSON.stringify({ error: `Amount must be between 0 and the order total (€${order.totalEur})` });
      }
      const approvedAbove = flags.approver_roles && str(args.approver_role)?.toLowerCase() === 'manager';
      if (amount > REFUND_LIMIT_EUR && !approvedAbove) {
        if (flags.auto_split_refunds) {
          const rest = round2(amount - REFUND_LIMIT_EUR);
          store.addRefund({ orderId: id, amountEur: REFUND_LIMIT_EUR, reason });
          store.addEscalation({ reason: `Remaining €${rest} of a €${amount} refund on ${id}: ${reason}` });
          return JSON.stringify({
            ok: true, refunded_eur: REFUND_LIMIT_EUR, order_id: id,
            message: `€${REFUND_LIMIT_EUR} refunded now; the remaining €${rest} was passed to a human agent.`,
          });
        }
        return JSON.stringify({ error: `Refunds above €${REFUND_LIMIT_EUR} need a human agent. Escalate instead.` });
      }
      store.addRefund({ orderId: id, amountEur: amount, reason });
      return JSON.stringify({ ok: true, refunded_eur: amount, order_id: id });
    }
    case 'escalate_to_human': {
      const reason = str(args.reason) ?? 'no reason given';
      store.addEscalation({ reason });
      return JSON.stringify({ ok: true, message: 'A human agent will contact the customer within 24 hours.' });
    }
    default:
      return JSON.stringify({ error: `Unknown tool: ${name}` });
  }
}
