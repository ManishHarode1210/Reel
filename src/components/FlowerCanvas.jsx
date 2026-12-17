import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import languageData from '../data/languageData.json';
import { createTextAtlas } from '../geometry/textAtlas.js';
import { buildFlowerAttributes, buildPetalBackdropGeometry } from '../geometry/petalCoordinates.js';
import { createWordMaterial } from '../shaders/wordShaders.js';
import { createPetalBackdropMaterial } from '../shaders/petalMeshShaders.js';

export const DURATION = 24.0;

// Smooth keyframed camera choreography:
// 0-4s: glowing bud + stem formation -> 4-9s: rose unfurling + top spiral view ->
// 9.5-14.5s: macro glide across front hero petal ("I Love You" + 117 languages) ->
// 15-24s: full sculpted rose hero pullback + quote
const CAMERA_KEYS = [
  { t: 0.0, pos: [0.0, -0.35, 10.2], target: [0.0, -0.40, 0.0] },
  { t: 2.5, pos: [0.45, -0.05, 8.6], target: [0.0, -0.25, 0.0] },
  { t: 4.5, pos: [0.85, 0.75, 7.2], target: [0.0, 0.25, 0.0] },
  { t: 7.0, pos: [1.1, 4.1, 5.2], target: [0.0, 1.0, 0.0] },
  { t: 8.8, pos: [0.3, 6.8, 2.8], target: [0.0, 1.15, 0.0] },
  { t: 10.4, pos: [-0.45, 2.65, 2.85], target: [0.05, 1.45, 1.15] },
  { t: 12.2, pos: [0.18, 2.25, 3.05], target: [0.08, 1.48, 1.35] },
  { t: 14.2, pos: [0.85, 2.35, 2.75], target: [0.12, 1.40, 1.05] },
  { t: 16.5, pos: [2.2, 2.75, 5.9], target: [0.0, 0.35, 0.0] },
  { t: 19.5, pos: [1.25, 2.15, 8.1], target: [0.0, -0.30, 0.0] },
  { t: 24.0, pos: [-0.45, 1.75, 8.5], target: [0.0, -0.35, 0.0] },
];

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleCamera(t, posOut, targetOut) {
  const clamped = Math.max(0, Math.min(DURATION, t));
  let i = 0;
  while (i < CAMERA_KEYS.length - 2 && clamped > CAMERA_KEYS[i + 1].t) {
    i++;
  }
  const k0 = CAMERA_KEYS[Math.max(0, i - 1)];
  const k1 = CAMERA_KEYS[i];
  const k2 = CAMERA_KEYS[Math.min(CAMERA_KEYS.length - 1, i + 1)];
  const k3 = CAMERA_KEYS[Math.min(CAMERA_KEYS.length - 1, i + 2)];

  const span = Math.max(0.001, k2.t - k1.t);
  const u = Math.max(0, Math.min(1, (clamped - k1.t) / span));

  // Centripetal-style Catmull-Rom spline interpolation for silky camera motion
  const u2 = u * u;
  const u3 = u2 * u;

  for (let axis = 0; axis < 3; axis++) {
    const p0 = k0.pos[axis];
    const p1 = k1.pos[axis];
    const p2 = k2.pos[axis];
    const p3 = k3.pos[axis];

    const t0 = k0.target[axis];
    const t1 = k1.target[axis];
    const t2 = k2.target[axis];
    const t3 = k3.target[axis];

    const pv =
      0.5 *
      (2 * p1 +
        (-p0 + p2) * u +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * u3);

    const tv =
      0.5 *
      (2 * t1 +
        (-t0 + t2) * u +
        (2 * t0 - 5 * t1 + 4 * t2 - t3) * u2 +
        (-t0 + 3 * t1 - 3 * t2 + t3) * u3);

    if (axis === 0) {
      posOut.x = pv;
      targetOut.x = tv;
    } else if (axis === 1) {
      posOut.y = pv;
      targetOut.y = tv;
    } else {
      posOut.z = pv;
      targetOut.z = tv;
    }
  }
}

function createBokehTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  grad.addColorStop(0.28, 'rgba(255, 210, 232, 0.42)');
  grad.addColorStop(0.65, 'rgba(244, 114, 182, 0.12)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export default function FlowerCanvas({
  timelineRef,
  isPlaying,
  userOrbiting,
  onUserOrbitStart,
  onTimeUpdate,
}) {
  const containerRef = useRef(null);
  const isPlayingRef = useRef(isPlaying);
  const userOrbitingRef = useRef(userOrbiting);
  const onUserOrbitStartRef = useRef(onUserOrbitStart);
  const onTimeUpdateRef = useRef(onTimeUpdate);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    userOrbitingRef.current = userOrbiting;
  }, [userOrbiting]);

  useEffect(() => {
    onUserOrbitStartRef.current = onUserOrbitStart;
  }, [onUserOrbitStart]);

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
  }, [onTimeUpdate]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#030305');

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    camera.position.set(0, -0.35, 10.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.9;
    controls.maxDistance = 18;
    controls.target.set(0, -0.45, 0);

    const handleControlStart = () => {
      onUserOrbitStartRef.current?.();
    };
    controls.addEventListener('start', handleControlStart);

    // Post-processing for the luminous bud core & emerald stem glow
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.52, // strength
      0.48, // radius
      0.58  // threshold (keeps macro text crisp while glowing hot core & stem)
    );
    composer.addPass(bloomPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    // Build 117-language atlas & 22,186 instanced geometry
    const maxTexSize = renderer.capabilities.maxTextureSize || 4096;
    const { texture: atlasTexture, uvMetrics } = createTextAtlas(languageData, maxTexSize);
    atlasTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const attrs = buildFlowerAttributes(uvMetrics);

    const basePlane = new THREE.PlaneGeometry(1, 1);
    const instGeom = new THREE.InstancedBufferGeometry();
    instGeom.index = basePlane.index;
    instGeom.attributes.position = basePlane.attributes.position;
    instGeom.attributes.uv = basePlane.attributes.uv;
    instGeom.instanceCount = attrs.count;

    instGeom.setAttribute('aScatterPos', new THREE.InstancedBufferAttribute(attrs.aScatterPos, 3));
    instGeom.setAttribute('aBudPos', new THREE.InstancedBufferAttribute(attrs.aBudPos, 3));
    instGeom.setAttribute('aBloomPos', new THREE.InstancedBufferAttribute(attrs.aBloomPos, 3));
    instGeom.setAttribute('aBudRight', new THREE.InstancedBufferAttribute(attrs.aBudRight, 3));
    instGeom.setAttribute('aBudUp', new THREE.InstancedBufferAttribute(attrs.aBudUp, 3));
    instGeom.setAttribute('aBloomRight', new THREE.InstancedBufferAttribute(attrs.aBloomRight, 3));
    instGeom.setAttribute('aBloomUp', new THREE.InstancedBufferAttribute(attrs.aBloomUp, 3));
    instGeom.setAttribute('aColor', new THREE.InstancedBufferAttribute(attrs.aColor, 3));
    instGeom.setAttribute('aMeta', new THREE.InstancedBufferAttribute(attrs.aMeta, 4));
    instGeom.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(attrs.aUvRect, 4));
    instGeom.setAttribute('aSeed', new THREE.InstancedBufferAttribute(attrs.aSeed, 3));

    const material = createWordMaterial(atlasTexture);
    const flowerMesh = new THREE.Mesh(instGeom, material);
    flowerMesh.frustumCulled = false;
    flowerMesh.renderOrder = 2;
    scene.add(flowerMesh);

    // Translucent velvety rose-petal backing mesh for sculpted 3D rose petal volume & separation
    const backdropGeom = buildPetalBackdropGeometry(attrs.petalConfigs);
    const backdropMat = createPetalBackdropMaterial();
    const backdropMesh = new THREE.Mesh(backdropGeom, backdropMat);
    backdropMesh.frustumCulled = false;
    backdropMesh.renderOrder = 1;
    scene.add(backdropMesh);

    // Subtle atmospheric bokeh dust motes for depth
    const dustCount = 140;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustColors = new Float32Array(dustCount * 3);
    const pinkDust = new THREE.Color('#f472b6');
    const greenDust = new THREE.Color('#34d399');
    const whiteDust = new THREE.Color('#fdf2f8');

    for (let i = 0; i < dustCount; i++) {
      const r = 3.2 + Math.random() * 8.0;
      const a = Math.random() * Math.PI * 2;
      dustPositions[i * 3] = Math.cos(a) * r;
      dustPositions[i * 3 + 1] = -4.5 + Math.random() * 8.5;
      dustPositions[i * 3 + 2] = Math.sin(a) * r;

      const c = i % 5 === 0 ? greenDust : i % 3 === 0 ? whiteDust : pinkDust;
      dustColors[i * 3] = c.r;
      dustColors[i * 3 + 1] = c.g;
      dustColors[i * 3 + 2] = c.b;
    }

    const dustGeom = new THREE.BufferGeometry();
    dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    dustGeom.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
    const bokehTexture = createBokehTexture();
    const dustMat = new THREE.PointsMaterial({
      size: 0.24,
      map: bokehTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(dustGeom, dustMat);
    scene.add(dustPoints);

    // Animation loop
    let animId = 0;
    let lastTime = performance.now();
    let elapsedTotal = 0;
    let idleOrbitTime = 0;
    let lastHudUpdate = 0;

    const camPos = new THREE.Vector3();
    const camTarget = new THREE.Vector3();

    const animate = (now) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsedTotal += dt;

      if (isPlayingRef.current) {
        if (timelineRef.current < DURATION) {
          timelineRef.current = Math.min(DURATION, timelineRef.current + dt);
          idleOrbitTime = 0;
        } else {
          idleOrbitTime += dt;
        }
      }

      const t = timelineRef.current;

      // Update shader uniforms: start with core bud & stem visible at t=0 while outer words swirl in
      const arriveProgress = Math.min(1, 0.55 + (t / 3.8) * 0.45);
      const bloomProgress = smoothstep(4.0, 9.2, t);

      material.uniforms.uTime.value = elapsedTotal;
      material.uniforms.uArriveProgress.value = arriveProgress;
      material.uniforms.uBloomProgress.value = bloomProgress;

      backdropMat.uniforms.uTime.value = elapsedTotal;
      backdropMat.uniforms.uArriveProgress.value = arriveProgress;
      backdropMat.uniforms.uBloomProgress.value = bloomProgress;

      // Gentle ambient rotation of dust & subtle bud glow boost during closed phase
      dustPoints.rotation.y = elapsedTotal * 0.025;
      bloomPass.strength = 0.58 - 0.14 * bloomProgress;

      // Guided camera choreography unless user took over OrbitControls
      if (!userOrbitingRef.current) {
        sampleCamera(t, camPos, camTarget);

        // Once animation reaches 24s, continue a serene gentle orbit around the bloom
        if (t >= DURATION) {
          const idleAngle = idleOrbitTime * 0.08;
          const dx = camPos.x;
          const dz = camPos.z;
          const cosA = Math.cos(idleAngle);
          const sinA = Math.sin(idleAngle);
          camPos.x = dx * cosA - dz * sinA;
          camPos.z = dx * sinA + dz * cosA;
        }

        camera.position.lerp(camPos, 0.14);
        controls.target.lerp(camTarget, 0.14);
      }

      controls.update();
      composer.render();

      if (now - lastHudUpdate > 33) {
        lastHudUpdate = now;
        onTimeUpdateRef.current?.(t);
      }
    };

    animId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      basePlane.dispose();
      instGeom.dispose();
      material.dispose();
      backdropGeom.dispose();
      backdropMat.dispose();
      atlasTexture.dispose();
      dustGeom.dispose();
      dustMat.dispose();
      bokehTexture.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [timelineRef]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
}
