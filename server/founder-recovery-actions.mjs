import { randomUUID } from "node:crypto";
import { createFounderReceiptRecovery } from "./founder-receipt-recovery.mjs";

const okId = (n) => Number.isSafeInteger(n) && n > 0;
const unknown = { state: "unknown", executionVerified: false };
const repositoryName = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9_.-]{0,99}$/i;

// Do not infer completeness from a successful GitHub response. Incoming
// stdout must contain HTTP headers from gh api --include, with no next page.
export function parseRecoveryIssuePage(raw) {
  const split = typeof raw === "string" && /\r?\n\r?\n/.exec(raw);
  if (!split) throw new Error("Missing GitHub response headers");
  const lines = raw.slice(0, split.index).split(/\r?\n/);
  if (!/^HTTP\/[0-9.]+ 200(?: |$)/.test(lines[0])) throw new Error("Unexpected GitHub response status");
  const links = lines.filter(line => /^link\s*:/i.test(line));
  const items = JSON.parse(raw.slice(split.index + split[0].length));
  // Link header absent on a complete first page. Any pagination metadata is
  // treated as incomplete; no attempt is made to follow links.
  return { complete: links.length === 0 && Array.isArray(items), items };
}

export function createFounderRecoveryActions({ key, issuerId, currentFounder, git, now = Date.now } = {}) {
  if (!okId(issuerId) || typeof currentFounder !== "function" || typeof git !== "function") {
    throw new Error("Recovery requires a verified founder resolver and dedicated issue issuer");
  }
  const recent = new Map();
  const readRepository = repository => git("repos/" + repository);
  const recovery = createFounderReceiptRecovery({
    key, now, readRepository,
    readIssuePage: async (repository, { since, limit }) => {
      const q = new URLSearchParams({ state: "all", since, per_page: String(limit) });
      return parseRecoveryIssuePage(await git("repos/" + repository + "/issues?" + q, { include: true }));
    },
  });

  function allow(founderId) {
    const current = now();
    for (const [id, window] of recent) if (current >= window.until) recent.delete(id);
    const window = recent.get(founderId) || { count: 0, until: current + 60_000 };
    if (window.count >= 10) return false;
    window.count++;
    recent.set(founderId, window);
    return true;
  }

  async function handle(req, input, resolveProduct, verifySubmission = false) {
    const founder = currentFounder(req);
    // Hosted sign-in retains decimal GitHub IDs as strings for allowlist checks.
    // Recovery proofs use portable safe-integer IDs; reject noncanonical input.
    const sessionId = founder?.id;
    const founderId = typeof sessionId === "string" && /^[1-9][0-9]{0,15}$/.test(sessionId)
      ? Number(sessionId) : sessionId;
    if (!okId(founderId)) return { status: 403, data: unknown };
    if (!allow(founderId)) return { status: 429, data: unknown };
    const productId = input?.productId;
    if (typeof productId !== "string" || !/^[a-z0-9-]{1,60}$/.test(productId)) return { status: 400, data: unknown };
    if (!verifySubmission && !["reserve-recovery", "recover-receipt"].includes(input.action)) return { status: 400, data: unknown };
    if ((verifySubmission || input.action === "recover-receipt") && (typeof input.ticket !== "string" || input.ticket.length > 1024 ||
      typeof input.requestId !== "string" || input.requestId.length !== 36)) return { status: 400, data: unknown };

    try {
      const product = await resolveProduct(productId);
      if (product?.id !== productId || typeof product.repo !== "string" ||
          !repositoryName.test(product.repo)) return { status: 403, data: unknown };
      const repository = product.repo.toLowerCase();
      const current = await readRepository(repository);
      if (current?.private !== true || !okId(current.id) ||
        String(current.full_name).toLowerCase() !== repository) return { status: 403, data: unknown };

      const context = { founderId, issuerId, repositoryId: current.id, repository, productId };
      if (verifySubmission) {
        const valid = recovery.verifyTicket(input.ticket, { ...context, requestId: input.requestId });
        if (!valid || (await git("user"))?.id !== issuerId) return { status: 403, data: unknown };
        return { status: 200, data: { verified: true } };
      }
      if (input.action === "reserve-recovery") {
        // A real reservation never signs a client-chosen request ID. Verify
        // the issue writer from the same GitHub context as the dispatch adapter.
        if ((await git("user"))?.id !== issuerId) return { status: 503, data: unknown };
        const requestId = randomUUID();
        const ticket = recovery.issueTicket({ ...context, requestId });
        return { status: 201, data: { requestId, ticket } };
      }
      return { status: 200, data: await recovery.recover({
        ticket: input.ticket, context: { ...context, requestId: input.requestId },
      }) };
    } catch {
      return { status: 503, data: unknown };
    }
  }
  handle.verifySubmission = async (req, input, resolveProduct) =>
    (await handle(req, input, resolveProduct, true)).data.verified === true;
  return handle;
}
