import * as THREE from "three";
import * as CANNON from "cannon-es";
import { sound } from "./audio.js";

export class CarController {
  constructor(scene, world, wheelMaterial) {
    this.scene = scene;
    this.world = world;
    this.wheelMaterial = wheelMaterial;

    this.nitro = 100;
    this.isBoosting = false;
    this.speedKmh = 0;
    this.steerAngle = 0;
    this.hornBounce = 0;

    this.particles = [];
    this.skidMarks = [];
    this.lastSkidPos = new THREE.Vector3();

    this._createPhysicsVehicle();
    this._createCarMesh();
    this._createParticles();
  }

  _createPhysicsVehicle() {
    const chassisShape = new CANNON.Box(new CANNON.Vec3(1.05, 0.42, 2.05));
    this.chassisBody = new CANNON.Body({
      mass: 165,
      material: new CANNON.Material("chassis"),
      linearDamping: 0.08,
      angularDamping: 0.25,
    });
    this.chassisBody.addShape(chassisShape, new CANNON.Vec3(0, 0.2, 0));
    this.chassisBody.position.set(0, 2.2, 10);
    this.chassisBody.quaternion.setFromEuler(0, Math.PI, 0);

    // Subtle impact thud on hard hits
    this.chassisBody.addEventListener("collide", (event) => {
      const impact = Math.abs(event.contact.getImpactVelocityAlongNormal());
      if (impact > 2.4) {
        sound.playImpact(impact / 6);
      }
    });

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const wheelOptions = {
      radius: 0.46,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 38,
      suspensionRestLength: 0.38,
      frictionSlip: 3.1,
      dampingRelaxation: 3.2,
      dampingCompression: 4.5,
      maxSuspensionForce: 100000,
      rollInfluence: 0.06,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(1, 1, 0),
      maxSuspensionTravel: 0.3,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    const axleX = 1.06;
    const frontZ = 1.38;
    const rearZ = -1.35;
    const connY = 0.08;

    const points = [
      new CANNON.Vec3(-axleX, connY, frontZ), // Front Left
      new CANNON.Vec3(axleX, connY, frontZ),  // Front Right
      new CANNON.Vec3(-axleX, connY, rearZ),  // Rear Left
      new CANNON.Vec3(axleX, connY, rearZ),   // Rear Right
    ];

    points.forEach((pt) => {
      const opts = { ...wheelOptions, chassisConnectionPointLocal: pt };
      this.vehicle.addWheel(opts);
    });

    this.vehicle.addToWorld(this.world);

    // Wheel visual bodies/meshes array
    this.wheelBodies = [];
    this.vehicle.wheelInfos.forEach(() => {
      const cylinder = new CANNON.Cylinder(0.46, 0.46, 0.36, 16);
      const q = new CANNON.Quaternion();
      q.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), Math.PI / 2);
      const body = new CANNON.Body({ mass: 0, material: this.wheelMaterial });
      body.type = CANNON.Body.KINEMATIC;
      body.collisionFilterGroup = 0;
      body.addShape(cylinder, new CANNON.Vec3(), q);
      this.wheelBodies.push(body);
    });
  }

  _createCarMesh() {
    this.carGroup = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.28,
      metalness: 0.35,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      roughness: 0.25,
      metalness: 0.4,
      emissive: 0x0d9488,
      emissiveIntensity: 0.22,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.65,
      metalness: 0.2,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.1,
      metalness: 0.65,
      transparent: true,
      opacity: 0.78,
    });

    // Main lower chassis
    const lowerMesh = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.52, 4.05), bodyMat);
    lowerMesh.position.set(0, 0.16, 0);
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    this.carGroup.add(lowerMesh);

    // Teal racing stripe along hood & roof
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 4.07), accentMat);
    stripe.position.set(0, 0.165, 0);
    this.carGroup.add(stripe);

    // Cabin / cockpit
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.56, 2.05), darkMat);
    cabin.position.set(0, 0.66, -0.2);
    cabin.castShadow = true;
    this.carGroup.add(cabin);

    // Windshield & side glass
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.88), glassMat);
    glass.position.set(0, 0.68, -0.18);
    this.carGroup.add(glass);

    // Roof rack + spare rollbar
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.1, 1.82), bodyMat);
    roofCap.position.set(0, 0.96, -0.2);
    roofCap.castShadow = true;
    this.carGroup.add(roofCap);

    // Front bumper / bull-bar
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.24, 0.28), darkMat);
    bumper.position.set(0, 0.05, 2.06);
    bumper.castShadow = true;
    this.carGroup.add(bumper);

    // Rear spoiler wing
    const wingPillarL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.16), darkMat);
    wingPillarL.position.set(-0.62, 0.55, -1.78);
    const wingPillarR = wingPillarL.clone();
    wingPillarR.position.x = 0.62;
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.09, 0.42), accentMat);
    wingBlade.position.set(0, 0.76, -1.84);
    wingBlade.castShadow = true;
    this.carGroup.add(wingPillarL, wingPillarR, wingBlade);

    // Headlights (front +Z)
    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfef08a,
      emissiveIntensity: 1.5,
    });
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), this.headlightMat);
    hlL.position.set(-0.66, 0.22, 2.03);
    const hlR = hlL.clone();
    hlR.position.x = 0.66;
    this.carGroup.add(hlL, hlR);

    // Taillights / Brake lights (rear -Z)
    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.7,
    });
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), this.taillightMat);
    tlL.position.set(-0.64, 0.24, -2.03);
    const tlR = tlL.clone();
    tlR.position.x = 0.64;
    this.carGroup.add(tlL, tlR);

    // Exhaust pipes
    const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 10);
    pipeGeo.rotateX(Math.PI / 2);
    const pipeL = new THREE.Mesh(pipeGeo, darkMat);
    pipeL.position.set(-0.46, -0.02, -2.06);
    const pipeR = pipeL.clone();
    pipeR.position.x = 0.46;
    this.carGroup.add(pipeL, pipeR);

    // Wobble antenna
    this.antennaPivot = new THREE.Group();
    this.antennaPivot.position.set(-0.68, 0.96, -0.9);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.025, 0.95, 6),
      darkMat
    );
    pole.position.y = 0.47;
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.2,
      })
    );
    tip.position.y = 0.96;
    this.antennaPivot.add(pole, tip);
    this.carGroup.add(this.antennaPivot);

    // Headlight spotlight beam for atmosphere
    const spot = new THREE.SpotLight(0xfffbeb, 1.4, 26, Math.PI / 4.8, 0.65, 1.2);
    spot.position.set(0, 0.6, 1.8);
    const target = new THREE.Object3D();
    target.position.set(0, -0.4, 12);
    this.carGroup.add(target);
    spot.target = target;
    this.carGroup.add(spot);

    this.scene.add(this.carGroup);

    // 4 chunky wheels
    this.wheelMeshes = [];
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.3,
      metalness: 0.6,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 0.35,
    });

    for (let i = 0; i < 4; i++) {
      const wheelGroup = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.36, 20), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.38, 12), rimMat);
      rim.rotation.z = Math.PI / 2;

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.4, 8), hubMat);
      hub.rotation.z = Math.PI / 2;

      // Cross spokes so wheel spin is super visible
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.08, 0.46), darkMat);
      const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.46, 0.08), darkMat);

      wheelGroup.add(tire, rim, hub, spoke, spoke2);
      this.scene.add(wheelGroup);
      this.wheelMeshes.push(wheelGroup);
    }
  }

  _createParticles() {
    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);
    const geo = new THREE.SphereGeometry(0.18, 6, 6);
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.45,
      });
    }
    this.particleCursor = 0;
  }

  _spawnParticle(pos, colorHex, size = 1) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;

    p.mesh.position.copy(pos);
    p.mesh.scale.setScalar(size);
    p.mesh.material.color.setHex(colorHex);
    p.mesh.material.opacity = 0.85;
    p.mesh.visible = true;
    p.life = p.maxLife;
    p.vel.set(
      (Math.random() - 0.5) * 2.2,
      0.8 + Math.random() * 1.4,
      (Math.random() - 0.5) * 2.2
    );
  }

  triggerHornBounce() {
    this.hornBounce = 1.0;
    sound.playHorn();
  }

  emitWaterSplash() {
    for (let i = 0; i < 4; i++) {
      const splashPos = new THREE.Vector3(
        (Math.random() - 0.5) * 1.8,
        -0.15,
        (Math.random() - 0.5) * 2.4
      )
        .applyQuaternion(this.carGroup.quaternion)
        .add(this.carGroup.position);
      this._spawnParticle(splashPos, Math.random() > 0.35 ? 0x7dd3fc : 0xe0f2fe, 1.4);
    }
  }

  emitGrassClipping(worldPos) {
    this._spawnParticle(
      new THREE.Vector3(worldPos.x, 0.25, worldPos.z),
      Math.random() > 0.4 ? 0x22c55e : 0x10b981,
      0.85
    );
  }

  teleport(x, z, yaw = Math.PI) {
    this.chassisBody.position.set(x, 2.2, z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    this.chassisBody.quaternion.setFromEuler(0, yaw, 0);
  }

  resetUpright() {
    const pos = this.chassisBody.position;
    const euler = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      ),
      "YXZ"
    );
    this.chassisBody.position.set(pos.x, Math.max(2.0, pos.y + 1.2), pos.z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    this.chassisBody.quaternion.setFromEuler(0, euler.y, 0);
  }

  applyBoostImpulse(strength = 18) {
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.carGroup.quaternion);
    this.chassisBody.velocity.x += forward.x * strength;
    this.chassisBody.velocity.z += forward.z * strength;
    sound.playBoost();
  }

  update(dt, input) {
    const maxSteer = 0.52;
    const maxForce = 680;
    const brakeForce = 24;

    // Smooth steering
    const targetSteer = input.steer * maxSteer;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 10);
    this.vehicle.setSteeringValue(this.steerAngle, 0);
    this.vehicle.setSteeringValue(this.steerAngle, 1);

    // Nitro boost logic (forward only)
    const wantsBoost = input.boost && this.nitro > 4 && input.throttle > 0.05;
    if (wantsBoost && !this.isBoosting) {
      sound.playBoost();
    }
    this.isBoosting = wantsBoost;
    if (this.isBoosting) {
      this.nitro = Math.max(0, this.nitro - dt * 32);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 14);
    }

    const boostMult = this.isBoosting ? 1.65 : 1.0;
    // cannon-es RaycastVehicle uses negative engine force to drive forward along +Z
    const engineForce = -input.throttle * maxForce * boostMult;

    // 4WD feel for punchy climbing & quick acceleration
    this.vehicle.applyEngineForce(engineForce * 0.45, 0);
    this.vehicle.applyEngineForce(engineForce * 0.45, 1);
    this.vehicle.applyEngineForce(engineForce, 2);
    this.vehicle.applyEngineForce(engineForce, 3);

    // Braking & drift
    const braking = input.brake ? brakeForce : 0;
    this.vehicle.setBrake(braking * 0.5, 0);
    this.vehicle.setBrake(braking * 0.5, 1);
    this.vehicle.setBrake(braking, 2);
    this.vehicle.setBrake(braking, 3);

    // Extra forward boost push when nitro active
    if (this.isBoosting) {
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.carGroup.quaternion);
      this.chassisBody.applyForce(
        new CANNON.Vec3(fwd.x * 520, 0, fwd.z * 520),
        this.chassisBody.position
      );
    }

    // Keep car inside campus boundary softly
    const limit = 86;
    if (Math.abs(this.chassisBody.position.x) > limit) {
      this.chassisBody.position.x = Math.sign(this.chassisBody.position.x) * limit;
      this.chassisBody.velocity.x *= -0.4;
    }
    if (Math.abs(this.chassisBody.position.z) > limit) {
      this.chassisBody.position.z = Math.sign(this.chassisBody.position.z) * limit;
      this.chassisBody.velocity.z *= -0.4;
    }

    // Auto-recover if fallen below floor
    if (this.chassisBody.position.y < -4) {
      this.teleport(0, 10);
    }

    // Sync chassis mesh
    this.carGroup.position.copy(this.chassisBody.position);
    this.carGroup.quaternion.copy(this.chassisBody.quaternion);

    // Horn playful squash/hop
    if (this.hornBounce > 0) {
      this.hornBounce = Math.max(0, this.hornBounce - dt * 5);
      const scaleY = 1 + Math.sin(this.hornBounce * Math.PI) * 0.14;
      this.carGroup.scale.set(1, scaleY, 1);
    } else {
      this.carGroup.scale.set(1, 1, 1);
    }

    // Sync wheels
    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      this.vehicle.updateWheelTransform(i);
      const t = this.vehicle.wheelInfos[i].worldTransform;
      this.wheelMeshes[i].position.copy(t.position);
      this.wheelMeshes[i].quaternion.copy(t.quaternion);
    }

    // Speed calculation
    const vel = this.chassisBody.velocity;
    const horizSpeed = Math.hypot(vel.x, vel.z);
    this.speedKmh = Math.round(horizSpeed * 3.6);

    // Taillight brightness
    this.taillightMat.emissiveIntensity = input.brake || input.throttle < -0.1 ? 2.8 : 0.7;

    // Antenna wobble
    this.antennaPivot.rotation.x = THREE.MathUtils.clamp(-horizSpeed * 0.025, -0.5, 0.5);
    this.antennaPivot.rotation.z = THREE.MathUtils.clamp(this.steerAngle * 0.6, -0.4, 0.4);

    // Exhaust / Boost / Dust particles
    if (this.isBoosting && Math.random() < 0.9) {
      const exhaustPos = new THREE.Vector3(0, 0.05, -2.2)
        .applyQuaternion(this.carGroup.quaternion)
        .add(this.carGroup.position);
      this._spawnParticle(exhaustPos, Math.random() > 0.4 ? 0xf59e0b : 0x38bdf8, 1.35);
    } else if (horizSpeed > 8 && Math.random() < 0.45) {
      const dustPos = new THREE.Vector3((Math.random() - 0.5) * 1.4, -0.25, -1.7)
        .applyQuaternion(this.carGroup.quaternion)
        .add(this.carGroup.position);
      this._spawnParticle(dustPos, input.brake ? 0x94a3b8 : 0x334155, 0.95);
    }

    // Update particles
    for (const p of this.particles) {
      if (p.life > 0) {
        p.life -= dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const ratio = Math.max(0, p.life / p.maxLife);
        p.mesh.material.opacity = ratio * 0.75;
        p.mesh.scale.setScalar((1 - ratio * 0.4) * 1.1);
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    sound.updateEngine(this.speedKmh, this.isBoosting);
  }
}
