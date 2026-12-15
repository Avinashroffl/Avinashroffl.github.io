import * as THREE from "three";
import * as CANNON from "cannon-es";
import { IMPACT_METRICS, PROFILE, ZONES } from "./data.js";

function makeCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSignTexture(title, subtitle, accent = "#2dd4bf") {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#0b1523";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = accent;
    ctx.fillRect(28, 34, 12, h - 68);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 46px Outfit, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 58, 96, w - 84);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 26px Outfit, system-ui, sans-serif";
    ctx.fillText(subtitle, 58, 168, w - 84);
  });
}

function createCrateTexture(label, bg = "#1e293b", accent = "#f59e0b") {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(22, 22);
    ctx.lineTo(w - 22, h - 22);
    ctx.moveTo(w - 22, 22);
    ctx.lineTo(22, h - 22);
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(24, h / 2 - 36, w - 48, 72);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 40px Outfit, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2, w - 60);
  });
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return Math.hypot(px - cx, pz - cz);
}

// Deterministic pseudo-random helper so forest layout is consistent and crisp
function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const LOOP_SEGMENTS = [
  ["impact", "experience"],
  ["experience", "projects"],
  ["projects", "contact"],
  ["contact", "education"],
  ["education", "skills"],
  ["skills", "impact"],
];

const PONDS = [
  { name: "northLake", x: 0, z: -76, rx: 14.5, rz: 9.0, hasPier: true },
  { name: "westLake", x: -28, z: -26, rx: 12.5, rz: 8.6, hasPier: false },
  { name: "eastLake", x: 29, z: -26, rx: 12.5, rz: 8.6, hasPier: false },
  { name: "southPond", x: 0, z: 72, rx: 11.0, rz: 6.5, hasPier: false },
];

