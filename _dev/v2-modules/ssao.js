/**
 * ============================================================================
 * DuanCengAction / Three.js r158 手写后处理 · SSAO 模块
 * 文件：_dev/v2-modules/ssao.js（独立 IIFE，不依赖 examples/jsm 或 EffectComposer）
 * ============================================================================
 *
 * 【输出】
 *   最终 AO 纹理在 window.__SSAO.aoTexture（RGBA8，R = 可见度，1 = 无遮蔽，0 = 全遮蔽）。
 *   AO 在 W/2 x H/2 半分辨率渲染：12 个固定半球采样 + 屏幕空间 IGN 旋转噪声，
 *   再做 3x3 深度感知（双边）模糊；最后在 compMat 里按全分辨率 UV 双线性上采样。
 *
 * 【公开接口 window.__SSAO】
 *   init(core, PP) -> boolean
 *     core = window.__RENDER_CORE（使用 renderer / scene / camera getter / THREE）
 *     PP   = window.__PP（需要 sceneRT、compMat、W、H）
 *     仅支持 WebGL2 + PerspectiveCamera。同一 PP 重复 init 为幂等。
 *     ★ 如果 sceneRT 没有 depthTexture，init 会自动附带：
 *         new THREE.DepthTexture(W, H, THREE.UnsignedIntType)
 *         format = THREE.DepthFormat / minFilter = magFilter = THREE.NearestFilter
 *       然后调用 sceneRT.dispose()，让 Three 在下一帧用带深度纹理的附件重建 FBO。
 *       若 sceneRT 已有 DepthTexture 则直接复用（只把过滤方式校正为 Nearest）。
 *   enabled : boolean
 *     init 成功后为 true。置为 false 后 render() 直接跳过；bind() 会把强度写成 0。
 *   render(renderer, PP, camera) -> boolean
 *     每帧在 sceneRT 画完场景后调用（见下方）。camera 可省略，默认用 core.camera。
 *     执行：深度 → aoRT（半分辨率 12-tap AO）→ blurRT（3x3 双边模糊）。
 *     会保存并恢复调用前的 renderer renderTarget；使用自己的 quad，不动 PP 的 quadMesh。
 *     enabled=false 时返回 false，不发出任何 GL 调用。
 *   bind(compMat) -> boolean
 *     把 compMat.uniforms.tAO.value 与 compMat.uniforms.aoIntensity.value 写好。
 *     每帧都应无条件调用（即使 enabled=false），这样不会残留上一帧的 AO 纹理/强度。
 *     不启用、无有效帧或 compMat 尚无这两个 uniform 时不会抛异常。
 *   aoTexture : THREE.Texture | null（只读；最近一帧有效 AO；未渲染/刚 resize 后为 null）
 *   resize(w, h) -> void
 *     同步半分辨率 AO / blur RT 和 texel uniform。可在 PP.resize() 调用，也会在
 *     render() 中按 PP.W / PP.H 自动补做。sceneRT.setSize() 后 Three 会自动重设深度纹理尺寸。
 *   dispose() -> void
 *     释放模块自己的 2 个 RT、2 个 Material、1 个 PlaneGeometry；若深度纹理由本模块
 *     创建，还会从 sceneRT 摘下并释放它，同时 dispose sceneRT 促使 FBO 恢复为普通深度缓冲。
 *     不会 dispose PP 的 sceneRT / compMat / 其它 RT。dispose 后 enabled=false，可重新 init。
 *
 *   可调参数（直接改属性，下一帧 render() 生效；均会做范围钳制）：
 *     intensity        = 0.65   最终 AO 混合强度（0..1）
 *     radius           = 0.80   半球采样半径，view-space / 世界单位
 *     bias             = 0.025  深度比较偏移，世界单位（避免平面自遮蔽）
 *     maxDistance      = 120.0  超过该距离 AO 恒为 1；从 0.65*maxDistance 开始淡出
 *     blurDepthFalloff = 12.0   双边模糊深度权重 exp(-|ΔviewZ| * falloff)
 *
 * ============================================================================
 * 【需要在 expansion.js 里改的地方】
 * ============================================================================
 * 1) 加载/初始化本文件：确保脚本在 initPostProcessing 建立 PP 之前或之后已执行。
 *    在 window.__PP = PP; 之后（仅当 initPostProcessing 成功、即画质 Q >= 2）加一行：
 *
 *        if (window.__SSAO) window.__SSAO.init(core, PP);
 *
 *    ★ 不需要在 rtOpt / WebGLRenderTarget 构造参数里加 depthTexture（构造选项没有该项）。
 *      init 已经给 sceneRT 挂好深度纹理；如果你想手工挂，等价写法是：
 *        sceneRT.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
 *        sceneRT.depthTexture.format = THREE.DepthFormat;
 *        sceneRT.depthTexture.minFilter = THREE.NearestFilter;
 *        sceneRT.depthTexture.magFilter = THREE.NearestFilter;
 *      （DepthFormat + UnsignedIntType 在 r158/WebGL2 下对应 DEPTH_COMPONENT24，可被 sampler2D 采样。）
 *
 * 2) PP.render 中，在场景画进 sceneRT 之后（Bloom 之前最合适）加：
 *
 *        r.setRenderTarget(sceneRT);
 *        r.clear();
 *        r.render(scene, camera);
 *
 *        if (window.__SSAO && window.__SSAO.enabled) {
 *          window.__SSAO.render(r, this, camera);
 *        }
 *        // ↓ 原有 Bloom 代码不变（建议 AO 在 Bloom 之前算完，与 Bloom 无纹理依赖）
 *
 * 3) compMat 里增加两个 uniform（名字必须一致）：
 *
 *        uniforms: {
 *          // ... 原有 tDiffuse / tBloom / resolution / bloomIntensity / vignette
 *          tAO: { value: null },
 *          aoIntensity: { value: 0.0 }
 *        }
 *
 *    compMat.fragmentShader 顶部声明：
 *
 *        uniform sampler2D tAO;
 *        uniform float aoIntensity;
 *
 *    在 FXAA 算出 col 之后、加 Bloom / 调色 / 暗角 / 手动 sRGB 编码之前插入
 *    （推荐放在原有 `if (bloomIntensity > 0.001) col += ...` 那一行之前）：
 *
 *        if (aoIntensity > 0.001) {
 *          float ao = texture2D(tAO, vUv).r;
 *          col *= mix(1.0, ao, clamp(aoIntensity, 0.0, 1.0));
 *        }
 *
 *    然后在 PP.render 里，把 quadMesh.material 设为 compMat、设完 tDiffuse 之后，
 *    最终 r.render(quadScene, quadCam) 之前，无条件调用 bind：
 *
 *        quadMesh.material = compMat;
 *        compMat.uniforms.tDiffuse.value = sceneRT.texture;
 *        r.setRenderTarget(null);
 *        if (window.__SSAO) window.__SSAO.bind(compMat);   // 关闭 SSAO 时它写 null / 0
 *        r.render(quadScene, quadCam);
 *
 *    ⚠ enabled=false 时 PP.render 会跳过 SSAO.render，但 bind(compMat) 一定仍要调用，
 *      否则 compMat 会继续用上一帧的 AO 纹理和强度。
 *
 * 4) PP.resize 里，sceneRT.setSize(w, h); 之后加：
 *
 *        if (window.__SSAO) window.__SSAO.resize(w, h);
 *
 *    （render() 也会检查 PP.W / PP.H 是否与模块内尺寸不同并自动补 resize，双保险。）
 *
 * 5) PP.dispose 里，建议在 sceneRT.dispose(); 之前加：
 *
 *        if (window.__SSAO) window.__SSAO.dispose();
 *
 * ============================================================================
 * 【每帧完整顺序】
 *   scene → sceneRT(color + depthTexture)
 *     → SSAO.render(): depthTexture → aoRT(半分辨率线性) → blurRT(半分辨率线性)
 *     → 原有 Bloom（不变）
 *     → compMat: FXAA → × AO(线性) → + Bloom → 调色 → 手动线性→sRGB → 屏幕
 * ============================================================================
 *
 * 【约定与已知限制】
 *   - 仅 WebGL2（renderer.capabilities.isWebGL2 === true）。r158 的 ShaderMaterial 自动把
 *     varying/texture2D/gl_FragColor 适配到 GLSL 300 es；本文件仍沿用现有 PP 的 GLSL1 写法。
 *   - 深度是标准透视深度 [0,1]，不是 reversed-Z；深度重建：
 *       viewZ = -(near*far) / (far - depth*(far-near))      （view 空间相机朝 -Z）
 *     天空/rawDepth >= 0.99999 的像素直接输出 AO=1；超过 maxDistance 的像素也输出 1。
 *   - 法线由深度邻域重建（无单独法线缓冲），极细轮廓或深度阶跃处法线可能略有误差。
 *   - 透明物体、粒子等不写入 sceneRT 深度的东西不会遮挡/产生 AO；贴花如果写深度会参与。
 *   - sceneRT 必须保持 depthBuffer:true；运行期间不要替换 sceneRT.depthTexture。
 *     若同管线还有别的深度消费者（例如 SSR），后 init 的模块会复用同一个 DepthTexture。
 *   - sceneRT 不能开 MSAA（samples > 0 且 depthTexture 的组合在本管线中不使用）；
 *     当前 PP 的 sceneRT 本身就没有 samples，保持原样即可。
 *   - WebGL2 的 DepthTexture 用 NearestFilter 采样；不要把 depthTexture 改成 LinearFilter。
 *   - 如改变 renderer 的像素比/尺寸，请走 PP.resize → SSAO.resize；不要只改 sceneRT 大小。
 * ============================================================================
 */
