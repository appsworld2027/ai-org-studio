(() => {
  const ideaButton = document.getElementById("startFounderIdea");
  if (!ideaButton) return;

  const button = document.createElement("button");
  button.textContent = "Founder Inbox";
  button.className = "ghost";
  button.type = "button";
  button.setAttribute("aria-label", "Open Founder Inbox and Maya conversations");

  const dialog = document.createElement("dialog");
  dialog.id = "founder-inbox-dialog";
  dialog.style.cssText = "width:min(760px,92vw);max-height:88vh;overflow:auto;padding:24px;border-radius:12px";

  const heading = document.createElement("h2");
  heading.textContent = "Start with Maya";

  const journey = document.createElement("p");
  journey.textContent = "Share an idea or problem. Maya is the first touchpoint: she explores the opportunity, asks questions, and prepares a feature contract. Your request is recorded as a GitHub issue in the selected product repository. AI Org starts engineering only after you approve the agreed contract.";

  const notice = document.createElement("p");
  notice.id = "founder-inbox-dispatch-status";
  notice.setAttribute("role", "status");

  const form = document.createElement("form");
  const productLabel = document.createElement("label");
  productLabel.htmlFor = "founder-inbox-product";
  productLabel.textContent = "Product";
  const product = document.createElement("select");
  product.id = "founder-inbox-product";
  product.setAttribute("aria-label", "Product repository");
  product.required = true;
  product.style.cssText = "width:100%;margin-bottom:12px;padding:8px";

  const titleLabel = document.createElement("label");
  titleLabel.htmlFor = "founder-inbox-title";
  titleLabel.textContent = "Idea or problem";
  const title = document.createElement("input");
  title.id = "founder-inbox-title";
  title.setAttribute("aria-label", "Idea or problem");
  title.placeholder = "What opportunity or problem should Maya explore?";
  title.required = true;
  title.maxLength = 200;
  title.style.cssText = "width:100%;margin-bottom:12px;padding:8px";

  const descriptionLabel = document.createElement("label");
  descriptionLabel.htmlFor = "founder-inbox-description";
  descriptionLabel.textContent = "Context and desired outcome";
  const description = document.createElement("textarea");
  description.id = "founder-inbox-description";
  description.setAttribute("aria-label", "Context and desired outcome");
  description.placeholder = "Explain the user problem, who it affects, why it matters, and what a good outcome looks like. It is fine if the idea is incomplete.";
  description.required = true;
  description.maxLength = 20000;
  description.rows = 7;
  description.style.cssText = "width:100%;margin-bottom:12px;padding:8px";

  const submit = document.createElement("button");
  submit.textContent = "Start Maya discovery";
  submit.type = "submit";
  submit.disabled = true;
  submit.setAttribute("aria-describedby", notice.id);

  const save = document.createElement("button");
  save.textContent = "Save idea draft";
  save.type = "submit";

  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry loading Founder Inbox";
  retry.hidden = true;

  const tasks = document.createElement("section");
  const tasksHeading = document.createElement("h3");
  tasksHeading.textContent = "Your ideas and Maya conversations";
  tasks.append(tasksHeading);

  const conversation = document.createElement("section");
  conversation.id = "maya-conversation";
  conversation.hidden = true;
  conversation.setAttribute("aria-live", "polite");

  const close = document.createElement("button");
  close.textContent = "Close";
  close.type = "button";
  close.onclick = () => dialog.close();

  form.append(productLabel, product, titleLabel, title, descriptionLabel, description, save, submit, notice);
  dialog.append(heading, journey, form, status, retry, tasks, conversation, close);
  ideaButton.after(button);
  document.body.append(dialog);

  const DRAFT_KEY = "ai-org-studio.maya-drafts.v1";
  let pendingId = null;
  let pendingDraft = null;
  let products = [];
  let executionEnabled = false;
  let receiptRecoveryEnabled = false;
  let executionReason = "";
  let dispatchProductIds = new Set();
  let submissionInFlight = false;
  let inboxLoadState = "idle";
  const selectionCanDispatch = () => inboxLoadState === "ready" && executionEnabled && dispatchProductIds.has(product.value);
  function updateDispatchControls() {
    submit.disabled = submissionInFlight || !selectionCanDispatch();
    save.disabled = submissionInFlight || inboxLoadState !== "ready" || !products.length;
    product.disabled = save.disabled;
    title.disabled = submissionInFlight;
    description.disabled = submissionInFlight;
    if (inboxLoadState !== "ready") {
      notice.textContent = inboxLoadState === "loading"
        ? "Loading registered products and ideas…"
        : "Reload Founder Inbox before saving or starting discovery.";
      return;
    }
    if (!products.length) {
      notice.textContent = "Register a product before saving an idea or starting discovery.";
      return;
    }
    notice.textContent = selectionCanDispatch()
      ? "Your request will be recorded in the selected product's GitHub issue tracker for Maya. AI Org begins engineering only after you approve the feature contract."
      : "You can save an idea draft now. Maya dispatch is paused: " +
        (executionReason || "the selected product is not eligible for canonical AI Org dispatch.") +
        " No agent has received a saved draft.";
    notice.textContent += " Saved drafts are backed up in this browser; avoid secrets or using a shared browser.";
  }
  product.addEventListener("change", () => {
    // A founder can explicitly choose another product for a new copy.
    if (reusedDraft && product.value !== reusedDraft.productId) {
      pendingId = null;
      reusedDraft = null;
    }
    updateDispatchControls();
  });
  let currentTask = null;
  let reusedDraft = null;
  let conversationGeneration = 0;
  let commandInFlight = false;

  function makeLink(url, label) {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label;
    return a;
  }

  const CONSUMED_DRAFT_KEY = DRAFT_KEY + ".consumed-source";
  function consumedDraftIds() {
    try {
      const ids = JSON.parse(localStorage.getItem(CONSUMED_DRAFT_KEY) || "[]");
      return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === "string") : []);
    } catch { return new Set(); }
  }
  function rememberConsumedDraft(id) {
    if (!id) return true;
    try {
      const ids = consumedDraftIds();
      ids.add(id);
      localStorage.setItem(CONSUMED_DRAFT_KEY, JSON.stringify([...ids]));
      return true;
    } catch { return false; }
  }

  function browserDrafts() {
    try {
      const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.requestId === "string") : [];
    } catch {
      return [];
    }
  }

  function saveBrowserDraft(draft) {
    try {
      const items = browserDrafts().filter(item => item.requestId !== draft.requestId);
      items.unshift(draft);
      localStorage.setItem(DRAFT_KEY, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }

  function removeBrowserDraft(requestId) {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(browserDrafts().filter(item => item.requestId !== requestId)));
    } catch {
      // The server-side copy remains available for this hosted instance.
    }
  }

  function renderProducts(items, enabled, eligibleIds, reason) {
    executionEnabled = enabled === true;
    executionReason = reason || "";
    dispatchProductIds = new Set(Array.isArray(eligibleIds) ? eligibleIds : []);
    products = (Array.isArray(items) ? items : []).filter(item => item && item.id && item.name && item.repo);
    const selected = product.value;
    product.replaceChildren();

    for (const item of products) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name + " — " + item.repo;
      product.append(option);
    }

    if (products.some(item => item.id === selected)) product.value = selected;
    if (!product.options.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No registered product repositories";
      product.append(option);
    }

    // Draft capture must remain available while canonical AI Org dispatch is held.
    updateDispatchControls();
  }

  function hasCanonicalIssue(task, saved) {
    const issue = task?.githubIssueNumber;
    const repository = saved?.repository;
    return Boolean(repository && task?.requestId === saved.requestId && task?.productId === saved.productId &&
      Number.isSafeInteger(issue) && issue > 0 &&
      String(task.githubIssueUrl || "").toLowerCase() === ("https://github.com/" + repository + "/issues/" + issue).toLowerCase());
  }

  function sameIdea(saved, draft) {
    return saved.productId === draft.productId && String(saved.repository || "").toLowerCase() === draft.repository.toLowerCase() &&
      saved.title?.trim() === draft.title.trim() && saved.description?.trim() === draft.description.trim();
  }

  async function receiptAction(action, fields) {
    const response = await fetch("/api/founder-inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...fields }),
    });
    if (!response.ok) return null;
    return response.json();
  }

  function validReservation(value) {
    return typeof value?.requestId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.requestId) &&
      typeof value.ticket === "string" && value.ticket.length <= 1024 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value.ticket);
  }

  function registeredDraftProduct(task) {
    const repository = typeof task?.repository === "string" ? task.repository.toLowerCase() : "";
    return repository && products.find(entry => entry.id === task.productId && entry.repo.toLowerCase() === repository);
  }

  function renderTask(task, observationAvailable) {
    const item = document.createElement("article");
    item.style.cssText = "padding:12px 0;border-bottom:1px solid #999";

    const name = document.createElement("h4");
    name.textContent = task.title || "Untitled idea";

    const details = document.createElement("p");
    details.textContent = [
      task.status === "receipt-unknown" ? "Submission not confirmed" :
        (task.status === "receipt-confirmed" ? "Existing issue verified" : (task.status || "queued")),
      task.product || "Unassigned product",
      task.repository || "No repository",
      task.status === "receipt-unknown" ? "Maya may already have received this idea" :
        (task.status === "receipt-confirmed" ? "GitHub receipt only" :
          (!task.githubIssueNumber ? "Not sent to Maya" : "Discovery owner: Maya (execution verified separately)")),
      "Engine policy: " + (task.engine || task.enginePolicy || "free-only"),
      task.executionVerified && observationAvailable ? "Execution verified" : "Delivery not yet verified"
    ].join(" · ");
    item.append(name, details);

    if (task.status === "receipt-unknown") {
      const note = document.createElement("p");
      note.textContent = "The idea is backed up in this browser. Check its status instead of submitting it again. Request ID: " + task.requestId;
      const check = document.createElement("button");
      check.type = "button";
      check.textContent = "Check submission status";
      check.onclick = async () => {
        check.disabled = true;
        try {
          const resolved = await refresh();
          if (resolved.has(task.requestId)) {
            status.textContent = "Studio found the existing AI Org issue. Open its Maya conversation below.";
            return;
          }
          if (receiptRecoveryEnabled && task.receiptTicket) {
            const result = await receiptAction("recover-receipt", {
              requestId: task.requestId, productId: task.productId, ticket: task.receiptTicket
            });
            const found = { ...task, status: "receipt-confirmed",
              githubIssueNumber: result?.issueNumber, githubIssueUrl: result?.issueUrl, executionVerified: false };
            if (result?.state === "confirmed" && hasCanonicalIssue(found, task)) {
              if (saveBrowserDraft(found)) {
                await refresh();
                status.textContent = "Existing GitHub issue verified. This does not verify that Maya ran.";
              } else {
                status.textContent = "Existing GitHub issue verified for this view. The browser could not retain the link.";
                status.append(" ", makeLink(found.githubIssueUrl, "Open canonical GitHub issue"));
              }
              return;
            }
          }
          status.textContent = "Studio still has no confirmed issue for this request. The idea is saved here; do not submit it again.";
        } catch {
          status.textContent = "Studio could not check the request. Your browser backup is still saved.";
        } finally {
          check.disabled = false;
        }
      };
      const savedIdea = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "View saved idea";
      const context = document.createElement("p");
      context.textContent = task.description || "";
      savedIdea.append(summary, context);
      item.append(note, savedIdea, check);
    }

    if (task.status === "draft") {
      const savedIdea = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "View saved draft";
      const context = document.createElement("p");
      context.textContent = task.description || "";
      savedIdea.append(summary, context);
      item.append(savedIdea);

      const reuse = document.createElement("button");
      reuse.type = "button";
      reuse.textContent = "Reuse draft";
      reuse.disabled = !registeredDraftProduct(task);
      if (reuse.disabled) {
        const reason = document.createElement("p");
        reason.textContent = "This draft’s original product repository is no longer registered. You can view the saved draft, but Studio will not send it to another product.";
        item.append(reason);
      }
      reuse.onclick = () => {
        if (consumedDraftIds().has(task.requestId)) {
          status.textContent = "This draft already has a confirmed submission. Reopen Founder Inbox.";
          return;
        }
        const original = registeredDraftProduct(task);
        if (!original) {
          status.textContent = "The draft’s original product repository is unavailable. The saved draft was not changed.";
          return;
        }
        product.value = original.id;
        updateDispatchControls();
        title.value = task.title || "";
        description.value = task.description || "";
        pendingId = task.requestId;
        reusedDraft = task;
        form.hidden = false;
        conversation.hidden = true;
        tasks.hidden = false;
        heading.textContent = "Start with Maya";
        status.textContent = "This draft is ready to reuse. Editing it creates a new draft and preserves the original.";
        description.focus();
      };
      item.append(reuse);
    }

    if (task.status === "receipt-confirmed" && hasCanonicalIssue(task, task)) {
      item.append(makeLink(task.githubIssueUrl, "Open canonical GitHub issue"));
    } else if (task.githubIssueUrl && task.githubIssueNumber) {
      const openConversation = document.createElement("button");
      openConversation.type = "button";
      openConversation.textContent = "Open Maya conversation";
      openConversation.onclick = () => openMayaConversation(task);
      item.append(openConversation, document.createTextNode(" "), makeLink(task.githubIssueUrl, "Open AI Org issue #" + task.githubIssueNumber));
    }

    if (task.runtime && task.githubIssueNumber) {
      const runtime = document.createElement("p");
      runtime.textContent = "Worker: " +
        String(task.runtime.state || "unknown").replaceAll("-", " ") +
        (task.runtime.stage ? " · " + task.runtime.stage : "") +
        (task.runtime.attemptVerified ? " · attempt verified (not product acceptance)" : "") +
        (task.runtime.checkpointUnavailable ? " · local checkpoint unavailable" : "");
      if (task.runtime.runUrl) runtime.append(" · ", makeLink(task.runtime.runUrl, "Run evidence"));
      item.append(runtime);

      if (task.runtime.lastKnown) {
        const previous = task.runtime.lastKnown;
        const historical = document.createElement("p");
        historical.textContent = "Last known worker: " + previous.state + " · " + previous.stage + " · " + previous.at + " (historical; current status unavailable)";
        if (previous.runUrl) historical.append(" · ", makeLink(previous.runUrl, "Last known run evidence"));
        item.append(historical);
      }
    }

    if (task.dispatchError) {
      const error = document.createElement("p");
      error.textContent = "Dispatch issue: " + task.dispatchError;
      item.append(error);
    }

    tasks.append(item);
  }

  async function refresh() {
    const response = await fetch("/api/founder-inbox", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      throw new Error("Sign in to AI Org Studio before using Founder Inbox.");
    }
    if (!response.ok) throw new Error("Could not load Founder Inbox.");

    const data = await response.json();
    receiptRecoveryEnabled = data.receiptRecoveryEnabled === true;
    renderProducts(data.products, data.executionEnabled, data.dispatchProductIds, data.executionReason);

    tasks.replaceChildren(tasksHeading);
    if (data.observationAvailable === false) {
      const observation = document.createElement("p");
      observation.setAttribute("role", "status");
      observation.textContent = "Live Maya status is unavailable. Your saved ideas are still available below.";
      tasks.append(observation);
    }
    const serverTasks = Array.isArray(data.tasks) ? data.tasks : [];
    const combined = new Map(serverTasks.map(task => [task.requestId, task]));
    const resolved = new Set();
    const savedDrafts = browserDrafts();
    const shadows = consumedDraftIds();
    for (const saved of savedDrafts) {
      if (["receipt-unknown", "receipt-confirmed"].includes(saved.status) && saved.sourceDraftId) shadows.add(saved.sourceDraftId);
    }
    for (const id of shadows) if (combined.get(id)?.status === "draft") combined.delete(id);
    for (const draft of savedDrafts) {
      if (shadows.has(draft.requestId) && draft.status === "draft") {
        if (combined.get(draft.requestId)?.status === "draft") combined.delete(draft.requestId);
        continue;
      }
      const serverTask = combined.get(draft.requestId);
      if (["receipt-unknown", "receipt-confirmed"].includes(draft.status) && hasCanonicalIssue(serverTask, draft)) {
        if (rememberConsumedDraft(draft.sourceDraftId)) {
          if (draft.sourceDraftId && draft.sourceDraftId !== draft.requestId) removeBrowserDraft(draft.sourceDraftId);
          removeBrowserDraft(draft.requestId);
        }
        resolved.add(draft.requestId);
        continue;
      }
      if (!serverTask || ["receipt-unknown", "receipt-confirmed"].includes(draft.status)) {
        combined.set(draft.requestId, {
          ...draft,
          status: ["receipt-unknown", "receipt-confirmed"].includes(draft.status) ? draft.status : "draft",
          product: draft.product || products.find(item => item.id === draft.productId)?.name || "Unassigned product",
          repository: draft.repository || products.find(item => item.id === draft.productId)?.repo || null
        });
      }
    }
    for (const task of combined.values()) renderTask(task, data.observationAvailable !== false);
    return resolved;
  }

  function showInbox() {
    ++conversationGeneration;
    currentTask = null;
    heading.textContent = "Start with Maya";
    form.hidden = false;
    tasks.hidden = false;
    conversation.hidden = true;
    status.hidden = false;
  }

  function cleanCommentBody(body) {
    return String(body || "").replace(/<!--[\s\S]*?-->/g, "").replace(/^\/changes\s*/i, "").trim();
  }

  function addMessage({ author, body, createdAt, authorType }, isFounder = false) {
    const cleanBody = cleanCommentBody(body);
    if (!cleanBody) return;

    const card = document.createElement("article");
    card.style.cssText = "padding:12px;margin:8px 0;border:1px solid #999;border-radius:8px;white-space:pre-wrap";

    const label = document.createElement("strong");
    // Attribute each comment to its recorded GitHub author, not its self-claimed role.
    label.textContent = String(author || "Unknown GitHub author") + (isFounder ? " · Studio GitHub identity" : (authorType === "Bot" ? " · GitHub bot" : ""));
    const message = document.createElement("p");
    message.textContent = cleanBody;
    card.append(label, message);

    if (createdAt) {
      const time = document.createElement("small");
      const date = new Date(createdAt);
      time.textContent = Number.isNaN(date.getTime()) ? String(createdAt) : date.toLocaleString();
      card.append(time);
    }
    conversation.append(card);
  }

  async function sendConversationAction(action, decisionVersion, message = "") {
    if (!currentTask || !decisionVersion || commandInFlight) return;
    const task = currentTask;
    const generation = conversationGeneration;
    commandInFlight = true;
    const resultStatus = document.createElement("p");
    resultStatus.setAttribute("role", "status");
    resultStatus.textContent = "Posting your command to the canonical AI Org issue…";
    conversation.append(resultStatus);

    try {
      const response = await fetch("/api/founder-inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, requestId: task.requestId, decisionVersion, message })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || result.error || "Command receipt could not be verified.");
      resultStatus.textContent = result.message || "GitHub comment posted. Controller acceptance and execution are unverified.";
    } catch (error) {
      resultStatus.setAttribute("role", "alert");
      resultStatus.textContent = error.message + " Check the canonical issue before repeating the command.";
    } finally {
      commandInFlight = false;
      if (generation === conversationGeneration && currentTask?.requestId === task.requestId) {
        await openMayaConversation(task, resultStatus);
      }
    }
  }

  async function openMayaConversation(task, keepStatus = null) {
    const generation = ++conversationGeneration;
    currentTask = task;
    heading.textContent = "Maya conversation";
    form.hidden = true;
    tasks.hidden = true;
    status.hidden = true;
    conversation.hidden = false;
    conversation.replaceChildren();

    const toolbar = document.createElement("div");
    toolbar.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px";

    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "Back to Founder Inbox";
    back.onclick = showInbox;

    const reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "Refresh conversation";
    reload.onclick = () => openMayaConversation(task);
    toolbar.append(back, reload);
    conversation.append(toolbar);

    if (keepStatus) conversation.append(keepStatus);

    const loading = document.createElement("p");
    loading.textContent = "Loading the canonical AI Org issue conversation…";
    conversation.append(loading);

    try {
      const response = await fetch("/api/founder-inbox?requestId=" + encodeURIComponent(task.requestId), { cache: "no-store" });
      const data = await response.json();
      if (generation !== conversationGeneration) return;
      if (!response.ok) throw new Error(data.message || data.error || "Could not load Maya conversation.");

      conversation.replaceChildren(toolbar);
      if (keepStatus) conversation.append(keepStatus);

      const idea = document.createElement("article");
      idea.style.cssText = "padding:12px;margin:8px 0;border:1px solid #999;border-radius:8px;white-space:pre-wrap";
      const ideaTitle = document.createElement("strong");
      ideaTitle.textContent = "Your idea";
      const ideaBody = document.createElement("p");
      ideaBody.textContent = task.description || "No original description is available.";
      idea.append(ideaTitle, ideaBody);
      conversation.append(idea);

      if (data.issue?.url) conversation.append(makeLink(data.issue.url, "Open canonical AI Org issue"));

      const stage = document.createElement("p");
      stage.textContent = "AI Org stage: " + (data.stage || "not yet assigned");
      conversation.append(stage);

      const stageMessage = document.createElement("p");
      if (data.approvalReady) {
        stageMessage.textContent = "Maya has prepared a feature contract. Review the discussion, request changes if needed, or approve the agreed scope.";
      } else if (data.stage === "ai:discovery") {
        stageMessage.textContent = "Discovery is assigned to Maya. Worker execution is not established by this stage alone; verified issue updates will appear here.";
      } else if (data.stage === "ai:founder-decision") {
        stageMessage.textContent = data.replyDisabledReason || "The founder-decision stage is active, but the feature contract is not yet verifiably ready. Actions remain disabled.";
      } else if (data.issue?.state === "closed") {
        stageMessage.textContent = "This AI Org issue is closed. The conversation is read-only.";
      } else if (data.stage === "draft") {
        stageMessage.textContent = "This is only a saved draft. Maya has not received it.";
      } else {
        stageMessage.textContent = "The issue thread is available below. Worker execution and product acceptance are verified separately.";
      }
      conversation.append(stageMessage);

      const comments = Array.isArray(data.comments) ? data.comments : [];
      if (!comments.length) {
        const empty = document.createElement("p");
        empty.textContent = "No canonical issue comments yet. Refresh this conversation later.";
        conversation.append(empty);
      } else {
        for (const comment of comments) {
          const isFounder = Boolean(data.actorLogin && comment.author === data.actorLogin);
          addMessage(comment, isFounder);
        }
      }

      if (data.approvalReady && data.canReply && data.decisionVersion) {
        const replyLabel = document.createElement("label");
        replyLabel.textContent = "Ask Maya to revise or clarify the feature contract";
        const reply = document.createElement("textarea");
        reply.rows = 4;
        reply.maxLength = 4000;
        reply.placeholder = "Describe what should change, what is missing, or what you want Maya to explore next.";
        reply.style.cssText = "width:100%;margin:8px 0;padding:8px";

        const send = document.createElement("button");
        send.type = "button";
        send.textContent = "Ask Maya to revise";
        send.disabled = commandInFlight;
        send.onclick = async () => {
          const value = reply.value.trim();
          if (!value || commandInFlight) return;
          send.disabled = true;
          approve.disabled = true;
          await sendConversationAction("reply", data.decisionVersion, value);
        };
        conversation.append(replyLabel, reply, send);

        const approve = document.createElement("button");
        approve.type = "button";
        approve.textContent = "Post feature contract approval";
        approve.disabled = commandInFlight;
        approve.style.cssText = "margin:12px 0 4px";
        approve.onclick = async () => {
          if (commandInFlight || !window.confirm("Post approval of this exact feature contract to the canonical issue? AI Org must accept the command before engineering can begin.")) return;
          approve.disabled = true;
          send.disabled = true;
          await sendConversationAction("approve", data.decisionVersion);
        };
        conversation.append(approve);
      } else if (data.approvalReady && !data.canReply) {
        const blocked = document.createElement("p");
        blocked.textContent = data.replyDisabledReason || "The Studio GitHub write identity is not verified as an approved founder.";
        conversation.append(blocked);
      }
    } catch (error) {
      if (generation === conversationGeneration) loading.textContent = error.message;
    }
  }

  async function loadInbox() {
    if (inboxLoadState === "loading") return;
    inboxLoadState = "loading";
    status.textContent = "";
    retry.hidden = true;
    tasks.replaceChildren(tasksHeading);
    updateDispatchControls();
    try {
      await refresh();
      inboxLoadState = "ready";
    } catch (error) {
      inboxLoadState = "failed";
      status.textContent = error.message;
      retry.hidden = false;
    } finally {
      updateDispatchControls();
    }
  }

  retry.onclick = loadInbox;
  button.onclick = ideaButton.onclick = () => {
    showInbox();
    void loadInbox();
    dialog.showModal();
  };

  form.onsubmit = async event => {
    event.preventDefault();
    if (submissionInFlight || inboxLoadState !== "ready") return;
    if (!product.value) {
      status.textContent = "Select a registered product before saving or starting discovery.";
      return;
    }

    const draftOnly = event.submitter !== submit;
    if (!draftOnly && !selectionCanDispatch()) return;

    const selectedProduct = products.find(item => item.id === product.value);
    if (!selectedProduct) {
      status.textContent = "Select a registered product before saving or starting discovery.";
      return;
    }

    if (reusedDraft && !registeredDraftProduct(reusedDraft)) {
      status.textContent = "The draft’s original product repository is unavailable. Choose a product explicitly before making a new copy.";
      return;
    }

    if (reusedDraft && (reusedDraft.productId !== product.value || reusedDraft.title?.trim() !== title.value.trim() || reusedDraft.description?.trim() !== description.value.trim())) {
      pendingId = null;
      reusedDraft = null;
    }
    const nextDraft = {
      productId: product.value, repository: selectedProduct.repo,
      title: title.value, description: description.value,
    };
    // An unconfirmed save may have reached the server. Keep its immutable
    // request ID and backup; an edited idea must not overwrite either.
    if (pendingDraft?.requestId === pendingId && !sameIdea(pendingDraft, nextDraft)) {
      pendingId = null;
      reusedDraft = null;
    }
    pendingId ||= crypto.randomUUID();

    let draft = {
      requestId: pendingId,
      productId: product.value,
      product: selectedProduct.name,
      repository: selectedProduct.repo,
      title: title.value,
      description: description.value,
      status: draftOnly ? "draft" : "receipt-unknown",
      createdAt: new Date().toISOString()
    };
    const earlier = browserDrafts().find(saved => ["receipt-unknown", "receipt-confirmed"].includes(saved.status) && sameIdea(saved, draft));
    if (earlier) {
      status.textContent = earlier.status === "receipt-unknown"
        ? "An earlier submission of this idea is still unconfirmed. Check its existing request instead of submitting it again."
        : "An existing GitHub issue was already verified for this idea. Open it instead of submitting again.";
      return;
    }
    pendingDraft = { requestId: pendingId, ...nextDraft };
    let browserSaved = false;
    let dispatchAttempted = false;
    submissionInFlight = true;
    updateDispatchControls();

    try {
      if (!draftOnly && receiptRecoveryEnabled) {
        const existing = reusedDraft?.receiptTicket ? { requestId: reusedDraft.requestId, ticket: reusedDraft.receiptTicket } : null;
        if (!saveBrowserDraft({ ...draft, status: "draft", ...(existing ? { receiptTicket: existing.ticket } : {}) })) {
          status.textContent = "Studio could not save a browser backup, so it did not send the idea. Keep this draft or enable browser storage before sending.";
          return;
        }
        const reserved = existing || await receiptAction("reserve-recovery", { productId: draft.productId });
        if (!validReservation(reserved)) {
          status.textContent = "Studio could not reserve a recovery request. Your idea is saved as a draft and was not sent.";
          return;
        }
        const sourceDraftId = existing ? reusedDraft?.sourceDraftId : draft.requestId;
        draft = { ...draft, requestId: reserved.requestId, receiptTicket: reserved.ticket, sourceDraftId };
      }
      browserSaved = saveBrowserDraft(draft);
      if (!draftOnly && !browserSaved) {
        status.textContent = "Studio could not save a browser backup, so it did not send the idea. Keep this draft or enable browser storage before sending.";
        return;
      }
      dispatchAttempted = !draftOnly;
      const response = await fetch("/api/founder-inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: draft.requestId,
          productId: draft.productId,
          title: draft.title,
          description: draft.description,
          ...(draftOnly ? { draftOnly: true } : {}),
          ...(draft.receiptTicket ? { ticket: draft.receiptTicket } : {})
        })
      });
      const result = await response.json();
      if (!response.ok) {
        if (!draftOnly && response.status === 423 && result.receipt?.disposition === "not-dispatched" &&
          result.receipt.requestId === draft.requestId && result.receipt.productId === draft.productId) {
          saveBrowserDraft({ ...draft, status: "draft" });
          status.textContent = "Maya did not receive this idea on this attempt. It was kept as a draft. " + (result.message || "");
          try { await refresh(); } catch { /* keep the local draft and form */ }
          return;
        }
        throw new Error(result.message || result.error || "Submission failed.");
      }

      const didNotDispatch = result.task?.requestId === draft.requestId &&
        result.task?.productId === draft.productId && result.task?.status === "blocked";
      if (!draftOnly && !hasCanonicalIssue(result.task, draft) && !didNotDispatch) {
        throw new Error("Studio did not return a confirmed issue.");
      }

      const completedId = draft.requestId;
      pendingId = null;
      reusedDraft = null;
      title.value = "";
      description.value = "";

      if (!draftOnly && hasCanonicalIssue(result.task, draft) && rememberConsumedDraft(draft.sourceDraftId)) {
        if (draft.sourceDraftId && draft.sourceDraftId !== completedId) removeBrowserDraft(draft.sourceDraftId);
        removeBrowserDraft(completedId);
      }
      if (!draftOnly && didNotDispatch) saveBrowserDraft({ ...draft, status: "draft" });

      const confirmation = draftOnly
        ? (browserSaved
          ? "Draft saved in this browser and the current Studio instance. Maya has not received it. Keep the browser backup or copy important ideas elsewhere; hosted server storage is temporary."
          : "Studio draft saved. Browser backup was unavailable; hosted server storage is temporary.")
        : (result.message || "Maya discovery request created.");

      try {
        await refresh();
        status.textContent = confirmation;
        if (!draftOnly && result.task?.githubIssueNumber) {
          await openMayaConversation(result.task);
        }
      } catch (refreshError) {
        status.textContent = confirmation + " — the inbox could not refresh. Reopen it to verify the existing request; do not submit it again.";
        if (result.task?.githubIssueUrl && result.task?.githubIssueNumber) {
          status.append(" ", makeLink(result.task.githubIssueUrl, "Open AI Org issue #" + result.task.githubIssueNumber));
        }
      }
    } catch (error) {
      if (draftOnly) {
        status.textContent = error.message + (browserSaved ? " Your browser backup is still saved." : "") + " Retrying with the same details will reuse this request ID.";
      } else if (!dispatchAttempted) {
        status.textContent = "Studio could not reserve a recovery request. Your idea was not sent.";
      } else {
        pendingId = null;
        reusedDraft = null;
        const message = "Submission not confirmed. Your browser backup is saved. Reopen Founder Inbox to check the existing request; do not submit it again.";
        status.textContent = message;
        try {
          const resolved = await refresh();
          if (resolved.has(draft.requestId)) status.textContent = "Studio found the existing AI Org issue. Open its Maya conversation below.";
        } catch { /* keep the local backup even when the inbox cannot refresh */ }
      }
    } finally {
      submissionInFlight = false;
      updateDispatchControls();
    }
  };
})();
