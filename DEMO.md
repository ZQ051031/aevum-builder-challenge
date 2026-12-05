# Aevum Pay demo

Use this rehearsal to show how a merchant sends a fixed tUSD8 invoice and how the payer can verify settlement. The Docker demo uses a fresh local Anvil chain, mock tUSD8 and two preconfigured roles.

## Start a clean demo

Prerequisites are Git, Docker and the Docker Compose plugin. Port 8080 must be free.

```sh
git clone https://github.com/ZQ051031/aevum-builder-challenge.git
cd aevum-builder-challenge
docker compose down
docker compose up --build --detach
docker compose logs --follow aevum-pay
```

Wait for these two lines. Press Ctrl+C to exit the log viewer and leave the container running.

```text
PASS: invoice #1 settled 1.25 tUSD8 and consumed the exact allowance.
Aevum Pay local simulation at http://localhost:8080
```

The preceding lines give chain ID **31337**, the mock token and invoice contract addresses, and the startup **Create**, **Approve**, and **Pay** transaction hashes. Hashes can vary between runs. If Docker Hub responds with HTTP 429, retry using `NODE_IMAGE=mirror.gcr.io/library/node:22-bookworm-slim docker compose up --build --detach`.

## Show the merchant and payer flow

1. Open [the demo](http://localhost:8080/). Confirm the header says **Local Anvil · Simulation** and the **Merchant** role is selected. Look up invoice ID `1`. Expect **Paid** and **1.25 tUSD8** from the startup check.
2. Keep the prefilled merchant payee, enter `12.345678` for the amount, keep **30 minutes**, and use memo `Demo order A-1042`. Click **Create invoice**. Expect **Invoice #2**, **Open**, the entered amount and memo, and a **Create** transaction hash.
3. Click **Copy link** and paste it into a new tab. Expect the same invoice, payee, amount, memo and expiry. Select **Payer** in the new tab and click **Approve exact amount**. Expect active allowance **12.345678 tUSD8**, an **Approve** hash, and the **Pay invoice** action.
4. Click **Pay invoice**. Expect **Paid**, a payer address ending in `1002`, a **Pay** transaction hash, and the active allowance to disappear. Reopen or look up invoice `2` to confirm the result from the chain.

## Show cancellation and revocation

1. In the merchant tab, create invoice **#3** for `2.5` tUSD8, with memo `Cancel demo order`. Look up `3` in the payer tab and approve the exact amount.
2. In the merchant tab, click **Cancel invoice**. In the payer tab, click **Pay invoice** while the tab still shows **Open**. Expect the error **Invoice is cancelled**, the status to refresh to **Cancelled**, and the payment controls to disappear without a payment hash.
3. In the payer tab, click **Revoke allowance**. Expect a revoke hash and the remaining **2.5 tUSD8** allowance to disappear.

To show restart behavior, keep a copy of a local payment link, run `docker compose restart aevum-pay` and wait for the startup success lines again. Opening the previous link should display **This payment link is not for the current local demo**. Each restart discards the invoices and allowances from the previous chain.

## Record the submission demo

Rehearse locally with the steps above. For submission evidence, use the separate [Aevum testnet instructions](README.md#deploy-and-verify-with-your-testnet-only-key) and complete the same checkout on chain **44005**. Show the verified contract, the invoice changing from **Open** to **Paid**, and the create, approve and pay transactions in the Aevum explorer. Keep keys and wallet recovery information off-screen. See the [submission checklist](README.md#dorahacks-submission) for the links to collect.

Stop the local demo with `docker compose down`.
