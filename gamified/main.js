import * as THREE from "three";
import * as CANNON from "cannon-es";
import { IMPACT_METRICS, PROFILE, WARP_ORDER, ZONES } from "./data.js";
import { sound } from "./audio.js";
import { CarController } from "./vehicle.js";
import { CampusWorld } from "./world.js";
import { WeatherController } from "./weather.js";

const canvas = document.getElementById("game-canvas");
const startOverlay = document.getElementById("start-overlay");
const startBtn = document.getElementById("start-btn");
const speedEl = document.getElementById("hud-speed");
const nitroFillEl = document.getElementById("nitro-fill");
const zonesCountEl = document.getElementById("zones-count");
const pinsCountEl = document.getElementById("pins-count");
const zoneBanner = document.getElementById("zone-banner");
const zoneBannerBadge = document.getElementById("zone-banner-badge");
const zoneBannerTitle = document.getElementById("zone-banner-title");
const zoneBannerBtn = document.getElementById("zone-banner-btn");
const toastEl = document.getElementById("toast");
const warpBar = document.getElementById("warp-bar");
const minimapCanvas = document.getElementById("minimap");
const minimapCtx = minimapCanvas.getContext("2d");

const modal = document.getElementById("zone-modal");
const modalBadge = document.getElementById("modal-badge");
const modalTitle = document.getElementById("modal-title");
const modalSubtitle = document.getElementById("modal-subtitle");
const modalBody = document.getElementById("modal-body");
const modalFooter = document.getElementById("modal-footer");
const modalClose = document.getElementById("modal-close");

const btnSound = document.getElementById("btn-sound");
const btnCamera = document.getElementById("btn-camera");
const btnResetCar = document.getElementById("btn-reset-car");
const btnResetWorld = document.getElementById("btn-reset-world");
const btnZones = document.getElementById("btn-zones");
const btnWeather = document.getElementById("btn-weather");

// State
let gameStarted = false;
let modalOpen = false;
let cameraMode = "isometric"; // "isometric" (Bruno Simon style) | "chase"
let activeZoneId = null;
const discoveredZones = new Set(["hero"]);
let toastTimer = null;

// Renderer & Scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1f30);
scene.fog = new THREE.FogExp2(0x122b3e, 0.0042);

function getResponsiveFov() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 0.85 ? 58 : 48;
}

const camera = new THREE.PerspectiveCamera(
  getResponsiveFov(),
  window.innerWidth / Math.max(1, window.innerHeight),
  0.5,
  360
);
camera.position.set(18, 22, 32);

// Lighting (Sky hemisphere + warm sunlight key)
const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f2e2b, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff5d6, 2.5);
sunLight.position.set(28, 42, 22);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 8;
sunLight.shadow.camera.far = 140;
const d = 40;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0004;
scene.add(sunLight);
scene.add(sunLight.target);

// Physics World
const physicsWorld = new CANNON.World({
  gravity: new CANNON.Vec3(0, -18, 0),
});
physicsWorld.broadphase = new CANNON.SAPBroadphase(physicsWorld);
physicsWorld.defaultContactMaterial.friction = 0.25;
physicsWorld.defaultContactMaterial.restitution = 0.25;

const groundMaterial = new CANNON.Material("ground");
const wheelMaterial = new CANNON.Material("wheel");
physicsWorld.addContactMaterial(
  new CANNON.ContactMaterial(wheelMaterial, groundMaterial, {
    friction: 0.35,
    restitution: 0,
    contactEquationStiffness: 1000,
  })
);

function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("is-visible");
  }, 2600);
}

// World & Vehicle
const campus = new CampusWorld(scene, physicsWorld, groundMaterial, (eventName) => {
  if (eventName === "boost") {
    showToast("⚡ TURBO RAMP BOOST!");
  } else if (eventName === "strike") {
    sound.playStrike();
    showToast("🎳 STRIKE! 10/10 API Pins Knocked!");
  } else if (eventName === "goal") {
    sound.playStrike();
    showToast("⚽ GOAL! Shipped to production!");
  }
});

const car = new CarController(scene, physicsWorld, wheelMaterial);

const weather = new WeatherController(scene, sunLight, hemiLight, campus.skyUniforms, (state) => {
  if (btnWeather) btnWeather.textContent = state.label;
  if (gameStarted) showToast(state.toast);
});

// Input State (Keyboard + Touch)
const keys = new Set();
const touchInput = { throttle: 0, steer: 0, brake: false, boost: false };

