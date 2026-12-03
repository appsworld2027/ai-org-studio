export async function handleFounderInbox(req, res, inbox, options = {}) {
  const respond = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify(data));
  };

  const dispatchEnabled = typeof options.dispatch === "function";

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
        return respond(200, { task, ...conversation });
      } catch (error) {
        return respond(502, {
          error: "Unable to load Maya conversation.",
          message: String(error.message || "GitHub conversation lookup failed").slice(0, 300)
        });
      }
    }

    let gate = { enabled: dispatchEnabled, products: options.products || [], reason: "" };
    if (dispatchEnabled && typeof options.canDispatch === "function") {
      try { gate = await options.canDispatch(); }
      catch { gate = { enabled: false, products: [], reason: "Could not verify repository privacy; dispatch is paused." }; }
    }
    const enabled = dispatchEnabled && gate?.enabled === true;
    return respond(200, {
      tasks: options.observeTasks ? await options.observeTasks(inbox.list()) : inbox.list(),
      products: gate?.enabled ? gate.products : (options.products || []),
      executionEnabled: enabled,
      executionReason: enabled ? "" : (gate?.reason || (dispatchEnabled
        ? "Repository privacy could not be verified; dispatch is paused."
        : "Founder requests are saved locally; AI Org dispatch is not connected.")),
      message: enabled
        ? "Founder requests create a canonical AI Org issue; actual worker execution must be verified separately."
        : (gate?.reason || "Founder requests are saved locally; AI Org dispatch is not connected.")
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

    if (input?.action === "reply" || input?.action === "approve") {
      const conversationTask = inbox.get(input.requestId);
      if (!conversationTask || !conversationTask.githubIssueNumber || !conversationTask.repository) {
        return respond(409, { error: "This idea has not been sent to Maya yet." });
      }
      if (typeof options.getConversation !== "function" || typeof options.reply !== "function") {
        return respond(503, { error: "Maya conversation replies are not connected in this Studio build." });
      }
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

      let comment;
      try { comment = await options.reply(conversationTask, body); }
      catch (error) {
        return respond(502, { error: "Unable to send the message to Maya.", message: String(error.message || "GitHub comment failed").slice(0, 300) });
      }
      let updatedTask = conversationTask;
      let receiptWarning = "";
      if (input.action === "approve") {
        try {
          updatedTask = inbox.update(conversationTask.requestId, {
            status: "approved",
            workerDispatchStatus: "founder-approved-awaiting-worker",
            executionVerified: false,
            dispatchError: ""
          });
        } catch { receiptWarning = " The GitHub approval comment was posted, but the local inbox receipt could not be updated; refresh before taking further action."; }
      }
      return respond(201, {
        task: updatedTask,
        comment,
        message: input.action === "approve"
          ? "Your approval was posted to Maya. AI Org worker execution is not yet verified." + receiptWarning
          : "Your requested changes were sent to Maya."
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
      catch { gate = { enabled: false, reason: "Could not verify repository privacy; dispatch is paused." }; }
      if (gate?.enabled !== true || !(gate.products || []).some((item) => item.id === product.id)) {
        return respond(423, {
          error: "Founder task dispatch is paused.",
          message: gate?.reason || "The product repository must be private before dispatch.",
          executionEnabled: false
        });
      }
    }

    task = inbox.submit({
      ...input,
      productId: product.id,
      product: product.name,
      repository: product.repo
    });

    const result = await options.dispatch({ task, product });

    if (result?.status === "paused") {
      const blocked = inbox.update(task.requestId, {
        status: "blocked",
        dispatchError: String(result.reason || "Free-only execution policy blocked dispatch").slice(0, 500)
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
      provider: result.provider || "groq",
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
