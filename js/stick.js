/*
 * LV.01 stick figure — the simplest of the four characters.
 *
 * Head and ponytail are still cut from the original hand-drawn art (img/hero/char-lv01.png, not redrawn).
 * Everything below the neck is plain SVG strokes: one torso line, two arm lines, two leg lines. No feet,
 * shoes, ankles or hand circles, so there is no foot-angle compensation any more.
 * Coordinates are in the 1024×1536 canvas of the source PNG.
 *
 * pose(phi): phi is the walk phase in cycles (0..1), one cycle = two steps. Leg A supports the body for
 * phi 0 → .5, leg B for .5 → 1 (both legs swing ±SWING° about the vertical).
 *
 * Ground contact: the support leg is a straight line whose round end cap always touches GROUND, so the body
 * height follows from its angle (hip is highest when the leg is vertical, lowest at double support) and the
 * support foot never floats or sinks. The swing leg bends at the knee (thigh + shin) so its end clears the
 * ground by CLEAR·sin(π·u) — 0 at lift-off and touch-down, so there is no jump.
 *
 * pose(phi, t): t = time inside the skill jump (hero.js JT units, 0 → HOLD) or null while walking. The jump is a list of key poses
 * (KEYS) for the same lines — hip height, both feet, lean, both arms, head, ponytail — eased from one to the next, starting from
 * and returning to the walk pose she stopped in. The jump height itself is a transform on the SVG (hero.js).
 */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  const J = { hip: [536, 936], shoulder: [548, 662], neck: [555, 600], tie: [402, 300] };
  const GROUND = 1381;   // = anchor bbox bottom = the 82 % line on screen
  const W = 16;          // stroke width (canvas px) — matches the ink of the hand-drawn head
  const CAP = W / 2;     // round cap: the line ends this far above/below its end point
  const LEN = GROUND - CAP - J.hip[1] - 1;   // leg length (hip → end point); vertical leg stands exactly on GROUND
  const ARM = 262;       // arm length
  const SWING = 24;      // leg swing about the vertical (degrees)
  const ARM_SWING = 22, ARM_OPEN = 9;   // arms hang slightly away from the body and swing against the legs
  const CLEAR = 36;      // swing-foot clearance at mid-swing (canvas px ≈ 3 % of the figure height)
  const DEG = Math.PI / 180;
  const INK = '#151515';

  // clip polygons (canvas px) for the parts that are kept from the bitmap
  const CLIPS = {
    ponytail: '150,150 430,150 425,290 398,318 360,420 352,560 352,720 150,720',
    head:     '405,150 830,150 830,612 350,612 350,430 378,335 405,300',
  };

  // key poses of the jump. hip: hip y; a / b: foot end points of leg A / B; armA / armB: [angle from hanging, forward +, length];
  // armA is the free hand (it reaches past the head, which hides its upper part), armB holds the pencil
  const FOOT = GROUND - CAP, HAND = [770, 120], HOLD = 3.4;
  const reach = [Math.atan2(HAND[0] - J.shoulder[0], HAND[1] - J.shoulder[1]) / DEG, Math.hypot(HAND[0] - J.shoulder[0], HAND[1] - J.shoulder[1])];
  const KEYS = [
    [.50, { hip: 1078, a: [492, FOOT], b: [574, FOOT], lean: 13, armA: [-40, 250], armB: [44, 226], head: -9, tail: -6 }],   // crouch
    [.86, { hip: 1092, a: [492, FOOT], b: [574, FOOT], lean: 15, armA: [-46, 250], armB: [46, 222], head: -10, tail: -9 }],
    [1.10, { hip: 940, a: [462, 1362], b: [560, 1330], lean: 5, armA: [70, 262], armB: [40, 236], head: -8, tail: -15 }],    // push off
    [1.48, { hip: 936, a: [428, 1344], b: [618, 1196], lean: 0, armA: reach, armB: [52, 232], head: -10, tail: -8 }],        // reaching up
    [1.90, { hip: 936, a: [434, 1346], b: [614, 1206], lean: 0, armA: reach, armB: [52, 232], head: -10, tail: 6 }],         // touch
    [2.35, { hip: 938, a: [492, 1362], b: [590, 1312], lean: 3, armA: [112, 262], armB: [48, 236], head: -4, tail: 17 }],    // coming down
    [2.68, { hip: 952, a: [494, FOOT], b: [580, FOOT], lean: 5, armA: [58, 262], armB: [40, 240], head: 0, tail: 12 }],
    [2.92, { hip: 1050, a: [494, FOOT], b: [580, FOOT], lean: 11, armA: [8, 256], armB: [34, 240], head: 3, tail: -12 }],    // landing
  ];
  const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k);
  const mixPose = (p, q, k) => { const o = {}; for (const n in p) o[n] = mix(p[n], q[n], k); return o; };
  function jumpPose(walk, t) {
    let p0 = 0, a = walk;
    for (const [at, q] of [...KEYS, [HOLD, walk]]) {
      if (t < at) { const k = (t - p0) / (at - p0); return mixPose(a, q, k * k * (3 - 2 * k)); }
      p0 = at; a = q;
    }
    return walk;
  }

  const rot = (a, [x, y]) => `rotate(${a.toFixed(2)} ${x} ${y})`;
  const el = (name, attrs = {}, parent) => {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };

  // body height + both leg shapes for a phase (pure function; also used by the tests)
  function solve(phi) {
    const ph = phi - Math.floor(phi), c = Math.cos(ph * Math.PI * 2);
    const aA = SWING * c, aB = -SWING * c;                 // degrees, forward (+x) positive
    const stanceA = ph < .5, u = stanceA ? ph * 2 : ph * 2 - 1;
    const aS = stanceA ? aA : aB;
    const hipY = GROUND - CAP - LEN * Math.cos(aS * DEG);  // support end cap touches GROUND exactly
    const clr = CLEAR * Math.sin(Math.PI * u);
    const leg = (a, support) => {
      const s = Math.sin(a * DEG), k = Math.cos(a * DEG);
      if (support) return { a, end: [J.hip[0] + LEN * s, hipY + LEN * k], knee: null };
      // swing: chord d puts the end CLEAR above the ground; thigh and shin are LEN/2 each → bent forward
      const d = Math.min(LEN, (GROUND - CAP - clr - hipY) / k), h = Math.sqrt(Math.max(0, (LEN / 2) ** 2 - (d / 2) ** 2));
      const mx = J.hip[0] + (d / 2) * s, my = hipY + (d / 2) * k;
      return { a, end: [J.hip[0] + d * s, hipY + d * k], knee: [mx + h * k, my - h * s] };
    };
    return { drop: hipY - J.hip[1], hipY, stance: stanceA ? 'A' : 'B', legA: leg(aA, stanceA), legB: leg(aB, !stanceA), c };
  }

  function mount(host, src) {
    const old = host.querySelector('img');
    const svg = el('svg', { viewBox: '0 0 1024 1536', width: '100%', height: '100%', 'aria-hidden': 'true', focusable: 'false' });
    svg.style.cssText = 'display:block;overflow:visible';
    const defs = el('defs', {}, svg);
    el('image', { id: 'stick-src', href: src, width: 1024, height: 1536 }, defs);
    for (const k in CLIPS) el('polygon', { points: CLIPS[k] }, el('clipPath', { id: 'stick-c-' + k }, defs));
    const use = (parent, k) => el('use', { href: '#stick-src', 'clip-path': `url(#stick-c-${k})` }, parent);
    const g = (parent) => el('g', {}, parent);
    const line = { fill: 'none', stroke: INK, 'stroke-width': W, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

    const root = g(svg);                            // body rise / fall
    const legB = el('path', line, root), legA = el('path', line, root);
    const upper = g(root);                          // torso, arms, head: leans a little about the hip
    const armB = el('path', line, upper);
    el('path', { ...line, d: `M${J.neck[0] - 2} ${J.neck[1] - 6}L${J.hip[0]} ${J.hip[1]}` }, upper);
    const armA = el('path', line, upper);
    // the pencil stays in the front hand: eraser up-forward, tip down-back (hand-drawn look: ink outline, paper + yellow)
    const pencil = el('g', {}, upper);
    el('path', { d: 'M-15 -78H15V78L0 122L-15 78Z', fill: '#f6d65c', stroke: INK, 'stroke-width': 7, 'stroke-linejoin': 'round' }, pencil);
    el('path', { d: 'M-15 -78V-100Q0 -112 15 -100V-78Z', fill: '#f08a9b', stroke: INK, 'stroke-width': 7, 'stroke-linejoin': 'round' }, pencil);
    el('path', { d: 'M-15 78L0 122L15 78Z', fill: '#fdfcfa', stroke: INK, 'stroke-width': 5, 'stroke-linejoin': 'round' }, pencil);
    el('path', { d: 'M-3 98L0 122L3 98Z', fill: INK }, pencil);
    const head = g(upper); use(head, 'head');
    const tail = g(head); use(tail, 'ponytail');

    if (old) old.replaceWith(svg); else host.appendChild(svg);

    const f = (v) => v.toFixed(1);
    // two equal bones from (x, y) to (X, Y); side: which way the joint points (+1 = forward for a leg)
    const limb = (x, y, X, Y, len, side) => {
      const dx = X - x, dy = Y - y, d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2));
      return h < .5 ? `M${f(x)} ${f(y)}L${f(X)} ${f(Y)}` : `M${f(x)} ${f(y)}L${f(x + dx / 2 + side * h * dy / d)} ${f(y + dy / 2 - side * h * dx / d)}L${f(X)} ${f(Y)}`;
    };
    const hand = ([a, len]) => [J.shoulder[0] + len * Math.sin(a * DEG), J.shoulder[1] + len * Math.cos(a * DEG)];

    let last = '';
    function pose(phi, t = null) {
      const a = phi * Math.PI * 2, sn = Math.sin(a), k = solve(phi);
      let q = {
        hip: k.hipY, a: k.legA.end, b: k.legB.end, lean: 1.3 * sn,
        armA: [ARM_OPEN + ARM_SWING * k.c, ARM], armB: [ARM_OPEN - ARM_SWING * k.c, ARM],
        head: 1.4 * Math.sin(2 * a + .6) - .4 * sn, tail: 5.5 * Math.sin(2 * a - 1.1) + 2.5 * sn - 1.5,
      };
      if (t != null) q = jumpPose(q, t);
      const sig = Object.values(q).flat().map((v) => v.toFixed(2)).join();
      if (sig === last) return;
      last = sig;
      const drop = q.hip - J.hip[1];
      root.setAttribute('transform', `translate(0 ${f(drop)})`);      // body rise / fall; the feet are canvas points, so take it out again
      legA.setAttribute('d', limb(J.hip[0], J.hip[1], q.a[0], q.a[1] - drop, LEN, 1));
      legB.setAttribute('d', limb(J.hip[0], J.hip[1], q.b[0], q.b[1] - drop, LEN, 1));
      upper.setAttribute('transform', rot(q.lean, J.hip));
      const hA = hand(q.armA), hB = hand(q.armB);
      armA.setAttribute('d', limb(...J.shoulder, ...hA, ARM, -1));
      armB.setAttribute('d', limb(...J.shoulder, ...hB, ARM, -1));
      pencil.setAttribute('transform', `translate(${f(hB[0])} ${f(hB[1])}) rotate(${f(-40 - q.armB[0] * .3)}) scale(1.3) translate(0 -14)`);
      head.setAttribute('transform', rot(q.head, J.neck));
      tail.setAttribute('transform', rot(q.tail, J.tie));
    }
    pose(0);
    return { svg, pose };
  }

  window.StickFigure = { mount, metrics: solve, HAND, GROUND, CLEAR, SWING, LEN };
})();
