/*!
 * ssr.js — 屏幕空间反射（SSR）模块 / 断层行动 v2
 * Three.js r158 核心版（WebGL1/GLSL1 语法，不需要 examples/jsm）
 * ---------------------------------------------------------------------------
 * 定位：用「深度重建世界法线 → 只挑朝上的平面（地面/屋顶）→ 沿反射向量做
 * 视图空间 ray march → 二分细化 → 采样 sceneRT 颜色」给地面加一层类似光追的
 * 镜面反射。没有 G-buffer 法线、没有材质 ID，因此不碰墙面/金属/水，换取稳定、
 * 便宜、不会大面积出错。输出是线性的、已预乘的反射辐射度，在调色和 sRGB 之前
 * 加进 compMat。
 *
 * 【PP 必须接入的 4 个点】
 *
 * 1) sceneRT 必须带 DepthTexture（要在 sceneRT 第一次渲染之前设置）：
 *
 *      var sceneRT = new THREE.WebGLRenderTarget(W, H, rtOpt);
 *      sceneRT.texture.generateMipmaps = false;
 *      var dt = new THREE.DepthTexture(W, H);       // 默认 UnsignedIntType + Nearest
 *      dt.minFilter = THREE.NearestFilter;
 *      dt.magFilter = THREE.NearestFilter;
 *      sceneRT.depthTexture = dt;
 *
 *    兜底：如果忘了设置，init() 会自动 new 一个 DepthTexture 挂上去并
 *    sceneRT.dispose() 让 FBO 下一帧重建（见 init 里的 console.warn）；但仍推荐
 *    显式创建，避免在场景已经渲染后才重建造成的首帧闪烁。
 *
 * 2) compMat.uniforms 增加两项：
 *
 *      tSSR: { value: null },
 *      ssrEnabled: { value: 0.0 }
 *
 * 3) compMat.fragmentShader：
 *      在 uniform 声明区加：
 *        uniform sampler2D tSSR;
 *        uniform float ssrEnabled;
 *      在 FXAA 与 bloom 叠加之后、电影调色/增亮/暗角/sRGB 之前加：
 *        if (ssrEnabled > 0.001) col += texture2D(tSSR, vUv).rgb * ssrEnabled;
 *
 *    注意：tSSR.rgb 已经是「反射颜色 × 强度 × 置信度」的预乘线性值，不要再乘 .a。
 *    tSSR.a 是置信度（没命中为 0），只用于调试/模糊，不参与合成。
 *    一定要在 `col *= 1.16` 等调色之前加，否则反射不会跟随青橙调色，亮度和
 *    地面也不匹配。
 *
 * 4) 调用顺序（PP.render 内）：
 *
 *      r.setRenderTarget(sceneRT);
 *      r.clear();
 *      r.render(scene, camera);                       // ① 场景 + 深度 → sceneRT
 *      if (window.__SSR) window.__SSR.render(camera);  // ② SSR pass（无条件调用）
 *      if (this.useBloom) { ... 原有 bloom ... }       // ③
 *      ...
 *      quadMesh.material = compMat;                   // ④ 合成 → 屏幕
 *
 *    PP 对象构造完、首次渲染前初始化一次：
 *      if (window.__SSR) window.__SSR.init(window.__RENDER_CORE, PP);
 *    init 会自动接管 compMat.uniforms.tSSR 与 ssrEnabled（首帧 SSR.render 成功后
 *    才把 ssrEnabled 置 1，避免采样尚未绘制的 RT）；之后开关直接写
 *      __SSR.enabled = false;   // 一键关闭，会同步 ssrEnabled=0 / tSSR=null
 *      __SSR.enabled = true;
 *      __SSR.intensity = 0.85;  // 0~4，默认 0.85；>1.5 容易把线性色加爆
 *    如果 PP 自己每帧手动给 ssrEnabled/tSSR 赋值也可以，但建议让 init 管理它们，
 *    并在 PP.render 里始终调用 `__SSR.render(camera)`（禁用时它的开销只有几行 JS）。
 *    也兼容与 SSAO 模块一致的调用签名：`__SSR.render(r, PP, camera)`；另提供
 *    `__SSR.bind(compMat)` 可像 SSAO.bind 一样在合成前无条件调用（render 内已自动调用，
 *    通常不需要再调；若你的 PP 只在 enabled 时调用 render，请在 comp 前调用 bind）。
 *
 * 可选接入：
 *   - PP.resize() 末尾：`if (window.__SSR) window.__SSR.resize();`
 *     （不调用也行：render 每次会自动发现 sceneRT.width/height 变化并 resize 内部 RT）
 *   - PP.dispose() 里：`if (window.__SSR) window.__SSR.dispose();`
 *   - 本文件必须先于 init 加载；如果在 PP 创建之后才异步加载，请手动调用
 *     `__SSR.init(window.__RENDER_CORE, window.__PP)`。
 *
 * 【内部流程】
 *   sceneRT(depth+color) → SSR_FS(半分辨率) → rawRT → 5-tap 小幅模糊 → blurRT
 *   → compMat：FXAA → +Bloom → +SSR → 调色/暗角 → sRGB。
 *   视图空间 ray：24 步线性步进（约 1m/步 @ maxDistance=24）+ 4 次二分细化；
 *   命中要求 ray 的 view 深度落在可见表面深度前方 thickness 窗口内，避开剪影/
 *   前景遮挡的假命中。
 *   ★ 半分辨率坑：256x144 的 SSR 像素中心正好落在 512x288 深度 texel 的边界上，
 *   Nearest 采样会因 1 ulp 浮点误差在相邻行/列摇摆，造成地面法线逐行抖动和
 *   反射横条。本模块所有深度采样统一加 +0.25 个全分辨率 texel 偏移（见 main 的
 *   duv），实测能彻底消掉这种条纹。
 *
 * 【性能量级】
 *   默认 resolutionScale=0.5，SSR 像素数约为 sceneRT 的 1/4。常见 1280×720@2x
 *   → sceneRT 2560×1440 → SSR 1280×720（92 万像素）；天空/墙面/枪模/非向上
 *   法线会在邻域法线或世界向上点积处提前 return，只有地面像素进 march。
 *   每像素最坏：中心 + 4 邻域的深度重建（5 次逆投影）→ 24 次 march 深度采样 →
 *   4 次二分深度采样 → 1 次颜色采样（约 34 次纹理采样，全部在半分辨率下），
 *   外加模糊 pass 的 5 次采样。
 *   粗估比当前 FXAA+Bloom 合成多 25%~45% 的 GPU 片元负担（取决于地面占比）；
 *   中端手机若吃紧：resolutionScale=0.35、maxDistance=16、fadeStart=10。
 *   画质档 0/1 本来就没有 __PP，模块自然不参与。
 *
 * 【已知局限 / 取舍】
 *   - 屏幕空间方法：被遮挡/出画的物体不能反射；屏幕边缘用 edgeFade 渐隐，因此
 *     转头时远处反射可能有轻微「滑入/滑出」。
 *   - 只反射「朝上且较平」的表面（世界法线 dot up ≥ normalMin，默认 0.82）。
 *     墙面/金属/水面不反射是刻意的取舍：无材质信息时乱反射伪影更严重。
 *   - 无背面/厚度信息，采用「view 深度厚度」判据降低剪影假命中；极细物体
 *     （栏杆、电线）可能在 1m 步长下漏检。默认是风格化的湿地/抛光地面效果，
 *     不是物理精确的镜面。
 *   - 目标 RT 为 RGBA8（和 sceneRT 一致），不是 HDR；sceneRT 本身是 Linear
 *     8-bit，所以不会额外损失范围。不要把它当 HDR 反射缓冲区用。
 *   - 需要 PerspectiveCamera、标准深度缓冲（不能开 logarithmicDepthBuffer），
 *     推荐 WebGL2；WebGL1 仅在 WEBGL_depth_texture 扩展可用时工作。
 *   - 假设相机 matrixWorld 没有缩放/负缩放；本游戏相机满足。
 */
