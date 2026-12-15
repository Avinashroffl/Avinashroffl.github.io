import * as THREE from "three";
import { sound } from "./audio.js";

const WEATHER_STATES = [
  {
    id: "sunny",
    label: "☀️ Sunny",
    toast: "☀️ Sunny skies — crisp shadows & butterflies!",
    sunIntensity: 2.55,
    sunColor: 0xfff5d6,
    hemiIntensity: 1.08,
    hemiSky: 0xbae6fd,
    hemiGround: 0x11362f,
    fogColor: 0x1a3b52,
    fogDensity: 0.0031,
    skyTop: 0x0b2545,
    skyMid: 0x1d5c87,
    skyHorizon: 0x7ab8bf,
    headlightIntensity: 14,
    coneOpacity: 0.04,
    starOpacity: 0,
    windStrength: 0.3,
    wetness: 0,
  },
  {
    id: "sunset",
    label: "🌅 Sunset",
    toast: "🌅 Golden hour sunset — fireflies awakening!",
    sunIntensity: 1.75,
    sunColor: 0xfdba74,
    hemiIntensity: 0.85,
    hemiSky: 0xfb923c,
    hemiGround: 0x1a1c2e,
    fogColor: 0x3b2c3d,
    fogDensity: 0.0044,
    skyTop: 0x111833,
    skyMid: 0x5c3352,
    skyHorizon: 0xea8b54,
    headlightIntensity: 34,
    coneOpacity: 0.13,
    starOpacity: 0.25,
    windStrength: 0.45,
    wetness: 0.1,
  },
  {
    id: "thunderstorm",
    label: "⛈️ Storm",
    toast: "⛈️ Thunderstorm rolling in — headlights on!",
    sunIntensity: 0.52,
    sunColor: 0x93c5fd,
    hemiIntensity: 0.62,
    hemiSky: 0x475569,
    hemiGround: 0x071217,
    fogColor: 0x0d1926,
    fogDensity: 0.0074,
    skyTop: 0x030711,
    skyMid: 0x111f30,
    skyHorizon: 0x25384b,
    headlightIntensity: 48,
    coneOpacity: 0.2,
    starOpacity: 0,
    windStrength: 1.35,
    wetness: 1.0,
  },
  {
    id: "night",
    label: "🌙 Night",
    toast: "🌙 Starry night — high beams & fireflies!",
    sunIntensity: 0.45,
    sunColor: 0x93c5fd,
    hemiIntensity: 0.55,
    hemiSky: 0x3b82f6,
    hemiGround: 0x061018,
    fogColor: 0x091322,
    fogDensity: 0.0052,
    skyTop: 0x020612,
    skyMid: 0x0b1a33,
    skyHorizon: 0x18304d,
    headlightIntensity: 56,
    coneOpacity: 0.24,
    starOpacity: 0.92,
    windStrength: 0.25,
    wetness: 0.15,
  },
  {
    id: "snow",
    label: "❄️ Snow",
    toast: "❄️ Snowfall across the campus!",
    sunIntensity: 1.18,
    sunColor: 0xe0f2fe,
    hemiIntensity: 1.25,
    hemiSky: 0xe2e8f0,
    hemiGround: 0x1e3a42,
    fogColor: 0x2a3f54,
    fogDensity: 0.0062,
    skyTop: 0x102136,
    skyMid: 0x2b4661,
    skyHorizon: 0x7c97ad,
    headlightIntensity: 30,
    coneOpacity: 0.12,
    starOpacity: 0.15,
    windStrength: 0.6,
    wetness: 0.2,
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
  constructor(scene, sunLight, hemiLight, skyUniforms, car, campus, onChange) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.skyUniforms = skyUniforms;
    this.car = car;
    this.campus = campus;
    this.onChange = onChange || (() => {});

    this.stateIndex = 0;
    this.timer = 0;
    this.cycleSeconds = 12;
    this.autoCycle = true;

    this.lightningTimer = 2.5;
    this.lightningFlash = 0;
    this.headlightCurrent = WEATHER_STATES[0].headlightIntensity;
    this.coneCurrent = WEATHER_STATES[0].coneOpacity;

    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();

    this._buildRain();
    this._buildSnow();
    this._buildStars();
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
    this.car?.setHeadlightIntensity(state.headlightIntensity, state.coneOpacity);
  }

  _buildRain() {
    this.rainCount = 1150;
    this.rainBox = { w: 72, h: 34, d: 72 };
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
      positions[i * 6 + 3] = rx - 0.28;
      positions[i * 6 + 4] = ry - 1.45;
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
    this.snowCount = 800;
    this.snowBox = { w: 72, h: 30, d: 72 };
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
      size: 0.56,
      map: createSnowflakeTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowMesh = new THREE.Points(geo, this.snowMat);
    this.snowMesh.frustumCulled = false;
    this.scene.add(this.snowMesh);
  }

  _buildStars() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 205;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 1.5,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.starField = new THREE.Points(geo, this.starMat);
    this.scene.add(this.starField);
  }

  triggerLightning() {
    this.lightningFlash = 1.0;
    window.setTimeout(() => {
      if (this.currentState.id === "thunderstorm") {
        sound.playThunder();
      }
    }, 220);
  }

  setEcoMode(eco) {
    if (this.rainMesh) {
      this.rainMesh.geometry.setDrawRange(0, eco ? 800 : this.rainCount * 2);
    }
    if (this.snowMesh) {
      this.snowMesh.geometry.setDrawRange(0, eco ? 300 : this.snowCount);
    }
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
    const lerpRate = Math.min(1, dt * 1.45);
    const isStorm = target.id === "thunderstorm";

    // Lightning logic during Thunderstorm
    if (isStorm) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 2.8 + Math.random() * 4.2;
        this.triggerLightning();
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 5.2);
    }

    const flashBoost = this.lightningFlash * 5.2;

    // Smoothly transition lighting, fog, and sky colors
    const baseSun = THREE.MathUtils.lerp(
      this.sunLight.intensity - flashBoost * 0.4,
      target.sunIntensity,
      lerpRate
    );
    this.sunLight.intensity = Math.max(0.3, baseSun + flashBoost);
    this.sunLight.color.lerp(this._tmpColorA.setHex(target.sunColor), lerpRate);

    this.hemiLight.intensity =
      THREE.MathUtils.lerp(this.hemiLight.intensity, target.hemiIntensity, lerpRate) +
      this.lightningFlash * 1.9;
    this.hemiLight.color.lerp(this._tmpColorA.setHex(target.hemiSky), lerpRate);
    this.hemiLight.groundColor.lerp(this._tmpColorB.setHex(target.hemiGround), lerpRate);

    this.scene.fog.color.lerp(
      this._tmpColorA.setHex(this.lightningFlash > 0.35 ? 0x94a3b8 : target.fogColor),
      this.lightningFlash > 0.35 ? 0.45 : lerpRate
    );
    this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, target.fogDensity, lerpRate);

    if (this.skyUniforms) {
      this.skyUniforms.topColor.value.lerp(
        this._tmpColorA.setHex(this.lightningFlash > 0.4 ? 0x475569 : target.skyTop),
        this.lightningFlash > 0.4 ? 0.5 : lerpRate
      );
      this.skyUniforms.midColor.value.lerp(this._tmpColorA.setHex(target.skyMid), lerpRate);
      this.skyUniforms.horizonColor.value.lerp(this._tmpColorA.setHex(target.skyHorizon), lerpRate);
    }

    // Car headlights adjust dynamically for twilight/storm/night
    this.headlightCurrent = THREE.MathUtils.lerp(this.headlightCurrent, target.headlightIntensity, lerpRate);
    this.coneCurrent = THREE.MathUtils.lerp(this.coneCurrent, target.coneOpacity, lerpRate);
    this.car?.setHeadlightIntensity(this.headlightCurrent, this.coneCurrent);

    // Stars opacity
    this.starMat.opacity = THREE.MathUtils.lerp(this.starMat.opacity, target.starOpacity, lerpRate);
    this.starField.rotation.y += dt * 0.004;

    // Pass weather mood to campus (wind sway, wet roads, fireflies, butterflies)
    this.campus?.setWeatherEffects?.({
      id: target.id,
      windStrength: target.windStrength,
      wetness: target.wetness,
      nightFactor:
        target.id === "night" || target.id === "sunset" || target.id === "thunderstorm" ? 1 : 0,
      sunnyFactor: target.id === "sunny" || target.id === "sunset" ? 1 : 0,
    });

    // Ambient rain audio level
    sound.setRainLevel(isStorm ? 1.0 : 0.0);

    // Fade rain & snow opacities
    const rainTargetOpacity = isStorm ? 0.65 : 0;
    const snowTargetOpacity = target.id === "snow" ? 0.9 : 0;
    this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, rainTargetOpacity, Math.min(1, dt * 2.5));
    this.snowMat.opacity = THREE.MathUtils.lerp(this.snowMat.opacity, snowTargetOpacity, Math.min(1, dt * 2.2));

    // Animate falling rain around car
    if (this.rainMat.opacity > 0.01) {
      this.rainMesh.visible = true;
      this.rainMesh.position.set(focusPos.x, 0, focusPos.z);
      const posAttr = this.rainMesh.geometry.attributes.position;
      const arr = posAttr.array;
      const fallSpeed = 42 * dt;
      const windX = -8.5 * dt;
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
        arr[base + 3] = rx - 0.28;
        arr[base + 4] = ry - 1.45;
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
        arr[idx] += Math.sin(elapsed * 1.4 + phase) * 1.6 * dt;
        arr[idx + 1] -= spd * dt;
        arr[idx + 2] += Math.cos(elapsed * 1.1 + phase) * 1.2 * dt;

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
