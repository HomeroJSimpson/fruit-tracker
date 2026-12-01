/* Fruit Tracker: config-driven entry form.
 * Reads config/app.json, renders fields, collects GPS/time/photos,
 * and posts the entry to the Google Apps Script web app.
 */

const $ = (sel, root = document) => root.querySelector(sel);

let config = null;
let fields = [];
const inputs = {};          // key -> input element for text/textarea fields
let photoItems = [];        // [{ blob, previewUrl }]
let currentLocation = null; // { lat, lng, accuracyM }
let timestampISO = null;

/* ---------- Bootstrap ---------- */

async function init() {
  config = await loadConfig();
  if (!config) {
    $("#entry-form").innerHTML = "";
    showToast("Could not load configuration", "error");
    return;
  }

  fields = config.fields || [];
  document.title = config.app.title;
  $("#app-title").textContent = config.app.title;
  $("#app-subtitle").textContent = config.app.subtitle || "";
  if (config.app.theme?.accent) {
    document.documentElement.style.setProperty("--accent", config.app.theme.accent);
    document.querySelector('meta[name="theme-color"]').content = config.app.theme.accent;
  }

  buildForm();
  stampTime();
  captureLocation();
}

/* ---------- Form construction ---------- */

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  children.forEach((c) => node.append(c));
  return node;
}

function buildForm() {
  const form = $("#entry-form");
  form.innerHTML = "";
  for (const field of fields) {
    form.appendChild(buildField(field));
  }
  form.appendChild(
    el("div", { className: "btn-submit" }, [
      el("button", {
        type: "submit",
        id: "submit-btn",
        className: "btn primary",
        textContent: config.app.submitLabel || "Save",
      }),
    ])
  );
  form.addEventListener("submit", onSubmit);
}

function buildField(f) {
  const id = `f-${f.key}`;
  const labelText = f.label + (f.required ? " *" : "");
  const wrap = el("div", { className: `field field-${f.type}` });

  switch (f.type) {
    case "geolocation": {
      wrap.append(
        el("label", { textContent: labelText }),
        el("div", { id: "loc-status", className: "readonly", textContent: "Locating…" }),
        el("button", {
          type: "button",
          className: "btn small",
          textContent: "Refresh location",
          onclick: captureLocation,
        })
      );
      break;
    }

    case "datetime": {
      wrap.append(
        el("label", { textContent: labelText }),
        el("div", { id: "time-display", className: "readonly" })
      );
      break;
    }

    case "photos": {
      const input = el("input", {
        id,
        type: "file",
        accept: f.accept || "image/*",
        multiple: true,
      });
      input.addEventListener("change", (e) => onPhotosChosen(e, f));
      wrap.append(
        el("label", { htmlFor: id, textContent: labelText }),
        input,
        el("div", { id: "photo-grid", className: "photo-grid" }),
        el("p", { id: "photo-count", className: "counter" })
      );
      break;
    }

    default: {
      // text and textarea
      const input = el(f.type === "textarea" ? "textarea" : "input", {
        id,
        name: f.key,
        placeholder: f.placeholder || "",
        maxLength: f.maxLength || 10000,
      });
      if (f.type !== "textarea") input.type = "text";
      if (f.type === "textarea") input.rows = f.rows || 3;
      inputs[f.key] = input;

      const counter = el("p", { className: "counter" });
      const updateCounter = () => {
        if (f.maxLength) counter.textContent = `${input.value.length}/${f.maxLength}`;
      };
      input.addEventListener("input", () => {
        input.removeAttribute("aria-invalid");
        updateCounter();
      });
      updateCounter();

      wrap.append(el("label", { htmlFor: id, textContent: labelText }), input);
      if (f.help) wrap.append(el("p", { className: "help", textContent: f.help }));
      wrap.append(counter);
      break;
    }
  }
  return wrap;
}

/* ---------- Automatic fields ---------- */

function stampTime() {
  timestampISO = new Date().toISOString();
  const display = $("#time-display");
  if (display) display.textContent = new Date().toLocaleString();
}

function captureLocation() {
  const status = $("#loc-status");
  if (!status) return;

  if (!navigator.geolocation) {
    status.textContent = "Geolocation is not supported on this device.";
    return;
  }

  currentLocation = null;
  status.textContent = "Locating…";

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      currentLocation = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracyM: Math.round(pos.coords.accuracy),
      };
      status.textContent =
        `${currentLocation.lat.toFixed(5)}, ${currentLocation.lng.toFixed(5)} ` +
        `(±${currentLocation.accuracyM} m)`;
    },
    (err) => {
      status.textContent = `Location unavailable: ${err.message}`;
    },
    config.geolocation
  );
}

/* ---------- Photos ---------- */

async function onPhotosChosen(e, field) {
  const max = field.maxCount || 3;
  const room = max - photoItems.length;
  const files = [...e.target.files];
  e.target.value = ""; // allow re-selecting the same file later

  if (room <= 0) {
    showToast(`Maximum of ${max} photos reached`, "error");
    return;
  }
  if (files.length > room) {
    showToast(`Only ${room} more photo(s) allowed`, "error");
  }

  setBusy(true, "Processing photos…");
  try {
    for (const file of files.slice(0, room)) {
      const processed = await compressImage(file);
      photoItems.push(processed);
    }
    renderPhotos(max);
  } catch (err) {
    showToast("Could not process one of the photos", "error");
  } finally {
    setBusy(false);
  }
}

