// Loads fixture files: header lines, `---`, then body.
const dir = new URL("../fixtures/", import.meta.url);

export type Fixture = { gmail_id: string; received_at: string; subject: string; body: string };

export function loadFixture(name: string): Fixture {
  const raw = Deno.readTextFileSync(new URL(name, dir)).replace(/\r\n/g, "\n");
  const split = raw.indexOf("\n---\n");
  const head = Object.fromEntries(
    raw.slice(0, split).split("\n").map((l) => {
      const i = l.indexOf(":");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );
  return { gmail_id: head.gmail_id, received_at: head.received_at, subject: head.subject, body: raw.slice(split + 5) };
}

export const expected: Record<string, Record<string, unknown>> = JSON.parse(
  Deno.readTextFileSync(new URL("expected.json", dir)),
);

export const FIXTURES = ["t1_upi_debit.txt", "t2_upi_credit.txt", "t3_cc_spend.txt", "t4_emandate.txt"];
