/**
 * Public safety guidance and authenticated support message submission.
 */

const SupportSection = {
  maxMessageLength: 5000,
  submitting: false,

  init() {
    const messageList = document.getElementById("my-support-messages-list");
    if (messageList) this.loadMyMessages(messageList);

    const guestPanel = document.getElementById("support-guest-panel");
    const userPanel = document.getElementById("support-user-panel");
    if (!guestPanel || !userPanel) return;

    const user = KavachApp.getUser();
    const isRegisteredUser = KavachApp.isAuthenticated() && user && user.role !== "admin";
    if (!isRegisteredUser) {
      guestPanel.classList.remove("d-none");
      this.configureReturnLinks(user && user.role === "admin");
      return;
    }

    guestPanel.classList.add("d-none");
    userPanel.classList.remove("d-none");
    this.bindMessageForm();
  },

  async loadMyMessages(container) {
    container.replaceChildren(this.createNotice("Loading your support messages...", "text-muted"));
    try {
      const result = await KavachApp.apiRequest("/v1/support/messages?limit=100");
      if (!result.messages.length) {
        const empty = this.createNotice("You have not sent a support message yet.", "text-muted");
        const link = document.createElement("a");
        link.href = "index.html#support-section";
        link.className = "d-inline-block mt-2";
        link.textContent = "Visit Safety & Support";
        empty.appendChild(link);
        container.replaceChildren(empty);
        return;
      }

      container.replaceChildren(...result.messages.map(message => this.createMessageCard(message)));
    } catch (error) {
      const notice = this.createNotice(
        error.message || "Your support messages could not be loaded.",
        "text-danger"
      );
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn btn-sm btn-outline-primary mt-2";
      retry.textContent = "Try again";
      retry.addEventListener("click", () => this.loadMyMessages(container));
      notice.appendChild(retry);
      container.replaceChildren(notice);
    }
  },

  createNotice(text, className) {
    const notice = document.createElement("p");
    notice.className = className;
    notice.textContent = text;
    return notice;
  },

  createMessageCard(message) {
    const card = document.createElement("article");
    card.className = "support-history-card";

    const header = document.createElement("div");
    header.className = "d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2";
    const reference = document.createElement("h4");
    reference.className = "h6 fw-bold mb-0";
    reference.textContent = message.reference_number;
    const status = document.createElement("span");
    status.className = `badge ${message.status === "Answered" ? "bg-success" : message.status === "Under Review" ? "bg-primary" : "bg-warning text-dark"}`;
    status.textContent = message.status;
    header.append(reference, status);

    const submitted = document.createElement("p");
    submitted.className = "small text-muted mb-2";
    submitted.textContent = `Submitted ${new Date(message.created_at).toLocaleString()}`;

    const original = document.createElement("p");
    original.className = "support-message-text mb-3";
    original.textContent = message.message;
    card.append(header, submitted, original);

    const response = document.createElement("div");
    response.className = message.admin_response
      ? "support-response-box"
      : "alert alert-light border small mb-0";
    if (message.admin_response) {
      const responseHeading = document.createElement("h5");
      responseHeading.className = "h6 fw-bold text-success";
      responseHeading.textContent = "Response from your Kavach-X support administrator";
      const responseText = document.createElement("p");
      responseText.className = "support-message-text mb-2";
      responseText.textContent = message.admin_response;
      const responseDate = document.createElement("p");
      responseDate.className = "small text-muted mb-0";
      responseDate.textContent = message.responded_at
        ? `Responded ${new Date(message.responded_at).toLocaleString()}`
        : "";
      response.append(responseHeading, responseText, responseDate);
    } else {
      response.textContent = "Your message is being reviewed. You will be able to see the response here once it is available.";
    }
    card.appendChild(response);
    return card;
  },

  configureReturnLinks(isAdmin) {
    const copy = document.getElementById("support-guest-copy");
    const links = document.getElementById("support-auth-links");
    if (isAdmin) {
      if (copy) {
        copy.textContent = "The secure message form is available to registered user accounts. The public safety guidance remains available here.";
      }
      if (links) links.classList.add("d-none");
      return;
    }

    const returnTo = "index.html#support-section";
    const query = `?returnTo=${encodeURIComponent(returnTo)}`;
    const registerLink = document.getElementById("support-register-link");
    const loginLink = document.getElementById("support-login-link");
    if (registerLink) registerLink.href = `register.html${query}`;
    if (loginLink) loginLink.href = `login.html${query}`;
  },

  bindMessageForm() {
    const form = document.getElementById("support-message-form");
    const input = document.getElementById("support-message-input");
    if (!form || !input) return;

    input.addEventListener("input", () => this.updateCounter(input));
    form.addEventListener("submit", event => this.submitMessage(event, form, input));
    this.updateCounter(input);
  },

  updateCounter(input) {
    const counter = document.getElementById("support-message-counter");
    if (counter) counter.textContent = `${input.value.length} / ${this.maxMessageLength} characters`;
  },

  setFeedback(message, kind) {
    const feedback = document.getElementById("support-message-feedback");
    if (!feedback) return;
    feedback.className = `alert alert-${kind} mt-3`;
    feedback.textContent = message;
  },

  async submitMessage(event, form, input) {
    event.preventDefault();
    if (this.submitting) return;

    const message = input.value.trim();
    if (message.length < 10) {
      this.setFeedback("Please enter at least 10 non-whitespace characters.", "warning");
      input.focus();
      return;
    }

    const submitButton = document.getElementById("support-message-submit");
    this.submitting = true;
    if (submitButton) submitButton.disabled = true;
    this.setFeedback("Submitting your message...", "info");

    try {
      const result = await KavachApp.apiRequest("/v1/support/messages", {
        method: "POST",
        body: JSON.stringify({ message })
      });

      input.value = "";
      this.updateCounter(input);
      const feedback = document.getElementById("support-message-feedback");
      if (feedback) {
        feedback.className = "alert alert-success mt-3";
        const confirmation = document.createElement("p");
        confirmation.className = "mb-2";
        confirmation.textContent = "Your message has been submitted successfully. Our support administrator will review it. You can check the response from your account.";
        const reference = document.createElement("p");
        reference.className = "mb-0 fw-semibold";
        reference.textContent = `Reference number: ${result.reference_number}`;
        const dashboardLink = document.createElement("a");
        dashboardLink.className = "btn btn-sm btn-outline-success mt-2";
        dashboardLink.href = "dashboard.html#support-messages-section";
        dashboardLink.textContent = "View My Support Messages";
        feedback.replaceChildren(confirmation, reference, dashboardLink);
      }
      form.reset();
    } catch (error) {
      this.setFeedback(error.message || "Your message could not be submitted. Please try again.", "danger");
    } finally {
      this.submitting = false;
      if (submitButton) submitButton.disabled = false;
    }
  }
};

document.addEventListener("DOMContentLoaded", () => SupportSection.init());
