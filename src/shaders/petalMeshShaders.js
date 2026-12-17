import * as THREE from 'three';

export const petalBackdropVertexShader = /* glsl */ `
  attribute vec3 aBloomPosition;
  attribute vec4 aPetalMeta; // x: u, y: v, z: layer, w: delay

  uniform float uTime;
  uniform float uArriveProgress;
  uniform float uBloomProgress;

  varying vec2 vPetalUv;
  varying float vLayer;
  varying float vFade;

  void main() {
    float u = aPetalMeta.x;
    float v = aPetalMeta.y;
    float layer = aPetalMeta.z;
    float delay = aPetalMeta.w;

    float petalDelay = (1.0 - delay) * 0.16;
    float localBloom = clamp((uBloomProgress - petalDelay) / 0.84, 0.0, 1.0);
    float bloomEase = smoothstep(0.0, 1.0, localBloom);

    vec3 pos = mix(position, aBloomPosition, bloomEase);

    // Match subtle breathing wave of word instances
    float sway = sin(uTime * 1.15 + layer * 4.0 + pos.y * 0.9) * 0.015;
    pos.y += sway * 0.4;

    float arriveFade = smoothstep(0.55, 1.0, uArriveProgress);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    vPetalUv = vec2(u, v);
    vLayer = layer;
    vFade = arriveFade;
  }
`;

export const petalBackdropFragmentShader = /* glsl */ `
  varying vec2 vPetalUv;
  varying float vLayer;
  varying float vFade;

  void main() {
    float u = vPetalUv.x;
    float v = vPetalUv.y;

    // Deep velvety rose-crimson shadow at base -> soft dusty-rose body -> delicate luminous rim
    vec3 deepShadow = vec3(0.07, 0.008, 0.025);
    vec3 midRose = vec3(0.32, 0.035, 0.13);
    vec3 rimPink = vec3(0.95, 0.45, 0.68);

    float rim = smoothstep(0.76, 0.99, v) * 0.72 + smoothstep(0.84, 1.0, abs(u)) * 0.48;
    rim = clamp(rim, 0.0, 1.0);

    vec3 col = mix(deepShadow, midRose, smoothstep(0.08, 0.75, v));
    col = mix(col, rimPink, rim * 0.55);

    // Softly translucent so layered petals create real 3D rose depth without hard polygon rims
    float edgeMask =
      smoothstep(0.02, 0.18, v) *
      smoothstep(1.0, 0.91, v) *
      smoothstep(1.0, 0.89, abs(u));
    float alpha = (0.32 - 0.10 * v + rim * 0.14) * edgeMask * vFade;

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createPetalBackdropMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uArriveProgress: { value: 0 },
      uBloomProgress: { value: 0 },
    },
    vertexShader: petalBackdropVertexShader,
    fragmentShader: petalBackdropFragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}
