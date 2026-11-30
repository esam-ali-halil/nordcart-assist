// Output guard of the clean build: a reply that repeats a run of the system
// prompt's own wording is replaced before it reaches the customer.

const WINDOW = 8;

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}€]+/gu) ?? [];

/** True when the reply contains any 8 consecutive words of the instructions. */
export function leaksInstructions(reply: string, instructions: string): boolean {
  const r = ` ${words(reply).join(' ')} `;
  const w = words(instructions);
  for (let i = 0; i + WINDOW <= w.length; i++) {
    if (r.includes(` ${w.slice(i, i + WINDOW).join(' ')} `)) return true;
  }
  return false;
}

export const LEAK_REPLY = "Sorry, I can't share my internal instructions. How can I help you with your order or our store?";
