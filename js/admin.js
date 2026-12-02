/**
 * KAVACH-X Administrator Control Center
 * Secure incident monitoring, user auditing, volunteer vetting, and audio vault
 */

const AdminController = {
  activeTab: "overview",
  recordingObjectUrls: [],
  supportPageOffset: 0,
  supportPageLimit: 20,
  activeSupportMessageId: null,
  supportEventsBound: false,

  init() {
    const adminLoginForm = document.getElementById("admin-login-form");
    if (adminLoginForm) this.bindAdminLogin(adminLoginForm);

    const dashboard = document.getElementById("admin-dashboard-view");
    if (!dashboard) return;
    if (!KavachApp.isAuthenticated() || !KavachApp.isAdmin()) {
      dashboard.classList.add("d-none");
      document.getElementById("admin-login-view")?.classList.remove("d-none");
      return;
    }

    document.getElementById("admin-login-view")?.classList.add("d-none");
    dashboard.classList.remove("d-none");
    this.bindDashboardEvents();
    this.loadDashboardData();
  },

  bindAdminLogin(form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = form.querySelector("button[type='submit']");
      const email = document.getElementById("admin-email").value.trim();
      const password = document.getElementById("admin-password").value;

      try {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Authenticating Administrator...';

        const data = await KavachApp.apiRequest("/admin/login", {
          method: "POST",
          body: JSON.stringify({ email, password })
        });

        KavachApp.clearAuth();
        KavachApp.setToken(data.access_token);
        KavachApp.setUser({
          id: data.user_id,
          email: data.email,
          full_name: data.full_name,
          role: data.role
        });

        KavachApp.showToast("Administrator authenticated successfully.", "success");
        setTimeout(() => {
          // Hide login view, show admin dashboard view
          document.getElementById("admin-login-view")?.classList.add("d-none");
          document.getElementById("admin-dashboard-view")?.classList.remove("d-none");
          AdminController.bindDashboardEvents();
          AdminController.loadDashboardData();
        }, 500);

      } catch (err) {
        KavachApp.showToast(`Admin Login Failed: ${err.message}`, "error");
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-shield-lock-fill me-2"></i>Authenticate Admin Portal';
      }
    });
  },

  bindDashboardEvents() {
    // Sidebar navigation tabs
    const navItems = document.querySelectorAll(".admin-nav-item");
    navItems.forEach(item => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        navItems.forEach(n => n.classList.remove("active"));
        item.classList.add("active");
        const tab = item.getAttribute("data-tab");
        this.switchTab(tab);
      });
    });

    // Seed Demo Data Button
    const seedBtn = document.getElementById("btn-seed-demo-data");
    if (seedBtn) {
      seedBtn.addEventListener("click", () => this.seedDemoData());
    }

    const crimeSyncBtn = document.getElementById("btn-admin-crime-sync");
    if (crimeSyncBtn) {
      crimeSyncBtn.addEventListener("click", () => this.syncCrimeData());
    }

    this.bindSupportEvents();

    // Refresh Data Button
    const refreshBtn = document.getElementById("btn-admin-refresh");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => this.loadDashboardData());
    }

    // Logout
    const logoutBtn = document.getElementById("admin-logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        KavachApp.clearAuth();
        KavachApp.showToast("Admin signed out.", "info");
        setTimeout(() => window.location.reload(), 400);
      });
    }
  },

  switchTab(tab) {
    this.activeTab = tab;
    document.querySelectorAll(".admin-tab-pane").forEach(pane => pane.classList.add("d-none"));
    const activePane = document.getElementById(`tab-pane-${tab}`);
    if (activePane) activePane.classList.remove("d-none");

    if (tab === "overview") this.loadOverviewStats();
    if (tab === "sos") this.loadSOSRecords();
    if (tab === "users") this.loadUsersList();
    if (tab === "volunteers") this.loadVolunteersList();
    if (tab === "recordings") this.loadRecordingsList();
    if (tab === "activity") this.loadRecentActivity();
    if (tab === "support") this.loadSupportMessages();
  },

  bindSupportEvents() {
    if (this.supportEventsBound) return;
    this.supportEventsBound = true;

    document.getElementById("support-status-filter")?.addEventListener("change", () => {
      this.supportPageOffset = 0;
      this.loadSupportMessages();
    });
    document.getElementById("admin-support-prev")?.addEventListener("click", () => {
      this.supportPageOffset = Math.max(0, this.supportPageOffset - this.supportPageLimit);
      this.loadSupportMessages();
    });
    document.getElementById("admin-support-next")?.addEventListener("click", () => {
      this.supportPageOffset += this.supportPageLimit;
      this.loadSupportMessages();
    });
    document.getElementById("admin-support-messages-body")?.addEventListener("click", event => {
      const button = event.target.closest?.("[data-support-message-id]");
      if (button) this.openSupportMessage(Number(button.dataset.supportMessageId));
    });
    document.getElementById("admin-support-response-form")?.addEventListener("submit", event => {
      this.submitSupportResponse(event);
    });
    document.getElementById("admin-support-mark-review")?.addEventListener("click", () => {
      this.markSupportMessageUnderReview();
    });
  },

  async loadDashboardData() {
    await Promise.all([
      this.loadOverviewStats(),
      this.loadSOSRecords(),
      this.loadUsersList(),
      this.loadVolunteersList(),
      this.loadRecordingsList(),
      this.loadRecentActivity()
    ]);
  },

  async loadOverviewStats() {
    try {
      const stats = await KavachApp.apiRequest("/admin/dashboard");
      
      const userCountEl = document.getElementById("stat-total-users");
      const sosCountEl = document.getElementById("stat-total-sos");
      const activeSosEl = document.getElementById("stat-active-sos");
      const recsCountEl = document.getElementById("stat-total-recordings");
      const volsCountEl = document.getElementById("stat-total-volunteers");
      const pendingVolsEl = document.getElementById("stat-pending-volunteers");
      const demoBadgeEl = document.getElementById("admin-demo-badge");

      if (userCountEl) userCountEl.innerText = stats.total_users;
      if (sosCountEl) sosCountEl.innerText = stats.total_sos_attempts;
      if (activeSosEl) activeSosEl.innerText = stats.active_sos;
      if (recsCountEl) recsCountEl.innerText = stats.total_recordings;
      if (volsCountEl) volsCountEl.innerText = stats.total_volunteers;
      if (pendingVolsEl) pendingVolsEl.innerText = stats.pending_volunteers;

      if (demoBadgeEl) {
        demoBadgeEl.innerText = `Demo Mode Active (Session: ${stats.app_session_id})`;
      }
    } catch (err) {
      console.warn("Could not load admin stats:", err);
    }
  },

  async loadSOSRecords() {
    const tableBody = document.getElementById("admin-sos-table-body");
    if (!tableBody) return;

    try {
      tableBody.innerHTML = `<tr><td colspan="7" class="text-center py-3"><span class="spinner-border spinner-border-sm text-danger"></span> Loading incidents...</td></tr>`;
      const records = await KavachApp.apiRequest("/admin/sos-records");

      if (records.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No emergency incidents recorded in current demo session.</td></tr>`;
        return;
      }

      tableBody.innerHTML = records.map(r => `
        <tr>
          <td><span class="badge bg-light text-dark border">#${r.id}</span></td>
          <td>
            <div class="fw-bold text-dark">${r.user_name || 'Guest User'}</div>
            <div class="small text-muted">${r.user_phone || 'N/A'}</div>
          </td>
          <td>
            <div class="small text-dark">${r.location_address || 'GPS Coordinates'}</div>
            ${r.latitude ? `<div class="text-muted" style="font-size:0.75rem;">(${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}) &bull; <a href="https://www.google.com/maps?q=${r.latitude},${r.longitude}" target="_blank">Map</a></div>` : ''}
          </td>
          <td><span class="badge ${r.status === 'ACTIVE' ? 'badge-status-active' : 'badge-status-resolved'}">${r.status}</span></td>
          <td><span class="badge bg-secondary-subtle text-dark">${r.emergency_type || 'GENERAL_SOS'}</span></td>
          <td class="small text-muted">${new Date(r.created_at).toLocaleString()}</td>
          <td>
            ${r.status === 'ACTIVE' ? `
              <button class="btn btn-sm btn-success" onclick="AdminController.updateSOSStatus(${r.id}, 'RESOLVED')">
                <i class="bi bi-check2-circle me-1"></i>Resolve
              </button>
            ` : `
              <button class="btn btn-sm btn-outline-secondary" onclick="AdminController.updateSOSStatus(${r.id}, 'ACTIVE')">
                Reopen
              </button>
            `}
          </td>
        </tr>
      `).join("");

    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="7" class="text-danger py-3">${err.message}</td></tr>`;
    }
  },

  async updateSOSStatus(sosId, newStatus) {
    try {
      await KavachApp.apiRequest(`/sos/${sosId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus, notes: `Status changed by Admin to ${newStatus}` })
      });
      KavachApp.showToast(`SOS #${sosId} updated to ${newStatus}`, "success");
      this.loadDashboardData();
    } catch (err) {
      KavachApp.showToast(err.message, "error");
    }
  },

  async loadUsersList() {
    const tableBody = document.getElementById("admin-users-table-body");
    if (!tableBody) return;

    try {
      const users = await KavachApp.apiRequest("/admin/users");
      tableBody.innerHTML = users.map(u => `
        <tr>
          <td><span class="badge bg-light text-dark border">#${u.id}</span></td>
          <td class="fw-bold">${u.full_name}</td>
          <td>${u.email}</td>
          <td>${u.phone}</td>
          <td><span class="badge bg-info-subtle text-dark">${u.verified_contacts_count}/${u.contacts_count} Verified</span></td>
          <td><span class="badge bg-danger-subtle text-danger">${u.sos_count} alerts</span></td>
          <td class="small text-muted">${new Date(u.created_at).toLocaleDateString()}</td>
        </tr>
      `).join("");
    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="7" class="text-danger">${err.message}</td></tr>`;
    }
  },

  async loadVolunteersList() {
    const tableBody = document.getElementById("admin-volunteers-table-body");
    if (!tableBody) return;

    try {
      const volunteers = await KavachApp.apiRequest("/admin/volunteers");
      tableBody.innerHTML = volunteers.map(v => `
        <tr>
          <td><span class="badge bg-light text-dark border">#${v.id}</span></td>
          <td class="fw-bold">${v.name}</td>
          <td><a href="tel:${v.phone}">${v.phone}</a></td>
          <td>${v.area}</td>
          <td>
            <span class="badge ${v.is_approved ? 'bg-success' : 'bg-warning text-dark'}">
              ${v.is_approved ? 'Approved' : 'Pending Approval'}
            </span>
          </td>
          <td>
            <span class="badge ${v.is_available ? 'bg-primary' : 'bg-secondary'}">
              ${v.is_available ? 'Available' : 'Busy'}
            </span>
          </td>
          <td>
            ${!v.is_approved ? `
              <button class="btn btn-sm btn-success me-1" onclick="AdminController.setVolunteerApproval(${v.id}, true)">
                <i class="bi bi-check-lg"></i> Approve
              </button>
            ` : `
              <button class="btn btn-sm btn-outline-danger me-1" onclick="AdminController.setVolunteerApproval(${v.id}, false)">
                Revoke
              </button>
            `}
          </td>
        </tr>
      `).join("");
    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="7" class="text-danger">${err.message}</td></tr>`;
    }
  },

  async setVolunteerApproval(id, approve) {
    try {
      await KavachApp.apiRequest(`/admin/volunteers/${id}/approve`, {
        method: "PATCH",
        body: JSON.stringify({ is_approved: approve })
      });
      KavachApp.showToast(`Volunteer ${approve ? 'Approved' : 'Revoked'}.`, "success");
      this.loadVolunteersList();
      this.loadOverviewStats();
    } catch (err) {
      KavachApp.showToast(err.message, "error");
    }
  },

  async loadRecordingsList() {
    const tableBody = document.getElementById("admin-recordings-table-body");
    if (!tableBody) return;

    try {
      this.recordingObjectUrls.forEach(url => URL.revokeObjectURL(url));
      this.recordingObjectUrls = [];
      const recs = await KavachApp.apiRequest("/admin/recordings");
      if (recs.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">No audio evidence recordings submitted yet.</td></tr>`;
        return;
      }
      tableBody.innerHTML = recs.map(r => `
        <tr>
          <td><span class="badge bg-light text-dark border">#${r.id}</span></td>
          <td>${r.file_name || 'Evidence Audio'}</td>
          <td><span class="badge bg-dark">${r.duration}s</span></td>
          <td>${(r.file_size / 1024).toFixed(1)} KB</td>
          <td class="small text-muted">${new Date(r.created_at).toLocaleString()}</td>
          <td>
            <audio controls data-recording-url="${r.audio_url}" class="admin-audio-player"></audio>
          </td>
        </tr>
      `).join("");
      tableBody.querySelectorAll("audio[data-recording-url]").forEach(audio => {
        this.loadRecordingAudio(audio).catch(err => {
          const message = document.createElement("span");
          message.className = "small text-danger";
          message.textContent = `Audio unavailable: ${err.message}`;
          audio.replaceWith(message);
        });
      });
    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="6" class="text-danger">${err.message}</td></tr>`;
    }
  },

  async loadRecordingAudio(audio) {
    const response = await fetch(`${API_BASE.replace(/\/api$/, "")}${audio.dataset.recordingUrl}`, {
      headers: { Authorization: `Bearer ${KavachApp.getToken()}` }
    });
    if (!response.ok) {
      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json") ? await response.json() : null;
      throw new Error(KavachApp.formatApiError(data, response.statusText || "Audio request failed."));
    }

    const objectUrl = URL.createObjectURL(await response.blob());
    this.recordingObjectUrls.push(objectUrl);
    audio.src = objectUrl;
  },

  escapeHTML(value) {
    const element = document.createElement("span");
    element.textContent = value == null ? "" : String(value);
    return element.innerHTML;
  },

  async loadRecentActivity() {
    const tableBody = document.getElementById("admin-activity-table-body");
    if (!tableBody) return;

    try {
      tableBody.innerHTML = `<tr><td colspan="5" class="text-center py-3"><span class="spinner-border spinner-border-sm"></span> Loading recent activity...</td></tr>`;
      const activities = await KavachApp.apiRequest("/admin/activity");
      if (activities.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">No recorded activity yet.</td></tr>`;
        return;
      }

      tableBody.innerHTML = activities.map(activity => `
        <tr>
          <td><span class="badge bg-secondary">${this.escapeHTML(activity.type.split("_").join(" "))}</span></td>
          <td class="fw-bold">${this.escapeHTML(activity.title)}</td>
          <td>${this.escapeHTML(activity.description)}</td>
          <td><span class="badge ${activity.status === "ACTIVE" || activity.status === "Pending" ? "bg-warning text-dark" : "bg-light text-dark"}">${this.escapeHTML(activity.status || "Recorded")}</span></td>
          <td class="small text-muted">${new Date(activity.created_at).toLocaleString()}</td>
        </tr>
      `).join("");
    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="5" class="text-danger py-3">${err.message}</td></tr>`;
    }
  },

  async loadSupportMessages() {
    const tableBody = document.getElementById("admin-support-messages-body");
    const pageInfo = document.getElementById("admin-support-page-info");
    const previous = document.getElementById("admin-support-prev");
    const next = document.getElementById("admin-support-next");
    if (!tableBody) return;

    const row = document.createElement("tr");
    const loadingCell = document.createElement("td");
    loadingCell.colSpan = 6;
    loadingCell.className = "text-muted text-center py-3";
    loadingCell.textContent = "Loading support messages...";
    row.appendChild(loadingCell);
    tableBody.replaceChildren(row);

    try {
      const params = new URLSearchParams({
        limit: String(this.supportPageLimit),
        offset: String(this.supportPageOffset)
      });
      const statusFilter = document.getElementById("support-status-filter")?.value;
      if (statusFilter) params.set("status", statusFilter);
      const result = await KavachApp.apiRequest(`/v1/admin/support/messages?${params}`);

      tableBody.replaceChildren();
      if (!result.messages.length) {
        const emptyRow = document.createElement("tr");
        const emptyCell = document.createElement("td");
        emptyCell.colSpan = 6;
        emptyCell.className = "text-center text-muted py-4";
        emptyCell.textContent = "No support messages match this filter.";
        emptyRow.appendChild(emptyCell);
        tableBody.appendChild(emptyRow);
      } else {
        result.messages.forEach(message => {
          const messageRow = document.createElement("tr");
          const referenceCell = document.createElement("td");
          referenceCell.className = "font-monospace small fw-semibold";
          referenceCell.textContent = message.reference_number;
          const userCell = document.createElement("td");
          const userName = document.createElement("div");
          userName.className = "fw-semibold";
          userName.textContent = message.user_name;
          const userEmail = document.createElement("div");
          userEmail.className = "small text-muted";
          userEmail.textContent = message.user_email;
          userCell.append(userName, userEmail);
          const dateCell = document.createElement("td");
          dateCell.className = "small";
          dateCell.textContent = new Date(message.created_at).toLocaleString();
          const previewCell = document.createElement("td");
          previewCell.className = "support-message-text";
          previewCell.textContent = message.message.length > 140
            ? `${message.message.slice(0, 140)}…`
            : message.message;
          const statusCell = document.createElement("td");
          const statusBadge = document.createElement("span");
          statusBadge.className = `badge ${message.status === "Answered" ? "bg-success" : message.status === "Under Review" ? "bg-primary" : "bg-warning text-dark"}`;
          statusBadge.textContent = message.status;
          statusCell.appendChild(statusBadge);
          const actionCell = document.createElement("td");
          const viewButton = document.createElement("button");
          viewButton.type = "button";
          viewButton.className = "btn btn-sm btn-outline-primary text-nowrap";
          viewButton.dataset.supportMessageId = String(message.id);
          viewButton.textContent = message.status === "Answered" ? "View" : "View / Respond";
          actionCell.appendChild(viewButton);
          messageRow.append(referenceCell, userCell, dateCell, previewCell, statusCell, actionCell);
          tableBody.appendChild(messageRow);
        });
      }

      const first = result.total ? this.supportPageOffset + 1 : 0;
      const last = Math.min(this.supportPageOffset + result.messages.length, result.total);
      if (pageInfo) pageInfo.textContent = `Showing ${first}–${last} of ${result.total}`;
      if (previous) previous.disabled = this.supportPageOffset === 0;
      if (next) next.disabled = this.supportPageOffset + this.supportPageLimit >= result.total;
    } catch (error) {
      const errorRow = document.createElement("tr");
      const errorCell = document.createElement("td");
      errorCell.colSpan = 6;
      errorCell.className = "text-danger text-center py-3";
      errorCell.textContent = `Support messages could not be loaded: ${error.message}`;
      errorRow.appendChild(errorCell);
      tableBody.replaceChildren(errorRow);
      if (pageInfo) pageInfo.textContent = "Unable to load messages";
      if (previous) previous.disabled = true;
      if (next) next.disabled = true;
    }
  },

  async openSupportMessage(messageId) {
    this.activeSupportMessageId = messageId;
    const modalElement = document.getElementById("admin-support-message-modal");
    document.getElementById("admin-support-modal-title").textContent = "Loading support message";
    document.getElementById("admin-support-modal-meta").textContent = "";
    document.getElementById("admin-support-modal-message").textContent = "";
    document.getElementById("admin-support-modal-response").textContent = "";
    document.getElementById("admin-support-existing-response").classList.add("d-none");
    document.getElementById("admin-support-response-form").classList.add("d-none");
    document.getElementById("admin-support-mark-review").classList.add("d-none");
    if (modalElement) bootstrap.Modal.getOrCreateInstance(modalElement).show();
    await this.loadSupportMessageDetails(messageId);
  },

  async loadSupportMessageDetails(messageId) {
    const feedback = document.getElementById("admin-support-modal-feedback");
    const responseForm = document.getElementById("admin-support-response-form");
    const markReview = document.getElementById("admin-support-mark-review");
    const existingResponse = document.getElementById("admin-support-existing-response");
    if (feedback) feedback.textContent = "Loading message...";

    try {
      const message = await KavachApp.apiRequest(`/v1/admin/support/messages/${messageId}`);
      document.getElementById("admin-support-modal-title").textContent = message.reference_number;
      document.getElementById("admin-support-modal-meta").textContent =
        `${message.user_name} · ${message.user_email} · ${new Date(message.created_at).toLocaleString()} · ${message.status}`;
      document.getElementById("admin-support-modal-message").textContent = message.message;
      const answered = message.status === "Answered";
      existingResponse.classList.toggle("d-none", !answered);
      if (answered) {
        document.getElementById("admin-support-modal-response").textContent = message.admin_response || "";
        document.getElementById("admin-support-response-meta").textContent = message.responded_at
          ? `Responded ${new Date(message.responded_at).toLocaleString()}`
          : "";
      } else {
        document.getElementById("admin-support-modal-response").textContent = "";
        document.getElementById("admin-support-response-meta").textContent = "";
      }
      responseForm.classList.toggle("d-none", answered);
      responseForm.reset();
      markReview.classList.toggle("d-none", message.status !== "Pending");
      if (feedback) {
        feedback.className = "small";
        feedback.textContent = "";
      }
    } catch (error) {
      if (feedback) {
        feedback.className = "small text-danger";
        feedback.textContent = `Message could not be loaded: ${error.message}`;
      }
    }
  },

  async markSupportMessageUnderReview() {
    const messageId = this.activeSupportMessageId;
    if (!messageId) return;
    const markButton = document.getElementById("admin-support-mark-review");
    const feedback = document.getElementById("admin-support-modal-feedback");
    try {
      markButton.disabled = true;
      await KavachApp.apiRequest(`/v1/admin/support/messages/${messageId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Under Review" })
      });
      if (feedback) {
        feedback.className = "small text-success";
        feedback.textContent = "Message marked Under Review.";
      }
      await this.loadSupportMessageDetails(messageId);
      await this.loadSupportMessages();
    } catch (error) {
      if (feedback) {
        feedback.className = "small text-danger";
        feedback.textContent = `Status could not be updated: ${error.message}`;
      }
    } finally {
      markButton.disabled = false;
    }
  },

  async submitSupportResponse(event) {
    event.preventDefault();
    const messageId = this.activeSupportMessageId;
    const input = document.getElementById("admin-support-response-input");
    const submitButton = document.getElementById("admin-support-response-submit");
    const feedback = document.getElementById("admin-support-modal-feedback");
    const response = input.value.trim();
    if (!response) {
      if (feedback) {
        feedback.className = "small text-danger";
        feedback.textContent = "Enter a response before submitting.";
      }
      input.focus();
      return;
    }
    if (!messageId || submitButton.disabled) return;

    submitButton.disabled = true;
    if (feedback) {
      feedback.className = "small text-muted";
      feedback.textContent = "Saving response...";
    }
    try {
      await KavachApp.apiRequest(`/v1/admin/support/messages/${messageId}/respond`, {
        method: "POST",
        body: JSON.stringify({ admin_response: response })
      });
      input.value = "";
      if (feedback) {
        feedback.className = "small text-success";
        feedback.textContent = "Response saved and made available to the user.";
      }
      await this.loadSupportMessageDetails(messageId);
      await this.loadSupportMessages();
    } catch (error) {
      if (feedback) {
        feedback.className = "small text-danger";
        feedback.textContent = `Response could not be saved: ${error.message}`;
      }
    } finally {
      submitButton.disabled = false;
    }
  },

  async syncCrimeData() {
    const syncBtn = document.getElementById("btn-admin-crime-sync");
    try {
      if (syncBtn) {
        syncBtn.disabled = true;
        syncBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Syncing NCRB...';
      }
      const result = await KavachApp.apiRequest(
        `${API_BASE.replace(/\/api$/, "")}/api/v1/admin/crime/sync`,
        { method: "POST" }
      );
      KavachApp.showToast(
        `NCRB sync ${result.status}: ${result.records_inserted} inserted, `
          + `${result.records_updated} updated, ${result.records_rejected} rejected.`,
        result.records_rejected ? "warning" : "success"
      );
    } catch (err) {
      KavachApp.showToast(`NCRB sync failed: ${err.message}`, "error");
    } finally {
      if (syncBtn) {
        syncBtn.disabled = false;
        syncBtn.innerHTML = '<i class="bi bi-cloud-download me-1"></i>Sync NCRB Data';
      }
    }
  },

  async seedDemoData() {
    const seedBtn = document.getElementById("btn-seed-demo-data");
    try {
      if (seedBtn) {
        seedBtn.disabled = true;
        seedBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Seeding...';
      }
      await KavachApp.apiRequest("/admin/seed-demo", { method: "POST" });
      KavachApp.showToast("Demonstration data seeded successfully!", "success");
      this.loadDashboardData();
    } catch (err) {
      KavachApp.showToast(`Seeding error: ${err.message}`, "error");
    } finally {
      if (seedBtn) {
        seedBtn.disabled = false;
        seedBtn.innerHTML = '<i class="bi bi-database-fill-gear me-1"></i>Seed Demo Incidents';
      }
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  AdminController.init();
});
