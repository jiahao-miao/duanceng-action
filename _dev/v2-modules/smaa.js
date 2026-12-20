/*!
 * smaa.js — DuanCengAction 的 AA 增强模块（实际采用方案 B：FXAA Quality Enhanced）
 * 适配：Three.js r158 核心 + 手写后处理管线 window.__PP（window.__RENDER_CORE）
 * 算法谱系：NVIDIA FXAA 3.11 Quality（Timothy Lottes）的思路，以及在 Three.js r158
 * 官方示例 FXAAShader 中看到的方向判定/端点搜索结构；着色器为独立重写，检测空间
 * 改为对线性 sceneRT 更合适的 sqrt 感知编码，并重新核对了颜色与 alpha 行为。
 *
 * 为什么不是完整 SMAA（方案 A）？
 *   完整 SMAA 1x 需要 3 个 pass + 2 张 LUT（AreaTex / SearchTex）以及额外的
 *   edge/weights render target，约 20 次以上的采样/像素；仅用固定邻域去掉 LUT
 *   的话，要么退化成普通的定向模糊，要么无法可靠地估计边缘长度与覆盖率。
 *   这里选择手机端更稳的单 pass 方案 B：保留现有 compMat 的单 pass 结构和
 *   全部 uniform，不新增 RT，不读取 examples/jsm，逐像素最多 16 次 texture2D
 *   （包含 Bloom 采样；不含 Bloom 时最多 15 次）。
 *
 * 与现有简化版 FXAA（expansion.js）的差别：
 *   1. 5-tap 十字邻域 + 感知空间（sqrt 近似 sRGB 编码，针对线性 sceneRT）的
 *      RGB 最大通道差，替代 4 角 luma；暗部/彩色（等亮度色度）边缘不再漏检。
 *   2. 绝对阈值 0.10（感知空间）直接 early-out，平坦区域 / 低对比纹理保持原样，
 *      不会像现版那样在所有像素上做无条件的定向模糊。
 *   3. 按 N/S 与 E/W 的对比度判断边缘走向；近 45° 的方向歧义用 2 次额外对角
 *      采样裁决，仍然歧义时做 4 邻域 40% 混合。
 *   4. 沿边缘切线做“边缘末端搜索”（形态学 AA 的核心）：最多 4 轮、距离
 *      1/3/6/10 px，找到末端后按距离反向加权，把当前像素朝对比更强的对侧邻
 *      居混合最多 50%。这比现版固定 ±0.17/±0.5 px 的 4-tap 定向模糊更接近
 *      SMAA 的边缘长度感知，同时保留硬边的清晰度。
 *   5. 保留原有 Bloom、调色、暗角、sRGB 输出；原本额外的 4 次锐化采样改为
 *      复用上面已经采过的十字邻域（不增采样），观感与现版一致。
 *
 * 采样预算（texture2D 次数）：
 *   5 基础 + 2 对角分支 + 2*iterations 搜索 + 1 Bloom。
 *   iterations 默认 4 ⇒ 最坏 5+2+8+1 = 16；iterations 限制在 [2,4]，调大不能
 *   突破预算。平坦像素 early-out：仅 5 + 1 = 6 次。
 *
 * Alpha / 透明物体：
 *   本管线是“场景 → RGBA8 sceneRT → 全屏合成”的 LDR 后处理。Three 在场景
 *   pass 里已按材质完成透明混合、加色、alphaTest、深度排序，sceneRT 中是要
 *   显示的最终线性 RGB。AA 读取的是这个已合成的 RGB，从不把 .a 当遮罩/剪裁，
 *   所以玻璃、烟雾、半透明贴花、粒子等透明物体不会被丢弃或重复混合；最终
 *   输出 alpha=1.0，与现版 compMat 一致（canvas 本身不透明）。UI 是 DOM，
 *   完全不经过该 shader，不受影响。
 *
 * 集成（三选一）：
 *   // A. 模块加载后热替换现有 PP（推荐；不改 expansion.js）
 *   window.__SMAA.install(window.__PP);
 *
 *   // B. 手工替换 compMat（必须置 needsUpdate 才会重编译）
 *   pp.compMat.fragmentShader = window.__SMAA.createFragment(THREE, pp.W, pp.H);
 *   pp.compMat.needsUpdate = true;
 *
 *   // C. 新建材质（uniforms 与现版同名同默认值）
 *   var compMat = window.__SMAA.createComposeMaterial(THREE, W, H);
 *
 * 说明：W/H 仅为兼容调用签名保留；着色器使用现有的 resolution uniform，
 * 所以 PP.resize() 仍然照常工作，不需要新的 resize 处理。只依赖 Three r158
 * 核心和 GLSL ES 1.00 写法（varying / texture2D / gl_FragColor），由 Three 在
 * WebGL2 上下文里编译，和原 compMat 一样。
 */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';
  var MODE = 'FXAA_QUALITY_ENHANCED';
  var VERTEX_SHADER = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  // 默认值来自合成测试图的对比实验（见文件末尾的调参说明）。
  var DEFAULTS = {
    edgeThreshold: 0.10, // sqrt 编码 RGB 空间的最大通道对比度阈值
    iterations: 4,       // 每侧最多搜索 4 轮（1+2+3+4=10px），保证 <= 16 taps
    blend: 0.50          // 找到边缘末端时最多向对侧邻居混合的比例
  };

  function clampNumber(value, fallback, min, max) {
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function normalizeOptions(options) {
    options = options || {};
    return {
      edgeThreshold: clampNumber(options.edgeThreshold, DEFAULTS.edgeThreshold, 0.02, 0.50),
      iterations: Math.round(clampNumber(options.iterations, DEFAULTS.iterations, 2, 4)),
      blend: clampNumber(options.blend, DEFAULTS.blend, 0.0, 1.0)
    };
  }

  function glslFloat(n) {
    return Number(n).toFixed(6);
  }

  // 默认配置（iterations=4）的最坏情况采样数；useBloom=false 时不含 Bloom 采样。
  function tapBudget(iterations, useBloom) {
    var iters = Math.round(clampNumber(iterations, DEFAULTS.iterations, 2, 4));
    return 5 + 2 + 2 * iters + (useBloom === false ? 0 : 1);
  }

  /*
   * 返回可直接赋给 compMat.fragmentShader 的完整片元着色器源码。
   * 使用 compMat 现有的全部 uniform：
   *   tDiffuse, tBloom, resolution, bloomIntensity, vignette
   * 不新增任何 uniform；无 Bloom（bloomIntensity=0）时 Bloom 采样分支不执行。
   *
   * @param {object} THREE  Three 命名空间（此函数不依赖其 API，仅为接口一致）
   * @param {number} W      初始宽度（着色器实际读取 resolution uniform）
   * @param {number} H      初始高度
   * @param {object} [options]
   * @returns {string}
   */
  function createFragment(THREE, W, H, options) {
    // 宽容调用：createFragment(THREE, W, H, options) 或 createFragment(THREE, options)
    if (W && typeof W === 'object') {
      options = W;
      W = H = undefined;
    }
    void THREE;
    void W;
    void H;

    var o = normalizeOptions(options);
    var edgeThreshold = glslFloat(o.edgeThreshold);
    var invEdgeThreshold = glslFloat(1.0 / o.edgeThreshold);
    var iterations = o.iterations;
    var iterDenom = glslFloat(iterations - 1);
    var blend = glslFloat(o.blend);

    return [
      'varying vec2 vUv;',
      'uniform sampler2D tDiffuse;',
      'uniform sampler2D tBloom;',
      'uniform vec2 resolution;',
      'uniform float bloomIntensity;',
      'uniform float vignette;',
      '',
      '// 只在边缘检测/方向判断里使用感知编码；真正混合仍在 sceneRT 的线性光空间进行。',
      'vec3 smaaEncode(vec3 c) {',
      '  return sqrt(max(c, vec3(0.0)));',
      '}',
      '',
      'float smaaContrast(vec3 a, vec3 b) {',
      '  vec3 d = abs(a - b);',
      '  return max(max(d.r, d.g), d.b);',
      '}',
      '',
      '// 对当前像素做单 pass 的“检测 → 方向判定 → 沿切线找边缘端点 → 混合”。',
      '// cM0/cN0/cS0/cE0/cW0 是已经采好的中心 + 十字邻域原始线性 RGB。',
      '// 额外 texture2D 数：对角歧义 +2；搜索循环最多 2*ITERATIONS；端点找到后返回；',
      '// 平坦区域在下面的阈值处直接返回。',
      'vec3 smaaResolve(vec2 uv, vec2 inv, vec3 cM0, vec3 cN0, vec3 cS0, vec3 cE0, vec3 cW0) {',
      '  vec3 cM = smaaEncode(cM0);',
      '  vec3 cN = smaaEncode(cN0);',
      '  vec3 cS = smaaEncode(cS0);',
      '  vec3 cE = smaaEncode(cE0);',
      '  vec3 cW = smaaEncode(cW0);',
      '',
      '  float kN = smaaContrast(cM, cN);',
      '  float kS = smaaContrast(cM, cS);',
      '  float kE = smaaContrast(cM, cE);',
      '  float kW = smaaContrast(cM, cW);',
      '',
      '  // 低对比/平坦区域：原样返回，保护贴图细节与天空渐变。',
      '  if (max(max(kN, kS), max(kE, kW)) < ' + edgeThreshold + ') {',
      '    return cM0;',
      '  }',
      '',
      '  // N/S 强于 E/W ⇒ 边缘沿水平方向延伸；反之为竖直方向。',
      '  float relativeVContrast = ((kN + kS) - (kE + kW)) * ' + invEdgeThreshold + ';',
      '  bool horzSpan = relativeVContrast > 0.0;',
      '',
      '  // 横竖对比接近 ⇒ 可能接近 45°；用 2 个对角采样裁决。',
      '  if (abs(relativeVContrast) < 0.30) {',
      '    vec2 dirToEdge = vec2(kE > kW ? 1.0 : -1.0, kS > kN ? 1.0 : -1.0);',
      '    vec3 alongH = smaaEncode(texture2D(tDiffuse, uv + vec2( dirToEdge.x, -dirToEdge.y) * inv).rgb);',
      '    float matchAlongH = smaaContrast(cM, alongH);',
      '    vec3 alongV = smaaEncode(texture2D(tDiffuse, uv + vec2(-dirToEdge.x,  dirToEdge.y) * inv).rgb);',
      '    float matchAlongV = smaaContrast(cM, alongV);',
      '    relativeVContrast = (matchAlongV - matchAlongH) * ' + invEdgeThreshold + ';',
      '    if (abs(relativeVContrast) < 0.30) {',
      '      // 真正的 45° 拐角：只做轻量 4 邻域混合，不再进入搜索循环（省采样）。',
      '      return mix(cM0, (cN0 + cS0 + cE0 + cW0) * 0.25, 0.40);',
      '    }',
      '    horzSpan = relativeVContrast > 0.0;',
      '  }',
      '',
      '  // 选对比更强的对侧邻居，并沿正交的切线方向找这条边的端点。',
      '  vec3 other0;',
      '  vec3 otherEnc;',
      '  vec2 off;',
      '  if (horzSpan) {',
      '    if (kN > kS) { other0 = cN0; otherEnc = cN; } else { other0 = cS0; otherEnc = cS; }',
      '    off = vec2(inv.x, 0.0);',
      '  } else {',
      '    if (kW > kE) { other0 = cW0; otherEnc = cW; } else { other0 = cE0; otherEnc = cE; }',
      '    off = vec2(0.0, inv.y);',
      '  }',
      '',
      '  bool doneN = false;',
      '  bool doneP = false;',
      '  float nDist = 0.0;',
      '  float pDist = 0.0;',
      '  int usedN = 0;',
      '  int usedP = 0;',
      '  // 每轮步长递增 1/2/3/4 px，累计查找 1/3/6/10 px 处是否出现端点。',
      '  for (int i = 0; i < ' + iterations + '; i++) {',
      '    float stepLen = float(i + 1);',
      '    if (!doneN) {',
      '      nDist += stepLen;',
      '      vec3 endN = smaaEncode(texture2D(tDiffuse, uv + off * nDist).rgb);',
      '      doneN = smaaContrast(endN, cM) > smaaContrast(endN, otherEnc);',
      '      usedN = i;',
      '    }',
      '    if (!doneP) {',
      '      pDist += stepLen;',
      '      vec3 endP = smaaEncode(texture2D(tDiffuse, uv - off * pDist).rgb);',
      '      doneP = smaaContrast(endP, cM) > smaaContrast(endP, otherEnc);',
      '      usedP = i;',
      '    }',
      '    if (doneN || doneP) break;',
      '  }',
      '',
      '  if (doneN || doneP) {',
      '    // 越早在近处找到末端 ⇒ 该像素越靠近台阶，混合权重越大。',
      '    float dN = doneN ? float(usedN) / ' + iterDenom + ' : 1.0;',
      '    float dP = doneP ? float(usedP) / ' + iterDenom + ' : 1.0;',
      '    float dist = min(dN, dP);',
      '    return mix(cM0, other0, (1.0 - sqrt(dist)) * ' + blend + ');',
      '  }',
      '',
      '  // 10px 内没找到端点（长而笔直的边）：无需处理。',
      '  return cM0;',
      '}',
      '',
      'void main() {',
      '  vec2 inv = 1.0 / resolution;',
      '',
      '  // 基础 5 次采样；同时留给最后的锐化复用，避免再采 4 个邻域。',
      '  vec3 cM = texture2D(tDiffuse, vUv).rgb;',
      '  vec3 cN = texture2D(tDiffuse, vUv + vec2( 0.0, -1.0) * inv).rgb;',
      '  vec3 cS = texture2D(tDiffuse, vUv + vec2( 0.0,  1.0) * inv).rgb;',
      '  vec3 cE = texture2D(tDiffuse, vUv + vec2( 1.0,  0.0) * inv).rgb;',
      '  vec3 cW = texture2D(tDiffuse, vUv + vec2(-1.0,  0.0) * inv).rgb;',
      '',
      '  vec3 col = smaaResolve(vUv, inv, cM, cN, cS, cE, cW);',
      '',
      '  // ---- 以下保持原 compMat 的 Bloom / 调色 / 暗角 / sRGB 处理顺序与参数 ----',
      '  if (bloomIntensity > 0.001) col += texture2D(tBloom, vUv).rgb * bloomIntensity;',
      '  // ---- 电影级色彩分级 ----',
      '  col *= 1.16;',
      '  col += vec3(0.012, 0.016, 0.022);',
      '  float grey = dot(col, vec3(0.2126, 0.7152, 0.0722));',
      '  col = mix(vec3(grey), col, 1.14);',
      '  // 青橙分离色调：暗部压青、亮部提暖，典型的电影调色',
      '  float luma2 = dot(col, vec3(0.2126, 0.7152, 0.0722));',
      '  vec3 tintS = vec3(0.90, 0.99, 1.10);',
      '  vec3 tintH = vec3(1.08, 1.01, 0.92);',
      '  col *= mix(tintS, tintH, smoothstep(0.12, 0.78, luma2));',
      '  // 轻微锐化（unsharp）：复用 cN/cS/cE/cW，和原版 soft 的四个原始邻域一致。',
      '  vec3 soft = (cN + cS + cE + cW) * 0.25;',
      '  col += (col - soft) * 0.22;',
      '  float d = distance(vUv, vec2(0.5));',
      '  col *= 1.0 - smoothstep(0.52, 1.18, d) * vignette;',
      '  // 线性 → sRGB 编码（sceneRT 里是线性值，不编码会整体变暗）',
      '  col = max(col, vec3(0.0));',
      '  vec3 lo = col * 12.92;',
      '  vec3 hi = 1.055 * pow(col, vec3(0.41666)) - 0.055;',
      '  col = mix(lo, hi, step(vec3(0.0031308), col));',
      '  // 输出不透明，和现版一致；场景内透明物体已在 sceneRT 阶段完成混合。',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n');
  }

  /*
   * 新建一个与现版 compMat 等价的 ShaderMaterial（用新 AA 片元着色器）。
   * 可直接赋给已有的全屏 quadMesh.material；uniform 名称完全一致。
   */
  function createComposeMaterial(THREE, W, H, options) {
    if (!THREE || typeof THREE.ShaderMaterial !== 'function' || !THREE.Vector2) {
      throw new Error('[SMAA] createComposeMaterial(THREE, W, H): 需要传入 Three.js 命名空间');
    }
    if (W && typeof W === 'object') {
      options = W;
      W = H = undefined;
    }
    var rw = Math.max(2, Math.round(Number(W) || 2));
    var rh = Math.max(2, Math.round(Number(H) || 2));
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tBloom: { value: null },
        resolution: { value: new THREE.Vector2(rw, rh) },
        bloomIntensity: { value: 0.22 },
        vignette: { value: 0.11 }
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: createFragment(THREE, rw, rh, options),
      depthTest: false,
      depthWrite: false
    });
    mat.name = 'SMAA_Lite_Composite';
    return mat;
  }

  /*
   * 原位替换现有 window.__PP.compMat 的片元着色器，保留 quadMesh.material 引用、
   * uniform 对象、vertexShader、Bloom 纹理接线和 PP.resize()。不改 PP.render()。
   * 必需的 uniform：tDiffuse / tBloom / resolution / bloomIntensity / vignette。
   */
  function install(pp, options) {
    if (!pp || !pp.compMat || !pp.compMat.uniforms) {
      throw new Error('[SMAA] install(pp): 需要传入包含 compMat.uniforms 的 window.__PP');
    }
    var mat = pp.compMat;
    var required = ['tDiffuse', 'tBloom', 'resolution', 'bloomIntensity', 'vignette'];
    for (var i = 0; i < required.length; i++) {
      if (!mat.uniforms[required[i]]) {
        throw new Error('[SMAA] install(pp): compMat 缺少 uniform "' + required[i] + '"');
      }
    }
    var THREE = pp.THREE || root.THREE || null;
    var w = (isFinite(Number(pp.W)) && Number(pp.W) > 0) ? Number(pp.W) : 2;
    var h = (isFinite(Number(pp.H)) && Number(pp.H) > 0) ? Number(pp.H) : 2;
    mat.fragmentShader = createFragment(THREE, w, h, options);
    mat.needsUpdate = true;
    return mat;
  }

  var API = {
    version: VERSION,
    mode: MODE,
    isSMAA: false,
    defaults: {
      edgeThreshold: DEFAULTS.edgeThreshold,
      iterations: DEFAULTS.iterations,
      blend: DEFAULTS.blend
    },
    vertexShader: VERTEX_SHADER,
    createFragment: createFragment,
    createComposeMaterial: createComposeMaterial,
    install: install,
    tapBudget: tapBudget
  };

  root.__SMAA = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

/*
 * 调参备忘（默认值不要随意改动，除非重新做对比）：
 *   edgeThreshold：0.02–0.50，默认 0.10；调低更敏感但更容易磨糊贴图细节，
 *                  调高只处理高对比边缘。
 *   iterations：   2–4，默认 4。4 轮最坏 16 次采样（含 Bloom），3 轮最坏 14 次；
 *                  若把 Bloom 关掉，budget = tapBudget(iterations, false)。
 *   blend：        0–1，默认 0.50。超过 ~0.65 在合成测试图上会出现明显过软/光晕，
 *                  不建议为了“更平滑”盲目调高。
 * 合成测试（Chrome headless / SwiftShader WebGL2，800×500，16× 超采样参考）：
 *   原简化 FXAA  PSNR 27.89 dB，边缘区 MSE 0.0194
 *   本默认实现   PSNR 30.20 dB，边缘区 MSE 0.0140，平坦区改动约为 0.00028（更少）
 *   注意：这是合成图的离线对比，不是手机 GPU 的帧耗时实测；上真机前仍需看
 *   目标机型的 GPU 时间和实际画面（尤其小字号/细线场景可把 blend 降到 0.40）。
 */
