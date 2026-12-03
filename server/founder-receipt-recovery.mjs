// Offline, opt-in recovery primitive. No HTTP route, credentials, or write
// callback is installed here. Callers must supply identity from a trusted
// founder session and product/repository context resolved on the server.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const lifetimeMs = 7 * 24 * 60 * 60 * 1000;
const pageSize = 100;
const unknown = () => ({ state: "unknown", executionVerified: false });
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const encode = (value) => Buffer.from(value).toString("base64url");

function binding(value) {
  if (!value || !positive(value.founderId) || !positive(value.issuerId) || !positive(value.repositoryId) ||
      typeof value.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.requestId) ||
      typeof value.productId !== "string" || !/^[a-z0-9-]{1,60}$/.test(value.productId) ||
      typeof value.repository !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/.test(value.repository)) return null;
  return {
    founderId: value.founderId,
    issuerId: value.issuerId,
    repositoryId: value.repositoryId,
    requestId: value.requestId,
    productId: value.productId,
    repository: value.repository.toLowerCase()
  };
}

export function createFounderReceiptRecovery({ key, now = Date.now, readRepository, readIssuePage } = {}) {
  if (!Buffer.isBuffer(key) || key.length < 32) throw new Error("A dedicated recovery signing key is required");
  if (typeof readRepository !== "function" || typeof readIssuePage !== "function") {
    throw new Error("Verified repository and read-only issue lookups are required");
  }
  const signingKey = Buffer.from(key);
  const sign = (value) => createHmac("sha256", signingKey).update("studio-founder-recovery.v1:").update(value).digest();

  function issueTicket(context) {
    const bound = binding(context);
    const issuedAt = now();
    if (!bound || !positive(issuedAt)) throw new Error("Invalid trusted recovery context");
    const payload = encode(JSON.stringify({ ...bound, issuedAt }));
    return payload + "." + sign(payload).toString("base64url");
  }

  function verify(ticket, expected) {
    const bound = binding(expected);
    if (!bound || typeof ticket !== "string" || ticket.length > 1024 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(ticket)) return null;
    const [payload, mac] = ticket.split(".");
    const signature = Buffer.from(mac, "base64url");
    if (signature.length !== 32 || signature.toString("base64url") !== mac ||
        !timingSafeEqual(sign(payload), signature)) return null;
    const decoded = Buffer.from(payload, "base64url");
    if (decoded.toString("base64url") !== payload) return null;
    const ticketContext = JSON.parse(decoded.toString("utf8"));
    const clock = now();
    if (!positive(clock) || !positive(ticketContext?.issuedAt) || clock < ticketContext.issuedAt ||
        clock - ticketContext.issuedAt >= lifetimeMs ||
        Object.keys(bound).some((field) => bound[field] !== ticketContext[field])) return null;
    return { ...bound, issuedAt: ticketContext.issuedAt };
  }

  async function recover({ ticket, context } = {}) {
    try {
      const proof = verify(ticket, context);
      if (!proof) return unknown();
      const current = await readRepository(proof.repository);
      if (current?.private !== true || current.id !== proof.repositoryId ||
          current.full_name?.toLowerCase() !== proof.repository) return unknown();

      // A full or incomplete result cannot establish uniqueness. Do not
      // paginate further, infer absence, or submit a replacement request.
      const cutoff = Math.floor(proof.issuedAt / 1000) * 1000;
      const page = await readIssuePage(proof.repository, { since: new Date(cutoff).toISOString(), limit: pageSize });
      if (page?.complete !== true || !Array.isArray(page.items) || page.items.length >= pageSize) return unknown();

      const marker = "<!-- studio-request:" + proof.requestId + " -->";
      const matches = page.items.filter(issue => !issue?.pull_request && typeof issue?.body === "string" &&
        issue.body.split(/\r?\n/, 1)[0] === marker);
      if (matches.length !== 1) return unknown();
      const issue = matches[0];
      const issueUrl = "https://github.com/" + proof.repository + "/issues/" + issue.number;
      const created = Date.parse(issue.created_at);
      const slug = "studio-" + createHash("sha256").update(proof.requestId).digest("hex");
      const assignments = issue.body.split(/\r?\n/).filter(line => line.startsWith("Feature slug:"));
      if (!positive(issue.number) || issue.user?.id !== proof.issuerId ||
          !["open", "closed"].includes(issue.state) || String(issue.html_url).toLowerCase() !== issueUrl ||
          !Number.isFinite(created) || created < cutoff || created > now() ||
          assignments.length !== 1 || assignments[0] !== "Feature slug: " + slug) return unknown();

      return { state: "confirmed", issueNumber: issue.number, issueUrl, executionVerified: false };
    } catch {
      return unknown();
    }
  }

  function verifyTicket(ticket, context) {
    try { return Boolean(verify(ticket, context)); }
    catch { return false; }
  }
  return { issueTicket, verifyTicket, recover };
}
