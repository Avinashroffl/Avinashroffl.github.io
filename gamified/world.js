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
  { name: "northLake", x: 0, z: -46, rx: 11.5, rz: 7.4, hasPier: true },
  { name: "westPond", x: -26, z: -6, rx: 7.6, rz: 5.8, hasPier: false },
  { name: "eastPond", x: 26, z: -6, rx: 7.6, rz: 5.8, hasPier: false },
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
    this.skyUniforms = null;
    this.grassTufts = [];
    this.grassGrid = new Map();
    this.grassMesh = null;
    this.tireRutMesh = null;
    this.tireRutCount = 0;
    this.tireRutCursor = 0;
    this.lastRutPos = [new THREE.Vector2(999, 999), new THREE.Vector2(999, 999)];
    this._dummy = new THREE.Object3D();
    this.goalTriggeredCooldown = 0;
    this.strikeCelebrated = false;
    this.splashCooldown = 0;

    this._buildSkyAndClouds();
    this._buildGroundAndRoads();
    this._buildMountains();
    this._buildWaterPonds();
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
    this._buildMowableGrass();
  }

  _isOnGrass(x, z) {
    // Central plaza roundabout
    if (Math.hypot(x, z) < 15.2) return false;

    // Zone trigger pads
    for (const zone of Object.values(ZONES)) {
      if (Math.hypot(x - zone.position.x, z - zone.position.z) < 5.4) return false;
    }

    // Radial roads (width 6.8 + curbs ~ 3.85 half-width)
    for (const zone of Object.values(ZONES)) {
      if (zone.id === "hero") continue;
      if (distToSegment(x, z, 0, 0, zone.position.x, zone.position.z) < 3.85) return false;
    }

    // Outer loop roads (width 5.8 + curbs ~ 3.35 half-width)
    for (const [aId, bId] of LOOP_SEGMENTS) {
      const a = ZONES[aId].position;
      const b = ZONES[bId].position;
      if (distToSegment(x, z, a.x, a.z, b.x, b.z) < 3.35) return false;
    }

    // Water ponds & shorelines
    for (const pond of PONDS) {
      const nx = (x - pond.x) / (pond.rx + 1.4);
      const nz = (z - pond.z) / (pond.rz + 1.4);
      if (nx * nx + nz * nz < 1.0) return false;
    }

    // Bowling lane & boost/ramp pad
    if (Math.abs(x - -22) < 3.2 && Math.abs(z - -36) < 9.5) return false;
    if (Math.abs(x - -21) < 10 && Math.abs(z - 16) < 3.4) return false;

    return true;
  }

  _isClearForScenery(x, z, extraMargin = 0) {
    // Keep clear of spawn area
    if (Math.hypot(x - 0, z - 10) < 9 + extraMargin) return false;
    // Keep clear of hero arch
    if (Math.hypot(x - 0, z + 10) < 12 + extraMargin) return false;

    // Keep clear of all zones
    for (const zone of Object.values(ZONES)) {
      if (Math.hypot(x - zone.position.x, z - zone.position.z) < 15.5 + extraMargin) {
        return false;
      }
    }

    // Keep clear of radial roads
    for (const zone of Object.values(ZONES)) {
      if (zone.id === "hero") continue;
      if (distToSegment(x, z, 0, 0, zone.position.x, zone.position.z) < 6.4 + extraMargin) {
        return false;
      }
    }

    // Keep clear of outer loop roads
    for (const [aId, bId] of LOOP_SEGMENTS) {
      const a = ZONES[aId].position;
      const b = ZONES[bId].position;
      if (distToSegment(x, z, a.x, a.z, b.x, b.z) < 6.2 + extraMargin) {
        return false;
      }
    }

    // Keep clear of ponds (including shoreline buffer)
    for (const pond of PONDS) {
      const nx = (x - pond.x) / (pond.rx + 3.0 + extraMargin);
      const nz = (z - pond.z) / (pond.rz + 3.0 + extraMargin);
      if (nx * nx + nz * nz < 1.0) return false;
    }

    // Keep clear of bowling alley, ramp/boost, soccer pitch
    if (Math.abs(x - -22) < 6.5 + extraMargin && Math.abs(z - -36) < 13 + extraMargin) return false;
    if (Math.abs(x - -21) < 13 + extraMargin && Math.abs(z - 16) < 7 + extraMargin) return false;
    if (Math.abs(x - 4) < 12 + extraMargin && Math.abs(z - 46) < 7.5 + extraMargin) return false;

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
    const skyGeo = new THREE.SphereGeometry(230, 32, 20);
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
      const dist = 45 + rand() * 75;
      group.position.set(Math.cos(angle) * dist, 28 + rand() * 10, Math.sin(angle) * dist);
      this.scene.add(group);
      this.clouds.push({ mesh: group, speed: 0.6 + rand() * 0.9, baseX: group.position.x });
    }
  }

  _buildRoadSegment(ax, az, bx, bz, width = 6.6) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x162231,
      roughness: 0.84,
      metalness: 0.08,
    });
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

    // Roadside street lamps along long roads
    if (len > 28) {
      const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5 });
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
      });
      const lampSteps = Math.floor(len / 26);
      for (let s = 1; s <= lampSteps; s++) {
        const t = s / (lampSteps + 1);
        const side = s % 2 === 0 ? 1 : -1;
        const lx = ax + dx * t + Math.cos(angle) * side * (width / 2 + 1.3);
        const lz = az + dz * t - Math.sin(angle) * side * (width / 2 + 1.3);
        if (!this._isClearForScenery(lx, lz, -3.2)) continue;

        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.2, 8), lampPostMat);
        pole.position.y = 2.1;
        pole.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), lampPostMat);
        arm.position.set(-side * 0.4, 4.15, 0);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), bulbMat);
        bulb.position.set(-side * 0.78, 4.02, 0);
        lamp.add(pole, arm, bulb);
        lamp.position.set(lx, 0, lz);
        lamp.rotation.y = -angle;
        this.scene.add(lamp);
      }
    }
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
    turfTex.repeat.set(22, 22);

    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 280),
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
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x162231,
      roughness: 0.85,
      metalness: 0.08,
    });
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

    const peakCount = 34;
    for (let i = 0; i < peakCount; i++) {
      const angle = (i / peakCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const dist = 104 + rand() * 34;
      const mx = Math.cos(angle) * dist;
      const mz = Math.sin(angle) * dist;

      const radius = 14 + rand() * 14;
      const height = 18 + rand() * 24;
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

    const bound = 88;
    for (let p = -bound; p <= bound; p += 16) {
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
    const bx = -22;
    const bz = -36;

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

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.9,
    });
    for (let y = 2; y <= 9; y += 2.2) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.22, 5.35), ledMat);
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
      { code: "P01 · E-Commerce", sub: "Spring Boot + Vue + Docker", zOff: -8, color: "#a78bfa" },
      { code: "P02 · macOS / iOS", sub: "Dual-Shell Portfolio", zOff: 0, color: "#38bdf8" },
      { code: "P03 · Corona Tracker", sub: "Chart.js + PHP Live Data", zOff: 8, color: "#2dd4bf" },
    ];
    cards.forEach((c, i) => {
      const mat = new THREE.MeshStandardMaterial({
        map: createSignTexture(c.code, c.sub, c.color),
      });
      this._addStaticBox(cx + 8, 2.2, cz + c.zOff, 1.4, 3.6, 5.4, mat);

      const orb = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.55, 0.16, 48, 8),
        new THREE.MeshStandardMaterial({
          color: c.color,
          emissive: c.color,
          emissiveIntensity: 0.55,
        })
      );
      orb.position.set(cx + 8, 5.1, cz + c.zOff);
      this.scene.add(orb);
      this.animatedItems.push({ mesh: orb, baseY: 5.1, phase: i * 1.1, spin: 1.5 });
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
  }

  _buildSoccerMiniGame() {
    const gx = 4;
    const gz = 46;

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

    while (placedTrees < 92 && attempts < 700) {
      attempts++;
      const x = (rand() - 0.5) * 168;
      const z = (rand() - 0.5) * 168;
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

      // Physics trunk collider for trees inside drivable campus bounds
      if (Math.abs(x) < 84 && Math.abs(z) < 84) {
        const body = new CANNON.Body({ mass: 0 });
        body.addShape(new CANNON.Cylinder(0.42 * scale, 0.42 * scale, 2.6, 8));
        body.position.set(x, 1.3, z);
        this.world.addBody(body);
      }
    }

    // Forest bushes & decorative rock clusters
    for (let i = 0; i < 40; i++) {
      const x = (rand() - 0.5) * 160;
      const z = (rand() - 0.5) * 160;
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
        radiusX: 28 + flock * 22 + rand() * 14,
        radiusZ: 24 + flock * 18 + rand() * 14,
        centerX: flock === 0 ? -8 : 12,
        centerZ: flock === 0 ? -10 : 14,
        altitude: 13 + rand() * 9,
        speed: (0.14 + flock * 0.04) * (flock === 0 ? 1 : -1),
        angleOffset: memberOffset * 0.14 + flock * 2.2,
        flapSpeed: 7.5 + rand() * 2.5,
        flapPhase: rand() * Math.PI * 2,
      });
    }
  }

  _buildMowableGrass() {
    const rand = seededRand(2026);
    const maxTufts = 1900;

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

    while (count < maxTufts && attempts < 9000) {
      attempts++;
      const x = (rand() - 0.5) * 168;
      const z = (rand() - 0.5) * 168;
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

  update(dt, elapsed, car) {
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
      if (c.mesh.position.x > 130) c.mesh.position.x = -130;
    }

    // Roaming flapping birds
    for (const b of this.birds) {
      const t = elapsed * b.speed + b.angleOffset;
      const nx = b.centerX + Math.cos(t) * b.radiusX;
      const nz = b.centerZ + Math.sin(t) * b.radiusZ;
      const dx = -Math.sin(t) * b.radiusX * b.speed;
      const dz = Math.cos(t) * b.radiusZ * b.speed;

      b.mesh.position.set(
        nx,
        b.altitude + Math.sin(elapsed * 1.3 + b.flapPhase) * 0.9,
        nz
      );
      b.mesh.rotation.y = Math.atan2(dx, dz);

      // Periodic flapping + gliding rhythm
      const glideGate = Math.sin(elapsed * 0.7 + b.flapPhase) > -0.35 ? 1 : 0.15;
      const flap = Math.sin(elapsed * b.flapSpeed + b.flapPhase) * 0.58 * glideGate;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // Off-road grass mowing & tire track ruts
    this._mowAndTrackGrass(car);

    // Pulse zone pads
    this.zonePads.forEach(({ ring, beacon }) => {
      const s = 1 + Math.sin(elapsed * 3) * 0.035;
      ring.scale.setScalar(s);
      beacon.scale.set(s, 1 + Math.sin(elapsed * 3) * 0.15, s);
    });

    // Water splash effect when driving through shallow pond edge (not on the pier)
    const carPos = car.chassisBody.position;
    if (this.splashCooldown > 0) this.splashCooldown -= dt;
    if (carPos.y < 0.85 && car.speedKmh > 6) {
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