window.addEventListener("keydown", (e) => {
  const code = e.code;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
    e.preventDefault();
  }
  keys.add(code);

  if (code === "Escape" && modalOpen) {
    closeZoneModal();
    return;
  }

  if (!gameStarted && (code === "Enter" || code === "Space")) {
    startGame();
    return;
  }

  if (modalOpen) return;

  if (code === "KeyH") {
    car.triggerHornBounce();
  } else if (code === "KeyR") {
    car.resetUpright();
    showToast("🔄 Car uprighted");
  } else if (code === "KeyC") {
    toggleCameraMode();
  } else if ((code === "KeyE" || code === "Enter") && activeZoneId) {
    openZoneModal(activeZoneId);
  }
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
});

// Mobile touch controls
function setupTouchControls() {
  const stick = document.getElementById("touch-joystick");
  const knob = document.getElementById("touch-knob");
  if (stick && knob) {
    let dragging = false;
    let origin = { x: 0, y: 0 };
    const maxDist = 38;

    const updateStick = (clientX, clientY) => {
      const dx = clientX - origin.x;
      const dy = clientY - origin.y;
      const dist = Math.min(maxDist, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * dist;
      const ky = Math.sin(ang) * dist;
      knob.style.transform = `translate(${kx}px, ${ky}px)`;
      touchInput.steer = -(kx / maxDist);
      // Forward/backward if user drags vertically on stick too
      if (Math.abs(ky) > 10) {
        touchInput.throttle = -(ky / maxDist);
      } else {
        touchInput.throttle = 0;
      }
    };

    stick.addEventListener("pointerdown", (e) => {
      dragging = true;
      stick.setPointerCapture(e.pointerId);
      const rect = stick.getBoundingClientRect();
      origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      updateStick(e.clientX, e.clientY);
    });
    stick.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      updateStick(e.clientX, e.clientY);
    });
    const endStick = () => {
      dragging = false;
      knob.style.transform = "translate(0px, 0px)";
      touchInput.steer = 0;
      touchInput.throttle = 0;
    };
    stick.addEventListener("pointerup", endStick);
    stick.addEventListener("pointercancel", endStick);
  }

  const bindHold = (id, onDown, onUp) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      onDown();
    });
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointerleave", onUp);
    el.addEventListener("pointercancel", onUp);
  };

  bindHold("btn-gas", () => (touchInput.throttle = 1), () => (touchInput.throttle = 0));
  bindHold("btn-rev", () => (touchInput.throttle = -0.85), () => (touchInput.throttle = 0));
  bindHold("btn-nitro", () => {
    touchInput.boost = true;
    touchInput.throttle = 1;
  }, () => {
    touchInput.boost = false;
    touchInput.throttle = 0;
  });

  document.getElementById("btn-horn")?.addEventListener("click", () => {
    car.triggerHornBounce();
  });
}
setupTouchControls();

function getCombinedInput() {
  if (modalOpen || !gameStarted) {
    return { throttle: 0, steer: 0, brake: true, boost: false };
  }

  let throttle = touchInput.throttle;
  let steer = touchInput.steer;

  if (keys.has("KeyW") || keys.has("ArrowUp")) throttle += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) throttle -= 0.85;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) steer += 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) steer -= 1;

  const brake = keys.has("Space") || touchInput.brake;
  const boost = keys.has("ShiftLeft") || keys.has("ShiftRight") || touchInput.boost;

  return {
    throttle: THREE.MathUtils.clamp(throttle, -1, 1),
    steer: THREE.MathUtils.clamp(steer, -1, 1),
    brake,
    boost,
  };
}

// Build Warp Bar
function buildWarpBar() {
  WARP_ORDER.forEach((zoneId) => {
    const zone = ZONES[zoneId];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "warp-pill";
    btn.dataset.zone = zoneId;
    btn.innerHTML = `<span class="warp-dot" style="background:${zone.color}"></span>${zone.badge}`;
    btn.addEventListener("click", () => {
      warpBar.classList.remove("is-mobile-open");
      warpToZone(zoneId);
    });
    warpBar.appendChild(btn);
  });
}
buildWarpBar();

function warpToZone(zoneId, openAfter = false) {
  const zone = ZONES[zoneId];
  if (!zone) return;
  closeZoneModal();

  // Place car right in front of the zone pad facing it
  const distToCenter = Math.hypot(zone.position.x, zone.position.z);
  let spawnX = zone.position.x;
  let spawnZ = zone.position.z + 6.5;
  let yaw = Math.PI;

  if (distToCenter > 1) {
    const nx = zone.position.x / distToCenter;
    const nz = zone.position.z / distToCenter;
    spawnX = zone.position.x - nx * 5.2;
    spawnZ = zone.position.z - nz * 5.2;
    yaw = Math.atan2(nx, nz);
  }

  car.teleport(spawnX, spawnZ, yaw);
  discoverZone(zoneId);
  showToast(`📍 Warped to ${zone.title}`);

  if (openAfter) {
    window.setTimeout(() => openZoneModal(zoneId), 260);
  }
}