export class CampusWorld {
  constructor(scene, physicsWorld, groundMaterial, onEvent) {
    this.scene = scene;
    this.world = physicsWorld;
    this.groundMaterial = groundMaterial;
    this.onEvent = onEvent || (() => {});

    this.dynamicBodies = [];
    this.animatedItems = [];
    this.zonePads = new Map();
    this.boostPads = [];
    this.bowlingPins = [];
    this.bowlingBall = null;
    this.soccerBall = null;
    this.waterMeshes = [];
    this.clouds = [];
    this.birds = [];
    this.treeSwings = [];
    this.butterflies = [];
    this.koiFish = [];
    this.waterfallDrops = [];
    this.orbs = [];
    this.checkpoints = [];
    this.stuntRings = [];
    this.missionCrates = [];
    this.missionCarried = 0;
    this.missionComplete = false;
    this.zohoLedMats = [];
    this.lampPools = [];
    this.lampLights = [];
    this.windowMats = [];
    this.zohoPulseTimer = 0;
    this.birdScatterBoost = 0;
    this.trainGroup = null;
    this.trainX = -130;
    this.trainSpeed = 19;
    this.planeGroup = null;
    this.planeProp = null;
    this.planeContrails = [];
    this.planeState = { active: false, timer: 1.5, pos: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, maxDist: 220 };
    this.campfireLight = null;
    this.campfireEmbers = [];
    this.fireworkParticles = [];
    this.nextCheckpointIndex = 0;
    this.lapActive = false;
    this.lapStartTime = 0;
    this.bestLapSeconds = Number(localStorage.getItem("avi_best_lap") || 0);
    this.weatherMood = { id: "sunny", windStrength: 0.3, wetness: 0, nightFactor: 0, sunnyFactor: 1 };
    this.skyUniforms = null;
    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0x162231,
      roughness: 0.84,
      metalness: 0.08,
    });
    this.grassTufts = [];
    this.grassGrid = new Map();
    this.grassMesh = null;
    this.tireRutMesh = null;
    this.tireRutCount = 0;
    this.tireRutCursor = 0;
    this.lastRutPos = [new THREE.Vector2(999, 999), new THREE.Vector2(999, 999)];
    this.skidMesh = null;
    this.skidCount = 0;
    this.skidCursor = 0;
    this.lastSkidPos = [new THREE.Vector2(999, 999), new THREE.Vector2(999, 999)];
    this._dummy = new THREE.Object3D();
    this.goalTriggeredCooldown = 0;
    this.strikeCelebrated = false;
    this.splashCooldown = 0;

    this._buildSkyAndClouds();
    this._buildGroundAndRoads();
    this._buildMountains();
    this._buildWaterPonds();
    this._buildWaterfall();
    this._buildPerimeter();
    this._buildHeroMonument();
    this._buildZonePads();
    this._buildImpactArena();
    this._buildBowlingAlley();
    this._buildExperienceDistrict();
    this._buildSkillsYardAndRamp();
    this._buildProjectsSpeedway();
    this._buildEducationQuad();
    this._buildContactPitStop();
    this._buildSoccerMiniGame();
    this._buildForestAndRocks();
    this._buildRoadSignposts();
    this._buildBirds();
    this._buildNatureWildlife();
    this._buildMowableGrass();
    this._buildSkidMarks();
    this._buildCollectibleOrbs();
    this._buildTimeTrialCheckpoints();
    this._buildCampfireAndBridge();
    this._buildTownBuildings();
    this._buildRailwayAndTrain();
    this._buildAeroplane();
    this._buildTrafficCones();
    this._buildStuntRings();
    this._buildProductionMission();
    this._buildFireworks();
  }

  _isOnGrass(x, z) {
    // Central plaza roundabout
    if (Math.hypot(x, z) < 15.2) return false;

    // Zone trigger pads
    for (const zone of Object.values(ZONES)) {
      if (Math.hypot(x - zone.position.x, z - zone.position.z) < 5.6) return false;
    }

    // Radial roads
    for (const zone of Object.values(ZONES)) {
      if (zone.id === "hero") continue;
      if (distToSegment(x, z, 0, 0, zone.position.x, zone.position.z) < 3.95) return false;
    }

    // Outer loop roads
    for (const [aId, bId] of LOOP_SEGMENTS) {
      const a = ZONES[aId].position;
      const b = ZONES[bId].position;
      if (distToSegment(x, z, a.x, a.z, b.x, b.z) < 3.45) return false;
    }

    // Water ponds & shorelines
    for (const pond of PONDS) {
      const nx = (x - pond.x) / (pond.rx + 1.4);
      const nz = (z - pond.z) / (pond.rz + 1.4);
      if (nx * nx + nz * nz < 1.0) return false;
    }

    // Bowling lane & boost/ramp pad
    if (Math.abs(x - -34) < 3.2 && Math.abs(z - -56) < 9.5) return false;
    if (Math.abs(x - -47) < 10 && Math.abs(z - 24) < 3.4) return false;

    // Wooden stream bridge at (-22, 48)
    if (Math.abs(x - -22) < 5.2 && Math.abs(z - 48) < 4.5) return false;
    // Campfire clearing at (-86, 48)
    if (Math.hypot(x - -86, z - 48) < 4.8) return false;

    return true;
  }

  _isClearForScenery(x, z, extraMargin = 0) {
    // Keep clear of spawn area
    if (Math.hypot(x - 0, z - 10) < 10 + extraMargin) return false;
    // Keep clear of hero arch
    if (Math.hypot(x - 0, z + 10) < 13 + extraMargin) return false;

    // Keep clear of all zones
    for (const zone of Object.values(ZONES)) {
      if (Math.hypot(x - zone.position.x, z - zone.position.z) < 16.5 + extraMargin) {
        return false;
      }
    }

    // Keep clear of radial roads
    for (const zone of Object.values(ZONES)) {
      if (zone.id === "hero") continue;
      if (distToSegment(x, z, 0, 0, zone.position.x, zone.position.z) < 6.8 + extraMargin) {
        return false;
      }
    }

    // Keep clear of outer loop roads
    for (const [aId, bId] of LOOP_SEGMENTS) {
      const a = ZONES[aId].position;
      const b = ZONES[bId].position;
      if (distToSegment(x, z, a.x, a.z, b.x, b.z) < 6.5 + extraMargin) {
        return false;
      }
    }

    // Keep clear of ponds (including shoreline buffer)
    for (const pond of PONDS) {
      const nx = (x - pond.x) / (pond.rx + 3.2 + extraMargin);
      const nz = (z - pond.z) / (pond.rz + 3.2 + extraMargin);
      if (nx * nx + nz * nz < 1.0) return false;
    }

    // Keep clear of bowling alley, ramp/boost, soccer pitch
    if (Math.abs(x - -34) < 6.5 + extraMargin && Math.abs(z - -56) < 13 + extraMargin) return false;
    if (Math.abs(x - -47) < 13 + extraMargin && Math.abs(z - 24) < 7 + extraMargin) return false;
    if (Math.abs(x - 0) < 13 + extraMargin && Math.abs(z - 44) < 7.5 + extraMargin) return false;

    // Wooden stream bridge, campfire, and railway viaduct strip (z = -38)
    if (Math.abs(x - -22) < 5.2 + extraMargin && Math.abs(z - 48) < 4.5 + extraMargin) return false;
    if (Math.hypot(x - -86, z - 48) < 5.5 + extraMargin) return false;
    if (Math.abs(z - -38) < 5.5 + extraMargin) return false;

    // Roadside buildings (all 10.5m clear off-road)
    const buildingSpots = [
      [-38.8, 1.5],
      [38.8, 1.5],
      [-32.6, 28.6],
      [32.6, 28.6],
      [-52.6, 43.3],
      [71.4, 52.7],
    ];
    for (const [bx, bz] of buildingSpots) {
      if (Math.hypot(x - bx, z - bz) < 8.5 + extraMargin) return false;
    }

    return true;
  }

  _addStaticBox(x, y, z, sx, sy, sz, material, rotY = 0, castShadow = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const body = new CANNON.Body({ mass: 0 });
    body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(0, rotY, 0);
    this.world.addBody(body);
    return { mesh, body };
  }

  _addDynamicBox(x, y, z, sx, sy, sz, mass, material, rotY = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass,
      linearDamping: 0.15,
      angularDamping: 0.25,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(0, rotY, 0);
    this.world.addBody(body);

    const item = { mesh, body, initialPos: new THREE.Vector3(x, y, z) };
    this.dynamicBodies.push(item);
    return item;
  }

  _buildSkyAndClouds() {
    // Atmospheric gradient sky dome
    const skyGeo = new THREE.SphereGeometry(330, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x071426) },
        midColor: { value: new THREE.Color(0x0f324d) },
        horizonColor: { value: new THREE.Color(0x284e63) },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, max(h, 0.0)));
          col = mix(col, topColor, smoothstep(0.22, 0.78, max(h, 0.0)));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyUniforms = skyMat.uniforms;
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Soft stylized clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.95,
      emissive: 0x334155,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.85,
    });
    const rand = seededRand(404);
    for (let i = 0; i < 14; i++) {
      const group = new THREE.Group();
      const puffs = 3 + Math.floor(rand() * 3);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(2.2 + rand() * 1.8, 1),
          cloudMat
        );
        puff.position.set((p - puffs / 2) * 2.4, (rand() - 0.5) * 0.8, (rand() - 0.5) * 1.6);
        puff.scale.y = 0.65;
        group.add(puff);
      }
      const angle = (i / 14) * Math.PI * 2;
      const dist = 55 + rand() * 110;
      group.position.set(Math.cos(angle) * dist, 30 + rand() * 10, Math.sin(angle) * dist);
      this.scene.add(group);
      this.clouds.push({ mesh: group, speed: 0.6 + rand() * 0.9, baseX: group.position.x });
    }
  }

  _buildRoadSegment(ax, az, bx, bz, width = 6.6) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);

    const roadMat = this.roadMat;
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.75,
    });
    const dashMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.65,
    });

    const group = new THREE.Group();
    group.position.set((ax + bx) / 2, 0.014, (az + bz) / 2);
    group.rotation.y = angle;

    // Asphalt strip
    const road = new THREE.Mesh(new THREE.PlaneGeometry(width, len), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    group.add(road);

    // Subtle stone shoulders / curbs
    const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.09, len), curbMat);
    curbL.position.set(-width / 2 - 0.2, 0.03, 0);
    curbL.receiveShadow = true;
    const curbR = curbL.clone();
    curbR.position.x = width / 2 + 0.2;
    group.add(curbL, curbR);

    // Dashed yellow center markings
    const usableLen = Math.max(0, len - 14);
    const dashCount = Math.floor(usableLen / 4.2);
    for (let i = 0; i < dashCount; i++) {
      const zPos = -usableLen / 2 + i * 4.2 + 2.1;
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.9), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.015, zPos);
      group.add(dash);
    }

    this.scene.add(group);

    // Roadside street lamps with warm road light pools & illumination
    if (len > 28) {
      if (!this._lampPoolTex) {
        this._lampPoolTex = makeCanvasTexture(128, 128, (ctx, w, h) => {
          const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
          g.addColorStop(0, "rgba(254, 240, 138, 0.92)");
          g.addColorStop(0.45, "rgba(245, 158, 11, 0.35)");
          g.addColorStop(1, "rgba(245, 158, 11, 0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        });
      }

      const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5 });
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.6,
      });
      const lampSteps = Math.floor(len / 28);
      for (let s = 1; s <= lampSteps; s++) {
        const t = s / (lampSteps + 1);
        const side = s % 2 === 0 ? 1 : -1;
        const lx = ax + dx * t + Math.cos(angle) * side * (width / 2 + 1.3);
        const lz = az + dz * t - Math.sin(angle) * side * (width / 2 + 1.3);
        if (!this._isClearForScenery(lx, lz, -3.2)) continue;

        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8), lampPostMat);
        pole.position.y = 2.2;
        pole.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.1), lampPostMat);
        arm.position.set(-side * 0.42, 4.35, 0);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), bulbMat);
        bulb.position.set(-side * 0.82, 4.2, 0);
        lamp.add(pole, arm, bulb);
        lamp.position.set(lx, 0, lz);
        lamp.rotation.y = -angle;
        this.scene.add(lamp);

        // Glowing light pool directly on the asphalt under the lamp
        const poolX = ax + dx * t + Math.cos(angle) * side * (width * 0.25);
        const poolZ = az + dz * t - Math.sin(angle) * side * (width * 0.25);
        const poolMat = new THREE.MeshBasicMaterial({
          map: this._lampPoolTex,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 10.5), poolMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(poolX, 0.032, poolZ);
        this.scene.add(pool);
        this.lampPools.push(poolMat);

        // Real PointLight on alternating lamps so cars & curbs pick up warm light
        if (s % 2 === 1 && this.lampLights.length < 14) {
          const pLight = new THREE.PointLight(0xfbbf24, 9, 20, 1.4);
          pLight.position.set(poolX, 4.0, poolZ);
          this.scene.add(pLight);
          this.lampLights.push(pLight);
        }
      }
    }
  }

  _buildRoadBridge(bx, bz, rotY, length = 22, width = 7.4) {
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
    });

    // Raised bridge deck (top y = 0.24) + gentle approach ramps on both ends
    this._addStaticBox(bx, 0.08, bz, width, 0.32, length, deckMat, rotY);
    const rampOffset = length / 2 + 1.8;
    [-1, 1].forEach((dir) => {
      const rx = bx + Math.sin(rotY) * rampOffset * dir;
      const rz = bz + Math.cos(rotY) * rampOffset * dir;
      const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, 4.2), deckMat);
      rampMesh.position.set(rx, 0.02, rz);
      rampMesh.rotation.order = "YXZ";
      rampMesh.rotation.y = rotY;
      rampMesh.rotation.x = dir * 0.08;
      rampMesh.receiveShadow = true;
      this.scene.add(rampMesh);

      const rb = new CANNON.Body({ mass: 0 });
      rb.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, 0.11, 2.1)));
      rb.position.set(rx, 0.02, rz);
      const q = new THREE.Quaternion().setFromEuler(rampMesh.rotation);
      rb.quaternion.set(q.x, q.y, q.z, q.w);
      this.world.addBody(rb);
    });

    // Side guardrails + warm glowing bridge posts
    const halfW = width / 2 - 0.15;
    [-halfW, halfW].forEach((sideX) => {
      const rx = bx + Math.cos(rotY) * sideX;
      const rz = bz - Math.sin(rotY) * sideX;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.75, length - 1.5), railMat);
      rail.position.set(rx, 0.65, rz);
      rail.rotation.y = rotY;
      rail.castShadow = true;
      this.scene.add(rail);

      for (let p = -length / 2 + 2; p <= length / 2 - 2; p += 5.5) {
        const px = rx + Math.sin(rotY) * p;
        const pz = rz + Math.cos(rotY) * p;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.38), glowMat);
        cap.position.set(px, 1.15, pz);
        this.scene.add(cap);
      }
    });
  }

  _buildGroundAndRoads() {
    // Physics ground plane
    const groundBody = new CANNON.Body({
      mass: 0,
      material: this.groundMaterial,
    });
    groundBody.addShape(new CANNON.Plane());
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);

    // Rich natural meadow turf texture (midnight-emerald palette with grass tufts)
    const turfTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#0e2a29";
      ctx.fillRect(0, 0, w, h);
      const rand = seededRand(101);
      for (let i = 0; i < 950; i++) {
        const gx = rand() * w;
        const gy = rand() * h;
        const r = 3 + rand() * 14;
        ctx.fillStyle =
          rand() > 0.5 ? "rgba(16, 108, 88, 0.22)" : "rgba(10, 56, 54, 0.28)";
        ctx.beginPath();
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle grass blade strokes
      ctx.strokeStyle = "rgba(45, 212, 191, 0.08)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 320; i++) {
        const bx = rand() * w;
        const by = rand() * h;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (rand() - 0.5) * 4, by - 5 - rand() * 5);
        ctx.stroke();
      }
    });
    turfTex.wrapS = THREE.RepeatWrapping;
    turfTex.wrapT = THREE.RepeatWrapping;
    turfTex.repeat.set(34, 34);

    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({
        map: turfTex,
        roughness: 0.94,
        metalness: 0.04,
      })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = true;
    this.scene.add(groundMesh);

    // Central roundabout
    const roadMat = this.roadMat;
    const centerDisc = new THREE.Mesh(new THREE.CircleGeometry(15.2, 48), roadMat);
    centerDisc.rotation.x = -Math.PI / 2;
    centerDisc.position.y = 0.015;
    centerDisc.receiveShadow = true;
    this.scene.add(centerDisc);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(13.8, 14.35, 48),
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.5,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    this.scene.add(ring);

    // Radial roads from central plaza to every zone
    Object.values(ZONES)
      .filter((z) => z.id !== "hero")
      .forEach((zone) => {
        this._buildRoadSegment(0, 0, zone.position.x, zone.position.z, 6.8);
      });

    // Outer scenic ring loop road connecting adjacent zones
    LOOP_SEGMENTS.forEach(([aId, bId]) => {
      const a = ZONES[aId].position;
      const b = ZONES[bId].position;
      this._buildRoadSegment(a.x, a.z, b.x, b.z, 5.8);
    });

    // Drivable road bridges spanning over West Lake, East Lake, and South Pond!
    const impactAngle = Math.atan2(ZONES.impact.position.x, ZONES.impact.position.z);
    this._buildRoadBridge(-28, -26, impactAngle, 24, 7.6);

    const expAngle = Math.atan2(ZONES.experience.position.x, ZONES.experience.position.z);
    this._buildRoadBridge(29, -26, expAngle, 24, 7.6);

    this._buildRoadBridge(0, 72, Math.PI / 2, 22, 6.8);
  }

  _buildMountains() {
    const rand = seededRand(777);
    const rockColors = [0x1e293b, 0x243447, 0x162436, 0x2c3e50];
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.65,
      metalness: 0.05,
      flatShading: true,
    });

    const peakCount = 42;
    for (let i = 0; i < peakCount; i++) {
      const angle = (i / peakCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const dist = 152 + rand() * 44;
      const mx = Math.cos(angle) * dist;
      const mz = Math.sin(angle) * dist;

      const radius = 18 + rand() * 16;
      const height = 22 + rand() * 28;
      const sides = 5 + Math.floor(rand() * 3);

      const mtnMat = new THREE.MeshStandardMaterial({
        color: rockColors[i % rockColors.length],
        roughness: 0.9,
        flatShading: true,
      });

      const mountain = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(radius, height, sides), mtnMat);
      body.position.y = height / 2 - 0.5;
      body.rotation.y = rand() * Math.PI;
      body.receiveShadow = true;
      mountain.add(body);

      // Snow cap on taller peaks
      if (height > 25) {
        const capH = height * 0.34;
        const capR = radius * 0.345;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(capR, capH, sides), snowMat);
        cap.position.y = height - capH / 2 - 0.42;
        cap.rotation.y = body.rotation.y;
        mountain.add(cap);
      }

      // Secondary foothill ridge
      if (rand() > 0.35) {
        const subH = height * 0.58;
        const subR = radius * 0.72;
        const sub = new THREE.Mesh(new THREE.ConeGeometry(subR, subH, sides), mtnMat);
        sub.position.set((rand() - 0.5) * radius * 0.9, subH / 2 - 0.5, (rand() - 0.5) * radius * 0.9);
        sub.rotation.y = rand() * Math.PI;
        mountain.add(sub);
      }

      mountain.position.set(mx, 0, mz);
      this.scene.add(mountain);
    }
  }

  _buildWaterPonds() {
    const bankMat = new THREE.MeshStandardMaterial({ color: 0x3f4e5c, roughness: 0.92 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.95 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, flatShading: true });
    const lilyMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.6 });
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xdb2777,
      emissiveIntensity: 0.3,
    });
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });

    const rand = seededRand(505);

    PONDS.forEach((pond) => {
      // Sandy outer shoreline
      const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 36), sandMat);
      shore.rotation.x = -Math.PI / 2;
      shore.scale.set(pond.rx + 1.5, pond.rz + 1.5, 1);
      shore.position.set(pond.x, 0.012, pond.z);
      shore.receiveShadow = true;
      this.scene.add(shore);

      // Stone basin rim
      const basin = new THREE.Mesh(new THREE.CircleGeometry(1, 36), bankMat);
      basin.rotation.x = -Math.PI / 2;
      basin.scale.set(pond.rx + 0.5, pond.rz + 0.5, 1);
      basin.position.set(pond.x, 0.018, pond.z);
      this.scene.add(basin);

      // Animated high-segment water surface
      const waterGeo = new THREE.CircleGeometry(1, 36);
      // Subdivide a bit via Ring/Plane for wave motion — use a radial grid plane clipped visually by ellipse
      const planeGeo = new THREE.PlaneGeometry(pond.rx * 1.92, pond.rz * 1.92, 22, 16);
      planeGeo.rotateX(-Math.PI / 2);
      // Snap plane vertices inside ellipse so water fits cleanly inside the shoreline
      const posAttr = planeGeo.attributes.position;
      const baseHeights = [];
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const nx = vx / pond.rx;
        const nz = vz / pond.rz;
        const r = Math.hypot(nx, nz);
        if (r > 0.98) {
          posAttr.setX(i, (vx / r) * 0.98);
          posAttr.setZ(i, (vz / r) * 0.98);
        }
        baseHeights.push(posAttr.getY(i));
      }
      planeGeo.computeVertexNormals();

      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0369a1,
        emissiveIntensity: 0.32,
        roughness: 0.1,
        metalness: 0.65,
        transparent: true,
        opacity: 0.84,
      });
      const waterMesh = new THREE.Mesh(planeGeo, waterMat);
      waterMesh.position.set(pond.x, 0.075, pond.z);
      waterMesh.receiveShadow = true;
      this.scene.add(waterMesh);
      this.waterMeshes.push({ mesh: waterMesh, baseHeights, pond });
      void waterGeo;

      // Shoreline boulders & reeds
      const rockCount = 12;
      for (let r = 0; r < rockCount; r++) {
        const ang = (r / rockCount) * Math.PI * 2 + rand() * 0.3;
        // Skip pier entrance on south side of northLake
        if (pond.hasPier && Math.abs(ang - Math.PI / 2) < 0.45) continue;

        const rx = pond.x + Math.cos(ang) * (pond.rx + 0.5 + rand() * 0.9);
        const rz = pond.z + Math.sin(ang) * (pond.rz + 0.5 + rand() * 0.9);
        const size = 0.45 + rand() * 0.7;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), rockMat);
        rock.position.set(rx, size * 0.45, rz);
        rock.scale.set(1.2, 0.7, 1.0);
        rock.rotation.set(rand(), rand(), rand());
        rock.castShadow = true;
        this.scene.add(rock);

        if (r % 2 === 0) {
          for (let stalk = 0; stalk < 3; stalk++) {
            const reed = new THREE.Mesh(
              new THREE.CylinderGeometry(0.03, 0.05, 1.1 + rand() * 0.6, 5),
              reedMat
            );
            reed.position.set(rx + (rand() - 0.5) * 0.8, 0.6, rz + (rand() - 0.5) * 0.8);
            reed.rotation.z = (rand() - 0.5) * 0.25;
            this.scene.add(reed);
          }
        }
      }

      // Lily pads & lotus blooms floating on water
      for (let l = 0; l < 5; l++) {
        const ang = rand() * Math.PI * 2;
        const rad = 0.25 + rand() * 0.52;
        const lx = pond.x + Math.cos(ang) * pond.rx * rad;
        const lz = pond.z + Math.sin(ang) * pond.rz * rad;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 14), lilyMat);
        pad.position.set(lx, 0.1, lz);
        this.scene.add(pad);

        if (l % 2 === 0) {
          const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), lotusMat);
          bloom.position.set(lx, 0.22, lz);
          this.scene.add(bloom);
        }
      }

      // Drivable wooden pier on North Lake!
      if (pond.hasPier) {
        const pierDeck = this._addStaticBox(pond.x, 0.22, pond.z + pond.rz - 1.5, 4.2, 0.24, 8.2, woodMat);
        void pierDeck;
        [-1.9, 1.9].forEach((px) => {
          [-3.2, 0.5, 3.6].forEach((pz) => {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.1, 8), woodMat);
            post.position.set(pond.x + px, 0.45, pond.z + pond.rz - 1.5 + pz);
            post.castShadow = true;
            this.scene.add(post);
          });
        });
      }
    });
  }

  _buildWaterfall() {
    // Rocky cliff waterfall pouring into North Lake from the north bank (0, -87)
    const wx = 0;
    const wz = -87.5;
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, flatShading: true });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85, flatShading: true });

    [
      [-3.5, 3.6, 0, 5.2, 7.2, 4.4],
      [3.5, 3.3, 0.2, 4.8, 6.6, 4.2],
      [0, 3.8, -1.6, 6.5, 7.8, 3.4],
    ].forEach(([ox, oy, oz, sx, sy, sz], i) => {
      const rock = this._addStaticBox(wx + ox, oy, wz + oz, sx, sy, sz, i === 2 ? mossMat : cliffMat);
      rock.mesh.rotation.y = (i - 1) * 0.18;
    });

    // Cascading water stream ribbon
    const fallMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.82,
      roughness: 0.15,
    });
    const stream = new THREE.Mesh(new THREE.BoxGeometry(3.2, 7.2, 0.55), fallMat);
    stream.position.set(wx, 3.5, wz + 1.0);
    stream.rotation.x = 0.14;
    this.scene.add(stream);

    // Animated falling splash droplets & mist at the base
    const mistMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.65 });
    const dropGeo = new THREE.SphereGeometry(0.32, 8, 8);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(dropGeo, mistMat);
      m.position.set(wx + (Math.random() - 0.5) * 3.4, 0.4 + Math.random() * 6.5, wz + 1.4 + Math.random() * 1.4);
      this.scene.add(m);
      this.waterfallDrops.push({ mesh: m, phase: Math.random() * 5, speed: 2.5 + Math.random() * 2.5 });
    }
  }

  _buildPerimeter() {
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      emissive: 0x0f172a,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.8,
    });

    const bound = 136;
    for (let p = -bound; p <= bound; p += 20) {
      [
        [p, -bound],
        [p, bound],
        [-bound, p],
        [bound, p],
      ].forEach(([x, z]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 1.5, 8), postMat);
        post.position.set(x, 0.75, z);
        post.castShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.6), capMat);
        cap.position.set(x, 1.6, z);
        this.scene.add(post, cap);
      });
    }
  }

  _buildHeroMonument() {
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.7,
    });

    // Main Welcome Arch behind spawn (at z = -10)
    this._addStaticBox(-6.5, 3.2, -10, 1.2, 6.4, 1.2, pillarMat);
    this._addStaticBox(6.5, 3.2, -10, 1.2, 6.4, 1.2, pillarMat);
    this._addStaticBox(0, 6.6, -10, 14.4, 1.1, 1.4, pillarMat);

    const heroTex = makeCanvasTexture(1024, 384, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#091524");
      grad.addColorStop(1, "#0f293a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      ctx.fillStyle = "#2dd4bf";
      ctx.font = "bold 32px Outfit, system-ui, sans-serif";
      ctx.fillText("FULL STACK ENGINEERING · ZOHO MTS", 54, 78);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 92px Outfit, system-ui, sans-serif";
      ctx.fillText("AVINASH R", 52, 178);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 34px Outfit, system-ui, sans-serif";
      ctx.fillText("Java · Spring Boot · MySQL · Redis · Kafka", 54, 250);

      ctx.fillStyle = "#f59e0b";
      ctx.font = "bold 28px Outfit, system-ui, sans-serif";
      ctx.fillText("100+ TB/day reclaimed  |  95% faster APIs  |  Drive to explore →", 54, 318);
    });

    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(12.2, 4.5),
      new THREE.MeshBasicMaterial({ map: heroTex })
    );
    board.position.set(0, 9.6, -10);
    this.scene.add(board);

    const boardBack = board.clone();
    boardBack.rotation.y = Math.PI;
    boardBack.position.z = -10.1;
    this.scene.add(boardBack);

    const loader = new THREE.TextureLoader();
    loader.load(
      PROFILE.portrait,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const portraitFrame = new THREE.Mesh(
          new THREE.BoxGeometry(3.6, 3.6, 0.35),
          [
            pillarMat,
            pillarMat,
            pillarMat,
            pillarMat,
            new THREE.MeshBasicMaterial({ map: tex }),
            pillarMat,
          ]
        );
        portraitFrame.position.set(-9.6, 3.1, -9.8);
        portraitFrame.rotation.y = 0.25;
        portraitFrame.castShadow = true;
        this.scene.add(portraitFrame);
      },
      undefined,
      () => {}
    );

    const trim = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.18, 1.5), glowMat);
    trim.position.set(0, 6.0, -10);
    this.scene.add(trim);

    const blockLabels = [
      { text: "JAVA", color: "#f59e0b", x: -4.2, z: 3.5 },
      { text: "SPRING", color: "#2dd4bf", x: -1.4, z: 3.5 },
      { text: "MYSQL", color: "#38bdf8", x: 1.4, z: 3.5 },
      { text: "KAFKA", color: "#a78bfa", x: 4.2, z: 3.5 },
    ];
    blockLabels.forEach((b) => {
      const mat = new THREE.MeshStandardMaterial({
        map: createCrateTexture(b.text, "#0f172a", b.color),
        roughness: 0.45,
      });
      this._addDynamicBox(b.x, 0.85, b.z, 1.5, 1.5, 1.5, 6, mat);
    });
  }

  _buildZonePads() {
    Object.values(ZONES).forEach((zone) => {
      const group = new THREE.Group();
      group.position.set(zone.position.x, 0.04, zone.position.z);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(4.6, 5.2, 40),
        new THREE.MeshBasicMaterial({
          color: zone.hex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
      );
      ring.rotation.x = -Math.PI / 2;

      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(4.5, 40),
        new THREE.MeshBasicMaterial({
          color: zone.hex,
          transparent: true,
          opacity: 0.14,
        })
      );
      inner.rotation.x = -Math.PI / 2;
      inner.position.y = -0.01;

      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(4.8, 4.8, 0.5, 32, 1, true),
        new THREE.MeshBasicMaterial({
          color: zone.hex,
          transparent: true,
          opacity: 0.25,
          side: THREE.DoubleSide,
        })
      );
      beacon.position.y = 0.25;

      group.add(ring, inner, beacon);
      this.scene.add(group);
      this.zonePads.set(zone.id, { ring, inner, beacon, zone });
    });
  }

  _buildImpactArena() {
    const cx = ZONES.impact.position.x;
    const cz = ZONES.impact.position.z;

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("IMPACT ARENA", "100+ TB/day · 95% Latency Cut", "#38bdf8"),
    });
    this._addStaticBox(cx, 3.2, cz - 10, 8.6, 3.6, 0.6, signMat);

    const offsets = [
      [-9, -6],
      [-3, -7],
      [3, -7],
      [9, -6],
    ];
    IMPACT_METRICS.forEach((m, idx) => {
      const [ox, oz] = offsets[idx];
      const tex = makeCanvasTexture(256, 384, (ctx, w, h) => {
        ctx.fillStyle = "#0a1626";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#" + m.color.toString(16).padStart(6, "0");
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 58px Outfit, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(m.value, w / 2, 130, w - 32);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 22px Outfit, system-ui, sans-serif";
        const words = m.label.split(" ");
        let line = "";
        let y = 210;
        words.forEach((word) => {
          const test = line + word + " ";
          if (ctx.measureText(test).width > w - 40) {
            ctx.fillText(line.trim(), w / 2, y);
            line = word + " ";
            y += 30;
          } else {
            line = test;
          }
        });
        if (line) ctx.fillText(line.trim(), w / 2, y);
      });

      this._addStaticBox(
        cx + ox,
        2.6,
        cz + oz - 7,
        2.6,
        5.2,
        1.2,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 })
      );

      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({
          color: m.color,
          emissive: m.color,
          emissiveIntensity: 0.65,
          roughness: 0.2,
        })
      );
      gem.position.set(cx + ox, 6.2, cz + oz - 7);
      this.scene.add(gem);
      this.animatedItems.push({ mesh: gem, baseY: 6.2, phase: idx * 1.3, spin: 1.6 });
    });
  }

  _buildBowlingAlley() {
    const bx = -34;
    const bz = -56;

    const laneMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 18), laneMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(bx, 0.02, bz);
    lane.receiveShadow = true;
    this.scene.add(lane);

    const pinMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3 });

    const rows = 4;
    const spacing = 1.05;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= r; c++) {
        const px = bx + (c - r / 2) * spacing;
        const pz = bz - 4.5 - r * spacing;

        const pinGroup = new THREE.Group();
        const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.3, 12), pinMat);
        bodyMesh.castShadow = true;
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.18, 12), stripeMat);
        neck.position.y = 0.28;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), pinMat);
        head.position.y = 0.66;
        pinGroup.add(bodyMesh, neck, head);
        pinGroup.position.set(px, 0.7, pz);
        this.scene.add(pinGroup);

        const body = new CANNON.Body({
          mass: 2.2,
          linearDamping: 0.12,
          angularDamping: 0.18,
        });
        body.addShape(new CANNON.Cylinder(0.2, 0.26, 1.35, 10));
        body.position.set(px, 0.7, pz);
        this.world.addBody(body);

        const item = { mesh: pinGroup, body, initialPos: new THREE.Vector3(px, 0.7, pz) };
        this.dynamicBodies.push(item);
        this.bowlingPins.push(item);
      }
    }

    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 20, 20),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.2,
        metalness: 0.4,
      })
    );
    ballMesh.castShadow = true;
    ballMesh.position.set(bx, 1.0, bz + 5.5);
    this.scene.add(ballMesh);

    const ballBody = new CANNON.Body({
      mass: 16,
      linearDamping: 0.1,
      angularDamping: 0.1,
    });
    ballBody.addShape(new CANNON.Sphere(0.95));
    ballBody.position.set(bx, 1.0, bz + 5.5);
    this.world.addBody(ballBody);

    this.bowlingBall = { mesh: ballMesh, body: ballBody, initialPos: new THREE.Vector3(bx, 1.0, bz + 5.5) };
    this.dynamicBodies.push(this.bowlingBall);
  }

  _buildExperienceDistrict() {
    const cx = ZONES.experience.position.x;
    const cz = ZONES.experience.position.z;

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("01 · EXPERIENCE", "Zoho MTS · Jun 2023 – Present", "#2dd4bf"),
    });
    this._addStaticBox(cx, 3.2, cz - 10, 8.8, 3.6, 0.6, signMat);

    const towerMat = new THREE.MeshStandardMaterial({ color: 0x0f2537, roughness: 0.4, metalness: 0.3 });
    this._addStaticBox(cx + 8, 5.5, cz - 7, 5.2, 11, 5.2, towerMat);

    for (let y = 2; y <= 9; y += 2.2) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x2dd4bf,
        emissiveIntensity: 0.9,
      });
      this.zohoLedMats.push(mat);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.22, 5.35), mat);
      strip.position.set(cx + 8, y, cz - 7);
      this.scene.add(strip);
    }

    const radar = new THREE.Group();
    radar.position.set(cx + 8, 11.8, cz - 7);
    const dish = new THREE.Mesh(
      new THREE.ConeGeometry(1.4, 0.8, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide })
    );
    dish.rotation.x = Math.PI / 3;
    radar.add(dish);
    this.scene.add(radar);
    this.animatedItems.push({ mesh: radar, baseY: 11.8, phase: 0, spin: 1.2, bobAmp: 0 });

    const podiumMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("IIT / IIM / ACM", "Campus Leadership 2020–21", "#f59e0b"),
    });
    this._addStaticBox(cx - 8, 2.2, cz - 7, 5.0, 4.4, 2.4, podiumMat);
  }

  _buildSkillsYardAndRamp() {
    const cx = ZONES.skills.position.x;
    const cz = ZONES.skills.position.z;

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("02 · SKILLS YARD", "Java · Spring · MySQL · Redis · Kafka", "#f59e0b"),
    });
    this._addStaticBox(cx - 10, 3.2, cz, 0.6, 3.6, 9.2, signMat);

    const rampX = cx + 22;
    const rampZ = cz;
    const rampMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.5, 5.4), rampMat);
    rampMesh.position.set(rampX, 1.05, rampZ);
    rampMesh.rotation.z = -0.26;
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    this.scene.add(rampMesh);

    const rampBody = new CANNON.Body({ mass: 0 });
    rampBody.addShape(new CANNON.Box(new CANNON.Vec3(4.25, 0.25, 2.7)));
    rampBody.position.set(rampX, 1.05, rampZ);
    rampBody.quaternion.setFromEuler(0, 0, -0.26);
    this.world.addBody(rampBody);

    const boostTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#0b1523";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 18;
      for (let i = 0; i < 3; i++) {
        const xOff = 40 + i * 65;
        ctx.beginPath();
        ctx.moveTo(xOff + 35, 36);
        ctx.lineTo(xOff, h / 2);
        ctx.lineTo(xOff + 35, h - 36);
        ctx.stroke();
      }
    });
    const boostMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.0),
      new THREE.MeshBasicMaterial({ map: boostTex })
    );
    boostMesh.rotation.x = -Math.PI / 2;
    boostMesh.position.set(rampX + 7.2, 0.03, rampZ);
    this.scene.add(boostMesh);
    this.boostPads.push({ x: rampX + 7.2, z: rampZ, radius: 3.4, cooldown: 0 });

    const skills = ["JAVA", "SPRING", "MYSQL", "REDIS", "KAFKA", "DOCKER", "JUNIT", "GIT", "GCP", "HLD/LLD"];
    let idx = 0;
    const baseZ = cz - 7;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3 - row; col++) {
        const label = skills[idx % skills.length];
        idx++;
        const mat = new THREE.MeshStandardMaterial({
          map: createCrateTexture(label, "#172554", "#f59e0b"),
          roughness: 0.5,
        });
        this._addDynamicBox(
          cx - 3 + row * 0.4,
          0.9 + row * 1.65,
          baseZ + col * 1.9 + row * 0.95,
          1.6,
          1.6,
          1.6,
          4.5,
          mat
        );
      }
    }
  }

  _buildProjectsSpeedway() {
    const cx = ZONES.projects.position.x;
    const cz = ZONES.projects.position.z;

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("03 · PROJECTS", "E-Commerce · macOS Site · Corona Tracker", "#a78bfa"),
    });
    this._addStaticBox(cx + 10, 3.2, cz, 0.6, 3.6, 9.6, signMat);

    const cards = [
      { code: "P01 · E-Commerce", sub: "Spring Boot + Vue + Docker", zOff: -8, color: "#a78bfa", type: "ecom" },
      { code: "P02 · macOS / iOS", sub: "Dual-Shell Portfolio", zOff: 0, color: "#38bdf8", type: "macos" },
      { code: "P03 · Corona Tracker", sub: "Chart.js + PHP Live Data", zOff: 8, color: "#2dd4bf", type: "chart" },
    ];
    cards.forEach((c, i) => {
      const screenTex = makeCanvasTexture(512, 320, (ctx, w, h) => {
        ctx.fillStyle = "#08121f";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, w - 16, h - 16);

        // Drive-in cinema header
        ctx.fillStyle = "#0f1e30";
        ctx.fillRect(20, 20, w - 40, 68);
        ctx.fillStyle = c.color;
        ctx.font = "bold 28px Outfit, system-ui, sans-serif";
        ctx.fillText(c.code, 34, 52);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "600 18px Outfit, system-ui, sans-serif";
        ctx.fillText(c.sub, 34, 78);

        // UI Mockup artwork inside drive-in screen
        if (c.type === "ecom") {
          for (let col = 0; col < 3; col++) {
            ctx.fillStyle = "#162a42";
            ctx.fillRect(28 + col * 155, 108, 138, 140);
            ctx.fillStyle = c.color;
            ctx.fillRect(40 + col * 155, 122, 114, 74);
            ctx.fillStyle = "#f8fafc";
            ctx.fillRect(40 + col * 155, 208, 76, 12);
            ctx.fillStyle = "#f59e0b";
            ctx.fillRect(40 + col * 155, 228, 52, 10);
          }
          ctx.fillStyle = "#2dd4bf";
          ctx.fillRect(28, 266, w - 56, 28);
        } else if (c.type === "macos") {
          ctx.fillStyle = "#12263d";
          ctx.fillRect(42, 108, w - 84, 152);
          ["#ef4444", "#f59e0b", "#22c55e"].forEach((dot, d) => {
            ctx.fillStyle = dot;
            ctx.beginPath();
            ctx.arc(62 + d * 18, 124, 5, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.fillStyle = "#38bdf8";
          ctx.fillRect(62, 145, 120, 96);
          ctx.fillStyle = "#1e3a5f";
          ctx.fillRect(198, 145, 245, 96);
          // Dock bar
          ctx.fillStyle = "rgba(255,255,255,0.16)";
          ctx.fillRect(120, 272, w - 240, 22);
        } else {
          ctx.strokeStyle = "#2dd4bf";
          ctx.lineWidth = 5;
          ctx.beginPath();
          const pts = [260, 230, 185, 130, 165, 195, 225, 250];
          pts.forEach((py, idx) => {
            const px = 42 + idx * 60;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.fillStyle = "#fb7185";
          ctx.font = "bold 24px Outfit, system-ui, sans-serif";
          ctx.fillText("LIVE COVID STATS · MADURAI", 44, 132);
        }
      });

      const mat = new THREE.MeshStandardMaterial({ map: screenTex, emissive: 0x0b1622, emissiveIntensity: 0.35 });
      this._addStaticBox(cx + 8, 2.5, cz + c.zOff, 1.4, 4.1, 6.2, mat);

      const orb = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.55, 0.16, 48, 8),
        new THREE.MeshStandardMaterial({
          color: c.color,
          emissive: c.color,
          emissiveIntensity: 0.55,
        })
      );
      orb.position.set(cx + 8, 5.5, cz + c.zOff);
      this.scene.add(orb);
      this.animatedItems.push({ mesh: orb, baseY: 5.5, phase: i * 1.1, spin: 1.5 });
    });
  }

  _buildEducationQuad() {
    const cx = ZONES.education.position.x;
    const cz = ZONES.education.position.z;

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("04 · EDUCATION", "TCE B.Tech IT · Best Outgoing Student", "#34d399"),
    });
    this._addStaticBox(cx, 3.2, cz + 10, 9.2, 3.6, 0.6, signMat);

    const pedMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 });
    this._addStaticBox(cx - 8, 1.2, cz + 6, 2.8, 2.4, 2.8, pedMat);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.4,
      metalness: 0.75,
      roughness: 0.2,
    });
    const trophy = new THREE.Group();
    trophy.position.set(cx - 8, 3.5, cz + 6);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.4, 1.4, 16), goldMat);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.75, 0.4, 16), goldMat);
    base.position.y = -0.8;
    trophy.add(cup, base);
    this.scene.add(trophy);
    this.animatedItems.push({ mesh: trophy, baseY: 3.5, phase: 0.7, spin: 1.1 });

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.5,
    });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.14, 10, 24), ringMat);
      ring.position.set(cx + 6 + i * 2.1, 3.2, cz + 6);
      this.scene.add(ring);
      this.animatedItems.push({ mesh: ring, baseY: 3.2, phase: i * 0.8, spin: 1.8 });
    }
  }

  _buildContactPitStop() {
    const cx = ZONES.contact.position.x;
    const cz = ZONES.contact.position.z;

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("HIRE ME // PIT STOP", "avinashroffl@gmail.com · LinkedIn · GitHub", "#fb7185"),
    });
    this._addStaticBox(cx, 3.4, cz + 10, 9.6, 3.8, 0.6, signMat);

    const spireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
    this._addStaticBox(cx + 8, 3.5, cz + 6, 1.8, 7.0, 1.8, spireMat);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 16, 16),
      new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        emissive: 0xf43f5e,
        emissiveIntensity: 1.1,
      })
    );
    beacon.position.set(cx + 8, 7.8, cz + 6);
    this.scene.add(beacon);
    this.animatedItems.push({ mesh: beacon, baseY: 7.8, phase: 0.2, spin: 0.8 });

    // Recruiter AI Assistant Kiosk (links to rag-portfolio)
    const aiSignMat = new THREE.MeshStandardMaterial({
      map: createSignTexture("ASK AVINASH AI", "Interview my RAG Portfolio → Hire Fit?", "#38bdf8"),
    });
    this._addStaticBox(cx - 8.5, 2.3, cz + 6.5, 5.2, 3.0, 0.7, aiSignMat, 0.38);
    const aiHolo = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.15,
        wireframe: true,
      })
    );
    aiHolo.position.set(cx - 8.5, 4.9, cz + 6.5);
    this.scene.add(aiHolo);
    this.animatedItems.push({ mesh: aiHolo, baseY: 4.9, phase: 0.4, spin: 1.8 });
  }

  _buildSoccerMiniGame() {
    const gx = 0;
    const gz = 44;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    this._addStaticBox(gx + 6, 1.6, gz - 3.2, 0.35, 3.2, 0.35, frameMat);
    this._addStaticBox(gx + 6, 1.6, gz + 3.2, 0.35, 3.2, 0.35, frameMat);
    this._addStaticBox(gx + 6, 3.2, gz, 0.35, 0.35, 6.75, frameMat);
    this._addStaticBox(gx + 8.2, 1.6, gz, 0.25, 3.2, 6.4, new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.22,
    }));

    const ballTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#0f172a";
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          if ((x + y) % 2 === 0) ctx.fillRect(x * 64 + 12, y * 64 + 12, 40, 40);
        }
      }
    });
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 20, 20),
      new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45 })
    );
    ballMesh.castShadow = true;
    ballMesh.position.set(gx - 5, 1.2, gz);
    this.scene.add(ballMesh);

    const ballBody = new CANNON.Body({
      mass: 6,
      linearDamping: 0.14,
      angularDamping: 0.16,
    });
    ballBody.addShape(new CANNON.Sphere(1.15));
    ballBody.position.set(gx - 5, 1.2, gz);
    this.world.addBody(ballBody);

    this.soccerBall = {
      mesh: ballMesh,
      body: ballBody,
      initialPos: new THREE.Vector3(gx - 5, 1.2, gz),
      goalCenter: new THREE.Vector3(gx + 7, 1.5, gz),
    };
    this.dynamicBodies.push(this.soccerBall);
  }

  _buildForestAndRocks() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
    const pineMats = [
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0x115e59, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82 }),
    ];
    const oakMats = [
      new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.85, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85, flatShading: true }),
    ];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, flatShading: true });
    const rand = seededRand(909);

    let placedTrees = 0;
    let attempts = 0;

    while (placedTrees < 145 && attempts < 1100) {
      attempts++;
      const x = (rand() - 0.5) * 264;
      const z = (rand() - 0.5) * 264;
      if (!this._isClearForScenery(x, z, 0.5)) continue;

      placedTrees++;
      const scale = 0.82 + rand() * 0.65;
      const tree = new THREE.Group();

      if (rand() > 0.36) {
        // Multi-tier Pine Tree
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.2, 7), trunkMat);
        trunk.position.y = 1.1;
        trunk.castShadow = true;

        const matA = pineMats[placedTrees % pineMats.length];
        const matB = pineMats[(placedTrees + 1) % pineMats.length];

        const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.9, 7), matA);
        c1.position.y = 2.9;
        c1.castShadow = true;
        const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.5, 7), matB);
        c2.position.y = 4.3;
        c2.castShadow = true;
        const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.9, 7), matA);
        c3.position.y = 5.6;
        c3.castShadow = true;

        tree.add(trunk, c1, c2, c3);
      } else {
        // Broadleaf Oak Tree
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, 2.5, 7), trunkMat);
        trunk.position.y = 1.25;
        trunk.castShadow = true;

        const mat = oakMats[placedTrees % oakMats.length];
        const canopy1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 0), mat);
        canopy1.position.set(0, 3.3, 0);
        canopy1.castShadow = true;
        const canopy2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), mat);
        canopy2.position.set(0.75, 2.95, 0.45);
        canopy2.castShadow = true;
        const canopy3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), mat);
        canopy3.position.set(-0.7, 3.0, -0.4);
        canopy3.castShadow = true;

        tree.add(trunk, canopy1, canopy2, canopy3);
      }

      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);
      tree.rotation.y = rand() * Math.PI * 2;
      this.scene.add(tree);
      this.treeSwings.push({ mesh: tree, baseRotY: tree.rotation.y, phase: rand() * Math.PI * 2 });

      // Physics trunk collider for trees inside drivable campus bounds
      if (Math.abs(x) < 130 && Math.abs(z) < 130) {
        const body = new CANNON.Body({ mass: 0 });
        body.addShape(new CANNON.Cylinder(0.42 * scale, 0.42 * scale, 2.6, 8));
        body.position.set(x, 1.3, z);
        this.world.addBody(body);
      }
    }

    // Forest bushes & decorative rock clusters
    for (let i = 0; i < 64; i++) {
      const x = (rand() - 0.5) * 252;
      const z = (rand() - 0.5) * 252;
      if (!this._isClearForScenery(x, z, 0.2)) continue;

      if (i % 2 === 0) {
        const bush = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.65 + rand() * 0.4, 0),
          oakMats[i % oakMats.length]
        );
        bush.position.set(x, 0.45, z);
        bush.scale.set(1.2, 0.75, 1.1);
        bush.castShadow = true;
        this.scene.add(bush);
      } else {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + rand() * 0.65, 0), rockMat);
        rock.position.set(x, 0.35, z);
        rock.scale.set(1.3, 0.7, 1.0);
        rock.rotation.set(rand(), rand(), rand());
        rock.castShadow = true;
        this.scene.add(rock);
      }
    }
  }

  _buildRoadSignposts() {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4 });
    const signs = [
      { x: -11, z: -12, title: "↖ IMPACT", sub: "100+ TB · Bowling", color: "#38bdf8", rotY: 0.6 },
      { x: 11, z: -12, title: "EXPERIENCE ↗", sub: "Zoho MTS · Leadership", color: "#2dd4bf", rotY: -0.6 },
      { x: -15, z: 7, title: "← SKILLS YARD", sub: "Ramp & Crates", color: "#f59e0b", rotY: 1.2 },
      { x: 15, z: 7, title: "PROJECTS →", sub: "E-Com · OS · Tracker", color: "#a78bfa", rotY: -1.2 },
      { x: -11, z: 14, title: "↙ EDUCATION", sub: "TCE · Certs", color: "#34d399", rotY: 2.3 },
      { x: 11, z: 14, title: "CONTACT ↘", sub: "Hire Me · Soccer", color: "#fb7185", rotY: -2.3 },
    ];

    signs.forEach((s) => {
      const grp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 8), postMat);
      pole.position.y = 1.4;
      pole.castShadow = true;

      const boardMat = new THREE.MeshStandardMaterial({
        map: createSignTexture(s.title, s.sub, s.color),
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.45, 0.14), boardMat);
      board.position.y = 2.6;
      board.castShadow = true;

      grp.add(pole, board);
      grp.position.set(s.x, 0, s.z);
      grp.rotation.y = s.rotY;
      this.scene.add(grp);
    });
  }

  _buildBirds() {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b });

    const rand = seededRand(314);
    for (let i = 0; i < 12; i++) {
      const bird = new THREE.Group();

      const body = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.72, 6), bodyMat);
      body.rotation.x = Math.PI / 2;

      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), beakMat);
      beak.rotation.x = Math.PI / 2;
      beak.position.z = 0.42;

      const wingGeo = new THREE.BoxGeometry(0.75, 0.04, 0.28);
      const leftWingPivot = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, wingMat);
      leftWing.position.x = 0.36;
      leftWingPivot.add(leftWing);

      const rightWingPivot = new THREE.Group();
      const rightWing = new THREE.Mesh(wingGeo, wingMat);
      rightWing.position.x = -0.36;
      rightWingPivot.add(rightWing);

      bird.add(body, beak, leftWingPivot, rightWingPivot);
      bird.scale.setScalar(0.95 + rand() * 0.45);
      this.scene.add(bird);

      // Organize into 2 loose V-flocks + solo gliders crossing campus
      const flock = i < 6 ? 0 : 1;
      const memberOffset = i % 6;
      this.birds.push({
        mesh: bird,
        leftWing: leftWingPivot,
        rightWing: rightWingPivot,
        radiusX: 38 + flock * 28 + rand() * 18,
        radiusZ: 34 + flock * 22 + rand() * 18,
        centerX: flock === 0 ? -10 : 14,
        centerZ: flock === 0 ? -12 : 16,
        altitude: 8.5 + rand() * 3.5,
        speed: (0.12 + flock * 0.03) * (flock === 0 ? 1 : -1),
        angleOffset: memberOffset * 0.14 + flock * 2.2,
        flapSpeed: 7.5 + rand() * 2.5,
        flapPhase: rand() * Math.PI * 2,
      });
    }
  }

  _buildMowableGrass() {
    const rand = seededRand(2026);
    const maxTufts = 2500;

    // Crossed blade tuft geometry
    const bladeGeo = new THREE.ConeGeometry(0.16, 0.72, 4);
    bladeGeo.translate(0, 0.34, 0);
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.85,
      flatShading: true,
    });

    this.grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, maxTufts);
    this.grassMesh.receiveShadow = true;

    let count = 0;
    let attempts = 0;
    const cellSize = 4;

    while (count < maxTufts && attempts < 14000) {
      attempts++;
      const x = (rand() - 0.5) * 252;
      const z = (rand() - 0.5) * 252;
      if (!this._isOnGrass(x, z)) continue;

      const rotY = rand() * Math.PI * 2;
      const scale = 0.75 + rand() * 0.75;

      this._dummy.position.set(x, 0, z);
      this._dummy.rotation.set((rand() - 0.5) * 0.15, rotY, (rand() - 0.5) * 0.15);
      this._dummy.scale.set(scale, scale, scale);
      this._dummy.updateMatrix();
      this.grassMesh.setMatrixAt(count, this._dummy.matrix);

      this.grassTufts.push({ x, z, rotY, scale, alive: true });

      const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
      if (!this.grassGrid.has(key)) this.grassGrid.set(key, []);
      this.grassGrid.get(key).push(count);
      count++;
    }

    this.grassMesh.count = count;
    this.grassMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.grassMesh);

    // Off-road bare-earth tire track ring buffer
    const maxRuts = 750;
    const rutGeo = new THREE.PlaneGeometry(0.66, 1.05);
    rutGeo.rotateX(-Math.PI / 2);
    const rutMat = new THREE.MeshStandardMaterial({
      color: 0x3b2d22,
      roughness: 0.96,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.tireRutMesh = new THREE.InstancedMesh(rutGeo, rutMat, maxRuts);
    this.tireRutMesh.count = 0;
    this.tireRutMesh.receiveShadow = true;
    this.scene.add(this.tireRutMesh);
  }

  _mowAndTrackGrass(car) {
    if (!this.grassMesh || !this.tireRutMesh) return;
    const carPos = car.chassisBody.position;
    if (carPos.y > 1.35) return; // Airborne off the ramp

    let grassChanged = false;
    let rutsChanged = false;
    const cellSize = 4;
    const mowRadiusSq = 1.25 * 1.25;

    // Check all 4 wheels for mowing 3D grass tufts
    for (let w = 0; w < car.wheelMeshes.length; w++) {
      const wp = car.wheelMeshes[w].position;
      const cx = Math.floor(wp.x / cellSize);
      const cz = Math.floor(wp.z / cellSize);

      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = this.grassGrid.get(`${cx + dx},${cz + dz}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const idx = bucket[i];
            const tuft = this.grassTufts[idx];
            if (!tuft.alive) continue;
            const ddx = wp.x - tuft.x;
            const ddz = wp.z - tuft.z;
            if (ddx * ddx + ddz * ddz < mowRadiusSq) {
              tuft.alive = false;
              this._dummy.position.set(tuft.x, -0.5, tuft.z);
              this._dummy.scale.set(0, 0, 0);
              this._dummy.updateMatrix();
              this.grassMesh.setMatrixAt(idx, this._dummy.matrix);
              grassChanged = true;
              if (Math.random() < 0.45) {
                car.emitGrassClipping?.(wp);
              }
            }
          }
        }
      }
    }

    // Stamp bare-earth tire tracks under rear wheels (indices 2 & 3) when on grass
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.carGroup.quaternion);
    const carYaw = Math.atan2(fwd.x, fwd.z);
    for (let r = 0; r < 2; r++) {
      const wp = car.wheelMeshes[2 + r].position;
      if (!this._isOnGrass(wp.x, wp.z)) continue;
      const prev = this.lastRutPos[r];
      const moved = Math.hypot(wp.x - prev.x, wp.z - prev.y);
      if (moved >= 0.72) {
        prev.set(wp.x, wp.z);
        this._dummy.position.set(wp.x, 0.026, wp.z);
        this._dummy.rotation.set(0, carYaw, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.tireRutMesh.setMatrixAt(this.tireRutCursor, this._dummy.matrix);
        this.tireRutCursor = (this.tireRutCursor + 1) % 750;
        if (this.tireRutCount < 750) this.tireRutCount++;
        rutsChanged = true;
      }
    }

    if (grassChanged) this.grassMesh.instanceMatrix.needsUpdate = true;
    if (rutsChanged) {
      this.tireRutMesh.count = this.tireRutCount;
      this.tireRutMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _buildNatureWildlife() {
    const rand = seededRand(616);

    // Wildflower patches scattered on meadows
    const flowerColors = [0xf472b6, 0xfbbf24, 0x38bdf8, 0xc084fc];
    const flowerGeo = new THREE.DodecahedronGeometry(0.18, 0);
    for (let i = 0; i < 65; i++) {
      const fx = (rand() - 0.5) * 140;
      const fz = (rand() - 0.5) * 140;
      if (!this._isOnGrass(fx, fz)) continue;
      const mat = new THREE.MeshStandardMaterial({
        color: flowerColors[i % flowerColors.length],
        emissive: flowerColors[i % flowerColors.length],
        emissiveIntensity: 0.2,
      });
      const flower = new THREE.Mesh(flowerGeo, mat);
      flower.position.set(fx, 0.22, fz);
      this.scene.add(flower);
    }

    // Swimming koi fish in ponds
    const koiMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const koiGeo = new THREE.BoxGeometry(0.42, 0.08, 0.16);
    PONDS.forEach((pond, pIdx) => {
      for (let k = 0; k < 4; k++) {
        const fish = new THREE.Mesh(koiGeo, koiMat);
        fish.position.set(pond.x, 0.05, pond.z);
        this.scene.add(fish);
        this.koiFish.push({
          mesh: fish,
          pond,
          rx: pond.rx * (0.35 + k * 0.11),
          rz: pond.rz * (0.35 + k * 0.11),
          speed: (0.45 + k * 0.12) * (k % 2 === 0 ? 1 : -1),
          phase: pIdx * 1.5 + k * 1.7,
        });
      }
    });

    // Fluttering butterflies (active during Sunny / Sunset)
    const bColors = [0xfde047, 0xf472b6, 0x38bdf8, 0x34d399];
    const wingGeo = new THREE.PlaneGeometry(0.24, 0.18);
    for (let i = 0; i < 16; i++) {
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: bColors[i % bColors.length], side: THREE.DoubleSide });
      const wl = new THREE.Mesh(wingGeo, mat);
      wl.position.x = 0.12;
      const wr = new THREE.Mesh(wingGeo, mat);
      wr.position.x = -0.12;
      grp.add(wl, wr);
      const bx = (rand() - 0.5) * 90;
      const bz = (rand() - 0.5) * 90;
      grp.position.set(bx, 1.4, bz);
      this.scene.add(grp);
      this.butterflies.push({
        mesh: grp,
        wl,
        wr,
        cx: bx,
        cz: bz,
        radius: 2.2 + rand() * 3.5,
        speed: 0.9 + rand() * 0.8,
        phase: rand() * Math.PI * 2,
      });
    }

    // Glowing fireflies near ponds & forest (active during Sunset / Storm / Night)
    this.fireflyCount = 65;
    const fPos = new Float32Array(this.fireflyCount * 3);
    this.fireflySeeds = [];
    for (let i = 0; i < this.fireflyCount; i++) {
      const pond = PONDS[i % PONDS.length];
      const angle = rand() * Math.PI * 2;
      const rad = 4 + rand() * 14;
      const x = pond.x + Math.cos(angle) * rad;
      const z = pond.z + Math.sin(angle) * rad;
      const y = 0.8 + rand() * 2.4;
      fPos[i * 3] = x;
      fPos[i * 3 + 1] = y;
      fPos[i * 3 + 2] = z;
      this.fireflySeeds.push({ x, y, z, phase: rand() * Math.PI * 2 });
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute("position", new THREE.BufferAttribute(fPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: 0xd9f99d,
      size: 0.42,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflyPoints = new THREE.Points(fGeo, this.fireflyMat);
    this.scene.add(this.fireflyPoints);
  }

  _buildSkidMarks() {
    const maxSkids = 450;
    const skidGeo = new THREE.PlaneGeometry(0.45, 0.85);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x090d14,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, maxSkids);
    this.skidMesh.count = 0;
    this.scene.add(this.skidMesh);
  }

  _stampDriftSkid(car, isDrifting) {
    if (!this.skidMesh || !isDrifting || car.chassisBody.position.y > 1.35 || car.speedKmh < 12) return;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(car.carGroup.quaternion);
    const yaw = Math.atan2(fwd.x, fwd.z);
    let changed = false;

    for (let r = 0; r < 2; r++) {
      const wp = car.wheelMeshes[2 + r].position;
      if (this._isOnGrass(wp.x, wp.z)) continue;
      const prev = this.lastSkidPos[r];
      if (Math.hypot(wp.x - prev.x, wp.z - prev.y) >= 0.55) {
        prev.set(wp.x, wp.z);
        this._dummy.position.set(wp.x, 0.025, wp.z);
        this._dummy.rotation.set(0, yaw, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.skidMesh.setMatrixAt(this.skidCursor, this._dummy.matrix);
        this.skidCursor = (this.skidCursor + 1) % 450;
        if (this.skidCount < 450) this.skidCount++;
        changed = true;
      }
    }
    if (changed) {
      this.skidMesh.count = this.skidCount;
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _buildCollectibleOrbs() {
    const spots = [
      [0, -70, "Pier Vista"],
      [-52, 24, "Ramp Apex"],
      [-28, -26, "West Bridge"],
      [29, -26, "East Bridge"],
      [0, -83, "Waterfall Mist"],
      [-86, -18, "Forest Clearing"],
      [88, -18, "Zoho Backlot"],
      [0, 44, "Midfield Pitch"],
      [-76, 56, "South Woods"],
      [76, 56, "Pit-Stop Trail"],
    ];

    const orbGeo = new THREE.OctahedronGeometry(0.7, 0);
    const ringGeo = new THREE.TorusGeometry(1.05, 0.08, 8, 24);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      metalness: 0.5,
      roughness: 0.2,
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });

    spots.forEach(([x, z, label], idx) => {
      const grp = new THREE.Group();
      const gem = new THREE.Mesh(orbGeo, orbMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      grp.add(gem, ring);
      const y = idx === 1 ? 2.4 : 1.45;
      grp.position.set(x, y, z);
      this.scene.add(grp);
      this.orbs.push({ mesh: grp, x, y, z, label, collected: false, phase: idx * 0.7 });
    });
  }

  _buildTimeTrialCheckpoints() {
    const gates = [
      { x: 0, z: -52, rotY: Math.PI / 2, label: "START / FINISH" },
      { x: 66, z: -14, rotY: 0.1, label: "CP 2" },
      { x: 62, z: 48, rotY: -0.35, label: "CP 3" },
      { x: 0, z: 72, rotY: Math.PI / 2, label: "CP 4" },
      { x: -62, z: 48, rotY: 0.35, label: "CP 5" },
    ];

    gates.forEach((g, idx) => {
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: idx === 0 ? 0xf59e0b : 0x38bdf8,
        transparent: true,
        opacity: idx === 0 ? 0.65 : 0.28,
        side: THREE.DoubleSide,
      });
      const arch = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.22, 8, 28, Math.PI), mat);
      grp.add(arch);
      grp.position.set(g.x, 0.1, g.z);
      grp.rotation.y = g.rotY;
      this.scene.add(grp);
      this.checkpoints.push({ ...g, mesh: arch, mat });
    });
  }

  _buildFireworks() {
    const geo = new THREE.SphereGeometry(0.24, 6, 6);
    const palette = [0xf43f5e, 0xfbbf24, 0x2dd4bf, 0x38bdf8, 0xa78bfa];
    for (let i = 0; i < 45; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.fireworkParticles.push({ mesh: m, vel: new THREE.Vector3(), life: 0 });
    }
  }

  triggerFireworks(x = 0, y = 12, z = -10) {
    for (const f of this.fireworkParticles) {
      f.mesh.position.set(x, y, z);
      f.mesh.visible = true;
      f.mesh.material.opacity = 1;
      f.life = 1.6 + Math.random() * 0.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = 7 + Math.random() * 11;
      f.vel.set(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 4,
        Math.sin(phi) * Math.sin(theta) * spd
      );
    }
  }

  setWeatherEffects(mood) {
    this.weatherMood = mood;
    if (this.roadMat) {
      this.roadMat.roughness = THREE.MathUtils.lerp(0.84, 0.22, mood.wetness || 0);
      this.roadMat.metalness = THREE.MathUtils.lerp(0.08, 0.42, mood.wetness || 0);
    }
    const night = mood.nightFactor || 0;
    for (const poolMat of this.lampPools) {
      poolMat.opacity = 0.22 + night * 0.48;
    }
    for (const pLight of this.lampLights) {
      pLight.intensity = 6 + night * 14;
    }
    for (const wMat of this.windowMats) {
      wMat.emissiveIntensity = 0.35 + night * 1.1;
    }
  }

  getCollectedOrbsCount() {
    return this.orbs.filter((o) => o.collected).length;
  }

  getMowedCount() {
    let c = 0;
    for (let i = 0; i < this.grassTufts.length; i++) {
      if (!this.grassTufts[i].alive) c++;
    }
    return c;
  }

  getWaterfallProximity(pos) {
    const dist = Math.hypot(pos.x - 0, pos.z - -82);
    return Math.max(0, Math.min(1, 1 - (dist - 8) / 32));
  }

  triggerHonkEasterEggs(car) {
    this.birdScatterBoost = 2.6;
    const cp = car.chassisBody.position;
    // Zoho Data Center LED pulse
    if (Math.hypot(cp.x - ZONES.experience.position.x, cp.z - ZONES.experience.position.z) < 20) {
      this.zohoPulseTimer = 1.6;
      this.onEvent("zohoSync");
    }
    // Ask AI Kiosk at Contact Pit-Stop (cx=50, cz=72 -> kiosk at 41.5, 78.5)
    if (Math.hypot(cp.x - 41.5, cp.z - 78.5) < 13) {
      this.onEvent("openRagAI");
    }
    // Express Train overhead greeting
    if (Math.abs(cp.z - -38) < 20) {
      this.onEvent("trainHonk");
    }
  }

  _buildCampfireAndBridge() {
    // Forest campfire clearing at (-86, 48)
    const fx = -86;
    const fz = 48;
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, flatShading: true });
    const logMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), rockMat);
      stone.position.set(fx + Math.cos(ang) * 1.15, 0.2, fz + Math.sin(ang) * 1.15);
      this.scene.add(stone);
    }
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.5, 6), logMat);
      log.position.set(fx, 0.22, fz);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (i / 3) * Math.PI;
      this.scene.add(log);
    }

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.15, 7),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
    );
    flame.position.set(fx, 0.72, fz);
    this.scene.add(flame);
    this.animatedItems.push({ mesh: flame, baseY: 0.72, phase: 0.5, spin: 3.5 });

    this.campfireLight = new THREE.PointLight(0xfb923c, 6, 22, 1.4);
    this.campfireLight.position.set(fx, 1.8, fz);
    this.scene.add(this.campfireLight);

    const emberMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const emberGeo = new THREE.SphereGeometry(0.08, 6, 6);
    for (let i = 0; i < 12; i++) {
      const e = new THREE.Mesh(emberGeo, emberMat);
      e.position.set(fx + (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 2.5, fz + (Math.random() - 0.5) * 0.6);
      this.scene.add(e);
      this.campfireEmbers.push({ mesh: e, fx, fz, speed: 1.2 + Math.random() * 1.4, phase: Math.random() * 5 });
    }

    // Wooden stream bridge & creek at (-22, 48)
    const bx = -22;
    const bz = 48;
    const creek = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 13),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0369a1,
        emissiveIntensity: 0.3,
        roughness: 0.15,
        transparent: true,
        opacity: 0.85,
      })
    );
    creek.rotation.x = -Math.PI / 2;
    creek.rotation.z = 0.55;
    creek.position.set(bx, 0.03, bz);
    this.scene.add(creek);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    this._addStaticBox(bx, 0.25, bz, 6.2, 0.26, 3.8, woodMat, 0.55);
    [-1.7, 1.7].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.55, 0.18), woodMat);
      rail.position.set(
        bx + Math.sin(0.55) * rz,
        0.58,
        bz + Math.cos(0.55) * rz
      );
      rail.rotation.y = 0.55;
      rail.castShadow = true;
      this.scene.add(rail);
    });
  }

  _buildTownBuildings() {
    const buildings = [
      { x: -38.8, z: 1.5, rot: 0.31, w: 6.4, h: 5.5, d: 5.4, color: 0x1e293b, roof: 0xf59e0b, label: "JAVA CAFÉ" },
      { x: 38.8, z: 1.5, rot: -0.31, w: 7.0, h: 7.2, d: 5.8, color: 0x0f2537, roof: 0x2dd4bf, label: "SPRING HUB" },
      { x: -32.6, z: 28.6, rot: 0.96, w: 6.8, h: 6.0, d: 6.0, color: 0x1e293b, roof: 0x38bdf8, label: "CLOUD GARAGE" },
      { x: 32.6, z: 28.6, rot: -0.96, w: 7.2, h: 8.4, d: 6.2, color: 0x162436, roof: 0xa78bfa, label: "KAFKA RELAY" },
      { x: -52.6, z: 43.3, rot: -1.11, w: 7.8, h: 6.6, d: 5.8, color: 0x1f2937, roof: 0x34d399, label: "TCE DORMS" },
      { x: 71.4, z: 52.7, rot: -2.03, w: 6.8, h: 6.2, d: 5.6, color: 0x1e293b, roof: 0xfb7185, label: "TECH LOUNGE" },
    ];

    buildings.forEach((b) => {
      const grp = new THREE.Group();
      grp.position.set(b.x, 0, b.z);
      grp.rotation.y = b.rot;

      const wallMat = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.72 });
      const walls = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
      walls.position.y = b.h / 2;
      walls.castShadow = true;
      walls.receiveShadow = true;
      grp.add(walls);

      // Physics collider aligned to building rotation
      const body = new CANNON.Body({ mass: 0 });
      body.addShape(new CANNON.Box(new CANNON.Vec3(b.w / 2, b.h / 2, b.d / 2)));
      body.position.set(b.x, b.h / 2, b.z);
      body.quaternion.setFromEuler(0, b.rot, 0);
      this.world.addBody(body);

      const roofMat = new THREE.MeshStandardMaterial({
        color: b.roof,
        roughness: 0.45,
        emissive: b.roof,
        emissiveIntensity: 0.16,
      });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.45, b.d + 0.6), roofMat);
      roof.position.y = b.h + 0.22;
      roof.castShadow = true;
      grp.add(roof);

      const winMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.5,
      });
      this.windowMats.push(winMat);
      for (let wy = 1.6; wy < b.h - 0.8; wy += 1.9) {
        for (let wx = -b.w / 2 + 1.4; wx <= b.w / 2 - 1.4; wx += 2.0) {
          const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.12), winMat);
          w1.position.set(wx, wy, b.d / 2 + 0.04);
          const w2 = w1.clone();
          w2.position.z = -b.d / 2 - 0.04;
          grp.add(w1, w2);
        }
      }

      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(b.w * 0.78, 1.15),
        new THREE.MeshBasicMaterial({ map: createSignTexture(b.label, "Campus District", "#2dd4bf") })
      );
      sign.position.set(0, b.h - 0.8, b.d / 2 + 0.08);
      grp.add(sign);
      this.scene.add(grp);
    });
  }

  _buildRailwayAndTrain() {
    // Elevated East-West Railway Viaduct Bridge at z = -38, y = 7.4m (cars drive freely underneath!)
    const tz = -38;
    const deckY = 7.4;
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });

    // Viaduct deck & side parapet beams
    const deck = new THREE.Mesh(new THREE.BoxGeometry(278, 0.75, 4.4), stoneMat);
    deck.position.set(0, deckY, tz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.scene.add(deck);

    [-2.05, 2.05].forEach((oz) => {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(278, 0.55, 0.3), stoneMat);
      parapet.position.set(0, deckY + 0.5, tz + oz);
      this.scene.add(parapet);
    });

    // Twin steel rails
    [-0.9, 0.9].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(278, 0.18, 0.14), railMat);
      rail.position.set(0, deckY + 0.48, tz + rz);
      this.scene.add(rail);
    });

    // Wooden sleepers every 2.5m
    for (let x = -136; x <= 136; x += 2.6) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 2.8), tieMat);
      tie.position.set(x, deckY + 0.4, tz);
      this.scene.add(tie);
    }

    // Viaduct support pillars placed cleanly off-road
    const pillarXs = [-125, -98, -74, -50, -20, 0, 20, 50, 74, 98, 125];
    pillarXs.forEach((px) => {
      this._addStaticBox(px, deckY / 2, tz, 2.2, deckY, 2.2, stoneMat);
    });

    // Mountain tunnel portals at both ends
    const portalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x020617 });
    [-136, 136].forEach((px) => {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(5.5, 6.2, 6.8), portalMat);
      arch.position.set(px, deckY + 2.4, tz);
      const voidHole = new THREE.Mesh(new THREE.BoxGeometry(5.7, 4.2, 4.0), darkMat);
      voidHole.position.set(px, deckY + 2.0, tz);
      this.scene.add(arch, voidHole);
    });

    // Animated 4-Car Express Train (Locomotive + 3 Passenger Carriages)
    this.trainGroup = new THREE.Group();
    const locoMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.4 });
    const carMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.3 });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 0.45,
    });
    const trainWinMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
    });

    // Locomotive (leading +X)
    const loco = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.3, 2.45), locoMat);
    loco.position.set(0, 1.65, 0);
    loco.castShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.4, 6), stripeMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.set(5.3, 1.45, 0);
    const beam = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), trainWinMat);
    beam.position.set(4.3, 1.85, 0);
    this.trainGroup.add(loco, nose, beam);

    // 3 Passenger carriages trailing behind
    for (let c = 1; c <= 3; c++) {
      const cx = -c * 9.6;
      const coach = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.1, 2.35), carMat);
      coach.position.set(cx, 1.55, 0);
      coach.castShadow = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(8.65, 0.25, 2.38), stripeMat);
      band.position.set(cx, 1.0, 0);
      this.trainGroup.add(coach, band);

      for (let wx = -3.0; wx <= 3.0; wx += 1.5) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 2.42), trainWinMat);
        win.position.set(cx + wx, 1.75, 0);
        this.trainGroup.add(win);
      }
    }

    this.trainGroup.position.set(this.trainX, deckY + 0.4, tz);
    this.scene.add(this.trainGroup);
  }

  _buildAeroplane() {
    this.planeGroup = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.3 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.4 });

    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 5.2, 10), bodyMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.4, 10), tailMat);
    noseCone.rotation.x = Math.PI / 2;
    noseCone.position.z = 3.2;

    const mainWing = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.14, 1.4), wingMat);
    mainWing.position.set(0, 0.1, 0.3);
    mainWing.castShadow = true;
    const tailWing = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 0.8), wingMat);
    tailWing.position.set(0, 0.25, -2.2);
    tailWing.castShadow = true;
    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 1.0), tailMat);
    vFin.position.set(0, 0.75, -2.1);

    // Spinning front propeller
    this.planeProp = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.14, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    this.planeProp.position.set(0, 0, 3.95);

    // Blinking wingtip navigation lights
    const navL = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    navL.position.set(-4.2, 0.15, 0.3);
    const navR = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    navR.position.set(4.2, 0.15, 0.3);

    this.planeGroup.add(fuselage, noseCone, mainWing, tailWing, vFin, this.planeProp, navL, navR);
    this.planeGroup.scale.setScalar(1.45);
    this.planeGroup.visible = false;
    this.scene.add(this.planeGroup);

    // Contrail puffs
    const trailGeo = new THREE.SphereGeometry(0.38, 6, 6);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        trailGeo,
        new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0 })
      );
      m.visible = false;
      this.scene.add(m);
      this.planeContrails.push({ mesh: m, life: 0 });
    }
    this.contrailCursor = 0;
    this.contrailTimer = 0;
  }

  _buildTrafficCones() {
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const angles = [0.42, 1.15, 1.98, 2.75, 3.55, 4.35, 5.15, 5.88];

    angles.forEach((ang) => {
      const x = Math.cos(ang) * 14.3;
      const z = Math.sin(ang) * 14.3;
      const grp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.62), baseMat);
      base.position.y = -0.35;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.78, 10), coneMat);
      cone.castShadow = true;
      grp.add(base, cone);
      grp.position.set(x, 0.45, z);
      this.scene.add(grp);

      const body = new CANNON.Body({ mass: 1.4, linearDamping: 0.2, angularDamping: 0.25 });
      body.addShape(new CANNON.Cylinder(0.18, 0.28, 0.82, 8));
      body.position.set(x, 0.45, z);
      this.world.addBody(body);
      this.dynamicBodies.push({ mesh: grp, body, initialPos: new THREE.Vector3(x, 0.45, z) });
    });
  }

  _buildStuntRings() {
    // 3 glowing stunt rings arcing off the Skills Yard Jump Ramp (-50, 24) toward (-66, 24)
    const ringGeo = new THREE.TorusGeometry(2.6, 0.18, 10, 28);
    const coords = [
      [-52.5, 3.4, 24],
      [-57.0, 4.2, 24],
      [-61.5, 3.2, 24],
    ];
    coords.forEach(([x, y, z], idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.9,
      });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.position.set(x, y, z);
      ring.rotation.y = Math.PI / 2;
      this.scene.add(ring);
      this.stuntRings.push({ mesh: ring, x, y, z, cooldown: 0, phase: idx * 0.9 });
    });
  }

  _buildProductionMission() {
    const crates = [
      { x: -16, z: -15, label: "100 TB" },
      { x: 32, z: 32, label: "95% API" },
      { x: -32, z: 44, label: "SSL <4h" },
    ];
    crates.forEach((c, idx) => {
      const mat = new THREE.MeshStandardMaterial({
        map: createCrateTexture(c.label, "#064e3b", "#2dd4bf"),
        emissive: 0x065f46,
        emissiveIntensity: 0.35,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), mat);
      mesh.position.set(c.x, 1.15, c.z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.missionCrates.push({ mesh, x: c.x, z: c.z, label: c.label, picked: false, phase: idx * 1.1 });
    });
  }

  resetProps() {
    this.strikeCelebrated = false;
    this.dynamicBodies.forEach((item) => {
      item.body.position.set(item.initialPos.x, item.initialPos.y, item.initialPos.z);
      item.body.velocity.set(0, 0, 0);
      item.body.angularVelocity.set(0, 0, 0);
      item.body.quaternion.set(0, 0, 0, 1);
    });

    // Regrow mowed grass and clear off-road tire trails
    if (this.grassMesh) {
      for (let i = 0; i < this.grassTufts.length; i++) {
        const t = this.grassTufts[i];
        if (!t.alive) {
          t.alive = true;
          this._dummy.position.set(t.x, 0, t.z);
          this._dummy.rotation.set(0, t.rotY, 0);
          this._dummy.scale.setScalar(t.scale);
          this._dummy.updateMatrix();
          this.grassMesh.setMatrixAt(i, this._dummy.matrix);
        }
      }
      this.grassMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.tireRutMesh) {
      this.tireRutCount = 0;
      this.tireRutCursor = 0;
      this.tireRutMesh.count = 0;
      this.tireRutMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.skidMesh) {
      this.skidCount = 0;
      this.skidCursor = 0;
      this.skidMesh.count = 0;
      this.skidMesh.instanceMatrix.needsUpdate = true;
    }
  }

  getKnockedPinsCount() {
    let knocked = 0;
    const up = new CANNON.Vec3(0, 1, 0);
    const localUp = new CANNON.Vec3();
    for (const pin of this.bowlingPins) {
      pin.body.quaternion.vmult(up, localUp);
      if (localUp.y < 0.72 || pin.body.position.y < 0.45) {
        knocked++;
      }
    }
    return knocked;
  }

  update(dt, elapsed, car, input = {}) {
    // Sync dynamic physics bodies to meshes
    for (const item of this.dynamicBodies) {
      item.mesh.position.copy(item.body.position);
      item.mesh.quaternion.copy(item.body.quaternion);
    }

    // Animate floating trophies & radar
    for (const anim of this.animatedItems) {
      anim.mesh.rotation.y += dt * (anim.spin || 1);
      const bob = anim.bobAmp === 0 ? 0 : Math.sin(elapsed * 2.2 + anim.phase) * 0.28;
      anim.mesh.position.y = anim.baseY + bob;
    }

    // Animate pond water ripples
    for (const w of this.waterMeshes) {
      const posAttr = w.mesh.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const wave = Math.sin(vx * 0.8 + elapsed * 2.1) * Math.cos(vz * 0.9 + elapsed * 1.7) * 0.045;
        posAttr.setY(i, w.baseHeights[i] + wave);
      }
      posAttr.needsUpdate = true;
    }

    // Gently drift clouds
    for (const c of this.clouds) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 190) c.mesh.position.x = -190;
    }

    // Elevated Express Train moving across the map
    if (this.trainGroup) {
      this.trainX += this.trainSpeed * dt;
      if (this.trainX > 160) this.trainX = -160;
      this.trainGroup.position.x = this.trainX;
    }

    // Random overhead Aeroplane flying above the birds (y = 14.5..16.8m, visible in Iso & Chase cams!)
    if (this.planeGroup) {
      if (!this.planeState.active) {
        this.planeState.timer -= dt;
        if (this.planeState.timer <= 0) {
          const cp = car.chassisBody.position;
          const angle = Math.random() * Math.PI * 2;
          const dx = Math.cos(angle);
          const dz = Math.sin(angle);
          const targetX = cp.x + (Math.random() - 0.5) * 18;
          const targetZ = cp.z - 10 + (Math.random() - 0.5) * 14;
          const alt = 14.5 + Math.random() * 2.3;
          this.planeState.pos.set(targetX - dx * 95, alt, targetZ - dz * 95);
          this.planeState.dir.set(dx, 0, dz);
          this.planeState.dist = 0;
          this.planeState.maxDist = 210;
          this.planeState.active = true;
          this.planeGroup.visible = true;
          this.planeGroup.rotation.y = Math.atan2(dx, dz);
        }
      } else {
        const planeSpeed = 24;
        this.planeState.pos.addScaledVector(this.planeState.dir, planeSpeed * dt);
        this.planeState.dist += planeSpeed * dt;
        this.planeGroup.position.copy(this.planeState.pos);
        if (this.planeProp) this.planeProp.rotation.z += dt * 30;

        this.contrailTimer -= dt;
        if (this.contrailTimer <= 0) {
          this.contrailTimer = 0.12;
          const p = this.planeContrails[this.contrailCursor];
          this.contrailCursor = (this.contrailCursor + 1) % this.planeContrails.length;
          p.mesh.position.copy(this.planeState.pos).addScaledVector(this.planeState.dir, -5.0);
          p.mesh.visible = true;
          p.mesh.scale.setScalar(0.95);
          p.life = 2.4;
        }
        if (this.planeState.dist >= this.planeState.maxDist) {
          this.planeState.active = false;
          this.planeState.timer = 7 + Math.random() * 8;
          this.planeGroup.visible = false;
        }
      }
      for (const p of this.planeContrails) {
        if (p.life > 0) {
          p.life -= dt;
          p.mesh.material.opacity = Math.max(0, (p.life / 2.2) * 0.45);
          p.mesh.scale.setScalar(1 + (2.2 - p.life) * 0.55);
          if (p.life <= 0) p.mesh.visible = false;
        }
      }
    }

    // Roaming flapping birds (with scatter boost when honking!)
    if (this.birdScatterBoost > 0) this.birdScatterBoost = Math.max(0, this.birdScatterBoost - dt);
    const birdBoostMult = this.birdScatterBoost > 0 ? 2.4 : 1.0;
    for (const b of this.birds) {
      const t = elapsed * b.speed * birdBoostMult + b.angleOffset;
      const nx = b.centerX + Math.cos(t) * b.radiusX;
      const nz = b.centerZ + Math.sin(t) * b.radiusZ;
      const dx = -Math.sin(t) * b.radiusX * b.speed * birdBoostMult;
      const dz = Math.cos(t) * b.radiusZ * b.speed * birdBoostMult;

      b.mesh.position.set(
        nx,
        b.altitude + Math.sin(elapsed * 1.3 + b.flapPhase) * 0.9 + (this.birdScatterBoost > 0 ? 2.2 : 0),
        nz
      );
      b.mesh.rotation.y = Math.atan2(dx, dz);

      // Periodic flapping + gliding rhythm
      const glideGate =
        this.birdScatterBoost > 0 || Math.sin(elapsed * 0.7 + b.flapPhase) > -0.35 ? 1 : 0.15;
      const flap = Math.sin(elapsed * b.flapSpeed * birdBoostMult + b.flapPhase) * 0.58 * glideGate;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // Campfire flicker & rising embers
    if (this.campfireLight) {
      const nightGlow = 1 + (this.weatherMood.nightFactor || 0) * 1.6;
      this.campfireLight.intensity = (6 + Math.sin(elapsed * 14) * 1.4) * nightGlow;
    }
    for (const e of this.campfireEmbers) {
      e.mesh.position.y += e.speed * dt;
      e.mesh.position.x = e.fx + Math.sin(elapsed * 2.5 + e.phase) * 0.45;
      if (e.mesh.position.y > 3.6) e.mesh.position.y = 0.65;
    }

    // Zoho Data Center LED pulse on Honk
    if (this.zohoPulseTimer > 0) {
      this.zohoPulseTimer = Math.max(0, this.zohoPulseTimer - dt);
      const flashCol = Math.sin(elapsed * 26) > 0 ? 0xf59e0b : 0x2dd4bf;
      this.zohoLedMats.forEach((m) => {
        m.emissive.setHex(this.zohoPulseTimer > 0 ? flashCol : 0x2dd4bf);
        m.emissiveIntensity = this.zohoPulseTimer > 0 ? 2.4 : 0.9;
      });
    }

    // Off-road grass mowing & tire track ruts
    this._mowAndTrackGrass(car);
    this._stampDriftSkid(car, Boolean(input.brake));

    // Wind sway on trees
    const wind = this.weatherMood.windStrength || 0.3;
    for (const ts of this.treeSwings) {
      ts.mesh.rotation.z = Math.sin(elapsed * (1.8 + wind) + ts.phase) * 0.025 * wind;
    }

    // Waterfall droplets
    for (const wd of this.waterfallDrops) {
      wd.mesh.position.y -= wd.speed * dt;
      if (wd.mesh.position.y < 0.2) {
        wd.mesh.position.y = 6.9;
      }
    }

    // Koi fish swimming in ponds
    for (const k of this.koiFish) {
      const ang = elapsed * k.speed + k.phase;
      k.mesh.position.x = k.pond.x + Math.cos(ang) * k.rx;
      k.mesh.position.z = k.pond.z + Math.sin(ang) * k.rz;
      k.mesh.rotation.y = Math.atan2(-Math.sin(ang) * k.rx * k.speed, Math.cos(ang) * k.rz * k.speed);
    }

    // Butterflies (Sunny / Sunset)
    const showButterflies = (this.weatherMood.sunnyFactor || 0) > 0.2;
    for (const b of this.butterflies) {
      b.mesh.visible = showButterflies;
      if (!showButterflies) continue;
      const t = elapsed * b.speed + b.phase;
      b.mesh.position.x = b.cx + Math.cos(t) * b.radius;
      b.mesh.position.z = b.cz + Math.sin(t * 1.3) * b.radius;
      b.mesh.position.y = 1.2 + Math.sin(elapsed * 3.5 + b.phase) * 0.45;
      b.mesh.rotation.y = -t;
      const flap = Math.sin(elapsed * 16 + b.phase) * 0.9;
      b.wl.rotation.z = flap;
      b.wr.rotation.z = -flap;
    }

    // Fireflies (Sunset / Storm / Night)
    if (this.fireflyMat && this.fireflyPoints) {
      const targetFF = (this.weatherMood.nightFactor || 0) * 0.85;
      this.fireflyMat.opacity = THREE.MathUtils.lerp(this.fireflyMat.opacity, targetFF, Math.min(1, dt * 2));
      this.fireflyPoints.visible = this.fireflyMat.opacity > 0.02;
      if (this.fireflyPoints.visible) {
        const posAttr = this.fireflyPoints.geometry.attributes.position;
        for (let i = 0; i < this.fireflyCount; i++) {
          const s = this.fireflySeeds[i];
          posAttr.setXYZ(
            i,
            s.x + Math.sin(elapsed * 0.9 + s.phase) * 0.9,
            s.y + Math.sin(elapsed * 1.7 + s.phase) * 0.45,
            s.z + Math.cos(elapsed * 0.8 + s.phase) * 0.9
          );
        }
        posAttr.needsUpdate = true;
      }
    }

    // Collectible Tech Orbs
    const carPos = car.chassisBody.position;
    for (const orb of this.orbs) {
      if (orb.collected) continue;
      orb.mesh.rotation.y += dt * 2.2;
      orb.mesh.position.y = orb.y + Math.sin(elapsed * 2.6 + orb.phase) * 0.25;
      if (Math.hypot(carPos.x - orb.x, carPos.z - orb.z) < 2.6) {
        orb.collected = true;
        orb.mesh.visible = false;
        this.onEvent("orb", { label: orb.label, total: this.getCollectedOrbsCount(), max: this.orbs.length });
        if (this.getCollectedOrbsCount() === this.orbs.length) {
          car.rainbowNitro = true;
          this.triggerFireworks(carPos.x, 11, carPos.z);
          this.onEvent("allOrbs");
        }
      }
    }

    // Outer-loop Time-Trial Checkpoints
    const cp = this.checkpoints[this.nextCheckpointIndex];
    if (cp && Math.hypot(carPos.x - cp.x, carPos.z - cp.z) < 5.0) {
      if (this.nextCheckpointIndex === 0) {
        if (this.lapActive) {
          const lapTime = elapsed - this.lapStartTime;
          if (lapTime > 4) {
            const isBest = !this.bestLapSeconds || lapTime < this.bestLapSeconds;
            if (isBest) {
              this.bestLapSeconds = lapTime;
              localStorage.setItem("avi_best_lap", lapTime.toFixed(2));
            }
            this.onEvent("lapComplete", { lapTime, isBest });
          }
        } else {
          this.onEvent("lapStart");
        }
        this.lapActive = true;
        this.lapStartTime = elapsed;
        this.nextCheckpointIndex = 1;
      } else {
        this.nextCheckpointIndex = (this.nextCheckpointIndex + 1) % this.checkpoints.length;
      }
      this.checkpoints.forEach((gate, i) => {
        const active = i === this.nextCheckpointIndex;
        gate.mat.opacity = active ? 0.85 : 0.22;
        gate.mat.color.setHex(active ? 0xf59e0b : 0x38bdf8);
      });
    }

    // Mid-air Stunt Rings off the Skills Yard Jump Ramp
    for (const sr of this.stuntRings) {
      if (sr.cooldown > 0) sr.cooldown -= dt;
      sr.mesh.rotation.z += dt * 1.2;
      if (
        sr.cooldown <= 0 &&
        Math.hypot(carPos.x - sr.x, carPos.z - sr.z) < 3.0 &&
        Math.abs(carPos.y - sr.y) < 3.2
      ) {
        sr.cooldown = 2.0;
        car.addNitro(28);
        this.onEvent("stuntRing");
      }
    }

    // Playable Zoho 100+ TB Storage Mission crates & delivery
    for (const mc of this.missionCrates) {
      if (mc.picked) continue;
      mc.mesh.rotation.y += dt * 1.5;
      mc.mesh.position.y = 1.15 + Math.sin(elapsed * 2.4 + mc.phase) * 0.22;
      if (Math.hypot(carPos.x - mc.x, carPos.z - mc.z) < 2.8) {
        mc.picked = true;
        mc.mesh.visible = false;
        this.missionCarried++;
        car.setMissionCargoCount(this.missionCarried);
        this.onEvent("missionPickup", {
          label: mc.label,
          count: this.missionCarried,
          total: this.missionCrates.length,
        });
      }
    }
    if (
      !this.missionComplete &&
      this.missionCarried === this.missionCrates.length &&
      Math.hypot(carPos.x - ZONES.experience.position.x, carPos.z - ZONES.experience.position.z) < 9.5
    ) {
      this.missionComplete = true;
      car.setMissionCargoCount(0);
      this.zohoPulseTimer = 2.4;
      this.triggerFireworks(ZONES.experience.position.x, 12, ZONES.experience.position.z - 5);
      this.onEvent("missionComplete");
    }

    // Sky Fireworks update
    for (const f of this.fireworkParticles) {
      if (f.life > 0) {
        f.life -= dt;
        f.vel.y -= 9.8 * dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        f.mesh.material.opacity = Math.max(0, f.life / 1.8);
        if (f.life <= 0) f.mesh.visible = false;
      }
    }

    // Pulse zone pads
    this.zonePads.forEach(({ ring, beacon }) => {
      const s = 1 + Math.sin(elapsed * 3) * 0.035;
      ring.scale.setScalar(s);
      beacon.scale.set(s, 1 + Math.sin(elapsed * 3) * 0.15, s);
    });

    // Water splash effect when driving through shallow pond edge (not on bridges or pier)
    if (this.splashCooldown > 0) this.splashCooldown -= dt;
    if (carPos.y < 0.72 && car.speedKmh > 6 && this._isOnGrass(carPos.x, carPos.z) === false) {
      let onRoadOrBridge = false;
      for (const z of Object.values(ZONES)) {
        if (z.id !== "hero" && distToSegment(carPos.x, carPos.z, 0, 0, z.position.x, z.position.z) < 4.3) {
          onRoadOrBridge = true;
          break;
        }
      }
      if (!onRoadOrBridge && distToSegment(carPos.x, carPos.z, -50, 72, 50, 72) < 4.0) {
        onRoadOrBridge = true;
      }
      if (!onRoadOrBridge) {
        for (const pond of PONDS) {
          const nx = (carPos.x - pond.x) / pond.rx;
          const nz = (carPos.z - pond.z) / pond.rz;
          if (nx * nx + nz * nz < 0.96) {
            if (this.splashCooldown <= 0) {
              this.splashCooldown = 0.12;
              car.emitWaterSplash?.();
            }
            break;
          }
        }
      }
    }

    // Check boost pads
    for (const pad of this.boostPads) {
      if (pad.cooldown > 0) pad.cooldown -= dt;
      const dist = Math.hypot(carPos.x - pad.x, carPos.z - pad.z);
      if (dist < pad.radius && pad.cooldown <= 0) {
        pad.cooldown = 1.2;
        car.applyBoostImpulse(18);
        this.onEvent("boost");
      }
    }

    // Check bowling strike
    const knocked = this.getKnockedPinsCount();
    if (knocked === 10 && !this.strikeCelebrated) {
      this.strikeCelebrated = true;
      this.onEvent("strike");
    }

    // Check soccer goal
    if (this.goalTriggeredCooldown > 0) this.goalTriggeredCooldown -= dt;
    if (this.soccerBall && this.goalTriggeredCooldown <= 0) {
      const bp = this.soccerBall.body.position;
      const gc = this.soccerBall.goalCenter;
      if (bp.x > gc.x - 1.2 && bp.x < gc.x + 2.2 && Math.abs(bp.z - gc.z) < 3.0) {
        this.goalTriggeredCooldown = 3.0;
        this.onEvent("goal");
        setTimeout(() => {
          this.soccerBall.body.position.set(
            this.soccerBall.initialPos.x,
            this.soccerBall.initialPos.y,
            this.soccerBall.initialPos.z
          );
          this.soccerBall.body.velocity.set(0, 0, 0);
          this.soccerBall.body.angularVelocity.set(0, 0, 0);
        }, 1400);
      }
    }
  }
}
