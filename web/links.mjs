export function createInvoiceLink(page, contract, id, local) {
  const url = new URL(page);
  url.search = new URLSearchParams({ contract, invoice: String(id) });
  if (local) url.searchParams.set("demo", local.instanceId);
  url.hash = "";
  return url.href;
}

export function invoiceFromLink(url, local) {
  const params = url.searchParams;
  const contract = params.get("contract");
  const invoice = params.get("invoice");
  const demo = params.get("demo");
  if (local && (params.has("contract") || params.has("invoice") || params.has("demo"))) {
    if (demo !== local.instanceId || contract?.toLowerCase() !== local.deployment.toLowerCase()) {
      throw new Error("This payment link is not for the current local demo. Ask for a new link.");
    }
  }
  if (!local && params.has("demo")) throw new Error("This payment link belongs to a local demo.");
  if (params.has("invoice") && (!contract || !invoice)) {
    throw new Error("A payment link needs a contract address and an invoice ID.");
  }
  return { contract, invoice };
}
