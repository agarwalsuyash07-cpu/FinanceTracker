import { assertEquals } from "@std/assert";
import { parseEmail } from "../parse.ts";
import { toPaise } from "../parsers/util.ts";
import { expected, FIXTURES, loadFixture } from "./fixtures.ts";

// *_live.txt = real Apps Script getPlainBody() payloads; they share expected.json with their base fixture.
const LIVE = ["t3_cc_spend_live.txt", "balance_live.txt"];

for (const name of [...FIXTURES, ...LIVE]) {
  Deno.test(`parses ${name} to expected.json`, () => {
    const f = loadFixture(name);
    const got = parseEmail(f.body, f.received_at) as Record<string, unknown>;
    const exp = expected[name.replace("_live", "")];
    assertEquals(got?.template, exp.template);
    for (const key of ["direction", "account_type", "last4", "amount_paise", "payee", "vpa_masked", "txn_date", "upi_ref", "merchant", "mandate_id"]) {
      if (key in exp) assertEquals(got[key], exp[key], key);
    }
    if ("occurred_at" in exp) {
      assertEquals(new Date(got.occurred_at as string).toISOString(), new Date(exp.occurred_at as string).toISOString());
    }
  });
}

Deno.test("parses bodies with | table noise and reflowed whitespace", () => {
  for (const name of FIXTURES) {
    const f = loadFixture(name);
    const noisy = f.body.replace(/\n/g, " |  | \r\n\t").replace(/ /g, "  ");
    assertEquals(parseEmail(noisy, f.received_at), parseEmail(f.body, f.received_at), name);
  }
});

Deno.test("unknown template returns null", () => {
  assertEquals(parseEmail("Dear Customer, your statement is ready.", "2026-11-30T00:00:00Z"), null);
});

Deno.test("toPaise uses integer math and handles commas", () => {
  assertEquals(toPaise("2,399.00"), 239900);
  assertEquals(toPaise("20"), 2000);
  assertEquals(toPaise("20.5"), 2050);
  assertEquals(toPaise("1,00,000.99"), 10000099);
  assertEquals(toPaise("0.07"), 7);
});
