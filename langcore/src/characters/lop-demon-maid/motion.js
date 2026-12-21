/** Authored choreography, layer masks and deformers from live2d_studio.html.
 * LangCore supplies the frame clock, camera, tracking and layer controls. */
export function createMotion({ rig: RIG, images: IMAGES, extras: EXTRAS_IMGS, ctx, clipCanvas }) {
  const clipCtx = clipCanvas.getContext('2d');
  let head9Axis = true;
  let dpr = 1, camZoom = 1, camPanX = 0, camPanY = 0;
  let peekPosX = 0, peekDir = -1, showTable = false;
  const isBarTableVisible = () => showTable;
  const P = {
    angleX: 0,       // -30..30
    angleY: 0,       // -30..30
    angleZ: 0,       // -30..30
    bodyAngleX: 0,   // -10..10
    bodyAngleZ: 0,   // -14..14 (upper torso from waist)
    lowerBodyZ: 0,   // -10..10 (lower legs/hips independently)
    eyeLOpen: 1,     // 0..1
    eyeROpen: 1,     // 0..1
    eyeSmile: 0,     // 0..1
    eyeBallX: 0,     // -1..1
    eyeBallY: 0,     // -1..1
    mouthOpen: 0,    // 0..1
    mouthForm: 0,    // -1 (pout/O)..1 (wide smile)
    starry: 0,       // 0..1
    browY: 0,        // -1..1
    armL: 0,         // -1..1
    armR: 0,         // -1..1
    tailWag: 0,      // -1..1
    physicsGain: 1.0,
    bustGain: 1.0,
  };

  const TARGET = { ...P };
  let currentExpr = 'neutral';
  let currentAction = 'idle';
  let activeVowel = null;
  const EXPR_OVERLAY_MAP = {
    surprised: 'expr_surprised',
    happy: 'expr_happy_xd',
    disgust: 'expr_disgust',
    craving: 'expr_craving',
  };
  let actionArmR = 0, actionArmL = 0, cheerMix = 0, walkMix = 0, walkPhase = 0;

  // Physics3 spring-pendulum states
  const PHYS = {
    hairBack: { x: 0, v: 0 },
    hairSide: { x: 0, v: 0 },
    hairBangs: { x: 0, v: 0 },
    lopEar: { x: 0, v: 0 },
    skirt: { x: 0, v: 0 },
    tail: { x: 0, v: 0 },
    bell: { x: 0, v: 0 },
    bustX: { x: 0, v: 0 },
    bustY: { x: 0, v: 0 },
    eyeJellyX: { x: 0, v: 0 },
    eyeJellyY: { x: 0, v: 0 },
    prevAngleX: 0, prevAngleY: 0, prevAngleZ: 0, prevBodyZ: 0,
  };

  let visibilityMap = {};
  let layerOpacity = {};

  function stepSpring(st, drive, stiffness, damping, dt) {
    const acc = (drive - st.x) * stiffness - st.v * damping;
    st.v += acc * dt;
    st.x += st.v * dt;
    st.x = Math.max(-2.5, Math.min(2.5, st.x));
  }

  const ACTION_EXPR_MAP = {
    cheer:        'expr_cheer',
    cheers_dizzy: 'expr_cheers_dizzy',
    drink_shot:   'expr_drink_shot',
    cheers_happy: 'expr_cheers_happy',
    dizzy_flail:  'expr_dizzy_flail',
    tipsy_smug:   'expr_tipsy_smug',
    panic_claws:  'expr_panic_claws',
    vibe_pump:    'expr_vibe_pump',
    soul_drain:   'expr_soul_drain',
    smile_behind: 'expr_smile_behind',
    sway_pump:    'expr_vibe_pump',
  };
  const CUSTOM_ARM_R_ACTIONS = new Set(['cheers_dizzy', 'drink_shot', 'cheers_happy', 'dizzy_flail', 'panic_claws', 'vibe_pump', 'hold_mic', 'sway_pump', 'smile_behind', 'hands_behind', 'tipsy_smug']);
  const CUSTOM_ARM_L_ACTIONS = new Set(['dizzy_flail', 'panic_claws', 'vibe_pump', 'hold_glass', 'sway_pump', 'smile_behind', 'hands_behind', 'tipsy_smug']);
  let actionHeadDipY = 0;
  let actionHopY = 0, actionSquashX = 1, actionSquashY = 1, actionShiftX = 0;
  let actionEarOverride = null, actionEarBend = 0, actionHairSpreadX = 1, actionHairLagY = 0;
  let actionBellTy = 0, actionBellScY = 1, actionBellRot = 0, actionCollarTy = 0;
  let swayFistRRot = 0, swayFistRTy = 0, swayFistLRot = 0.54, swayFistLTy = 10;

  const SMILE_GIF_DURS = [80, 90, 80, 80, 90, 80, 80]; // 580ms exact 7-frame stepped cadence
  const SWAY_GIF_DURS  = [80, 90, 80, 80, 90, 80];     // 500ms exact 6-frame stepped cadence

  function getSteppedFrameIdx(elapsedMs, durs) {
    let total = 0;
    for (let i = 0; i < durs.length; i++) total += durs[i];
    let m = ((elapsedMs % total) + total) % total;
    for (let i = 0; i < durs.length; i++) {
      if (m < durs[i]) return i;
      m -= durs[i];
    }
    return 0;
  }

  // Soft multi-strip mesh bend for plush lop ears (curves smoothly from root to tip!)
  function drawBendyEar(targetCtx, part, isLeftViewer, baseRot, bendAmt, ht, scX, scY, extraTx, extraTy) {
    if (!part || !visibilityMap[part.id]) return;
    const img = IMAGES[part.id];
    if (!img || !img.complete || img.naturalWidth === 0) return;
    const bx = part.bounds.x, by = part.bounds.y, bw = part.bounds.w, bh = part.bounds.h;
    const rootY = part.pivot[1];
    const slices = 14;
    const overlap = 3.5;
    targetCtx.save();
    applyHeadMatrix(targetCtx, ht, -0.42, -0.36, baseRot, part.pivot, scX, scY, extraTx, extraTy);
    if (Math.abs(bendAmt) < 0.015) {
      targetCtx.drawImage(img, bx, by, bw, bh);
      targetCtx.restore();
      return;
    }
    // isLeftViewer=true => head_fin_R (root on right side of bounds, tip extends left)
    // isLeftViewer=false => head_fin_L (root on left side of bounds, tip extends right)
    const dir = isLeftViewer ? -1 : 1;
    const stripW = bw / slices;
    let curX = isLeftViewer ? (bx + bw) : bx, curY = rootY, curAng = 0;
    for (let i = 0; i < slices; i++) {
      const sMid = (i + 0.5) / slices;
      const dAng = dir * bendAmt * 0.052 * Math.pow(sMid, 1.15);
      curAng += dAng;
      const srcX = isLeftViewer ? (bw - (i + 1) * stripW) : (i * stripW);
      const sx0 = Math.max(0, srcX - (i > 0 ? overlap : 0));
      const sx1 = Math.min(bw, srcX + stripW + (i < slices - 1 ? overlap : 0));
      const sw = sx1 - sx0;
      const localOrigX = bx + srcX + (isLeftViewer ? stripW : 0);
      const offsetInStrip = (bx + sx0) - localOrigX;
      targetCtx.save();
      targetCtx.translate(curX, curY);
      targetCtx.rotate(curAng);
      targetCtx.drawImage(
        img,
        (sx0 / bw) * img.naturalWidth, 0, (sw / bw) * img.naturalWidth, img.naturalHeight,
        offsetInStrip, by - rootY, sw, bh
      );
      targetCtx.restore();
      curX += Math.cos(curAng) * (dir * stripW);
      curY += Math.sin(curAng) * (dir * stripW);
    }
    targetCtx.restore();
  }

  function applyAction(act) {
    currentAction = act;
    if (act === 'idle' || act === 'hold_mic' || act === 'hold_glass') {
      TARGET.armR = 0; TARGET.armL = 0;
      TARGET.bodyAngleZ = 0; TARGET.angleZ = 0; TARGET.angleY = 0; TARGET.angleX = 0;
      if (currentExpr === 'neutral') {
        TARGET.eyeLOpen = 1; TARGET.eyeROpen = 1; TARGET.eyeSmile = 0;
        TARGET.mouthOpen = 0; TARGET.mouthForm = 0;
      }
    } else if (act === 'hands_behind' || act === 'tipsy_smug' || act === 'smile_behind') {
      applyExpr('neutral');
      TARGET.eyeSmile = 0.45;
    } else if (act === 'cheer' || act === 'cheers_happy' || act === 'vibe_pump' || act === 'sway_pump') {
      applyExpr('neutral');
      TARGET.eyeSmile = 1.0; TARGET.browY = 0.6;
      PHYS.lopEar.v += 5.2; PHYS.hairBack.v += 3.8; PHYS.bustY.v -= 5.5; PHYS.tail.v += 4.8;
    } else if (act === 'panic_claws' || act === 'dizzy_flail') {
      applyExpr('neutral');
      PHYS.lopEar.v += 6.5; PHYS.hairSide.v += 5.2; PHYS.bustY.v -= 4.8; PHYS.bustX.v += 4.5;
    } else if (act === 'cheers_dizzy' || act === 'drink_shot' || act === 'soul_drain') {
      applyExpr('neutral');
      PHYS.lopEar.v += 2.6; PHYS.hairBack.v += 2.0;
    } else if (act === 'peek_bar') {
      peekPosX = 0.0;
      peekDir = -1;
    } else if (act === 'catwalk') {
      TARGET.armR = 0; TARGET.armL = 0;
    }
  }

  function applyExpr(name) {
    currentExpr = name;
    activeVowel = null;
    TARGET.eyeLOpen = 1; TARGET.eyeROpen = 1; TARGET.eyeSmile = 0;
    TARGET.mouthOpen = 0; TARGET.mouthForm = 0; TARGET.starry = 0; TARGET.browY = 0;
    if (name === 'surprised') {
      TARGET.browY = 0.8; TARGET.eyeSmile = 0;
    } else if (name === 'happy') {
      TARGET.eyeSmile = 1.0; TARGET.browY = 0.5;
    } else if (name === 'disgust') {
      TARGET.browY = -0.4; TARGET.eyeSmile = 0;
    } else if (name === 'craving') {
      TARGET.browY = -0.2; TARGET.eyeSmile = 0.35;
    } else if (name === 'wink') {
      TARGET.eyeROpen = 0; TARGET.eyeLOpen = 1; TARGET.eyeSmile = 0.7;
      TARGET.mouthOpen = 0.35; TARGET.mouthForm = 0.6; TARGET.browY = 0.3;
    } else if (name === 'starry') {
      TARGET.starry = 1; TARGET.mouthOpen = 0.55; TARGET.mouthForm = 0.4; TARGET.browY = 0.6;
    } else if (name === 'pout') {
      TARGET.mouthOpen = 0.45; TARGET.mouthForm = -1.0; TARGET.browY = -0.5;
    }
  }

  function getLowerTransform() {
    const lz = P.lowerBodyZ * Math.PI / 180;
    const ws = Math.sin(walkPhase);
    // Hip shifts smoothly onto the planted weight-bearing leg; dips DOWN slightly on foot-plant, rises slightly at mid-stance
    const hipTx = walkMix * ws * 18.0;
    const walkBob = walkMix * (Math.abs(ws) * 14.0 - 7.0);
    const hipRot = walkMix * (-ws * 0.048);
    return {
      pivotX: RIG.canvasWidth * 0.5,
      pivotY: RIG.canvasHeight * 0.94,
      rot: lz + hipRot,
      tx: hipTx,
      ty: walkBob
    };
  }

  function getBodyTransform(breath, lt) {
    const wx0 = RIG.canvasWidth * 0.5;
    const wy0 = RIG.canvasHeight * 0.42;
    const [wx, wy] = evalBodyPoint(wx0, wy0, lt);
    const uz = P.bodyAngleZ * Math.PI / 180;
    return {
      pivotX: wx,
      pivotY: wy,
      basePivotX: wx0,
      basePivotY: wy0,
      rot: lt.rot + uz,
      tx: P.bodyAngleX * 2.0,
      ty: breath * 4.2
    };
  }

  function evalBodyPoint(x, y, bt) {
    const bx0 = bt.basePivotX ?? bt.pivotX;
    const by0 = bt.basePivotY ?? bt.pivotY;
    const dx = x - bx0, dy = y - by0;
    const c = Math.cos(bt.rot), s = Math.sin(bt.rot);
    return [
      bt.pivotX + dx * c - dy * s + bt.tx,
      bt.pivotY + dx * s + dy * c + bt.ty
    ];
  }

  function getHeadTransform(bt) {
    const [hx, hy] = evalBodyPoint(RIG.headPivot[0], RIG.headPivot[1], bt);
    const yaw = P.angleX;
    const pitch = P.angleY;
    const nx = head9Axis ? Math.max(-1, Math.min(1, yaw / 30)) : 0;
    const ny = head9Axis ? Math.max(-1, Math.min(1, pitch / 30)) : 0;
    // Subtle natural roll coupling on diagonal corners enhances 3D head turn
    const roll = (P.angleZ + P.bodyAngleZ * 0.45) * Math.PI / 180;
    // Chin stays anchored on extended neck while cranium pivots spherically
    const tx = yaw * 0.62;
    const ty = -pitch * 0.52 + Math.abs(nx) * 3.5 + actionHeadDipY;
    return {
      pivotX: hx + tx,
      pivotY: hy + ty,
      basePivotX: RIG.headPivot[0],
      basePivotY: RIG.headPivot[1],
      rot: roll,
      yaw, pitch, nx, ny,
    };
  }

  function drawPartWithTransform(targetCtx, part, fnTransform, alpha = 1.0) {
    if (!part || !visibilityMap[part.id] || alpha <= 0.005) return;
    const img = IMAGES[part.id];
    if (!img || !img.complete) return;
    targetCtx.save();
    targetCtx.globalAlpha *= alpha * (layerOpacity[part.id] ?? 1);
    fnTransform(targetCtx, part);
    targetCtx.drawImage(img, part.bounds.x, part.bounds.y, part.bounds.w, part.bounds.h);
    targetCtx.restore();
  }

  function applyHeadMatrix(c, ht, parallaxX = 0, parallaxY = 0, extraRot = 0, localPivot = null, scaleX = 1, scaleY = 1, extraTx = 0, extraTy = 0, skewX = 0, skewY = 0) {
    c.translate(ht.pivotX, ht.pivotY);
    c.rotate(ht.rot);
    // True 3D Spherical 9-Axis foreshortening (both horizontal yaw & vertical pitch!)
    const cosYaw = Math.cos((ht.yaw * Math.PI / 180) * 0.46);
    const cosPitch = Math.cos((ht.pitch * Math.PI / 180) * 0.30);
    c.scale(cosYaw, cosPitch);
    c.translate((head9Axis ? ht.yaw * parallaxX : 0) + extraTx, (head9Axis ? -ht.pitch * parallaxY : 0) + extraTy);
    c.translate(-ht.basePivotX, -ht.basePivotY);
    if (localPivot && (extraRot !== 0 || scaleX !== 1 || scaleY !== 1 || skewX !== 0 || skewY !== 0)) {
      c.translate(localPivot[0], localPivot[1]);
      if (skewX !== 0 || skewY !== 0) c.transform(1, skewY, skewX, 1, 0, 0);
      if (extraRot !== 0) c.rotate(extraRot);
      if (scaleX !== 1 || scaleY !== 1) c.scale(scaleX, scaleY);
      c.translate(-localPivot[0], -localPivot[1]);
    }
  }

  function applyBodyMatrix(c, bt, extraRot = 0, localPivot = null, extraTx = 0, extraTy = 0, scaleX = 1, scaleY = 1) {
    const bx0 = bt.basePivotX ?? bt.pivotX;
    const by0 = bt.basePivotY ?? bt.pivotY;
    c.translate(bt.pivotX + bt.tx + extraTx, bt.pivotY + bt.ty + extraTy);
    c.rotate(bt.rot);
    c.translate(-bx0, -by0);
    if (localPivot && (extraRot !== 0 || scaleX !== 1 || scaleY !== 1)) {
      c.translate(localPivot[0], localPivot[1]);
      c.rotate(extraRot);
      c.scale(scaleX, scaleY);
      c.translate(-localPivot[0], -localPivot[1]);
    }
  }

  function updatePhysics(dt, now) {
    const g = P.physicsGain;
    const vx = (P.angleX - PHYS.prevAngleX) / Math.max(dt, 0.004);
    const vy = (P.angleY - PHYS.prevAngleY) / Math.max(dt, 0.004);
    const vz = (P.angleZ - PHYS.prevAngleZ) / Math.max(dt, 0.004);
    const vbz = (P.bodyAngleZ - PHYS.prevBodyZ) / Math.max(dt, 0.004);
    PHYS.prevAngleX = P.angleX; PHYS.prevAngleY = P.angleY;
    PHYS.prevAngleZ = P.angleZ; PHYS.prevBodyZ = P.bodyAngleZ;

    // Gravity + inertia drives
    const gravHead = -(P.angleZ + P.bodyAngleZ * 0.5) * 0.032;
    stepSpring(PHYS.hairBack,  (gravHead - vx * 0.0014 - vbz * 0.003) * g, 34, 4.2, dt);
    stepSpring(PHYS.hairSide,  (gravHead * 1.15 - vx * 0.0018 - vz * 0.0025) * g, 46, 4.6, dt);
    stepSpring(PHYS.hairBangs, (gravHead * 0.55 - vx * 0.0009) * g, 62, 5.8, dt);
    stepSpring(PHYS.lopEar,    (gravHead * 1.35 - vz * 0.0032 - vy * 0.0015 + P.eyeSmile * 0.14) * g, 68, 5.0, dt);
    stepSpring(PHYS.skirt,     (-P.bodyAngleZ * 0.025 - vbz * 0.0035) * g, 30, 3.8, dt);
    stepSpring(PHYS.tail,      (P.tailWag * 0.75 - P.bodyAngleZ * 0.022 - vbz * 0.002) * g, 26, 3.4, dt);
    stepSpring(PHYS.bell,      (gravHead * 0.9 - vbz * 0.003) * g, 72, 4.5, dt);
    // 2D Under-Damped Bust Soft-Body Mass-Spring (matches langcore-live2d-studio ParamBustX / ParamBustY!)
    const bg = P.bustGain * g;
    const breathVel = Math.cos(now * 0.00185) * 0.22;
    const bustDriveX = (-(vx * 0.0065) - (vbz * 0.018) + (P.bodyAngleZ * 0.014)) * bg;
    const bustDriveY = (-(vy * 0.0075) + Math.abs(vbz) * 0.008 + breathVel * 0.35) * bg;
    stepSpring(PHYS.bustX, bustDriveX, 44, 2.7, dt);
    stepSpring(PHYS.bustY, bustDriveY, 52, 2.9, dt);
    stepSpring(PHYS.eyeJellyX, (P.eyeBallX * 0.6 + vx * 0.0006) * g, 120, 7.0, dt);
    stepSpring(PHYS.eyeJellyY, (P.eyeBallY * 0.6 + vy * 0.0006) * g, 120, 7.0, dt);
  }

  // Blink timer
  let blinkTimer = 3.2, blinkState = 0;

  function renderFrame(nowMs, cw, ch) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const t = nowMs * 0.001;
    // Special Form: 「酒桌偷瞄」 — Green-defringed original 3-frame GIF patrolling left/right behind 2K Gothic Bar Counter!
    if (currentAction === 'peek_bar') {
      const btImg = EXTRAS_IMGS['bar_table'];
      const fIdx = Math.floor(nowMs / 85) % 3;
      const pkImg = EXTRAS_IMGS[`peek_${fIdx}`] || EXTRAS_IMGS['peek_0'];
      // Fit 16:9 gothic bar counter cleanly across bottom of viewport
      const tableW = Math.min(cw * 1.02, ch * 1.95);
      const tableH = (btImg && btImg.complete && btImg.naturalWidth > 0) ? (tableW * btImg.naturalHeight / btImg.naturalWidth) : (ch * 0.34);
      const tableX = (cw - tableW) * 0.5;
      const tableY = ch - tableH;
      // Wooden bar surface top line sits at ~36% from top of bar_table.png (below candle/cake-stand tips)
      const tableSurfaceY = tableY + tableH * 0.365;

      // Draw patrolling special form BEHIND the gothic bar table:
      // Left-moving (peekDir < 0) => normal orientation (+1); Right-moving (peekDir > 0) => horizontally mirrored (-1)!
      if (pkImg && pkImg.complete && pkImg.naturalWidth > 0) {
        const pkH = Math.max(150, Math.min(ch * 0.34, tableW * 0.20));
        const pkW = pkH * (pkImg.naturalWidth / pkImg.naturalHeight);
        const patrolHalf = tableW * 0.26;
        const cxPeek = cw * 0.5 + peekPosX * patrolHalf;
        const bobY = Math.abs(Math.sin(t * 9.5)) * (pkH * 0.075);
        // Place her so her face + eyes + mouth peek clearly right over the wooden bar edge!
        const cyPeekBottom = tableSurfaceY + pkH * 0.24 - bobY;
        ctx.save();
        ctx.translate(cxPeek, cyPeekBottom - pkH * 0.5);
        ctx.scale(peekDir > 0 ? -1 : 1, 1);
        ctx.drawImage(pkImg, -pkW * 0.5, -pkH * 0.5, pkW, pkH);
        ctx.restore();
      }
      // Draw 2K Gothic Bar Counter in FOREGROUND (unless user explicitly hid it)
      if (isBarTableVisible() && btImg && btImg.complete && btImg.naturalWidth > 0) {
        ctx.drawImage(btImg, tableX, tableY, tableW, tableH);
      }
      return;
    }
    const breath = Math.sin(t * 1.85);
    const lt = getLowerTransform();
    const bt = getBodyTransform(breath, lt);
    const ht = getHeadTransform(bt);

    // Fit 1752x2336 model cleanly into viewport
    const fitScale = Math.min((cw * 0.92) / RIG.canvasWidth, (ch * 0.94) / RIG.canvasHeight) * camZoom;
    const ox = cw * 0.5 - (RIG.canvasWidth * 0.5) * fitScale + camPanX;
    const oy = ch * 0.52 - (RIG.canvasHeight * 0.5) * fitScale + camPanY;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(fitScale, fitScale);
    if (actionHopY !== 0 || actionSquashX !== 1 || actionSquashY !== 1 || actionShiftX !== 0) {
      const ancX = RIG.canvasWidth * 0.5;
      const ancY = 1950;
      ctx.translate(ancX + actionShiftX, ancY + actionHopY);
      ctx.scale(actionSquashX, actionSquashY);
      ctx.translate(-ancX, -ancY);
    }

    const byId = RIG.parts;

    function isFaceHidden(id) {
      return visibilityMap[id] === false;
    }

    // Helper: render clipped group (mask + children) using clipCanvas source-in
    function drawMaskedGroup(maskPart, maskTransformFn, children) {
      if (!maskPart || !visibilityMap[maskPart.id] || isFaceHidden(maskPart.id)) return;
      clipCtx.setTransform(1, 0, 0, 1, 0, 0);
      clipCtx.clearRect(0, 0, RIG.canvasWidth, RIG.canvasHeight);
      drawPartWithTransform(clipCtx, maskPart, maskTransformFn, 1.0);
      clipCtx.globalCompositeOperation = 'source-atop';
      for (const ch of children) {
        if (!ch.part || !visibilityMap[ch.part.id] || isFaceHidden(ch.part.id)) continue;
        drawPartWithTransform(clipCtx, ch.part, ch.fn, ch.alpha ?? 1.0);
      }
      clipCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(clipCanvas, 0, 0);
    }

    // 1. Tail (z=0, anchored to Lower Body hips + gentle organic S-wave wag!)
    const tailIdle = Math.sin(t * 2.1) * 0.06;
    const tailRot = Math.max(-0.18, Math.min(0.22, PHYS.tail.x * 0.20 + tailIdle));
    drawPartWithTransform(ctx, byId['tail'], (c, p) =>
      applyBodyMatrix(c, lt, tailRot, p.pivot)
    );

    // 2. Back hair (z=1, negative 3D depth parallax behind cranium + heavy pendulum sway)
    drawPartWithTransform(ctx, byId['back_hair'], (c, p) =>
      applyHeadMatrix(c, ht, -0.68, -0.52, PHYS.hairBack.x * 0.14, p.pivot, (1.0 + Math.abs(ht.nx) * 0.03) * actionHairSpreadX, 1.0 - ht.ny * 0.03, 0, actionHairLagY)
    );

    // 3. Arms (z=2..3, shoulder-pivoted behind torso/skirt -> naturally tucks behind back in 图一 & diagonal high-tension reach in 图二!)
    const armBreath = breath * 0.015;
    const armRAngle = Math.max(-0.56, Math.min(1.78, P.armR * 0.24 + actionArmR)) + armBreath;
    const armLAngle = Math.max(-0.56, Math.min(1.52, P.armL * 0.24 + actionArmL)) + armBreath;
    const walkArmDepthR = walkMix * (-Math.sin(walkPhase) * 0.045);
    const walkArmDepthL = walkMix * (Math.sin(walkPhase) * 0.045);
    const armRStretch = 1.0 + cheerMix * 0.09 + walkArmDepthR;
    const armLStretch = 1.0 + cheerMix * 0.05 + walkArmDepthL;
    const behindTuck = (currentAction === 'smile_behind') ? 46 : 0;
    if (!CUSTOM_ARM_R_ACTIONS.has(currentAction)) {
      drawPartWithTransform(ctx, byId['arm_R'], (c, p) =>
        applyBodyMatrix(c, bt, armRAngle, p.pivot, -cheerMix * 8 + behindTuck, -cheerMix * 6, armRStretch, armRStretch)
      );
    } else if (currentAction === 'cheers_dizzy' || currentAction === 'cheers_happy') {
      const isHappy = currentAction === 'cheers_happy';
      const toastRot = isHappy ? (Math.sin(t * 5.2) * 0.11 + 0.14) : (Math.sin(t * 2.8) * 0.08 + 0.04);
      drawPartWithTransform(ctx, byId['arm_cheers_R'], (c, p) =>
        applyBodyMatrix(c, bt, toastRot, [698, 668])
      );
    } else if (currentAction === 'panic_claws') {
      drawPartWithTransform(ctx, byId['arm_claw_R'], (c, p) =>
        applyBodyMatrix(c, bt, Math.sin(t * 22) * 0.055 + 0.04, [698, 668])
      );
    } else if (currentAction === 'dizzy_flail') {
      const fl = Math.sin(t * 13.0);
      drawPartWithTransform(ctx, byId['arm_fist_R'], (c, p) =>
        applyBodyMatrix(c, bt, fl * 0.14 + 0.06, [698, 668])
      );
    } else if (currentAction === 'vibe_pump') {
      const beat = Math.sin(t * 5.6);
      drawPartWithTransform(ctx, byId['arm_fist_R'], (c, p) =>
        applyBodyMatrix(c, bt, beat * 0.18 + 0.22, [698, 668])
      );
    } else if (currentAction === 'sway_pump') {
      drawPartWithTransform(ctx, byId['arm_fist_R'], (c, p) =>
        applyBodyMatrix(c, bt, swayFistRRot, [698, 668], -4, swayFistRTy)
      );
    } else if (currentAction === 'smile_behind' || currentAction === 'hands_behind' || currentAction === 'tipsy_smug') {
      drawPartWithTransform(ctx, byId['arm_behind_R'], (c, p) =>
        applyBodyMatrix(c, bt, armBreath * 0.6, [698, 668])
      );
    }
    if (!CUSTOM_ARM_L_ACTIONS.has(currentAction)) {
      drawPartWithTransform(ctx, byId['arm_L'], (c, p) =>
        applyBodyMatrix(c, bt, -armLAngle, p.pivot, cheerMix * 6 - behindTuck, cheerMix * 4, armLStretch, armLStretch)
      );
    } else if (currentAction === 'panic_claws') {
      drawPartWithTransform(ctx, byId['arm_claw_L'], (c, p) =>
        applyBodyMatrix(c, bt, -Math.sin(t * 22) * 0.055 - 0.04, [1042, 668])
      );
    } else if (currentAction === 'dizzy_flail') {
      const fl = Math.sin(t * 13.0);
      drawPartWithTransform(ctx, byId['arm_fist_L'], (c, p) =>
        applyBodyMatrix(c, bt, fl * 0.14 - 0.06, [1042, 668])
      );
    } else if (currentAction === 'vibe_pump') {
      const beat = Math.sin(t * 5.6);
      drawPartWithTransform(ctx, byId['arm_fist_L'], (c, p) =>
        applyBodyMatrix(c, bt, beat * 0.16 - 0.22, [1042, 668])
      );
    } else if (currentAction === 'sway_pump') {
      drawPartWithTransform(ctx, byId['arm_fist_L'], (c, p) =>
        applyBodyMatrix(c, bt, swayFistLRot, [1042, 668], 4, swayFistLTy)
      );
    } else if (currentAction === 'hold_glass') {
      drawPartWithTransform(ctx, byId['arm_glass_L'], (c, p) =>
        applyBodyMatrix(c, bt, -armBreath * 0.55, [1042, 668])
      );
    } else if (currentAction === 'smile_behind' || currentAction === 'hands_behind' || currentAction === 'tipsy_smug') {
      drawPartWithTransform(ctx, byId['arm_behind_L'], (c, p) =>
        applyBodyMatrix(c, bt, -armBreath * 0.6, [1042, 668])
      );
    }

    // 4a. Corrected-Direction Perspective Runway Floor + 2K Sculpted Bent-Knee Catwalk (Zero Paper-Fold!)
    if (walkMix > 0.02) {
      ctx.save();
      const cxFloor = RIG.canvasWidth * 0.5;
      const horizonY = 1860;
      const floorBotY = 2336;
      ctx.strokeStyle = 'rgba(236, 110, 155, 0.22)';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.45 * walkMix;
      for (const lane of [-1, -0.35, 0.35, 1]) {
        ctx.beginPath();
        ctx.moveTo(cxFloor + lane * 140, horizonY);
        ctx.lineTo(cxFloor + lane * 560, floorBotY);
        ctx.stroke();
      }
      // Floor bars scroll BACKWARD under her shoes (camera bottom -> horizon) as she walks FORWARD toward viewer!
      const scrollFrac = 1.0 - (((walkPhase / Math.PI) % 1 + 1) % 1);
      for (let k = 0; k < 5; k++) {
        const u = (k + scrollFrac) / 5.0;
        const persp = u * u;
        const yBar = horizonY + persp * (floorBotY - horizonY);
        const halfW = 140 + persp * 420;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.36 * walkMix;
        ctx.lineWidth = 1.5 + persp * 3.0;
        ctx.beginPath();
        ctx.moveTo(cxFloor - halfW, yBar);
        ctx.lineTo(cxFloor + halfW, yBar);
        ctx.stroke();
      }
      ctx.restore();
    }

    {
      const ws = Math.sin(walkPhase);
      const wc = Math.cos(walkPhase);
      const FLOOR_Y = 2282.0;

      // 100% Continuous 60FPS C-infinity Gaussian-Sheared Leg Mesh Deformer (ZERO frame-pop, ZERO double-shoe ghosting, ZERO paper-fold!)
      function buildSmoothLeg(sideSign, fwd, swing) {
        const part = byId[sideSign < 0 ? 'leg_R' : 'leg_L'];
        const img  = IMAGES[sideSign < 0 ? 'leg_R' : 'leg_L'];
        if (!part || !img || !img.complete || !img.naturalWidth || !visibilityMap[part.id]) return null;

        // Smooth C2 raised-cosine swing lift (0 when planted, smoothly peaks at 1.0 mid-swing)
        const lift = swing > 0 ? (0.5 - 0.5 * Math.cos(Math.min(1, swing) * Math.PI)) : 0;
        const hipY = part.pivot[1]; // 1260
        const kneeY0 = 1625.0;
        const footY0 = part.bounds.y + part.bounds.h; // ~2284
        const legLen = Math.max(100, footY0 - hipY);
        const legCx = part.bounds.x + part.bounds.w * 0.5;

        // Floor-locked vertical endpoint:
        // - When planted (lift=0): shoe stays glued to runway floor perspective (front +18px, back -14px)
        // - When swinging (lift=1): shoe rises smoothly & continuously by ~95px with zero jump!
        const targetFloorY = FLOOR_Y + walkMix * (fwd * 18.0);
        const liftY = -walkMix * lift * 96.0;
        const totalTargetLen = Math.max(legLen * 0.78, (targetFloorY + liftY) - (hipY + lt.ty));
        const baseScY = totalTargetLen / legLen;

        // Catwalk cross-step inward curve toward runway centerline
        const crossHip = walkMix * (-sideSign) * (12.0 + fwd * 14.0);
        const crossKnee = walkMix * (-sideSign) * (24.0 + fwd * 30.0 + lift * 10.0);
        const crossFoot = walkMix * (-sideSign) * (28.0 + fwd * 36.0 - lift * 6.0);
        const dim = walkMix > 0.05 && fwd < -0.05 ? (1.0 + fwd * 0.14 * walkMix) : 1.0;

        // Exact live shoe X for per-shoe contact shadow
        const shoeX = legCx + lt.tx + crossFoot;
        return {
          part, img, sideSign, fwd, lift, hipY, kneeY0, footY0, legLen, legCx,
          baseScY, crossHip, crossKnee, crossFoot, dim, shoeX, targetFloorY
        };
      }

      const rLeg = buildSmoothLeg(-1, ws, wc);
      const lLeg = buildSmoothLeg(+1, -ws, -wc);

      // Per-shoe grounded contact shadows
      if (walkMix > 0.02) {
        ctx.save();
        for (const st of [rLeg, lLeg]) {
          if (!st) continue;
          const contact = Math.max(0.22, 1.0 - st.lift * 0.72);
          ctx.globalAlpha = 0.28 * walkMix * contact;
          ctx.fillStyle = '#09070d';
          ctx.beginPath();
          ctx.ellipse(st.shoeX, st.targetFloorY - 4, 68 * (0.82 + 0.18 * contact), 14 * contact, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      function drawSmoothCatwalkLeg(st) {
        if (!st) return;
        const { part, img, sideSign, fwd, lift, hipY, kneeY0, footY0, legLen, legCx, baseScY, crossHip, crossKnee, crossFoot, dim } = st;
        const b = part.bounds;
        if (walkMix < 0.01) {
          drawPartWithTransform(ctx, part, (c, p) => applyBodyMatrix(c, lt));
          return;
        }

        const imgW = img.naturalWidth, imgH = img.naturalHeight;
        const ratioY = imgH / b.h;
        const strips = 30;
        const stripH = b.h / strips;

        // Smooth C-infinity vertical & horizontal curve along the unbroken leg (no knee cut, no frame swap!)
        function evalLegPt(yOrig) {
          // Normalized parameter t along leg from hip (0) to foot (1)
          const u = Math.max(0, Math.min(1, (yOrig - hipY) / legLen));
          // Smooth knee bump: thigh foreshortens slightly more than calf during knee-lift (smooth sine arch)
          const kneeBump = Math.sin(u * Math.PI) * (-walkMix * lift * 22.0);
          const yWarp = hipY + (yOrig - hipY) * baseScY + kneeBump;
          // Smooth quadratic Bezier horizontal catwalk S-curve: hip -> knee -> foot
          const omt = 1 - u;
          const xOff = (omt * omt) * crossHip + (2 * omt * u) * crossKnee + (u * u) * crossFoot;
          // Smooth 3D perspective width: slightly wider near lifted knee & forward foot
          const kneeNear = Math.exp(-Math.pow((yOrig - kneeY0) / 180.0, 2));
          const scX = 1.0 + walkMix * (fwd * 0.042 * u + lift * 0.045 * kneeNear);
          return { xOff, yWarp, scX };
        }

        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        applyBodyMatrix(ctx, lt);
        if (dim < 0.995) ctx.filter = `brightness(${dim.toFixed(3)})`;

        for (let i = 0; i < strips; i++) {
          const y0 = b.y + i * stripH;
          const y1 = b.y + (i + 1) * stripH;
          const p0 = evalLegPt(y0);
          const p1 = evalLegPt(y1);
          const segH = Math.max(1.0, p1.yWarp - p0.yWarp);
          const dstH = segH + 1.4;
          const scMid = (p0.scX + p1.scX) * 0.5;
          const dstW = b.w * scMid;
          const dstX0 = legCx + (b.x - legCx) * scMid + p0.xOff;
          const dstX1 = legCx + (b.x - legCx) * scMid + p1.xOff;
          const skewX = (dstX1 - dstX0) / segH;
          const srcY = i * stripH * ratioY;
          const srcH = Math.max(1, Math.min(imgH - srcY, (stripH + 0.9) * ratioY));
          ctx.save();
          ctx.translate(dstX0, p0.yWarp);
          ctx.transform(1, 0, skewX, 1, 0, 0);
          ctx.drawImage(img, 0, srcY, imgW, srcH, 0, 0, dstW, dstH);
          ctx.restore();
        }

        // Subtle soft 3D knee-bend shading cue (soft highlight on knee cap + gentle shadow under knee) while lifting
        if (lift > 0.05) {
          const kp = evalLegPt(kneeY0);
          const kx = legCx + kp.xOff;
          const ky = kp.yWarp;
          ctx.save();
          ctx.filter = 'none';
          const grad = ctx.createRadialGradient(kx, ky - 8, 6, kx, ky + 14, 58);
          grad.addColorStop(0, `rgba(255, 240, 248, ${(lift * 0.14 * walkMix).toFixed(3)})`);
          grad.addColorStop(0.55, 'rgba(30, 22, 36, 0)');
          grad.addColorStop(1, `rgba(18, 12, 24, ${(lift * 0.20 * walkMix).toFixed(3)})`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(kx, ky + 8, 44, 34, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.restore();
      }

      // Dynamic Z-order: trailing leg renders behind, forward-stepping leg renders in front
      if (rLeg && lLeg) {
        if (rLeg.fwd >= lLeg.fwd) {
          drawSmoothCatwalkLeg(lLeg);
          drawSmoothCatwalkLeg(rLeg);
        } else {
          drawSmoothCatwalkLeg(rLeg);
          drawSmoothCatwalkLeg(lLeg);
        }
      }
    }

    // 4b. Upper Body Torso & Extended Neck + Real-Time 2D Soft-Body Bust Physics Warp + Clipped Neck Shadow!
    const bustScaleY = 1.0 + breath * 0.008;
    const bxVal = Math.tanh(PHYS.bustX.x * 1.15);
    const byVal = Math.tanh(PHYS.bustY.x * 1.25);
    const bustPart = byId['body_inner'];
    const bustImg = IMAGES['body_inner'];
    if (bustPart && visibilityMap['body_inner'] && bustImg && bustImg.complete && bustImg.naturalWidth > 0) {
      const b = bustPart.bounds;
      const imgW = bustImg.naturalWidth;
      const imgH = bustImg.naturalHeight;
      const ratioY = imgH / b.h;
      // Draw neck & upper/lower torso + smooth 22-strip Gaussian soft-body bust warp (y=650..910, centered at y=788)
      ctx.save();
      applyBodyMatrix(ctx, bt, 0, bustPart.pivot, 0, 0, 1.0, bustScaleY);
      const yStart = Math.max(b.y, 650);
      const yEnd = Math.min(b.y + b.h, 910);
      const topH = Math.max(0, yStart - b.y);
      if (topH > 0) {
        // Stretch only the upper neck. The collar is the fixed edge of this transform.
        const collar = 523;
        const neckHeight = collar - b.y;
        const lift = Math.max(0, ht.pitch) * 0.94 + Math.max(0, -actionHeadDipY);
        const follow = ht.yaw * 0.53;
        ctx.save();
        ctx.translate(0, collar);
        ctx.transform(1, 0, -follow / neckHeight, 1 + lift / neckHeight, 0, 0);
        ctx.drawImage(bustImg, 0, 0, imgW, neckHeight * ratioY, b.x, -neckHeight, b.w, neckHeight);
        ctx.restore();
        const torsoHeight = topH + 1 - neckHeight;
        ctx.drawImage(bustImg, 0, (neckHeight - 1) * ratioY, imgW, (torsoHeight + 1) * ratioY,
          b.x, collar - 1, b.w, torsoHeight + 1);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const strips = 40;
      const stripH = (yEnd - yStart) / strips;
      const bustCenterX = 865.0;
      const bustCenterY = 788.0;
      const sigmaY = 70.0;
      const gaussW = (yVal) => {
        const d = (yVal - bustCenterY) / sigmaY;
        return Math.exp(-d * d * 1.35);
      };
      const warpY = (yVal) => yVal + byVal * 20.0 * gaussW(yVal);
      const warpX = (yVal) => bxVal * 16.0 * gaussW(yVal);
      for (let i = 0; i < strips; i++) {
        const y0 = yStart + i * stripH;
        const y1 = yStart + (i + 1) * stripH;
        const w0 = gaussW(y0), w1 = gaussW(y1);
        const wMid = (w0 + w1) * 0.5;
        const sx = 1.0 + byVal * 0.048 * wMid;
        const dstY0 = warpY(y0);
        const dstY1 = warpY(y1);
        const segH = Math.max(1.0, dstY1 - dstY0);
        const dstH = segH + 1.3;
        const dstX0 = bustCenterX + (b.x - bustCenterX) * sx + warpX(y0);
        const dstX1 = bustCenterX + (b.x - bustCenterX) * sx + warpX(y1);
        // Continuous horizontal shear connects strip i's bottom edge seamlessly to strip i+1's top edge (zero staircase jaggedness!)
        const skewX = (dstX1 - dstX0) / segH;
        const srcY = (y0 - b.y) * ratioY;
        const srcH = Math.max(1, Math.min(imgH - srcY, (stripH + 0.8) * ratioY));
        const dstW = b.w * sx;
        ctx.save();
        ctx.translate(dstX0, dstY0);
        ctx.transform(1, 0, skewX, 1, 0, 0);
        ctx.drawImage(bustImg, 0, srcY, imgW, srcH, 0, 0, dstW, dstH);
        ctx.restore();
      }
      const botY = yEnd - b.y;
      const botH = b.h - botY;
      if (botH > 0) {
        const srcBotY = Math.max(0, (botY - 1) * ratioY);
        ctx.drawImage(bustImg, 0, srcBotY, imgW, Math.max(1, imgH - srcBotY), b.x, yEnd - 1, b.w, botH + 1);
      }
      // Neck shadow softly layered over upper neck
      const nsPart = byId['neck_shadow'];
      const nsImg = IMAGES['neck_shadow'];
      if (nsPart && visibilityMap['neck_shadow'] && nsImg && nsImg.complete) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(nsImg, nsPart.bounds.x + P.angleX * 0.35, nsPart.bounds.y - P.angleY * 0.35, nsPart.bounds.w, nsPart.bounds.h);
        ctx.restore();
      }
      ctx.restore();
    }

    // 5. Pleated Skirt (z=7, anchored to Lower Body hips with soft cloth pendulum sway!)
    drawPartWithTransform(ctx, byId['skirt_pleated'], (c, p) =>
      applyBodyMatrix(c, lt, PHYS.skirt.x * 0.14 + (P.bodyAngleZ * Math.PI / 180) * 0.18, p.pivot, 0, 0, 1 + Math.abs(PHYS.skirt.x)*0.025, 1)
    );

    // 6. Cross Waist Belt (z=8, bridges waist seam smoothly with half upper-body rotation!)
    const waistBt = { ...lt, pivotX: bt.pivotX, pivotY: bt.pivotY, basePivotX: bt.basePivotX, basePivotY: bt.basePivotY, rot: lt.rot + (bt.rot - lt.rot) * 0.5, tx: bt.tx * 0.5, ty: bt.ty * 0.35 };
    drawPartWithTransform(ctx, byId['body_waist_belt'], (c, p) => applyBodyMatrix(c, waistBt));

    // 7. Sailor Capelet Collar (z=8, chest breathing + bounce inertia)
    drawPartWithTransform(ctx, byId['jacket_torso'], (c, p) =>
      applyBodyMatrix(c, bt, bxVal * 0.018, p.pivot, P.angleX * 0.14 + bxVal * 5.5, -breath * 2.0 + byVal * 9.5 + actionCollarTy, 1 + byVal * 0.015, 1 + breath * 0.006 + byVal * 0.025)
    );

    // 8. Hanging Silver Bell (z=9, lively bounce + vertical foreshortening + jingle swing!)
    drawPartWithTransform(ctx, byId['ribbon_chest'], (c, p) =>
      applyBodyMatrix(c, bt, PHYS.bell.x * 0.18 + bxVal * 0.12 + actionBellRot, p.pivot, P.angleX * 0.16 + bxVal * 7.5, -breath * 2.0 + byVal * 11.0 + actionBellTy, 1.0 + (1.0 - actionBellScY) * 0.35, actionBellScY)
    );

    // 9. Long Floppy Pink Lop Ears (z=10..11, 3D asymmetric near/far foreshortening + spring bounce!)
    const extraEarLift = currentAction === 'soul_drain' ? 0.34
      : (currentAction === 'panic_claws' ? (0.30 + Math.sin(t * 16) * 0.07)
      : ((currentAction === 'tipsy_smug' || currentAction === 'smile_behind') ? 0.26
      : (currentAction === 'vibe_pump' ? (0.18 + Math.sin(t * 9) * 0.05) : 0)));
    const earPerk = (actionEarOverride !== null)
      ? actionEarOverride
      : (P.eyeSmile * 0.09 + cheerMix * 0.16 + extraEarLift + Math.sin(t * (2.4 + cheerMix * 3.0)) * (0.018 + cheerMix * 0.025));
    const nx = ht.nx, ny = ht.ny;
    // R is viewer-left (near when nx>0, far when nx<0); L is viewer-right (far when nx>0, near when nx<0)
    const earRScX = 1.0 + nx * 0.07 - Math.max(0, -nx) * 0.12;
    const earLScX = 1.0 - nx * 0.07 - Math.max(0, nx) * 0.12;
    drawBendyEar(ctx, byId['head_fin_R'], true,  PHYS.lopEar.x * 0.16 - earPerk, actionEarBend, ht, earRScX, 1.0 - ny * 0.04, nx * 8, -nx * ny * 6);
    drawBendyEar(ctx, byId['head_fin_L'], false, PHYS.lopEar.x * 0.16 + earPerk, actionEarBend, ht, earLScX, 1.0 - ny * 0.04, nx * 8, nx * ny * 6);

    // 10. Asymmetric Ribbed Demon Horns (z=12..13, 3D crown perspective: pitch moves horns down when looking down, back when looking up!)
    const hornRScX = 1.0 + nx * 0.08 - Math.max(0, -nx) * 0.14;
    const hornLScX = 1.0 - nx * 0.08 - Math.max(0, nx) * 0.14;
    const hornPitchScY = 1.0 - ny * 0.12;
    drawPartWithTransform(ctx, byId['prop_hat_horn_R'], (c, p) =>
      applyHeadMatrix(c, ht, -0.35, -0.58, -nx * 0.05, p.pivot, hornRScX, hornPitchScY, Math.max(0, -nx) * 12, -nx * ny * 6)
    );
    drawPartWithTransform(ctx, byId['prop_hat_horn_L'], (c, p) =>
      applyHeadMatrix(c, ht, -0.35, -0.58, -nx * 0.05, p.pivot, hornLScX, hornPitchScY, -Math.max(0, nx) * 12, nx * ny * 6)
    );

    // 11. Clean Face Base + Dynamic Bangs Cast Shadow + Subtle Tipsy Rosy Flush (z=14, 9-Axis 3D chin/cheek perspective!)
    if (!isFaceHidden('face_base')) {
      const facePiv = [RIG.headPivot[0], 390];
      const faceSkewX = nx * 0.048;
      const faceSkewY = nx * ny * 0.018;
      const faceScY = 1.0 - Math.max(0, ny) * 0.055;
      clipCtx.setTransform(1, 0, 0, 1, 0, 0);
      clipCtx.clearRect(0, 0, RIG.canvasWidth, RIG.canvasHeight);
      drawPartWithTransform(clipCtx, byId['face_base'], (c, p) =>
        applyHeadMatrix(c, ht, 0.34, 0.28, 0, facePiv, 1.0, faceScY, 0, Math.max(0, ny) * 4, faceSkewX, faceSkewY), 1.0);
      clipCtx.globalCompositeOperation = 'source-atop';
      if (byId['hair_bangs'] && visibilityMap['hair_bangs'] && !isFaceHidden('hair_bangs')) {
        drawPartWithTransform(clipCtx, byId['hair_bangs'], (c, p) => {
          applyHeadMatrix(c, ht, 0.68, 0.34, PHYS.hairBangs.x * 0.08, [RIG.headPivot[0], 195], 1.0, 1.0 - ny * 0.085, 0, 0, nx * 0.03, nx * ny * 0.018);
          c.translate(P.angleX * 0.45, 11 - ny * 5);
          c.filter = 'brightness(0.15) opacity(0.11)';
        }, 1.0);
      }
      clipCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(clipCanvas, 0, 0);
    }

    const activeOverlayId = EXPR_OVERLAY_MAP[currentExpr] || ((currentExpr === 'neutral' && ACTION_EXPR_MAP[currentAction]) ? ACTION_EXPR_MAP[currentAction] : null);
    const useOverlay = Boolean(activeOverlayId && byId[activeOverlayId] && visibilityMap[activeOverlayId] && !activeVowel);

    // 12-15. Facial features: either dedicated 2K Expression Overlay (惊讶/高兴/嫌弃/渴望/就是这个~大笑) or full parametric rig
    if (useOverlay) {
      drawPartWithTransform(ctx, byId[activeOverlayId], (c, p) => {
        const isCheerFace = activeOverlayId === 'expr_cheer';
        const isBounce = activeOverlayId === 'expr_vibe_pump' || activeOverlayId === 'expr_cheers_happy' || currentExpr === 'happy';
        const isPanic = activeOverlayId === 'expr_panic_claws' || activeOverlayId === 'expr_dizzy_flail' || currentExpr === 'surprised';
        const bounceY = isCheerFace ? Math.sin(t * 9.5) * 3.2 : (isBounce ? Math.sin(t * 7.8) * 2.4 : (isPanic ? Math.sin(t * 24) * 1.6 : 0));
        const laughScaleY = isCheerFace ? (1.0 + Math.sin(t * 9.5) * 0.045) : (activeOverlayId === 'expr_vibe_pump' ? (1.0 + Math.sin(t * 5.6) * 0.025) : 1.0);
        const ovScX = 1.0 - Math.abs(nx) * 0.09;
        const ovScY = laughScaleY * (1.0 - Math.abs(ny) * 0.07);
        applyHeadMatrix(c, ht, 1.05, 0.78, 0, [RIG.headPivot[0], 410], ovScX, ovScY, 0, bounceY, nx * 0.02, nx * ny * 0.022);
      }, 1.0);
    } else {
    // 12. Nose (z=15, highest positive 3D front-of-sphere parallax!)
    if (!isFaceHidden('nose')) {
      drawPartWithTransform(ctx, byId['nose'], (c, p) => applyHeadMatrix(c, ht, 1.38, 0.95));
    }

    // 13. Eyes (R = viewer's left cross eye, L = viewer's right magenta eye)
    function renderEye(side) {
      const open = Math.max(0, Math.min(1, side === 'R' ? P.eyeROpen : P.eyeLOpen));
      const openAlpha = open < 0.16 ? 0 : Math.min(1, (open - 0.16) / 0.18);
      const closedAlpha = open > 0.34 ? 0 : Math.min(1, (0.34 - open) / 0.20);
      const eyeCenter = side === 'R' ? RIG.eyeRCenter : RIG.eyeLCenter;
      const scleraPart = byId[`eye_${side}_sclera`];
      const closedPart = byId[`eye_${side}_closed`];
      // Lock blink convergence line to closed-eye vertical midpoint so upper & lower lids meet seamlessly
      const blinkY = closedPart ? closedPart.pivot[1] : (eyeCenter[1] + 18);
      const blinkPivot = [eyeCenter[0], blinkY];
      const scleraTop = scleraPart ? scleraPart.bounds.y : (eyeCenter[1] - 58);
      const scleraBot = scleraPart ? (scleraPart.bounds.y + scleraPart.bounds.h) : (eyeCenter[1] + 58);
      const gazeX = P.eyeBallX * 10;
      const gazeY = -P.eyeBallY * 8;
      const jellyX = PHYS.eyeJellyX.x * 2.2;
      const jellyY = -PHYS.eyeJellyY.x * 2.0;
      const lidScaleY = 0.18 + 0.82 * open;
      // True 3D 9-Axis Asymmetric Eye Perspective:
      // sideSign = -1 for R (viewer-left), +1 for L (viewer-right)
      const sideSign = side === 'R' ? -1 : 1;
      // Far eye (nx * sideSign > 0) compresses horizontally & shifts slightly inward toward cheek edge; near eye stays wide
      const isFarAmt = Math.max(0, nx * sideSign);
      const isNearAmt = Math.max(0, -nx * sideSign);
      const eyePerspX = 1.0 - isFarAmt * 0.18 + isNearAmt * 0.02;
      const eyePerspY = 1.0 - Math.abs(ny) * 0.07 - isFarAmt * 0.03;
      // True 3D spherical latitude arc: when turning right+up (↗), near eye (R, sideSign=-1) rises (-Y), far eye (L, sideSign=+1) drops (+Y)
      const eyeArcX = -isFarAmt * sideSign * 10.0 + isNearAmt * sideSign * 2.0;
      const eyeArcY = sideSign * nx * ny * 6.5;
      const eyeSkewY = nx * ny * 0.028;
      // Exact upward follow of lower eyelid line matching sclera bottom edge displacement (keeps crisp ink thickness!)
      const lowerLidDy = (blinkY - scleraBot) * (1 - lidScaleY) - P.eyeSmile * 6;
      const creaseDy = (blinkY - scleraTop) * (1 - lidScaleY) * 0.68;

      if (openAlpha > 0.01) {
        drawMaskedGroup(
          scleraPart,
          (c, p) => applyHeadMatrix(c, ht, 1.02, 0.78, 0, blinkPivot, eyePerspX, lidScaleY * eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY),
          [
            {
              part: byId[`eye_${side}_iris`],
              fn: (c, p) => {
                // Keep iris natural roundness while foreshortening with 3D eye sphere
                applyHeadMatrix(c, ht, 1.08, 0.82, 0, blinkPivot, eyePerspX, (0.88 + 0.12 * open) * eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
                c.translate(gazeX, gazeY);
              },
              alpha: openAlpha
            },
            {
              part: byId[`eye_${side}_highlight_sub`],
              fn: (c, p) => {
                applyHeadMatrix(c, ht, 1.08, 0.82, 0, blinkPivot, eyePerspX, eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
                c.translate(gazeX + jellyX * 1.15, gazeY + jellyY * 1.15);
              },
              alpha: openAlpha
            },
            {
              part: byId[`eye_${side}_highlight_main`],
              fn: (c, p) => {
                applyHeadMatrix(c, ht, 1.08, 0.82, 0, blinkPivot, eyePerspX, eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
                c.translate(gazeX + jellyX, gazeY + jellyY);
              },
              alpha: openAlpha
            },
            {
              part: byId[`eye_${side}_starry`],
              fn: (c, p) => {
                applyHeadMatrix(c, ht, 1.08, 0.82, Math.sin(t * 4) * 0.06, blinkPivot, eyePerspX, eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
                c.translate(gazeX, gazeY);
              },
              alpha: openAlpha * P.starry
            }
          ]
        );
        if (!isFaceHidden(`eye_${side}_lashes_lower`)) {
          drawPartWithTransform(ctx, byId[`eye_${side}_lashes_lower`], (c, p) => {
            applyHeadMatrix(c, ht, 1.04, 0.79, 0, blinkPivot, eyePerspX, eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
            c.translate(0, lowerLidDy);
          }, openAlpha);
        }
        if (!isFaceHidden(`eye_${side}_lashes_upper`)) {
          drawPartWithTransform(ctx, byId[`eye_${side}_lashes_upper`], (c, p) => {
            applyHeadMatrix(c, ht, 1.06, 0.80, 0, blinkPivot, eyePerspX, lidScaleY * eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
          }, openAlpha);
        }
        if (!isFaceHidden(`eye_${side}_crease`)) {
          drawPartWithTransform(ctx, byId[`eye_${side}_crease`], (c, p) => {
            applyHeadMatrix(c, ht, 1.04, 0.79, 0, blinkPivot, eyePerspX, eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY);
            c.translate(0, creaseDy);
          }, openAlpha);
        }
      }
      if (closedAlpha > 0.01 && !isFaceHidden(`eye_${side}_closed`)) {
        drawPartWithTransform(ctx, closedPart, (c, p) =>
          applyHeadMatrix(c, ht, 1.06, 0.80, 0, blinkPivot, eyePerspX, eyePerspY, eyeArcX, eyeArcY, 0, eyeSkewY)
        , closedAlpha);
      }
    }
    renderEye('R');
    renderEye('L');

    // 14. Mouth (Closed vs Pout vs Stencil-Clipped Open AIUEO!)
    const mOpen = Math.max(0, Math.min(1, P.mouthOpen));
    const mForm = Math.max(-1, Math.min(1, P.mouthForm));
    const usePout = mOpen > 0.12 && mForm < -0.55;
    const closedMAlpha = mOpen < 0.18 ? 1.0 - mOpen / 0.18 : 0;
    const openMAlpha = mOpen > 0.10 ? Math.min(1, (mOpen - 0.10) / 0.18) : 0;
    const mc = RIG.mouthCenter;

    const mPerspX = 1.0 - Math.abs(nx) * 0.12;
    const mPerspY = 1.0 - Math.abs(ny) * 0.08;
    const mSkewY = nx * ny * 0.025;
    if (closedMAlpha > 0.01 && !isFaceHidden('mouth_closed')) {
      drawPartWithTransform(ctx, byId['mouth_closed'], (c, p) =>
        applyHeadMatrix(c, ht, 1.18, 0.86, 0, mc, (1 + mForm * 0.12) * mPerspX, mPerspY, 0, 0, 0, mSkewY)
      , closedMAlpha);
    }
    if (openMAlpha > 0.01) {
      if (usePout && !isFaceHidden('mouth_pout')) {
        const ps = 0.75 + mOpen * 0.35;
        drawPartWithTransform(ctx, byId['mouth_pout'], (c, p) =>
          applyHeadMatrix(c, ht, 1.18, 0.86, 0, mc, ps * mPerspX, ps * mPerspY, 0, 0, 0, mSkewY)
        , openMAlpha);
      } else if (!isFaceHidden('mouth_cavity')) {
        const cavB = byId['mouth_cavity'].bounds;
        const upperLipPivot = [cavB.x + cavB.w * 0.5, cavB.y + 6];
        const sx = (0.88 + Math.max(0, mForm) * 0.20) * mPerspX;
        const sy = (0.32 + mOpen * 0.68) * mPerspY;
        const teethSy = (0.58 + mOpen * 0.42) * mPerspY;
        drawMaskedGroup(
          byId['mouth_cavity'],
          (c, p) => applyHeadMatrix(c, ht, 1.18, 0.86, 0, upperLipPivot, sx, sy, 0, 0, 0, mSkewY),
          [
            { part: byId['mouth_tongue'], fn: (c, p) => applyHeadMatrix(c, ht, 1.18, 0.86, 0, upperLipPivot, sx, sy, 0, 0, 0, mSkewY), alpha: openMAlpha },
            { part: byId['mouth_teeth'],  fn: (c, p) => applyHeadMatrix(c, ht, 1.18, 0.86, 0, upperLipPivot, sx, teethSy, 0, 0, 0, mSkewY), alpha: openMAlpha }
          ]
        );
        drawPartWithTransform(ctx, byId['mouth_lip_open'], (c, p) =>
          applyHeadMatrix(c, ht, 1.18, 0.86, 0, upperLipPivot, sx, sy, 0, 0, 0, mSkewY)
        , openMAlpha);
      }
    }

    // 15. Brows (base pass, synced with 3D eye perspective)
    for (const [bId, bSign] of [['brow_R', -1], ['brow_L', 1]]) {
      if (!isFaceHidden(bId)) {
        const bFar = Math.max(0, nx * bSign);
        const bScX = 1.0 - bFar * 0.20;
        const bArcX = -bFar * bSign * 9.0;
        const bArcY = bSign * nx * ny * 6.0;
        drawPartWithTransform(ctx, byId[bId], (c, p) => {
          applyHeadMatrix(c, ht, 1.05, 0.82, 0, p.pivot, bScX, 1.0, bArcX, bArcY, 0, nx * ny * 0.026);
          c.translate(0, -P.browY * 14);
        });
      }
    }
    } // end !useOverlay

    // 16-17. Unified Crown + Cheek Side Locks (z=42..44): share identical 3D crown matrix at temple join so outer contour NEVER notches on yaw/pitch!
    const crownPiv = [RIG.headPivot[0], 195];
    const crownScX = 1.0 + Math.abs(nx) * 0.01;
    const crownScY = 1.0 - ny * 0.085;
    const crownKx = nx * 0.03;
    const crownKy = nx * ny * 0.018;
    function applyUnifiedHairMatrix(c, extraRot, rotPiv) {
      applyHeadMatrix(c, ht, 0.68, 0.34, PHYS.hairBangs.x * 0.06, crownPiv, crownScX, crownScY, 0, 0, crownKx, crownKy);
      if (extraRot && rotPiv) {
        c.translate(rotPiv[0], rotPiv[1]);
        c.rotate(extraRot);
        c.translate(-rotPiv[0], -rotPiv[1]);
      }
    }
    if (!isFaceHidden('hair_side_R')) {
      drawPartWithTransform(ctx, byId['hair_side_R'], (c, p) =>
        applyUnifiedHairMatrix(c, PHYS.hairSide.x * 0.11, [668, 290])
      );
    }
    if (!isFaceHidden('hair_side_L')) {
      drawPartWithTransform(ctx, byId['hair_side_L'], (c, p) =>
        applyUnifiedHairMatrix(c, PHYS.hairSide.x * 0.11, [1068, 290])
      );
    }
    if (!isFaceHidden('hair_bangs')) {
      drawPartWithTransform(ctx, byId['hair_bangs'], (c, p) =>
        applyUnifiedHairMatrix(c, 0, null)
      );
    }

    // 18. Anime Harmony Pass: Translucent Brows (0.68) & Upper Lashes (0.26) Over Bangs!
    if (!useOverlay) {
      for (const [bId, bSign] of [['brow_R', -1], ['brow_L', 1]]) {
        if (!isFaceHidden(bId)) {
          const bFar = Math.max(0, nx * bSign);
          const bScX = 1.0 - bFar * 0.20;
          const bArcX = -bFar * bSign * 9.0;
          const bArcY = bSign * nx * ny * 6.0;
          drawPartWithTransform(ctx, byId[bId], (c, p) => {
            applyHeadMatrix(c, ht, 1.05, 0.82, 0, p.pivot, bScX, 1.0, bArcX, bArcY, 0, nx * ny * 0.026);
            c.translate(0, -P.browY * 14);
          }, 0.68);
        }
      }
      for (const side of ['R', 'L']) {
        const open = side === 'R' ? P.eyeROpen : P.eyeLOpen;
        if (open > 0.25 && !isFaceHidden(`eye_${side}_lashes_upper`)) {
          const sideSign = side === 'R' ? -1 : 1;
          const isFarAmt = Math.max(0, nx * sideSign);
          const isNearAmt = Math.max(0, -nx * sideSign);
          const eyePerspX = 1.0 - isFarAmt * 0.18 + isNearAmt * 0.02;
          const eyePerspY = 1.0 - Math.abs(ny) * 0.07 - isFarAmt * 0.03;
          const eyeArcX = -isFarAmt * sideSign * 10.0 + isNearAmt * sideSign * 2.0;
          const eyeArcY = sideSign * nx * ny * 6.5;
          const eyeCenter = side === 'R' ? RIG.eyeRCenter : RIG.eyeLCenter;
          const cl = byId[`eye_${side}_closed`];
          const bp = [eyeCenter[0], cl ? cl.pivot[1] : (eyeCenter[1] + 18)];
          drawPartWithTransform(ctx, byId[`eye_${side}_lashes_upper`], (c, p) =>
            applyHeadMatrix(c, ht, 1.06, 0.80, 0, bp, eyePerspX, (0.18 + 0.82 * open) * eyePerspY, eyeArcX, eyeArcY, 0, nx * ny * 0.028)
          , 0.26);
        }
      }
    }

    // 19. Foreground Props Crossing In Front of Chin/Chest (Soul-Drain Waterfall Stream & Drink-Shot Hand/Glass)
    if (useOverlay && activeOverlayId === 'expr_soul_drain') {
      ctx.save();
      applyHeadMatrix(ctx, ht, 1.05, 0.78, 0, [RIG.headPivot[0], 460], 1.0 - Math.abs(nx) * 0.09, (1.0 + Math.sin(t * 10.5) * 0.015) * (1.0 - Math.abs(ny) * 0.07), 0, 0, nx * 0.02, nx * ny * 0.022);
      // Clip to below mouth (y >= 460) so the black comic stream pours cleanly over collar & skirt without duplicating eyes above bangs
      ctx.beginPath();
      ctx.rect(760, 460, 220, 920);
      ctx.clip();
      const sdPart = byId['expr_soul_drain'];
      const sdImg = IMAGES['expr_soul_drain'];
      if (sdPart && sdImg && sdImg.complete) {
        ctx.drawImage(sdImg, sdPart.bounds.x, sdPart.bounds.y, sdPart.bounds.w, sdPart.bounds.h);
      }
      ctx.restore();
    }
    if (currentAction === 'drink_shot') {
      const gulp = Math.sin(t * 4.2);
      drawPartWithTransform(ctx, byId['arm_drink_R'], (c, p) =>
        applyBodyMatrix(c, bt, gulp * 0.045 - 0.02, [680, 665])
      );
    }
    if (currentAction === 'hold_mic') {
      drawPartWithTransform(ctx, byId['arm_mic_R'], (c, p) =>
        applyBodyMatrix(c, bt, armBreath * 0.45, [698, 668])
      );
    }

    ctx.restore();

    // Optional 2K Gothic Bar Counter Foreground when toggled ON during normal Live2D actions
    if (isBarTableVisible()) {
      const btImg = EXTRAS_IMGS['bar_table'];
      if (btImg && btImg.complete && btImg.naturalWidth > 0) {
        const tableW = Math.min(cw * 1.02, ch * 1.95);
        const tableH = tableW * btImg.naturalHeight / btImg.naturalWidth;
        const tableX = (cw - tableW) * 0.5;
        const tableY = ch - tableH;
        ctx.drawImage(btImg, tableX, tableY, tableW, tableH);
      }
    }
  }

  function advance(now, dt, manualPose, manualFace) {
    const sAct = now * 0.001;
    let targetActArmR = 0, targetActArmL = 0;
    if (currentAction === 'hands_behind') {
      targetActArmR = -0.48 + Math.sin(sAct * 2.1) * 0.03;
      targetActArmL = -0.48 - Math.sin(sAct * 2.1) * 0.03;
      if (!manualPose) {
        TARGET.bodyAngleZ = 4.5 + Math.sin(sAct * 1.5) * 2.2;
        TARGET.angleZ = 7.5 + Math.sin(sAct * 1.5 + 0.4) * 3.0;
        TARGET.tailWag = Math.sin(sAct * 2.2) * 0.55;
      }
    } else if (currentAction === 'cheer') {
      // High-tension diagonal pose matching 图二: Right arm shoots high UP-LEFT (~10 o'clock), Left arm opens OUT-RIGHT (~4 o'clock)!
      targetActArmR = 1.66 + Math.sin(sAct * 6.0) * 0.09;
      targetActArmL = 0.36 + Math.sin(sAct * 6.0 + 0.8) * 0.08;
      if (!manualPose) {
        TARGET.bodyAngleZ = -11.5 + Math.sin(sAct * 4.2) * 2.8;
        TARGET.angleZ = -13.5 + Math.sin(sAct * 4.2 + 0.25) * 3.5;
        TARGET.angleY = 13.0 + Math.sin(sAct * 4.2) * 3.0;
        TARGET.angleX = 8.0 + Math.sin(sAct * 2.4) * 3.5;
        TARGET.tailWag = Math.sin(sAct * 5.4) * 0.95;
      }
    } else if (currentAction === 'catwalk') {
      walkPhase += dt * 3.45;
      const ws = Math.sin(walkPhase);
      const wc = Math.cos(walkPhase);
      targetActArmR = -ws * 0.26 - 0.06;
      targetActArmL = ws * 0.26 - 0.06;
      if (!manualPose) {
        TARGET.bodyAngleZ = ws * 7.8;
        TARGET.angleZ = -ws * 4.8;
        TARGET.angleX = ws * 6.5;
        TARGET.angleY = Math.abs(wc) * 3.5 - 1.5;
        TARGET.tailWag = Math.sin(walkPhase - 0.6) * 0.72;
      }
      PHYS.bustY.v += wc * dt * 18.0 * P.bustGain;
      PHYS.lopEar.v += wc * dt * 8.0;
      PHYS.skirt.v -= ws * dt * 9.0;
    } else if (currentAction === 'cheers_dizzy') {
      targetActArmL = 0.06 + Math.sin(sAct * 2.1) * 0.05;
      if (!manualPose) {
        TARGET.bodyAngleZ = Math.sin(sAct * 1.6) * 5.2;
        TARGET.angleZ = Math.sin(sAct * 1.6 + 0.5) * 7.5;
        TARGET.angleX = Math.sin(sAct * 1.2) * 8.0;
        TARGET.angleY = 3.0 + Math.sin(sAct * 2.4) * 3.0;
        TARGET.tailWag = Math.sin(sAct * 2.4) * 0.65;
      }
    } else if (currentAction === 'drink_shot') {
      targetActArmL = -0.46;
      if (!manualPose) {
        TARGET.bodyAngleZ = -2.5 + Math.sin(sAct * 3.6) * 1.6;
        TARGET.angleZ = -3.0 + Math.sin(sAct * 3.6) * 2.0;
        TARGET.angleY = 12.0 + Math.sin(sAct * 4.2) * 4.5;
        TARGET.angleX = 2.0;
        TARGET.tailWag = Math.sin(sAct * 3.2) * 0.45;
      }
    } else if (currentAction === 'cheers_happy') {
      targetActArmL = -0.48;
      if (!manualPose) {
        TARGET.bodyAngleZ = Math.sin(sAct * 3.2) * 6.5;
        TARGET.angleZ = Math.sin(sAct * 3.2 + 0.3) * 9.5;
        TARGET.angleY = 5.0 + Math.abs(Math.sin(sAct * 5.2)) * 5.0;
        TARGET.tailWag = Math.sin(sAct * 4.5) * 0.85;
      }
      PHYS.bustY.v += Math.cos(sAct * 5.2) * dt * 10.0 * P.bustGain;
    } else if (currentAction === 'dizzy_flail') {
      if (!manualPose) {
        TARGET.bodyAngleZ = Math.sin(sAct * 6.5) * 5.5;
        TARGET.angleZ = Math.sin(sAct * 6.5 + 0.4) * 8.5;
        TARGET.angleY = -16.0 + Math.sin(sAct * 11.0) * 3.5;
        TARGET.angleX = Math.sin(sAct * 5.5) * 9.0;
        TARGET.tailWag = Math.sin(sAct * 7.0) * 0.9;
      }
      PHYS.bustX.v += Math.cos(sAct * 6.5) * dt * 14.0 * P.bustGain;
    } else if (currentAction === 'tipsy_smug') {
      targetActArmR = -0.50;
      targetActArmL = -0.50;
      if (!manualPose) {
        TARGET.bodyAngleZ = Math.sin(sAct * 1.5) * 3.2;
        TARGET.angleZ = Math.sin(sAct * 1.5 + 0.4) * 5.0;
        TARGET.angleY = 2.0 + Math.sin(sAct * 2.0) * 2.0;
        TARGET.tailWag = Math.sin(sAct * 2.8) * 0.65;
      }
    } else if (currentAction === 'panic_claws') {
      if (!manualPose) {
        TARGET.bodyAngleZ = Math.sin(sAct * 12.0) * 3.8;
        TARGET.angleZ = Math.sin(sAct * 14.0) * 6.5;
        TARGET.angleX = Math.sin(sAct * 10.0) * 7.5;
        TARGET.angleY = -6.0 + Math.sin(sAct * 16.0) * 3.0;
        TARGET.tailWag = Math.sin(sAct * 11.0) * 0.95;
      }
      PHYS.bustY.v += Math.sin(sAct * 22.0) * dt * 14.0 * P.bustGain;
    } else if (currentAction === 'vibe_pump') {
      if (!manualPose) {
        const vb = Math.sin(sAct * 5.6);
        TARGET.bodyAngleZ = vb * 9.5;
        TARGET.angleZ = vb * 11.0;
        TARGET.angleY = 6.0 + Math.abs(Math.cos(sAct * 5.6)) * 5.5;
        TARGET.angleX = vb * 6.0;
        TARGET.tailWag = vb * 0.85;
      }
      PHYS.bustY.v += Math.cos(sAct * 5.6) * dt * 16.0 * P.bustGain;
      PHYS.skirt.v -= Math.sin(sAct * 5.6) * dt * 10.0;
    } else if (currentAction === 'soul_drain') {
      targetActArmR = -0.34;
      targetActArmL = -0.34;
      if (!manualPose) {
        TARGET.bodyAngleZ = Math.sin(sAct * 1.2) * 1.2;
        TARGET.angleZ = Math.sin(sAct * 1.2) * 1.5;
        TARGET.angleY = -4.0;
        TARGET.angleX = 0;
        TARGET.tailWag = Math.sin(sAct * 1.0) * 0.12;
      }
    } else if (currentAction === 'smile_behind') {
      // Stepped 7-frame (580ms) authentic limited-FPS 抽帧 cadence + soft bendy lop ears + 3D face pitch perspective + bouncing chest bell!
      const fi = getSteppedFrameIdx(sAct * 1000, SMILE_GIF_DURS);
      actionHopY        = [ 12,  48, -18, -28, -28, -42, -30][fi];
      actionSquashX     = [1.018, 1.042, 0.955, 0.974, 0.974, 0.988, 1.022][fi];
      actionSquashY     = [0.984, 0.960, 1.038, 1.022, 1.022, 1.012, 0.982][fi];
      actionShiftX      = 0;
      // Soft plush ear root angle + tip curl bend (-bend curls tips UP in cute U-arc, +bend drapes tips DOWN)
      actionEarOverride = [-0.26, -0.34,  0.34,  0.16,  0.12, -0.24, -0.30][fi];
      actionEarBend     = [-0.60, -0.82,  0.42,  0.18,  0.12, -0.48, -0.64][fi];
      actionHairSpreadX = [1.05, 1.02, 0.90, 1.05, 1.05, 1.04, 1.04][fi];
      actionHairLagY    = [-6, -14, 26, 12, 10, -4, -8][fi];
      // Chest silver bell & sailor collar synchronized bounce + secondary lag (zero ghosting!)
      actionCollarTy    = [-10, -16, 14, 10, 8, -6, -9][fi];
      actionBellTy      = [-12, -19, 20, 14, 11, -7, -11][fi];
      actionBellScY     = [0.84, 0.76, 1.16, 1.10, 1.06, 0.92, 0.86][fi];
      actionBellRot     = [0.07, -0.10, 0.16, -0.11, 0.08, -0.07, 0.05][fi];
      if (!manualPose) {
        // Strong 3D head pitch perspective: look DOWN on crouch (F0/F1), tilt chin UP joyfully on jump/float (F2..F4)!
        const stepPitch = [-13, -20, 17, 21, 19, 9, -4][fi];
        TARGET.lowerBodyZ = 0;
        TARGET.bodyAngleZ = 0;
        TARGET.angleZ = 0;
        TARGET.angleX = 0;
        TARGET.angleY = stepPitch;
        P.angleY = stepPitch; // Crisp stepped perspective snap (抽帧感)!
        TARGET.tailWag = [0.55, 0.72, -0.65, -0.45, -0.20, 0.30, 0.48][fi];
      }
      PHYS.bustY.v += (actionHopY < 0 ? -1 : 1) * dt * 15.0 * P.bustGain;
    } else if (currentAction === 'sway_pump') {
      // Stepped 6-frame (500ms) authentic limited-FPS 抽帧 cadence + soft bendy lop ears + asymmetric high-R / low-L fist pump!
      const fi = getSteppedFrameIdx(sAct * 1000, SWAY_GIF_DURS);
      actionHopY        = [ 22,  52, -32, -60, -44,  -8][fi];
      actionSquashX     = [1.020, 1.042, 0.978, 0.966, 0.978, 1.004][fi];
      actionSquashY     = [0.980, 0.958, 1.024, 1.036, 1.024, 0.996][fi];
      actionShiftX      = [-8, -14, 6, 12, 8, -2][fi];
      actionEarOverride = [-0.22, -0.32,  0.18,  0.38,  0.28,  0.02][fi];
      actionEarBend     = [-0.54, -0.76,  0.28,  0.52,  0.38, -0.10][fi];
      actionHairSpreadX = [1.04, 1.08, 0.94, 0.91, 0.94, 1.01][fi];
      actionHairLagY    = [-4, -12, 18, 24, 14, 2][fi];
      actionCollarTy    = [-8, -14, 12, 14, 9, -2][fi];
      actionBellTy      = [-10, -17, 17, 20, 13, -3][fi];
      actionBellScY     = [0.88, 0.80, 1.14, 1.18, 1.10, 0.96][fi];
      actionBellRot     = [-0.08, -0.14, 0.12, 0.16, 0.10, -0.02][fi];
      swayFistRRot      = [-0.04, -0.16, 0.14, 0.24, 0.18, 0.04][fi];
      swayFistRTy       = [ 6, 14, -8, -14, -10, 0][fi];
      swayFistLRot      = [0.50, 0.44, 0.58, 0.64, 0.60, 0.54][fi];
      swayFistLTy       = [10, 18, 2, -4, 0, 6][fi];
      if (!manualPose) {
        const sLB = [-8.5, -9.5, -6.5, -5.5, -6.0, -7.5][fi];
        const sBZ = [ 5.3,  4.3,  7.5,  8.3,  7.7,  6.1][fi];
        const sAZ = [-6.5, -7.3, -4.3, -3.9, -4.7, -5.9][fi];
        const sAY = [-4.0, -10.0, 10.0, 15.0, 12.0, 2.0][fi];
        TARGET.lowerBodyZ = sLB; P.lowerBodyZ = sLB;
        TARGET.bodyAngleZ = sBZ; P.bodyAngleZ = sBZ;
        TARGET.angleZ = sAZ;     P.angleZ = sAZ;
        TARGET.angleX = 4.5;
        TARGET.angleY = sAY;     P.angleY = sAY;
        TARGET.tailWag = [0.65, 0.85, -0.55, -0.80, -0.45, 0.20][fi];
      }
      PHYS.bustY.v += (actionHopY < 0 ? -1 : 1) * dt * 16.0 * P.bustGain;
    } else if (currentAction === 'peek_bar') {
      // Smooth patrol left & right behind the gothic bar counter:
      // Left-moving (peekDir = -1) => normal orientation; Right-moving (peekDir = +1) => mirrored!
      const patrolSpeed = 0.62;
      peekPosX += peekDir * patrolSpeed * dt;
      if (peekPosX <= -1.0) { peekPosX = -1.0; peekDir = 1; }
      else if (peekPosX >= 1.0) { peekPosX = 1.0; peekDir = -1; }
    }
    if (currentAction !== 'smile_behind' && currentAction !== 'sway_pump') {
      const kRst = 1 - Math.exp(-12 * dt);
      actionHopY += (0 - actionHopY) * kRst;
      actionSquashX += (1 - actionSquashX) * kRst;
      actionSquashY += (1 - actionSquashY) * kRst;
      actionShiftX += (0 - actionShiftX) * kRst;
      actionHairSpreadX += (1 - actionHairSpreadX) * kRst;
      actionHairLagY += (0 - actionHairLagY) * kRst;
      actionEarBend += (0 - actionEarBend) * kRst;
      actionBellTy += (0 - actionBellTy) * kRst;
      actionBellScY += (1 - actionBellScY) * kRst;
      actionBellRot += (0 - actionBellRot) * kRst;
      actionCollarTy += (0 - actionCollarTy) * kRst;
      actionEarOverride = null;
    }
    const kAct = 1 - Math.exp(-11 * dt);
    actionArmR += (targetActArmR - actionArmR) * kAct;
    actionArmL += (targetActArmL - actionArmL) * kAct;
    cheerMix += ((currentAction === 'cheer' ? 1 : 0) - cheerMix) * kAct;
    walkMix += ((currentAction === 'catwalk' ? 1 : 0) - walkMix) * kAct;
    actionHeadDipY += (((currentAction === 'dizzy_flail') ? 42 : 0) - actionHeadDipY) * kAct;

    // Organic auto-blink when neutral/starry/pout (paused during overlay expressions, wink, or cheer)
    const isOverlayExpr = Boolean(EXPR_OVERLAY_MAP[currentExpr]);
    if (!manualFace && !isOverlayExpr && currentExpr !== 'wink' && !ACTION_EXPR_MAP[currentAction]) {
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkState = 0.16;
        blinkTimer = 2.6 + Math.random() * 2.8;
      }
      if (blinkState > 0) {
        blinkState -= dt;
        const b = Math.abs(blinkState - 0.08) / 0.08;
        TARGET.eyeLOpen = Math.min(1, b);
        TARGET.eyeROpen = Math.min(1, b);
      } else {
        TARGET.eyeLOpen = 1; TARGET.eyeROpen = 1;
      }
    }

    // Smooth parameter interpolation
    const k = 1 - Math.exp(-10 * dt);
    for (const key of Object.keys(P)) {
      if (key === 'physicsGain' || key === 'bustGain') continue;
      P[key] += (TARGET[key] - P[key]) * k;
    }

  }
  let studioExpression;
  return {
    step({ now, dt, width, height, pixelRatio, zoom, panX, panY, visible, opacity, action, table, expression, vowel, pose, face, pointer, physics, head9Axis: useHead9Axis }) {
      head9Axis = useHead9Axis;
      dpr = pixelRatio;
      camZoom = zoom;
      camPanX = panX;
      camPanY = panY;
      visibilityMap = visible;
      layerOpacity = opacity;
      showTable = table;
      if (expression !== studioExpression) {
        studioExpression = expression;
        applyExpr(expression === 'happy-xd' ? 'happy' : expression === 'default' ? 'neutral' : expression);
      }
      if (action) {
        TARGET.lowerBodyZ = 0;
        TARGET.tailWag = 0;
        TARGET.angleX = TARGET.angleY = TARGET.angleZ = TARGET.bodyAngleX = TARGET.bodyAngleZ = 0;
        applyAction(action);
      }
      activeVowel = vowel;
      if (face) Object.assign(TARGET, face);
      if (pointer) Object.assign(TARGET, pointer);
      if (pose) Object.assign(TARGET, pose);
      P.physicsGain = physics;
      advance(now, dt, Boolean(pose), Boolean(face));
      updatePhysics(dt, now);
      renderFrame(now, width, height);
    },
  };
}