(function () {
  'use strict';

  var QUAD_VERTEX_SHADER = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  /* AO：12 个固定半球核 + 屏幕空间 IGN 旋转；所有位置/半径都在 view-space（相机朝 -Z）。 */
  var AO_FRAGMENT_SHADER = [
    'varying vec2 vUv;',
    '',
    'uniform sampler2D tDepth;',
    'uniform mat4 uProjection;',
    'uniform mat4 uInvProjection;',
    'uniform vec2 uNearFar;',
    'uniform vec2 uDepthTexel;',
    'uniform float uRadius;',
    'uniform float uBias;',
    'uniform float uMaxDistance;',
    '',
    'const float SAMPLE_COUNT = 8.0;',  // v2.2 perf: 12→8
    'const float TWO_PI = 6.28318530718;',
    '',
    '// 标准透视深度 [0,1] → view-space Z（负值，相机前方为 -near..-far）。',
    'float viewZFromDepth(float depth) {',
    '  return -(uNearFar.x * uNearFar.y) / (uNearFar.y - depth * (uNearFar.y - uNearFar.x));',
    '}',
    '',
    '// 用投影逆矩阵从屏幕 UV + raw depth 重建 view-space 位置（自动适配 FOV/aspect）。',
    'vec3 viewPositionFromDepth(vec2 coord, float depth) {',
    '  vec4 clip = vec4(coord * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);',
    '  vec4 view = uInvProjection * clip;',
    '  return view.xyz / view.w;',
    '}',
    '',
    '// 单个半球采样：把样本投影回屏幕，读取该处场景深度并比较。',
    'float sampleOcclusion(vec3 origin, mat3 tbn, vec3 kernelPoint) {',
    '  vec3 samplePos = origin + (tbn * kernelPoint) * uRadius;',
    '  vec4 clip = uProjection * vec4(samplePos, 1.0);',
    '  if (clip.w <= 0.0001) return 0.0;',
    '',
    '  vec2 sampleUv = (clip.xy / clip.w) * 0.5 + 0.5;',
    '  float inBounds = step(0.0, sampleUv.x) * step(sampleUv.x, 1.0) *',
    '                   step(0.0, sampleUv.y) * step(sampleUv.y, 1.0);',
    '  if (inBounds < 0.5) return 0.0;',
    '',
    '  float rawDepth = texture2D(tDepth, sampleUv).x;',
    '  float occluderZ = viewZFromDepth(rawDepth);',
    '',
    '  // 只在遮挡物位于采样点前方（更靠近相机，viewZ 更大）时计遮蔽。',
    '  float inFront = step(samplePos.z + uBias, occluderZ);',
    '  // 距离衰减：远离中心像素的遮挡物贡献变小，降低前景/背景错误接触。',
    '  float rangeCheck = smoothstep(0.0, 1.0, uRadius / max(abs(origin.z - occluderZ), 0.0001));',
    '  // 天空/远裁剪面的 rawDepth = 1，不产生 AO。',
    '  float notSky = step(rawDepth, 0.99999);',
    '  return inFront * rangeCheck * notSky;',
    '}',
    '',
    'void main() {',
    '  float centerDepth = texture2D(tDepth, vUv).x;',
    '  // 天空/远平面：硬保护，绝不生成 AO。',
    '  if (centerDepth >= 0.99999) {',
    '    gl_FragColor = vec4(1.0);',
    '    return;',
    '  }',
    '',
    '  vec3 P = viewPositionFromDepth(vUv, centerDepth);',
    '  float distanceFade = 1.0 - smoothstep(uMaxDistance * 0.65, uMaxDistance, -P.z);',
    '  if (distanceFade <= 0.0001) {',
    '    gl_FragColor = vec4(1.0);',
    '    return;',
    '  }',
    '',
    '  // 从中心的上/下/左/右深度邻点重建 view-space 法线。',
    '  vec2 tx = vec2(uDepthTexel.x, 0.0);',
    '  vec2 ty = vec2(0.0, uDepthTexel.y);',
    '  float rawL = texture2D(tDepth, clamp(vUv - tx, vec2(0.0), vec2(1.0))).x;',
    '  float rawR = texture2D(tDepth, clamp(vUv + tx, vec2(0.0), vec2(1.0))).x;',
    '  float rawD = texture2D(tDepth, clamp(vUv - ty, vec2(0.0), vec2(1.0))).x;',
    '  float rawU = texture2D(tDepth, clamp(vUv + ty, vec2(0.0), vec2(1.0))).x;',
    '  vec3 PL = viewPositionFromDepth(vUv - tx, rawL);',
    '  vec3 PR = viewPositionFromDepth(vUv + tx, rawR);',
    '  vec3 PD = viewPositionFromDepth(vUv - ty, rawD);',
    '  vec3 PU = viewPositionFromDepth(vUv + ty, rawU);',
    '',
    '  vec3 dxR = PR - P;',
    '  vec3 dxL = P - PL;',
    '  vec3 dyU = PU - P;',
    '  vec3 dyD = P - PD;',
    '',
    '  // 选同一深度面上的邻点；若一侧退化为零（屏幕边缘 clamp），改用另一侧。',
    '  vec3 dPdx = dxR;',
    '  if (dot(dxR, dxR) < 1e-12) {',
    '    dPdx = dxL;',
    '  } else if (dot(dxL, dxL) > 1e-12 && abs(dxL.z) < abs(dxR.z)) {',
    '    dPdx = dxL;',
    '  }',
    '  vec3 dPdy = dyU;',
    '  if (dot(dyU, dyU) < 1e-12) {',
    '    dPdy = dyD;',
    '  } else if (dot(dyD, dyD) > 1e-12 && abs(dyD.z) < abs(dyU.z)) {',
    '    dPdy = dyD;',
    '  }',
    '',
    '  vec3 N = cross(dPdx, dPdy);',
    '  float nLen = length(N);',
    '  N = nLen > 1e-8 ? N / nLen : vec3(0.0, 0.0, 1.0);',
    '  if (N.z < 0.0) N = -N;  // 重建法线始终朝向相机（viewSpace +Z）。',
    '',
    '  // 每个半分辨率像素按 IGN 旋转半球基，随后靠模糊消除噪声。',
    '  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
    '  float angle = noise * TWO_PI;',
    '  vec3 refAxis = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);',
    '  vec3 baseT = normalize(cross(refAxis, N));',
    '  vec3 baseB = cross(N, baseT);',
    '  float ca = cos(angle);',
    '  float sa = sin(angle);',
    '  vec3 T = baseT * ca + baseB * sa;',
    '  vec3 B = baseB * ca - baseT * sa;',
    '  mat3 TBN = mat3(T, B, N);',
    '',
    '  // 余弦加权、长度由近到远的 12 个半球点（z 分量始终 > 0）。',
    '  float occlusion = 0.0;',
    '  occlusion += sampleOcclusion(P, TBN, vec3( 0.1739,  0.0675, 0.0389));',
    '  occlusion += sampleOcclusion(P, TBN, vec3(-0.1974,  0.0769, 0.0801));',
    '  occlusion += sampleOcclusion(P, TBN, vec3( 0.1072, -0.2176, 0.1244));',
    '  occlusion += sampleOcclusion(P, TBN, vec3( 0.0769,  0.2633, 0.1760));',
    '  occlusion += sampleOcclusion(P, TBN, vec3(-0.2602, -0.1577, 0.2357));',
    '  occlusion += sampleOcclusion(P, TBN, vec3( 0.3238, -0.0645, 0.3037));',
    '  occlusion += sampleOcclusion(P, TBN, vec3(-0.2068,  0.2820, 0.3802));',
    '  occlusion += sampleOcclusion(P, TBN, vec3(-0.0392, -0.3581, 0.4651));',
    '',
    '  float ao = clamp(1.0 - occlusion / SAMPLE_COUNT, 0.0, 1.0);',
    '  ao = mix(1.0, ao, distanceFade);',
    '  gl_FragColor = vec4(vec3(ao), 1.0);',
    '}'
  ].join('\n');

  /* 半分辨率 3x3 双边模糊：xy 高斯权重 + 深度权重，防止深度边界处 AO 糊出光晕。 */
  var BLUR_FRAGMENT_SHADER = [
    'varying vec2 vUv;',
    '',
    'uniform sampler2D tAO;',
    'uniform sampler2D tDepth;',
    'uniform vec2 uAOTexel;',
    'uniform vec2 uNearFar;',
    'uniform float uDepthFalloff;',
    '',
    'float viewZFromDepth(float depth) {',
    '  return -(uNearFar.x * uNearFar.y) / (uNearFar.y - depth * (uNearFar.y - uNearFar.x));',
    '}',
    '',
    'void main() {',
    '  float centerZ = viewZFromDepth(texture2D(tDepth, vUv).x);',
    '  float sumAO = 0.0;',
    '  float sumWeight = 0.0;',
    '',
    '  for (int y = -1; y <= 1; y++) {',
    '    for (int x = -1; x <= 1; x++) {',
    '      vec2 offset = vec2(float(x), float(y)) * uAOTexel;',
    '      vec2 sampleUv = clamp(vUv + offset, vec2(0.0), vec2(1.0));',
    '      float neighborZ = viewZFromDepth(texture2D(tDepth, sampleUv).x);',
    '      float wx = (x == 0) ? 2.0 : 1.0;',
    '      float wy = (y == 0) ? 2.0 : 1.0;',
    '      float depthWeight = exp(-abs(neighborZ - centerZ) * uDepthFalloff);',
    '      float w = wx * wy * depthWeight;',
    '      sumAO += texture2D(tAO, sampleUv).r * w;',
    '      sumWeight += w;',
    '    }',
    '  }',
    '',
    '  gl_FragColor = vec4(vec3(sumAO / max(sumWeight, 0.0001)), 1.0);',
    '}'
  ].join('\n');

  var DEFAULTS = {
    intensity: 0.65,
    radius: 0.80,
    bias: 0.025,
    maxDistance: 120.0,
    blurDepthFalloff: 12.0
  };

  var state = null;

  var api = {
    enabled: false,
    intensity: DEFAULTS.intensity,
    radius: DEFAULTS.radius,
    bias: DEFAULTS.bias,
    maxDistance: DEFAULTS.maxDistance,
    blurDepthFalloff: DEFAULTS.blurDepthFalloff,
    init: init,
    render: render,
    bind: bind,
    resize: resize,
    dispose: dispose
  };

  Object.defineProperty(api, 'aoTexture', {
    enumerable: true,
    get: function () {
      return (state && state.hasAO) ? state.blurRT.texture : null;
    }
  });

  function clampNumber(value, min, max, fallback) {
    var n = Number(value);
    if (!isFinite(n)) n = fallback;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function safeDispose(obj) {
    if (obj && typeof obj.dispose === 'function') {
      try { obj.dispose(); } catch (e) { }
    }
  }

  function disposeObjects(obj) {
    if (!obj) return;
    safeDispose(obj.aoRT);
    safeDispose(obj.blurRT);
    safeDispose(obj.aoMat);
    safeDispose(obj.blurMat);
    safeDispose(obj.quadGeo);
  }

  function detachOwnedDepth(s) {
    if (!s || !s.ownsDepth) return;
    var rt = s.sceneRT;
    if (rt && rt.depthTexture === s.depthTexture) {
      try { rt.depthTexture = null; } catch (e) { }
      try { rt.dispose(); } catch (e) { }
    }
    safeDispose(s.depthTexture);
  }

  /**
   * 创建 SSAO 资源并（必要时）给 sceneRT 挂深度纹理。
   * @param {object} core window.__RENDER_CORE
   * @param {object} PP   window.__PP
   * @returns {boolean}
   */
  function init(core, PP) {
    if (!core || !PP || !core.renderer || !core.THREE || !PP.sceneRT || !PP.compMat) {
      console.warn('[SSAO] init 需要 core(renderer, THREE)、PP(sceneRT, compMat)');
      return false;
    }

    var renderer = core.renderer;
    var THREE = core.THREE;

    if (!renderer.capabilities || renderer.capabilities.isWebGL2 !== true) {
      console.warn('[SSAO] 仅支持 WebGL2；已跳过 SSAO 初始化');
      api.enabled = false;
      return false;
    }

    if (state && state.PP === PP && state.renderer === renderer) {
      api.enabled = true;
      return true;
    }

    if (state) {
      var previous = state;
      state = null;
      api.enabled = false;
      disposeObjects(previous);
      detachOwnedDepth(previous);
    }

    var sceneRT = PP.sceneRT;
    var rawW = Number(PP.W) || Number(sceneRT.width) || 0;
    var rawH = Number(PP.H) || Number(sceneRT.height) || 0;
    if (!isFinite(rawW) || !isFinite(rawH) || rawW < 2 || rawH < 2) {
      console.warn('[SSAO] 无法确定 sceneRT 尺寸（需要 PP.W / PP.H 或 sceneRT.width / height）');
      return false;
    }
    var W = Math.max(2, Math.floor(rawW));
    var H = Math.max(2, Math.floor(rawH));

    var aoW = Math.max(1, Math.floor(W / 2));
    var aoH = Math.max(1, Math.floor(H / 2));

    var aoRT = null;
    var blurRT = null;
    var aoMat = null;
    var blurMat = null;
    var quadGeo = null;

    try {
      // 深度纹理：优先复用 lead 已经挂到 sceneRT 上的 DepthTexture。
      var depthTexture = sceneRT.depthTexture;
      var ownsDepth = false;
      if (!depthTexture || depthTexture.isDepthTexture !== true) {
        depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
        depthTexture.format = THREE.DepthFormat;
        depthTexture.minFilter = THREE.NearestFilter;
        depthTexture.magFilter = THREE.NearestFilter;
        depthTexture.generateMipmaps = false;
        depthTexture.name = 'SSAO.sceneDepth';
        ownsDepth = true;
      } else {
        // 深度纹理不能用 LinearFilter（WebGL2 下深度纹理不可线性过滤）。
        var filterChanged = false;
        if (depthTexture.minFilter !== THREE.NearestFilter) {
          depthTexture.minFilter = THREE.NearestFilter;
          filterChanged = true;
        }
        if (depthTexture.magFilter !== THREE.NearestFilter) {
          depthTexture.magFilter = THREE.NearestFilter;
          filterChanged = true;
        }
        depthTexture.generateMipmaps = false;
        if (filterChanged) depthTexture.needsUpdate = true;
      }

      var renderTargetOptions = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false
      };

      aoRT = new THREE.WebGLRenderTarget(aoW, aoH, renderTargetOptions);
      aoRT.texture.generateMipmaps = false;
      aoRT.texture.minFilter = THREE.LinearFilter;
      aoRT.texture.magFilter = THREE.LinearFilter;
      aoRT.texture.wrapS = THREE.ClampToEdgeWrapping;
      aoRT.texture.wrapT = THREE.ClampToEdgeWrapping;
      aoRT.texture.colorSpace = THREE.NoColorSpace;
      aoRT.texture.name = 'SSAO.ao';

      blurRT = new THREE.WebGLRenderTarget(aoW, aoH, renderTargetOptions);
      blurRT.texture.generateMipmaps = false;
      blurRT.texture.minFilter = THREE.LinearFilter;
      blurRT.texture.magFilter = THREE.LinearFilter;
      blurRT.texture.wrapS = THREE.ClampToEdgeWrapping;
      blurRT.texture.wrapT = THREE.ClampToEdgeWrapping;
      blurRT.texture.colorSpace = THREE.NoColorSpace;
      blurRT.texture.name = 'SSAO.aoBlurred';

      aoMat = new THREE.ShaderMaterial({
        uniforms: {
          tDepth: { value: depthTexture },
          uProjection: { value: new THREE.Matrix4() },
          uInvProjection: { value: new THREE.Matrix4() },
          uNearFar: { value: new THREE.Vector2(0.06, 520.0) },
          uDepthTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
          uRadius: { value: clampNumber(api.radius, 0.05, 8.0, DEFAULTS.radius) },
          uBias: { value: clampNumber(api.bias, 0.0, 1.0, DEFAULTS.bias) },
          uMaxDistance: { value: clampNumber(api.maxDistance, 1.0, 500.0, DEFAULTS.maxDistance) }
        },
        vertexShader: QUAD_VERTEX_SHADER,
        fragmentShader: AO_FRAGMENT_SHADER,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false
      });

      blurMat = new THREE.ShaderMaterial({
        uniforms: {
          tAO: { value: null },
          tDepth: { value: depthTexture },
          uAOTexel: { value: new THREE.Vector2(1 / aoW, 1 / aoH) },
          uNearFar: { value: new THREE.Vector2(0.06, 520.0) },
          uDepthFalloff: { value: clampNumber(api.blurDepthFalloff, 0.5, 100.0, DEFAULTS.blurDepthFalloff) }
        },
        vertexShader: QUAD_VERTEX_SHADER,
        fragmentShader: BLUR_FRAGMENT_SHADER,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false
      });

      quadGeo = new THREE.PlaneGeometry(2, 2);
      var quadMesh = new THREE.Mesh(quadGeo, aoMat);
      quadMesh.frustumCulled = false;
      var quadScene = new THREE.Scene();
      quadScene.add(quadMesh);
      var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

      // 所有自有资源都建好后再动 sceneRT；dispose() 让 Three 用新 depthTexture 重建 FBO。
      if (ownsDepth) {
        sceneRT.depthTexture = depthTexture;
        sceneRT.dispose();
      }

      state = {
        core: core,
        PP: PP,
        renderer: renderer,
        THREE: THREE,
        sceneRT: sceneRT,
        depthTexture: depthTexture,
        ownsDepth: ownsDepth,
        W: W,
        H: H,
        aoW: aoW,
        aoH: aoH,
        aoRT: aoRT,
        blurRT: blurRT,
        aoMat: aoMat,
        blurMat: blurMat,
        quadGeo: quadGeo,
        quadMesh: quadMesh,
        quadScene: quadScene,
        quadCam: quadCam,
        hasAO: false
      };

      api.enabled = true;
      console.log('[SSAO] 已启用：12 采样 + 3x3 深度感知模糊 @ 半分辨率 ' +
        aoW + 'x' + aoH + '（全分辨率 ' + W + 'x' + H + '）');
      return true;
    } catch (err) {
      // 初始化中途失败：把本次创建的东西全部退回。
      if (aoMat) safeDispose(aoMat);
      if (blurMat) safeDispose(blurMat);
      if (aoRT) safeDispose(aoRT);
      if (blurRT) safeDispose(blurRT);
      if (quadGeo) safeDispose(quadGeo);
      if (ownsDepth && sceneRT.depthTexture === depthTexture) {
        try { sceneRT.depthTexture = null; } catch (e) { }
        try { sceneRT.dispose(); } catch (e) { }
        safeDispose(depthTexture);
      }
      api.enabled = false;
      state = null;
      console.error('[SSAO] init 失败：', err);
      return false;
    }
  }

  /**
   * 半分辨率 AO → 3x3 双边模糊。只应在 sceneRT 画完场景后、comp 之前调用。
   * @param {THREE.WebGLRenderer} renderer
   * @param {object} PP window.__PP
   * @param {THREE.PerspectiveCamera} [camera] 省略时取 core.camera（getter 实时值）
   * @returns {boolean}
   */
  function render(renderer, PP, camera) {
    if (!api.enabled || !state) return false;

    renderer = renderer || state.renderer;
    PP = PP || state.PP;
    if (renderer !== state.renderer || PP !== state.PP) return false;

    var cam = camera || (state.core && state.core.camera);
    if (!cam || cam.isPerspectiveCamera !== true) return false;

    var prevTarget = null;
    var savedTarget = false;

    try {
      // PP.resize 已改 W/H 但漏调 SSAO.resize 时，这里兜底。只改模块自己的 RT。
      var targetW = Math.floor(Number(PP.W) || state.W);
      var targetH = Math.floor(Number(PP.H) || state.H);
      if (targetW >= 2 && targetH >= 2 && (targetW !== state.W || targetH !== state.H)) {
        resize(targetW, targetH);
      }

      var au = state.aoMat.uniforms;
      var bu = state.blurMat.uniforms;

      au.tDepth.value = state.depthTexture;
      au.uProjection.value.copy(cam.projectionMatrix);
      au.uInvProjection.value.copy(cam.projectionMatrixInverse);
      au.uNearFar.value.set(cam.near, cam.far);
      au.uRadius.value = clampNumber(api.radius, 0.05, 8.0, DEFAULTS.radius);
      au.uBias.value = clampNumber(api.bias, 0.0, 1.0, DEFAULTS.bias);
      au.uMaxDistance.value = clampNumber(api.maxDistance, 1.0, Math.max(cam.far, 1.0), DEFAULTS.maxDistance);

      bu.tAO.value = state.aoRT.texture;
      bu.tDepth.value = state.depthTexture;
      bu.uNearFar.value.set(cam.near, cam.far);
      bu.uDepthFalloff.value = clampNumber(api.blurDepthFalloff, 0.5, 100.0, DEFAULTS.blurDepthFalloff);

      prevTarget = renderer.getRenderTarget();
      savedTarget = true;

      // Pass 1：depth → 半分辨率 AO。
      state.quadMesh.material = state.aoMat;
      renderer.setRenderTarget(state.aoRT);
      renderer.clear();
      renderer.render(state.quadScene, state.quadCam);

      // Pass 2：AO → 半分辨率双边模糊。
      state.quadMesh.material = state.blurMat;
      renderer.setRenderTarget(state.blurRT);
      renderer.clear();
      renderer.render(state.quadScene, state.quadCam);

      state.hasAO = true;
      return true;
    } catch (err) {
      state.hasAO = false;
      api.enabled = false;
      console.error('[SSAO] render 失败，已禁用 SSAO：', err);
      return false;
    } finally {
      // 不管成功或失败，都恢复进入 render 前的 renderTarget（通常是 sceneRT）。
      if (savedTarget && renderer && typeof renderer.setRenderTarget === 'function') {
        try { renderer.setRenderTarget(prevTarget); } catch (e) { }
      }
    }
  }

  /**
   * 给 compMat 的 tAO / aoIntensity uniform 赋值。每帧无条件调用。
   * @param {THREE.ShaderMaterial} [compMat] 省略时使用 PP.compMat
   * @returns {boolean} compMat 是否同时具备这两个 uniform
   */
  function bind(compMat) {
    var target = compMat || (state && state.PP && state.PP.compMat);
    if (!target || !target.uniforms) return false;
    var uTex = target.uniforms.tAO;
    var uIntensity = target.uniforms.aoIntensity;
    if (!uTex || !uIntensity) return false;

    var active = !!(state && api.enabled && state.hasAO);
    uTex.value = active ? state.blurRT.texture : null;
    uIntensity.value = active
      ? clampNumber(api.intensity, 0.0, 1.0, DEFAULTS.intensity)
      : 0.0;
    return true;
  }

  /**
   * 同步 AO / blur 的渲染目标尺寸与 texel uniform；不改 sceneRT（由 PP.resize 管）。
   * @param {number} w 全分辨率宽
   * @param {number} h 全分辨率高
   */
  function resize(w, h) {
    if (!state) return;
    w = Math.floor(Number(w));
    h = Math.floor(Number(h));
    if (!isFinite(w) || !isFinite(h) || w < 2 || h < 2) return;
    if (w === state.W && h === state.H) return;

    state.W = w;
    state.H = h;
    state.aoW = Math.max(1, Math.floor(w / 2));
    state.aoH = Math.max(1, Math.floor(h / 2));

    state.aoRT.setSize(state.aoW, state.aoH);
    state.blurRT.setSize(state.aoW, state.aoH);
    state.aoMat.uniforms.uDepthTexel.value.set(1 / w, 1 / h);
    state.blurMat.uniforms.uAOTexel.value.set(1 / state.aoW, 1 / state.aoH);

    // 新尺寸 RT 的内容尚未渲染；bind() 在下一帧 render() 之前不能暴露旧 AO。
    state.hasAO = false;
  }

  /**
   * 释放本模块资源，并恢复 enabled=false。可再次 init()。
   */
  function dispose() {
    var old = state;
    state = null;
    api.enabled = false;
    if (!old) return;

    disposeObjects(old);
    detachOwnedDepth(old);
  }

  window.__SSAO = api;
})();
