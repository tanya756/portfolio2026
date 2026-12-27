/*
 * Tanya — Always evolving. | Homepage hero LV.01 → LV.04 (shared mechanisms for all four worlds)
 *
 * One reversible GSAP ScrollTrigger scrub timeline. Its time axis is the global story progress in
 * percent (README: LV01 0–16, Portal1 16–24, LV02 24–40, …), so later levels append to the same axis.
 *
 * Everything positional (camera, door, opening mask, character split, LV.02 background, skills, tray,
 * Sketch→Pixel canvas) is a pure function of p, computed in render(p). The only tweens are the stroke
 * draws and the HUD text, so scrubbing backwards is exact.
 *
 * Shared, data-driven parts (README "Shared parameters"):
 *   WORLDS  — per stage: group name for the tray badge + its skills (LV.03/04: data only)
 *   PORTALS — per portal: window, square budget, direction, sources (hand-drawn objects …), phases
 *   SK      — skill props, flight and tray geometry
 *   layers  — css/main.css :root --z-* (one order for every world)
 */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = (t) => t * t * (3 - 2 * t);
  const hash = (i, k) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(k + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const findLast = (a, fn) => { for (let i = a.length; i--;) if (fn(a[i])) return a[i]; };   // Array#findLast is missing before Safari 15.4
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

  if (!window.gsap || !window.ScrollTrigger || !window.__SVG) return;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  const SVG = window.__SVG;
  const qs = new URLSearchParams(location.search);
  const motionParam = qs.get('motion');
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const REDUCED = motionParam === 'reduce' || (motionParam !== 'full' && mqReduce.matches);

  /* ------------------------------------------------------------------ spec */
  // charH: LV.01 / LV.02; charH3 / charH4: she grows while she steps through Portal 2 / 3. The frames grow with her (same headroom).
  const SPEC = { charH: .15, charH3: .19, charH4: .21, charX: .44, ground: .82, doorH: .22, doorH2: .255, doorH3: .285 };
  // anchor.json opaque bboxes (re-measured in Chrome at alpha>40: within 1px of these).
  const ANCHOR = {
    a: { canvas: [1024, 1536], bbox: [170, 201, 832, 1381] }, // lv01
    b: { canvas: [1024, 1536], bbox: [232, 230, 874, 1354] }, // lv02
  };
  // LV.02 walk sheet: 4×2 cells of 384×512, 8 frames, torso at x=192, soles on row 496 (see README).
  const START_X = { desktop: .11, mobile: .16 };   // LV.01: she sets off at the left and gains ground on the camera until Portal 1 (× screen width)
  const SHEET = { cw: 384, ch: 512, cols: 4, n: 8, tx: 192, base: 496, hRef: 444, cx: 183.3, half: 110.5, l: 116, r: 154 };
  // LV.03 walk sheet (img/hero/char-lv03-walk.png, built from assets/characters/lv03-walk.png: halo removed, torso on x=210,
  // soles on row 506 in every frame): 4×2 cells of 420×540, figure 479 tall. l / r = mean reach of the legs left / right of the torso.
  // LV.04 walk sheet (img/hero/char-lv04-walk.png, same processing as LV.03): 4×2 cells of 400×480, figure 423 tall, torso x=200, soles row 462.
  const SHEET4 = { cw: 400, ch: 480, cols: 4, n: 8, tx: 200, base: 462, hRef: 423, cx: 200, l: 116, r: 107 };
  const SHEET3 = { cw: 420, ch: 540, cols: 4, n: 8, tx: 210, base: 506, hRef: 479, cx: 210, l: 126, r: 104 };
  // walk rhythm: camera px per sprite frame (× viewport height). ≈ 9 frames/s at a normal wheel speed.
  // LV.03: the cycle (8 frames = two steps) is locked to the ground — one cycle = `stride3` character heights of ground
  // travel (measured on the sheet: heel-to-heel 230 px per step ≈ .48 × 479), so the feet do not slide on the pavement.
  const WALK = { frameVh: .06, lv01Slow: 1.35, stride3: .96, stride4: 1.04 };
  // LV.02 background: native 2172×724, walkline 0.915; sky/base sampled from the image's top / bottom rows.
  const BG_B = { w: 2172, h: 724, walk: .905, sky: '#87c9fd', base: '#7a5f94', gap: 567 };   // v2 background (v1 kept in img/backup/): walkable pavement rows 643–667 → line 655
  // LV.03 background (both layers — wireframe and illustration — are 2172×724 and share ONE transform).
  // walkline: front edge of the paving, rows 592–629 (kerb 629–642). sky/base: colours used below / above the image.
  const BG_C = { w: 2172, h: 724, walk: .859, focusSrcX: 640,
    a: { sky: '#4bb0fd', base: '#84bcea' }, b: { sky: '#6fbcfd', base: '#9493a0' } };      // a = wireframe, b = illustration
  // LV.04 background (material preview + final render, both 2172×724, one transform): walkline = path front edge (row 654).
  const BG_D = { w: 2172, h: 724, walk: .903, focusSrcX: 640,
    a: { sky: '#5eaef9', base: '#3e563b' }, b: { sky: '#62abf2', base: '#46733e' } };    // a = preview, b = final render
  // door03.svg (gold frame, Portal 3) viewBox 120×180: opening x 19–101, y 15–179
  const DOOR3 = { vbW: 120, vbH: 180, inL: 19, inT: 15, inR: 101, inB: 179 };
  // door01.svg viewBox 120×180. The opening (between the inner strokes) — shared by frame and mask.
  const DOOR = { vbW: 120, vbH: 180, inL: 17, inT: 16, inR: 103, inB: 177 };
  // door02.svg (pixel frame, Portal 2) viewBox 120×180: opening x 24–96, y 18–180 (feet line = bottom edge)
  const DOOR2 = { vbW: 120, vbH: 180, inL: 24, inT: 18, inR: 96, inB: 180 };
  // Backgrounds of LV.02–04 step back behind her and the blocks: a dark veil over the pictures only (0 = original picture, 1 = solid)
  const VEIL = { rgb: [16, 19, 34], 2: .52, 3: .5, 4: .46 };
  const veilCss = (lv) => `rgba(${VEIL.rgb.join()},${VEIL[lv]})`;
  const veiled = (hex, lv) => '#' + VEIL.rgb.map((v, i) => { const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16); return Math.round(c + (v - c) * VEIL[lv]).toString(16).padStart(2, '0'); }).join('');
  const P_LV2 = 40;   // LV.02 ends here: Portal 2 starts to build
  const P_LV3 = 64;   // LV.03 ends here: Portal 3 starts to build
  const P_STOP = 87;  // LV.04: the background has come to a stop; she walks on to the right
  const P_END = 100;  // the hero unpins here (title + skill tray have faded); she keeps walking while it scrolls away
  const PC = 20;      // centre of the crossing (inside Portal1 16–24)
  const PC2 = 46;     // centre of Portal 2's crossing
  const PC3 = 70;     // centre of Portal 3's crossing
  const F_B = .62;    // LV.02 moves at 62% of the LV.01 camera → parallax through the opening
  const F_C = .55;    // LV.03 / LV.04: a little slower, so her ground-locked steps stay calm on the shorter scroll
  const F_D = .55;
  /* Skill jump: one jump per level collects all of its skills.
     The world stands still for HOLD; everything inside is one paused GSAP timeline per level that render(p) seeks, so it runs
     backwards exactly. Times in story % after `at`.
       at    she stands under the block        rise  jump height × her height
       hand  her fist in the touch pose, × her height from her centre / the ground (measured on the sheet) */
  const JUMPS = {
    1: { at: 7, rise: .36, hand: [.228, 1.075] },     // posed on the SVG rig (js/stick.js, HAND); the other levels use their jump sheet
    2: { at: 28, rise: .44, hand: [.19, .915] },
    3: { at: 53.5, rise: .32, hand: [.13, .885], card: .3, fall: 1.3 },
    4: { at: 77.5, rise: .24, hand: [.12, .975], card: .28, fall: 1.3 },   // card: skill card × her height; fall: how far the ends of the arc drop
  };
  const JT = { hold: 3.4, up: .75, reach: 1.4, hit: 1.75, land: 2.7, pop: .75, popGap: .13, collect: 4.6, collectGap: .3 };   // the logos hang in the air from ≈3.2 (all out) to `collect`
  const JCELL = { w: 1, h: 1.125, cx: .55, base: 350 / 360 };   // jump sheet cell, × her height (img/hero/char-lvNN-jump.webp)
  // Scroll spent on the story: [until story %, screens per 1%]. Jumps get the most room; the walk and portal between two jumps need ≈.5 screen, or the next jump comes too soon. Phones × MOBILE_SCROLL.
  const PACE = [[7, .03], [10.4, .19], [14.4, .038], [22, .038], [28, .032], [31.4, .19], [35.4, .038], [39, .032], [48.5, .03],
    [53.5, .032], [56.9, .19], [60.9, .038], [63.5, .032], [72.5, .03], [77.5, .032], [80.9, .19], [84.9, .038], [Infinity, .0196]];
  const SCRUB = { desktop: .3, mobile: .2 };   // seconds the story takes to settle on the scroll position. It moves only when the page scrolls
  const MOBILE_SCROLL = .8;
  const CAM_PER_PCT = .05;  // camera px per 1% story at full speed, × max(vw, CAM_FLOOR·vh, …)
  const CAM_FLOOR = .9;     // portrait screens get a longer road (more room for objects, faster steps); scroll length unchanged

  /* ------------------------------------------------------------------ WORLDS (shared by all stages)
     group → the tray badge a finished stage collapses into. items → skill props of that world:
       id    → stable key; label → visible name (tray caption, reduced motion, screen readers)
       icon  → img/icons/<icon>.svg (local copies of assets/icons/devicon|custom, see assets/icons/skills.json)
     LV.03 / LV.04 are data only (no props, no portal effect yet). */
  const WORLDS = {
    1: { key: 'lv01', group: 'Design', title: 'Visual Design', style: 'hand-drawn sticker (ink frame + logo) → pixel item when collected',
      items: [
        { id: 'photoshop', label: 'Photoshop', icon: 'photoshop' },
        { id: 'illustrator', label: 'Illustrator', icon: 'illustrator' },
        { id: 'flash', label: 'Flash', icon: 'flash' },
        { id: 'dreamweaver', label: 'Dreamweaver', icon: 'dreamweaver' },
      ] },
    2: { key: 'lv02', group: 'Front-end', title: 'Web Design & Development', style: 'pixel game items (logo rasterised to 16×16, item frame)',
      items: [
        { id: 'html', label: 'HTML', icon: 'html5' },
        { id: 'css', label: 'CSS / SCSS', icon: 'css3' },
        { id: 'js', label: 'JavaScript', icon: 'javascript' },
        { id: 'vue', label: 'Vue', icon: 'vuejs' },
        { id: 'rwd', label: 'RWD', icon: 'rwd' },
      ] },
    3: { key: 'lv03', group: 'UI/UX', title: 'Product Design', style: 'rounded vector UI component cards (no pixel frame)', vector: true,
      items: [
        { id: 'figma', label: 'Figma', icon: 'figma' },
        { id: 'userflow', label: 'User Flow', icon: 'userflow' },
        { id: 'wireframe', label: 'Wireframe', icon: 'wireframe' },
        { id: 'prototype', label: 'Prototype', icon: 'prototype' },
        { id: 'designsystem', label: 'Design System', icon: 'designsystem' },
        { id: 'tokens', label: 'Design Tokens', icon: 'tokens' },
      ] },
    4: { key: 'lv04', group: 'AI', title: 'AI-powered Workflow', style: 'translucent glass cards (CSS + SVG)', vector: true, glass: true,
      items: [
        { id: 'chatgpt', label: 'ChatGPT', icon: 'chatgpt' },
        { id: 'claude', label: 'Claude', icon: 'claude' },
        { id: 'claudecode', label: 'Claude Code', icon: 'claudecode' },
        { id: 'figmamcp', label: 'Figma MCP', icon: 'figmamcp' },
        { id: 'aiworkflow', label: 'AI Workflow', icon: 'aiworkflow' },
      ] },
  };
  const skillDef = (lv, id) => WORLDS[lv].items.find((d) => d.id === id);

  // ground contact (viewBox y) for items that stand on the line
  const BASE_Y = { tree: 148, house: 148, shapes: 82, grass: 23 };
  /* LV.01 world objects. t: position along the FREE road from her (0) to the portal set (1) — adapts to any
     viewport. h: height × vh; y: centre-y (× vh) for sky items; yg: centre height above the ground (× vh).
     mobile:false → dropped on phones; tm/hm → portrait / phone values. Every item is placed in FRONT of her
     and only starts drawing once it is on screen ahead of her (layout() pushes it right if needed). */
  const ITEMS = [
    { svg: 'tree',  t: .10, h: .17, mobile: false },
    { svg: 'grass', t: .50, h: .026, mobile: false },
    { svg: 'sun',   t: .42, h: .10, y: .14, mobile: false },
    { svg: 'cloud', t: .58, h: .052, y: .11, mobile: false },
    { svg: 'grass', t: .97, h: .022, mobile: false },
    { svg: 'cloud', t: 1.45, h: .06, y: .47, mobile: false },
    { svg: 'block', block: 1 },          // LV.01 skill block: drawn with the world, placed above the spot where she jumps
  ];

  /* ------------------------------------------------------------------ PORTALS (shared parameters)
     Only Portal 1 has an effect in this prototype; Portal 2 / 3 reuse the same fields with their own values.
       from / to / at   world switch: LV.from → LV.to, crossing centred on story % `at`
       window           break window, story %: starts ≥ door drawn + afterDoor, ends endBeforeCross before the
                        crossing; `lead` = preferred length. Phases below are fractions u ∈ [0,1] of it.
       dir              −1: the next world is revealed from the screen edge RIGHT → LEFT (towards the door)
       cell             square size × vh (whole px); budget = max squares (desktop / phones)
       sources          what breaks: 'set' = hand-drawn objects placed next to the door for this portal
                        (side −1: between her and the door, +1: beyond it; gap in door widths; dropped when the
                        viewport can't show them drawn before the break), 'ground' = the line around the door
                        (from/to in door widths), 'frame' = flakes off the door frame (n squares). u0/span: when
                        that source breaks (its line turns into squares from the door side outwards).
       phase            per square, after it appears: hold black → hop → dim → colour → flow into the opening
                        (stepped), absorbed by the opening or by the right→left reveal front (sweep).
       band             coarse → fine mosaic band at the reveal front and at the opening edge (stick → pixel)
       palette          square colours until the next world's image is decoded (then sampled from it) */
  const PORTALS = [{
    id: 'portal1', from: 1, to: 2, at: PC,
    window: { lead: 3.4, afterDoor: .3, minLen: 1.6, endBeforeCross: .2 },
    dir: -1,
    cell: .009, budget: { desktop: 280, compact: 150 },
    sources: [
      { kind: 'set', svg: 'house',  side: -1, gap: .30, h: .16, hm: .11, u0: 0,   span: .30 },
      { kind: 'set', svg: 'shapes', side: 1,  gap: .32, h: .085, compact: false, u0: .04, span: .26 },
      { kind: 'ground', from: -.2, to: 2.4, u0: 0, span: .42 },
      { kind: 'frame', n: 16, nCompact: 8, u0: .1, span: .34 },
    ],
    phase: { hold: .05, hop: .06, dim: .12, colour: .17, flow: .21, flowDur: .34, flowEnd: .97, ready: .6, latest: .64 },
    // BACKGROUND timeline (independent of the character): a reveal front runs right → left.
    //   sweep  → fractions of the window in which it travels from off-screen to the door
    //   after  → [fraction of the crossing at which it moves on past the door, story % after she has crossed
    //             at which it has left the screen] — it keeps rebuilding the world behind her
    //   zone   → 8-bit dissolve around the front, × viewport width (phones: × max(vw, .55·vh)):
    //             colour = width of the coloured-block ramp (sparse → solid) behind the front,
    //             black  = width of the black-block ramp (dense near the front → sparse) ahead of it
    //             cell = block size × vh (min 14 px), act = share of grid cells that take part
    bg: { sweep: [.3, 1], after: [.55, 4.6], end: .15,
      zone: { colour: .40, black: .16, cell: .02, cellCompact: .03, act: .2, actCompact: .3, compactScale: 1.6 } },
    // CHARACTER timeline: stick → pixel switch rides the door's opening edge (geometry), plus its mosaic band
    char: { settle: -.4, end: 1.2 },
    band: { w: .12, min: 100, blocks: [1, .6, .35] },   // blocks: × zone cell → coarse → fine mosaic at the solid edge
    palette: ['#4caf50', '#87cafd', '#c9b6f2', '#f6d7a8', '#ff8fa3', '#ffe27a', '#7bd3c6', '#6b5fa8'],
  }, {
    /* Portal 2 — pixel → wireframe → illustration. No canvas: CSS masks / clip-paths only.
         build    door02 builds in place in whole steps (story %: not before `from`, takes `dur`)
         window   the opening lights up (glow + LV.03 visible through it) for `glow` before the front starts
         bg       WIREFRAME front: runs right → left (feathered by `feather` × viewport width, phones × `featherCompact`)
                  sweep = fractions of its window, after = [fraction of the crossing, story % after it] — as Portal 1
         art      ILLUSTRATION front: starts `start` % after she has crossed, takes `dur` % — it lags the wireframe,
                  so the background keeps changing while she walks on
         char     pixel → anime switch rides the opening edge (geometry), as Portal 1 */
    id: 'portal2', from: 2, to: 3, at: PC2,
    build: { from: P_LV2 - 2.0, dur: 2.0, steps: 10 },
    window: { lead: 3.4, minLen: 1.6, endBeforeCross: .2, glow: 1.4 },
    bg: { sweep: [.3, 1], after: [.55, 4.6], feather: .13, featherCompact: .3 },
    art: { start: .8, dur: 5.6, feather: .2, featherCompact: .45 },
  }, {
    /* Portal 3 — illustration → material preview → final render, gold metal frame (door03). Same machinery as Portal 2;
       `scan`: a fine gold scan line travels with the final-render front (band of hairlines + a thin bright edge) */
    id: 'portal3', from: 3, to: 4, at: PC3,
    build: { from: P_LV3 - 2.0, dur: 2.2, steps: 0 },
    window: { lead: 3.4, minLen: 1.6, endBeforeCross: .2, glow: 1.4 },
    bg: { sweep: [.3, 1], after: [.55, 4.6], feather: .13, featherCompact: .3 },
    art: { start: .8, dur: 6.4, feather: .2, featherCompact: .45 },
    scan: true,
  }];

  /* Skill flight / tray. The logos burst out of the level's block (JUMPS) and fly (the only thing allowed in front of everything)
     into the tray. The tray shows the CURRENT stage's items in detail; a finished stage collapses into one group badge
     (WORLDS[n].group). All of it is a function of p. */
  const SK = {
    grid: 24, icon: 16, fly: 1.6,
    tray: { s: 48, sM: 36, gap: 8, gapM: 6, gapB: 14, gapBM: 10, pad: 52, padM: 16, collapse: [.3, 1.5], toast: 1.8 },
  };

  /* ------------------------------------------------------------------ DOM */
  const stage = $('.stage');
  const track = $('.track');
  const worldA = $('.world-a');
  const doorLayer = $('.door-layer');
  const doorEl = $('.door');
  const doorGlow = $('.door-glow');
  const sceneB = $('.scene-b');
  const bgB = $('.bg-b'), bgM = bgB.cloneNode();
  bgB.after(bgM);
  const charA = $('.char-a');
  const charB = $('.char-b');
  const charC = $('.char-c');
  const sceneC = $('.scene-c');
  const cArt = $('.c-art');
  const bgCw = $('.bg-c-wire');
  const bgCa = $('.bg-c-art');
  const doorLayer2 = $('.door-layer-2');
  const doorEl2 = $('.door-2');
  const doorGlow2 = $('.door-glow-2');
  const charD = $('.char-d');
  const sceneD = $('.scene-d');
  const dArt = $('.d-art');
  const bgDr = $('.bg-d-render');
  const bgDf = $('.bg-d-final');
  const scanEl = $('.scan');
  const doorLayer3 = $('.door-layer-3');
  const doorEl3 = $('.door-3');
  const doorGlow3 = $('.door-glow-3');
  const heroCopy = $('.hero-copy');
  const skip = $('.skip');
  const fadeEl = $('.hero-fade'), headerEl = $('.site-header'), hudEl = $('.hud-bottom');
  [sceneB, sceneC, sceneD].forEach((el, i) => el.style.setProperty('--veil', veilCss(i + 2)));
  const skillLayer = { 1: $('.skills-1'), 2: $('.skills-2'), 3: $('.skills-3'), 4: $('.skills-4') };
  const flyLayer = $('.skill-fly');
  const trayEl = $('.skill-tray');
  const fx = $('.fx');
  const fxc = fx.getContext('2d');
  const small = document.createElement('canvas'); small.width = 256; small.height = 256;
  const sctx = small.getContext('2d');

  // hand-drawn sticker frame (3 strokes) + official logo, revealed with a pencil-sweep clip
  function skillMarkup(id, icon) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><clipPath id="skc-${id}"><rect x="14" y="14" width="0" height="72"/></clipPath></defs>` +
      `<g stroke="#282828" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
      `<path pathLength="100" d="M8 11 C28 7 62 10 92 8 C94 32 91 64 92 92 C64 95 33 91 8 93 C6 64 9 34 8 11"/>` +
      `<path pathLength="100" d="M3 16 C28 13 57 15 86 12"/><path pathLength="100" d="M97 22 C96 46 97 70 95 86"/></g>` +
      `<image href="img/icons/${icon}.svg" x="16" y="16" width="68" height="68" clip-path="url(#skc-${id})"/></svg>`;
  }
  // LV.01 skill block: a sketched tile with a spark (the last path)
  const BLOCK_INK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 14L82 8L93 18L92 86L82 94L12 92Z" fill="#fdfcfa" stroke="none" class="plain"/>' +
    '<g stroke="#282828" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"><path pathLength="100" d="M17 12C38 9 60 10 77 10C82 10 84 13 84 18C85 40 84 62 84 80C84 86 81 89 76 89C56 91 36 90 18 90C12 90 9 87 9 81C8 60 9 40 9 20C9 15 12 12 17 12"/>' +
    '<path pathLength="100" d="M80 11C87 11 93 15 93 22C94 42 93 64 93 82C93 90 87 94 80 94C60 95 42 95 26 93"/><path pathLength="100" d="M86 30L92 26M86 44L93 40M86 58L93 54M86 72L93 68"/>' +
    '<path pathLength="100" d="M47 30C48 43 52 48 65 50C52 52 48 57 47 70C46 57 42 52 29 50C42 48 46 43 47 30"/></g></svg>';
  function makeInk(name, markup) {
    const el = document.createElement('div');
    el.className = 'ink ink-' + name;
    el.innerHTML = markup || SVG[name];
    const svg = el.firstElementChild;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const vb = svg.viewBox.baseVal;
    return { el, svgEl: svg, g: svg.querySelector('g'), paths: $$('path', svg).filter((q) => !q.closest('clipPath') && !q.classList.contains('plain')), clipRect: svg.querySelector('clipPath rect'), vbW: vb.width, vbH: vb.height };
  }

  // LV.01 world objects + the portal set (hand-drawn objects next to the door that Portal 1 converts)
  const portalSet = PORTALS[0].sources.filter((s) => s.kind === 'set').map((s) => ({ ...s, set: true }));
  const items = [...ITEMS, ...portalSet].map((def) => {
    const ink = def.block ? makeInk('block', BLOCK_INK) : makeInk(def.svg);
    worldA.appendChild(ink.el);
    return { ...def, ...ink, uBase: def.u0 };
  });
  const groundTiles = [];

  doorEl.insertAdjacentHTML('beforeend', SVG.door01);
  const doorSvg = $('svg', doorEl);
  const doorG = $('g', doorSvg);
  const doorPaths = $$('path', doorSvg);
  doorEl2.insertAdjacentHTML('beforeend', SVG.door02);
  doorEl3.insertAdjacentHTML('beforeend', SVG.door03);

  /* ------------------------------------------------------------------ skill items + tray DOM */
  // pixel game item: logo rasterised to 16×16, 4-bit colour, 1px outline, item-slot frame (24×24 logical px)
  const PAL = { edge: '#373952', fill: '#dcdaf0', hi: '#ffffff', lo: '#a3a1c8', line: '#2b2a45' };
  function paintFrame(c) {
    const x = c.getContext('2d'); x.clearRect(0, 0, 24, 24);
    const r = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    r(PAL.edge, 1, 0, 22, 24); r(PAL.edge, 0, 1, 24, 22);           // body with cut corners
    r(PAL.fill, 1, 1, 22, 22); r(PAL.hi, 2, 1, 20, 1); r(PAL.hi, 1, 2, 1, 20);
    r(PAL.lo, 2, 22, 20, 1); r(PAL.lo, 22, 2, 1, 20);
  }
  function paintIcon(c, img) {
    const t = document.createElement('canvas'); t.width = t.height = SK.icon;
    const tx = t.getContext('2d', { willReadFrequently: true }); tx.drawImage(img, 0, 0, SK.icon, SK.icon);
    let d;
    try { d = tx.getImageData(0, 0, SK.icon, SK.icon); } catch (_) {   // page opened from disk (file://): pixels are not readable → plain logo
      const o = (SK.grid - SK.icon) / 2; c.getContext('2d').drawImage(img, o, o, SK.icon, SK.icon); return;
    }
    const n = SK.icon, o = tx.createImageData(n + 2, n + 2);
    const solid = (x, y) => x >= 0 && y >= 0 && x < n && y < n && d.data[(y * n + x) * 4 + 3] > 140;
    for (let y = -1; y <= n; y++) for (let x = -1; x <= n; x++) {
      const i = ((y + 1) * (n + 2) + x + 1) * 4;
      if (solid(x, y)) { const j = (y * n + x) * 4; o.data[i] = (d.data[j] & 0xf0) | 8; o.data[i + 1] = (d.data[j + 1] & 0xf0) | 8; o.data[i + 2] = (d.data[j + 2] & 0xf0) | 8; o.data[i + 3] = 255; }
      else if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) { o.data[i] = 43; o.data[i + 1] = 42; o.data[i + 2] = 69; o.data[i + 3] = 255; }
    }
    const u = document.createElement('canvas'); u.width = u.height = n + 2; u.getContext('2d').putImageData(o, 0, 0);
    const off = (SK.grid - (n + 2)) / 2;
    c.getContext('2d').drawImage(u, off, off);
  }
  const mkItemCanvas = () => { const c = document.createElement('canvas'); c.width = c.height = SK.grid; paintFrame(c); return c; };
  const mkBox = (cls, cv) => { const b = document.createElement('div'); b.className = cls; b.appendChild(cv); return b; };

  // LV.03 skill cards: a white rounded card (flat soft shadow) + a simple vector glyph — no pixel frame, no raster
  const VB = '#2f6bff', VO = '#ff6a3d', VG = '#26c28a', VL = '#e3ecff';
  const GLYPH = {
    figma: '<image href="img/icons/figma.svg" x="21" y="22" width="54" height="54"/>',
    userflow: `<g fill="none" stroke="${VB}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="18" y="20" width="26" height="16" rx="5" fill="${VL}"/><path d="M44 28H64V40"/><path d="M64 40l10 10-10 10-10-10z" fill="#ffe6d6" stroke="${VO}"/><path d="M64 60V72H44"/><rect x="18" y="64" width="26" height="16" rx="5" fill="${VL}"/></g>`,
    wireframe: `<g fill="none" stroke="${VB}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="17" y="19" width="62" height="58" rx="8"/><path d="M17 31H79"/><rect x="24" y="38" width="24" height="18" rx="3" fill="${VL}"/><path d="M24 38L48 56M48 38L24 56"/><path d="M55 41H71M55 48H71M55 55H66M24 66H71"/></g>`,
    prototype: `<g fill="none" stroke="${VB}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="24" width="26" height="42" rx="6" fill="${VL}"/><rect x="58" y="30" width="26" height="42" rx="6"/><path d="M40 40C50 40 48 54 57 54"/><path d="M53 50L57 54L53 58"/></g><path d="M68 56v15l4-3.5 3 7 3.5-1.5-3-6.5h5.5z" fill="${VO}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>`,
    designsystem: `<g stroke-linecap="round" stroke-linejoin="round"><rect x="16" y="20" width="30" height="15" rx="7.5" fill="${VB}"/><circle cx="65" cy="28" r="9" fill="#ffd9cb" stroke="${VO}" stroke-width="3"/><rect x="16" y="46" width="30" height="28" rx="6" fill="${VL}" stroke="${VB}" stroke-width="3"/><path d="M22 55H40M22 63H34" fill="none" stroke="${VB}" stroke-width="3"/><rect x="52" y="52" width="30" height="16" rx="8" fill="none" stroke="${VG}" stroke-width="3"/><circle cx="74" cy="60" r="5" fill="${VG}"/></g>`,
    tokens: `<g stroke-linecap="round"><path d="M20 21H76M24 21v7M36 21v4M48 21v7M60 21v4M72 21v7" fill="none" stroke="#9fb0d8" stroke-width="2.5"/><rect x="17" y="42" width="22" height="34" rx="6" fill="${VO}" transform="rotate(-13 28 59)"/><rect x="37" y="38" width="22" height="34" rx="6" fill="${VB}"/><rect x="57" y="42" width="22" height="34" rx="6" fill="${VG}" transform="rotate(13 68 59)"/></g>`,
  };
  const BRAND = { openai: 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z', claude: 'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z' };
  const mark = (k, x, y, sc, fill) => `<g transform="translate(${x} ${y}) scale(${sc})"><path fill="${fill}" d="${BRAND[k]}"/></g>`;
  const GLASS = {
    chatgpt: mark('openai', 24.5, 24.5, 1.9, '#111'),
    claude: mark('claude', 24.5, 24.5, 1.9, '#d97757'),
    claudecode: mark('claude', 29, 15, 1.5, '#d97757') + '<text x="48" y="76" text-anchor="middle" font-size="17" font-weight="700" fill="#1b1b1f" font-family="inherit">Code</text>',
    figmamcp: '<image href="img/icons/figma.svg" x="32" y="13" width="32" height="32"/><text x="48" y="76" text-anchor="middle" font-size="17" font-weight="700" fill="#1b1b1f" font-family="inherit">MCP</text>',
    aiworkflow: `<g fill="none" stroke="${VB}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="21" cy="32" r="7" fill="#fff"/><circle cx="21" cy="64" r="7" fill="#fff"/><path d="M28 32C37 32 36 48 43 48M28 64C37 64 36 48 43 48"/><rect x="43" y="38" width="24" height="20" rx="6" fill="${VB}"/><path d="M67 48H70"/><circle cx="77" cy="48" r="7" fill="#fff" stroke="${VG}"/></g><path fill="#fff" d="M55 41l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>`,
  };
  const gcardEl = (id) => {
    const d = document.createElement('div'); d.className = 'vcard glass';
    d.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false">${GLASS[id]}</svg>`;
    return d;
  };
  const vcardEl = (id) => {
    const d = document.createElement('div'); d.className = 'vcard';
    d.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><rect x="6" y="9" width="86" height="84" rx="21" fill="#1b3a8a" opacity=".16"/><rect x="4" y="4" width="88" height="88" rx="21" fill="#fff" stroke="#cfd9f1" stroke-width="2"/>${GLYPH[id]}</svg>`;
    return d;
  };

  /* ------------------------------------------------------------------ skill jumps: her jump box, the block, the logos that burst out */
  // LV.02 skill block: a gold pixel tile with a spark; muted once it has been used
  function pixelBlock(used) {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const x = c.getContext('2d'), r = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    const [edge, rim, fill, hi, lo] = used ? ['#2b2a45', '#7a6fa6', '#c9bfe0', '#e6e0f2', '#a99dc9'] : ['#2b2a45', '#7a4fa0', '#ffbe2e', '#ffe9a3', '#e8902a'];
    r(edge, 1, 0, 22, 24); r(edge, 0, 1, 24, 22); r(rim, 1, 1, 22, 22);
    r(fill, 3, 3, 18, 18); r(hi, 3, 3, 18, 1); r(hi, 3, 3, 1, 18); r(lo, 3, 20, 18, 1); r(lo, 20, 3, 1, 18);
    const s = used ? '#8d80b5' : edge;   // four-point spark
    r(s, 11, 6, 2, 12); r(s, 6, 11, 12, 2); r(s, 10, 9, 4, 6); r(s, 9, 10, 6, 4);
    return c;
  }
  // LV.03: a porcelain tile with a drawn outline; LV.04: iridescent glass. Used = the spark is spent
  const SPARK = 'M50 27C52 43 57 48 73 50C57 52 52 57 50 73C48 57 43 52 27 50C43 48 48 43 50 27Z';
  function vectorBlock(lv, used) {
    const d = document.createElement('div'); d.className = `vblock vblock-${lv}${used ? ' is-used' : ''}`;
    d.innerHTML = lv === 3
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><rect x="3" y="3" width="94" height="94" rx="19" fill="#d9cdc2" stroke="#3b3a40" stroke-width="3.4"/><rect x="5" y="5" width="90" height="82" rx="17" fill="${used ? '#eee9e4' : '#fbf6f0'}"/><path d="M16 11H80" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="${SPARK}" transform="translate(0 -4)" fill="${used ? '#d6ccc3' : '#fff'}" stroke="${used ? '#c3b7ad' : '#3b3a40'}" stroke-width="3.2" stroke-linejoin="round"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs><linearGradient id="vb4${+used}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fe3ff"/><stop offset=".45" stop-color="#7fa8ff"/><stop offset=".72" stop-color="#c3a2ff"/><stop offset="1" stop-color="#ffc4ec"/></linearGradient></defs><rect x="3" y="3" width="94" height="94" rx="21" fill="url(#vb4${+used})" opacity="${used ? .5 : .9}"/><rect x="4.500" y="4.500" width="91" height="91" rx="20" fill="none" stroke="#fff" stroke-width="3.500" opacity=".95"/><rect x="13" y="13" width="74" height="74" rx="13" fill="#fff" opacity="${used ? .3 : .2}"/><path d="M18 12H60" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/><path d="${SPARK}" fill="#fff" opacity="${used ? .4 : 1}"/></svg>`;
    return d;
  }
  const ticks = (col) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 24" aria-hidden="true" focusable="false"><path d="M14 2L4 12M22 8L16 21M86 2L96 12M78 8L84 21" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round"/></svg>`;
  const rays = (col) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" aria-hidden="true" focusable="false"><path d="M60 50V12M46 51L34 17M74 51L86 17M33 54L10 32M87 54L110 32" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" pathLength="100"/></svg>`;
  const jumps = Object.entries(JUMPS).map(([lv, cfg]) => {
    lv = +lv;
    const host = [charA, charB, charC, charD][lv - 1], box = document.createElement('div'), img = new Image();
    box.className = 'jump'; img.alt = ''; img.width = 1280; img.height = 360; img.decoding = 'async';
    if (lv > 1) { img.className = ['lazy', 'lazy-c', 'lazy-d'][lv - 2]; img.dataset.src = `img/hero/char-lv0${lv}-jump.webp`; }
    if (lv > 1) { box.appendChild(img); host.appendChild(box); }
    const burst = document.createElement('div'); burst.className = 'burst';
    burst.innerHTML = `<div class="hit">${ticks(['#282828', '#ffd24a', '#ffb648', '#ffffff'][lv - 1])}</div><div class="rays">${rays(['#282828', '#fff3b8', '#ffffff', '#ffffff'][lv - 1])}</div>`;
    flyLayer.appendChild(burst);
    const j = { lv, cfg, host, box, img: lv === 1 ? null : img, burst, hit: burst.firstChild, rays: burst.lastChild, tl: null };
    if (lv > 1) {
      j.block = document.createElement('div'); j.block.className = 'block';
      j.block.append(...[false, true].map((used) => (lv === 2 ? pixelBlock(used) : vectorBlock(lv, used))));
      skillLayer[lv].appendChild(j.block);
    }
    return j;
  });
  const jumpOf = (lv) => jumps.find((j) => j.lv === lv);

  // a finished level folds into one ability icon (+ its group name)
  const ABILITY = {
    1: '<path d="M24 9L33 26L28 36H20L15 26Z"/><path d="M24 10V24"/><circle cx="24" cy="27" r="2.600"/><path d="M19 41H29"/>',
    2: '<path d="M16 15L7 24L16 33M32 15L41 24L32 33M27 11L21 37"/>',
    3: '<path d="M23 35H12a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4H36a4 4 0 0 1 4 4V22M8 18H40"/><path d="M26 24L41 30L34.500 32.500L32 39Z" fill="currentColor"/>',
    4: '<path d="M20 11C21 21 24 24 33 25C24 26 21 29 20 39C19 29 16 26 7 25C16 24 19 21 20 11Z" fill="currentColor"/><path d="M36 7C36.500 11.500 38 13 42 13.500C38 14 36.500 15.500 36 20C35.500 15.500 34 14 30 13.500C34 13 35.500 11.500 36 7Z" fill="currentColor" stroke-width="1"/>',
  };
  const skillItems = [];
  const tray = { groups: [] };
  function buildSkills() {
    [1, 2, 3, 4].forEach((lv) => {
      const W = WORLDS[lv];
      if (!W.items.length) return;                 // LV.03 / LV.04: data only
      const el = document.createElement('div'); el.className = 'tray-group'; el.dataset.level = String(lv);
      const badge = document.createElement('div'); badge.className = 'tray-badge';
      badge.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${ABILITY[lv]}</g></svg>`;
      const cap = document.createElement('div'); cap.className = 'tray-cap';
      cap.innerHTML = `<span class="cap-name"></span><span class="cap-n"></span>`;
      cap.firstChild.textContent = W.group;
      el.append(badge, cap); trayEl.appendChild(el);
      const gr = { lv, W, el, badge, cap, capN: cap.lastChild, items: [] };
      tray.groups.push(gr);
      W.items.forEach((def) => {
        const node = () => (W.glass ? gcardEl(def.id) : W.vector ? vcardEl(def.id) : mkItemCanvas());     // LV.03: vector card, LV.01/02: pixel item
        const it = { def, lv, gr, fly: mkBox('skill skill-fly-item', node()), slot: mkBox(W.vector ? 'slot is-vec' : 'slot', node()) };
        it.fly.lastChild.dataset.id = def.id;
        flyLayer.appendChild(it.fly);
        el.appendChild(it.slot);
        const cvs = [it.fly.lastChild, it.slot.lastChild];
        if (JUMPS[lv]) {               // bursts out of the block: a hand-drawn sticker in LV.01, else the level's own item
          const sticker = lv === 1 && document.createElement('div');
          if (sticker) sticker.innerHTML = skillMarkup(def.id, def.icon).replace('width="0"', 'width="72"').replace('<g ', '<path d="M8 11L92 8L92 92L8 93Z" fill="#fff"/><g ');
          it.pop = mkBox('skill skill-pop', sticker || node()); jumpOf(lv).burst.appendChild(it.pop);
          if (!sticker) cvs.push(it.pop.lastChild);
        }
        if (!W.vector) { const img = new Image(); img.onload = () => cvs.forEach((c) => paintIcon(c, img)); img.src = `img/icons/${def.icon}.svg`; }
        gr.items.push(it); skillItems.push(it);
      });
    });
    // screen-reader / no-motion summary of every stage's skills (generated from WORLDS)
    const sr = $('.sr-skills');
    if (sr) sr.innerHTML = '<h2>Skills by level</h2><ul>' + [1, 2, 3, 4].map((lv) =>
      `<li>LV.0${lv} ${WORLDS[lv].group}: ${WORLDS[lv].items.map((d) => d.label).join(', ')}</li>`).join('') + '</ul>';
  }

  /* ------------------------------------------------------------------ layout */
  let G = {}; // geometry for the current viewport

  function charBox(anchor, effH, cx, ground) {
    const [x0, y0, x1, y1] = anchor.bbox;
    const s = effH / (y1 - y0);
    return {
      w: anchor.canvas[0] * s, h: anchor.canvas[1] * s,
      left: cx - ((x0 + x1) / 2) * s, top: ground - y1 * s,
      visL: cx - ((x1 - x0) / 2) * s, visR: cx + ((x1 - x0) / 2) * s,
    };
  }
  // sprite cell box: torso x anchored so the *mean* body centre sits on cx; sole row on the ground line
  function spriteBox(effH, cx, ground, sh = SHEET) {
    const k = effH / sh.hRef;
    return {
      w: sh.cw * k, h: sh.ch * k,
      left: cx - sh.cx * k, top: ground - sh.base * k,
      visL: cx - sh.l * k, visR: cx + sh.r * k,
      ox: sh.cx * k, oy: sh.base * k,          // her standing point inside the cell: she scales about it, so the soles stay on the line
    };
  }

  // points along SVG paths → unique grid cells (world px). toWorld maps viewBox units to world px.
  function sampleCells(paths, toWorld, step, c) {
    const seen = new Set(), out = [];
    for (const pth of paths) {
      const len = pth.getTotalLength();
      const n = Math.max(2, Math.ceil(len / step));
      for (let i = 0; i <= n; i++) {
        const q = pth.getPointAtLength((len * i) / n), [x, y] = toWorld(q.x, q.y);
        const gx = Math.round(x / c), gy = Math.round(y / c), key = gx + ',' + gy;
        if (!seen.has(key)) { seen.add(key); out.push({ x: gx * c, y: gy * c }); }
      }
    }
    return out;
  }

  /* Portal layout: generic for every portal — door geometry + window come from layout(), the rest from cfg. */
  function portalLayout(cfg, g) {
    const { vw, vh, compact, doorWX, doorTop, dw, sd, inLoff, inW, inTop, ground, p0, T } = g;
    const c = Math.max(4, Math.round(vh * cfg.cell));
    const gs = Math.max(3, Math.round(vh * .0055));
    const ph = cfg.phase;
    const dcx = doorWX + dw / 2;
    const groups = [];
    cfg.sources.forEach((src, si) => {
      let pts = [], local, u0 = src.u0, span = src.span, mask = null;
      if (src.kind === 'set') {
        const it = g.setItems.find((x) => x.svg === src.svg);
        if (!it || !it.on) return;
        u0 = it.u0;
        pts = sampleCells(it.paths, (x, y) => [it.left + x * it.sc, it.top + y * it.sc], (c * .45) / it.sc, c);
        const L0 = it.left, W0 = it.w;
        local = (x) => clamp(src.side < 0 ? (L0 + W0 - x) / W0 : (x - L0) / W0, 0, 1);  // 0 at the door side
        mask = { el: it.el, w: W0, side: src.side, steps: Math.max(1, Math.ceil(W0 / c)) };
      } else if (src.kind === 'ground') {
        const gx0 = doorWX + src.from * dw, gx1 = doorWX + src.to * dw, R = Math.max(dcx - gx0, gx1 - dcx);
        const tile = groundTiles[0];
        const local0 = sampleCells(tile.paths, (x, y) => [x, y], c * .45, 1);   // tile-local, 1px grid
        const seen = new Set();
        groundTiles.forEach((t) => {
          if (t.el.style.display === 'none') return;
          local0.forEach((q) => {
            const x = t.left + q.x; if (x < gx0 || x > gx1) return;
            const gx = Math.round(x / c), gy = Math.round((ground - 12 + q.y) / c), key = gx + ',' + gy;
            if (!seen.has(key)) { seen.add(key); pts.push({ x: gx * c, y: gy * c }); }
          });
        });
        local = (x) => clamp(Math.abs(x - dcx) / R, 0, 1);
        mask = { ground: true, gx0, gx1, dcx, R, steps: Math.max(1, Math.ceil(R / c)) };
      } else if (src.kind === 'frame') {
        const all = sampleCells(doorPaths, (x, y) => [doorWX + x * sd, doorTop + y * sd], (c * .45) / sd, c);
        const n = Math.min(all.length, compact ? src.nCompact : src.n);
        for (let i = 0; i < n; i++) pts.push(all[Math.floor((i + rnd(i, 41)) * all.length / n) % all.length]);
        local = (x, i) => rnd(i, 42);
      }
      groups.push({ src, si, pts, local, u0, span, mask });
    });
    // budget: keep an even subset of each source
    const total = groups.reduce((a, q) => a + q.pts.length, 0);
    const budget = compact ? cfg.budget.compact : cfg.budget.desktop;
    if (total > budget) groups.forEach((q) => {
      const keep = Math.max(1, Math.round(q.pts.length * budget / total)), out = [];
      for (let i = 0; i < keep; i++) out.push(q.pts[Math.floor(i * q.pts.length / keep)]);
      q.pts = out;
    });
    const cells = [];
    groups.forEach((q) => q.pts.forEach((pt, i) => {
      const id = q.si * 1000 + i;
      const ua = q.u0 + q.span * clamp(q.local(pt.x, i) - rnd(id, 1) * .04, 0, 1);
      let uf0 = ua + ph.flow + rnd(id, 2) * .06, uf1 = Math.min(ph.flowEnd, uf0 + ph.flowDur);
      if (uf1 - uf0 < .1) uf0 = uf1 - .1;
      const tx = doorWX + inLoff + inW * (.2 + .6 * rnd(id, 3));
      const ty = inTop + (ground - inTop) * (.12 + .8 * rnd(id, 4));
      cells.push({
        x: pt.x, y: pt.y, ua, uf0, uf1, tx, ty,
        hop: (1 + Math.floor(rnd(id, 5) * 2)) * c, hdx: Math.round((rnd(id, 6) - .5) * 2) * c,
        arc: (.4 + .6 * rnd(id, 7)) * Math.min(vh * .07, Math.abs(tx - pt.x) * .3 + c * 2),
        pal: cfg.palette[Math.floor(rnd(id, 8) * cfg.palette.length)], col: null,
        pf: p0 + T * uf1,                      // when it is swallowed → sample the next world's colour there
      });
    }));
    const bandW = Math.max(vw * cfg.band.w, cfg.band.min);
    // 8-bit dissolve zone: a screen-space grid of coarse blocks, each with its own appear / colour thresholds
    const z = cfg.bg.zone, base = compact ? Math.max(vw, vh * .55) : vw;
    const zs = compact ? z.compactScale : 1, zc = base * z.colour * zs, zk = base * z.black * zs;
    const C = Math.max(14, Math.round(vh * (compact ? z.cellCompact : z.cell)));
    const zcols = Math.ceil(vw / C) + 1, zrows = Math.ceil(vh / C) + 1, n = zcols * zrows;
    const ztb = new Float32Array(n), ztc = new Float32Array(n), zact = new Float32Array(n), zjit = new Float32Array(zrows);
    const act = compact ? z.actCompact : z.act, kz = zk / zc;
    // each row of blocks sits a little earlier / later along the front (low-frequency wave + noise) → ragged, organic edge
    for (let r = 0; r < zrows; r++) zjit[r] = .16 * Math.sin(r * .23 + 1.3) + .08 * Math.sin(r * .61) + (hash(r, 9) - .5) * .12;
    for (let i = 0; i < n; i++) {
      const r1 = hash(i, 1), r2 = hash(i, 2);
      zact[i] = hash(i, 3);
      ztb[i] = -kz * Math.pow(r1, 3);      // most blocks appear right at the front, few far ahead of it
      ztc[i] = ztb[i] + .25 + .75 * r2;      // …and turn from black into colour a little later (≤ 1: solid)
    }
    return {
      cfg, c, gs, cells, groups, bandW, B: cfg.band.blocks.map((k) => Math.max(4, Math.round(C * k))), ph,
      p0, T, pF0: p0 + T * cfg.bg.sweep[0], pF1: p0 + T * cfg.bg.sweep[1],
      zc, zk, zC: C, zcols, zrows, ztb, ztc, zact, zjit, act,
    };
  }

  function layout() {
    const vw = stage.clientWidth;
    const vh = stage.clientHeight;
    const mobile = vw < 768;
    const compact = mobile || vh < 520; // phones in portrait or landscape → simplified LV.01 set
    const narrow = compact || vw < vh * .9; // portrait → phone sizes for props and the portal set
    const ground = vh * SPEC.ground;
    const cx = vw * (mobile ? .32 : SPEC.charX);

    /* camera: integrated speed profile (gentle start, slow-down through the door, soft stop) */
    // scroll px ↔ story %: piecewise linear (PACE)
    const pace = []; { let p0 = 0, s0 = 0; for (const [to, r] of PACE) { const k = r * vh * (mobile ? MOBILE_SCROLL : 1); pace.push({ p0, s0, to, k }); s0 += (to - p0) * k; p0 = to; } }
    const scrollAt = (p) => { const q = pace.find((x) => p <= x.to); return q.s0 + (p - q.p0) * q.k; };
    const storyAt = (s) => { const q = findLast(pace, (x) => s >= x.s0) || pace[0]; return q.p0 + (s - q.s0) / q.k; };
    const scrollPx = scrollAt(P_END), pOut = storyAt(scrollPx + vh);      // pOut: story % at which the unpinned hero has left the screen
    const STEP = .05, N = Math.ceil(pOut / STEP), NS = Math.round(P_STOP / STEP);
    const cam = new Float64Array(N + 1), own = new Float64Array(N + 1);
    let v0 = 1;
    const speed = (p) => {
      const ramp = .25 + .75 * smooth(0, 3, p);
      // short roads (one stop per level), full pace again for the ending; every door is crossed at the same slow pace
      const near = Math.min(1, [PC, PC2, PC3].reduce((a, c) => a + Math.exp(-(((p - c) / 1.6) ** 2)), 0));
      const road = .65 - .15 * smooth(PC, PC + 2, p) + .08 * smooth(PC2, PC2 + 2, p) + .42 * smooth(P_STOP - 6, P_STOP - 3, p) - .4 * smooth(P_STOP + 4, P_STOP + 7, p);      // … and an easy walk out
      const slow = road * (1 - near) + .28 * near;
      let stand = 1;                                                         // she stands still under each block
      for (const lv in JUMPS) { const a = JUMPS[lv].at, z = a + JT.hold; stand *= 1 - smooth(a - .5, a, p) * (1 - smooth(z, z + .4, p)); }
      return v0 * ramp * slow * stand;
    };
    // LV.04: the background slows to a stop and exactly that speed passes over to her (own = her way across the screen,
    // in camera px), so her pace on the ground never changes
    for (let i = 1; i <= N; i++) {
      const p = (i - .5) * STEP, d = speed(p) * STEP, hand = smooth(P_STOP - 3.6, P_STOP, p);
      cam[i] = cam[i - 1] + d * (1 - hand); own[i] = own[i - 1] + d * hand;
    }
    v0 = clamp(vw, vh * CAM_FLOOR, vh * 1.9) * CAM_PER_PCT;
    for (let i = 1; i <= N; i++) { cam[i] *= v0; own[i] *= v0; }
    const lerpAt = (arr) => (p) => {
      const f = clamp(p, 0, pOut) / STEP, i = Math.min(N - 1, Math.floor(f));
      return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
    };
    const camAt = lerpAt(cam), ownAt = lerpAt(own);
    const pAt = (c) => { // inverse (cam is monotonic)
      if (c <= 0) return 0;
      if (c >= cam[NS]) return P_STOP;
      let lo = 0, hi = NS;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cam[m] < c) lo = m; else hi = m; }
      return (lo + (c - cam[lo]) / (cam[hi] - cam[lo])) * STEP;
    };

    /* characters: outline height 15% vh (LV.03 19%, LV.04 21%), visual centre at cx, feet on the 82% line */
    const effH = vh * SPEC.charH, effH3 = vh * SPEC.charH3, effH4 = vh * SPEC.charH4;
    const A = charBox(ANCHOR.a, effH, cx, ground);
    const B = spriteBox(effH, cx, ground);
    const C = spriteBox(effH3, cx, ground, SHEET3);
    const D = spriteBox(effH4, cx, ground, SHEET4);

    /* door: 22% vh, bottom of the frame (y=177) on the 82% line */
    const sd = (vh * SPEC.doorH) / DOOR.vbH;
    const dw = DOOR.vbW * sd, dh = DOOR.vbH * sd;
    const doorTop = ground - DOOR.inB * sd;
    const inLoff = DOOR.inL * sd;                   // opening left, relative to door left
    const inW = (DOOR.inR - DOOR.inL) * sd;
    const inTop = doorTop + DOOR.inT * sd;
    // world x of the door's left edge such that the opening's left edge meets cx at p = PC
    const doorWX = cx + camAt(PC) - inLoff;

    /* crossing window: opening edge sweeps from her front to her back */
    const crossFrom = Math.max(A.visR, B.visR) + 4;
    const crossTo = Math.min(A.visL, B.visL) - 2;
    const pCross0 = pAt(doorWX + inLoff - crossFrom);
    const pCross1 = pAt(doorWX + inLoff - crossTo);
    const pExit = pAt(doorWX + dw + 4);            // whole frame left the screen
    const pEdge0 = pAt(doorWX + inLoff);           // opening edge at x = 0

    const camPC = camAt(PC), camEnd = camAt(P_LV2);   // LV.02 only has to cover its own stretch
    const jB = JUMPS[2];
    let H = vh, W, k, bxPC;
    for (let it = 0; it < 5; it++) {
      k = H / BG_B.h; W = BG_B.w * k;
      bxPC = cx + jB.hand[0] * effH - BG_B.gap * k + F_B * (camAt(jB.at) - camPC);   // the block hangs in front of the sky, between tree and lamp
      const need = vw - (bxPC - F_B * (camEnd - camPC));      // right edge must stay ≥ vw at the end
      if (W >= need - .5) break;
      H = need * BG_B.h / BG_B.w;
    }
    const bTop = ground - BG_B.walk * H;

    /* Portals 2 and 3 (door02 pixel / door03 gold): one construction for both. The frame moves 1:1 with the camera and its
       opening edge meets cx at PC2 / PC3; the next world (two layers, ONE box + ONE transform) shows through the opening, a feathered
       front runs right → left to the door while she walks up to it, and — after she has crossed — on past it; the second layer
       (wireframe → illustration, preview → final render) follows later behind a second front. Schedule in story %. */
    const mkX = (def, lch, rch) => {
      const cf = def.cfg, door = def.door;
      const sd = (vh * def.h) / door.vbH, dw = door.vbW * sd, dh = door.vbH * sd;
      const doorTop = ground - door.inB * sd, inLoff = door.inL * sd, inW = (door.inR - door.inL) * sd, inTop = doorTop + door.inT * sd;
      const camRef = camAt(def.PC), doorWX = cx + camRef - inLoff;
      const crossFrom = Math.max(lch.visR, rch.visR) + 4, crossTo = Math.min(lch.visL, rch.visL) - 2;
      const cross0 = pAt(doorWX + inLoff - crossFrom), cross1 = pAt(doorWX + inLoff - crossTo);
      const exit = pAt(doorWX + dw + 4), edge0 = pAt(doorWX + inLoff);
      // background box: aspect kept, walkline on the 82% line, grows only if the travel needs more width
      const bg = def.bg, camEdge = camAt(Math.min(edge0, cross1 + cf.bg.after[1] - .6)), camEndX = camAt(def.until);
      let Hx = vh, Wx, kx, bx0;
      for (let it = 0; it < 5; it++) {
        kx = Hx / bg.h; Wx = bg.w * kx;
        bx0 = cx - bg.focusSrcX * kx;                                     // what sits behind her at the crossing
        const bxEdge0 = bx0 - def.F * (camEdge - camRef);
        if (bxEdge0 > -vw * .02) bx0 -= bxEdge0 + vw * .02;
        const need = vw - (bx0 - def.F * (camEndX - camRef));
        if (Wx >= need - .5) break;
        Hx = need * bg.h / bg.w;
      }
      const bTopX = ground - bg.walk * Hx;
      // schedule
      const doorStart = clamp(Math.max(pAt(doorWX + dw / 2 - vw * .84), cf.build.from), cf.build.from, cross0 - 3.2);
      const doorEnd = doorStart + cf.build.dur;
      const pWin0 = doorEnd - .2, pWin1 = Math.max(pWin0 + .6, Math.min(pWin0 + cf.window.glow, cross0 - .2));
      const pFEnd = cross0 - cf.window.endBeforeCross;
      const pBw = Math.max(doorEnd + .2, Math.min(pWin1, pFEnd - cf.window.lead));
      const Tw = Math.max(cf.window.minLen, pFEnd - pBw);
      const q = {
        doorStart, doorEnd, pWin0, pWin1, pF0: pBw + Tw * cf.bg.sweep[0], pF1: pBw + Tw * cf.bg.sweep[1],
        pB0: cross0 + cf.bg.after[0] * (cross1 - cross0), pB1: cross1 + cf.bg.after[1],
        pA0: cross1 + cf.art.start, pA1: cross1 + cf.art.start + cf.art.dur,
        fw: Math.round(vw * (compact ? cf.bg.featherCompact : cf.bg.feather)), fwA: Math.round(vw * (compact ? cf.art.featherCompact : cf.art.feather)),
      };
      return { def, cf, sd, dw, dh, doorTop, inLoff, inW, inTop, camRef, doorWX, crossFrom, crossTo, cross0, cross1, exit, edge0,
        W: Wx, H: Hx, k: kx, bx0, bTop: bTopX, bBottom: bTopX + Hx, q };
    };
    const XD = [
      { cfg: PORTALS[1], door: DOOR2, h: SPEC.doorH2, PC: PC2, bg: BG_C, F: F_C, until: PC3 + 6, el: doorEl2, glow: doorGlow2, svgScene: sceneC, art: cArt, imgs: [bgCw, bgCa] },
      { cfg: PORTALS[2], door: DOOR3, h: SPEC.doorH3, PC: PC3, bg: BG_D, F: F_D, until: P_STOP, el: doorEl3, glow: doorGlow3, svgScene: sceneD, art: dArt, imgs: [bgDr, bgDf] },
    ];
    const x2 = mkX(XD[0], B, C), x3 = mkX(XD[1], C, D);
    const X = [x2, x3];

    /* item sizes + the portal set (placed relative to the door, before the free road is known) */
    const strokePx = mobile ? 2.2 : 2.6;
    const blockPx = SK.grid * Math.max(1, Math.round(effH * .38 / SK.grid));      // block + bursting logos: whole multiples of the 24-px art
    const lvH = { 1: effH, 2: effH, 3: effH3, 4: effH4 };                         // her height in each level
    const blockY = (cfg, eff = effH, size = blockPx, rise = cfg.rise) => ground - (cfg.hand[1] + rise) * eff - size;    // top edge: its underside is exactly where her hand gets to
    const sizeOf = (it) => { const h = (narrow && it.hm ? it.hm : it.h) * vh, sc = h / it.vbH; return { h, sc, w: it.vbW * sc }; };
    const setItems = items.filter((it) => it.set);
    setItems.forEach((it) => {
      const z = sizeOf(it); it.sc = z.sc; it.w = z.w; it.hpx = z.h;
      it.on = !(compact && it.compact === false);
      const gap = it.gap * dw;
      it.wx = it.side < 0 ? doorWX - gap - z.w / 2 : doorWX + dw + gap + z.w / 2;
      it.start = clamp(pAt(it.wx + it.w / 2 - vw * .96), .35, 16); it.dur = 1.5;   // drawn once fully on screen
    });
    const leftSet = setItems.filter((it) => it.on && it.side < 0);
    const setLeft = leftSet.length ? Math.min(...leftSet.map((it) => it.wx - it.w / 2)) : doorWX - dw * .3;

    /* draw schedule for LV.01 items: always in front of her, on the free road before the portal set */
    const DUR = 1.9, GAP = .8, FRONT = 40;
    let last = 0, first = true;
    // LV.01 only: how far left of her usual place she still is (px, ≤ 0). Tied to the camera, so she stands still when it does (jump)
    const lead = cx - vw * (mobile ? START_X.mobile : START_X.desktop), camIn = camAt(pCross0 - .4);
    const leadAt = (p) => -lead * (1 - clamp(camAt(p) / camIn, 0, 1)) ** 1.6;
    const live = [];
    const road = setLeft - 24 - cx;
    const block1 = items.find((it) => it.block);
    Object.assign(block1, { on: true, sc: blockPx / 100, w: blockPx, hpx: blockPx, start: .35, dur: 1.9, wx: cx + leadAt(JUMPS[1].at) + camAt(JUMPS[1].at) + JUMPS[1].hand[0] * effH });
    items.forEach((it) => {
      if (it.set || it.block) return;
      it.on = !(compact && it.mobile === false);
      if (!it.on) return;
      const z = sizeOf(it);
      it.sc = z.sc; it.w = z.w; it.hpx = z.h; it.wx = cx + (narrow && it.tm != null ? it.tm : it.t) * road;
      live.push(it);
    });
    const topOf = (it) => (it.block ? blockY(JUMPS[1]) : it.y != null ? it.y * vh - it.hpx / 2 : ground - BASE_Y[it.svg] * it.sc);
    live.sort((a, b) => a.wx - b.wx);
    const placed = [{ l: block1.wx - block1.w / 2, r: block1.wx + block1.w / 2, t: topOf(block1), b: topOf(block1) + blockPx }];
    const spot = cx + leadAt(JUMPS[1].at) + camAt(JUMPS[1].at);
    placed.push({ l: spot - effH * .5, r: spot + effH * .8, t: ground - effH * 1.5, b: ground });       // room for her to jump
    live.forEach((it) => {
      const place = () => {
        const start = Math.max(first ? .35 : last + GAP, pAt(it.wx - vw * .88));
        // her front edge + a margin: the whole stroke must finish while the item is still ahead of her
        const behind = cx + FRONT + it.w / 2 - (it.wx - camAt(start + DUR));
        return { start, behind };
      };
      const cap = setLeft - 8 - it.w / 2, t0 = topOf(it), t1 = t0 + it.hpx;
      let r;
      for (let n = 0; n < 12; n++) {
        // never overlap an object already placed (6 px apart), then never start drawing behind her
        const hit = placed.find((o) => it.wx - it.w / 2 < o.r + 6 && it.wx + it.w / 2 > o.l - 6 && t0 < o.b && t1 > o.t);
        if (hit) { it.wx = hit.r + 6 + it.w / 2; continue; }
        r = place();
        if (r.behind <= 0 || it.wx >= cap) break;
        it.wx = Math.min(cap, it.wx + r.behind + 4);
      }
      if (!r) r = place();
      placed.push({ l: it.wx - it.w / 2, r: it.wx + it.w / 2, t: t0, b: t1 });
      it.start = Math.min(r.start, 12.5); it.dur = DUR; last = it.start; first = false;
    });
    live.push(block1);
    // door: drawn once it is on screen, opening lights up before she reaches it
    const doorStart = clamp(Math.max(pAt(doorWX + dw / 2 - vw * .84), last + .8), JUMPS[1].at + JT.hold - .6, pCross0 - 4.4);
    const doorEnd = doorStart + 2.4;
    const pWin0 = doorEnd - .4, pWin1 = Math.max(pWin0 + .6, Math.min(pWin0 + 1.6, pCross0 - .2));

    /* Portal 1 window (story %) and the portal set's feasibility: an object only takes part if it can be
       fully drawn and seen before it breaks — otherwise it is left out on that viewport */
    const P1 = PORTALS[0], wcfg = P1.window, ph = P1.phase;
    const pFEnd = pCross0 - wcfg.endBeforeCross;
    const pB0 = Math.max(doorStart + 1.2, Math.min(doorEnd + wcfg.afterDoor, pFEnd - wcfg.lead));
    const T = Math.max(wcfg.minLen, pFEnd - pB0);
    setItems.forEach((it) => {
      if (!it.on) return;
      it.u0 = Math.max(it.uBase, (it.start + it.dur + ph.ready - pB0) / T);
      if (it.u0 + it.span > ph.latest) it.on = false;
    });
    setItems.forEach((it) => { if (it.on) live.push(it); });
    items.forEach((it) => { it.el.style.display = it.on ? '' : 'none'; });
    live.forEach((it) => {
      const top = topOf(it);
      it.left = it.wx - it.w / 2; it.top = top;
      Object.assign(it.el.style, { left: `${it.left}px`, top: `${top}px`, width: `${it.w}px`, height: `${it.hpx}px` });
      it.g.style.strokeWidth = (strokePx / it.sc).toFixed(3);
    });

    /* ground: original 1600×24 tile, unscaled, repeated across the LV.01 stretch */
    const gFrom = -vw, gTo = doorWX + dw + vw * 1.2;
    const nTiles = Math.ceil((gTo - gFrom) / 1598);
    while (groundTiles.length < nTiles) {
      const t = makeInk('ground');
      t.g.style.strokeWidth = String(strokePx);
      worldA.prepend(t.el);
      groundTiles.push(t);
    }
    groundTiles.forEach((t, i) => {
      t.el.style.display = i < nTiles ? '' : 'none';
      t.left = gFrom + i * 1598;
      Object.assign(t.el.style, { left: `${gFrom + i * 1598}px`, top: `${ground - 12}px`, width: '1600px', height: '24px' });
    });

    /* place static boxes */
    const place = (el, b) => Object.assign(el.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.w}px`, height: `${b.h}px` });
    place(charA, A);
    place(charB, B);
    place(charC, C);
    place(charD, D);
    [[charB, B], [charC, C], [charD, D]].forEach(([el, b]) => { el.style.transformOrigin = `${b.ox}px ${b.oy}px`; });
    Object.assign(doorEl.style, { left: `${doorWX}px`, top: `${doorTop}px`, width: `${dw}px`, height: `${dh}px` });
    doorG.style.strokeWidth = ((mobile ? 2.6 : 3) / sd).toFixed(3);
    Object.assign(doorGlow.style, { left: `${inLoff}px`, top: `${DOOR.inT * sd}px`, width: `${inW}px`, height: `${(DOOR.inB - DOOR.inT) * sd}px` });
    const grad = (c, t, b) => `linear-gradient(${c.sky} 0 ${Math.max(0, t + b - 1)}px, ${c.base} ${Math.max(0, t + b - 1)}px)`;
    X.forEach((x) => {
      const d = x.def, dr = d.door;
      Object.assign(d.el.style, { left: `${x.doorWX}px`, top: `${x.doorTop}px`, width: `${x.dw}px`, height: `${x.dh}px` });
      Object.assign(d.glow.style, { left: `${x.inLoff}px`, top: `${dr.inT * x.sd}px`, width: `${x.inW}px`, height: `${(dr.inB - dr.inT) * x.sd}px` });
      d.imgs.forEach((im) => Object.assign(im.style, { width: `${x.W}px`, height: `${x.H}px` }));
      d.svgScene.style.background = grad(d.bg.a, x.bTop, x.H);
      d.art.style.background = grad(d.bg.b, x.bTop, x.H);
    });
    Object.assign(scanEl.style, { width: `${x3.q.fwA}px` });
    [bgB, bgM].forEach((im) => Object.assign(im.style, { width: `${W}px`, height: `${H}px` }));
    bgM.style.transformOrigin = '0 0';
    const bBottom = bTop + H;
    sceneB.style.background = `linear-gradient(${BG_B.sky} 0 ${Math.max(0, bBottom - 1)}px, ${BG_B.base} ${Math.max(0, bBottom - 1)}px)`;

    /* skills ------------------------------------------------------------------------------------------ */
    skillItems.forEach((it) => {
      it.on = true;
      it.fly.style.display = it.on ? '' : 'none';
      it.slot.style.display = it.on ? '' : 'none';
      it.size = JUMPS[it.lv].card ? Math.round(JUMPS[it.lv].card * lvH[it.lv]) : blockPx;
      Object.assign(it.fly.style, { width: `${it.size}px`, height: `${it.size}px` });
      Object.assign(it.pop.style, { width: `${it.size}px`, height: `${it.size}px`, left: `${-it.size / 2}px`, top: `${-it.size / 2}px` });
    });
    const vis = skillItems.filter((it) => it.on);
    // jump levels: her jump box, the block and the arc the logos open into (block-relative px); then one GSAP timeline each
    /* tray: current stage in detail, finished stages as one badge each. One slot size for the whole run,
       chosen so the widest state fits the screen (320 px included). */
    const TR = SK.tray, pad = mobile ? TR.padM : TR.pad, gap = mobile ? TR.gapM : TR.gap, gapB = mobile ? TR.gapBM : TR.gapB;
    const groups = tray.groups.filter((gr) => gr.items.some((it) => it.on));
    const capFont = mobile ? 11 : 13;
    groups.forEach((gr) => {   // a badge keeps its group name above it: reserve that label's width
      gr.cap.style.fontSize = `${capFont}px`; gr.capN.style.display = 'none';
      gr.capW = gr.cap.offsetWidth; gr.capN.style.display = '';
    });
    const capMax = Math.max(...groups.map((gr) => gr.capW));
    let s = Math.min(mobile ? TR.sM : TR.s, Math.round(vh * (mobile ? .045 : .058)));     // short screens: smaller, clear of the ground line
    const cell = (gr, sz, end) => (mobile && !end ? sz : Math.max(sz, capMax));      // folded groups stand in equal columns, as wide as the badge or the longest name (phones: names only once all four are folded)
    for (let guard = 0; guard < 40; guard++) {
      const fits = groups.every((gr, n) => {
        const cnt = gr.items.filter((it) => it.on).length;
        const before = groups.slice(0, n).reduce((a, q) => a + cell(q, s) + gapB, 0);
        return before + cnt * s + (cnt - 1) * gap <= vw - 2 * pad;
      });
      if (fits || s <= 20) break;
      s--;
    }
    // under the title, its place kept free from the start (nothing is drawn there until the first skill lands); the logos and blocks keep clear of its lower edge
    const copyRect = heroCopy.getBoundingClientRect(), stageTop = stage.getBoundingClientRect().top;
    const trayTop = Math.round(copyRect.bottom - stageTop + clamp(vh * .03, 10, 30) + capFont * 1.25 + 7), trayB = trayTop + s;
    jumps.forEach((j) => {
      const { cfg, lv } = j, list = vis.filter((it) => it.lv === lv), b = [A, B, C, D][lv - 1], eff = lvH[lv];
      const size = lv < 3 ? blockPx : Math.round(eff * .36), card = list[0].size;
      // the arc needs room under the tray: on short screens she jumps a little lower
      const rise = lv < 3 ? cfg.rise : clamp((ground - size - card * 1.25 - trayB - 8) / eff - cfg.hand[1], .07, cfg.rise);
      j.top = blockY(cfg, eff, size, rise); j.size = size; j.hx = cx + (lv === 1 ? leadAt(cfg.at) : 0) + cfg.hand[0] * eff;                 // screen x of the block while she jumps
      j.F = [1, F_B, F_C, F_D][lv - 1]; j.cam0 = camAt(cfg.at); j.rise = rise * eff; j.list = list;
      if (j.img) Object.assign(j.box.style, { width: `${JCELL.w * eff}px`, height: `${JCELL.h * eff}px`,
        left: `${cx - JCELL.cx * eff - b.left}px`, top: `${ground - JCELL.base * JCELL.h * eff - b.top}px` });
      if (j.block) Object.assign(j.block.style, { width: `${size}px`, height: `${size}px`, top: `${j.top}px`, left: `${-size / 2}px` });
      Object.assign(j.hit.style, { width: `${size * 1.8}px`, left: `${-size * .9}px`, top: `${size * .86}px` });
      Object.assign(j.rays.style, { width: `${size * 2}px`, left: `${-size}px`, top: `${-size * 1.02}px` });
      // arc: as wide as the logos need, but clear of the tray and the screen edges
      const n = list.length, half = (n - 1) / 2, want = Math.max(eff * (lv < 3 ? .92 : .8), half * card * 1.12), fall = cfg.fall || .62;
      let ax = 0, rx = Math.min(want, j.hx - card / 2 - 8, vw - j.hx - card / 2 - 8);
      if (lv > 2) {                                                                              // wider fans may lean to the right instead of shrinking
        rx = Math.min(want, (vw - 16 - card * 1.2) / 2);
        ax = Math.max(0, 8 + card * .6 + rx - j.hx);
        ax = Math.min(ax, Math.max(0, vw - 8 - card * .6 - rx - j.hx));
      }
      // height: open upwards, but stay below the tray
      let ry = Math.min(eff * (lv < 3 ? .8 : .5), (j.top - card * 1.25 - trayB - 6) * .88);
      ry = Math.max(ry, 0);
      list.forEach((it, i) => {
        const a = (i - half) / half;                                                           // −1 … 1
        it.ax = ax + a * rx; it.ay = -card * .62 - ry * (1 - fall * a * a); it.ar = a * (lv < 3 ? 14 : 8);
        it.pc = cfg.at + JT.collect + i * JT.collectGap;                                       // leaves for the tray
        it.y0 = j.top + it.ay;
      });
      // she walks on while the logos hang: the first one must still be on screen when it leaves for the tray
      const drift = j.F * (camAt(cfg.at + JT.collect) - j.cam0), ax0 = Math.min(...list.map((it) => it.ax)), ax1 = Math.max(...list.map((it) => it.ax));
      const lean = clamp(6 + card * .58 + drift - j.hx - ax0, 0, Math.max(0, vw - 6 - card * .58 - j.hx - ax1));
      list.forEach((it) => { it.ax += lean; });
      buildJump(j);
    });
    /* tray: when each stage opens and folds, and where every group stands in the centred row */
    const openW = (gr) => { const n = gr.items.filter((it) => it.on).length; return n * s + (n - 1) * gap; };
    groups.forEach((gr) => { gr.xs = []; });
    // the row's states in turn: 0 = group 0 open · 1 = it is folded · 2 = group 1 opens beside it · 3 = both folded · …
    for (let st = 0; st < groups.length * 2; st++) {
      const done = (st + 1) >> 1, row = groups.slice(0, st % 2 ? done : done + 1), w = row.map((gr, i) => (i < done ? cell(gr, s, done === groups.length) : openW(gr)));
      let x = (vw - w.reduce((a, b) => a + b, 0) - (row.length - 1) * gapB) / 2;
      row.forEach((gr, i) => { gr.xs[st] = x + (i < done ? (w[i] - s) / 2 : 0); x += w[i] + gapB; });     // left edge of its badge / first slot
    }
    groups.forEach((gr, n) => {
      const its = gr.items.filter((it) => it.on);
      for (let st = 0; st < 2 * n; st++) gr.xs[st] = gr.xs[2 * n];               // not there yet
      gr.y = trayTop; gr.half = openW(gr) / 2;
      its.forEach((it, j) => {
        it.dx = j * (s + gap); it.dy = gr.y;                                              // detail slot (top-left, from the group's x)
        it.mk = .4; it.mx = s * .3; it.my = gr.y + s * .3;                                // folding: they shrink into the middle of the badge and make way for its icon
        it.tx = gr.xs[2 * n] + it.dx + s / 2; it.ty = it.dy + s / 2;                                     // flight target (centre)
        Object.assign(it.slot.style, { width: `${s}px`, height: `${s}px` });
      });
      gr.vis = its;
      // stage n takes its place in the row just before its first logo sets off; collapses after its portal crossing
      const pcs = its.map((it) => it.pc);
      gr.a0 = Math.min(...pcs) - 1.2; gr.a1 = Math.min(...pcs); gr.in = gr.a1 + SK.fly;
      const crossed = gr.lv === 1 ? pCross1 : gr.lv === 2 ? x2.cross1 : gr.lv === 3 ? x3.cross1 : Math.max(...pcs) + SK.fly + .3;   // LV.04: once its last skill is in
      gr.c0 = crossed + TR.collapse[0]; gr.c1 = crossed + TR.collapse[1];
      Object.assign(gr.badge.style, { width: `${s}px`, height: `${s}px`, transform: `translate3d(0,${gr.y}px,0)` });
      Object.assign(gr.cap.style, { bottom: `${vh - gr.y + 5}px`, fontSize: `${capFont}px` });
    });
    // all four folded: the badges grow into the space the open row needed
    const endW = groups.reduce((a, gr) => a + cell(gr, s, true) + gapB, -gapB), trayK = clamp((vw - 2 * pad) / endW, 1, mobile ? 1.6 : 1.4);
    trayEl.style.transformOrigin = `50% ${trayTop - capFont * 1.25 - 7}px`;
    tray.groups.forEach((gr) => { gr.el.style.display = groups.includes(gr) ? '' : 'none'; });

    /* Sketch → Pixel (Portal 1) — shared layout, see PORTALS */
    fx.width = vw; fx.height = vh;
    const brk = portalLayout(P1, { vw, vh, compact, doorWX, doorTop, dw, sd, inLoff, inW, inTop, ground, p0: pB0, T, setItems });
    brk.pSettle = pCross1 + P1.char.settle; brk.pEnd = pCross1 + P1.char.end;           // character timeline
    brk.pB0 = pCross0 + P1.bg.after[0] * (pCross1 - pCross0); brk.pB1 = pCross1 + P1.bg.after[1];   // background, after the door
    brk.pBgEnd = brk.pB1 + P1.bg.end; brk.pFEnd = pFEnd;

    const lv4 = vis.filter((it) => it.lv === 4);
    G = {
      ownAt, lead, leadAt, pOut, scrollAt, storyAt,
      grow2: SPEC.charH3 / SPEC.charH, grow3: SPEC.charH4 / SPEC.charH3,
      pAll: Math.max(...lv4.map((it) => it.pc)) + SK.fly,       // the last skill has landed
      vw, vh, mobile, compact, narrow, ground, cx, v0, camAt, pAt, A, B, sd, dw, dh, doorTop, doorWX, inLoff, inW, inTop,
      crossFrom, crossTo, pCross0, pCross1, pExit, pEdge0, W, H, k, bxPC, camPC, bTop, live, doorStart, doorEnd,
      C, D, x: X, x2, x3,
      pWin0, pWin1, scrollPx, skills: vis, groups, s, trayB, trayK, brk, bBottom, road, setLeft,
      cycle: WALK.frameVh * SHEET.n * vh, setItems: setItems.filter((it) => it.on),
      walkRate: (() => {   // cycles per camera px: LV.01 / LV.02 as before; LV.03 / LV.04 locked to their strides; eased over each crossing
        const cycle = WALK.frameVh * SHEET.n * vh;
        const w = { r1: 1 / (cycle * WALK.lv01Slow), r2: F_B / cycle, r3: F_C / (WALK.stride3 * effH3), r4: F_D / (WALK.stride4 * effH4),
          a0: camAt(x2.cross0), a1: camAt(x2.cross1), b0: camAt(x3.cross0), b1: camAt(x3.cross1) };
        return w;
      })(),
    };
    placeCopy();
    portalColours(); warmPortal();
  }

  /* One jump, in story % from `at`: crouch → push off, arm up → touch → land. The touch knocks the block up; the logos pop out of its
     top one after the other and open into an arc. (Their flight to the tray is renderSkills, as for every other skill.) */
  function buildJump(j) {
    if (j.tl) j.tl.kill();
    const bounce = j.lv === 1 ? items.find((it) => it.block).svgEl : j.block, spark = j.lv === 1 ? $('g path:last-child', bounce) : null;
    const pops = j.list.map((it) => it.pop);
    if (j.lv === 1) j.box = stick ? stick.svg : charA.firstElementChild;
    gsap.set([j.box, bounce, ...pops], { clearProps: 'transform' });
    gsap.set(bounce, { transformOrigin: '50% 100%' });
    const tl = j.tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    const up = JT.up + (j.img ? 0 : .15);                                                   // the rig stretches its legs on the ground first
    if (j.img) tl.fromTo(j.img, { xPercent: 0 }, { xPercent: -75, duration: 0, immediateRender: false }, JT.land - .15)     // landing
      .set(j.img, { xPercent: -25 }, JT.up).set(j.img, { xPercent: -50 }, JT.reach);
    tl.fromTo(j.box, { y: 0 }, { y: -j.rise, duration: JT.hit - up, ease: 'power2.out' }, up)
      .to(j.box, { y: 0, duration: JT.land - JT.hit, ease: 'power2.in' }, JT.hit)
      // the knock: squashed from below, thrown up and stretched, back down with a bounce
      .fromTo(bounce, { y: 0 }, { y: -j.size * .62, duration: .26, ease: 'power3.out' }, JT.hit)
      .to(bounce, { y: 0, duration: .75, ease: 'bounce.out' }, JT.hit + .26)
      .fromTo(bounce, { scaleX: 1, scaleY: 1 }, { scaleX: 1.16, scaleY: .78, duration: .07 }, JT.hit)
      .to(bounce, { scaleX: .92, scaleY: 1.1, duration: .12 }, JT.hit + .07)
      .to(bounce, { scaleX: 1.07, scaleY: .93, duration: .28 }, JT.hit + .24)
      .to(bounce, { scaleX: 1, scaleY: 1, duration: .5, ease: 'elastic.out(1, .4)' }, JT.hit + .52)
      .fromTo(j.hit, { autoAlpha: 0, scale: .5 }, { autoAlpha: 1, scale: 1.15, duration: .14, ease: 'power2.out' }, JT.hit)
      .to(j.hit, { autoAlpha: 0, scale: 1.35, duration: .4 }, JT.hit + .34)
      .fromTo(j.rays, { autoAlpha: 0, y: j.size * .3, scale: .4 }, { autoAlpha: 1, y: -j.size * .35, scale: 1, duration: .24, ease: 'power2.out' }, JT.hit + .06)
      .to(j.rays, { autoAlpha: 0, y: -j.size * .9, scale: 1.2, duration: .5 }, JT.hit + .5);
    if (spark) tl.fromTo(spark, { opacity: 1 }, { opacity: .15, duration: .2 }, JT.hit + .1);
    else tl.fromTo(j.block.lastChild, { opacity: 0 }, { opacity: 1, duration: .01 }, JT.hit + .1).fromTo(j.block.firstChild, { opacity: 1 }, { opacity: 0, duration: .01 }, JT.hit + .1);
    j.list.forEach((it, i) => {
      const t = JT.hit + .08 + i * JT.popGap;
      tl.fromTo(it.pop, { opacity: 0 }, { opacity: 1, duration: .01 }, t)
        .fromTo(it.pop, { x: 0 }, { x: it.ax, duration: JT.pop, ease: 'sine.out' }, t)
        .fromTo(it.pop, { y: j.size * .3 }, { y: it.ay, duration: JT.pop, ease: 'back.out(1.5)' }, t)
        .fromTo(it.pop, { scale: .15, rotation: -it.ar * 2.5 }, { scale: 1, rotation: it.ar, duration: JT.pop, ease: 'back.out(2.2)' }, t);
    });
  }
  function renderJumps(p, cam) {
    jumps.forEach((j) => {
      const t = p - j.cfg.at, sx = j.hx - j.F * (cam - j.cam0);
      const jumping = t > 0 && t < JT.hold && !!j.img && j.img.complete && j.img.naturalWidth > 0;       // sheet not there yet → she simply keeps standing
      if (j.img) setClass(j.host, 'is-jumping', jumping);
      j.tl.time(clamp(t, 0, j.tl.duration()), true);
      if (j.block) setStyle(j.block, 'marginLeft', `${sx.toFixed(1)}px`);
      if (j.lv === 4) setStyle(j.block, 'opacity', (1 - smooth(G.pAll - 1.4, G.pAll, p)).toFixed(3));      // gone before the last group folds
      const on = t > JT.hit && t < JT.collect + j.list.length * JT.collectGap + .1;
      setStyle(j.burst, 'visibility', on ? 'visible' : 'hidden');
      if (on) setStyle(j.burst, 'transform', `translate3d(${sx.toFixed(1)}px,${j.top}px,0)`);
    });
  }

  // the area taken by the title and the tray under it
  function placeCopy() {
    const rg = document.createRange(); rg.selectNodeContents($('h1', heroCopy));
    G.copyL = $('h1', heroCopy).getBoundingClientRect().left; G.navL = $('.site-nav').getBoundingClientRect().left - 10;
    G.copyR = rg.getBoundingClientRect().right; G.copyB = G.trayB;
  }
  // LV.01 sun / high clouds: gone before they would slide behind the title
  function skyFade(cam) {
    G.live.forEach((it) => { if (it.y != null && it.top < G.copyB) setStyle(it.el, 'opacity', smooth(G.copyR + 10, G.copyR + 90, it.left - cam).toFixed(2)); });
  }

  /* next world's colours for the squares: sampled once from the decoded LV.02 image (palette until then) */
  let bgPix = null;
  const SKY_B = veiled(BG_B.sky, 2), BASE_B = veiled(BG_B.base, 2);
  function readBgPixels() {
    if (bgPix || !bgB.naturalWidth) return;
    try {
      const c = document.createElement('canvas'); c.width = Math.round(BG_B.w / 4); c.height = Math.round(BG_B.h / 4);
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bgB, 0, 0, c.width, c.height);
      bgPix = x.getImageData(0, 0, c.width, c.height);
    } catch (_) { bgPix = null; }
  }
  const hex2 = (v) => ((Math.round(v) & 0xf0) | 8).toString(16).padStart(2, '0');
  const LUMA_MAX = 185;
  function portalColours() {
    const g = G, b = g.brk;
    if (!b) return;
    for (const s of b.cells) {
      if (!bgPix) { s.col = null; continue; }
      const cam = g.camAt(s.pf), bx = Math.max(g.vw - g.W, g.bxPC - F_B * (cam - g.camPC));
      const sx = (s.tx - cam - bx) / g.k, sy = (s.ty - g.bTop) / g.k;
      if (sy < 0) { s.col = BG_B.sky; continue; }
      if (sy >= BG_B.h) { s.col = BG_B.base; continue; }
      const px = clamp(Math.floor(sx / 4), 0, bgPix.width - 1), py = clamp(Math.floor(sy / 4), 0, bgPix.height - 1), i = (py * bgPix.width + px) * 4;
      // 4-bit like the items; very pale colours are toned down so the square still reads on paper
      const r = bgPix.data[i], gg = bgPix.data[i + 1], bb = bgPix.data[i + 2], Y = .2126 * r + .7152 * gg + .0722 * bb;
      const kY = Y > LUMA_MAX ? LUMA_MAX / Y : 1;
      s.col = '#' + hex2(r * kY) + hex2(gg * kY) + hex2(bb * kY);
    }
  }

  /* ------------------------------------------------------------------ render(p) */
  const cache = new Map();
  const setStyle = (el, prop, val) => {
    let c = cache.get(el); if (!c) { c = {}; cache.set(el, c); }
    if (c[prop] !== val) { c[prop] = val; if (prop[0] === '-' && prop[1] === '-') el.style.setProperty(prop, val); else el.style[prop] = val; }
  };
  const setClass = (el, cls, on) => {
    const key = 'class:' + cls; let c = cache.get(el); if (!c) { c = {}; cache.set(el, c); }
    if (c[key] !== on) { c[key] = on; el.classList.toggle(cls, on); }
  };
  const setText = (el, txt) => { let c = cache.get(el); if (!c) { c = {}; cache.set(el, c); } if (c.text !== txt) { c.text = txt; el.textContent = txt; } };

  let stick = null, spriteImg = null, spriteImgC = null, spriteImgD = null, frameIdx = -1;
  function walk(phi, jump = null) {
    if (stick) stick.pose(phi, jump);
    const f = Math.floor((((phi % 1) + 1) % 1) * SHEET.n) % SHEET.n;     // both sheets: 8 frames = one full cycle (two steps)
    if (f !== frameIdx) {
      frameIdx = f;
      const t = `translate3d(${-(f % SHEET.cols) * 25}%,${-Math.floor(f / SHEET.cols) * 50}%,0)`;
      if (spriteImg) spriteImg.style.transform = t;
      if (spriteImgC) spriteImgC.style.transform = t;
      if (spriteImgD) spriteImgD.style.transform = t;
    }
  }
  // one walk phase for every world — a pure function of the camera (so it stops with the scroll and runs backwards):
  // distance walked on the current ground ÷ that world's cycle length; the rate eases r2 → r3 across Portal 2's crossing,
  // so both halves of her (LV.02 | LV.03) show the same pose while she steps through
  function walkPhaseRaw(cam, w, c1) {
    if (cam <= c1) return cam * w.r1;
    // segments after Portal 1: [from, to, rate in, rate out] — constant where in == out, eased across a portal's crossing
    const seg = [[c1, w.a0, w.r2, w.r2], [w.a0, w.a1, w.r2, w.r3], [w.a1, w.b0, w.r3, w.r3], [w.b0, w.b1, w.r3, w.r4], [w.b1, Infinity, w.r4, w.r4]];
    let ph = c1 * w.r1;
    for (const [a, b, r0, r1] of seg) {
      const m = Math.min(cam, b) - a;
      if (m <= 0) break;
      ph += m * (r0 + (r1 - r0) * (b > a && isFinite(b) ? m / (b - a) / 2 : 0));
    }
    return ph;
  }
  // cam = ground covered: the camera's way, plus her own once the background stands still
  const walkPhase = (cam) => walkPhaseRaw(cam, G.walkRate, G.camPC);

  const tf = (x, y, s) => `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${s.toFixed(3)})`;
  function renderSkills(p, cam) {
    const g = G, list = g.skills;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const e = clamp((p - it.pc) / SK.fly, 0, 1);
      const landed = e >= 1;
      setClass(it.slot, 'on', landed);
      const j = jumpOf(it.lv), sx = j.hx - j.F * (cam - j.cam0) + it.ax;      // from its place in the arc (LV.01: the sketch turns into the pixel item)
      setStyle(it.pop, 'visibility', e > 0 ? 'hidden' : 'inherit');
      // flight (front-most layer): stepped arc from the prop into its tray slot
      if (e <= 0 || landed) { setStyle(it.fly, 'opacity', '0'); continue; }
      const eq = Math.floor(ease(e) * 6) / 6;
      const x = sx + (it.tx - sx) * eq, y = it.y0 + (it.ty - it.y0) * eq - Math.sin(Math.PI * eq) * g.vh * .015;
      const sc = 1 + (g.s / it.size - 1) * eq;
      setStyle(it.fly, 'opacity', '1');
      setStyle(it.fly, 'transform', tf(x - it.size / 2, y - it.size / 2, sc));
    }
  }

  /* tray: pure function of p (also used, frozen, by reduced motion). names: a finished still frame */
  function renderTray(p, names) {
    const g = G;
    if (!g.groups) return;
    if (!names) {
      setStyle(trayEl, 'opacity', (1 - smooth(P_END - 5, P_END - .8, p)).toFixed(3));
      const dk = smooth(g.pCross0, g.pCross1, p);
      setStyle(trayEl, '--dk', dk.toFixed(2));  // follows the world's paper → pixel tone
      setClass(trayEl, 'is-dark', dk >= .5);
    }
    const fold = g.groups.map((gr) => smooth(gr.c0, gr.c1, p));            // 0 open → 1 one badge
    const steps = g.groups.flatMap((gr, n) => (n ? [smooth(gr.a0, gr.a1, p), fold[n]] : [fold[n]]));      // every step re-centres the row
    setStyle(trayEl, 'transform', `scale(${(1 + (g.trayK - 1) * fold[fold.length - 1]).toFixed(3)})`);
    g.groups.forEach((gr, n) => {
      const shown = p >= gr.in;                                            // no empty boxes: a group is there from its first skill on
      setStyle(gr.el, 'visibility', shown ? 'visible' : 'hidden');
      if (!shown) return;
      const k = fold[n], gx = steps.reduce((x, f, i) => x + (gr.xs[i + 1] - gr.xs[i]) * f, gr.xs[0]);
      setStyle(gr.el, 'transform', `translate3d(${gx.toFixed(1)}px,0,0)`);
      setStyle(gr.cap, 'opacity', (smooth(gr.in, gr.in + .4, p) * (g.mobile ? Math.max(1 - k * 2, smooth(.75, 1, fold[fold.length - 1])) : 1)).toFixed(2));
      setStyle(gr.cap, 'transform', `translateX(calc(${(gr.half + (g.s / 2 - gr.half) * k).toFixed(1)}px - 50%))`);      // centred over its row, then over its badge
      if (!n && !names) setStyle(gr.cap, '--edge', `${clamp(g.edge - gx - gr.half + gr.capW / 2, -40, 999).toFixed(0)}px`);      // LV.01's caption changes colour with the title
      gr.vis.forEach((it) => {
        const x = it.dx + (it.mx - it.dx) * k, y = it.dy + (it.my - it.dy) * k, sc = 1 + (it.mk - 1) * k;
        setStyle(it.slot, 'transform', tf(x, y, sc));
        setStyle(it.slot, 'opacity', (1 - smooth(.55, .9, k)).toFixed(2));
      });
      const badge = k >= .5;
      setStyle(gr.badge, 'opacity', smooth(.5, .85, k).toFixed(2));
      setClass(gr.el, 'is-badge', badge);
      // caption: the group name + the skill just collected (no counts)
      const got = gr.vis.filter((it) => p >= it.pc + SK.fly);
      let txt = '';
      if (!badge && !names) {
        const lastGot = got.length ? got.reduce((a, b) => (b.pc > a.pc ? b : a)) : null;
        txt = lastGot && p < lastGot.pc + SK.fly + SK.tray.toast ? lastGot.def.label : '';
      }
      setText(gr.capN, txt);
    });
  }

  // Sketch → Pixel: masks on the broken lines + one canvas (squares, mosaic bands). Idle outside its window.
  let fxOn = false;
  function blit(X0, X1, Y0, Y1, B, bx) {      // coarse colour blocks of the LV.02 scene in [X0,X1]×[Y0,Y1]
    const g = G, img = bgB;
    X0 = Math.floor(X0 / B) * B; X1 = Math.ceil(X1 / B) * B; Y0 = Math.floor(Y0 / B) * B; Y1 = Math.ceil(Y1 / B) * B;
    const sw = (X1 - X0) / B, sh = (Y1 - Y0) / B;
    if (sw <= 0 || sh <= 0 || sw > 256 || sh > 256) return;
    const rows = clamp((g.bBottom - Y0) / B, 0, sh);
    sctx.fillStyle = BG_B.sky; sctx.fillRect(0, 0, sw, rows);
    sctx.fillStyle = BG_B.base; sctx.fillRect(0, rows, sw, sh - rows);
    const ix0 = Math.max(X0, bx), ix1 = Math.min(X1, bx + g.W), iy0 = Math.max(Y0, g.bTop), iy1 = Math.min(Y1, g.bBottom);
    if (img.complete && img.naturalWidth && ix1 > ix0 && iy1 > iy0)
      sctx.drawImage(img, (ix0 - bx) / g.k, (iy0 - g.bTop) / g.k, (ix1 - ix0) / g.k, (iy1 - iy0) / g.k, (ix0 - X0) / B, (iy0 - Y0) / B, (ix1 - ix0) / B, (iy1 - iy0) / B);
    const mx1 = Math.min(X1, bx);                                  // left of the image: its mirror
    if (img.complete && img.naturalWidth && mx1 > X0 && iy1 > iy0) {
      sctx.save(); sctx.translate((mx1 - X0) / B, 0); sctx.scale(-1, 1);
      sctx.drawImage(img, (bx - mx1) / g.k, (iy0 - g.bTop) / g.k, (mx1 - X0) / g.k, (iy1 - iy0) / g.k, 0, (iy0 - Y0) / B, (mx1 - X0) / B, (iy1 - iy0) / B);
      sctx.restore();
    }
    sctx.fillStyle = veilCss(2); sctx.fillRect(0, 0, sw, sh);      // same veil as the scene itself
    fxc.drawImage(small, 0, 0, sw, sh, X0, Y0, sw * B, sh * B);
  }
  // coarse → fine colour blocks from xa to the right (width bw), clipped to [lim0, lim1]
  function band(xa, bw, Y0, Y1, bx, lim0, lim1) {
    const b = G.brk, w = bw / 3;
    for (let i = 0; i < 3; i++) {
      const a = Math.max(lim0, xa + i * w), z = Math.min(lim1, xa + (i + 1) * w);
      if (z > a) blit(a, z, Y0, Y1, b.B[i], bx);
    }
  }
  // run the exact mosaic path once (hidden canvas), so the first visible band frame doesn't pay for setup
  function warmPortal() {
    if (!G.brk || !bgB.naturalWidth || fxOn) return;
    try {
      fxc.imageSmoothingEnabled = false; sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high';
      const bx = Math.max(G.vw - G.W, G.bxPC);
      G.brk.B.forEach((B, i) => blit(G.vw - (i + 1) * 64, G.vw - i * 64, 0, G.vh, B, bx));
      fxc.clearRect(0, 0, fx.width, fx.height);
    } catch (_) { /* ignore */ }
  }
  const INK = '#151515', DIM = '#5d5a74';
  const q4 = new Array(4096);   // 4-bit colour strings, like the pixel items
  function cellColour(x, y, bx, idx) {
    const g = G, b = g.brk;
    if (!bgPix) return b.cfg.palette[Math.floor(hash(idx, 5) * b.cfg.palette.length)];
    const sy = (y - g.bTop) / g.k;
    if (sy < 0) return SKY_B;
    if (sy >= BG_B.h) return BASE_B;
    const px = clamp(Math.floor((x - bx) / g.k / 4), 0, bgPix.width - 1), py = clamp(Math.floor(sy / 4), 0, bgPix.height - 1), i = (py * bgPix.width + px) * 4;
    const d = bgPix.data, key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    return q4[key] || (q4[key] = veiled('#' + hex2(d[i]) + hex2(d[i + 1]) + hex2(d[i + 2]), 2));
  }
  function dissolve(g, b, F, bx) {
    const zc = b.zc, Fd = F - zc, C = b.zC;
    if (Fd - b.zk >= g.vw) return;
    const c0 = Math.max(0, Math.floor((Fd - b.zk) / C)), c1 = Math.min(b.zcols - 1, Math.ceil(F / C));
    let last = '';
    for (let ci = c0; ci <= c1; ci++) {
      const xc = (ci + .5) * C;
      if (xc >= F) break;
      const sf = (xc - Fd) / zc;
      // towards the solid edge the sparse blocks fill in completely, so the world "closes up" without a hard line
      const fill = smooth(.45, .92, sf), actNow = b.act + (1 - b.act) * fill;
      for (let rj = 0; rj < b.zrows; rj++) {
        const idx = rj * b.zcols + ci;
        if (b.zact[idx] >= actNow) continue;
        const s = sf + b.zjit[rj] * (1 - fill);
        const tb = b.ztb[idx];
        if (s < tb) continue;
        const u = (s - tb) / (b.ztc[idx] - tb);
        const col = fill > .6 || u >= 1 ? cellColour(xc, (rj + .5) * C, bx, idx) : u < .38 ? INK : DIM;
        if (col !== last) { fxc.fillStyle = col; last = col; }
        fxc.fillRect(ci * C, rj * C, C, C);
      }
    }
  }
  function renderPortal(p, cam, bx) {
    const g = G, b = g.brk, ph = b.ph;
    const u = (p - b.p0) / b.T;
    // 1. the lines themselves: hidden from the door side outwards, in whole squares, as their squares appear
    b.groups.forEach((q) => {
      if (!q.mask) return;
      const f = Math.floor(clamp((u - q.u0) / q.span, 0, 1) * q.mask.steps) / q.mask.steps;
      if (q.mask.ground) {
        const m = q.mask, hw = m.R * f, h0 = Math.max(m.gx0, m.dcx - hw), h1 = Math.min(m.gx1, m.dcx + hw);
        groundTiles.forEach((t) => {
          const v = f > 0
            ? `linear-gradient(90deg,#000 ${(h0 - t.left).toFixed(0)}px,transparent ${(h0 - t.left).toFixed(0)}px,transparent ${(h1 - t.left).toFixed(0)}px,#000 ${(h1 - t.left).toFixed(0)}px)` : 'none';
          setStyle(t.el, 'webkitMaskImage', v); setStyle(t.el, 'maskImage', v);
        });
      } else {
        const m = q.mask, X = (m.side < 0 ? 1 - f : f) * m.w;
        const v = f <= 0 || f >= 1 ? 'none' : m.side < 0
          ? `linear-gradient(90deg,#000 ${X.toFixed(0)}px,transparent ${X.toFixed(0)}px)`
          : `linear-gradient(90deg,transparent ${X.toFixed(0)}px,#000 ${X.toFixed(0)}px)`;
        setStyle(m.el, 'webkitMaskImage', v); setStyle(m.el, 'maskImage', v);
        setStyle(m.el, 'visibility', f >= 1 ? 'hidden' : 'visible');
      }
    });
    const live = p > b.p0 - .05 && p < Math.max(b.pEnd, b.pBgEnd);
    if (!live) { if (fxOn) { fxc.clearRect(0, 0, fx.width, fx.height); fxOn = false; setStyle(fx, 'visibility', 'hidden'); } return; }
    fxOn = true; setStyle(fx, 'visibility', 'visible');
    fxc.clearRect(0, 0, fx.width, fx.height);
    fxc.imageSmoothingEnabled = false; sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high';
    const { L, R, F, e, eV2 } = g.fxState;
    const top = g.inTop * (1 - eV2), bottom = g.ground + (g.vh - g.ground) * eV2;
    // 2. 8-bit dissolve around the background front: black blocks ahead of it (dense near it, sparse far away) turn into
    //    the colours of the next world behind it; sparse → solid. Hand-drawn lines show between the blocks.
    dissolve(g, b, F, bx, cam);
    // 3. mosaic bands (below the squares): at the right→left front and at the portal's opening edge
    const bwF = b.bandW * (1 - smooth(b.pB1 - .6, b.pBgEnd, p));
    const bwL = b.bandW * smooth(0, .3, e) * (1 - smooth(b.pSettle, b.pEnd - .1, p));   // grows in as the edge reaches her
    if (F < g.vw && bwF > 1) band(F, bwF, 0, g.vh, bx, F, g.vw);
    if (e > 0 && bwL > 1 && L > -bwL) band(L, bwL, top, bottom, bx, Math.max(0, L), Math.min(g.vw, Math.max(R, F)));
    // 4. squares: black (in place of the line) → hop → dim → colour of the next world → flow into the opening
    if (u <= 0 || u >= 1) return;
    const c = b.c;
    let lastCol = '';
    for (const s of b.cells) {
      if (u < s.ua || u >= s.uf1) continue;
      const t = u - s.ua;
      const hs = t < ph.hold ? 0 : t < ph.hold + ph.hop * .5 ? .5 : 1;
      let x = s.x + s.hdx * hs, y = s.y - s.hop * hs, z = c - 1;
      const ft = (u - s.uf0) / (s.uf1 - s.uf0);
      if (ft > 0) {
        const q = Math.floor(ease(ft) * 8) / 8;
        x += (s.tx - x) * q; y += (s.ty - y) * q - Math.sin(Math.PI * q) * s.arc;
        z = Math.max(2, Math.round((c - 1) * (1 - .5 * q)));
      }
      const sx = x - cam;
      if (sx < -z || sx > g.vw + z || sx >= F) continue;                           // off screen / the next world is already there
      if (ft > 0 && sx > L + z && sx < R - z && y > top && y < bottom) continue;     // swallowed by the opening
      const col = t < ph.dim ? INK : t < ph.colour ? DIM : (s.col || s.pal);
      if (col !== lastCol) { fxc.fillStyle = col; lastCol = col; }
      fxc.fillRect(Math.round(sx - z / 2), Math.round(y - z / 2), z, z);
    }
  }

  /* Portals 2 / 3 — the frame builds in place; the next world shows through its opening, a feathered front runs right → left to
     the door, then past it after she has crossed; the second layer's front follows later. All CSS masks / clip-paths. */
  const gradX = (a, b) => `linear-gradient(90deg,transparent ${a.toFixed(1)}px,#000 ${b.toFixed(1)}px)`;
  function renderPortalX(x, p, cam, L, hideAfter) {
    const g = G, q = x.q, d = x.def, cf = x.cf, vw = g.vw, R = L + x.inW;
    // 1. the frame, from the ground up (in whole steps, or smoothly), then the opening's glow
    const sn = cf.build.steps, kr = smooth(q.doorStart, q.doorEnd, p), kb = sn ? Math.floor(kr * sn) / sn : kr;
    setStyle(d.el.parentNode, 'transform', `translate3d(${(-cam).toFixed(2)}px,0,0)`);
    setStyle(d.el, 'visibility', kb > 0 ? 'visible' : 'hidden');
    setStyle(d.el, 'opacity', (1 - smooth(x.cross1 + .8, x.cross1 + 3.4, p)).toFixed(3));      // left behind once she is through
    setStyle(d.el, 'clipPath', kb >= 1 ? 'none' : `inset(${((1 - kb) * 100).toFixed(1)}% 0 0 0)`);
    const win = smooth(q.pWin0, q.pWin1, p);
    const e = clamp((x.crossFrom - L) / (x.crossFrom - x.crossTo), 0, 1);
    const eV = 1 - (1 - clamp(e / .4, 0, 1)) ** 3;
    const eW = e < .5 ? 4 * e ** 3 : 1 - (-2 * e + 2) ** 3 / 2;
    setStyle(d.glow, 'opacity', (win * (1 - eW) * .9).toFixed(3));
    // 2. first front: solid next world from S to the right, a feather of width fwE to its left (alpha 0 at F = S − fwE).
    //    S runs off-screen → the door's right edge → (stays there while she crosses) → off the left edge. As S reaches the
    //    door the feather narrows to the door's own width, so it never washes over the world she is standing in.
    const fw = q.fw, sweepK = smooth(q.pF0, q.pF1, p);
    const open = 1 - smooth(x.cross1 - .5, x.cross1 + .5, p);
    let S = R + (vw + fw - R) * (1 - sweepK);
    S *= 1 - smooth(q.pB0, q.pB1, p);
    S = Math.max(S, R * open);
    const fwE = fw + (clamp(S - L - 4, 8, fw) - fw) * open, F = S - fwE;
    const eV2 = Math.max(eV, (1 - clamp((S - R) / (fw * .8), 0, 1)) * smooth(0, .35, sweepK));
    const top = x.inTop * (1 - eV2), bottom = g.ground + (g.vh - g.ground) * eV2;
    const on = win > 0 && p < hideAfter;
    setStyle(d.svgScene, 'visibility', on ? 'visible' : 'hidden');
    setStyle(d.svgScene, 'opacity', win.toFixed(3));
    if (on) {
      const l = Math.max(0, L), r = Math.min(vw, R), hasOpen = r > l;
      const fr = gradX(F, S);
      const m = hasOpen ? `${fr},linear-gradient(90deg,transparent ${l.toFixed(1)}px,#000 ${l.toFixed(1)}px,#000 ${r.toFixed(1)}px,transparent ${r.toFixed(1)}px)` : fr;
      const sz = hasOpen ? `100% 100%,100% ${(bottom - top).toFixed(1)}px` : '100% 100%', ps = hasOpen ? `0 0,0 ${top.toFixed(1)}px` : '0 0';
      setStyle(d.svgScene, 'webkitMaskImage', m); setStyle(d.svgScene, 'maskImage', m);
      setStyle(d.svgScene, 'webkitMaskSize', sz); setStyle(d.svgScene, 'maskSize', sz);
      setStyle(d.svgScene, 'webkitMaskPosition', ps); setStyle(d.svgScene, 'maskPosition', ps);
    }
    // 3. both layers of the next world: one box, one transform (parallax tied to the camera)
    const bx = Math.max(vw - x.W, x.bx0 - d.F * (cam - x.camRef));
    const tfm = `translate3d(${bx.toFixed(2)}px,${x.bTop.toFixed(2)}px,0)`;
    setStyle(d.imgs[0], 'transform', tfm); setStyle(d.imgs[1], 'transform', tfm);
    // 4. second front A: starts at the right edge after she has crossed, stays behind the first front
    const kA = smooth(q.pA0, q.pA1, p), fwA = q.fwA;
    const FA = Math.max((vw + fwA) * (1 - kA), S + 30 * (1 - kA));
    const art = kA > 0 && on;
    setStyle(d.art, 'visibility', art ? 'visible' : 'hidden');
    if (art) {
      const ma = FA <= 0 ? 'none' : gradX(FA - fwA, FA);
      setStyle(d.art, 'webkitMaskImage', ma); setStyle(d.art, 'maskImage', ma);
    }
    if (cf.scan) {   // gold scan line riding the final-render front: a band of hairlines ending in a thin bright edge
      const sv = art && FA > 1 && FA < vw + fwA ? Math.min(1, (vw + fwA - FA) / 60) * Math.min(1, FA / 80) : 0;
      setStyle(scanEl, 'opacity', sv.toFixed(2));
      if (sv > 0) setStyle(scanEl, 'transform', `translate3d(${(FA - fwA).toFixed(1)}px,0,0)`);
    }
  }

  /* ending: the last skill lands → its group folds too, four badges stay under the title → the background stops, she walks on to the
     right → title and tray fade → the hero unpins (P_END) and she leaves the screen while it scrolls away. */
  function renderEnd(p) {
    setStyle(heroCopy, 'opacity', (1 - smooth(P_END - 5, P_END - .8, p)).toFixed(3));
  }

  // the page's charcoal rises from the bottom edge behind her: a soft edge first, the whole screen by the time the hero is half gone.
  function renderFade(p) {
    const r = (p - P_END) / (G.pOut - P_END), rise = .34 * smooth(P_END - 5, P_END + 1, p) + 1.16 * smooth(0, .62, r);
    setStyle(fadeEl, 'visibility', rise > 0 ? 'visible' : 'hidden');
    setStyle(fadeEl, 'transform', `translate3d(0,${(-rise * G.vh).toFixed(1)}px,0)`);
    setStyle(hudEl, 'opacity', (1 - smooth(.06, .34, r)).toFixed(3));
  }

  // the level she is in, for the progress bar's buttons: read from the story like everything else
  const levelBtns = $$('.bars button');
  const markLevel = (lv) => levelBtns.forEach((b, i) => {
    if ((i + 1 === lv) !== b.hasAttribute('aria-current')) b.toggleAttribute('aria-current') && b.setAttribute('aria-current', 'step');
  });

  const titleEl = $('h1', heroCopy);
  let lastP = 0;
  function render(p) {
    renderFade(p);
    lastP = p;
    markLevel(p < PC ? 1 : p < PC2 ? 2 : p < PC3 ? 3 : 4);
    const g = G;
    const cam = g.camAt(p), own = g.ownAt(p);
    const tx = `translate3d(${(-cam).toFixed(2)}px,0,0)`;
    setStyle(worldA, 'transform', tx);
    setStyle(doorLayer, 'transform', tx);

    // opening edge (= crossing boundary) in screen space
    const doorX = g.doorWX - cam;
    const L = doorX + g.inLoff;
    const R = L + g.inW;

    // portal opening: LV.02 visible only through the hole at first. Then a front sweeps RIGHT → LEFT from the
    // screen edge towards the door (sweepK), so the world re-assembles in the direction she is heading.
    const win = smooth(g.pWin0, g.pWin1, p);
    const e = clamp((g.crossFrom - L) / (g.crossFrom - g.crossTo), 0, 1);   // 0→1 while the opening edge sweeps across her
    const eV = 1 - (1 - clamp(e / .4, 0, 1)) ** 3;
    const eW = e < .5 ? 4 * e ** 3 : 1 - (-2 * e + 2) ** 3 / 2;
    const bk = g.brk;
    // background front F (solid world starts here): runs from off-screen to just right of the door (phase A), follows the
    // door while she crosses, then keeps going left to the screen edge (phase B) — it never gets ahead of the
    // opening edge L until she has crossed, so no pixel world is ever behind the stick figure
    const sweepK = smooth(bk.pF0, bk.pF1, p);
    const tgt = R + 34, F0 = g.vw + bk.zc + bk.zk;
    let F = (tgt + (F0 - tgt) * (1 - sweepK)) * (1 - smooth(bk.pB0, bk.pB1, p));
    F = Math.max(F, L * (1 - smooth(g.pCross1 - .5, g.pCross1 + .5, p)));
    // the door opening grows to full height only as the front arrives, so both read as one front
    const eV2 = Math.max(eV, (1 - clamp((F - R - 34) / (bk.bandW * 1.5), 0, 1)) * smooth(0, .35, sweepK));
    setStyle(sceneB, 'visibility', win > 0 && p < g.x2.q.pB1 + .2 ? 'visible' : 'hidden');   // fully covered by LV.03 from then on
    setStyle(sceneB, 'opacity', win.toFixed(3));
    if (win > 0) {
      const l = Math.max(0, L), r = Math.min(g.vw, R);
      const top = g.inTop * (1 - eV2), bottom = g.ground + (g.vh - g.ground) * eV2;
      let d = `M${l.toFixed(1)} ${top.toFixed(1)}H${r.toFixed(1)}V${bottom.toFixed(1)}H${l.toFixed(1)}Z`;
      if (F < g.vw) d += `M${F.toFixed(1)} 0H${g.vw}V${g.vh}H${F.toFixed(1)}Z`;
      setStyle(sceneB, 'clipPath', `path('${d}')`);
    }
    g.fxState = { L, R, F, e, eV2 };
    // title and header turn light exactly where the dark world has arrived
    const edge = win > 0 && L < F ? F - (F - L) * eV2 : F;
    // on narrow screens the level starts while the sweep is just leaving: drop that last sliver of dark ink on the first letter
    setStyle(titleEl, '--edge', `${(clamp(edge < g.vw * .1 ? -40 : edge, -40, g.vw + 40) - g.copyL).toFixed(0)}px`);
    G.darkNav = edge < g.navL; G.edge = edge;
    setStyle(doorEl, 'opacity', (1 - smooth(g.pCross1 + .6, g.pCross1 + 2.6, p)).toFixed(3));   // the sketched door is left behind

    // LV.02 background: slower layer, tied to the same camera
    const bx = Math.max(g.vw - g.W, g.bxPC - F_B * (cam - g.camPC));
    setStyle(bgB, 'transform', `translate3d(${bx.toFixed(2)}px,${g.bTop.toFixed(2)}px,0)`);
    setStyle(bgM, 'visibility', bx > 0 ? 'inherit' : 'hidden');
    if (bx > 0) setStyle(bgM, 'transform', `translate3d(${(bx + 1).toFixed(2)}px,${g.bTop.toFixed(2)}px,0) scaleX(-1)`);

    // character split exactly at the opening edge
    const L2 = g.x2.doorWX - cam + g.x2.inLoff, L3 = g.x3.doorWX - cam + g.x3.inLoff;       // Portal 2 / 3 opening edges
    const back = g.leadAt(p), cutA = clamp(g.A.left + back + g.A.w - L, 0, g.A.w);
    setStyle(charA, 'transform', `translate3d(${back.toFixed(2)}px,0,0)`);
    setStyle(charA, 'clipPath', cutA > 0 ? `inset(-10% ${cutA.toFixed(1)}px -10% -10%)` : 'none');
    setStyle(charA, 'visibility', cutA >= g.A.w ? 'hidden' : 'visible');
    // each figure keeps what lies between the edge of the portal she came through and the edge of the next one
    // (edges are screen px → her box, which is scaled by s about her standing point and moved by dx)
    const clipH = (el, b, eL, eR, s, dx) => {
      const loc = (e) => (e - b.left - b.ox - dx) / s + b.ox;
      const cl = eL == null ? 0 : clamp(loc(eL), 0, b.w), cr = eR == null ? 0 : clamp(b.w - loc(eR), 0, b.w);
      setStyle(el, 'transform', s === 1 && !dx ? 'none' : `translate3d(${dx.toFixed(2)}px,0,0) scale(${s.toFixed(4)})`);
      setStyle(el, 'clipPath', cl > 0 || cr > 0 ? `inset(-10% ${cr.toFixed(1)}px -10% ${cl.toFixed(1)}px)` : 'none');
      setStyle(el, 'visibility', cl >= b.w || cr >= b.w ? 'hidden' : 'visible');
    };
    // she grows while the opening edge passes over her: both halves always share one height
    const s2 = 1 + (g.grow2 - 1) * smooth(g.x2.cross0, g.x2.cross1, p), s3 = 1 + (g.grow3 - 1) * smooth(g.x3.cross0, g.x3.cross1, p);
    clipH(charB, g.B, L, L2, s2, 0); clipH(charC, g.C, L2, L3, s2 / g.grow2 * s3, 0); clipH(charD, g.D, L3, null, s3 / g.grow3, F_D * own);
    setClass(stage, 'is-crossed', L < g.crossTo && p < P_LV2);
    setClass(stage, 'is-crossed2', L2 < g.x2.crossTo && p < P_LV3);
    setClass(stage, 'is-crossed3', L3 < g.x3.crossTo);

    // one walk phase for both worlds, from the distance walked on the current ground:
    // LV.01 ground moves with the camera, LV.02 ground at the parallax rate. It is a pure function of
    // p, so it stops with the scroll and plays backwards when scrolling up.
    const tj = p - JUMPS[1].at;
    walk(walkPhase(cam + own) + (g.lead + back) * g.walkRate.r1, tj > 0 && tj < JT.hold ? tj : null);
    renderJumps(p, cam);
    skyFade(cam);
    renderSkills(p, cam);
    renderTray(p, false);
    renderPortal(p, cam, bx);
    setClass(headerEl, 'on-dark', G.darkNav || p > P_END);
    renderPortalX(g.x2, p, cam, L2, g.x3.q.pB1 + .1);
    renderPortalX(g.x3, p, cam, L3, Infinity);
    renderEnd(p);

    setStyle(doorGlow, 'opacity', (win * (1 - eW) * .9).toFixed(3));

    if (p > 1.2) loadB();
    if (p > 14) loadC();
    if (p > 36) loadD();
  }

  /* ------------------------------------------------------------------ lazy load LV.02 */
  const loadLog = [];
  function loadB() {
    if (loadB.started) return;
    loadB.started = true;
    $$('.lazy').forEach((img) => {
      const t0 = performance.now();
      img.src = img.dataset.src;
      const done = () => {
        img.classList.add('is-loaded');
        if (img === bgB && img.naturalWidth) {
          // warm the canvas path once, so the first Sketch→Pixel frame doesn't pay for the bitmap upload,
          // and read the colours the squares turn into
          warmPortal();
          readBgPixels(); portalColours();
        }
        loadLog.push(`${img.dataset.src.split('/').pop()} ${img.naturalWidth}×${img.naturalHeight} ${Math.round(performance.now() - t0)}ms`);
      };
      (img.decode ? img.decode() : new Promise((r) => { img.onload = r; })).then(done, done);
    });
  }
  // LV.03 assets (wireframe + illustration + her walk sheet): when she is well into LV.02 (p > 14), else when the browser is idle
  function loadC() {
    if (loadC.started) return;
    loadC.started = true;
    $$('.lazy-c').forEach((img) => {
      const t0 = performance.now();
      img.src = img.dataset.src;
      const done = () => { img.classList.add('is-loaded'); loadLog.push(`${img.dataset.src.split('/').pop()} ${img.naturalWidth}×${img.naturalHeight} ${Math.round(performance.now() - t0)}ms`); };
      (img.decode ? img.decode() : new Promise((r) => { img.onload = r; })).then(done, done);
    });
  }
  // LV.04 assets (preview + final render + her walk sheet): when she is well into LV.03 (p > 36), else when the browser is idle
  function loadD() {
    if (loadD.started) return;
    loadD.started = true;
    $$('.lazy-d').forEach((img) => {
      const t0 = performance.now();
      img.src = img.dataset.src;
      const done = () => { img.classList.add('is-loaded'); loadLog.push(`${img.dataset.src.split('/').pop()} ${img.naturalWidth}×${img.naturalHeight} ${Math.round(performance.now() - t0)}ms`); };
      (img.decode ? img.decode() : new Promise((r) => { img.onload = r; })).then(done, done);
    });
  }
  // second batch: after first paint + idle, or as soon as scrolling starts (render → p > 1.2)
  window.addEventListener('load', () => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
    idle(loadB, { timeout: 2500 });
    setTimeout(() => idle(loadC, { timeout: 4000 }), 5000);
    setTimeout(() => idle(loadD, { timeout: 4000 }), 9000);
  });

  /* ------------------------------------------------------------------ timeline */
  let tl = null, drive = null, st = null, skipST = null;
  const state = { p: 0 }, aim = { p: 0 };      // aim: where the scroll is; shown: the story as last drawn
  let shown = 0;

  function buildMotion() {
    stage.classList.remove('is-reduced', 'is-lv2', 'is-lv3', 'is-lv4');
    track.style.height = `${G.vh + G.scrollPx}px`;
    cache.clear();

    tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    tl.to(state, { p: G.pOut, duration: G.pOut, onUpdate: () => render(state.p) }, 0);

    // LV.01: draw each item stroke by stroke (pathLength=100 on every path)
    const allPaths = [...G.live.flatMap((it) => it.paths), ...doorPaths];
    gsap.set(allPaths, { strokeDasharray: '100 102', strokeDashoffset: 101 });
    G.live.forEach((it) => {
      const n = it.paths.length;
      tl.to(it.paths, { strokeDashoffset: 0, duration: (it.dur / n) * 1.15, stagger: (it.dur / n) * .85, ease: 'power1.inOut' }, it.start);
    });
    G.live.forEach((it) => { if (it.clipRect) tl.fromTo(it.clipRect, { attr: { width: 0 } }, { attr: { width: 72 }, duration: .7, ease: 'steps(6)' }, it.start + it.dur * .78); });
    tl.to(doorPaths, { strokeDashoffset: 0, duration: 1.5, stagger: .9, ease: 'power1.inOut' }, G.doorStart);

    // HUD
    const bars = $$('.bars b');
    tl.fromTo(bars[0], { scaleX: .12 }, { scaleX: 1, duration: PC }, 0);
    tl.fromTo(bars[1], { scaleX: 0 }, { scaleX: 1, duration: PC2 - PC }, PC);
    tl.fromTo(bars[2], { scaleX: 0 }, { scaleX: 1, duration: PC3 - PC2 }, PC2);
    tl.fromTo(bars[3], { scaleX: 0 }, { scaleX: 1, duration: P_STOP - PC3 }, PC3);
    // dark on LV.01's paper, light on the dark worlds after it
    tl.fromTo('.hud-bottom', { color: '#161616' }, { color: '#f4f2ff', duration: .8 }, G.pCross0);

    // scroll → story: one tween drives the story timeline through the PACE map
    const total = G.scrollPx + G.vh;
    aim.p = 0; shown = 0;
    drive = gsap.fromTo(aim, { p: 0 }, { p: G.pOut, duration: 1, paused: true, ease: (u) => G.storyAt(u * total) / G.pOut });
    st = ScrollTrigger.create({
      trigger: track,
      start: 'top top',
      end: 'bottom top',            // pinned until P_END, then on while the hero scrolls away
      animation: drive,
      scrub: G.mobile ? SCRUB.mobile : SCRUB.desktop,
      invalidateOnRefresh: false,
    });
    render(0);
  }

  // the story is a pure function of the scroll: it stops when the scroll stops, and runs back when it runs back
  function follow() {
    if (!tl || aim.p === shown) return;
    shown = aim.p;
    tl.time(shown);
  }

  function buildReduced() {
    stage.classList.add('is-reduced');
    track.style.height = `${G.vh * 3}px`;
    cache.clear();
    tl = null;
    // fully drawn, static LV.01 composition; static LV.02 frame; static LV.03 frame (illustration, no wireframe)
    G.live.forEach((it) => {
      gsap.set(it.paths, { strokeDasharray: 'none', strokeDashoffset: 0 });
      if (it.clipRect) it.clipRect.setAttribute('width', 72);
      Object.assign(it.el.style, { maskImage: 'none', webkitMaskImage: 'none', visibility: '', opacity: '' });
    });
    const camStatic = 0;   // the opening frame already shows the road, the block and the door
    worldA.style.transform = `translate3d(${-camStatic}px,0,0)`;
    skyFade(camStatic);
    walk(0);
    charA.style.cssText += `;clip-path:none;visibility:visible;transform:translate3d(${-G.lead}px,0,0)`;
    charB.style.cssText += ';clip-path:none;visibility:visible;transform:none';
    charC.style.cssText += ';clip-path:none;visibility:visible;transform:none';
    charD.style.cssText += ';clip-path:none;visibility:visible;transform:none';
    sceneB.style.opacity = ''; doorEl.style.opacity = '';
    sceneB.style.clipPath = 'none';
    // framed as later in each level: open sky behind the title, no gap at the left edge
    const bx = Math.max(G.vw - G.W, G.bxPC - F_B * (G.camAt(34) - G.camPC));
    bgB.style.transform = `translate3d(${bx}px,${G.bTop}px,0)`;
    bgM.style.visibility = bx > 0 ? 'inherit' : 'hidden'; bgM.style.transform = `translate3d(${bx + 1}px,${G.bTop}px,0) scaleX(-1)`;
    G.x.forEach((x) => {
      const bxc = Math.max(G.vw - x.W, x === G.x3 ? x.bx0 - F_D * (G.camAt(P_STOP) - x.camRef) : Math.min(0, x.bx0));
      x.def.imgs.forEach((im) => { im.style.transform = `translate3d(${bxc}px,${x.bTop}px,0)`; });
    });
    gsap.set(['.hud-bottom', '.bars b'], { clearProps: 'all' });
    // the tray, frozen: stage 1 all collected  → stage 2: Design badge + Code items 
    const pLv1 = Math.min(G.groups[0].c0 - .1, Math.max(...G.groups[0].vis.map((it) => it.pc)) + SK.fly + .05);
    const pLv2 = G.groups[1] ? Math.min(G.groups[1].c0 - .1, Math.max(...G.groups[1].vis.map((it) => it.pc)) + SK.fly + .05) : P_END;
    const pLv3 = G.groups[2] ? Math.min(G.groups[2].c0 - .1, Math.max(...G.groups[2].vis.map((it) => it.pc)) + SK.fly + .05) : P_END;
    const showTray = (lv) => {
      cache.clear();
      trayEl.style.setProperty('--dk', lv >= 2 ? '1' : '0');
      trayEl.classList.toggle('is-dark', lv >= 2);
      renderTray(lv === 4 ? G.groups[3].c1 + .1 : lv === 3 ? pLv3 : lv === 2 ? pLv2 : pLv1, true);
      G.skills.forEach((it) => it.slot.classList.toggle('on', it.lv <= lv));
      titleEl.style.setProperty('--edge', lv > 1 ? '-99px' : '9999px'); headerEl.classList.toggle('on-dark', lv > 1);
    };
    const lv0 = +stage.dataset.lv || 1;      // a rebuild (resize) keeps the level that is showing
    showTray(lv0); markLevel(lv0);
    loadB(); loadC(); loadD();
    st = ScrollTrigger.create({
      trigger: track, start: 'top top', end: 'bottom bottom',
      onUpdate: (self) => {
        const lv = self.progress > .8 ? 4 : self.progress > .52 ? 3 : self.progress > .25 ? 2 : 1;
        if (String(lv) !== stage.dataset.lv) {
          stage.dataset.lv = lv;
          stage.classList.toggle('is-lv2', lv >= 2); stage.classList.toggle('is-lv3', lv >= 3); stage.classList.toggle('is-lv4', lv === 4);
          showTray(lv); markLevel(lv);
        }
      },
    });
  }

  /* ------------------------------------------------------------------ progress bar → level
     The story is a pure function of the scroll, so going to a level is only a scroll: cut (cross-faded) to just short of
     its start, skipping what lies between, then a short glide to it. Everything on stage follows from render(p). */
  const GLIDE = { sec: .7, before: 3.2, after: 2.4, wait: 1500 };   // before / after: story % glided when coming from an earlier / later level; wait: ms for a world's images
  const REDUCED_AT = [0, .38, .66, .9];                             // reduced motion: where each still frame sits on the track
  let glide = null, trip = 0;
  // each level starts once its world is open and the last level's skills are packed away, a few steps before the jump
  const levelStart = (lv) => lv === 1 ? 0 : Math.min(JUMPS[lv].at - .6, Math.max(G.groups[lv - 2].c1 + .3, JUMPS[lv].at - 2.6));
  const stopGlide = () => { trip++; if (glide) glide.kill(); glide = null; };
  const worldReady = (lv) => {
    if (lv > 1) loadB(); if (lv > 2) loadC(); if (lv > 3) loadD();
    const imgs = $$(['', '', '.lazy', '.lazy-c', '.lazy-d'][lv] || '.none').filter((i) => !i.classList.contains('is-loaded'));
    return !imgs.length ? null : Promise.race([Promise.all(imgs.map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, GLIDE.wait))]);
  };
  async function goLevel(lv) {
    stopGlide();
    if (REDUCED) { window.scrollTo(0, st.start + REDUCED_AT[lv - 1] * (st.end - st.start)); return; }
    const id = trip, ready = worldReady(lv);
    if (ready) { await ready; if (id !== trip) return; }
    const yOf = (p) => st.start + G.scrollAt(p), to = levelStart(lv), ahead = to > aim.p;
    const from = ahead ? to - GLIDE.before : to + GLIDE.after;
    const run = () => {
      const pos = { y: window.scrollY };
      glide = gsap.to(pos, { y: yOf(to), duration: GLIDE.sec, ease: 'power2.out', onUpdate: () => window.scrollTo(0, pos.y), onComplete: () => { glide = null; } });
    };
    if (ahead ? aim.p >= from : aim.p <= from) { run(); return; }       // already next to it: only the glide
    const cut = () => {
      if (id !== trip) return;
      window.scrollTo(0, yOf(from));
      ScrollTrigger.update();
      st.getTween()?.progress(1);                                        // no scrubbing through the levels in between
      follow();
      run();
    };
    if (!document.startViewTransition) { cut(); return; }
    const vt = document.startViewTransition(cut);
    vt.ready.catch(() => {}); vt.finished.catch(() => {});
  }
  levelBtns.forEach((b, i) => b.addEventListener('click', () => goLevel(i + 1)));
  // the visitor's own scrolling, and any link, always wins
  ['wheel', 'touchmove'].forEach((e) => window.addEventListener(e, stopGlide, { passive: true }));
  window.addEventListener('keydown', (e) => { if (/^(Arrow|Page|Home|End)/.test(e.key)) stopGlide(); });
  document.addEventListener('click', (e) => { if (e.target.closest?.('a')) stopGlide(); }, true);

  /* A new viewport size changes how many px one story % takes (and how tall the page below is), so the place is
     remembered as what is on screen: the story % inside the hero, or the section being read below it. */
  let below = null, hold = null, sizing = false, keptY = -1;
  const sections = $$('main > section, .site-footer').filter((el) => el !== track);
  const noteBelow = () => {
    if (sizing || !st) return;                                        // a resize may clamp the scroll: keep what was read before it
    const y = window.scrollY;
    // our own restore may have been cut short by the end of the page: keep the anchor until the reader scrolls
    if (Math.abs(y - keptY) < 2) return;
    keptY = -1;
    if (y <= st.end + 1) { below = null; return; }
    const el = findLast(sections, (e) => e.getBoundingClientRect().top <= 0);
    if (!el) { below = { past: y - st.end }; return; }
    const r = el.getBoundingClientRect();
    below = { el, at: -r.top / r.height };
  };
  window.addEventListener('scroll', noteBelow, { passive: true });
  const restore = ({ p, past, el, at }) => {
    if (el) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + at * el.getBoundingClientRect().height, behavior: 'instant' });
    else window.scrollTo({ top: past != null ? st.end + past : st.start + G.scrollAt(p), behavior: 'instant' });
    ScrollTrigger.update();
    st.getTween?.()?.progress(1);                                      // straight there, no replay of the story
    follow();
    keptY = window.scrollY;
  };

  function build() {
    stopGlide();
    const prog = st ? st.progress : 0;
    if (st) st.kill();
    if (drive) drive.kill();
    if (tl) tl.time(0).kill();        // rewound first: the new timeline reads its start values from the page
    layout();
    REDUCED ? buildReduced() : buildMotion();
    if (!skipST) {
      skipST = ScrollTrigger.create({
        trigger: track, start: 'top bottom', end: 'bottom 97%',
        onToggle: (self) => skip.classList.toggle('is-hidden', !self.isActive),
        onRefresh: (self) => skip.classList.toggle('is-hidden', !self.isActive),
      });
    }
    ScrollTrigger.refresh();
    if (hold && (hold.el || hold.past != null || !REDUCED)) restore(hold);     // below the hero: the same in both modes
    else if (prog > 0) window.scrollTo(0, st.start + prog * (st.end - st.start));
    hold = null;
  }

  // the arrow is for the first look only: gone with the first scroll, and it does not come back
  const arrow = $('.scroll-hint');
  const dropArrow = () => { if (window.scrollY > 2) { arrow.classList.add('is-gone'); window.removeEventListener('scroll', dropArrow); } };
  window.addEventListener('scroll', dropArrow, { passive: true });

  /* ------------------------------------------------------------------ resize */
  let lastW = 0, lastH = 0, rT = 0;
  function onResize() {
    clearTimeout(rT);
    // taken at the first event, before the scrub has seen the new size
    if (!sizing) { sizing = true; hold = below || (aim.p > 0 ? { p: aim.p } : null); }
    rT = setTimeout(() => {
      const w = stage.clientWidth, h = stage.clientHeight; // svh: unaffected by mobile URL-bar
      if (w !== lastW || h !== lastH) { lastW = w; lastH = h; build(); }
      hold = null; sizing = false;
      noteBelow();
    }, 160);
  }
  if (!REDUCED) gsap.ticker.add(follow);
  window.addEventListener('resize', onResize);
  window.addEventListener('load', onResize);      // measured again once every stylesheet is in; same size → nothing happens
  if (motionParam == null) mqReduce.addEventListener?.('change', () => location.reload());

  // expose a tiny hook for automated tests
  window.__proto = { get G() { return G; }, get p() { return lastP; }, get st() { return st; }, seek(p) { tl.time(p); }, settle() { shown = aim.p; tl.time(shown); }, loadLog, WORLDS, PORTALS, SK, P_END, P_STOP, P_LV2, P_LV3, PC2, PC3, get bgPix() { return !!bgPix; } };

  buildSkills();
  if (window.StickFigure) stick = window.StickFigure.mount(charA, 'img/hero/char-lv01.png');
  spriteImg = $('img', charB);
  spriteImgC = $('img', charC);
  spriteImgD = $('img', charD);

  lastW = stage.clientWidth; lastH = stage.clientHeight;
  build();
  // the title's real size is known once the web font is in
  document.fonts?.ready.then(() => { placeCopy(); if (!REDUCED) render(lastP); });
})();