function discoverZone(zoneId) {
  if (!discoveredZones.has(zoneId)) {
    discoveredZones.add(zoneId);
    sound.playDiscover();
    showToast(`✨ Discovered: ${ZONES[zoneId].title}`);
  }
  zonesCountEl.textContent = `${discoveredZones.size} / ${WARP_ORDER.length}`;
  document.querySelectorAll(".warp-pill").forEach((pill) => {
    pill.classList.toggle("is-visited", discoveredZones.has(pill.dataset.zone));
    pill.classList.toggle("is-active", pill.dataset.zone === zoneId);
  });
}

// Zone Detail Modal Renderer
function openZoneModal(zoneId) {
  const zone = ZONES[zoneId];
  if (!zone) return;
  modalOpen = true;
  document.body.classList.add("has-modal");
  warpBar.classList.remove("is-mobile-open");
  discoverZone(zoneId);

  modalBadge.textContent = `${zone.index} · ${zone.badge}`;
  modalBadge.style.borderColor = zone.color;
  modalBadge.style.color = zone.color;
  modalTitle.textContent = zone.title;
  modalSubtitle.textContent = zone.subtitle;

  const fragments = [];
  fragments.push(`<p class="modal-summary">${zone.summary}</p>`);

  if (zone.metrics) {
    fragments.push(`<div class="modal-metrics">`);
    zone.metrics.forEach((m) => {
      const hex = "#" + m.color.toString(16).padStart(6, "0");
      fragments.push(`
        <div class="metric-card" style="border-top-color:${hex}">
          <strong>${m.value}</strong>
          <span>${m.label}</span>
        </div>
      `);
    });
    fragments.push(`</div>`);
  }

  if (zone.projects) {
    fragments.push(`<div class="modal-projects">`);
    zone.projects.forEach((p) => {
      const targetAttr = p.external ? `target="_blank" rel="noreferrer"` : "";
      fragments.push(`
        <article class="project-card">
          <div class="project-head">
            <span class="project-code">${p.code}</span>
            <h4>${p.title}</h4>
          </div>
          <p class="project-stack">${p.stack}</p>
          <p class="project-desc">${p.description}</p>
          <a class="project-cta" href="${p.href}" ${targetAttr}>${p.linkLabel}</a>
        </article>
      `);
    });
    fragments.push(`</div>`);
  }

  if (zone.sections) {
    fragments.push(`<div class="modal-sections">`);
    zone.sections.forEach((sec) => {
      fragments.push(`<section class="modal-sec">`);
      fragments.push(`<h4>${sec.heading}</h4>`);
      if (sec.meta) fragments.push(`<p class="sec-meta">${sec.meta}</p>`);
      if (sec.bullets) {
        fragments.push(`<ul>${sec.bullets.map((b) => `<li>${b}</li>`).join("")}</ul>`);
      }
      if (sec.tags) {
        fragments.push(
          `<div class="tag-list">${sec.tags.map((t) => `<span class="tag">${t}</span>`).join("")}</div>`
        );
      }
      fragments.push(`</section>`);
    });
    fragments.push(`</div>`);
  }

  modalBody.innerHTML = fragments.join("");

  // Footer action buttons
  modalFooter.innerHTML = "";
  (zone.links || []).forEach((lnk) => {
    if (lnk.action && lnk.action.startsWith("warp:")) {
      const targetId = lnk.action.split(":")[1];
      const b = document.createElement("button");
      b.type = "button";
      b.className = lnk.primary ? "btn-primary" : "btn-secondary";
      b.textContent = lnk.label;
      b.addEventListener("click", () => warpToZone(targetId, true));
      modalFooter.appendChild(b);
    } else {
      const a = document.createElement("a");
      a.className = lnk.primary ? "btn-primary" : "btn-secondary";
      a.href = lnk.href;
      a.textContent = lnk.label;
      if (lnk.external) {
        a.target = "_blank";
        a.rel = "noreferrer";
      }
      modalFooter.appendChild(a);
    }
  });

  const keepBtn = document.createElement("button");
  keepBtn.type = "button";
  keepBtn.className = "btn-ghost";
  keepBtn.textContent = "Keep Driving (Esc)";
  keepBtn.addEventListener("click", closeZoneModal);
  modalFooter.appendChild(keepBtn);

  modal.hidden = false;
  requestAnimationFrame(() => modal.classList.add("is-open"));
}

