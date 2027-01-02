/* 2.4 Beta 2 · 动能机甲：HUD 倒计时 + 可见装甲光环（真实技能分支由 base 提供） */
(function () {
  'use strict';
  const V = window.V26, G = window.GAME, I = window.__V26_INTERNALS, T = window.THREE;
  if (!V || !G || !I || !T) return;
  let grp = null, hud = null, wasOn = false;
  function ensureHUD() {
    if (hud) return; hud = document.createElement('div'); hud.id = 'v26-b2-mech-hud'; hud.innerHTML = '<span class="b2mech-ico">⚙</span><div><small>KINETIC EXO · 动能机甲</small><b id="v26-b2-mech-sec">8.0s</b><p>装甲超载中 · 护盾已增强</p></div>'; document.body.appendChild(hud);
  }
  function ensureExo() {
    if (grp) return grp; grp = new T.Group(); grp.name = 'v26-b2-mech-exo';
    const cyan = new T.MeshStandardMaterial({ color: 0x59dcff, emissive: 0x2bb8ff, emissiveIntensity: .85, roughness: .25, metalness: .7 });
    const dark = new T.MeshStandardMaterial({ color: 0x1b2a38, roughness: .32, metalness: .8, emissive: 0x0e5672, emissiveIntensity: .45 });
    for (const [x, y, z, rx, ry, rz] of [[0, .16, 0, Math.PI / 2, 0, 0], [0, 1.1, 0, Math.PI / 2, 0, 0], [0, 1.95, 0, Math.PI / 2, 0, 0]]) { const r = new T.Mesh(new T.TorusGeometry(.68, .035, 8, 32), cyan); r.position.set(x, y, z); r.rotation.set(rx, ry, rz); grp.add(r); }
    for (const sx of [-1, 1]) {
      const shoulder = new T.Mesh(new T.BoxGeometry(.24, .16, .36), dark); shoulder.position.set(sx * .42, 1.52, 0); grp.add(shoulder);
      const pad = new T.Mesh(new T.BoxGeometry(.1, .07, .26), cyan); pad.position.set(sx * .55, 1.54, 0); grp.add(pad);
      const leg = new T.Mesh(new T.BoxGeometry(.14, .42, .18), dark); leg.position.set(sx * .28, .38, 0); grp.add(leg);
      const thigh = new T.Mesh(new T.BoxGeometry(.17, .12, .22), cyan); thigh.position.set(sx * .28, .64, 0); grp.add(thigh);
      const arm = new T.Mesh(new T.BoxGeometry(.12, .38, .16), dark); arm.position.set(sx * .63, 1.16, 0); grp.add(arm);
    }
    const chest = new T.Mesh(new T.BoxGeometry(.56, .46, .26), dark); chest.position.set(0, 1.2, -.02); grp.add(chest);
    const core = new T.Mesh(new T.BoxGeometry(.22, .2, .05), cyan); core.position.set(0, 1.22, .14); grp.add(core);
    grp.visible = false; return grp;
  }
  const prev = V.beforeRender;
  V.beforeRender = function (dt, st) {
    try { if (prev) prev(dt, st); } catch (e) { }
    try {
      const p = I.player; if (!p) return; ensureHUD(); const on = st === 'PLAYING' && (p.mechT || 0) > 0;
      if (on) {
        const d = Math.min(.05, dt || .016); p.mechT = Math.max(0, p.mechT - d);
        hud.classList.add('show'); const sec = document.getElementById('v26-b2-mech-sec'); if (sec) sec.textContent = p.mechT.toFixed(1) + 's';
        const exo = ensureExo(); if (!exo.parent && I.scene) I.scene.add(exo); exo.visible = true; exo.position.copy(p.position); exo.rotation.y = (I.yaw || 0) + Math.PI; exo.scale.setScalar(1 + Math.sin(performance.now() * .012) * .015);
        wasOn = true;
      } else {
        if (hud) hud.classList.remove('show'); if (grp) grp.visible = false;
        if (wasOn) { wasOn = false; V.toast && V.toast('动能机甲超载结束', false); }
      }
    } catch (e) { }
  };
  window.addEventListener('v26-b2-mech', () => { try { ensureHUD(); hud.classList.add('show'); } catch (e) { } });
})();