(function (global) {
  'use strict';

  var LOG = '[SSR]';
  var STEPS = 24;
  var REFINE_STEPS = 4;
  var MIN_SCALE = 0.25;
  var MAX_SCALE = 1.0;

  var PASS_VS = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = vec4(position.xy, 0.0, 1.0);',
    '}'
  ].join('\n');

  var SSR_FS = [
    'varying vec2 vUv;',
    '',
    'uniform sampler2D tColor;',
    'uniform sampler2D tDepth;',
    'uniform mat4 uProj;',
    'uniform mat4 uInvProj;',
    'uniform mat4 uCamWorld;',
    'uniform vec2 uNearFar;',
    'uniform vec2 uTexel;',
    'uniform float uMaxDistance;',
    'uniform float uFadeStart;',
    'uniform float uEdgeWidth;',
    'uniform float uNormalMin;',
    'uniform float uThickness;',
    'uniform float uThicknessScale;',
    'uniform float uDistanceFalloff;',
    'uniform float uFresnelMin;',
    'uniform float uRayOffset;',
    'uniform float uOriginBias;',
    'uniform float uIntensity;',
    'uniform vec3 uTint;',
    '',
    'const int SSR_STEPS = ' + STEPS + ';',
    'const int SSR_REFINE = ' + REFINE_STEPS + ';',
    '',
    '// 返回 view 空间线性深度（相机前方为正，单位=世界单位）',
    'float linearDepth(float d) {',
    '  float n = uNearFar.x;',
    '  float f = uNearFar.y;',
    '  float z = d * 2.0 - 1.0;',
    '  return (2.0 * n * f) / (f + n - z * (f - n));',
    '}',
    '',
    '// 用逆投影把 (uv, 深度) 还原到 view 空间（相机在原点，看向 -Z）',
    'vec3 viewPosFromDepth(vec2 uv, float d) {',
    '  vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);',
    '  return p.xyz / p.w;',
    '}',
    '',
    '// 屏幕边缘渐隐：两边都留出 uEdgeWidth，避免反射在画框处硬切/跳变',
    'float edgeFade(vec2 uv) {',
    '  vec2 e = smoothstep(vec2(0.0), vec2(uEdgeWidth), min(uv, 1.0 - uv));',
    '  return e.x * e.y;',
    '}',
    '',
    '// 5 点邻域法线。没有 G-buffer 法线时，用深度重建的 view 位置做差分。',
    '// 每个方向选「深度差较小」的一侧，减少粗大几何边缘处的法线污染；',
    '// 最后把法线翻到面向相机（相机在 view 空间原点，dot(n,p) 应 < 0）。',
    '// 注意：duv 已经加了半分辨率栅格用的 +0.25 全分辨率 texel 偏移（见 main）。',
    'vec3 surfaceNormal(vec2 duv, vec3 p) {',
    '  vec2 ex = vec2(uTexel.x, 0.0);',
    '  vec2 ey = vec2(0.0, uTexel.y);',
    '  vec3 pr = viewPosFromDepth(duv + ex, texture2D(tDepth, duv + ex).x);',
    '  vec3 pl = viewPosFromDepth(duv - ex, texture2D(tDepth, duv - ex).x);',
    '  vec3 pu = viewPosFromDepth(duv + ey, texture2D(tDepth, duv + ey).x);',
    '  vec3 pd = viewPosFromDepth(duv - ey, texture2D(tDepth, duv - ey).x);',
    '  vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? (pr - p) : (p - pl);',
    '  vec3 dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? (pu - p) : (p - pd);',
    '  vec3 n = cross(dx, dy);',
    '  float lenN = length(n);',
    '  if (lenN < 1e-8) return vec3(0.0);',
    '  n /= lenN;',
    '  if (dot(n, p) > 0.0) n = -n;',
    '  return n;',
    '}',
    '',
    'void main() {',
    '  vec2 uv = vUv;',
    '',
    '  // 关键：半分辨率 SSR 的像素中心正好落在全分辨率深度 texel 的边界上。',
    '  // Nearest 采样在边界上会因 1 ulp 的浮点误差偏到相邻行/列，导致地面法线',
    '  // 逐行抖动、反射出现横条。统一加 +0.25 个全分辨率 texel 的偏移，',
    '  // 所有深度采样点都稳稳落在 texel 内部（对 0.5 倍分辨率尤其重要）。',
    '  vec2 duv = uv + uTexel * 0.25;',
    '  float rawDepth = texture2D(tDepth, duv).x;',
    '  if (rawDepth >= 0.99999) { gl_FragColor = vec4(0.0); return; }',
    '',
    '  vec3 p = viewPosFromDepth(duv, rawDepth);',
    '  float pz = -p.z;',
    '  float sourceDist = length(p);',
    '  float sourceLimit = uMaxDistance * 2.2;',
    '  if (pz <= 0.0 || sourceDist > sourceLimit) { gl_FragColor = vec4(0.0); return; }',
    '',
    '  // 源像素靠边就不做，省掉无用的邻域重建与 march',
    '  float edgeSource = edgeFade(uv);',
    '  if (edgeSource < 0.002) { gl_FragColor = vec4(0.0); return; }',
    '',
    '  vec3 n = surfaceNormal(duv, p);',
    '  if (dot(n, n) < 0.25) { gl_FragColor = vec4(0.0); return; }',
    '',
    '  // 用相机 world 矩阵把 view 法线转回 world，取「世界上方向」点积。',
    '  // 这样相机俯仰、ads 变焦、后坐力/震动扭转都不会把地面误判掉。',
    '  vec3 worldN = normalize((uCamWorld * vec4(n, 0.0)).xyz);',
    '  if (worldN.y < uNormalMin) { gl_FragColor = vec4(0.0); return; }',
    '',
    '  vec3 V = normalize(p);              // 相机 → 表面',
    '  float NoV = clamp(dot(n, -V), 0.0, 1.0);',
    '  vec3 R = reflect(V, n);             // 反射方向（view 空间）',
    '  vec3 rayDir = normalize(R);',
    '  vec3 origin = p + n * uOriginBias;  // 沿法线抬高一点，防自相交',
    '',
    '  float stepLen = max((uMaxDistance - uRayOffset) / float(SSR_STEPS), 0.01);',
    '  float prevT = uRayOffset;',
    '  float hitT = 0.0;',
    '  vec2 hitUV = vec2(0.0);',
    '  bool hit = false;',
    '',
    '  for (int i = 0; i < SSR_STEPS; i++) {',
    '    float t = uRayOffset + stepLen * (float(i) + 1.0);',
    '    vec3 q = origin + rayDir * t;',
    '    vec4 clip = uProj * vec4(q, 1.0);',
    '    if (clip.w <= 0.0001) break;',
    '    vec2 suv = clip.xy / clip.w * 0.5 + 0.5;',
    '    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) break;',
    '',
    '    float sd = texture2D(tDepth, suv + uTexel * 0.25).x;',
    '    if (sd < 0.99999) {',
    '      float sdz = linearDepth(sd);',
    '      float rdz = -q.z;',
    '      float diff = rdz - sdz;',
    '      if (diff > 0.0) {',
    '        // 连续表面在一次步长内的穿越深度差不会太大；',
    '        // 如果 ray 已经跑到一个前景遮挡物后面很远，判定为不可信并中止。',
    '        float thick = max(uThickness, max(t * uThicknessScale, stepLen));',
    '        if (diff <= thick) {',
    '          // 二分细化：[lo, hi] = [前采样点, 后采样点]，hi 始终是「在表面前」的一侧',
    '          float lo = prevT;',
    '          float hi = t;',
    '          float hiZ = rdz;',
    '          float hiSceneZ = sdz;',
    '          float hiRaw = sd;',
    '          vec2 hiUV = suv;',
    '          for (int j = 0; j < SSR_REFINE; j++) {',
    '            float mid = 0.5 * (lo + hi);',
    '            vec3 qm = origin + rayDir * mid;',
    '            vec4 cm = uProj * vec4(qm, 1.0);',
    '            if (cm.w <= 0.0001) break;',
    '            vec2 um = cm.xy / cm.w * 0.5 + 0.5;',
    '            float dm = texture2D(tDepth, um + uTexel * 0.25).x;',
    '            float zm = linearDepth(dm);',
    '            if (-qm.z > zm) {',
    '              hi = mid;',
    '              hiZ = -qm.z;',
    '              hiSceneZ = zm;',
    '              hiRaw = dm;',
    '              hiUV = um;',
    '            } else {',
    '              lo = mid;',
    '            }',
    '          }',
    '          // 细化后的深度差必须仍然合理；剪影处 depth 不连续，这一关会淘汰掉',
    '          float finalThick = max(uThickness, max(hi * uThicknessScale, stepLen));',
    '          if (hiRaw < 0.99999 && hiZ > hiSceneZ && (hiZ - hiSceneZ) <= finalThick) {',
    '            hit = true;',
    '            hitT = hi;',
    '            hitUV = hiUV;',
    '          }',
    '        }',
    '        break;',
    '      }',
    '    }',
    '    prevT = t;',
    '  }',
    '',
    '  if (!hit) { gl_FragColor = vec4(0.0); return; }',
    '',
    '  // 合成权重：源/命中点两边淡出 × 距离淡出 × 距离衰减 × 掠射 Fresnel',
    '  float fade = edgeSource * edgeFade(hitUV);',
    '  fade *= 1.0 - smoothstep(uFadeStart, uMaxDistance, hitT);',
    '  fade *= 1.0 / (1.0 + uDistanceFalloff * hitT);',
    '  fade *= mix(uFresnelMin, 1.0, pow(1.0 - NoV, 3.0));',
    '  fade *= 1.0 - smoothstep(uMaxDistance * 1.3, sourceLimit, sourceDist);',
    '  fade = clamp(fade, 0.0, 1.0);',
    '',
    '  vec3 hitColor = texture2D(tColor, hitUV).rgb;',
    '  // rgb = 已预乘的线性反射辐射度；a = 置信度（调试/模糊用，合成不再乘）',
    '  gl_FragColor = vec4(hitColor * uTint * (fade * uIntensity), fade);',
    '}'
  ].join('\n');

  var BLUR_FS = [
    'varying vec2 vUv;',
    'uniform sampler2D tSSR;',
    'uniform vec2 uTexel;',
    'void main() {',
    '  vec4 c = texture2D(tSSR, vUv) * 0.40;',
    '  c += texture2D(tSSR, vUv + vec2(uTexel.x, 0.0)) * 0.15;',
    '  c += texture2D(tSSR, vUv - vec2(uTexel.x, 0.0)) * 0.15;',
    '  c += texture2D(tSSR, vUv + vec2(0.0, uTexel.y)) * 0.15;',
    '  c += texture2D(tSSR, vUv - vec2(0.0, uTexel.y)) * 0.15;',
    '  gl_FragColor = c;',
    '}'
  ].join('\n');

  var S = {
    THREE: null,
    core: null,
    pp: null,
    renderer: null,
    ready: false,
    failed: false,
    enabled: true,
    intensity: 0.85,
    blur: true,
    rawRT: null,
    blurRT: null,
    rawMat: null,
    blurMat: null,
    quadScene: null,
    quadMesh: null,
    quadGeo: null,
    quadCam: null,
    rw: 0,
    rh: 0,
    sceneW: 0,
    sceneH: 0,
    hasFrame: false,
    autoDepth: false
  };

  var api = {
    version: '1.0.0',
    name: 'SSR',
    steps: STEPS,
    refineSteps: REFINE_STEPS,

    // ---- 可调参数（直接改属性，render 时读取） ----
    resolutionScale: 0.4,  // v2.2 perf: 0.5→0.4    // SSR 内部 RT 相对 sceneRT 的倍率；移动端可降到 0.35~0.4
    maxDistance: 16.0,      // v2.2 perf: 24→16       // 反射 ray 最大行进距离（世界单位/米）
    fadeStart: 10.0,         // v2.2 perf: 14→10         // 从该命中距离开始向 maxDistance 渐隐
    edgeFade: 0.075,         // 屏幕边缘渐隐宽度（UV）
    normalMin: 0.82,         // 世界法线 dot(up) 阈值；1=严格水平，0.82≈35°
    thickness: 0.65,         // view 深度命中厚度（米），太小会漏墙面，太大会有假命中
    thicknessScale: 0.055,   // 厚度随命中距离增长的比例
    distanceFalloff: 0.025,  // 1/(1+k·t) 亮度衰减系数
    fresnelMin: 0.25,        // 正视时的最小权重；掠射时趋于 1
    rayOffset: 0.30,         // 反射 ray 起始偏移（米）
    originBias: 0.035,       // 起点沿法线抬高的距离（米）
    tint: [1.0, 1.0, 1.0]    // 反射乘色（线性 RGB 数组，也接受 {r,g,b}）
  };

  function num(v, fallback) {
    var n = +v;
    return isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function getScale() {
    return clamp(num(api.resolutionScale, 0.5), MIN_SCALE, MAX_SCALE);
  }

  // 给 compMat 接好 tSSR / ssrEnabled（也可以由 PP 在合成前无条件调用）。
  // 关闭、强度为 0、尚无有效帧或失败时写 null / 0，绝不残留上一帧反射。
  function bind(compMat) {
    var target = compMat || (S.pp && S.pp.compMat);
    if (!target || !target.uniforms) return false;
    var uTex = target.uniforms.tSSR;
    var uOn = target.uniforms.ssrEnabled;
    if (!uTex || !uOn) return false;
    var active = !!(S.ready && !S.failed && S.hasFrame && S.enabled && S.intensity > 0.0001);
    var tex = active ? api.texture : null;
    var on = active ? 1.0 : 0.0;
    if (uTex.value !== tex) uTex.value = tex;
    if (uOn.value !== on) uOn.value = on;
    return true;
  }

  function syncComposite() {
    if (!S.ready) return;
    bind(S.pp && S.pp.compMat);
  }

  function ensureTargetSize() {
    if (!S.ready || !S.pp || !S.pp.sceneRT) return false;
    var sr = S.pp.sceneRT;
    var W = Math.max(2, (sr.width | 0) || (S.pp.W | 0) || S.sceneW || 2);
    var H = Math.max(2, (sr.height | 0) || (S.pp.H | 0) || S.sceneH || 2);
    var scale = getScale();
    var rw = Math.max(2, Math.floor(W * scale));
    var rh = Math.max(2, Math.floor(H * scale));
    if (rw === S.rw && rh === S.rh && W === S.sceneW && H === S.sceneH) return false;

    S.rw = rw;
    S.rh = rh;
    S.sceneW = W;
    S.sceneH = H;
    S.hasFrame = false; // setSize 后旧内容不可再暴露；下一帧 render 成功才恢复
    S.rawRT.setSize(rw, rh);
    S.blurRT.setSize(rw, rh);
    if (S.rawMat) S.rawMat.uniforms.uTexel.value.set(1.0 / W, 1.0 / H);
    if (S.blurMat) S.blurMat.uniforms.uTexel.value.set(1.0 / rw, 1.0 / rh);
    return true;
  }

  function updateUniforms(camera) {
    var u = S.rawMat.uniforms;
    var maxD = clamp(num(api.maxDistance, 24.0), 2.0, 200.0);
    var rayOffset = clamp(num(api.rayOffset, 0.30), 0.0, maxD * 0.5 - 0.05);

    u.uMaxDistance.value = maxD;
    u.uFadeStart.value = clamp(num(api.fadeStart, 14.0), 0.0, maxD * 0.98);
    u.uEdgeWidth.value = clamp(num(api.edgeFade, 0.075), 0.001, 0.25);
    u.uNormalMin.value = clamp(num(api.normalMin, 0.82), -1.0, 0.9999);
    u.uThickness.value = clamp(num(api.thickness, 0.65), 0.01, 5.0);
    u.uThicknessScale.value = clamp(num(api.thicknessScale, 0.055), 0.0, 0.5);
    u.uDistanceFalloff.value = clamp(num(api.distanceFalloff, 0.025), 0.0, 2.0);
    u.uFresnelMin.value = clamp(num(api.fresnelMin, 0.25), 0.0, 1.0);
    u.uRayOffset.value = rayOffset;
    u.uOriginBias.value = clamp(num(api.originBias, 0.035), 0.0, 1.0);
    u.uIntensity.value = S.intensity;

    var tint = api.tint;
    var tr = 1.0, tg = 1.0, tb = 1.0;
    if (tint) {
      tr = tint.r !== undefined ? tint.r : tint[0];
      tg = tint.g !== undefined ? tint.g : tint[1];
      tb = tint.b !== undefined ? tint.b : tint[2];
    }
    u.uTint.value.set(
      clamp(num(tr, 1.0), 0.0, 2.0),
      clamp(num(tg, 1.0), 0.0, 2.0),
      clamp(num(tb, 1.0), 0.0, 2.0)
    );

    u.uNearFar.value.set(num(camera.near, 0.06), num(camera.far, 520.0));
    u.uTexel.value.set(1.0 / S.sceneW, 1.0 / S.sceneH);
    u.uProj.value.copy(camera.projectionMatrix);
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);

    var sr = S.pp.sceneRT;
    u.tColor.value = sr.texture;
    u.tDepth.value = sr.depthTexture;
  }

  function dispose() {
    var oldPP = S.pp;
    S.ready = false;
    try {
      if (S.rawRT) S.rawRT.dispose();
      if (S.blurRT) S.blurRT.dispose();
      if (S.rawMat) S.rawMat.dispose();
      if (S.blurMat) S.blurMat.dispose();
      if (S.quadGeo) S.quadGeo.dispose();
      if (S.quadScene && S.quadMesh) S.quadScene.remove(S.quadMesh);
    } catch (e) { /* dispose 永远不应该把主渲染弄挂 */ }

    if (oldPP && oldPP.compMat && oldPP.compMat.uniforms) {
      try {
        if (oldPP.compMat.uniforms.tSSR) oldPP.compMat.uniforms.tSSR.value = null;
        if (oldPP.compMat.uniforms.ssrEnabled) oldPP.compMat.uniforms.ssrEnabled.value = 0.0;
      } catch (e2) { }
    }

    S.rawRT = null;
    S.blurRT = null;
    S.rawMat = null;
    S.blurMat = null;
    S.quadScene = null;
    S.quadMesh = null;
    S.quadGeo = null;
    S.quadCam = null;
    S.core = null;
    S.pp = null;
    S.renderer = null;
    S.THREE = null;
    S.ready = false;
    S.failed = false;
    S.hasFrame = false;
    S.autoDepth = false;
    S.rw = 0;
    S.rh = 0;
    S.sceneW = 0;
    S.sceneH = 0;
  }

  function init(core, PP) {
    try {
      if (!core || !core.THREE || !core.renderer) {
        console.warn(LOG, 'init(core, PP): core/THREE/renderer 缺失');
        return false;
      }
      if (!PP || !PP.sceneRT || !PP.sceneRT.texture) {
        console.warn(LOG, 'init(core, PP): PP/sceneRT 缺失');
        return false;
      }

      var THREE = core.THREE;
      var renderer = core.renderer;
      var caps = renderer.capabilities || {};
      if (caps.logarithmicDepthBuffer) {
        console.warn(LOG, 'logarithmicDepthBuffer=true：深度无法按普通透视公式线性化，SSR 关闭');
        return false;
      }
      if (caps.isWebGL2 === false) {
        var hasDepthExt = !!(renderer.extensions && renderer.extensions.has && renderer.extensions.has('WEBGL_depth_texture'));
        if (!hasDepthExt) {
          console.warn(LOG, 'WebGL1 且无 WEBGL_depth_texture，SSR 关闭');
          return false;
        }
      }

      if (S.ready && !S.failed && S.renderer === renderer && S.pp === PP) {
        syncComposite();
        return true;
      }
      if (S.ready || S.pp) dispose();

      var sceneRT = PP.sceneRT;
      var W = Math.max(2, (sceneRT.width | 0) || (PP.W | 0) || 2);
      var H = Math.max(2, (sceneRT.height | 0) || (PP.H | 0) || 2);

      // 先记下当前目标；后面每个资源创建后立刻挂到 S 上，失败时 dispose() 能完整回收。
      S.THREE = THREE;
      S.core = core;
      S.pp = PP;
      S.renderer = renderer;

      var depthTexture = sceneRT.depthTexture;
      var ownsDepth = false;
      if (!depthTexture) {
        depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
        depthTexture.format = THREE.DepthFormat;
        depthTexture.minFilter = THREE.NearestFilter;
        depthTexture.magFilter = THREE.NearestFilter;
        depthTexture.generateMipmaps = false;
        depthTexture.name = 'SSR.sceneDepth';
        ownsDepth = true;
      } else if (!depthTexture.isDepthTexture) {
        console.warn(LOG, 'sceneRT.depthTexture 不是 THREE.DepthTexture，SSR 关闭');
        dispose();
        return false;
      } else if (depthTexture.compareFunction) {
        console.warn(LOG, 'depthTexture.compareFunction 非空（shadow sampler），SSR 关闭');
        dispose();
        return false;
      } else {
        // 深度纹理只可 Nearest 采样；若 lead 或其它模块设置过 LinearFilter，这里校正。
        var filterChanged = false;
        if (depthTexture.minFilter !== THREE.NearestFilter) { depthTexture.minFilter = THREE.NearestFilter; filterChanged = true; }
        if (depthTexture.magFilter !== THREE.NearestFilter) { depthTexture.magFilter = THREE.NearestFilter; filterChanged = true; }
        depthTexture.generateMipmaps = false;
        if (filterChanged) depthTexture.needsUpdate = true;
      }

      var scale = getScale();
      var rw = Math.max(2, Math.floor(W * scale));
      var rh = Math.max(2, Math.floor(H * scale));

      var rtOpt = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false
      };

      var rawRT = new THREE.WebGLRenderTarget(rw, rh, rtOpt);
      S.rawRT = rawRT;
      var blurRT = new THREE.WebGLRenderTarget(rw, rh, rtOpt);
      S.blurRT = blurRT;
      rawRT.texture.generateMipmaps = false;
      blurRT.texture.generateMipmaps = false;
      rawRT.texture.minFilter = THREE.LinearFilter;
      rawRT.texture.magFilter = THREE.LinearFilter;
      blurRT.texture.minFilter = THREE.LinearFilter;
      blurRT.texture.magFilter = THREE.LinearFilter;
      rawRT.texture.wrapS = rawRT.texture.wrapT = THREE.ClampToEdgeWrapping;
      blurRT.texture.wrapS = blurRT.texture.wrapT = THREE.ClampToEdgeWrapping;
      rawRT.texture.name = 'SSR.raw';
      blurRT.texture.name = 'SSR.blurred';

      var rawMat = new THREE.ShaderMaterial({
        uniforms: {
          tColor: { value: sceneRT.texture },
          tDepth: { value: depthTexture },
          uProj: { value: new THREE.Matrix4() },
          uInvProj: { value: new THREE.Matrix4() },
          uCamWorld: { value: new THREE.Matrix4() },
          uNearFar: { value: new THREE.Vector2(0.06, 520.0) },
          uTexel: { value: new THREE.Vector2(1.0 / W, 1.0 / H) },
          uMaxDistance: { value: 16.0 },  // v2.2 perf
          uFadeStart: { value: 10.0 },  // v2.2 perf
          uEdgeWidth: { value: 0.075 },
          uNormalMin: { value: 0.82 },
          uThickness: { value: 0.65 },
          uThicknessScale: { value: 0.055 },
          uDistanceFalloff: { value: 0.025 },
          uFresnelMin: { value: 0.25 },
          uRayOffset: { value: 0.30 },
          uOriginBias: { value: 0.035 },
          uIntensity: { value: S.intensity },
          uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) }
        },
        vertexShader: PASS_VS,
        fragmentShader: SSR_FS,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false
      });
      S.rawMat = rawMat;

      var blurMat = new THREE.ShaderMaterial({
        uniforms: {
          tSSR: { value: rawRT.texture },
          uTexel: { value: new THREE.Vector2(1.0 / rw, 1.0 / rh) }
        },
        vertexShader: PASS_VS,
        fragmentShader: BLUR_FS,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false
      });
      S.blurMat = blurMat;

      var quadGeo = new THREE.PlaneGeometry(2, 2);
      S.quadGeo = quadGeo;
      var quadScene = new THREE.Scene();
      S.quadScene = quadScene;
      var quadMesh = new THREE.Mesh(quadGeo, rawMat);
      quadMesh.frustumCulled = false;
      quadScene.add(quadMesh);
      S.quadMesh = quadMesh;
      var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      S.quadCam = quadCam;

      // 所有自有资源都建好后再动 sceneRT：让 Three 用 depthTexture 重建 FBO。
      if (ownsDepth) {
        sceneRT.depthTexture = depthTexture;
        if (typeof sceneRT.dispose === 'function') sceneRT.dispose();
        S.autoDepth = true;
        console.warn(LOG, 'sceneRT 没有 depthTexture：已在 init 中自动挂载并 dispose 旧 FBO；建议在 PP 里显式创建');
      }

      S.rw = rw;
      S.rh = rh;
      S.sceneW = W;
      S.sceneH = H;
      S.failed = false;
      S.hasFrame = false;
      S.ready = true;

      var cu = PP.compMat && PP.compMat.uniforms;
      if (!cu || !cu.tSSR || !cu.ssrEnabled) {
        console.warn(LOG, 'compMat 缺少 tSSR / ssrEnabled uniform：请按文件头修改 compMat 的 uniforms 和 fragmentShader，否则反射不会显示');
      }
      syncComposite();

      console.log(LOG, '已初始化：' + rw + 'x' + rh + '（scene ' + W + 'x' + H + '，' + STEPS + ' 步 + ' + REFINE_STEPS + ' 次二分，WebGL' + (caps.isWebGL2 === false ? '1' : '2') + '）');
      return true;
    } catch (e) {
      console.error(LOG, 'init 失败', e);
      try { dispose(); } catch (e2) { }
      return false;
    }
  }

  // 两种调用签名都支持：
  //   __SSR.render(camera)             （本模块首选，最省事）
  //   __SSR.render(renderer, PP, camera)（与 __SSAO.render 一致，camera 可省略）
  function render(rendererArg, PPArg, cameraArg) {
    if (!S.ready) return false;

    var cam;
    if (cameraArg !== undefined || (rendererArg && typeof rendererArg.setRenderTarget === 'function')) {
      if (rendererArg && rendererArg !== S.renderer) { syncComposite(); return false; }
      if (PPArg && PPArg.sceneRT && S.pp && PPArg.sceneRT !== S.pp.sceneRT) { syncComposite(); return false; }
      cam = cameraArg || (S.core && S.core.camera);
    } else {
      cam = rendererArg || (S.core && S.core.camera);
    }

    if (S.failed || !S.enabled || S.intensity <= 0.0001) {
      syncComposite();
      return false;
    }
    if (!cam || cam.isPerspectiveCamera !== true) {
      S.hasFrame = false;
      syncComposite();
      return false;
    }

    var r = S.renderer;
    var prevTarget = null;
    var changedTarget = false;
    try {
      ensureTargetSize();
      updateUniforms(cam);

      prevTarget = r.getRenderTarget();
      changedTarget = true;

      S.quadMesh.material = S.rawMat;
      r.setRenderTarget(S.rawRT);
      r.render(S.quadScene, S.quadCam);

      if (S.blur) {
        S.blurMat.uniforms.tSSR.value = S.rawRT.texture;
        S.blurMat.uniforms.uTexel.value.set(1.0 / S.rw, 1.0 / S.rh);
        S.quadMesh.material = S.blurMat;
        r.setRenderTarget(S.blurRT);
        r.render(S.quadScene, S.quadCam);
      }

      r.setRenderTarget(prevTarget);
      changedTarget = false;
      S.quadMesh.material = S.rawMat;
      S.hasFrame = true;
      syncComposite();
      return true;
    } catch (e) {
      if (changedTarget) {
        try { r.setRenderTarget(prevTarget); } catch (e2) { }
      }
      S.failed = true;
      S.hasFrame = false;
      console.error(LOG, 'SSR pass 失败，已自动关闭（主画面不受影响）', e);
      try { syncComposite(); } catch (e3) { }
      return false;
    }
  }

  function resize() {
    if (!S.ready) return false;
    try {
      var changed = ensureTargetSize();
      syncComposite();
      return changed;
    } catch (e) {
      console.warn(LOG, 'resize 失败', e);
      return false;
    }
  }

  Object.defineProperty(api, 'enabled', {
    enumerable: true,
    get: function () { return S.enabled; },
    set: function (v) {
      S.enabled = !!v;
      syncComposite();
    }
  });

  Object.defineProperty(api, 'intensity', {
    enumerable: true,
    get: function () { return S.intensity; },
    set: function (v) {
      S.intensity = clamp(num(v, 0.0), 0.0, 4.0);
      syncComposite();
    }
  });

  Object.defineProperty(api, 'blur', {
    enumerable: true,
    get: function () { return S.blur; },
    set: function (v) {
      S.blur = !!v;
      syncComposite();
    }
  });

  Object.defineProperty(api, 'ready', {
    enumerable: true,
    get: function () { return !!(S.ready && !S.failed); }
  });

  Object.defineProperty(api, 'active', {
    enumerable: true,
    get: function () { return !!(S.ready && !S.failed && S.hasFrame && S.enabled && S.intensity > 0.0001); }
  });

  Object.defineProperty(api, 'texture', {
    enumerable: true,
    get: function () {
      if (!S.ready || !S.hasFrame) return null;
      return (S.blur && S.blurRT) ? S.blurRT.texture : (S.rawRT ? S.rawRT.texture : null);
    }
  });

  api.init = init;
  api.render = render;
  api.bind = bind;
  api.resize = resize;
  api.dispose = dispose;

  global.__SSR = api;
})(typeof window !== 'undefined' ? window : this);