function closeZoneModal() {
  if (!modalOpen) return;
  modalOpen = false;
  document.body.classList.remove("has-modal");
  modal.classList.remove("is-open");
  window.setTimeout(() => {
    if (!modalOpen) modal.hidden = true;
  }, 180);
}

modalClose.addEventListener("click", closeZoneModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) closeZoneModal();
});
zoneBannerBtn.addEventListener("click", () => {
  if (activeZoneId) openZoneModal(activeZoneId);
});

// Topbar buttons
btnSound.addEventListener("click", () => {
  sound.init();
  sound.setMuted(!sound.muted);
  btnSound.textContent = sound.muted ? "🔇 Sound Off" : "🔊 Sound On";
});

function toggleCameraMode() {
  cameraMode = cameraMode === "isometric" ? "chase" : "isometric";
  btnCamera.textContent = cameraMode === "isometric" ? "🎥 Iso Cam" : "🎥 Chase Cam";
  showToast(`Camera: ${cameraMode === "isometric" ? "Bruno Isometric" : "Chase View"}`);
}
btnCamera.addEventListener("click", toggleCameraMode);

btnResetCar.addEventListener("click", () => {
  car.resetUpright();
  showToast("🔄 Car uprighted");
});

btnResetWorld.addEventListener("click", () => {
  campus.resetProps();
  showToast("🧱 Bowling pins & skill crates reset!");
});

btnZones?.addEventListener("click", () => {
  warpBar.classList.toggle("is-mobile-open");
});

btnWeather?.addEventListener("click", () => {
  weather.cycleNext();
});

function startGame() {
  gameStarted = true;
  document.body.classList.add("is-playing");
  sound.init();
  startOverlay.classList.add("is-hidden");
  window.setTimeout(() => {
    startOverlay.hidden = true;
  }, 360);
  showToast("🚗 Drive onto any glowing pad or press E to inspect!");
}

startBtn.addEventListener("click", startGame);

// Minimap renderer
function drawMinimap() {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const scale = w / 180;
  const cx = w / 2;
  const cy = h / 2;

  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.fillStyle = "rgba(8, 18, 30, 0.88)";
  minimapCtx.fillRect(0, 0, w, h);

  // Outer Loop Roads
  const loopPairs = [
    ["impact", "experience"],
    ["experience", "projects"],
    ["projects", "contact"],
    ["contact", "education"],
    ["education", "skills"],
    ["skills", "impact"],
  ];
  minimapCtx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  minimapCtx.lineWidth = 3;
  loopPairs.forEach(([aId, bId]) => {
    const a = ZONES[aId].position;
    const b = ZONES[bId].position;
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx + a.x * scale, cy + a.z * scale);
    minimapCtx.lineTo(cx + b.x * scale, cy + b.z * scale);
    minimapCtx.stroke();
  });

  // Radial Roads
  minimapCtx.strokeStyle = "rgba(148, 163, 184, 0.34)";
  minimapCtx.lineWidth = 3.5;
  Object.values(ZONES).forEach((z) => {
    if (z.id === "hero") return;
    minimapCtx.beginPath();
    minimapCtx.moveTo(cx, cy);
    minimapCtx.lineTo(cx + z.position.x * scale, cy + z.position.z * scale);
    minimapCtx.stroke();
  });

  // Water Ponds
  minimapCtx.fillStyle = "rgba(14, 165, 233, 0.55)";
  [
    { x: 0, z: -46, rx: 11.5, rz: 7.4 },
    { x: -26, z: -6, rx: 7.6, rz: 5.8 },
    { x: 26, z: -6, rx: 7.6, rz: 5.8 },
  ].forEach((p) => {
    minimapCtx.beginPath();
    minimapCtx.ellipse(cx + p.x * scale, cy + p.z * scale, p.rx * scale, p.rz * scale, 0, 0, Math.PI * 2);
    minimapCtx.fill();
  });

  // Zones
  Object.values(ZONES).forEach((z) => {
    const zx = cx + z.position.x * scale;
    const zy = cy + z.position.z * scale;
    const visited = discoveredZones.has(z.id);

    minimapCtx.beginPath();
    minimapCtx.arc(zx, zy, visited ? 5 : 4, 0, Math.PI * 2);
    minimapCtx.fillStyle = visited ? z.color : "rgba(15, 23, 42, 0.9)";
    minimapCtx.fill();
    minimapCtx.lineWidth = 2;
    minimapCtx.strokeStyle = z.color;
    minimapCtx.stroke();
  });

  // Car position & heading
  const px = cx + car.chassisBody.position.x * scale;
  const py = cy + car.chassisBody.position.z * scale;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.carGroup.quaternion);
  const heading = Math.atan2(fwd.z, fwd.x);

  minimapCtx.save();
  minimapCtx.translate(px, py);
  minimapCtx.rotate(heading);
  minimapCtx.beginPath();
  minimapCtx.moveTo(7, 0);
  minimapCtx.lineTo(-5, -4.5);
  minimapCtx.lineTo(-5, 4.5);
  minimapCtx.closePath();
  minimapCtx.fillStyle = "#f8fafc";
  minimapCtx.fill();
  minimapCtx.restore();
}

