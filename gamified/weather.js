import * as THREE from "three";

const WEATHER_STATES = [
  {
    id: "sunny",
    label: "☀️ Sunny",
    toast: "☀️ Sunny skies — crisp shadows!",
    sunIntensity: 2.5,
    sunColor: 0xfff5d6,
    hemiIntensity: 1.05,
    hemiSky: 0xbae6fd,
    hemiGround: 0x11362f,
    fogColor: 0x1a3b52,
    fogDensity: 0.0032,
    skyTop: 0x0b2545,
    skyMid: 0x1d5c87,
    skyHorizon: 0x7ab8bf,
  },
  {
    id: "rain",
    label: "🌧️ Rain",
    toast: "🌧️ Rain shower rolling in!",
    sunIntensity: 0.75,
    sunColor: 0x93c5fd,
    hemiIntensity: 0.78,
    hemiSky: 0x64748b,
    hemiGround: 0x091a1d,
    fogColor: 0x102030,
    fogDensity: 0.0068,
    skyTop: 0x050c17,
    skyMid: 0x162a3d,
    skyHorizon: 0x2c4257,
  },
  {
    id: "snow",
    label: "❄️ Snow",
    toast: "❄️ Snowfall across the campus!",
    sunIntensity: 1.15,
    sunColor: 0xe0f2fe,
    hemiIntensity: 1.25,
    hemiSky: 0xe2e8f0,
    hemiGround: 0x1e3a42,
    fogColor: 0x2a3f54,
    fogDensity: 0.0062,
    skyTop: 0x102136,
    skyMid: 0x2b4661,
    skyHorizon: 0x7c97ad,
  },
];

function createSnowflakeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.5, "rgba(224, 242, 254, 0.85)");
  grad.addColorStop(1, "rgba(224, 242, 254, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WeatherController {
  constructor(scene, sunLight, hemiLight, skyUniforms, onChange) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.skyUniforms = skyUniforms;
    this.onChange = onChange || (() => {});

    this.stateIndex = 0;
    this.timer = 0;
    this.cycleSeconds = 11; // Changes every ~11 seconds
    this.autoCycle = true;

    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();

    this._buildRain();
    this._buildSnow();
    this.applyImmediate(WEATHER_STATES[0]);
  }

  get currentState() {
    return WEATHER_STATES[this.stateIndex];
  }

  cycleNext() {
    this.timer = 0;
    this.stateIndex = (this.stateIndex + 1) % WEATHER_STATES.length;
    this.onChange(this.currentState);
  }

  applyImmediate(state) {
    this.sunLight.intensity = state.sunIntensity;
    this.sunLight.color.setHex(state.sunColor);
    this.hemiLight.intensity = state.hemiIntensity;
    this.hemiLight.color.setHex(state.hemiSky);
    this.hemiLight.groundColor.setHex(state.hemiGround);
    this.scene.fog.color.setHex(state.fogColor);
    this.scene.fog.density = state.fogDensity;
    if (this.skyUniforms) {
      this.skyUniforms.topColor.value.setHex(state.skyTop);
      this.skyUniforms.midColor.value.setHex(state.skyMid);
      this.skyUniforms.horizonColor.value.setHex(state.skyHorizon);
    }
  }

  _buildRain() {
    this.rainCount = 900;
    this.rainBox = { w: 68, h: 32, d: 68 };
    const positions = new Float32Array(this.rainCount * 6);
    this.rainOffsets = new Float32Array(this.rainCount * 3);

    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * this.rainBox.w;
      const ry = Math.random() * this.rainBox.h;
      const rz = (Math.random() - 0.5) * this.rainBox.d;
      this.rainOffsets[i * 3] = rx;
      this.rainOffsets[i * 3 + 1] = ry;
      this.rainOffsets[i * 3 + 2] = rz;

      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.18;
      positions[i * 6 + 4] = ry - 1.25;
      positions[i * 6 + 5] = rz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0,
    });
    this.rainMesh = new THREE.LineSegments(geo, this.rainMat);
    this.rainMesh.frustumCulled = false;
    this.scene.add(this.rainMesh);
  }

  _buildSnow() {
    this.snowCount = 750;
    this.snowBox = { w: 70, h: 30, d: 70 };
    const positions = new Float32Array(this.snowCount * 3);
    this.snowSeeds = new Float32Array(this.snowCount * 2);

    for (let i = 0; i < this.snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * this.snowBox.w;
      positions[i * 3 + 1] = Math.random() * this.snowBox.h;
      positions[i * 3 + 2] = (Math.random() - 0.5) * this.snowBox.d;
      this.snowSeeds[i * 2] = Math.random() * Math.PI * 2;
      this.snowSeeds[i * 2 + 1] = 3.2 + Math.random() * 2.4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.snowMat = new THREE.PointsMaterial({
      size: 0.55,
      map: createSnowflakeTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowMesh = new THREE.Points(geo, this.snowMat);
    this.snowMesh.frustumCulled = false;
    this.scene.add(this.snowMesh);
  }

  update(dt, elapsed, focusPos) {
    if (this.autoCycle) {
      this.timer += dt;
      if (this.timer >= this.cycleSeconds) {
        this.timer = 0;
        this.stateIndex = (this.stateIndex + 1) % WEATHER_STATES.length;
        this.onChange(this.currentState);
      }
    }

    const target = this.currentState;
    const lerpRate = Math.min(1, dt * 1.4);

    // Smoothly transition lighting, fog, and sky colors
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, target.sunIntensity, lerpRate);
    this.sunLight.color.lerp(this._tmpColorA.setHex(target.sunColor), lerpRate);

    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, target.hemiIntensity, lerpRate);
    this.hemiLight.color.lerp(this._tmpColorA.setHex(target.hemiSky), lerpRate);
    this.hemiLight.groundColor.lerp(this._tmpColorB.setHex(target.hemiGround), lerpRate);

    this.scene.fog.color.lerp(this._tmpColorA.setHex(target.fogColor), lerpRate);
    this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, target.fogDensity, lerpRate);

    if (this.skyUniforms) {
      this.skyUniforms.topColor.value.lerp(this._tmpColorA.setHex(target.skyTop), lerpRate);
      this.skyUniforms.midColor.value.lerp(this._tmpColorA.setHex(target.skyMid), lerpRate);
      this.skyUniforms.horizonColor.value.lerp(this._tmpColorA.setHex(target.skyHorizon), lerpRate);
    }

    // Fade rain & snow opacities
    const rainTargetOpacity = target.id === "rain" ? 0.55 : 0;
    const snowTargetOpacity = target.id === "snow" ? 0.88 : 0;
    this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, rainTargetOpacity, Math.min(1, dt * 2.5));
    this.snowMat.opacity = THREE.MathUtils.lerp(this.snowMat.opacity, snowTargetOpacity, Math.min(1, dt * 2.2));

    // Animate falling rain around car
    if (this.rainMat.opacity > 0.01) {
      this.rainMesh.visible = true;
      this.rainMesh.position.set(focusPos.x, 0, focusPos.z);
      const posAttr = this.rainMesh.geometry.attributes.position;
      const arr = posAttr.array;
      const fallSpeed = 36 * dt;
      const windX = -5.5 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        let rx = this.rainOffsets[i * 3] + windX;
        let ry = this.rainOffsets[i * 3 + 1] - fallSpeed;
        const rz = this.rainOffsets[i * 3 + 2];

        if (ry < 0) ry += this.rainBox.h;
        if (rx < -this.rainBox.w / 2) rx += this.rainBox.w;

        this.rainOffsets[i * 3] = rx;
        this.rainOffsets[i * 3 + 1] = ry;

        const base = i * 6;
        arr[base] = rx;
        arr[base + 1] = ry;
        arr[base + 2] = rz;
        arr[base + 3] = rx - 0.18;
        arr[base + 4] = ry - 1.25;
        arr[base + 5] = rz;
      }
      posAttr.needsUpdate = true;
    } else {
      this.rainMesh.visible = false;
    }

    // Animate drifting snow around car
    if (this.snowMat.opacity > 0.01) {
      this.snowMesh.visible = true;
      this.snowMesh.position.set(focusPos.x, 0, focusPos.z);
      const posAttr = this.snowMesh.geometry.attributes.position;
      const arr = posAttr.array;
      for (let i = 0; i < this.snowCount; i++) {
        const phase = this.snowSeeds[i * 2];
        const spd = this.snowSeeds[i * 2 + 1];
        const idx = i * 3;
        arr[idx] += Math.sin(elapsed * 1.4 + phase) * 1.5 * dt;
        arr[idx + 1] -= spd * dt;
        arr[idx + 2] += Math.cos(elapsed * 1.1 + phase) * 1.1 * dt;

        if (arr[idx + 1] < 0) arr[idx + 1] += this.snowBox.h;
        if (arr[idx] > this.snowBox.w / 2) arr[idx] -= this.snowBox.w;
        if (arr[idx] < -this.snowBox.w / 2) arr[idx] += this.snowBox.w;
        if (arr[idx + 2] > this.snowBox.d / 2) arr[idx + 2] -= this.snowBox.d;
        if (arr[idx + 2] < -this.snowBox.d / 2) arr[idx + 2] += this.snowBox.d;
      }
      posAttr.needsUpdate = true;
    } else {
      this.snowMesh.visible = false;
    }
  }
}