async function compressImage(file) {
  const { maxDimension = 1600, jpegQuality = 0.8 } = config.images || {};

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    bitmap = await createImageBitmap(file);
  }

  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", jpegQuality)
  );
  return { blob, previewUrl: URL.createObjectURL(blob) };
}

function renderPhotos(max = 3) {
  const grid = $("#photo-grid");
  grid.innerHTML = "";
  photoItems.forEach((item, index) => {
    const remove = el("button", {
      type: "button",
      className: "remove",
      textContent: "×",
      title: "Remove photo",
      onclick: () => removePhoto(index, max),
    });
    grid.append(el("div", { className: "thumb" }, [
      el("img", { src: item.previewUrl, alt: `Photo ${index + 1}` }),
      remove,
    ]));
  });
  $("#photo-count").textContent = `${photoItems.length}/${max} photos`;
}

function removePhoto(index, max) {
  URL.revokeObjectURL(photoItems[index].previewUrl);
  photoItems.splice(index, 1);
  renderPhotos(max);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/* ---------- Validation ---------- */

function validate() {
  const errors = [];

  for (const f of fields) {
    if (f.type === "geolocation") {
      if (f.required && !currentLocation) {
        errors.push("Location not ready yet. Tap “Refresh location”.");
      }
      continue;
    }
    if (f.type === "text" || f.type === "textarea") {
      const input = inputs[f.key];
      const value = input.value.trim();
      const bad =
        (f.required && !value) || (f.maxLength && value.length > f.maxLength);
      input.setAttribute("aria-invalid", bad ? "true" : "false");
      if (f.required && !value) errors.push(`${f.label} is required`);
      else if (f.maxLength && value.length > f.maxLength)
        errors.push(`${f.label} must be ${f.maxLength} characters or fewer`);
    }
  }
  return errors;
}

/* ---------- Submit ---------- */

async function onSubmit(e) {
  e.preventDefault();

  const errors = validate();
  if (errors.length) {
    showToast(errors[0], "error");
    return;
  }

  stampTime(); // capture the date/time at the moment of saving
  setBusy(true, "Saving…");

  try {
    const photos = await Promise.all(
      photoItems.map(async (p, i) => ({
        name: `photo-${i + 1}.jpg`,
        mimeType: "image/jpeg",
        data: await blobToBase64(p.blob),
      }))
    );

    const record = {};
    for (const f of fields) {
      switch (f.type) {
        case "geolocation": record[f.key] = currentLocation; break;
        case "datetime":    record[f.key] = timestampISO; break;
        case "photos":      record[f.key] = photos; break;
        default:            record[f.key] = inputs[f.key].value.trim();
      }
    }

    const payload = {
      token: config.backend.apiToken,
      fieldOrder: fields.map((f) => f.key),
      labels: Object.fromEntries(fields.map((f) => [f.key, f.label])),
      unique: fields.filter((f) => f.unique).map((f) => f.key),
      record,
    };

    const result = await postEntry(payload);
    if (!result.ok) throw new Error(result.error || "Save failed");

    showToast("Saved ✓");
    resetForm();
  } catch (err) {
    showToast(err.message || "Save failed", "error");
  } finally {
    setBusy(false);
  }
}

async function postEntry(payload) {
  const url = config.backend.endpointUrl;
  if (!url || url.includes("REPLACE_WITH")) {
    throw new Error("Set backend.endpointUrl in config/app.json");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.backend.timeoutMs || 45000);
  try {
    // text/plain avoids a CORS preflight with Apps Script web apps
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return await res.json();
  } catch (err) {
    if (err.name === "AbortError") throw new Error("Request timed out");
    throw new Error("Could not reach the server");
  } finally {
    clearTimeout(timer);
  }
}

function resetForm() {
  Object.values(inputs).forEach((input) => {
    input.value = "";
    input.removeAttribute("aria-invalid");
    input.dispatchEvent(new Event("input"));
  });
  photoItems.forEach((p) => URL.revokeObjectURL(p.previewUrl));
  photoItems = [];
  renderPhotos();
  stampTime();
  captureLocation();
}

/* ---------- Helpers ---------- */

function setBusy(on, label = "Saving…") {
  const btn = $("#submit-btn");
  if (!btn) return;
  btn.disabled = on;
  btn.textContent = on ? label : config.app.submitLabel || "Save";
}

let toastTimer = null;
function showToast(message, kind = "info") {
  const toast = $("#toast");
  toast.textContent = message;
  toast.className = `toast ${kind === "error" ? "error" : ""}`;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3500);
}

/**
 * Try config/app.json first. If it cannot be fetched (file:// access,
 * missing file, server down), fall back to the copy embedded in index.html.
 */
async function loadConfig() {
  try {
    return await fetchJSON("config/app.json");
  } catch (err) {
    console.warn("config/app.json unavailable, using embedded config:", err);
  }

  try {
    const node = document.getElementById("embedded-config");
    return node ? JSON.parse(node.textContent) : null;
  } catch (err) {
    console.error("Embedded config is invalid JSON:", err);
    return null;
  }
}

async function fetchJSON(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

init();