// Camera smoothing state
const camLookTarget = new THREE.Vector3(0, 1, 0);
const camPosTarget = new THREE.Vector3(18, 22, 32);

function updateCamera(dt) {
  const carPos = car.carGroup.position;
  const isPortrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.85;

  if (cameraMode === "isometric") {
    const zoom = isPortrait ? 1.22 : 1.0;
    camPosTarget.set(carPos.x + 17 * zoom, carPos.y + 19.5 * zoom, carPos.z + 22 * zoom);
    camera.position.lerp(camPosTarget, Math.min(1, dt * 4.5));
    camLookTarget.lerp(new THREE.Vector3(carPos.x, carPos.y + 1.0, carPos.z), Math.min(1, dt * 6));
    camera.lookAt(camLookTarget);
  } else {
    const distScale = isPortrait ? 1.18 : 1.0;
    const backOffset = new THREE.Vector3(0, 6.2 * distScale, -13.5 * distScale).applyQuaternion(
      car.carGroup.quaternion
    );
    camPosTarget.copy(carPos).add(backOffset);
    camPosTarget.y = Math.max(3.5, camPosTarget.y);
    camera.position.lerp(camPosTarget, Math.min(1, dt * 5.2));

    const ahead = new THREE.Vector3(0, 1.4, 7).applyQuaternion(car.carGroup.quaternion).add(carPos);
    camLookTarget.lerp(ahead, Math.min(1, dt * 7));
    camera.lookAt(camLookTarget);
  }

  // Keep shadow frustum centered near car for crisp car & tree shadows
  sunLight.position.set(carPos.x + 28, 42, carPos.z + 22);
  sunLight.target.position.set(carPos.x, 0, carPos.z);
  sunLight.target.updateMatrixWorld();
}

// Zone Proximity Check
function checkZoneProximity() {
  const carPos = car.chassisBody.position;
  let nearest = null;
  let nearestDist = Infinity;

  for (const zone of Object.values(ZONES)) {
    const dist = Math.hypot(carPos.x - zone.position.x, carPos.z - zone.position.z);
    if (dist <= zone.triggerRadius && dist < nearestDist) {
      nearest = zone;
      nearestDist = dist;
    }
  }

  if (nearest) {
    if (activeZoneId !== nearest.id) {
      activeZoneId = nearest.id;
      discoverZone(nearest.id);
      zoneBannerBadge.textContent = nearest.badge;
      zoneBannerBadge.style.color = nearest.color;
      zoneBannerTitle.textContent = nearest.title;
      zoneBanner.classList.add("is-visible");
    }
  } else if (activeZoneId !== null) {
    activeZoneId = null;
    zoneBanner.classList.remove("is-visible");
  }
}

// Resize handler
window.addEventListener("resize", () => {
  camera.fov = getResponsiveFov();
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Main Animation Loop
const clock = new THREE.Clock();
let hudTick = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  const input = getCombinedInput();
  car.update(dt, input);
  physicsWorld.step(1 / 60, dt, 3);
  campus.update(dt, elapsed, car);
  weather.update(dt, elapsed, car.carGroup.position);
  updateCamera(dt);

  if (gameStarted) {
    checkZoneProximity();
  }

  // Throttle DOM HUD updates slightly for crisp 60fps
  hudTick += dt;
  if (hudTick > 0.05) {
    hudTick = 0;
    speedEl.textContent = String(car.speedKmh);
    nitroFillEl.style.width = `${Math.round(car.nitro)}%`;
    pinsCountEl.textContent = `${campus.getKnockedPinsCount()} / 10`;
    drawMinimap();
  }

  renderer.render(scene, camera);
}

// Initialize counts and start loop
zonesCountEl.textContent = `${discoveredZones.size} / ${WARP_ORDER.length}`;
void IMPACT_METRICS;
void PROFILE;
animate();
