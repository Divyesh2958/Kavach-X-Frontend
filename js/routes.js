/**
 * KAVACH-X Safe Navigation & Route Advisory Controller
 * Interactive Leaflet Map & Safety Corridor Evaluation
 */

const SafeRoutesController = {
  map: null,
  markersLayer: null,
  routePolyline: null,
  userLocation: { lat: null, lng: null },
  crimeAreas: [],

  init() {
    this.acquireLocation();
    this.bindEvents();
    this.loadCrimeStatisticsPanel();
  },

  async acquireLocation() {
    const originInput = document.getElementById("route-origin-display");
    try {
      const location = await KavachApp.getCurrentLocation();
      this.userLocation.lat = location.latitude;
      this.userLocation.lng = location.longitude;
      if (originInput) {
        originInput.value = `Current Location (${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)})`;
      }
      if (this.map) {
        this.map.setView([this.userLocation.lat, this.userLocation.lng], 13);
      }
      return true;
    } catch (err) {
      if (originInput) {
        originInput.value = "Location unavailable — allow access and try again";
      }
      console.warn("Could not acquire current location:", err.message);
      return false;
    }
  },

  initMap() {
    const mapContainer = document.getElementById("safe-route-map");
    if (!mapContainer || this.map || this.userLocation.lat === null || this.userLocation.lng === null) return;

    // Initialize Leaflet map
    this.map = L.map("safe-route-map").setView([this.userLocation.lat, this.userLocation.lng], 13);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(this.map);

    this.markersLayer = L.layerGroup().addTo(this.map);

    // Initial user marker
    L.marker([this.userLocation.lat, this.userLocation.lng])
      .addTo(this.markersLayer)
      .bindPopup("<strong>Your Current Location</strong>")
      .openPopup();
  },

  bindEvents() {
    const routeForm = document.getElementById("safe-route-form");
    if (routeForm) {
      routeForm.addEventListener("submit", (e) => this.handleCalculateRoutes(e));
    }
    document.getElementById("ncrb-area-select")?.addEventListener("change", () => {
      this.loadSelectedCrimeStatistics();
    });
    document.getElementById("ncrb-year-select")?.addEventListener("change", () => {
      this.loadSelectedCrimeStatistics();
    });
  },

  crimeApiBase() {
    return `${API_BASE.replace(/\/api$/, "")}/api/v1`;
  },

  async loadCrimeStatisticsPanel() {
    const statusEl = document.getElementById("ncrb-integration-status");
    const content = document.getElementById("ncrb-statistics-content");
    if (!statusEl || !content) return;

    try {
      const state = await KavachApp.apiRequest(`${this.crimeApiBase()}/crime/status`);
      statusEl.textContent = state.data_available && !state.configured
        ? "NCRB API is not configured for new syncs; displaying previously retrieved official data."
        : state.message;
      statusEl.className = `alert py-2 small ${state.data_available ? "alert-info" : "alert-secondary"}`;
      if (!state.data_available) {
        if (!state.configured) {
          statusEl.textContent = "Official NCRB crime statistics are not configured yet.";
        }
        return;
      }

      content.classList.remove("d-none");
      const [areas, coverage, sources] = await Promise.all([
        KavachApp.apiRequest(`${this.crimeApiBase()}/crime/areas?limit=2000`),
        KavachApp.apiRequest(`${this.crimeApiBase()}/crime/coverage`),
        KavachApp.apiRequest(`${this.crimeApiBase()}/crime/sources`)
      ]);
      this.crimeAreas = areas;
      this.populateCrimeAreaOptions(areas);
      this.populateCrimeYearOptions(coverage.years || []);
      this.renderCrimeCoverage(coverage);
      this.renderCrimeSources(sources);
      await this.loadSelectedCrimeStatistics();
    } catch (err) {
      statusEl.textContent = `Official crime statistics could not be loaded: ${err.message}`;
      statusEl.className = "alert alert-danger py-2 small";
    }
  },

  populateCrimeAreaOptions(areas) {
    const select = document.getElementById("ncrb-area-select");
    if (!select) return;
    select.replaceChildren(new Option("Select an area with published data", ""));
    areas.forEach(area => {
      const option = new Option("", String(area.id));
      const label = [area.area_name, area.area_type, area.state].filter(Boolean).join(" · ");
      option.textContent = label;
      select.appendChild(option);
    });
    select.disabled = areas.length === 0;
  },

  populateCrimeYearOptions(years) {
    const select = document.getElementById("ncrb-year-select");
    if (!select) return;
    select.replaceChildren(new Option("Select a year", ""));
    [...years].sort((a, b) => b - a).forEach(year => {
      select.appendChild(new Option(String(year), String(year)));
    });
    if (years.length) select.value = String([...years].sort((a, b) => b - a)[0]);
    select.disabled = years.length === 0;
  },

  async loadSelectedCrimeStatistics() {
    const areaSelect = document.getElementById("ncrb-area-select");
    const yearSelect = document.getElementById("ncrb-year-select");
    const tableBody = document.getElementById("ncrb-statistics-body");
    const areaStatus = document.getElementById("ncrb-area-status");
    if (!areaSelect || !yearSelect || !tableBody || !areaStatus) return;

    const areaId = areaSelect.value;
    const year = yearSelect.value;
    if (!areaId || !year) {
      tableBody.innerHTML = '<tr><td colspan="4" class="small text-muted">Select an area and reporting year.</td></tr>';
      areaStatus.textContent = "";
      return;
    }

    const selectedArea = this.crimeAreas.find(area => String(area.id) === areaId);
    areaStatus.textContent = selectedArea
      ? `Official data for ${[selectedArea.area_name, selectedArea.area_type, selectedArea.state].filter(Boolean).join(" · ")} (${year})`
      : `Official data for selected area (${year})`;
    tableBody.innerHTML = '<tr><td colspan="4" class="small text-muted">Loading official records...</td></tr>';

    try {
      const result = await KavachApp.apiRequest(
        `${this.crimeApiBase()}/crime/statistics?area_id=${encodeURIComponent(areaId)}&year=${encodeURIComponent(year)}&limit=500`
      );
      if (!result.records.length) {
        tableBody.innerHTML = '<tr><td colspan="4" class="small text-muted">Official data is unavailable for this area and year.</td></tr>';
        return;
      }
      tableBody.replaceChildren();
      result.records.forEach(record => {
        const row = document.createElement("tr");
        [
          record.category_name || "Category not supplied",
          record.registered_cases == null ? "Not reported" : String(record.registered_cases),
          record.official_crime_rate == null ? "Not reported" : String(record.official_crime_rate),
          record.population_denominator == null ? "Not reported" : String(record.population_denominator)
        ].forEach(value => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.appendChild(cell);
        });
        tableBody.appendChild(row);
      });
    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="4" class="text-danger small">${this.escapeCrimeHTML(err.message)}</td></tr>`;
    }
  },

  renderCrimeSources(sources) {
    const container = document.getElementById("ncrb-source-details");
    if (!container) return;
    container.replaceChildren();
    if (!sources.length) {
      container.textContent = "No source metadata is available.";
      return;
    }

    sources.forEach((source, index) => {
      const details = document.createElement("div");
      const retrieved = source.last_successful_sync
        ? new Date(source.last_successful_sync).toLocaleString()
        : "Not synchronized";
      details.append(
        document.createTextNode(
          `${source.organization} · ${source.dataset_title || "Dataset title not supplied"}`
          + `${source.publication_year ? ` · Publication year ${source.publication_year}` : ""}`
          + ` · Last successful retrieval: ${retrieved} · `
        )
      );
      try {
        const url = new URL(source.source_url);
        if (url.protocol === "https:" && url.hostname === "data.gov.in") {
          const link = document.createElement("a");
          link.href = url.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "Official data.gov.in source";
          details.appendChild(link);
        }
      } catch (err) {
        console.warn("Ignoring invalid official source URL:", err.message);
      }
      if (index > 0) details.classList.add("mt-1");
      container.appendChild(details);
    });
  },

  renderCrimeCoverage(coverage) {
    const container = document.getElementById("ncrb-coverage-details");
    if (!container) return;
    const limitations = Array.isArray(coverage.limitations) ? coverage.limitations.join(" ") : "";
    container.textContent = `${coverage.coverage_description || "Coverage is not available."} ${limitations}`.trim();
  },

  escapeCrimeHTML(value) {
    const element = document.createElement("span");
    element.textContent = String(value || "");
    return element.innerHTML;
  },

  async handleCalculateRoutes(e) {
    e.preventDefault();
    if (this.userLocation.lat === null || this.userLocation.lng === null) {
      const locationAvailable = await this.acquireLocation();
      if (!locationAvailable) {
        KavachApp.showToast("Allow location access in your browser to calculate a route from your current position.", "warning");
        return;
      }
    }

    this.initMap();

    const destInput = document.getElementById("route-destination-input");
    const destination = destInput ? destInput.value.trim() : "";
    if (!destination) return;

    const submitBtn = e.target.querySelector("button[type='submit']");
    const resultsContainer = document.getElementById("route-options-container");
    const disclaimerContainer = document.getElementById("route-disclaimer-box");

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Analyzing Corridors...';

      const data = await KavachApp.apiRequest(
        `/location/routes?origin_lat=${this.userLocation.lat}&origin_lng=${this.userLocation.lng}&destination=${encodeURIComponent(destination)}`
      );

      // Render disclaimer
      if (disclaimerContainer) {
        disclaimerContainer.innerHTML = `
          <div class="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-3">
            <i class="bi bi-shield-exclamation fs-5 flex-shrink-0 text-dark"></i>
            <div>${data.safety_disclaimer}</div>
          </div>
        `;
      }

      // Render Route Cards
      if (resultsContainer) {
        resultsContainer.innerHTML = data.routes.map((r, idx) => `
          <div class="card mb-3 border ${idx === 0 ? 'border-success' : 'border-secondary'} shadow-sm">
            <div class="card-body">
              <div class="d-flex justify-content-between align-items-start mb-2">
                <h6 class="card-title fw-bold text-dark mb-0">${r.title}</h6>
                <span class="badge bg-secondary">Safety assessment unavailable</span>
              </div>
              <p class="small text-muted mb-2">${r.description}</p>
              <div class="d-flex gap-3 small fw-bold text-dark mb-3">
                <div><i class="bi bi-pin-map text-primary"></i> ${r.distance_km} km</div>
                <div><i class="bi bi-clock text-primary"></i> approx. ${r.estimated_time_minutes} mins</div>
              </div>
              <div class="d-flex gap-2">
                <button class="btn btn-sm btn-outline-primary" onclick="SafeRoutesController.displayRouteOnMap(${idx}, ${JSON.stringify(r.waypoints).replace(/"/g, '&quot;')})">
                  <i class="bi bi-map me-1"></i>View on Map
                </button>
                <a href="${data.navigation_links.google_maps}" target="_blank" class="btn btn-sm btn-outline-secondary">
                  <i class="bi bi-box-arrow-up-right me-1"></i>Open Google Maps
                </a>
              </div>
            </div>
          </div>
        `).join("");
      }

      // Draw primary route on map
      if (data.routes.length > 0) {
        this.displayRouteOnMap(0, data.routes[0].waypoints, data.police_stations_along_path);
      }

    } catch (err) {
      KavachApp.showToast(`Route advisory error: ${err.message}`, "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-compass me-1"></i>Find Safe Route';
    }
  },

  displayRouteOnMap(routeIndex, waypoints, policeStations = []) {
    if (!this.map) return;
    this.markersLayer.clearLayers();

    const latLngs = waypoints.map(wp => [wp.lat, wp.lng]);

    // Draw route line
    if (this.routePolyline) {
      this.map.removeLayer(this.routePolyline);
    }
    const routeColor = routeIndex === 0 ? "#457b9d" : "#6c757d";
    this.routePolyline = L.polyline(latLngs, { color: routeColor, weight: 6, opacity: 0.85 }).addTo(this.map);

    // Add Waypoint markers
    waypoints.forEach((wp, i) => {
      const isStart = i === 0;
      const isEnd = i === waypoints.length - 1;
      const markerText = isStart ? "Origin" : (isEnd ? wp.name : `Waypoint: ${wp.name}`);
      L.marker([wp.lat, wp.lng])
        .addTo(this.markersLayer)
        .bindPopup(`<strong>${markerText}</strong>`);
    });

    // Add police station checkpoints
    policeStations.forEach(st => {
      const policeIcon = L.divIcon({
        className: 'custom-police-icon',
        html: '<div style="background:#1b263b; color:#fff; border-radius:50%; width:26px; height:26px; display:flex; align-items:center; justify-content:center; font-size:13px; border:2px solid #fff;"><i class="bi bi-shield-fill"></i></div>',
        iconSize: [26, 26]
      });

      L.marker([st.latitude, st.longitude], { icon: policeIcon })
        .addTo(this.markersLayer)
        .bindPopup(`<strong>${st.name}</strong><br><small>${st.address}</small><br><a href="tel:${st.phone}" class="btn btn-xs btn-outline-danger mt-1">Call ${st.phone}</a>`);
    });

    this.map.fitBounds(this.routePolyline.getBounds(), { padding: [40, 40] });
  }
};

document.addEventListener("DOMContentLoaded", () => {
  // If map container is present on page
  if (document.getElementById("safe-route-map")) {
    SafeRoutesController.init();
  }
});
