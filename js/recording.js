/**
 * KAVACH-X Emergency Audio Recording Controller
 * Uses MediaRecorder API to securely capture ambient audio evidence
 */

const RecordingController = {
  mediaRecorder: null,
  audioChunks: [],
  recordingStartTime: null,
  recordingDurationSeconds: 0,
  timerInterval: null,
  isRecording: false,
  isProcessing: false,
  currentAudioBlob: null,
  currentAudioExtension: ".webm",
  previewUrl: null,
  audioContext: null,
  audioSource: null,
  audioAnalyser: null,
  audioMuteNode: null,
  meterFrame: null,
  startedFromFakeCall: false,
  fakeCallStartPending: false,
  stopAfterFakeCallStart: false,

  init() {
    const startBtn = document.getElementById("btn-start-recording");
    const stopBtn = document.getElementById("btn-stop-recording");
    const downloadBtn = document.getElementById("btn-download-recording");
    const saveVaultBtn = document.getElementById("btn-save-vault-recording");

    if (startBtn) startBtn.addEventListener("click", () => this.startRecording());
    if (stopBtn) stopBtn.addEventListener("click", () => this.stopRecording());
    if (downloadBtn) downloadBtn.addEventListener("click", () => this.downloadRecording());
    if (saveVaultBtn) saveVaultBtn.addEventListener("click", () => this.saveToVault());

    const fakeCallStartBtn = document.getElementById("btn-fake-call-record-start");
    const fakeCallStopBtn = document.getElementById("btn-fake-call-record-stop");
    const fakeCallDownloadBtn = document.getElementById("btn-fake-call-record-download");
    const fakeCallSaveBtn = document.getElementById("btn-fake-call-record-save");
    if (fakeCallStartBtn) {
      fakeCallStartBtn.addEventListener("click", async () => {
        this.startedFromFakeCall = true;
        this.fakeCallStartPending = true;
        this.startedFromFakeCall = await this.startRecording();
        this.fakeCallStartPending = false;
        if (this.stopAfterFakeCallStart) {
          this.stopAfterFakeCallStart = false;
          if (this.startedFromFakeCall && this.isRecording) {
            this.stopRecording();
          } else {
            this.startedFromFakeCall = false;
            this.updateFakeCallRecordingUI(false, "Recording did not start; microphone permission was not granted.");
          }
        }
      });
    }
    if (fakeCallStopBtn) {
      fakeCallStopBtn.addEventListener("click", () => {
        this.startedFromFakeCall = false;
        this.stopRecording();
      });
    }
    if (fakeCallDownloadBtn) fakeCallDownloadBtn.addEventListener("click", () => this.downloadRecording());
    if (fakeCallSaveBtn) fakeCallSaveBtn.addEventListener("click", () => this.saveToVault());
    if (fakeCallSaveBtn && !KavachApp.isAuthenticated()) {
      fakeCallSaveBtn.classList.add("d-none");
    }

    this.checkMicrophonePermission();

    // If on dashboard and authenticated, load user's saved audio recordings
    if (KavachApp.isAuthenticated() && document.getElementById("vault-recordings-list")) {
      this.loadUserRecordings();
    }
  },

  async checkMicrophonePermission() {
    if (!navigator.permissions || !navigator.permissions.query) return;

    try {
      const permission = await navigator.permissions.query({ name: "microphone" });
      this.updateMicrophonePermissionUI(permission.state);
      permission.addEventListener("change", () => {
        this.updateMicrophonePermissionUI(permission.state);
      });
    } catch (err) {
      console.warn("Could not read microphone permission state:", err.message);
    }
  },

  updateMicrophonePermissionUI(state) {
    const statusEl = document.getElementById("recording-permission-status");
    if (!statusEl) return;

    if (state === "denied") {
      statusEl.textContent = "Microphone blocked for this site. Use the site controls beside the address bar to allow it, then reload.";
      statusEl.classList.add("text-danger");
    } else if (state === "granted") {
      statusEl.textContent = "Microphone already allowed; recording starts without another prompt.";
      statusEl.classList.remove("text-danger");
    } else {
      statusEl.textContent = "Tap Record to request microphone access.";
      statusEl.classList.remove("text-danger");
    }
  },

  async startRecording() {
    if (this.isRecording || this.isProcessing) {
      KavachApp.showToast("A recording is already in progress or being converted.", "warning");
      return false;
    }

    let stream = null;
    try {
      if (!window.isSecureContext) {
        throw new Error("Microphone access requires http://localhost or an HTTPS address.");
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Audio recording is not supported in this browser.");
      }
      if (typeof MediaRecorder === "undefined") {
        throw new Error("Audio recording is not supported in this browser.");
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true
        }
      });
      this.audioChunks = [];
      this.recordingDurationSeconds = 0;

      const supportedTypes = [
        "audio/mp4;codecs=mp4a.40.2",
        "audio/mp4",
        "audio/ogg;codecs=opus",
        "audio/webm;codecs=opus",
        "audio/webm"
      ];
      const mimeType = supportedTypes.find(type => MediaRecorder.isTypeSupported(type)) || "";

      this.mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.audioChunks.push(event.data);
        }
      };

      this.mediaRecorder.onstop = () => {
        const mime = this.mediaRecorder.mimeType || (this.audioChunks[0] && this.audioChunks[0].type) || "audio/webm";
        this.currentAudioBlob = new Blob(this.audioChunks, { type: mime });
        this.currentAudioExtension = this.getFileExtension(mime);
        this.handleRecordingFinished();
        this.stopMicrophoneMeter();
        // Stop stream tracks
        stream.getTracks().forEach(t => t.stop());
      };

      this.mediaRecorder.start(250); // Slice every 250ms
      this.isRecording = true;
      this.recordingStartTime = Date.now();
      this.startMicrophoneMeter(stream);

      // UI state
      document.getElementById("btn-start-recording")?.classList.add("d-none");
      document.getElementById("btn-stop-recording")?.classList.remove("d-none");
      document.getElementById("recording-status-dot")?.classList.remove("d-none");
      document.getElementById("audio-playback-container")?.classList.add("d-none");
      this.updateFakeCallRecordingUI(true, "Recording ambient audio. Tap Stop to finish.");

      // Start live timer
      const timerDisplay = document.getElementById("recording-timer-display");
      this.timerInterval = setInterval(() => {
        const elapsedSecs = Math.floor((Date.now() - this.recordingStartTime) / 1000);
        const mins = String(Math.floor(elapsedSecs / 60)).padStart(2, "0");
        const secs = String(elapsedSecs % 60).padStart(2, "0");
        if (timerDisplay) timerDisplay.innerText = `${mins}:${secs}`;
      }, 1000);

      KavachApp.showToast("Microphone active: Recording ambient audio.", "info");
      return true;

    } catch (err) {
      if (stream) stream.getTracks().forEach(track => track.stop());
      console.error("Audio recording permission error:", err);
      const message = err.name === "NotAllowedError" || err.name === "PermissionDeniedError"
        ? "Microphone permission is blocked. Allow microphone access for this site in your browser settings, then try again."
        : err.message || "Could not start microphone recording.";
      this.updateFakeCallRecordingUI(false, `Not recording: ${message}`);
      const permissionStatus = document.getElementById("recording-permission-status");
      if (permissionStatus) {
        permissionStatus.textContent = message;
        permissionStatus.classList.add("text-danger");
      }
      KavachApp.showToast(message, "error");
      return false;
    }
  },

  getFileExtension(mimeType) {
    const mime = mimeType.split(";")[0].toLowerCase();
    const extensions = {
      "audio/mp4": ".m4a",
      "audio/ogg": ".ogg",
      "audio/wav": ".wav",
      "audio/mpeg": ".mp3",
      "audio/webm": ".webm"
    };
    return extensions[mime] || ".webm";
  },

  startMicrophoneMeter(stream) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      this.updateMicrophoneMeter(0, "Live microphone level is not supported in this browser.");
      return;
    }

    try {
      this.audioContext = new AudioContextConstructor();
      this.audioSource = this.audioContext.createMediaStreamSource(stream);
      this.audioAnalyser = this.audioContext.createAnalyser();
      this.audioMuteNode = this.audioContext.createGain();
      this.audioAnalyser.fftSize = 512;
      this.audioMuteNode.gain.value = 0;
      this.audioSource.connect(this.audioAnalyser);
      this.audioAnalyser.connect(this.audioMuteNode);
      this.audioMuteNode.connect(this.audioContext.destination);
      this.updateMicrophoneMeter(0, "Checking microphone input...");
      this.audioContext.resume().then(() => this.sampleMicrophoneLevel()).catch(err => {
        console.warn("Could not start microphone level meter:", err.message);
        this.updateMicrophoneMeter(0, "Recording active; live microphone level is unavailable.");
      });
    } catch (err) {
      console.warn("Could not start microphone level meter:", err.message);
      this.updateMicrophoneMeter(0, "Recording active; live microphone level is unavailable.");
    }
  },

  sampleMicrophoneLevel() {
    if (!this.audioAnalyser) return;

    const samples = new Uint8Array(this.audioAnalyser.fftSize);
    this.audioAnalyser.getByteTimeDomainData(samples);
    let squaredTotal = 0;
    for (const sample of samples) {
      const amplitude = (sample - 128) / 128;
      squaredTotal += amplitude * amplitude;
    }

    const rms = Math.sqrt(squaredTotal / samples.length);
    const decibels = rms > 0 ? 20 * Math.log10(rms) : -60;
    const level = Math.max(0, Math.min(100, Math.round(((decibels + 60) / 60) * 100)));
    const message = level > 6
      ? "Microphone is picking up sound."
      : "No sound detected. Check the selected input and its Windows microphone level.";
    this.updateMicrophoneMeter(level, message);
    this.meterFrame = requestAnimationFrame(() => this.sampleMicrophoneLevel());
  },

  updateMicrophoneMeter(level, message) {
    document.querySelectorAll(".recording-input-meter").forEach(meter => {
      meter.setAttribute("aria-valuenow", String(level));
    });
    document.querySelectorAll(".recording-input-meter-fill").forEach(fill => {
      fill.style.width = `${level}%`;
    });
    document.querySelectorAll(".recording-input-status").forEach(status => {
      status.textContent = message;
    });
  },

  stopMicrophoneMeter() {
    if (this.meterFrame !== null) {
      cancelAnimationFrame(this.meterFrame);
      this.meterFrame = null;
    }
    if (this.audioSource) {
      this.audioSource.disconnect();
      this.audioSource = null;
    }
    if (this.audioAnalyser) this.audioAnalyser.disconnect();
    if (this.audioMuteNode) this.audioMuteNode.disconnect();
    this.audioAnalyser = null;
    this.audioMuteNode = null;
    if (this.audioContext && this.audioContext.state !== "closed") {
      this.audioContext.close().catch(err => {
        console.warn("Could not close microphone level meter:", err.message);
      });
    }
    this.audioContext = null;
    this.updateMicrophoneMeter(0, "Microphone is off.");
  },

  updateFakeCallRecordingUI(isRecording, status) {
    const startBtn = document.getElementById("btn-fake-call-record-start");
    const stopBtn = document.getElementById("btn-fake-call-record-stop");
    const statusEl = document.getElementById("fake-call-recording-status");
    const statusDot = document.getElementById("fake-call-recording-dot");
    if (startBtn) startBtn.classList.toggle("d-none", isRecording);
    if (stopBtn) stopBtn.classList.toggle("d-none", !isRecording);
    if (startBtn) startBtn.disabled = this.isProcessing;
    const standardStartBtn = document.getElementById("btn-start-recording");
    if (standardStartBtn) standardStartBtn.disabled = this.isProcessing;
    if (statusDot) statusDot.classList.toggle("d-none", !isRecording);
    if (statusEl && status) statusEl.textContent = status;
  },

  stopRecording() {
    if (this.mediaRecorder && this.isRecording) {
      this.startedFromFakeCall = false;
      this.isProcessing = true;
      this.recordingDurationSeconds = this.recordingStartTime
        ? (Date.now() - this.recordingStartTime) / 1000
        : 0;
      this.mediaRecorder.stop();
      this.isRecording = false;

      if (this.timerInterval) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }

      document.getElementById("btn-stop-recording")?.classList.add("d-none");
      document.getElementById("btn-start-recording")?.classList.remove("d-none");
      document.getElementById("recording-status-dot")?.classList.add("d-none");
      this.updateFakeCallRecordingUI(false, "Converting recording to MP3...");
    }
  },

  async convertToMp3(audioBlob) {
    const formData = new FormData();
    formData.append("file", audioBlob, `recording${this.currentAudioExtension}`);
    const response = await fetch(`${API_BASE}/recordings/convert`, {
      method: "POST",
      body: formData
    });

    if (!response.ok) {
      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await response.json()
        : { detail: await response.text() };
      throw new Error(KavachApp.formatApiError(data, response.statusText || "MP3 conversion failed."));
    }

    const convertedBlob = await response.blob();
    if (!convertedBlob.size || convertedBlob.type !== "audio/mpeg") {
      throw new Error("The server returned an invalid MP3 file.");
    }
    return convertedBlob;
  },

  showRecordingPreview(audioBlob) {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = URL.createObjectURL(audioBlob);
    const audioPlayer = document.getElementById("recording-audio-preview");
    const playbackContainer = document.getElementById("audio-playback-container");

    if (audioPlayer) {
      audioPlayer.src = this.previewUrl;
    }
    if (playbackContainer) {
      playbackContainer.classList.remove("d-none");
    }
    const fakeCallPlayer = document.getElementById("fake-call-recording-preview");
    if (fakeCallPlayer) fakeCallPlayer.src = this.previewUrl;
    document.getElementById("fake-call-recording-playback")?.classList.remove("d-none");
  },

  async handleRecordingFinished() {
    if (!this.currentAudioBlob || !this.currentAudioBlob.size) {
      this.isProcessing = false;
      this.updateFakeCallRecordingUI(false, "No audio was captured. Check microphone permission and try again.");
      return;
    }

    const originalBlob = this.currentAudioBlob;
    try {
      this.updateFakeCallRecordingUI(false, "Converting recording to MP3...");
      this.currentAudioBlob = await this.convertToMp3(originalBlob);
      this.currentAudioExtension = ".mp3";
      this.showRecordingPreview(this.currentAudioBlob);
      this.updateFakeCallRecordingUI(false, "MP3 ready to preview, download, or save.");
      const permissionStatus = document.getElementById("recording-permission-status");
      if (permissionStatus) {
        permissionStatus.textContent = "Recording converted to MP3.";
        permissionStatus.classList.remove("text-danger");
      }
      KavachApp.showToast("Recording converted to MP3 and is ready to preview or save.", "success");
    } catch (err) {
      this.currentAudioBlob = originalBlob;
      this.currentAudioExtension = this.getFileExtension(originalBlob.type);
      this.showRecordingPreview(originalBlob);
      const message = `MP3 conversion failed. The original ${this.currentAudioExtension} recording is still available. ${err.message}`;
      this.updateFakeCallRecordingUI(false, message);
      const permissionStatus = document.getElementById("recording-permission-status");
      if (permissionStatus) {
        permissionStatus.textContent = message;
        permissionStatus.classList.add("text-danger");
      }
      console.error("MP3 conversion failed:", err);
      KavachApp.showToast(message, "error");
    } finally {
      this.isProcessing = false;
      this.updateFakeCallRecordingUI(false);
    }
  },

  downloadRecording() {
    if (!this.currentAudioBlob) {
      KavachApp.showToast("No active audio recording to download.", "warning");
      return;
    }

    const a = document.createElement("a");
    const objectUrl = URL.createObjectURL(this.currentAudioBlob);
    a.href = objectUrl;
    a.download = `KavachX_Evidence_${Date.now()}${this.currentAudioExtension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    KavachApp.showToast("Audio recording downloaded to your device.", "info");
  },

  async saveToVault() {
    if (!this.currentAudioBlob) return;
    if (!KavachApp.isAuthenticated()) {
      KavachApp.showToast("Sign in to save recordings to your personal vault.", "warning");
      return;
    }

    const saveBtn = document.getElementById("btn-save-vault-recording") ||
      document.getElementById("btn-fake-call-record-save");

    const formData = new FormData();
    formData.append("file", this.currentAudioBlob, `recording_${Date.now()}${this.currentAudioExtension}`);
    formData.append("duration", this.recordingDurationSeconds.toFixed(1));

    try {
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Saving...';
      }

      const res = await KavachApp.apiRequest("/recordings", {
        method: "POST",
        body: formData
      });

      KavachApp.showToast(res.message, "success");
      if (KavachApp.isAuthenticated()) {
        this.loadUserRecordings();
      }
    } catch (err) {
      KavachApp.showToast(`Vault upload failed: ${err.message}`, "error");
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="bi bi-cloud-arrow-up me-1"></i>Save to Vault';
      }
    }
  },

  async loadUserRecordings() {
    const listEl = document.getElementById("vault-recordings-list");
    if (!listEl) return;

    try {
      const recordings = await KavachApp.apiRequest("/recordings");
      if (recordings.length === 0) {
        listEl.innerHTML = `<div class="text-muted small text-center py-3">No audio evidence recordings saved yet.</div>`;
        return;
      }

      listEl.innerHTML = recordings.map(r => `
        <div class="d-flex align-items-center justify-content-between p-2 border-bottom">
          <div>
            <div class="fw-bold small text-dark"><i class="bi bi-file-earmark-music me-1 text-danger"></i> ${r.file_name || 'Evidence Clip'}</div>
            <div class="text-muted" style="font-size:0.75rem;">
              ${new Date(r.created_at).toLocaleString()} | ${(r.file_size / 1024).toFixed(1)} KB | ${r.duration}s
            </div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <audio controls src="${API_BASE.replace('/api', '')}${r.audio_url}" style="height:32px; width:180px;"></audio>
            <button class="btn btn-sm btn-outline-danger" onclick="RecordingController.deleteRecording(${r.id})">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </div>
      `).join("");
    } catch (err) {
      console.warn("Could not load user recordings:", err);
    }
  },

  async deleteRecording(id) {
    if (!confirm("Are you sure you want to delete this audio recording?")) return;
    try {
      await KavachApp.apiRequest(`/recordings/${id}`, { method: "DELETE" });
      KavachApp.showToast("Recording deleted.", "info");
      this.loadUserRecordings();
    } catch (err) {
      KavachApp.showToast(err.message, "error");
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  RecordingController.init();
});
