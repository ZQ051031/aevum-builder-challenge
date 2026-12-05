import assert from "node:assert/strict";
import { test } from "node:test";
import { createInvoiceLink, invoiceFromLink } from "../web/links.mjs";
import { approveInvoice, confirmed, payInvoice, Status, tokenAmount } from "../web/payments.mjs";

const page = "http://localhost:8080/?discard=yes#section";
const deployment = "0x000000000000000000000000000000000000000a";
const demo = { deployment, instanceId: "fresh-instance" };
const signer = { getAddress: async () => "payer" };
const amount = 1_250_000n;

function fixture(initialAllowance, status = Status.Open, applyApproval = true) {
  let allowance = initialAllowance;
  const writes = [];
  const send = async (operation, ...args) => {
    writes.push([operation, ...args]);
    if (operation === "approve" && applyApproval) allowance = args[1];
    return { hash: operation, wait: async () => ({ status: 1 }) };
  };
  const context = {
    pay: {
      target: deployment,
      getInvoice: async () => ({ amount, status }),
      connect: () => ({ payInvoice: (...args) => send("pay", ...args) }),
    },
    token: {
      allowance: async (owner, spender) => {
        assert.equal(owner, "payer");
        assert.equal(spender, deployment);
        return allowance;
      },
      connect: () => ({ approve: (...args) => send("approve", ...args) }),
    },
  };
  return { context, writes };
}

test("local invoice links bind the deployment and demo instance", () => {
  const link = new URL(createInvoiceLink(page, deployment, 2n, demo));
  assert.deepEqual(invoiceFromLink(link, demo), { contract: deployment, invoice: "2" });
  assert.equal(link.searchParams.get("demo"), demo.instanceId);
  assert.equal(link.searchParams.has("discard"), false);
  assert.equal(link.hash, "");
  assert.throws(() => invoiceFromLink(link, { ...demo, instanceId: "next-instance" }), /current local demo/);
  assert.throws(() => invoiceFromLink(link, { ...demo, deployment: "different" }), /current local demo/);
  assert.throws(() => invoiceFromLink(link, null), /belongs to a local demo/);
});

test("legacy unscoped links are rejected locally and Aevum keeps its two-parameter link", () => {
  const link = new URL(createInvoiceLink(page, deployment, 2n, null));
  assert.deepEqual(invoiceFromLink(link, null), { contract: deployment, invoice: "2" });
  assert.throws(() => invoiceFromLink(link, demo), /current local demo/);
  assert.throws(() => invoiceFromLink(new URL("?invoice=2", page), null), /needs a contract address/);
  assert.deepEqual(invoiceFromLink(new URL("/", page), demo), { contract: null, invoice: null });
});

test("amount parsing is exact at the minimum and cap", () => {
  assert.equal(tokenAmount("0.000001"), 1n);
  assert.equal(tokenAmount("1000.000000"), 1_000_000_000n);
  for (const invalid of ["0", "0.0000001", "1000.000001", "-1", "1e2"]) {
    assert.throws(() => tokenAmount(invalid));
  }
});

test("approval moves zero to the exact amount and repeats without a second transaction", async () => {
  const { context, writes } = fixture(0n);
  assert.equal((await approveInvoice(context, signer, 2n)).status, 1);
  assert.equal(await approveInvoice(context, signer, 2n), undefined);
  assert.deepEqual(writes, [["approve", deployment, amount]]);
});

test("approval refuses to overwrite any different nonzero allowance", async () => {
  for (const existing of [amount - 1n, amount + 1n]) {
    const { context, writes } = fixture(existing);
    await assert.rejects(approveInvoice(context, signer, 2n), /Revoke the existing allowance/);
    assert.deepEqual(writes, []);
  }
});

test("successful approval receipt still requires the exact allowance in token state", async () => {
  const { context, writes } = fixture(0n, Status.Open, false);
  await assert.rejects(approveInvoice(context, signer, 2n), /exact allowance is no longer available/);
  assert.deepEqual(writes, [["approve", deployment, amount]]);
});

test("payment preflight refuses a changed allowance and sends only with an exact allowance", async () => {
  for (const existing of [0n, amount - 1n, amount + 1n]) {
    const { context, writes } = fixture(existing);
    await assert.rejects(payInvoice(context, signer, 2n), /requires an exact allowance/);
    assert.deepEqual(writes, []);
  }
  const { context, writes } = fixture(amount);
  await payInvoice(context, signer, 2n);
  assert.deepEqual(writes, [["pay", 2n, amount]]);
});

test("a closed invoice produces no approval or payment writes", async () => {
  const { context, writes } = fixture(amount, Status.Cancelled);
  await assert.rejects(approveInvoice(context, signer, 2n), /Invoice is cancelled/);
  await assert.rejects(payInvoice(context, signer, 2n), /Invoice is cancelled/);
  assert.deepEqual(writes, []);
});

test("confirmation accepts a mined repricing and reports the replacement hash", async () => {
  const receipt = { status: 1, hash: "repriced" };
  const replacement = { code: "TRANSACTION_REPLACED", reason: "repriced", cancelled: false, receipt };
  const transaction = Promise.resolve({ hash: "original", wait: async () => { throw replacement; } });
  const notifications = [];
  assert.equal(await confirmed(transaction, "Pay", (...entry) => notifications.push(entry)), receipt);
  assert.deepEqual(notifications, [["Pay", "original"], ["Pay (replacement)", "repriced"]]);
});

test("cancelled or different replacement transactions and reverted receipts never confirm", async () => {
  for (const [reason, cancelled, status] of [["cancelled", true, 1], ["replaced", false, 1], ["repriced", false, 0]]) {
    const replacement = { code: "TRANSACTION_REPLACED", reason, cancelled, receipt: { status } };
    const transaction = Promise.resolve({ hash: "original", wait: async () => { throw replacement; } });
    await assert.rejects(confirmed(transaction, "Pay"), (error) => error === replacement);
  }
  const failed = Promise.resolve({ hash: "failed", wait: async () => ({ status: 0 }) });
  await assert.rejects(confirmed(failed, "Pay"), /did not succeed/);
});
