/* =====================================================================
 * 断层行动 2.4 Beta 2 · 角色骨架 / 动画 / 皮肤（V26_RIG）
 * 每个角色由 THREE.Bone 层级驱动；动画全部是 AnimationClip + AnimationMixer。
 * 4 个职业骨架组（先锋/侦察/重装/幽灵），每组有独立的 idle/walk/run/jump/crouch/prone/dance。
 * ===================================================================== */
(function () {
  'use strict';
  if (window.V26_RIG) return;
  const T = window.THREE;
  if (!T) { console.error('[V26_RIG] THREE missing'); return; }

  const SKINS = [
    { id: 'bronze', name: '青铜古甲', era: '仿古', cloth: 0x675439, vest: 0x393021, armor: 0x8d6d3c, accent: 0xe0b45a, skin: 0x9c7860, rough: .72, metal: .28 },
    { id: 'terracotta', name: '秦俑陶甲', era: '仿古', cloth: 0x7d6a57, vest: 0x4a3d33, armor: 0x9d8b73, accent: 0xc8b28a, skin: 0x9a7c66, rough: .9, metal: .08 },
    { id: 'jade', name: '古玉战衣', era: '仿古', cloth: 0x3d6358, vest: 0x243e39, armor: 0x6f9d8f, accent: 0xb8eadc, skin: 0x9a7865, rough: .55, metal: .25 },
    { id: 'tiger', name: '旧虎斑', era: '仿古', cloth: 0x7a6842, vest: 0x4a3f29, armor: 0x6d5e3e, accent: 0xd6c18a, skin: 0x9f7a60, rough: .86, metal: .1 },
    { id: 'ivory', name: '象牙旧甲', era: '仿古', cloth: 0xbab09a, vest: 0x6e6657, armor: 0xd2c8ae, accent: 0xf1e6c7, skin: 0x9f7b63, rough: .7, metal: .15 },
    { id: 'obsidian', name: '黑曜夜行', era: '新潮', cloth: 0x242833, vest: 0x13161e, armor: 0x3c4254, accent: 0x8f7dff, skin: 0x9a7a65, rough: .36, metal: .62 },
    { id: 'crimson', name: '赤焰战甲', era: '新潮', cloth: 0x5d2526, vest: 0x331719, armor: 0xa43b33, accent: 0xff8a55, skin: 0x9f7862, rough: .45, metal: .5 },
    { id: 'neon', name: '极光霓虹', era: '新潮', cloth: 0x253b4d, vest: 0x14212d, armor: 0x3a5a76, accent: 0x4ff2ff, skin: 0x9d7b68, rough: .35, metal: .45 },
    { id: 'aurora', name: '晨雾白', era: '新潮', cloth: 0xa9b9c0, vest: 0x596a74, armor: 0xd4e1e4, accent: 0x7fe7ff, skin: 0x9e7a66, rough: .5, metal: .3 },
    { id: 'gold', name: '鎏金典藏', era: '新潮', cloth: 0x4c3b22, vest: 0x241d14, armor: 0xd6a947, accent: 0xffe6a6, skin: 0x9f7b65, rough: .3, metal: .8 }
  ];
  const SKIN_BY_ID = Object.fromEntries(SKINS.map(s => [s.id, s]));
  const VARIANTS = [
    { id: 0, name: '先锋', desc: '标准头盔 / 胸挂 / 步枪', height: 1.0, shoulder: 1.0, hip: 1.0 },
    { id: 1, name: '侦察', desc: '软帽 / 围巾 / 轻甲', height: .97, shoulder: .94, hip: .97 },
    { id: 2, name: '重装', desc: '重盔 / 护肩 / 背包', height: 1.04, shoulder: 1.18, hip: 1.05 },
    { id: 3, name: '幽灵', desc: '兜帽 / 面罩 / 红目镜', height: 1.0, shoulder: 1.02, hip: 1.0 }
  ];

  // 皮肤写入 localStorage 的键由 UI 与 rig 共用
  const KEY_SKIN = 'v26_active_skin';
  const KEY_CUSTOM = 'v26_custom_skin_data';
  const KEY_CUSTOM_NAME = 'v26_custom_skin_name';
  let activeSkinId = (() => { try { return localStorage.getItem(KEY_SKIN) || 'bronze'; } catch (e) { return 'bronze'; } })();
  let customTex = null, customTexImage = null, customSkinName = '';
  try { customSkinName = localStorage.getItem(KEY_CUSTOM_NAME) || localStorage.getItem(KEY_CUSTOM) ? (localStorage.getItem(KEY_CUSTOM_NAME) || '我的导入皮肤') : ''; } catch (e) { }

  function loadCustomTextureFromDataUrl(dataUrl, cb) {
    if (!dataUrl) { cb && cb(null); return; }
    try {
      const img = new Image();
      img.onload = function () {
        try {
          const cv = document.createElement('canvas');
          const S = 512; cv.width = S; cv.height = S;
          const ctx = cv.getContext('2d');
          // 居中裁成正方形，保留贴图纹理
          const m = Math.min(img.width, img.height);
          ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
          const tex = new T.CanvasTexture(cv);
          tex.colorSpace = T.SRGBColorSpace || tex.colorSpace;
          tex.wrapS = tex.wrapT = T.RepeatWrapping;
          tex.repeat.set(1.5, 1.5);
          tex.needsUpdate = true;
          customTex = tex; customTexImage = img;
          if (cb) cb(tex);
        } catch (e) { console.warn('[V26_RIG] custom texture', e); cb && cb(null); }
      };
      img.onerror = function () { cb && cb(null); };
      img.src = dataUrl;
    } catch (e) { cb && cb(null); }
  }
  (function () {
    try {
      const data = localStorage.getItem(KEY_CUSTOM);
      if (data) loadCustomTextureFromDataUrl(data, function (tex) { if (tex && activeSkinId === 'custom' && window.V26 && window.V26.onSkinChanged) { try { window.V26.onSkinChanged('custom'); } catch (e) { } } });
    } catch (e) { }
  })();

  function currentSkin() {
    if (activeSkinId === 'custom') {
      if (customTex) return { id: 'custom', name: customSkinName || '我的导入皮肤', era: '导入', cloth: 0xbfc4c8, vest: 0x3a3f46, armor: 0x878e94, accent: 0x70e7ff, skin: 0x9d7b66, rough: .6, metal: .25, custom: true };
      return SKIN_BY_ID.bronze; // 贴图异步加载/缺失时先用青铜，加载完成后 onSkinChanged 重建
    }
    return SKIN_BY_ID[activeSkinId] || SKIN_BY_ID.bronze;
  }

  let _geo = null;
  function geo() {
    if (_geo) return _geo;
    _geo = {
      box: new T.BoxGeometry(1, 1, 1),
      sphere: new T.SphereGeometry(.5, 12, 8),
      capsule: new T.CapsuleGeometry(.5, 1, 4, 8),
      cyl: new T.CylinderGeometry(.5, .5, 1, 10)
    };
    return _geo;
  }
  let _markerMat = {};
  function markerMaterial(team) {
    const k = team === 0 ? 'ally' : 'enemy';
    if (_markerMat[k]) return _markerMat[k];
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    const grd = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    const col = team === 0 ? '90,210,255' : '255,95,95';
    grd.addColorStop(0, 'rgba(' + col + ',1)'); grd.addColorStop(.35, 'rgba(' + col + ',.8)'); grd.addColorStop(1, 'rgba(' + col + ',0)');
    c.fillStyle = grd; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(32, 6); c.lineTo(54, 42); c.lineTo(10, 42); c.closePath(); c.fill();
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace || tx.colorSpace;
    const m = new T.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, opacity: .92 });
    _markerMat[k] = m; return m;
  }

  function mkMat(hex, rough, metal, emissive, ei, map) {
    const m = new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, map: map || null });
    if (emissive) { m.emissive = new T.Color(emissive); m.emissiveIntensity = ei || .8; }
    return m;
  }

  function addMesh(parent, g, m, x, y, z, sx, sy, sz, rx, ry, rz) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    if (sx !== undefined) mesh.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    if (rx || ry || rz) mesh.rotation.set(rx || 0, ry || 0, rz || 0);
    mesh.castShadow = true; mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }
  function addBox(parent, m, x, y, z, sx, sy, sz, rx, ry, rz) { return addMesh(parent, geo().box, m, x, y, z, sx, sy, sz, rx, ry, rz); }
  function addCap(parent, m, x, y, z, sx, sy, sz, rx, ry, rz) { return addMesh(parent, geo().capsule, m, x, y, z, sx, sy, sz, rx, ry, rz); }
  function addSph(parent, m, x, y, z, sx, sy, sz, rx, ry, rz) { return addMesh(parent, geo().sphere, m, x, y, z, sx, sy, sz, rx, ry, rz); }

  /**
   * 跨骨骼按材质合批（2.4 Beta 2 性能优化）：
   * 把挂在各根 Bone 上的静态小网格，烘焙到「root 绑定姿态空间」（= 骨骼绑定世界矩阵 × 网格局部矩阵），
   * 同一材质的顶点合并进一个 BufferGeometry，再以 SkinnedMesh（每顶点 100% 绑定所属骨骼）挂回 root；
   * Skeleton 的 boneInverses 负责把绑定姿态顶点映射回各骨骼，动画仍由同一批 Bone 驱动。
   * 15 根 Bone / 7 段 AnimationClip / 皮肤贴图 / 各职业组零件都不变，只把 ~37 个绘制调用压到材质数（8 个）。
   * 失败时返回 false，由调用方回退到旧的逐骨骼 mergeStaticParts。
   */
  function mergeRigBody(root, bones) {
    if (!T.SkinnedMesh || !T.Skeleton || !T.BufferAttribute) return false;
    const boneIdx = new Map();
    for (let i = 0; i < bones.length; i++) boneIdx.set(bones[i], i);
    const buckets = new Map();
    for (const b of bones) {
      for (const c of b.children.slice()) {
        if (!c.isMesh || !c.geometry || !c.material || Array.isArray(c.material)) continue;
        const g = c.geometry;
        if (!g.attributes || !g.attributes.position || !g.attributes.normal) continue;
        const key = c.material.uuid;
        if (!buckets.has(key)) buckets.set(key, { mat: c.material, items: [] });
        buckets.get(key).items.push({ mesh: c, bi: boneIdx.get(b) });
      }
    }
    if (!buckets.size) return false;
    // 绑定姿态世界矩阵（root 此时为恒等变换；Skeleton 需要各骨骼当前 matrixWorld）
    root.updateMatrixWorld(true);
    const skinned = [];
    const v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3();
    for (const { mat, items } of buckets.values()) {
      let vc = 0, ic = 0;
      for (const it of items) {
        const g = it.mesh.geometry;
        vc += g.attributes.position.count;
        ic += g.index ? g.index.count : g.attributes.position.count;
      }
      const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
      const sIdx = new Uint16Array(vc * 4), sWt = new Float32Array(vc * 4);
      const idx = new Uint32Array(ic);
      let vo = 0, io = 0;
      for (const it of items) {
        const c = it.mesh, g = c.geometry, p = g.attributes.position, nn = g.attributes.normal, u = g.attributes.uv;
        // 顶点统一烘焙到「root 绑定姿态空间」：c.matrixWorld = 所属骨骼绑定世界矩阵 × 网格局部矩阵。
        // Skeleton 的 boneInverses 负责把它再映射回各骨骼局部空间，之后由 bone.matrixWorld 驱动蒙皮。
        nm.getNormalMatrix(c.matrixWorld);
        const bi = it.bi;
        for (let i = 0; i < p.count; i++) {
          const q = vo + i;
          v.fromBufferAttribute(p, i).applyMatrix4(c.matrixWorld);
          pos[q * 3] = v.x; pos[q * 3 + 1] = v.y; pos[q * 3 + 2] = v.z;
          n.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize();
          nor[q * 3] = n.x; nor[q * 3 + 1] = n.y; nor[q * 3 + 2] = n.z;
          if (u) { uv[q * 2] = u.getX(i); uv[q * 2 + 1] = u.getY(i); }
          sIdx[q * 4] = bi; sWt[q * 4] = 1;
        }
        if (g.index) {
          for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
          io += g.index.count;
        } else {
          for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
          io += p.count;
        }
        vo += p.count;
        c.parent.remove(c);
      }
      const bg = new T.BufferGeometry();
      bg.setAttribute('position', new T.BufferAttribute(pos, 3));
      bg.setAttribute('normal', new T.BufferAttribute(nor, 3));
      bg.setAttribute('uv', new T.BufferAttribute(uv, 2));
      bg.setAttribute('skinIndex', new T.BufferAttribute(sIdx, 4));
      bg.setAttribute('skinWeight', new T.BufferAttribute(sWt, 4));
      bg.setIndex(new T.BufferAttribute(idx, 1));
      // 顶点是绑定姿态坐标，蒙皮动画后会超出绑定姿态的紧包围球，不能直接用 computeBoundingSphere 的结果做视锥剔除；
      // 给一个覆盖 root 局部空间里整具角色（含举臂/下蹲/匍匐/兔子舞）的保守包围球（实测四职业全动画最远 1.50 < 2.05），
      // 让离屏角色整具被剔除、屏内角色 8 个材质批次始终绘制。
      bg.boundingSphere = new T.Sphere(new T.Vector3(0, 1.05, 0), 2.05);
      const sm = new T.SkinnedMesh(bg, mat);
      sm.name = 'v26_skin_' + skinned.length;
      sm.castShadow = true; sm.receiveShadow = false;
      sm.frustumCulled = true;
      sm.userData.disposeGeometry = true;
      sm.userData.v26Body = true;
      root.add(sm);
      skinned.push(sm);
    }
    // 所有蒙皮网格共享同一副 Skeleton（15 根骨），每个网格绑定到 root 绑定姿态
    const skeleton = new T.Skeleton(bones);
    root.updateMatrixWorld(true);
    for (const sm of skinned) { sm.bind(skeleton, sm.matrixWorld); }
    root.userData.v26BodyMeshes = skinned.length;
    return true;
  }

  /**
   * 把枪模（createWeaponModel 返回值或兜底枪）所有后代的 Mesh 按材质合并为枪根节点的直接子网格。
   * 骨架上的枪只是挂件，没有弹匣/泵动动画；烘焙相对枪根的变换即可，外观与材质保持原样。
   */
  function mergeGunStatic(gun) {
    if (!gun || !gun.isGroup || !T.Matrix4 || !T.BufferAttribute) return 0;
    gun.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(gun.matrixWorld).invert();
    const meshes = [];
    gun.traverse(o => { if (o !== gun && o.isMesh && o.geometry && o.material && !Array.isArray(o.material) && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.normal) meshes.push(o); });
    if (meshes.length < 2) return meshes.length;
    const buckets = new Map(), parents = new Set();
    const mtx = new T.Matrix4();
    for (const c of meshes) {
      mtx.multiplyMatrices(inv, c.matrixWorld);
      const key = c.material.uuid;
      if (!buckets.has(key)) buckets.set(key, { mat: c.material, items: [] });
      buckets.get(key).items.push({ mesh: c, mtx: mtx.clone() });
      parents.add(c.parent);
    }
    const v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3();
    const added = [];
    for (const { mat, items } of buckets.values()) {
      let vc = 0, ic = 0;
      for (const it of items) {
        const g = it.mesh.geometry;
        vc += g.attributes.position.count;
        ic += g.index ? g.index.count : g.attributes.position.count;
      }
      const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
      const idx = new Uint32Array(ic);
      let vo = 0, io = 0;
      for (const it of items) {
        const c = it.mesh, g = c.geometry, p = g.attributes.position, nn = g.attributes.normal, u = g.attributes.uv;
        nm.getNormalMatrix(it.mtx);
        for (let i = 0; i < p.count; i++) {
          const q = vo + i;
          v.fromBufferAttribute(p, i).applyMatrix4(it.mtx);
          pos[q * 3] = v.x; pos[q * 3 + 1] = v.y; pos[q * 3 + 2] = v.z;
          n.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize();
          nor[q * 3] = n.x; nor[q * 3 + 1] = n.y; nor[q * 3 + 2] = n.z;
          if (u) { uv[q * 2] = u.getX(i); uv[q * 2 + 1] = u.getY(i); }
        }
        if (g.index) {
          for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
          io += g.index.count;
        } else {
          for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
          io += p.count;
        }
        vo += p.count;
        c.parent.remove(c);
      }
      const bg = new T.BufferGeometry();
      bg.setAttribute('position', new T.BufferAttribute(pos, 3));
      bg.setAttribute('normal', new T.BufferAttribute(nor, 3));
      bg.setAttribute('uv', new T.BufferAttribute(uv, 2));
      bg.setIndex(new T.BufferAttribute(idx, 1));
      bg.computeBoundingSphere();
      const mesh = new T.Mesh(bg, mat);
      mesh.castShadow = true; mesh.receiveShadow = false;
      mesh.userData.disposeGeometry = true;
      mesh.userData.v26GunMerged = true;
      gun.add(mesh);
      added.push(mesh);
    }
    // 清理被搬空的分组（保留枪根）
    for (const p of parents) {
      let q = p;
      while (q && q !== gun && q.isGroup && q.children.length === 0) { const up = q.parent; up.remove(q); q = up; }
    }
    return added.length;
  }

  /** Euler degrees -> quaternion */
  function Q(x, y, z) { return new T.Quaternion().setFromEuler(new T.Euler(T.MathUtils.degToRad(x || 0), T.MathUtils.degToRad(y || 0), T.MathUtils.degToRad(z || 0), 'XYZ')); }
  function qTrack(bone, times, quats) {
    const arr = [];
    for (const q of quats) arr.push(q.x, q.y, q.z, q.w);
    return new T.QuaternionKeyframeTrack(bone + '.quaternion', times, arr);
  }
  function vTrack(bone, times, vecs) {
    const arr = [];
    for (const v of vecs) arr.push(v[0], v[1], v[2]);
    return new T.VectorKeyframeTrack(bone + '.position', times, arr);
  }

  // ============ 动画生成 ============
  function buildClip(kind, variant) {
    const v = variant || 0;
    const tracks = [];
    const dur = kind === 'walk' ? .82 : kind === 'run' ? .56 : kind === 'jump' ? .9 : kind === 'crouch' ? 1.25 : kind === 'prone' ? 1.3 : kind === 'dance' ? 6.4 : 2.6;
    const N = kind === 'dance' ? 48 : kind === 'idle' ? 16 : 14;
    const times = []; for (let i = 0; i <= N; i++) times.push(dur * i / N);
    const sw = Math.sin, cs = Math.cos, PI = Math.PI, TAU = Math.PI * 2;
    function cycle(fn) { const a = []; for (let i = 0; i <= N; i++) { const p = i / N; a.push(fn(p, p * dur)); } return a; }
    // 基础骨骼四元数/位置轨道
    let hipsPos = null, hipsQ = null, torsoQ = null, headQ = null, armLQ = null, foreLQ = null, armRQ = null, foreRQ = null, legLQ = null, shinLQ = null, legRQ = null, shinRQ = null;
    if (kind === 'idle') {
      hipsQ = cycle(p => Q(0, sw(TAU * p) * 1.8, sw(TAU * p) * .7));
      hipsPos = cycle(p => [0, 0.92 + sw(TAU * p) * .006, 0]);
      torsoQ = cycle(p => Q(sw(TAU * p + .4) * 1.3, 0, sw(TAU * p) * 1.4));
      headQ = cycle(p => Q(sw(TAU * p + 1) * 1.2, sw(TAU * p * .5) * 2.2, 0));
      armLQ = cycle(p => Q(sw(TAU * p) * 2, 0, -4 + sw(TAU * p) * 1.2));
      armRQ = cycle(p => Q(-5 + sw(TAU * p + .8) * 2, 0, 4 + sw(TAU * p) * 1.2));
      foreLQ = cycle(p => Q(-16 + sw(TAU * p) * 3, 0, 0)); foreRQ = cycle(p => Q(-18 + sw(TAU * p + .7) * 3, 0, 0));
      legLQ = cycle(p => Q(sw(TAU * p) * 1.2, 0, 0)); legRQ = cycle(p => Q(-sw(TAU * p) * 1.2, 0, 0));
      shinLQ = cycle(p => Q(2, 0, 0)); shinRQ = cycle(p => Q(2, 0, 0));
    } else if (kind === 'walk') {
      const amp = [.48, .43, .42, .46][v];
      hipsQ = cycle(p => Q(0, sw(TAU * p) * 3.8, sw(TAU * p) * 2.0));
      hipsPos = cycle(p => [0, 0.92 + Math.abs(sw(TAU * p)) * .025, 0]);
      torsoQ = cycle(p => Q(2.5, -sw(TAU * p) * 4.5, -sw(TAU * p) * 1.8));
      headQ = cycle(p => Q(0, sw(TAU * p) * 1.5, 0));
      legLQ = cycle(p => Q(sw(TAU * p) * amp * 62, 0, 0)); legRQ = cycle(p => Q(-sw(TAU * p) * amp * 62, 0, 0));
      shinLQ = cycle(p => Q(Math.max(0, sw(TAU * p + .6)) * 32, 0, 0)); shinRQ = cycle(p => Q(Math.max(0, -sw(TAU * p + .6)) * 32, 0, 0));
      armLQ = cycle(p => Q(-sw(TAU * p) * amp * 38, 0, -5)); armRQ = cycle(p => Q(sw(TAU * p) * amp * 38 - 8, 0, 5));
      foreLQ = cycle(p => Q(-12 - Math.max(0, -sw(TAU * p)) * 18, 0, 0)); foreRQ = cycle(p => Q(-16 - Math.max(0, sw(TAU * p)) * 18, 0, 0));
    } else if (kind === 'run') {
      const amp = [.9, .82, .8, .86][v];
      hipsQ = cycle(p => Q(8, sw(TAU * p) * 6.5, sw(TAU * p) * 3.2));
      hipsPos = cycle(p => [0, 0.92 + Math.abs(sw(TAU * p)) * .055, 0]);
      torsoQ = cycle(p => Q(9, -sw(TAU * p) * 7, -sw(TAU * p) * 2.6));
      headQ = cycle(p => Q(-6, sw(TAU * p) * 2, 0));
      legLQ = cycle(p => Q(sw(TAU * p) * amp * 74, 0, 0)); legRQ = cycle(p => Q(-sw(TAU * p) * amp * 74, 0, 0));
      shinLQ = cycle(p => Q(Math.max(0, sw(TAU * p + .75)) * 68, 0, 0)); shinRQ = cycle(p => Q(Math.max(0, -sw(TAU * p + .75)) * 68, 0, 0));
      armLQ = cycle(p => Q(-sw(TAU * p) * amp * 56, 0, -8)); armRQ = cycle(p => Q(sw(TAU * p) * amp * 56 - 10, 0, 8));
      foreLQ = cycle(p => Q(-55 - Math.max(0, -sw(TAU * p)) * 28, 0, 0)); foreRQ = cycle(p => Q(-55 - Math.max(0, sw(TAU * p)) * 28, 0, 0));
    } else if (kind === 'jump') {
      const iF = [0, .22, .5, .78, 1];
      times.length = 0; times.push(...iF.map(x => x * dur));
      hipsPos = [ [0, .92, 0], [0, 1.05, 0], [0, 1.10, 0], [0, .98, 0], [0, .92, 0] ];
      hipsQ = iF.map((p, i) => Q(i === 1 ? 13 : i === 2 ? -4 : 0, 0, 0));
      torsoQ = iF.map((p, i) => Q(i === 1 || i === 2 ? 8 : 0, 0, 0));
      armLQ = iF.map((p, i) => Q(i === 1 || i === 2 ? -105 : -8, 0, -6));
      armRQ = iF.map((p, i) => Q(i === 1 || i === 2 ? -105 : -8, 0, 6));
      foreLQ = iF.map((p, i) => Q(i === 1 || i === 2 ? -55 : -16, 0, 0));
      foreRQ = iF.map((p, i) => Q(i === 1 || i === 2 ? -55 : -16, 0, 0));
      legLQ = iF.map((p, i) => Q(i === 1 ? 45 : i === 2 ? 28 : 2, 0, 0));
      legRQ = iF.map((p, i) => Q(i === 1 ? 38 : i === 2 ? 22 : 2, 0, 0));
      shinLQ = iF.map((p, i) => Q(i === 1 ? 62 : i === 2 ? 72 : 4, 0, 0));
      shinRQ = iF.map((p, i) => Q(i === 1 ? 55 : i === 2 ? 66 : 4, 0, 0));
    } else if (kind === 'crouch') {
      hipsPos = cycle(p => [0, .56 + sw(TAU * p) * .008, 0]);
      hipsQ = cycle(p => Q(20, 0, 0));
      torsoQ = cycle(p => Q(16, 0, sw(TAU * p) * 1.2));
      headQ = cycle(p => Q(-18, 0, 0));
      legLQ = cycle(p => Q(-72, 0, -2)); legRQ = cycle(p => Q(-72, 0, 2));
      shinLQ = cycle(p => Q(118, 0, 0)); shinRQ = cycle(p => Q(118, 0, 0));
      armLQ = cycle(p => Q(-42, 0, -5)); armRQ = cycle(p => Q(-44, 0, 5));
      foreLQ = cycle(p => Q(-55, 0, 0)); foreRQ = cycle(p => Q(-55, 0, 0));
    } else if (kind === 'prone') {
      hipsPos = cycle(p => [0, .30 + sw(TAU * p) * .004, 0]);
      hipsQ = cycle(p => Q(80, 0, 0));
      torsoQ = cycle(p => Q(-12, 0, 0));
      headQ = cycle(p => Q(-48, 0, 0));
      legLQ = cycle(p => Q(-8, 0, -4)); legRQ = cycle(p => Q(-8, 0, 4));
      shinLQ = cycle(p => Q(8, 0, 0)); shinRQ = cycle(p => Q(8, 0, 0));
      armLQ = cycle(p => Q(-125, 0, -45)); armRQ = cycle(p => Q(-125, 0, 45));
      foreLQ = cycle(p => Q(-15, 0, 0)); foreRQ = cycle(p => Q(-15, 0, 0));
    } else if (kind === 'dance') {
      // 4 个职业完全不同的兔子舞；全部 6.4s 循环，首尾姿态一致
      if (v === 0) {
        // 先锋：招牌扭臀 + 双侧小跳 + 交替举臂（Super Bunny Man 摇摆）
        hipsPos = cycle((p, t) => [sw(TAU * p * 2) * .05, .92 + Math.abs(sw(TAU * p * 4)) * .16, 0]);
        hipsQ = cycle(p => Q(0, sw(TAU * p * 2) * 20, sw(TAU * p * 4) * 9));
        torsoQ = cycle(p => Q(3, -sw(TAU * p * 2) * 18, sw(TAU * p * 4) * 12));
        headQ = cycle(p => Q(sw(TAU * p * 4) * 10, sw(TAU * p * 2) * 14, sw(TAU * p * 4) * 8));
        armLQ = cycle(p => Q(-120 - sw(TAU * p * 2) * 55, 0, -30 - cs(TAU * p * 2) * 18));
        armRQ = cycle(p => Q(-120 + sw(TAU * p * 2) * 55, 0, 30 + cs(TAU * p * 2) * 18));
        foreLQ = cycle(p => Q(-38 + sw(TAU * p * 4) * 28, 0, 0));
        foreRQ = cycle(p => Q(-38 - sw(TAU * p * 4) * 28, 0, 0));
        legLQ = cycle(p => Q(Math.max(0, sw(TAU * p * 2)) * 48, 0, -6));
        legRQ = cycle(p => Q(Math.max(0, -sw(TAU * p * 2)) * 48, 0, 6));
        shinLQ = cycle(p => Q(Math.max(0, sw(TAU * p * 2)) * 68, 0, 0));
        shinRQ = cycle(p => Q(Math.max(0, -sw(TAU * p * 2)) * 68, 0, 0));
      } else if (v === 1) {
        // 侦察：高踢腿 + 左右甩头 + 拍手
        hipsPos = cycle(p => [sw(TAU * p * 2) * .12, .92 + Math.abs(sw(TAU * p * 2)) * .05, 0]);
        hipsQ = cycle(p => Q(0, sw(TAU * p * 2) * 26, sw(TAU * p * 2) * 8));
        torsoQ = cycle(p => Q(-3, -sw(TAU * p * 2) * 30, 0));
        headQ = cycle(p => Q(sw(TAU * p * 4) * 12, sw(TAU * p * 2) * 26, 0));
        armLQ = cycle(p => Q(-95 - sw(TAU * p * 4) * 35, 0, -30 + sw(TAU * p * 4) * 36));
        armRQ = cycle(p => Q(-95 - sw(TAU * p * 4) * 35, 0, 30 - sw(TAU * p * 4) * 36));
        foreLQ = cycle(p => Q(-70 + sw(TAU * p * 4) * 25, 0, 0)); foreRQ = cycle(p => Q(-70 + sw(TAU * p * 4) * 25, 0, 0));
        legLQ = cycle(p => Q(Math.max(0, sw(TAU * p * 2)) * 82, 0, -8)); legRQ = cycle(p => Q(Math.max(0, -sw(TAU * p * 2)) * 82, 0, 8));
        shinLQ = cycle(p => Q(Math.max(0, sw(TAU * p * 2)) * 22, 0, 0)); shinRQ = cycle(p => Q(Math.max(0, -sw(TAU * p * 2)) * 22, 0, 0));
      } else if (v === 2) {
        // 重装：深蹲弹跳 + 双臂举成兔耳 + 憨憨点头
        hipsPos = cycle((p, t) => [0, .70 + Math.abs(sw(TAU * p * 4)) * .28, 0]);
        hipsQ = cycle(p => Q(0, sw(TAU * p * 2) * 9, sw(TAU * p * 4) * 6));
        torsoQ = cycle(p => Q(sw(TAU * p * 4) * 10, 0, sw(TAU * p * 4) * 8));
        headQ = cycle(p => Q(sw(TAU * p * 4) * 14, 0, sw(TAU * p * 4) * 10));
        armLQ = cycle(p => Q(-170 + sw(TAU * p * 4) * 18, 0, -24)); armRQ = cycle(p => Q(-170 + sw(TAU * p * 4) * 18, 0, 24));
        foreLQ = cycle(p => Q(-12 + sw(TAU * p * 4) * 22, 0, 0)); foreRQ = cycle(p => Q(-12 - sw(TAU * p * 4) * 22, 0, 0));
        legLQ = cycle(p => Q(-42 - Math.abs(sw(TAU * p * 4)) * 28, 0, -12)); legRQ = cycle(p => Q(-42 - Math.abs(sw(TAU * p * 4)) * 28, 0, 12));
        shinLQ = cycle(p => Q(84 + Math.abs(sw(TAU * p * 4)) * 46, 0, 0)); shinRQ = cycle(p => Q(84 + Math.abs(sw(TAU * p * 4)) * 46, 0, 0));
      } else {
        // 幽灵：左右倒 + 摆烂腿踢 + 疯狂挥臂
        hipsPos = cycle(p => [sw(TAU * p * 2) * .18, .86 + Math.abs(sw(TAU * p * 4)) * .08, 0]);
        hipsQ = cycle(p => Q(sw(TAU * p * 2) * 12, sw(TAU * p * 2) * 12, sw(TAU * p * 2) * 28));
        torsoQ = cycle(p => Q(sw(TAU * p * 4) * 10, -sw(TAU * p * 2) * 25, sw(TAU * p * 2) * 24));
        headQ = cycle(p => Q(sw(TAU * p * 4) * 16, sw(TAU * p * 2) * 22, sw(TAU * p * 2) * 16));
        armLQ = cycle(p => Q(-140 + sw(TAU * p * 4) * 50, 0, -38 + sw(TAU * p * 2) * 30));
        armRQ = cycle(p => Q(-140 - sw(TAU * p * 4) * 50, 0, 38 + sw(TAU * p * 2) * 30));
        foreLQ = cycle(p => Q(-25 + sw(TAU * p * 4) * 32, 0, 0)); foreRQ = cycle(p => Q(-25 - sw(TAU * p * 4) * 32, 0, 0));
        legLQ = cycle(p => Q(Math.max(0, sw(TAU * p * 4)) * 55, 0, -18)); legRQ = cycle(p => Q(Math.max(0, -sw(TAU * p * 4)) * 55, 0, 18));
        shinLQ = cycle(p => Q(Math.max(0, sw(TAU * p * 4)) * 38, 0, 0)); shinRQ = cycle(p => Q(Math.max(0, -sw(TAU * p * 4)) * 38, 0, 0));
      }
    }
    if (hipsPos) tracks.push(vTrack('hips', times, hipsPos));
    if (hipsQ) tracks.push(qTrack('hips', times, hipsQ));
    if (torsoQ) tracks.push(qTrack('torso', times, torsoQ));
    if (headQ) tracks.push(qTrack('head', times, headQ));
    if (armLQ) tracks.push(qTrack('armL', times, armLQ));
    if (foreLQ) tracks.push(qTrack('foreL', times, foreLQ));
    if (armRQ) tracks.push(qTrack('armR', times, armRQ));
    if (foreRQ) tracks.push(qTrack('foreR', times, foreRQ));
    if (legLQ) tracks.push(qTrack('legL', times, legLQ));
    if (shinLQ) tracks.push(qTrack('shinL', times, shinLQ));
    if (legRQ) tracks.push(qTrack('legR', times, legRQ));
    if (shinRQ) tracks.push(qTrack('shinR', times, shinRQ));
    const clip = new T.AnimationClip(kind + '_v' + v, dur, tracks);
    return clip;
  }

  let clipCache = null;
  function getClips(v) {
    if (!clipCache) clipCache = {};
    if (!clipCache[v]) {
      const c = {};
      for (const k of ['idle', 'walk', 'run', 'jump', 'crouch', 'prone', 'dance']) c[k] = buildClip(k, v);
      clipCache[v] = c;
    }
    return clipCache[v];
  }

  /** 建立骨架 + 网格（同一套骨架节点名，mesh 挂在骨头上） */
  function buildRig(opts) {
    opts = opts || {};
    const team = opts.team === 1 ? 1 : 0;
    const variant = (opts.variant != null ? opts.variant : (hashName(opts.name || '') + (opts.team ? 1 : 0))) & 3;
    const vdef = VARIANTS[variant];
    const skin = opts.skinId
      ? (opts.skinId === 'custom' && customTex ? { id: 'custom', name: customSkinName || '我的导入皮肤', era: '导入', cloth: 0xbfc4c8, vest: 0x3a3f46, armor: 0x878e94, accent: 0x70e7ff, skin: 0x9d7b66, rough: .6, metal: .25, custom: true } : (SKIN_BY_ID[opts.skinId] || SKIN_BY_ID.bronze))
      : (opts.useActiveSkin ? currentSkin() : SKIN_BY_ID[activeSkinId] || SKIN_BY_ID.bronze);
    const useCustom = skin.id === 'custom' && customTex;
    const map = useCustom ? customTex : null;
    const colCloth = useCustom ? 0xffffff : skin.cloth, colVest = skin.vest, colArmor = skin.armor;
    const mCloth = mkMat(colCloth, skin.rough, skin.metal, 0, 0, map);
    const mVest = mkMat(useCustom ? 0x5a6068 : colVest, .82, .12, 0, 0, useCustom ? map : null);
    const mArmor = mkMat(colArmor, Math.max(.25, skin.rough * .7), Math.max(.35, skin.metal + .18), skin.accent, .05);
    const mDark = mkMat(0x1b1f24, .82, .14);
    const mSkin = mkMat(skin.skin, .78, .05);
    const mAccent = mkMat(skin.accent, .35, .35, skin.accent, .55);
    const mVisor = mkMat(team === 0 ? 0x57e6ff : 0xff5a5a, .16, .5, team === 0 ? 0x36d8ff : 0xff4040, .9);
    const mMetal = mkMat(0x7c878d, .38, .62);
    const mGun = mkMat(0x262b31, .42, .5);

    const root = new T.Group();
    root.name = 'v26_rig_root';
    const hips = new T.Bone(); hips.name = 'hips'; hips.position.set(0, .92, 0); root.add(hips);
    const torso = new T.Bone(); torso.name = 'torso'; torso.position.set(0, .26, 0); hips.add(torso);
    const head = new T.Bone(); head.name = 'head'; head.position.set(0, .55, 0); torso.add(head);
    const armL = new T.Bone(); armL.name = 'armL'; armL.position.set(-.29 * vdef.shoulder, .35, .01); torso.add(armL);
    const foreL = new T.Bone(); foreL.name = 'foreL'; foreL.position.set(0, -.27, .01); armL.add(foreL);
    const handL = new T.Bone(); handL.name = 'handL'; handL.position.set(0, -.26, 0); foreL.add(handL);
    const armR = new T.Bone(); armR.name = 'armR'; armR.position.set(.29 * vdef.shoulder, .35, .01); torso.add(armR);
    const foreR = new T.Bone(); foreR.name = 'foreR'; foreR.position.set(0, -.27, .01); armR.add(foreR);
    const handR = new T.Bone(); handR.name = 'handR'; handR.position.set(0, -.26, 0); foreR.add(handR);
    const legL = new T.Bone(); legL.name = 'legL'; legL.position.set(-.105 * vdef.hip, -.02, 0); hips.add(legL);
    const shinL = new T.Bone(); shinL.name = 'shinL'; shinL.position.set(0, -.40, .01); legL.add(shinL);
    const footL = new T.Bone(); footL.name = 'footL'; footL.position.set(0, -.38, .015); shinL.add(footL);
    const legR = new T.Bone(); legR.name = 'legR'; legR.position.set(.105 * vdef.hip, -.02, 0); hips.add(legR);
    const shinR = new T.Bone(); shinR.name = 'shinR'; shinR.position.set(0, -.40, .01); legR.add(shinR);
    const footR = new T.Bone(); footR.name = 'footR'; footR.position.set(0, -.38, .015); shinR.add(footR);
    const bones = [hips, torso, head, armL, foreL, handL, armR, foreR, handR, legL, shinL, footL, legR, shinR, footR];

    // pelvis / belt
    addBox(hips, mVest, 0, -.02, 0, .33, .17, .27);
    addBox(hips, mDark, 0, .04, 0, .36, .06, .29);
    addBox(hips, mMetal, 0, .045, .155, .075, .055, .025);
    // torso: cloth + vest + armor + backpack
    addCap(torso, mCloth, 0, .16, 0, .40, .38, .31);
    addBox(torso, mVest, 0, .18, .155, .44, .48, .10);
    addBox(torso, mArmor, 0, .21, .212, .31, .30, .045);
    addBox(torso, mDark, 0, .22, .238, .24, .22, .02);
    for (const sx of [-1, 1]) {
      addBox(torso, mDark, sx * .11, .18, .235, .045, .40, .025);
      addBox(torso, mVest, sx * .155, .075, .16, .10, .13, .06);
    }
    addBox(torso, mAccent, .155, .36, .224, .07, .028, .014);
    addBox(torso, mAccent, 0, .31, .24, .06, .06, .014);
    addBox(torso, mVest, 0, .19, -.26, .36, .42, .16);
    addBox(torso, mDark, 0, .36, -.26, .36, .08, .17);
    addBox(torso, mAccent, 0, .20, -.348, .11, .14, .012);
    // neck / head / helmet variants
    addMesh(head, geo().cyl, mSkin, 0, -.03, 0, .10, .11, .10);
    addSph(head, mSkin, 0, .10, 0, .30, .34, .30);
    if (variant === 0) {
      addSph(head, mArmor, 0, .14, -.01, .37, .32, .37);
      addBox(head, mArmor, 0, .20, .12, .25, .035, .12);
      addBox(head, mDark, 0, .145, 0, .37, .035, .36);
      addBox(head, mDark, 0, .12, .155, .22, .075, .05);
      addBox(head, mVisor, 0, .12, .188, .14, .045, .02);
      addMesh(head, geo().cyl, mMetal, -.11, .28, -.04, .018, .24, .018);
    } else if (variant === 1) {
      // 侦察：软帽 + 围巾
      addSph(head, mVest, 0, .18, -.015, .37, .22, .38);
      addBox(head, mVest, 0, .17, .16, .35, .07, .10);
      addBox(head, mAccent, 0, .02, .10, .30, .09, .12);
      addBox(head, mVisor, 0, .12, .17, .16, .05, .02);
    } else if (variant === 2) {
      // 重装：厚头盔 + 面罩
      addSph(head, mArmor, 0, .15, -.01, .43, .36, .42);
      addBox(head, mArmor, 0, .13, .17, .32, .22, .13);
      addBox(head, mDark, 0, .10, .225, .22, .055, .03);
      addBox(head, mVisor, 0, .13, .246, .15, .04, .02);
      addSph(armL, mArmor, -.04, -.02, 0, .22, .17, .24);
      addSph(armR, mArmor, .04, -.02, 0, .22, .17, .24);
    } else {
      // 幽灵：兜帽/面罩/红目镜
      addSph(head, mDark, 0, .13, -.02, .41, .43, .40);
      addSph(head, mDark, 0, .12, .04, .33, .36, .34);
      addBox(head, mDark, 0, .07, .15, .27, .16, .08);
      addBox(head, mVisor, 0, .13, .195, .18, .04, .02);
      addBox(head, mVest, -.17, .13, -.01, .09, .30, .31);
      addBox(head, mVest, .17, .13, -.01, .09, .30, .31);
    }
    // arms
    for (const [bone, fore, hand, sx] of [[armL, foreL, handL, -1], [armR, foreR, handR, 1]]) {
      addCap(bone, mCloth, 0, -.15, 0, .19, .22, .19);
      if (variant === 0) addBox(fore, mArmor, 0, -.03, .0, .145, .10, .15);
      addCap(fore, mCloth, 0, -.15, 0, .165, .20, .165);
      if (variant === 2) addBox(fore, mArmor, 0, -.06, .015, .17, .21, .18);
      addBox(hand, mDark, 0, -.05, 0, .10, .10, .11);
      addBox(hand, mArmor, 0, -.005, .01, .09, .035, .075);
    }
    // legs
    for (const [leg, shin, foot, sx] of [[legL, shinL, footL, -1], [legR, shinR, footR, 1]]) {
      addCap(leg, mCloth, 0, -.19, 0, .215, .25, .215);
      if (sx > 0) addBox(leg, mDark, .085, -.18, .07, .065, .17, .10);
      addSph(shin, mArmor, 0, -.03, .055, .16, .14, .14);
      addCap(shin, mCloth, 0, -.18, 0, .18, .22, .18);
      addBox(shin, mDark, 0, -.30, 0, .185, .035, .185);
      addBox(foot, mDark, 0, -.06, .045, .18, .115, .245);
      addBox(foot, mMetal, 0, -.125, .045, .185, .028, .25);
    }
    // gun（MVP / 舞池不用）
    let gun = null;
    if (!opts.danceOnly) {
      try {
        if (opts.makeGun) gun = opts.makeGun(opts.weaponId || 'm4');
        else if (window.__V26_INTERNALS && window.__V26_INTERNALS.createWeaponModel) gun = window.__V26_INTERNALS.createWeaponModel(opts.weaponId || 'm4');
      } catch (e) { gun = null; }
      if (!gun) {
        gun = new T.Group();
        addBox(gun, mGun, 0, 0, .12, .065, .09, .50);
        addBox(gun, mGun, 0, -.10, .06, .05, .16, .08, -.25, 0, 0);
        addBox(gun, mDark, 0, -.005, .37, .04, .04, .22);
      }
      // 骨架上的枪只作挂件：把枪模后代按材质压成每材质 1 个网格（不删零件、不改材质）
      try { mergeGunStatic(gun); } catch (e) { }
      gun.scale.setScalar(.68); gun.position.set(.16, 1.26, .46); gun.rotation.y = Math.PI;
      root.add(gun);
    }
    const marker = new T.Sprite(markerMaterial(team)); marker.position.set(0, 2.27, 0); marker.scale.set(.42, .42, 1); root.add(marker);
    // legacy animation targets (harmless dummy groups) so old engine code doesn't break
    const dummyBody = new T.Object3D(), dummyL = new T.Object3D(), dummyR = new T.Object3D();
    root.userData.legs = [dummyL, dummyR];
    root.userData.body = dummyBody;
    root.userData.gun = gun;
    root.userData.marker = marker;
    // 跨骨骼按材质合批：身体小网格 → 每材质 1 个 SkinnedMesh（动画仍由同一批 Bone 驱动，15 骨不变）
    let __bodyMerged = false;
    try { __bodyMerged = mergeRigBody(root, bones); } catch (e) { __bodyMerged = false; root.userData.v26MergeError = String(e && e.message || e); }
    // 兜底：蒙皮合批失败时退回旧的逐骨骼同材质合批
    if (!__bodyMerged && window.__V26_INTERNALS && window.__V26_INTERNALS.mergeStaticParts) {
      for (const b of bones) { try { window.__V26_INTERNALS.mergeStaticParts(b); } catch (e) { } }
    }

    const clips = getClips(variant);
    const mixer = new T.AnimationMixer(root);
    const actions = {};
    for (const k in clips) { const a = mixer.clipAction(clips[k]); a.loop = k === 'jump' ? T.LoopOnce : T.LoopRepeat; a.clampWhenFinished = k === 'jump'; actions[k] = a; }
    const __uid = hashName((opts.name || '') + '|' + variant);
    const rig = { root, bones, variant, skin: skin.id, variantName: vdef.name, mixer, actions, clips, current: null, isMVP: !!opts.danceOnly, team, name: opts.name || '士兵', skeletonSpec: bones.map(b => b.name), danceOffset: (__uid % 600) / 100, danceRate: .9 + ((__uid >> 4) % 9) * .025 };
    root.userData.v26Rig = rig;
    playAction(rig, 'idle');
    return root;
  }

  function hashName(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }

  function playAction(rig, name, fade) {
    if (!rig || !rig.actions) return;
    const a = rig.actions[name] || rig.actions.idle;
    if (!a || rig.current === name) return;
    if (rig.current && rig.actions[rig.current] && rig.current !== name) {
      const old = rig.actions[rig.current];
      try { old.fadeOut(fade == null ? .18 : fade); } catch (e) { }
    }
    try {
      a.reset(); a.setEffectiveWeight(1);
      if (name === 'dance') { a.setEffectiveTimeScale(rig.danceRate || 1); try { a.time = (rig.danceOffset || 0) % (a.getClip().duration || 6.4); } catch (e) { } }
      else a.setEffectiveTimeScale(1);
      a.fadeIn(fade == null ? .18 : fade); a.play();
    } catch (e) { }
    rig.current = name;
    rig.currentAction = a;
  }

  function createSoldier(bot) {
    if (!bot) return null;
    const role = bot.role;
    if (role === 'k9') return null;
    const team = bot.team === 1 ? 1 : 0;
    const __skin = SKINS[hashName((bot.name || 'bot') + '|' + (bot.team || 0)) % SKINS.length].id;
    const root = buildRig({ team, name: bot.name || ('bot-' + (bot.id || '')), weaponId: bot.weapon && bot.weapon.id || 'm4', variant: (hashName(bot.name || '') + team * 2 + ((bot.slot || 0) % 2)) & 3, skinId: __skin });
    root.userData.v26BotName = bot.name || '';
    return root;
  }

  function createPlayerRig() {
    const root = buildRig({ team: 0, name: '苍鹰 01', weaponId: 'm4', variant: 1, danceOnly: false, skinId: activeSkinId, useActiveSkin: true });
    root.userData.v26PlayerRig = true;
    root.visible = false;
    return root;
  }

  function updateAll(dt) {
    const G = window.GAME; if (!G) return;
    const list = G.combatants || [];
    for (const c of list) {
      if (!c || !c.root || !c.root.userData || !c.root.userData.v26Rig) continue;
      const rig = c.root.userData.v26Rig;
      if (rig.isMVP) continue;
      let want = 'idle';
      if (c.moving) want = (c.sprinting || (c.role === 'zombie')) ? 'run' : 'walk';
      if (c.prone) want = 'prone';
      else if (c.crouch) want = 'crouch';
      else if (c.isPlayer && window.__V26 && window.__V26.playerPose) want = window.__V26.playerPose();
      if (c.root.userData.v26ForcedDance) want = 'dance';
      playAction(rig, want, .16);
      rig.mixer.update(dt || 0);
    }
  }

  window.V26_RIG = {
    SKINS, VARIANTS, geo, buildRig, createSoldier, createPlayerRig, updateAll, playAction, hashName,
    get activeSkinId() { return activeSkinId; },
    get customSkinName() { return customSkinName; },
    setActiveSkin(id) {
      activeSkinId = id || 'bronze';
      try { localStorage.setItem(KEY_SKIN, activeSkinId); } catch (e) { }
      if (window.V26 && window.V26.onSkinChanged) window.V26.onSkinChanged(activeSkinId);
    },
    getCustomTexture() { return customTex; },
    loadCustomTextureFromDataUrl,
    setCustomSkin(dataUrl, name) {
      customSkinName = name || '我的导入皮肤';
      try { localStorage.setItem(KEY_CUSTOM_NAME, customSkinName); } catch (e) { }
      if (customTex) { try { customTex.dispose(); } catch (e) { } customTex = null; }
      if (!dataUrl) {
        try { localStorage.removeItem(KEY_CUSTOM); } catch (e) { }
        customTexImage = null;
        if (activeSkinId === 'custom') { activeSkinId = 'bronze'; try { localStorage.setItem(KEY_SKIN, 'bronze'); } catch (e) { } }
        if (window.V26 && window.V26.onSkinChanged) window.V26.onSkinChanged(activeSkinId);
        return Promise.resolve(null);
      }
      try { localStorage.setItem(KEY_CUSTOM, dataUrl); } catch (e) { }
      return new Promise(resolve => loadCustomTextureFromDataUrl(dataUrl, tex => { if (tex) { activeSkinId = 'custom'; try { localStorage.setItem(KEY_SKIN, 'custom'); } catch (e) { } } if (window.V26 && window.V26.onSkinChanged) window.V26.onSkinChanged(activeSkinId); resolve(tex); }));
    },
    clipsFor(v) { return getClips(v); },
    addBunnyEars(root, tint) {
      const rig = root && root.userData && root.userData.v26Rig; if (!rig) return;
      const head = rig.bones.find(b => b.name === 'head'); if (!head || head.userData.v26Ears) return;
      head.userData.v26Ears = true;
      const g = window.THREE;
      const cot = tint || 0x8fd8ff;
      const mEar = new g.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .78, metalness: .02 });
      const mIn = new g.MeshStandardMaterial({ color: 0xf29bb0, roughness: .85, metalness: .0 });
      const mBand = new g.MeshStandardMaterial({ color: cot, roughness: .4, metalness: .35, emissive: new g.Color(cot), emissiveIntensity: .35 });
      const mk = (geo, mat, x, y, z, sx, sy, sz, rz) => { const q = new g.Mesh(geo, mat); q.position.set(x, y, z); q.scale.set(sx, sy, sz); if (rz) q.rotation.z = rz; q.castShadow = true; head.add(q); return q; };
      mk(geo().box, mBand, 0, .26, -.01, .38, .045, .32);
      for (const sx of [-1, 1]) {
        mk(geo().capsule, mEar, sx * .125, .47, -.01, .095, .34, .065, sx * -.16);
        mk(geo().capsule, mIn, sx * .125, .48, .035, .045, .24, .03, sx * -.16);
      }
      try { window.__V26_INTERNALS.mergeStaticParts(head); } catch (e) { }
    },
    debugInfo(root) { const r = root && root.userData && root.userData.v26Rig; return r ? { variant: r.variant, variantName: r.variantName, skin: r.skin, bones: r.bones.map(b => b.name), clips: Object.keys(r.clips), current: r.current } : null; }
  };
})();
