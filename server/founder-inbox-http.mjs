function includesProduct(products, id, repository) {
  const repo = typeof repository === "string" ? repository.toLowerCase() : "";
  return Boolean(repo && Array.isArray(products) && products.some(product =>
    product?.id === id && typeof product.repo === "string" && product.repo.toLowerCase() === repo));
}

export async function handleFounderInbox(req, res, inbox, options = {}) {
  const respond = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify(data));
  };

  const dispatchEnabled = typeof options.dispatch === "function";
  const recoveryRequired = options.requireReceiptRecovery === true;
  const recoveryAvailable = typeof options.receiptRecovery === "function" &&
    typeof options.receiptRecovery.verifySubmission === "function";
  const recoveryBlocker = "Hosted founder dispatch is paused until signed receipt recovery is configured.";
  async function decisionGate(task) {
    if (recoveryRequired && !recoveryAvailable) return { enabled: false, reason: recoveryBlocker };
    const fallback = "Could not verify that the product repository is authorized for the requested data scope; founder commands are paused.";
    if (typeof options.canDispatch !== "function") return { enabled: false, reason: fallback };
    try {
      const gate = await options.canDispatch();
      const eligible = gate?.enabled === true && includesProduct(gate.products, task.productId, task.repository);
      return { enabled: eligible, reason: eligible ? "" : (gate?.reason || fallback) };
    } catch { return { enabled: false, reason: fallback }; }
  }
  function pendingDecision(task, version) {
    return Boolean(version && task?.decisionVersion === version);
  }

  if (req.method === "GET") {
    const url = new URL(req.url || "/api/founder-inbox", "http://localhost");
    const requestId = url.searchParams.get("requestId");
    if (requestId) {
      const task = inbox.get(requestId);
      if (!task) return respond(404, { error: "Founder task not found" });
      if (!task.githubIssueNumber || !task.repository) {
        return respond(200, {
          task,
          issue: null,
          comments: [],
          stage: "draft",
          approvalReady: false,
          canReply: false,
          replyDisabledReason: "Maya has not received this idea yet."
        });
      }
      if (typeof options.getConversation !== "function") {
        return respond(503, { error: "Maya conversation is not connected in this Studio build." });
      }
      try {
        const conversation = await options.getConversation(task);
        const latestTask = inbox.get(requestId) || task;
        if (conversation.canReply) {
          const gate = await decisionGate(latestTask);
          if (!gate.enabled) return respond(200, { task: latestTask, ...conversation, canReply: false, replyDisabledReason: gate.reason });
          if (pendingDecision(inbox.get(requestId), conversation.decisionVersion)) {
            return respond(200, { task: inbox.get(requestId), ...conversation, canReply: false, replyDisabledReason: "A founder command for this contract was already attempted. Check the canonical issue and await controller evidence before another decision." });
          }
          if (typeof conversation.decisionVersion !== "string" || !conversation.decisionVersion) {
            return respond(200, { task: latestTask, ...conversation, canReply: false, replyDisabledReason: "The current feature contract version could not be verified." });
          }
        }
        return respond(200, { task: latestTask, ...conversation });
      } catch (error) {
        return respond(502, {
          error: "Unable to load Maya conversation.",
          message: String(error.message || "GitHub conversation lookup failed").slice(0, 300)
        });
      }
    }

    const recoveryReady = !recoveryRequired || recoveryAvailable;
    let gate = { enabled: dispatchEnabled, products: options.products || [], reason: "" };
    if (recoveryReady && dispatchEnabled && typeof options.canDispatch === "function") {
      try { gate = await options.canDispatch(); }
      catch { gate = { enabled: false, products: [], reason: "Could not verify the approved product repository scope; dispatch is paused." }; }
    }
    const registered = options.products || gate?.products || [];
    const dispatchProductIds = dispatchEnabled && gate?.enabled === true && recoveryReady
      ? registered.filter(product => includesProduct(gate.products, product.id, product.repo)).map(product => product.id)
      : [];
    const enabled = dispatchProductIds.length > 0;
    const savedTasks = inbox.list();
    let tasks = savedTasks;
    let observationAvailable = typeof options.observeTasks === "function";
    if (observationAvailable) {
      try { tasks = await options.observeTasks(savedTasks); }
      catch { observationAvailable = false; }
    }
    return respond(200, {
      tasks,
      observationAvailable,
      products: registered,
      dispatchProductIds,
      receiptRecoveryEnabled: recoveryAvailable,
      receiptRecoveryRequired: recoveryRequired,
      executionEnabled: enabled,
      executionReason: enabled ? "" : (!recoveryReady ? recoveryBlocker : (gate?.reason || (dispatchEnabled
        ? "The approved product repository scope could not be verified; dispatch is paused."
        : "Founder requests are saved locally; AI Org dispatch is not connected."))),
      message: enabled
        ? "Founder requests create a canonical AI Org issue; actual worker execution must be verified separately."
        : (!recoveryReady ? recoveryBlocker : (gate?.reason || "Founder requests are saved locally; AI Org dispatch is not connected."))
    });
  }

  if (req.method !== "POST") return respond(405, { error: "Method not allowed" });
  if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
    return respond(415, { error: "JSON required" });
  }

  let task = null;
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 100000) return respond(413, { error: "Request too large" });
      chunks.push(chunk);
    }

    const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    if (input?.action === "reserve-recovery" || input?.action === "recover-receipt") {
      if (typeof options.receiptRecovery !== "function" || typeof options.resolveProduct !== "function") {
        return respond(503, { state: "unknown", executionVerified: false });
      }
      const response = await options.receiptRecovery(req, input, options.resolveProduct);
      return respond(response.status, response.data);
    }

    if (input?.action === "reply" || input?.action === "approve") {
      const conversationTask = inbox.get(input.requestId);
      if (!conversationTask || !conversationTask.githubIssueNumber || !conversationTask.repository) {
        return respond(409, { error: "This idea has not been sent to Maya yet." });
      }
      if (typeof options.getConversation !== "function" || typeof options.reply !== "function") {
        return respond(503, { error: "Maya conversation replies are not connected in this Studio build." });
      }
      const gate = await decisionGate(conversationTask);
      if (!gate.enabled) return respond(423, { error: "Founder commands are paused.", message: gate.reason });
      let conversation;
      try { conversation = await options.getConversation(conversationTask); }
      catch (error) {
        return respond(502, { error: "Unable to verify Maya conversation state.", message: String(error.message || "GitHub lookup failed").slice(0, 300) });
      }
      if (!conversation.approvalReady || !conversation.canReply) {
        return respond(423, {
          error: "Maya is not waiting for a founder decision yet.",
          message: conversation.replyDisabledReason || "Wait until Maya publishes the feature contract and the founder-decision stage is active."
        });
      }
      if (typeof input.decisionVersion !== "string" || !input.decisionVersion || input.decisionVersion !== conversation.decisionVersion) {
        return respond(409, { error: "Feature contract version changed or is unavailable.", message: "Refresh the canonical conversation and review the current contract before deciding." });
      }

      let body;
      if (input.action === "approve") {
        body = "/approve";
      } else {
        const message = typeof input.message === "string" ? input.message.trim() : "";
        const lowerMessage = message.toLowerCase();
        if (!message || message.length > 4000 || lowerMessage === "/approve" || lowerMessage.startsWith("/approve ") || lowerMessage === "/changes" || lowerMessage.startsWith("/changes ")) {
          return respond(400, { error: "Enter a message of 1–4,000 characters. Studio manages the AI Org command prefix." });
        }
        body = "/changes " + message;
      }

      // Persist the attempt before the asynchronous GitHub mutation. This prevents a second
      // command for the same contract from this inbox, even when the first outcome is uncertain.
      if (pendingDecision(inbox.get(conversationTask.requestId), input.decisionVersion)) {
        return respond(409, { error: "A founder command for this contract has already been attempted.", message: "Check the canonical issue and await controller evidence; do not repeat the command." });
      }
      inbox.update(conversationTask.requestId, {
        status: "founder-command-posting",
        workerDispatchStatus: "founder-command-posting",
        decisionVersion: input.decisionVersion,
        decisionCommand: input.action,
        executionVerified: false,
        dispatchError: ""
      });
      let comment;
      try { comment = await options.reply(conversationTask, body, input.decisionVersion); }
      catch (error) {
        try { inbox.update(conversationTask.requestId, { status: "founder-command-receipt-uncertain", workerDispatchStatus: "founder-command-receipt-uncertain" }); } catch { /* attempt remains recorded */ }
        return respond(502, { error: "Founder command receipt is unverified.", message: "Check the canonical issue before taking further action. " + String(error.message || "GitHub comment failed").slice(0, 200) });
      }
      let updatedTask = conversationTask;
      let receiptWarning = "";
      try {
        updatedTask = inbox.update(conversationTask.requestId, {
          status: input.action === "approve" ? "approval-posted" : "revision-posted",
          workerDispatchStatus: "founder-command-posted-awaiting-controller",
          executionVerified: false,
          dispatchError: ""
        });
      } catch { receiptWarning = " The GitHub comment was posted, but the local inbox receipt could not be updated; check the canonical issue before taking further action."; }
      return respond(201, {
        task: updatedTask,
        comment,
        message: (input.action === "approve" ? "Your approval command" : "Your revision command") +
          " was posted to the canonical AI Org issue. Controller acceptance and worker execution are not yet verified." + receiptWarning
      });
    }
    if (input?.action != null) {
      return respond(400, { error: "Unsupported Founder Inbox action." });
    }

    if (input?.draftOnly === true) {
      const product = await options.resolveProduct?.(input.productId) ??
        (options.products || []).find(candidate => candidate.id === input.productId);
      if (!product?.id || !product.repo || !product.name) {
        return respond(400, { error: "Select a registered product before saving the idea." });
      }
      task = inbox.submit({
        requestId: input.requestId, title: input.title, description: input.description,
        productId: product.id, product: product.name, repository: product.repo, draftOnly: true,
      });
      if (task.status !== "draft") {
        return respond(409, { task, error: "This request already has an intake record. Reopen Founder Inbox to check its status." });
      }
      return respond(201, { task, message: "Idea draft saved. Maya has not received it." });
    }
    if (!dispatchEnabled) {
      task = inbox.submit(input);
      return respond(201, {
        task,
        executionEnabled: false,
        message: "Saved locally. AI Org dispatch is not connected."
      });
    }

    if (recoveryRequired && !recoveryAvailable) {
      return respond(423, {
        error: "Hosted founder recovery is not configured.",
        message: recoveryBlocker,
        executionEnabled: false,
        receipt: {
          disposition: "not-dispatched",
          requestId: typeof input?.requestId === "string" ? input.requestId : "",
          productId: typeof input?.productId === "string" ? input.productId : ""
        }
      });
    }

    if (typeof options.resolveProduct !== "function") {
      return respond(503, { error: "Product resolver is unavailable" });
    }

    const product = await options.resolveProduct(input.productId);
    if (!product || !product.id || !product.repo || !product.name) {
      return respond(400, { error: "Select a registered product before sending this task to AI Org." });
    }

    if (typeof options.canDispatch === "function") {
      let gate;
      try { gate = await options.canDispatch(); }
      catch { gate = { enabled: false, reason: "Could not verify the approved product repository scope; dispatch is paused." }; }
      if (gate?.enabled !== true || !includesProduct(gate.products, product.id, product.repo)) {
        return respond(423, {
          error: "Founder task dispatch is paused.",
          message: gate?.reason || "The product repository must be explicitly approved for its source and data scope before dispatch.",
          executionEnabled: false,
          receipt: { disposition: "not-dispatched", requestId: input.requestId, productId: product.id }
        });
      }
    }

    if (options.receiptRecovery && (typeof options.receiptRecovery.verifySubmission !== "function" ||
        !await options.receiptRecovery.verifySubmission(req, {
          requestId: input.requestId, productId: product.id, ticket: input.ticket,
        }, options.resolveProduct))) {
      return respond(423, {
        error: "Studio could not verify the reservation.",
        message: "This attempt was not sent. Keep the idea as a draft and check its request status.",
        receipt: { disposition: "not-dispatched", requestId: input.requestId, productId: product.id }
      });
    }

    // Proofs authorize the admission check, but are not persisted in inbox
    // state or forwarded to GitHub with the idea.
    task = inbox.submit({
      requestId: input.requestId, title: input.title, description: input.description,
      productId: product.id, product: product.name, repository: product.repo
    });

    const result = await options.dispatch({ task, product });

    if (result?.status === "paused") {
      const blocked = inbox.update(task.requestId, {
        status: "blocked",
        dispatchError: String(result.reason || "Canonical AI Org execution policy paused the worker").slice(0, 500)
      });
      return respond(200, {
        task: blocked,
        executionEnabled: false,
        message: `Saved, but not dispatched: ${blocked.dispatchError}`
      });
    }

    if (result?.status !== "submitted" || !Number.isInteger(result.taskNumber) || !result.taskUrl) {
      throw new Error("AI Org did not confirm GitHub task creation");
    }

    const submitted = inbox.update(task.requestId, {
      status: "submitted",
      githubIssueNumber: result.taskNumber,
      githubIssueUrl: result.taskUrl,
      assignedRole: result.assignedRole || "maya-ai-pm",
      engine: result.engine || "free",
      provider: result.provider || "selected by the AI Org router",
      model: result.model || "selected by AI Org router",
      executionVerified: false,
      workerDispatchStatus: result.workerDispatchStatus || "issue-created-awaiting-worker",
      dispatchedAt: new Date().toISOString(),
      dispatchError: ""
    });

    return respond(201, {
      task: submitted,
      executionEnabled: true,
      message: `Created ${product.name} issue #${result.taskNumber}; worker execution is not yet verified.`
    });
  } catch (error) {
    const known = [
      "Invalid founder task",
      "Request ID already used for different work",
      "Founder task not found"
    ];
    if (task?.requestId) {
      try {
        inbox.update(task.requestId, {
          status: "dispatch_failed",
          dispatchError: String(error.message || "GitHub dispatch failed").slice(0, 500)
        });
      } catch { /* preserve the original failure */ }
    }
    const status = known.includes(error.message) ? 400 : 502;
    return respond(status, {
      error: known.includes(error.message) ? error.message : "Unable to dispatch founder task to GitHub.",
      message: String(error.message || "Unknown dispatch error").slice(0, 300),
      task: task?.requestId ? inbox.get(task.requestId) : null
    });
  }
}

