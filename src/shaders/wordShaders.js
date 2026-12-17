import * as THREE from 'three';

export const wordVertexShader = /* glsl */ `
  attribute vec3 aScatterPos;
  attribute vec3 aBudPos;
  attribute vec3 aBloomPos;
  attribute vec3 aBudRight;
  attribute vec3 aBudUp;
  attribute vec3 aBloomRight;
  attribute vec3 aBloomUp;
  attribute vec3 aColor;
  attribute vec4 aMeta;   // x: langIndex, y: aspect, z: delay, w: partType
  attribute vec4 aUvRect; // x: u0, y: v0, z: uSpan, w: vSpan
  attribute vec3 aSeed;   // x: phase, y: quadScale, z: swirlDir

  uniform float uTime;
  uniform float uArriveProgress;
  uniform float uBloomProgress;

  varying vec2 vLocalUv;
  varying vec4 vUvRect;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDepth;

  mat2 rot2d(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    float aspect = aMeta.y;
    float delay = aMeta.z;
    float partType = aMeta.w;

    // 1. Staggered arrival from scattered 3D cloud into bud/stem/leaves
    float localArrive = clamp((uArriveProgress - delay * 0.46) / 0.54, 0.0, 1.0);
    float arriveEase = 1.0 - pow(1.0 - localArrive, 2.6);

    // 2. Staggered petal opening from bud -> bloom
    float petalDelay = (1.0 - delay) * 0.16;
    float localBloom = clamp((uBloomProgress - petalDelay) / 0.84, 0.0, 1.0);
    float bloomEase = smoothstep(0.0, 1.0, localBloom);

    // Interpolate flower surface target & orientation
    vec3 targetPos = mix(aBudPos, aBloomPos, bloomEase);
    vec3 surfRight = normalize(mix(aBudRight, aBloomRight, bloomEase));
    vec3 surfUpRaw = normalize(mix(aBudUp, aBloomUp, bloomEase));
    vec3 surfNormal = normalize(cross(surfRight, surfUpRaw));
    vec3 surfUp = normalize(cross(surfNormal, surfRight));

    // Gentle organic breathing wave once formed
    float swayAmp = arriveEase * (partType < 0.5 ? 0.022 : 0.014);
    float wave = sin(uTime * 1.15 + aSeed.x + targetPos.y * 0.9) * swayAmp;
    targetPos += surfNormal * wave + vec3(0.0, cos(uTime * 0.85 + aSeed.x) * swayAmp * 0.4, 0.0);

    // Swirling flight trajectory during arrival phase
    vec3 scatter = aScatterPos;
    float swirlAngle = (1.0 - arriveEase) * (3.1 * aSeed.z + 1.1) + (1.0 - arriveEase) * uTime * 0.25 * aSeed.z;
    scatter.xz = rot2d(swirlAngle) * scatter.xz;
    scatter.y += sin(arriveEase * 3.14159265) * 0.55 + sin(uTime * 0.8 + aSeed.x) * 0.15 * (1.0 - arriveEase);

    vec3 centerPos = mix(scatter, targetPos, arriveEase);

    // While in mid-air flight, face softly toward camera; as it lands, align flush to petal surface
    vec3 toCamRaw = cameraPosition - centerPos;
    vec3 toCam = length(toCamRaw) > 0.001 ? normalize(toCamRaw) : vec3(0.0, 0.0, 1.0);
    vec3 worldUpHint = abs(toCam.y) > 0.98 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 billRight = normalize(cross(worldUpHint, toCam));
    vec3 billUp = normalize(cross(toCam, billRight));

    // Ensure tangent frame aligns cleanly without degenerate zero vectors during blend
    float orientBlend = smoothstep(0.35, 0.98, arriveEase);
    vec3 rMix = mix(billRight, surfRight, orientBlend);
    vec3 uMix = mix(billUp, surfUp, orientBlend);
    vec3 rightVec = length(rMix) > 0.001 ? normalize(rMix) : surfRight;
    vec3 upVec = length(uMix) > 0.001 ? normalize(uMix) : surfUp;

    // Slightly larger scale while swirling in foreground cloud
    float quadH = aSeed.y * mix(1.42, 1.0, arriveEase);
    float quadW = quadH * aspect;

    vec3 worldPos = centerPos + rightVec * (position.x * quadW) + upVec * (position.y * quadH);

    // Color & emissive glow boost:
    // - Bright white-pink shimmer while flying in
    // - Luminous pink-white core while tightly closed in bud
    // - Crisp rich rose/emerald gradients in full bloom
    vec3 col = aColor;
    float flightShimmer = (1.0 - arriveEase) * 0.48;
    col = mix(col, vec3(1.0, 0.90, 0.96), flightShimmer);

    if (partType < 0.5) {
      // Closed bud hot-pink core glow that softens into rich rose layers as petals open
      float budGlow = (1.0 - bloomEase) * (1.0 - delay * 0.55) * 1.15;
      col *= (1.18 + budGlow);
      col += vec3(0.36, 0.09, 0.24) * budGlow;
    } else {
      // Emerald stem, leaves & center stamen glow
      col *= 1.24;
    }

    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    vLocalUv = uv;
    vUvRect = aUvRect;
    vColor = col;
    // Slightly softer alpha for far swirling phrases so the glowing bud stays hero
    float scatterFade = mix(0.68, 1.0, arriveEase);
    vAlpha = smoothstep(0.0, 0.16, localArrive + 0.10) * scatterFade;
    vDepth = -mvPosition.z;
  }
`;

export const wordFragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;

  varying vec2 vLocalUv;
  varying vec4 vUvRect;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDepth;

  void main() {
    // Flip horizontal UV on backfaces so text reads left-to-right from every angle
    float uLocal = gl_FrontFacing ? vLocalUv.x : (1.0 - vLocalUv.x);
    vec2 atlasUv = vUvRect.xy + vec2(uLocal, vLocalUv.y) * vUvRect.zw;

    vec4 tex = texture2D(uAtlas, atlasUv);
    float alpha = tex.a * vAlpha;

    if (alpha < 0.16) discard;

    // Atmospheric depth shading so foreground petals pop clearly in macro & full bloom
    float depthShade = mix(1.14, 0.54, clamp((vDepth - 1.3) / 7.2, 0.0, 1.0));

    gl_FragColor = vec4(tex.rgb * vColor * depthShade, alpha);
  }
`;

export function createWordMaterial(atlasTexture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlasTexture },
      uTime: { value: 0 },
      uArriveProgress: { value: 0 },
      uBloomProgress: { value: 0 },
    },
    vertexShader: wordVertexShader,
    fragmentShader: wordFragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    depthTest: true,
  });
}
