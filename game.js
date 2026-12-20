/* Super Over Stars – an original 3D cricket game built with Three.js.
   Open index.html in any modern browser. No build step, no server needed. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- constants
  const DT = 1 / 240;            // fixed physics step (s)
  const G = 9.81;
  const BALL_R = 0.06;           // drawn a little bigger than a real ball so it is easy to see
  const STUMP_Z = 10.06;         // striker's stumps (pitch is 20.12 m)
  const CONTACT_Z = 8.0;         // where the bat meets the ball (batter steps forward)
  const RELEASE_Z = -8.9;
  const BOUNDARY = 65;
  const STUMP_HALF = 0.115;      // half width of the wicket (22.86 cm)
  const STUMP_H = 0.711;

  const DIFF = {
    kids:   { label: 'Kids',   info: 'Slow, friendly bowling. A timing ring helps you swing. Fielders drop lots of catches!',
              ballSpeed: 16, missWin: 0.26, perfectWin: 0.075, assist: true, catchDrop: 0.6, fielderSpeed: 4.8,
              cpuRate: 6, cpuSkill: 0.3, stumpsChance: 0.15, edge: 0, swing: 0, spin: 0, spinChance: 0, meterSpeed: 0.6 },
    easy:   { label: 'Easy',   info: 'Gentle pace with the timing ring. Great for learning.',
              ballSpeed: 21, missWin: 0.2, perfectWin: 0.055, assist: true, catchDrop: 0.4, fielderSpeed: 5.6,
              cpuRate: 7.5, cpuSkill: 0.45, stumpsChance: 0.25, edge: 0.05, swing: 0.4, spin: 0.3, spinChance: 0.15, meterSpeed: 0.8 },
    medium: { label: 'Medium', info: 'Proper club cricket: no timing ring, some swing and spin.',
              ballSpeed: 28, missWin: 0.15, perfectWin: 0.038, assist: false, catchDrop: 0.18, fielderSpeed: 6.5,
              cpuRate: 9, cpuSkill: 0.62, stumpsChance: 0.35, edge: 0.1, swing: 1.0, spin: 0.7, spinChance: 0.25, meterSpeed: 1.1 },
    hard:   { label: 'Pro',    info: '140 km/h fast bowling, big swing and sharp spin. Fielders rarely drop it.',
              ballSpeed: 38, missWin: 0.11, perfectWin: 0.026, assist: false, catchDrop: 0.06, fielderSpeed: 7.4,
              cpuRate: 10.5, cpuSkill: 0.8, stumpsChance: 0.45, edge: 0.14, swing: 1.8, spin: 1.1, spinChance: 0.3, meterSpeed: 1.5 }
  };

  const BLUE = 0x1e63d6, RED = 0xd63a2a;

  // ------------------------------------------------------------------ helpers
  const $ = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  let rng = Math.random;
  function seeded(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  // ---------------------------------------------------------------- settings
  const settings = { mode: 'bat', diff: 'kids', overs: 2, wkts: 5, sound: 'on', ground: 'mumbai' };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('sos_settings') || '{}')); } catch (e) { /* ignore */ }

  // -------------------------------------------------------------------- sound
  let actx = null;
  function audio() {
    if (settings.sound !== 'on') return null;
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function noiseBuf(ctx, secs) {
    const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  let ambGain = null;
  function ambience(level) {
    const ctx = audio(); if (!ctx) return;
    if (!ambGain) {
      const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 4); n.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.4;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.15; lg.gain.value = 0.012;
      ambGain = ctx.createGain(); ambGain.gain.value = 0;
      lfo.connect(lg).connect(ambGain.gain);
      n.connect(f).connect(ambGain).connect(ctx.destination); n.start(); lfo.start();
    }
    ambGain.gain.setTargetAtTime(level, ctx.currentTime, 0.5);
  }
  function sfx(kind, strength = 1) {
    const ctx = audio(); if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'bat' || kind === 'wood') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(kind === 'bat' ? 520 : 900, now);
      o.frequency.exponentialRampToValueAtTime(140, now + 0.12);
      g.gain.setValueAtTime(0.5 * strength, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + 0.16);
      const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, 0.06);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200;
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.4 * strength, now); g2.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      n.connect(f).connect(g2).connect(ctx.destination); n.start(now);
    } else if (kind === 'cheer' || kind === 'groan') {
      const dur = kind === 'cheer' ? 2.2 : 1.2;
      const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, dur);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = kind === 'cheer' ? 1100 : 500; f.Q.value = 0.6;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.35 * strength, now + 0.25); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      n.connect(f).connect(g).connect(ctx.destination); n.start(now);
    } else if (kind === 'roar') {
      // a crowd roar: filtered noise plus lots of "wooo" voices
      const dur = 2.8 * Math.min(1.3, strength);
      const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx, dur);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(600, now); f.frequency.linearRampToValueAtTime(1300, now + 0.5); f.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.55 * strength, now + 0.35); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      n.connect(f).connect(g).connect(ctx.destination); n.start(now);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(ctx.destination);
      for (let i = 0; i < 26; i++) {
        const o = ctx.createOscillator(), vg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        const base = rand(170, 560), st = now + Math.random() * 0.25, len = rand(1.0, dur * 0.9);
        o.type = Math.random() < 0.5 ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(base * 0.85, st); o.frequency.linearRampToValueAtTime(base * 1.12, st + 0.4); o.frequency.linearRampToValueAtTime(base * 0.9, st + len);
        lfo.frequency.value = rand(4, 7); lg.gain.value = base * 0.03; lfo.connect(lg).connect(o.frequency);
        vg.gain.setValueAtTime(0.0001, st); vg.gain.linearRampToValueAtTime(0.014 * strength, st + 0.25); vg.gain.exponentialRampToValueAtTime(0.0001, st + len);
        o.connect(vg).connect(lp); o.start(st); o.stop(st + len + 0.05); lfo.start(st); lfo.stop(st + len + 0.05);
      }
    } else if (kind === 'applause') {
      const dur = 2.6;
      const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0);
      const claps = Math.floor(160 * strength);
      for (let c = 0; c < claps; c++) {
        const at = Math.floor(Math.pow(Math.random(), 1.6) * (d.length - 2000)), amp = rand(0.3, 1);
        for (let k = 0; k < 900; k++) d[at + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / 140);
      }
      const n = ctx.createBufferSource(); n.buffer = b;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.32 * Math.min(1.2, strength), now); g.gain.linearRampToValueAtTime(0.001, now + dur);
      n.connect(f).connect(g).connect(ctx.destination); n.start(now);
    } else if (kind === 'drums') {
      // festive dhol-style beat
      const beats = [0, 0.22, 0.44, 0.55, 0.66, 0.88, 1.1, 1.21, 1.32, 1.54, 1.76, 1.87, 1.98];
      beats.forEach((bt, i) => {
        const st = now + bt, o = ctx.createOscillator(), g = ctx.createGain();
        const low = i % 3 !== 1;
        o.type = 'sine'; o.frequency.setValueAtTime(low ? 110 : 320, st); o.frequency.exponentialRampToValueAtTime(low ? 48 : 180, st + 0.15);
        g.gain.setValueAtTime(low ? 0.45 : 0.2, st); g.gain.exponentialRampToValueAtTime(0.001, st + (low ? 0.28 : 0.1));
        o.connect(g).connect(ctx.destination); o.start(st); o.stop(st + 0.3);
      });
    } else if (kind === 'tick') {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880;
      g.gain.setValueAtTime(0.12, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + 0.09);
    }
  }

  // -------------------------------------------------------------------- scene
  const container = $('game');
  const IS_MOBILE = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const renderer = new THREE.WebGLRenderer({ antialias: !IS_MOBILE, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_MOBILE ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87c6f0);
  scene.fog = new THREE.Fog(0x9fd0f0, 140, 320);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 600);

  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x3a6b2a, 0.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4dd, 1.6);
  sun.position.set(30, 60, 20); sun.castShadow = true;
  sun.shadow.mapSize.set(IS_MOBILE ? 1024 : 2048, IS_MOBILE ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 160 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  }

  // Grass with mowing stripes
  const grassTex = canvasTex(512, 512, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#3f9a3a' : '#4cad45'; g.fillRect(0, i * h / 8, w, h / 8); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '20,60,20' : '120,190,100'},0.12)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }, [8, 8]);
  const field = new THREE.Mesh(new THREE.CircleGeometry(78, 96), new THREE.MeshLambertMaterial({ map: grassTex }));
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; scene.add(field);
  const apron = new THREE.Mesh(new THREE.RingGeometry(78, 200, 96), new THREE.MeshLambertMaterial({ color: 0x2f6b2c }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.01; scene.add(apron);

  // Pitch
  const pitchTex = canvasTex(128, 1024, (g, w, h) => {
    g.fillStyle = '#d8c48a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '150,120,70' : '240,225,170'},0.25)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = 'rgba(120,95,50,.25)'; g.fillRect(w * 0.35, h * 0.1, w * 0.3, h * 0.8);
  });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 24), new THREE.MeshLambertMaterial({ map: pitchTex }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.005; pitch.receiveShadow = true; scene.add(pitch);

  // Crease lines
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  function line(w, d, x, z) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); scene.add(m);
  }
  [-1, 1].forEach((s) => {
    line(3.66, 0.05, 0, s * 8.84);          // popping crease
    line(2.64, 0.05, 0, s * STUMP_Z);       // bowling crease
    line(0.05, 2.44, -1.32, s * 9.45);      // return creases
    line(0.05, 2.44, 1.32, s * 9.45);
  });

  // Stumps
  const stumpMat = new THREE.MeshLambertMaterial({ color: 0xf3e6c8 });
  function makeWicket(z) {
    const grp = new THREE.Group(); const stumps = []; const bails = [];
    for (let i = -1; i <= 1; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, STUMP_H, 8), stumpMat);
      s.position.set(i * 0.1, STUMP_H / 2, z); s.castShadow = true; grp.add(s); stumps.push(s);
    }
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.02), stumpMat);
      b.position.set(-0.05 + i * 0.1, STUMP_H + 0.012, z); b.castShadow = true; grp.add(b); bails.push(b);
    }
    scene.add(grp);
    return { stumps, bails, z, flying: false, t: 0, vel: [] };
  }
  const strikerWicket = makeWicket(STUMP_Z);
  const bowlerWicket = makeWicket(-STUMP_Z);

  function knockWicket(w, vx) {
    w.flying = true; w.t = 0;
    w.vel = w.stumps.concat(w.bails).map((m, i) => ({
      m, v: new THREE.Vector3(vx * rand(0.3, 1) + rand(-1, 1), i >= 3 ? rand(3, 5) : rand(0.5, 1.5), rand(2, 5)),
      r: new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(2, 9)) }));
    w.stumps.forEach((s) => { s.userData.home = s.userData.home || s.position.clone(); });
    w.bails.forEach((s) => { s.userData.home = s.userData.home || s.position.clone(); });
  }
  function updateWicket(w, dt) {
    if (!w.flying) return;
    w.t += dt;
    if (w.t > 1.2) return;
    w.vel.forEach((o, i) => {
      const k = i < 3 ? 0.25 : 1;           // stumps only lean, bails fly
      o.v.y -= G * dt;
      o.m.position.addScaledVector(o.v, dt * k);
      if (o.m.position.y < 0.02) { o.m.position.y = 0.02; o.v.multiplyScalar(0.4); }
      o.m.rotation.x += o.r.x * dt * k; o.m.rotation.z += o.r.z * dt * k;
    });
  }
  function resetWicket(w) {
    w.flying = false;
    w.stumps.concat(w.bails).forEach((m) => { if (m.userData.home) m.position.copy(m.userData.home); m.rotation.set(0, 0, 0); });
  }

  // Boundary rope and advertising boards
  const rope = new THREE.Mesh(new THREE.TorusGeometry(BOUNDARY, 0.12, 8, 180), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  rope.rotation.x = Math.PI / 2; rope.position.y = 0.1; scene.add(rope);
  const slogans = ['SUPER OVER STARS', 'PLAY FAIR', 'HAVE FUN!', 'HIT IT FOR SIX', 'CRICKET FOR ALL', 'WELL BOWLED!'];
  const boardColors = ['#1e63d6', '#d63a2a', '#f5b301', '#2fbf4a', '#8e24aa', '#ff7043'];
  const boardTex = slogans.map((s, i) => canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = boardColors[i]; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold 40px Trebuchet MS, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s, w / 2, h / 2 + 2);
  }));
  const BOARDS = 44;
  for (let i = 0; i < BOARDS; i++) {
    const a = (i / BOARDS) * Math.PI * 2, r = 70;
    const len = 2 * Math.PI * r / BOARDS - 0.3;
    const b = new THREE.Mesh(new THREE.BoxGeometry(len, 1, 0.2), new THREE.MeshLambertMaterial({ map: boardTex[i % boardTex.length] }));
    b.position.set(Math.sin(a) * r, 0.5, Math.cos(a) * r); b.lookAt(0, 0.5, 0); scene.add(b);
  }

  // Stands with crowd
  const standMat = new THREE.MeshLambertMaterial({ color: 0x7d8796 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xe9eef3 });
  const SEG = 36;
  const crowdGeo = new THREE.BoxGeometry(0.7, 0.9, 0.5);
  const crowdMat = new THREE.MeshLambertMaterial();
  const perSeg = IS_MOBILE ? 70 : 120;
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, SEG * perSeg);
  const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color();
  const crowdBase = [];
  let ci = 0;
  for (let s = 0; s < SEG; s++) {
    const a = (s / SEG) * Math.PI * 2;
    for (let tier = 0; tier < 6; tier++) {
      const r = 76 + tier * 2.2, h = 1 + tier * 1.4;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(2 * Math.PI * r / SEG + 0.2, h, 2.2), standMat);
      seg.position.set(Math.sin(a) * r, h / 2, Math.cos(a) * r); seg.lookAt(0, h / 2, 0); scene.add(seg);
    }
    if (s % 3 === 0) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2 * Math.PI * 88 / SEG * 3 - 1, 0.4, 10), roofMat);
      roof.position.set(Math.sin(a + Math.PI / SEG * 2) * 84, 13, Math.cos(a + Math.PI / SEG * 2) * 84);
      roof.lookAt(0, 13, 0); roof.rotation.x += 0; scene.add(roof);
    }
    for (let k = 0; k < perSeg; k++) {
      const tier = k % 6, aa = a + (Math.random() - 0.5) * (Math.PI * 2 / SEG);
      const r = 76 + tier * 2.2, y = 1 + tier * 1.4 + 0.45;
      const pos = new THREE.Vector3(Math.sin(aa) * r, y, Math.cos(aa) * r);
      crowdBase.push(pos);
      tmpM.makeTranslation(pos.x, pos.y, pos.z); crowd.setMatrixAt(ci, tmpM);
      tmpC.setHSL(Math.random(), 0.6, rand(0.35, 0.65)); crowd.setColorAt(ci, tmpC); ci++;
    }
  }
  scene.add(crowd);
  const crowdAng = crowdBase.map((p) => Math.atan2(p.x, p.z));
  let crowdJump = 0, crowdWave = 0, crowdDirty = false;

  // Waving flags held up in the stands
  const FLAGS = IS_MOBILE ? 140 : 280;
  const flagGeo = new THREE.PlaneGeometry(1.2, 0.75); flagGeo.translate(0.6, 0.2, 0);
  const flags = new THREE.InstancedMesh(flagGeo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), FLAGS);
  const stickGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4); stickGeo.translate(0, -0.3, 0);
  const sticks = new THREE.InstancedMesh(stickGeo, new THREE.MeshLambertMaterial({ color: 0x5d4037 }), FLAGS);
  const flagData = [];
  const flagColors = [0x1e63d6, 0xd63a2a, 0xf5b301, 0x2fbf4a, 0xffffff, 0xff7043, 0x8e24aa, 0x00bcd4, 0xff4081];
  for (let i = 0; i < FLAGS; i++) {
    const p = crowdBase[Math.floor(Math.random() * crowdBase.length)];
    flagData.push({ x: p.x, y: p.y + 1.0, z: p.z, face: Math.atan2(-p.x, -p.z), ph: Math.random() * 6.28, sp: rand(2.5, 4) });
    flags.setColorAt(i, tmpC.setHex(pick(flagColors)));
  }
  scene.add(flags); scene.add(sticks);
  const dummy = new THREE.Object3D();

  // Confetti for sixes and wins
  const CONF = IS_MOBILE ? 900 : 1800;
  const confGeo = new THREE.BufferGeometry();
  const confPos = new Float32Array(CONF * 3), confCol = new Float32Array(CONF * 3), confVel = new Float32Array(CONF * 3);
  for (let i = 0; i < CONF; i++) { tmpC.setHex(pick(flagColors)); confCol.set([tmpC.r, tmpC.g, tmpC.b], i * 3); confPos[i * 3 + 1] = -50; }
  confGeo.setAttribute('position', new THREE.BufferAttribute(confPos, 3));
  confGeo.setAttribute('color', new THREE.BufferAttribute(confCol, 3));
  const confetti = new THREE.Points(confGeo, new THREE.PointsMaterial({ size: 0.55, vertexColors: true }));
  confetti.frustumCulled = false; scene.add(confetti);
  let confT = 0;
  function burstConfetti() {
    for (let i = 0; i < CONF; i++) {
      const a = Math.random() * Math.PI * 2, r = rand(60, 90);
      confPos.set([Math.sin(a) * r, rand(8, 18), Math.cos(a) * r], i * 3);
      confVel.set([-Math.sin(a) * rand(2, 9), rand(6, 14), -Math.cos(a) * rand(2, 9)], i * 3);
    }
    confT = 6;
  }

  function updateCrowd(t, dt) {
    crowdJump = Math.max(0, crowdJump - dt); crowdWave = Math.max(0, crowdWave - dt);
    const jumpA = Math.min(1, crowdJump), waveA = Math.min(1, crowdWave);
    if (jumpA > 0 || waveA > 0 || crowdDirty) {
      for (let i = 0; i < crowdBase.length; i++) {
        const p = crowdBase[i];
        let y = Math.max(0, Math.sin(t * 14 + i * 1.7)) * 0.5 * jumpA;
        if (waveA > 0) y += Math.pow(Math.max(0, Math.cos(crowdAng[i] - t * 2.4)), 10) * 1.3 * waveA;
        tmpM.makeTranslation(p.x, p.y + y, p.z); crowd.setMatrixAt(i, tmpM);
      }
      crowd.instanceMatrix.needsUpdate = true;
      crowdDirty = jumpA > 0 || waveA > 0;
    }
    const excite = Math.max(jumpA, waveA);
    for (let i = 0; i < FLAGS; i++) {
      const f = flagData[i];
      const lift = excite * 0.7 * Math.abs(Math.sin(t * 6 + f.ph));
      dummy.position.set(f.x, f.y + lift, f.z);
      dummy.rotation.set(0, f.face + Math.sin(t * (f.sp + 5 * excite) + f.ph) * (0.3 + 0.9 * excite), Math.sin(t * f.sp + f.ph) * (0.1 + 0.3 * excite));
      dummy.updateMatrix(); flags.setMatrixAt(i, dummy.matrix); sticks.setMatrixAt(i, dummy.matrix);
    }
    flags.instanceMatrix.needsUpdate = true; sticks.instanceMatrix.needsUpdate = true;
    if (confT > 0) {
      confT -= dt;
      for (let i = 0; i < CONF; i++) {
        const k = i * 3;
        confVel[k + 1] = Math.max(confVel[k + 1] - 9.8 * dt * 0.35, -2.2);
        confVel[k] *= 0.995; confVel[k + 2] *= 0.995;
        confPos[k] += (confVel[k] + Math.sin(t * 3 + i) * 0.8) * dt; confPos[k + 1] += confVel[k + 1] * dt; confPos[k + 2] += confVel[k + 2] * dt;
      }
      if (confT <= 0) for (let i = 0; i < CONF; i++) confPos[i * 3 + 1] = -50;
      confGeo.attributes.position.needsUpdate = true;
    }
  }

  // The crowd's reaction to each ball: sound + animation
  function crowdReact(kind) {
    if (kind === 'six') { sfx('roar', 1.35); sfx('applause', 1.2); sfx('drums'); crowdJump = 3.5; crowdWave = 5; burstConfetti(); }
    else if (kind === 'four') { sfx('roar', 1.0); sfx('applause', 1.0); sfx('drums'); crowdJump = 3; }
    else if (kind === 'out') { sfx('roar', 1.15); sfx('applause', 0.8); crowdJump = 2.8; }
    else if (kind === 'runs') { sfx('applause', 0.35); }
    else if (kind === 'win') { sfx('roar', 1.5); sfx('applause', 1.4); sfx('drums'); crowdJump = 5; crowdWave = 7; burstConfetti(); }
  }

  // Floodlights
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x9aa3ad });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbe0 });
  [45, 135, 225, 315].forEach((deg) => {
    const a = deg * Math.PI / 180, r = 95;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 40, 8), poleMat);
    pole.position.set(Math.sin(a) * r, 20, Math.cos(a) * r); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 0.6), lampMat);
    lamp.position.set(Math.sin(a) * r, 41, Math.cos(a) * r); lamp.lookAt(0, 0, 0); scene.add(lamp);
  });


  // ---------------------------------------------------------------- grounds
  // Original, generic grounds inspired by famous cricket cities (no real stadium names or logos).
  const GROUNDS = {
    mumbai:    { label: '🌃 Mumbai, India', info: 'Night match under the floodlights, a buzzing city skyline and a dry, dusty pitch.',
                 sky: 0x0b1633, fog: 0x0e1a3a, sun: 0xffffff, sunI: 1.25, sunPos: [10, 70, 10], hemi: [0x8fa3d9, 0x1d331d, 0.75],
                 grass: ['#3a9338', '#46a544'], apron: 0x245a22, pitch: '#c9a46a', stand: 0x5d6b7e, roof: 0x9aa7b8, night: true, scenery: 'skyline' },
    london:    { label: '🌳 London, England', info: 'A classic leafy ground on a soft spring afternoon. Green pitch, cream stands.',
                 sky: 0xa9cde8, fog: 0xbcd7ea, sun: 0xfff1d6, sunI: 1.3, sunPos: [30, 50, 30], hemi: [0xe3f0ff, 0x3a6b2a, 0.95],
                 grass: ['#3b9637', '#4cb146'], apron: 0x2f6b2c, pitch: '#bdb27a', stand: 0xd8d1bf, roof: 0x2f5a3a, scenery: 'trees' },
    melbourne: { label: '🏟️ Melbourne, Australia', info: 'A giant bowl with towering stands and a deep blue summer sky.',
                 sky: 0x4fa8f0, fog: 0x86c3f2, sun: 0xfff6e0, sunI: 1.7, sunPos: [25, 65, -15], hemi: [0xdff2ff, 0x3a6b2a, 0.9],
                 grass: ['#47a444', '#58b955'], apron: 0x2f6b2c, pitch: '#d9c48b', stand: 0x56677d, roof: 0xe9eef3, scenery: 'bowl' },
    capetown:  { label: '⛰️ Cape Town, South Africa', info: 'A flat-topped mountain towers behind the ground. Bouncy, fast pitch.',
                 sky: 0x8cc8f5, fog: 0xa8d4f2, sun: 0xfff4dd, sunI: 1.6, sunPos: [-30, 60, 20], hemi: [0xdff2ff, 0x3a6b2a, 0.9],
                 grass: ['#3f9a3a', '#4cad45'], apron: 0x2f6b2c, pitch: '#cdb27a', stand: 0x7d8796, roof: 0xe9eef3, scenery: 'mountain' },
    barbados:  { label: '🌴 Bridgetown, Barbados', info: 'Palm trees, sea breeze and colourful stands by the turquoise sea.',
                 sky: 0x62c4f7, fog: 0x8fd6f7, sun: 0xfffbe8, sunI: 1.8, sunPos: [20, 70, 30], hemi: [0xe6faff, 0x3f7a35, 0.95],
                 grass: ['#46ad47', '#5ac459'], apron: 0x3a7d34, pitch: '#e2cc8e', stand: 0xf2b8c6, roof: 0x30b3a8, scenery: 'palms' },
    dubai:     { label: '🏜️ Dubai, UAE', info: 'Desert sunset glow over sand dunes. A slow, spin-friendly pitch.',
                 sky: 0xf2a86a, fog: 0xe9b483, sun: 0xffc58a, sunI: 1.75, sunPos: [50, 45, -30], hemi: [0xffe0bd, 0x6b7a3a, 1.05],
                 grass: ['#4a9c45', '#58ad50'], apron: 0x6b6a3a, pitch: '#d8b77d', stand: 0xc9a77c, roof: 0xf1e4cf, scenery: 'dunes' }
  };

  const scenery = {};
  function mk(geo, mat, x, y, z, parent) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; }
  (function buildScenery() {
    // city skyline with lit windows
    const sky = scenery.skyline = new THREE.Group();
    const winTex = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = '#141a2b'; g.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) {
        g.fillStyle = Math.random() < 0.55 ? `rgba(255,${200 + Math.random() * 50 | 0},120,${0.6 + Math.random() * 0.4})` : '#1d2438';
        g.fillRect(x, y, 4, 5); }
    });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + Math.random() * 0.08, r = rand(125, 175), h = rand(22, 75), w = rand(8, 16);
      const m = mk(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial({ map: winTex, fog: true }), Math.sin(a) * r, h / 2, Math.cos(a) * r, sky);
      m.lookAt(0, h / 2, 0);
    }
    // leafy trees
    const trees = scenery.trees = new THREE.Group();
    const leaf = new THREE.MeshLambertMaterial({ color: 0x2f6e2a }), leaf2 = new THREE.MeshLambertMaterial({ color: 0x3f8a34 }), bark = new THREE.MeshLambertMaterial({ color: 0x5b4030 });
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = rand(100, 150), s = rand(6, 11);
      mk(new THREE.CylinderGeometry(0.8, 1.1, s, 6), bark, Math.sin(a) * r, s / 2, Math.cos(a) * r, trees);
      mk(new THREE.SphereGeometry(s * 0.75, 10, 8), Math.random() < 0.5 ? leaf : leaf2, Math.sin(a) * r, s * 1.25, Math.cos(a) * r, trees);
    }
    // giant bowl: extra upper tiers
    const bowl = scenery.bowl = new THREE.Group();
    const upMat = new THREE.MeshLambertMaterial({ color: 0x46566b });
    const seatMat = new THREE.MeshLambertMaterial({ color: 0x9b2335 });
    for (let s = 0; s < 40; s++) {
      const a = (s / 40) * Math.PI * 2;
      for (let t = 0; t < 4; t++) {
        const r = 91 + t * 3.2, h = 12 + t * 4.5;
        const m = mk(new THREE.BoxGeometry(2 * Math.PI * r / 40 + 0.3, h, 3), t % 2 ? seatMat : upMat, Math.sin(a) * r, h / 2, Math.cos(a) * r, bowl);
        m.lookAt(0, h / 2, 0);
      }
    }
    // flat-topped mountain
    const mtn = scenery.mountain = new THREE.Group();
    const rock = new THREE.MeshLambertMaterial({ color: 0x55604f }), rock2 = new THREE.MeshLambertMaterial({ color: 0x4b5646 });
    const top = mk(new THREE.CylinderGeometry(55, 95, 70, 9), rock, 0, 35, -205, mtn); top.scale.set(2.6, 1, 0.8);
    mk(new THREE.ConeGeometry(55, 85, 8), rock2, -230, 40, -200, mtn);
    mk(new THREE.ConeGeometry(45, 60, 8), rock2, 230, 28, -210, mtn);
    const cloud = mk(new THREE.BoxGeometry(260, 4, 40), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), 0, 71, -205, mtn);
    cloud.scale.set(1, 1, 1);
    // palms and sea
    const palms = scenery.palms = new THREE.Group();
    const sea = mk(new THREE.RingGeometry(118, 600, 64), new THREE.MeshLambertMaterial({ color: 0x1fb6c9 }), 0, 0.05, 0, palms);
    sea.rotation.x = -Math.PI / 2;
    const trunk = new THREE.MeshLambertMaterial({ color: 0x8a6a45 }), frond = new THREE.MeshLambertMaterial({ color: 0x2e9a3c, side: THREE.DoubleSide });
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * Math.PI * 2, r = rand(100, 114), h = rand(10, 16);
      const g = new THREE.Group(); g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); g.rotation.z = rand(-0.15, 0.15); palms.add(g);
      mk(new THREE.CylinderGeometry(0.35, 0.6, h, 6), trunk, 0, h / 2, 0, g);
      for (let k = 0; k < 7; k++) {
        const f = mk(new THREE.PlaneGeometry(6, 1.4), frond, 0, h, 0, g);
        f.geometry.translate(3, 0, 0); f.rotation.set(0, (k / 7) * Math.PI * 2, -0.45);
      }
    }
    // desert dunes
    const dunes = scenery.dunes = new THREE.Group();
    const sand = new THREE.MeshLambertMaterial({ color: 0xd9a865 }), sand2 = new THREE.MeshLambertMaterial({ color: 0xc8924f });
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, r = rand(150, 230), s = rand(25, 55);
      const d = mk(new THREE.SphereGeometry(s, 14, 8), Math.random() < 0.5 ? sand : sand2, Math.sin(a) * r, -s * 0.55, Math.cos(a) * r, dunes);
      d.scale.set(1.8, 0.7, 1);
    }
    Object.values(scenery).forEach((g) => { g.visible = false; scene.add(g); });
  })();

  // floodlight glows for night grounds
  const glows = [];
  [45, 135, 225, 315].forEach((deg) => {
    const a = deg * Math.PI / 180, r = 94;
    const gl = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff6d0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    gl.position.set(Math.sin(a) * r, 41, Math.cos(a) * r); gl.visible = false; scene.add(gl); glows.push(gl);
  });

  function paintGrass(c1, c2) {
    const c = grassTex.image, g = c.getContext('2d'), w = c.width, h = c.height;
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(0, i * h / 8, w, h / 8); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '20,60,20' : '120,190,100'},0.12)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    grassTex.needsUpdate = true;
  }
  function paintPitch(col) {
    const c = pitchTex.image, g = c.getContext('2d'), w = c.width, h = c.height;
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '150,120,70' : '240,225,170'},0.25)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = 'rgba(120,95,50,.25)'; g.fillRect(w * 0.35, h * 0.1, w * 0.3, h * 0.8);
    pitchTex.needsUpdate = true;
  }
  let currentGround = null;
  function applyGround(id) {
    const G = GROUNDS[id] || GROUNDS.london;
    if (currentGround === id) return; currentGround = id;
    scene.background.setHex(G.sky); scene.fog.color.setHex(G.fog);
    sun.color.setHex(G.sun); sun.intensity = G.sunI; sun.position.set(...G.sunPos);
    hemi.color.setHex(G.hemi[0]); hemi.groundColor.setHex(G.hemi[1]); hemi.intensity = G.hemi[2];
    paintGrass(G.grass[0], G.grass[1]); paintPitch(G.pitch);
    apron.material.color.setHex(G.apron);
    standMat.color.setHex(G.stand); roofMat.color.setHex(G.roof);
    Object.keys(scenery).forEach((k) => { scenery[k].visible = k === G.scenery; });
    glows.forEach((g) => { g.visible = !!G.night; });
    lampMat.color.setHex(G.night ? 0xffffff : 0xfffbe0);
  }

  // ------------------------------------------------------------------ people
  // Articulated humans: hips > spine > chest > neck/head, shoulders > elbows > hands, hips > knees > ankles.
  // Each person has a "state" (stand, ready, run, bowl, keep, bat…) that is turned into joint angles every frame.
  const skinTones = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xa0663d];
  const hairColors = [0x1b1209, 0x2b1a0e, 0x4a2d16, 0x0d0d0d, 0x6b4423, 0xb08850];
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf4f4f4 });
  const padMat = new THREE.MeshLambertMaterial({ color: 0xfbfbf6 });
  const kitMats = { bat: new THREE.MeshLambertMaterial({ color: BLUE }), field: new THREE.MeshLambertMaterial({ color: RED }) };
  const pantMats = { bat: new THREE.MeshLambertMaterial({ color: 0x163a7a }), field: new THREE.MeshLambertMaterial({ color: 0x7a1a12 }) };
  const umpCoat = new THREE.MeshLambertMaterial({ color: 0xf6f6f0 });
  const umpPants = new THREE.MeshLambertMaterial({ color: 0x23262d });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x151515 });
  const shoeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const soleMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
  const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const lipMat = new THREE.MeshLambertMaterial({ color: 0x8a3b32 });
  const batWoodMat = new THREE.MeshLambertMaterial({ color: 0xe8cf94 });
  const gripMat = new THREE.MeshLambertMaterial({ color: 0x1b1b1b });
  const gloveMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
  const grillMat = new THREE.MeshLambertMaterial({ color: 0x8a8f96 });

  const UA = 0.29, FA = 0.27;          // upper arm & forearm lengths (shoulder→elbow, elbow→hand)

  function mesh(geo, mat, parent, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  }
  function joint(parent, x, y, z) { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; }
  function numberTex(num, colorHex) {
    return canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = 'bold 76px Trebuchet MS, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(num), w / 2, h / 2 + 4);
    });
  }

  function makePerson(kind) {
    const team = (kind === 'batter') ? 'bat' : 'field';
    const isUmp = kind === 'umpire';
    const shirt = isUmp ? umpCoat : kitMats[team];
    const pants = isUmp ? umpPants : (kind === 'batter' ? whiteMat : pantMats[team]);
    const skin = new THREE.MeshPhongMaterial({ color: pick(skinTones), shininess: 12 });
    const hairMat = new THREE.MeshLambertMaterial({ color: pick(hairColors) });
    const g = new THREE.Group();
    const j = {};

    // hips & legs
    j.hips = joint(g, 0, 0.98, 0);
    mesh(new THREE.SphereGeometry(0.16, 14, 10), pants, j.hips, 0, 0.0, 0).scale.set(1.05, 0.7, 0.72);
    ['L', 'R'].forEach((s) => {
      const sx = s === 'L' ? 1 : -1;
      const hip = j['hip' + s] = joint(j.hips, sx * 0.095, -0.04, 0);
      mesh(new THREE.CapsuleGeometry(0.068, 0.3, 4, 10), pants, hip, 0, -0.22, 0);
      const kn = j['kn' + s] = joint(hip, 0, -0.45, 0);
      mesh(new THREE.CapsuleGeometry(0.052, 0.3, 4, 10), (kind === 'batter' || kind === 'keeper') ? padMat : pants, kn, 0, -0.21, 0);
      if (kind === 'batter' || kind === 'keeper') {           // batting pads
        mesh(new THREE.BoxGeometry(0.15, 0.5, 0.07), padMat, kn, 0, -0.2, 0.06);
        mesh(new THREE.SphereGeometry(0.07, 10, 8), padMat, kn, 0, 0.02, 0.06);
      } else if (!isUmp) {
        mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.14, 10), whiteMat, kn, 0, -0.34, 0);  // socks
      }
      const an = j['an' + s] = joint(kn, 0, -0.43, 0);
      mesh(new THREE.BoxGeometry(0.11, 0.07, 0.26), isUmp ? darkMat : shoeMat, an, 0, -0.025, 0.05);
      mesh(new THREE.BoxGeometry(0.115, 0.02, 0.27), soleMat, an, 0, -0.065, 0.05);
    });

    // torso
    j.spine = joint(j.hips, 0, 0.06, 0);
    const torso = mesh(new THREE.CapsuleGeometry(0.15, 0.26, 6, 14), shirt, j.spine, 0, 0.22, 0);
    torso.scale.set(1.18, 1, 0.74);
    j.chest = joint(j.spine, 0, 0.4, 0);
    mesh(new THREE.SphereGeometry(0.1, 10, 8), shirt, j.chest, 0.17, -0.02, 0).scale.set(1, 0.8, 0.9);   // shoulder caps
    mesh(new THREE.SphereGeometry(0.1, 10, 8), shirt, j.chest, -0.17, -0.02, 0).scale.set(1, 0.8, 0.9);
    if (!isUmp) {
      // collar and shirt number on the back
      mesh(new THREE.TorusGeometry(0.06, 0.015, 6, 14), whiteMat, j.chest, 0, 0.02, 0).rotation.x = Math.PI / 2;
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: numberTex(1 + Math.floor(Math.random() * 98)), transparent: true }));
      num.position.set(0, -0.18, -0.118); num.rotation.y = Math.PI; j.spine.add(num); num.position.y = 0.26;
      const badge = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), new THREE.MeshBasicMaterial({ color: 0xf5b301 }));
      badge.position.set(0.08, 0.3, 0.118); j.spine.add(badge);
    } else {
      mesh(new THREE.BoxGeometry(0.06, 0.3, 0.02), darkMat, j.spine, 0, 0.3, 0.112);   // umpire's dark tie / buttons
    }

    // neck & head
    j.neck = joint(j.chest, 0, 0.06, 0);
    mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10), skin, j.neck, 0, 0.03, 0);
    j.head = joint(j.neck, 0, 0.17, 0.01);
    mesh(new THREE.SphereGeometry(0.11, 18, 14), skin, j.head).scale.set(1, 1.13, 1.06);
    [-1, 1].forEach((sx) => {
      mesh(new THREE.SphereGeometry(0.02, 8, 6), eyeWhite, j.head, sx * 0.04, 0.02, 0.098).scale.set(1, 0.75, 0.5);
      mesh(new THREE.SphereGeometry(0.011, 6, 6), pupilMat, j.head, sx * 0.04, 0.02, 0.108);
      mesh(new THREE.BoxGeometry(0.045, 0.009, 0.01), hairMat, j.head, sx * 0.042, 0.05, 0.104).rotation.z = sx * -0.12;  // eyebrows
      mesh(new THREE.SphereGeometry(0.026, 8, 6), skin, j.head, sx * 0.11, 0.0, 0).scale.set(0.5, 1, 0.8);              // ears
    });
    mesh(new THREE.ConeGeometry(0.018, 0.05, 8), skin, j.head, 0, -0.01, 0.115).rotation.x = Math.PI / 2;               // nose
    mesh(new THREE.BoxGeometry(0.05, 0.01, 0.01), lipMat, j.head, 0, -0.06, 0.1);                                        // mouth
    const hair = mesh(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat, j.head, 0, 0.012, -0.008);
    hair.scale.set(1, 1.12, 1.08); hair.rotation.x = -0.35;

    if (kind === 'batter' || kind === 'keeper') {             // helmet + grille
      const hel = mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), kitMats[team], j.head, 0, 0.02, -0.005);
      hel.scale.set(1, 1.05, 1.1);
      mesh(new THREE.BoxGeometry(0.24, 0.015, 0.06), kitMats[team], j.head, 0, 0.03, 0.13);   // peak
      for (let i = 0; i < 3; i++) {
        const bar = mesh(new THREE.TorusGeometry(0.125, 0.006, 4, 16, Math.PI), grillMat, j.head, 0, -0.01 - i * 0.04, 0.02);
        bar.rotation.set(Math.PI / 2, 0, Math.PI); bar.scale.set(1, 1.05, 1);
      }
    } else if (isUmp) {                                       // wide-brimmed hat
      mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16), umpCoat, j.head, 0, 0.11, 0);
      mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 20), umpCoat, j.head, 0, 0.075, 0);
    } else {                                                  // cricket cap
      mesh(new THREE.SphereGeometry(0.122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), kitMats[team], j.head, 0, 0.03, 0).scale.set(1, 0.95, 1.08);
      mesh(new THREE.BoxGeometry(0.17, 0.012, 0.1), kitMats[team], j.head, 0, 0.055, 0.14).rotation.x = 0.15;
    }

    // arms
    ['L', 'R'].forEach((s) => {
      const sx = s === 'L' ? 1 : -1;
      const sh = j['sh' + s] = joint(j.chest, sx * 0.2, -0.02, 0);
      mesh(new THREE.CapsuleGeometry(0.046, 0.2, 4, 10), shirt, sh, 0, -0.14, 0);
      const el = j['el' + s] = joint(sh, 0, -UA, 0);
      mesh(new THREE.CapsuleGeometry(0.04, 0.19, 4, 10), (isUmp || kind === 'bowler' || kind === 'fielder') ? skin : shirt, el, 0, -0.12, 0);
      const hand = j['hand' + s] = joint(el, 0, -FA, 0);
      const gloved = kind === 'batter' || kind === 'keeper';
      mesh(new THREE.SphereGeometry(gloved ? 0.06 : 0.045, 10, 8), gloved ? gloveMat : skin, hand).scale.set(0.8, 1.1, 0.7);
      if (kind === 'keeper') mesh(new THREE.BoxGeometry(0.14, 0.17, 0.05), gloveMat, hand, 0, -0.03, 0.03);
    });

    const p = { g, j, kind, state: 'stand', t: 0, phase: Math.random() * 6, speed: 0, snap: false, bat: null, batCtl: null,
      backlift: 0, swingT: -1, aimY: 0, holdBat: false, T: {} };
    if (kind === 'batter') {
      const ctl = new THREE.Group(); g.add(ctl);
      mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 8), gripMat, ctl, 0, -0.12, 0);
      const blade = mesh(new THREE.BoxGeometry(0.108, 0.56, 0.045), batWoodMat, ctl, 0, -0.54, 0);
      mesh(new THREE.BoxGeometry(0.04, 0.4, 0.025), batWoodMat, ctl, 0, -0.56, -0.03);   // spine of the bat
      blade.castShadow = true;
      p.batCtl = ctl; p.holdBat = true;
    }
    scene.add(g);
    return p;
  }

  // ---------------------------------------------------------------- posing
  const JOINTS = ['spine', 'chest', 'neck', 'shL', 'elL', 'shR', 'elR', 'hipL', 'knL', 'anL', 'hipR', 'knR', 'anR'];
  function blankPose() { const T = { hipsY: 0.98 }; JOINTS.forEach((k) => { T[k] = [0, 0, 0]; }); return T; }

  function legsRun(T, ph, amp) {
    const sL = Math.sin(ph), sR = Math.sin(ph + Math.PI);
    T.hipL[0] = -sL * 0.75 * amp; T.hipR[0] = -sR * 0.75 * amp;
    T.knL[0] = (0.25 + 0.95 * Math.max(0, Math.cos(ph))) * amp;
    T.knR[0] = (0.25 + 0.95 * Math.max(0, Math.cos(ph + Math.PI))) * amp;
    T.anL[0] = -0.15 * amp; T.anR[0] = -0.15 * amp;
    T.shL[0] = sR * -0.8 * amp; T.shR[0] = sL * -0.8 * amp;
    T.shL[2] = 0.12; T.shR[2] = -0.12;
    T.elL[0] = -1.3 * amp - 0.1; T.elR[0] = -1.3 * amp - 0.1;
    T.spine[0] = 0.18 * amp;
    T.neck[0] = -0.12 * amp;
    T.hipsY = 0.96 - 0.03 * amp + 0.05 * amp * Math.abs(Math.cos(ph));
  }
  function crouch(T, depth) {      // knees bent, bottom down, feet apart
    T.hipL[0] = T.hipR[0] = -0.5 * depth; T.knL[0] = T.knR[0] = 0.95 * depth; T.anL[0] = T.anR[0] = -0.45 * depth;
    T.hipL[2] = 0.12; T.hipR[2] = -0.12;
    T.hipsY = 0.98 - 0.13 * depth;
  }

  const BATK = {   // bat keyframes: hands position in batter's own space + bat rotation
    stance:  { p: [0.0, 0.86, 0.32], r: [0, 0, -0.28] },
    back:    { p: [-0.16, 1.22, 0.22], r: [-0.15, 0.1, -2.25] },
    contact: { p: [0.12, 0.8, 0.38], r: [0, 0, 0.12] },
    follow:  { p: [0.24, 1.42, 0.06], r: [0.4, 0, 2.5] },
    carry:   { p: [-0.05, 0.85, 0.3], r: [0, 0, 1.2] },
    ground:  { p: [0.0, 0.86, 0.3], r: [0, 0, 0.05] },
    raise:   { p: [0.08, 1.95, 0.12], r: [0, 0, Math.PI] }
  };
  function mixBat(a, b, k) {
    k = k * k * (3 - 2 * k);
    return { p: a.p.map((v, i) => lerp(v, b.p[i], k)), r: a.r.map((v, i) => lerp(v, b.r[i], k)) };
  }

  const _m4 = new THREE.Matrix4(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
  function armIK(p, side, worldTarget, pole) {
    const sh = p.j['sh' + side], el = p.j['el' + side];
    const T = p.j.chest.worldToLocal(worldTarget.clone());
    const S = sh.position.clone();
    const dir = T.clone().sub(S);
    const d = clamp(dir.length(), 0.08, UA + FA - 0.003); dir.normalize();
    const alpha = Math.acos(clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1));
    const gamma = Math.acos(clamp((UA * UA + FA * FA - d * d) / (2 * UA * FA), -1, 1));
    const P = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const u = dir.clone().multiplyScalar(Math.cos(alpha)).add(P.clone().multiplyScalar(Math.sin(alpha)));
    const E = S.clone().addScaledVector(u, UA);
    const f = S.clone().addScaledVector(dir, d).sub(E).normalize();
    const Y = u.clone().negate();
    let Z = f.clone().sub(u.clone().multiplyScalar(f.dot(u)));
    if (Z.lengthSq() < 1e-8) Z = P.clone().negate(); Z.normalize();
    const X = new THREE.Vector3().crossVectors(Y, Z);
    _m4.makeBasis(X, Y, Z); sh.quaternion.setFromRotationMatrix(_m4);
    el.rotation.set(-(Math.PI - gamma), 0, 0);
  }
  const POLE_L = new THREE.Vector3(1, -0.6, -0.3), POLE_R = new THREE.Vector3(-0.6, -1, -0.4);

  function poseTargets(p, time) {
    const T = blankPose(); const t = p.t;
    // relaxed arms by default
    T.shL[2] = 0.1; T.shR[2] = -0.1; T.elL[0] = -0.15; T.elR[0] = -0.15;
    T.chest[0] = 0.015 * Math.sin(time * 2 + p.phase);
    p.snap = false;
    switch (p.state) {
      case 'ready':
        crouch(T, 0.75); T.spine[0] = 0.38; T.neck[0] = -0.35;
        T.shL[0] = T.shR[0] = -0.75; T.elL[0] = T.elR[0] = -0.55; T.shL[2] = -0.05; T.shR[2] = 0.05;
        break;
      case 'keep':
        T.hipL[0] = T.hipR[0] = -1.55; T.knL[0] = T.knR[0] = 2.35; T.anL[0] = T.anR[0] = -0.75;
        T.hipL[2] = 0.38; T.hipR[2] = -0.38; T.hipsY = 0.55;
        T.spine[0] = 0.45; T.neck[0] = -0.55;
        T.shL[0] = T.shR[0] = -1.05; T.elL[0] = T.elR[0] = -0.35; T.shL[2] = -0.15; T.shR[2] = 0.15;
        break;
      case 'run':
        p.phase += p.dtLast * (4 + p.speed * 1.1);
        legsRun(T, p.phase, clamp(p.speed / 6, 0.35, 1));
        break;
      case 'catch':
        T.shL[0] = T.shR[0] = -2.9; T.elL[0] = T.elR[0] = -0.35; T.shL[2] = -0.15; T.shR[2] = 0.15; T.neck[0] = -0.4;
        break;
      case 'celebrate':
        T.hipsY = 0.98 + 0.22 * Math.abs(Math.sin(t * 7)); T.knL[0] = T.knR[0] = 0.4 * Math.abs(Math.cos(t * 7));
        T.hipL[0] = T.hipR[0] = -0.2 * Math.abs(Math.cos(t * 7));
        T.shL[2] = 2.6; T.shR[2] = -2.6; T.elL[0] = T.elR[0] = -0.2; T.neck[0] = -0.3;
        break;
      case 'throw': {
        p.snap = true;
        const k = clamp(t / 0.45, 0, 1);
        T.shR[0] = lerp(1.2, 4.4, k); T.elR[0] = -0.4; T.shL[0] = lerp(-1.6, 0.3, k);
        T.spine[0] = 0.3 * k; T.hipL[0] = -0.5; T.knL[0] = 0.2; T.hipR[0] = 0.35; T.knR[0] = 0.5;
        break; }
      case 'bowl': {   // run-up, gather and delivery stride; p.k goes 0 → 1 at release
        const k = p.k;
        if (k < 0.72) { p.phase += p.dtLast * 11; legsRun(T, p.phase, 1); break; }
        p.snap = true;
        const w = clamp((k - 0.72) / 0.28, 0, 1);
        T.shR[0] = lerp(0.3, Math.PI, w); T.elR[0] = -0.05;
        T.shL[0] = lerp(-2.9, 0.4, w * w); T.elL[0] = -0.2;
        T.spine[0] = 0.32 * w; T.chest[1] = lerp(-0.6, 0.2, w); T.neck[1] = lerp(0.4, -0.1, w);
        T.hipL[0] = lerp(-0.2, -0.7, w); T.knL[0] = lerp(0.5, 0.1, w); T.anL[0] = 0.2;
        T.hipR[0] = lerp(0.1, 0.45, w); T.knR[0] = lerp(0.3, 0.6, w);
        T.hipsY = 0.98 - 0.08 * w + 0.12 * Math.sin(w * Math.PI);
        break; }
      case 'follow': {  // follow-through after release
        p.snap = true;
        const k = clamp(t / 0.7, 0, 1);
        T.shR[0] = Math.PI + 2.3 * Math.min(1, t * 4); T.elR[0] = -0.3;
        T.shL[0] = 0.5; T.shL[2] = 0.3;
        T.spine[0] = lerp(0.55, 0.15, k); T.chest[1] = lerp(0.4, 0, k);
        p.phase += p.dtLast * 9 * (1 - k); legsRun(T, p.phase, 0.9 * (1 - k) + 0.05);
        T.shR[0] = Math.PI + 2.3 * Math.min(1, t * 4) * (1 - k * 0.6);
        T.spine[0] = lerp(0.55, 0.1, k);
        break; }
      case 'umpire':
        T.shL[0] = T.shR[0] = -0.35; T.elL[0] = T.elR[0] = -1.1; T.shL[2] = -0.25; T.shR[2] = 0.25;
        T.spine[0] = 0.08;
        break;
      case 'sig4':
        T.shR[2] = -1.5; T.shR[0] = 0.7 * Math.sin(t * 7); T.elR[0] = -0.1; break;
      case 'sig6':
        T.shL[0] = T.shR[0] = -3.05; T.elL[0] = T.elR[0] = -0.05; break;
      case 'sigOut':
        T.shR[0] = -2.95; T.elR[0] = -0.1; T.shL[0] = -0.3; T.elL[0] = -1; break;
      case 'bat': {   // striker: stance, backlift, swing, follow-through
        crouch(T, 0.45); T.hipL[2] = 0.17; T.hipR[2] = -0.17;
        T.spine[0] = 0.22; T.neck[1] = 1.25; T.neck[0] = -0.15; T.chest[1] = -0.12;
        if (p.swingT >= 0) {
          p.snap = true;
          const s = clamp(p.swingT / 0.34, 0, 1);
          T.chest[1] = lerp(-0.3, 0.85, s); T.neck[1] = lerp(1.25, 0.6, s);
          T.hipL[2] = 0.17 + 0.25 * Math.min(1, s * 2.5);       // front foot strides toward the ball
          T.knL[0] = 0.45 + 0.4 * Math.min(1, s * 2.5); T.hipL[0] = -0.2 - 0.3 * Math.min(1, s * 2.5);
          T.knR[0] = 0.25; T.spine[0] = 0.3;
        } else T.chest[1] = lerp(-0.12, -0.35, p.backlift);
        break; }
      case 'runBat':
        p.phase += p.dtLast * 10.5;
        legsRun(T, p.phase, 0.9);
        break;
      case 'raiseBat':
        T.neck[0] = -0.2; T.chest[1] = 0.6;
        break;
      case 'ns':   // non-striker leaning on the bat
        T.hipL[2] = 0.08; T.hipR[2] = -0.08; T.neck[1] = 0.2;
        break;
      default: break;  // stand
    }
    return T;
  }

  function batPoseFor(p) {
    switch (p.state) {
      case 'bat': {
        if (p.swingT < 0) return mixBat(BATK.stance, BATK.back, p.backlift);
        const s = p.swingT;
        let b;
        if (s < 0.12) b = mixBat(BATK.back, BATK.contact, s / 0.12);
        else b = mixBat(BATK.contact, BATK.follow, clamp((s - 0.12) / 0.24, 0, 1));
        b.r[1] += p.aimY * clamp(s / 0.12, 0, 1);
        return b;
      }
      case 'runBat': return BATK.carry;
      case 'raiseBat': return BATK.raise;
      default: return BATK.ground;
    }
  }

  function updatePerson(p, dt, time) {
    p.t += dt; p.dtLast = dt;
    const T = poseTargets(p, time);
    const a = p.snap ? 1 : 1 - Math.exp(-dt * 14);
    p.j.hips.position.y = lerp(p.j.hips.position.y, T.hipsY, a);
    for (let i = 0; i < JOINTS.length; i++) {
      const k = JOINTS[i], r = p.j[k].rotation, v = T[k];
      if (p.holdBat && (k[0] === 's' && k[1] === 'h' || k[0] === 'e')) continue;   // arms driven by IK
      r.x = lerp(r.x, v[0], a); r.y = lerp(r.y, v[1], a); r.z = lerp(r.z, v[2], a);
    }
    if (p.holdBat && p.batCtl) {
      const b = batPoseFor(p);
      const c = p.batCtl;
      const ab = (p.state === 'bat' && p.swingT >= 0) || p.snap ? 1 : a;
      c.position.set(lerp(c.position.x, b.p[0], ab), lerp(c.position.y, b.p[1], ab), lerp(c.position.z, b.p[2], ab));
      c.rotation.set(lerp(c.rotation.x, b.r[0], ab), lerp(c.rotation.y, b.r[1], ab), lerp(c.rotation.z, b.r[2], ab));
      p.g.updateMatrixWorld(true);
      // top hand (left) at the top of the handle, bottom hand (right) just below it
      armIK(p, 'L', c.localToWorld(_w.set(0, -0.03, 0)).clone(), POLE_L);
      armIK(p, 'R', c.localToWorld(_w.set(0, -0.16, 0)).clone(), POLE_R);
    }
  }
  function setState(p, s) { if (p.state !== s) { p.state = s; p.t = 0; } }

  const striker = makePerson('batter');
  const nonStriker = makePerson('batter');
  const bowler = makePerson('bowler');
  const keeper = makePerson('keeper');
  const umpire = makePerson('umpire');
  const umpire2 = makePerson('umpire');

  // Fielding positions: [angle from straight (deg, + = off side), distance from striker, name]
  const FIELD = [
    [138, 9, 'Slip'], [95, 22, 'Point'], [55, 26, 'Cover'], [-20, 27, 'Mid-on'], [-62, 26, 'Midwicket'],
    [-100, 23, 'Square leg'], [-150, 52, 'Fine leg'], [35, 57, 'Long-off'], [-32, 57, 'Long-on']
  ];
  const fielders = FIELD.map(([ang, d, name]) => {
    const p = makePerson('fielder');
    const a = ang * Math.PI / 180;
    p.home = new THREE.Vector3(Math.sin(a) * d, 0, CONTACT_Z - Math.cos(a) * d);
    p.name = name;
    return p;
  });
  const people = [striker, nonStriker, bowler, keeper, umpire, umpire2].concat(fielders);
  function updatePeople(dt, time) { for (let i = 0; i < people.length; i++) updatePerson(people[i], dt, time); }
  // legacy helpers used by the game logic
  function animateRun(p, speed) { setState(p, p.kind === 'batter' ? 'runBat' : 'run'); p.speed = speed; }
  function standStill(p) { setState(p, p.kind === 'umpire' ? 'umpire' : (p.kind === 'keeper' ? 'keep' : 'stand')); }
  function setReady(p) { setState(p, p.kind === 'keeper' ? 'keep' : 'ready'); }

  // Ball
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.4, emissive: 0x330000 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), ballMat);
  ball.castShadow = true; scene.add(ball);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.01, 0.006, 4, 20), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  ball.add(seam);

  function setTeamColors(playerBats) {
    // The player's team is always blue
    kitMats.bat.color.setHex(playerBats ? BLUE : RED);
    kitMats.field.color.setHex(playerBats ? RED : BLUE);
  }

  // ---------------------------------------------------------- scene layout
  function faceDir(p, dx, dz) { p.g.rotation.y = Math.atan2(dx, dz); }
  function resetPositions() {
    striker.g.position.set(-0.42, 0, 8.3); striker.g.rotation.y = Math.PI / 2; // side-on, left shoulder to bowler
    setState(striker, 'bat'); striker.swingT = -1; striker.backlift = 0; striker.aimY = 0;
    nonStriker.g.position.set(-1.0, 0, -9.3); faceDir(nonStriker, 0, 1); setState(nonStriker, 'ns');
    bowler.g.position.set(1.0, 0, -24); faceDir(bowler, 0, 1); setState(bowler, 'stand');
    keeper.g.position.set(0.75, 0, 12.6); faceDir(keeper, 0, -1); setState(keeper, 'keep');
    umpire.g.position.set(-1.5, 0, -11.8); faceDir(umpire, 0, 1); setState(umpire, 'umpire');
    umpire2.g.position.set(-24, 0, 8.9); faceDir(umpire2, 1, 0); setState(umpire2, 'umpire');
    fielders.forEach((f) => { f.g.position.copy(f.home); faceDir(f, -f.home.x, CONTACT_Z - f.home.z); setState(f, 'ready'); });
    ball.position.set(0.9, 1.0, -23.8);
    resetWicket(strikerWicket); resetWicket(bowlerWicket);
  }

  // ------------------------------------------------------------- physics
  // Plan a delivery. Returns a recorded trajectory plus arrival time & whether it hits the stumps.
  function planDelivery(o) {
    const pos = new THREE.Vector3(o.relX, 2.15, RELEASE_Z);
    const t1 = (o.bounceZ - RELEASE_Z) / o.speed;
    const vy0 = (BALL_R - pos.y + 0.5 * G * t1 * t1) / t1;
    const vx0 = (o.lineX - pos.x - 0.5 * o.swingA * t1 * t1) / t1;
    const vel = new THREE.Vector3(vx0, vy0, o.speed);
    const pts = []; let bounced = false; let T = null, contact = null, hitsStumps = false, checked = false, tStumps = null;
    let swing = o.swingA;
    for (let i = 0; i < 4 / DT; i++) {
      pts.push(pos.x, pos.y, pos.z);
      const t = i * DT;
      if (T === null && pos.z >= CONTACT_Z) { T = t; contact = pos.clone(); }
      if (!checked && pos.z >= STUMP_Z) {
        checked = true; tStumps = t;
        hitsStumps = Math.abs(pos.x) < STUMP_HALF + BALL_R && pos.y < STUMP_H + BALL_R;
      }
      if (pos.z >= 12.4) break;
      vel.x += swing * DT; vel.y -= G * DT;
      pos.addScaledVector(vel, DT);
      if (pos.y <= BALL_R && vel.y < 0) {
        pos.y = BALL_R; vel.y = -vel.y * 0.55; vel.z *= 0.9;
        if (!bounced) { vel.x += o.spinDev; bounced = true; swing = 0; }
      }
    }
    if (tStumps === null) tStumps = T + 0.1;
    return { pts, n: pts.length / 3, T, contact, hitsStumps, tStumps, bounceZ: o.bounceZ, lineX: o.lineX, params: o };
  }

  // Simulate a hit ball and decide the outcome against the fielders.
  function planShot(start, angleDeg, speedH, vy, fieldersCanCatch) {
    const d = currentDiff();
    const a = angleDeg * Math.PI / 180;
    const pos = start.clone();
    const vel = new THREE.Vector3(Math.sin(a) * speedH, vy, -Math.cos(a) * speedH);
    const pts = [];
    const catchable = vy > 2.5 && fieldersCanCatch;
    let bounced = false;
    const agents = fielders.map((f) => ({ f, p: f.home.clone() }));
    agents.push({ f: bowler, p: new THREE.Vector3(0.5, 0, -6.5) });
    agents.push({ f: keeper, p: new THREE.Vector3(0.75, 0, 12.6), keeper: true });
    const triedCatch = new Set();
    let outcome = null; let dropped = null;
    for (let i = 0; i < 12 / DT; i++) {
      pts.push(pos.x, pos.y, pos.z);
      const t = i * DT;
      const horiz = Math.hypot(pos.x, pos.z);
      if (horiz >= BOUNDARY) { outcome = { type: bounced ? 'four' : 'six', runs: bounced ? 4 : 6, idx: i }; break; }
      const sp = Math.hypot(vel.x, vel.z);
      for (let k = 0; k < agents.length; k++) {
        const ag = agents[k];
        const react = ag.keeper ? 0.1 : (ag.f === bowler ? 0.45 : 0.3);
        const reach = d.fielderSpeed * Math.max(0, t - react) + (sp > 24 ? (ag.f === bowler ? 0.25 : 0.55) : 1.15);
        const dist = Math.hypot(pos.x - ag.p.x, pos.z - ag.p.z);
        if (dist > reach) continue;
        if (!bounced && catchable && pos.y < 2.6 && pos.y > 0.15) {
          if (triedCatch.has(k)) continue;
          triedCatch.add(k);
          // harder catches (diving, far away) are dropped more often
          const stretch = clamp(dist / Math.max(reach, 0.01), 0, 1);
          if (rng() < d.catchDrop + stretch * 0.15) { dropped = dropped || { k, t }; continue; }
          outcome = { type: 'caught', runs: 0, idx: i, agent: ag, at: pos.clone() }; break;
        }
        if ((bounced || !catchable) && pos.y < 1.0) {
          outcome = { type: 'fielded', idx: i, agent: ag, at: pos.clone() }; break;
        }
      }
      if (outcome) break;
      vel.y -= G * DT;
      pos.addScaledVector(vel, DT);
      if (pos.y <= BALL_R && vel.y < 0) {
        pos.y = BALL_R; bounced = true;
        if (vel.y < -1.5) { vel.y = -vel.y * 0.35; vel.x *= 0.72; vel.z *= 0.72; } else vel.y = 0;
      }
      if (pos.y <= BALL_R + 0.001 && Math.abs(vel.y) < 0.01) {     // rolling friction
        const s = Math.hypot(vel.x, vel.z), ns = Math.max(0, s - 4.5 * DT);
        if (s > 0) { vel.x *= ns / s; vel.z *= ns / s; }
        if (ns < 0.2) {
          // ball stopped: nearest fielder walks over to it
          let best = null, bd = 1e9;
          agents.forEach((ag) => { const dd = Math.hypot(pos.x - ag.p.x, pos.z - ag.p.z); if (dd < bd) { bd = dd; best = ag; } });
          outcome = { type: 'fielded', idx: i, agent: best, at: pos.clone(), extraT: bd / d.fielderSpeed };
          break;
        }
      }
    }
    if (!outcome) outcome = { type: 'fielded', idx: pts.length / 3 - 1, agent: agents[0], at: pos.clone() };
    if (outcome.type === 'fielded') {
      const tInt = outcome.idx * DT + 0.35 + (outcome.extraT || 0);
      const end = Math.abs(outcome.at.z - STUMP_Z) < Math.abs(outcome.at.z + STUMP_Z) ? STUMP_Z : -STUMP_Z;
      const throwD = Math.hypot(outcome.at.x, outcome.at.z - end);
      outcome.throwT = throwD / 27 + 0.3;
      outcome.throwTo = new THREE.Vector3(0, 0.8, end);
      outcome.runs = clamp(Math.floor((tInt + outcome.throwT - 0.9) / 3.0), 0, 3);
      outcome.tDone = tInt + outcome.throwT;
    } else {
      outcome.tDone = outcome.idx * DT;
    }
    outcome.dropped = dropped && (outcome.type !== 'caught');
    return { pts, n: pts.length / 3, outcome, agents };
  }

  // ------------------------------------------------------------ game state
  let match = null;
  let phase = 'menu';
  let phaseT = 0;
  let paused = false;
  let delivery = null, shot = null, swingAt = null, swingInfo = null;
  let bowlChoice = { type: 'fast', line: 0, len: 'good' };
  let meterPos = 0, meterDir = 1, accuracy = 1;
  let cpuPlan = null;
  let remoteSwing = null, noSwingSent = false, pendingBall = null, waitT = 0;
  const keys = {};
  let stickyAim = 0, stickyLoft = false;
  let swingAnimT = -1, cpuSwingAnimT = -1;
  let resultHold = 0;
  let camShake = 0;

  function currentDiff() { return DIFF[(match && match.diff) || settings.diff]; }

  function newMatch() {
    const d = currentDiff();
    const isPractice = settings.mode === 'practice';
    const overs = +settings.overs, wk = +settings.wkts;
    let target = null;
    if (!isPractice) {
      const wkFactor = wk <= 2 ? 0.75 : (wk <= 5 ? 0.92 : 1);
      target = Math.max(4, Math.round(overs * d.cpuRate * wkFactor * rand(0.85, 1.12)));
      if (settings.mode === 'bat') target += 1;
    }
    match = {
      diff: settings.diff, online: false,
      mode: settings.mode, playerBats: settings.mode !== 'bowl', practice: isPractice,
      runs: 0, wkts: 0, balls: 0, maxBalls: isPractice ? Infinity : overs * 6, maxW: isPractice ? Infinity : wk,
      target, thisOver: [], fours: 0, sixes: 0, dots: 0, perfect: 0, outs: 0, over: false
    };
    setTeamColors(match.playerBats);
    $('bigMsg').classList.remove('show');
    $('batControls').classList.toggle('hidden', !match.playerBats);
    $('bowlControls').classList.toggle('hidden', match.playerBats);
    updateHUD();
    startBall();
  }

  function startBall() {
    resetPositions();
    delivery = null; shot = null; swingAt = null; swingInfo = null; cpuPlan = null;
    swingAnimT = -1; cpuSwingAnimT = -1;
    $('timingRing').style.opacity = 0;
    remoteSwing = null; noSwingSent = false; waitT = 0;
    if (match.online && match.playerBats) {
      setPhase('wait');
      setHelp(`Waiting for <b>${esc(net.oppName)}</b> to bowl… Press <kbd>Space</kbd> / tap to swing when the ball arrives.`);
      if (pendingBall) { const pb = pendingBall; pendingBall = null; beginRemoteBall(pb); }
    } else if (match.playerBats) {
      setPhase('wait');
      setHelp('Get ready… Press <kbd>Space</kbd> / tap to swing. Hold <kbd>←</kbd>/<kbd>→</kbd> to aim, <kbd>↑</kbd> to loft.');
    } else {
      setPhase('aim');
      setHelp('Pick your ball, then press <kbd>Space</kbd> or 🎯 BOWL. Stop the needle in the green!');
      $('btnBowl').textContent = '🎯 BOWL';
    }
  }

  function setPhase(p) { phase = p; phaseT = 0; }
  function setHelp(html) {
    if (IS_MOBILE) html = html.replace(/Press <kbd>Space<\/kbd> \/ tap/g, 'Tap SWING or the screen')
      .replace(/Hold <kbd>←<\/kbd>\/<kbd>→<\/kbd> to aim, <kbd>↑<\/kbd> to loft\./g, 'Use the buttons to aim and loft.')
      .replace(/<kbd>Space<\/kbd> or /g, '').replace(/Press <kbd>Space<\/kbd> \/ /g, 'Press ').replace(/<kbd>Space<\/kbd> \/ /g, '');
    $('help').innerHTML = html;
  }

  let msgTimer = null;
  function bigMsg(text, sub, color) {
    const el = $('bigMsg');
    el.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
    el.style.color = color || '#fff';
    el.classList.add('show');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => el.classList.remove('show'), 1700);
  }

  function updateHUD() {
    if (!match) return;
    $('score').textContent = `${match.runs}/${match.wkts}`;
    const ov = `${Math.floor(match.balls / 6)}.${match.balls % 6}`;
    if (match.online) {
      const ovs = `${ov} / ${match.overs}`;
      $('overs').textContent = `${match.playerBats ? 'You' : net.oppName} batting · Overs ${ovs} · Wkts left ${match.maxW - match.wkts}`;
      const need = match.target - match.runs, left = match.maxBalls - match.balls;
      if (match.innings === 1) $('target').textContent = `1st innings · ${match.playerBats ? 'set a big total!' : 'bowl them out cheaply!'}`;
      else $('target').textContent = need > 0 ? `Target ${match.target} · ${match.playerBats ? 'You need' : net.oppName + ' needs'} ${need} off ${left}` : 'Target reached!';
    } else if (match.practice) {
      $('overs').textContent = `Practice · Balls ${match.balls} · 4s ${match.fours} · 6s ${match.sixes}`;
      $('target').textContent = match.balls ? `Strike rate ${(match.runs / match.balls * 100).toFixed(0)}` : 'Bat as long as you like!';
    } else {
      $('overs').textContent = `Overs ${ov} / ${settings.overs} · Wickets left ${match.maxW - match.wkts}`;
      const need = match.target - match.runs, left = match.maxBalls - match.balls;
      if (match.playerBats) $('target').textContent = need > 0 ? `Target ${match.target} · Need ${need} off ${left}` : `Target ${match.target} reached!`;
      else $('target').textContent = need > 0 ? `Defend ${match.target - 1} · CPU needs ${need} off ${left}` : 'CPU has reached the target';
    }
    const to = $('thisOver'); to.innerHTML = '';
    match.thisOver.forEach((b) => {
      const s = document.createElement('span'); s.textContent = b;
      if (b === '4') s.className = 'b4'; else if (b === '6') s.className = 'b6'; else if (b === 'W') s.className = 'bw';
      to.appendChild(s);
    });
  }

  function recordBall(runs, out, label) {
    match.ballNo = (match.ballNo || 0) + 1;
    if (match.balls % 6 === 0 && match.thisOver.length >= 6) match.thisOver = [];
    match.balls++;
    if (out) { match.wkts++; match.thisOver.push('W'); }
    else {
      match.runs += runs; match.thisOver.push(runs === 0 ? '•' : String(runs));
      if (runs === 4) match.fours++; if (runs === 6) match.sixes++; if (runs === 0) match.dots++;
    }
    updateHUD();
    const playerGood = match.playerBats ? (!out && runs >= 4) : out;
    const playerBad = match.playerBats ? out : runs >= 4;
    crowdReact(out ? 'out' : runs === 6 ? 'six' : runs === 4 ? 'four' : runs > 0 ? 'runs' : 'dot');
    if (playerBad && match.playerBats) sfx('groan', 0.5);
    void playerGood;
    if (match.balls % 6 === 0 && !match.practice) setTimeout(() => { if (match && !match.over) bigMsg('Over!', `${match.runs}/${match.wkts} after ${match.balls / 6}`, '#ffd76a'); }, 1800);
    checkEnd();
  }

  function checkEnd() {
    if (match.practice) return;
    const chased = match.target != null && match.runs >= match.target;
    if (chased || match.wkts >= match.maxW || match.balls >= match.maxBalls) match.over = true;
  }

  function finishMatch() {
    phase = 'menu';
    $('hud').classList.add('hidden');
    const m = match; let title, text;
    if (m.online) {
      const r = onlineResult(m);
      $('resTitle').textContent = r.title; $('resText').textContent = r.text; $('resStats').innerHTML = r.stats;
      $('btnAgain').textContent = net.isHost ? '🔁 Rematch' : '🔁 Ask for rematch';
      if (r.title.includes('You won')) crowdReact('win');
      $('result').classList.remove('hidden');
      return;
    }
    $('btnAgain').textContent = '🔁 Play again';
    if (m.practice) { title = 'Nets session over'; text = `You scored ${m.runs} runs from ${m.balls} balls.`; }
    else if (m.playerBats) {
      if (m.runs >= m.target) { title = '🏆 You won!'; text = `You chased ${m.target} with ${m.maxBalls - m.balls} balls and ${m.maxW - m.wkts} wickets to spare.`; }
      else if (m.runs === m.target - 1) { title = '🤝 It\'s a tie!'; text = 'Scores level. What a finish!'; }
      else { title = '😢 You lost'; text = `You made ${m.runs}/${m.wkts}, ${m.target - 1 - m.runs} runs short of a tie. Try again!`; }
    } else {
      if (m.runs >= m.target) { title = '😢 CPU won'; text = `The CPU chased ${m.target}. Try fuller balls on the stumps!`; }
      else if (m.runs === m.target - 1) { title = '🤝 It\'s a tie!'; text = 'Scores level. What a finish!'; }
      else { title = '🏆 You won!'; text = `You defended ${m.target - 1}! The CPU made ${m.runs}/${m.wkts}.`; }
    }
    $('resTitle').textContent = title; $('resText').textContent = text;
    $('resStats').innerHTML = `${m.playerBats ? 'Your' : 'CPU'} innings: <b>${m.runs}/${m.wkts}</b> in ${Math.floor(m.balls / 6)}.${m.balls % 6} overs` +
      ` · Fours ${m.fours} · Sixes ${m.sixes} · Dot balls ${m.dots}` + (m.playerBats ? ` · Perfect shots ${m.perfect}` : '');
    if (m.playerBats) {
      const key = 'sos_best_' + settings.diff;
      const best = +(localStorage.getItem(key) || 0);
      if (m.runs > best) { localStorage.setItem(key, m.runs); $('resStats').innerHTML += '<br>⭐ New best score!'; }
    }
    if (title.includes('won')) crowdReact('win');
    $('result').classList.remove('hidden');
    showBest();
  }

  // --------------------------------------------------------------- bowling
  function cpuDelivery() {
    const d = currentDiff();
    let lineX, bz, speed = d.ballSpeed * rand(0.92, 1.06), spinDev = 0, swingA = 0;
    const r = Math.random();
    if (r < d.stumpsChance) lineX = rand(-0.09, 0.09);
    else if (r < 0.8) lineX = rand(0.15, 0.45);
    else lineX = rand(-0.4, -0.15);
    const lr = Math.random();
    if (settings.diff === 'kids') bz = rand(3.5, 6.5);
    else if (lr < 0.55) bz = rand(4, 6.5);
    else if (lr < 0.75) bz = rand(0.5, 3);
    else if (lr < 0.95 || settings.diff !== 'hard') bz = rand(6.8, 8.0);
    else bz = rand(8.3, 8.7);
    if (Math.random() < d.spinChance) { speed *= 0.62; spinDev = (Math.random() < 0.5 ? -1 : 1) * d.spin; bz = Math.min(bz + 1.5, 7.5); }
    else swingA = (Math.random() < 0.5 ? -1 : 1) * d.swing * Math.random();
    // aim so that swing/spin still finishes around the intended line
    return planDelivery({ relX: 0.3, lineX: lineX - spinDev * 0.12, bounceZ: bz, speed, swingA, spinDev });
  }

  function playerDelivery() {
    const d = currentDiff();
    const c = bowlChoice;
    const err = 1 - accuracy;                 // 0 = perfect
    const lineX = ({ '-1': -0.3, '0': 0, '1': 0.3 })[c.line] + (Math.random() - 0.5) * err * 0.9;
    let bz = ({ yorker: 8.5, good: 5.2, short: 1.2 })[c.len] + (Math.random() - 0.5) * err * 5;
    const spin = c.type === 'spin';
    if (spin && c.len === 'short') bz = 3 + (Math.random() - 0.5) * err * 3;
    const speed = (spin ? 19 : Math.max(24, d.ballSpeed * 1.05)) * rand(0.96, 1.04);
    const spinDev = spin ? (Math.random() < 0.5 ? -1 : 1) * rand(0.4, 1.0) : 0;
    const swingA = spin ? 0 : (Math.random() - 0.5) * 1.6;
    const del = planDelivery({ relX: 0.3, lineX: lineX - spinDev * 0.12, bounceZ: Math.min(bz, 9.6), speed, swingA, spinDev });
    // How hard is this ball to score from? 0 = easy, 1 = unplayable
    let q;
    if (bz > 9.0) q = 0.25;                                       // full toss
    else if (bz > 7.9) q = c.len === 'yorker' ? 0.95 : 0.55;      // yorker
    else if (bz > 6.3) q = 0.5;                                   // half volley
    else if (bz > 3.6) q = 0.8;                                   // good length
    else if (bz > 2.0) q = 0.55;
    else q = 0.6;                                                 // bouncer
    const lineAbs = Math.abs(del.contact ? del.contact.x : lineX);
    q *= lineAbs < 0.15 ? 1 : (lineX > 0 ? 0.85 : 0.6);
    q *= 0.65 + 0.35 * accuracy;
    if (spin) q *= 0.95;
    del.quality = clamp(q, 0, 1);
    return del;
  }

  function planCpuSwing(del) {
    const d = currentDiff();
    const skill = d.cpuSkill;
    const sigma = d.missWin * (0.25 + 0.95 * del.quality) * (1.35 - skill);
    let delta = gauss() * sigma;
    const leave = !del.hitsStumps && Math.abs(del.contact.x) > 0.35 && Math.random() < 0.5;
    const need = match.target - match.runs, left = match.maxBalls - match.balls;
    const pressure = clamp((need / Math.max(1, left)) / 2, 0, 1);
    const loft = Math.random() < 0.15 + 0.5 * pressure * skill + (del.quality < 0.4 ? 0.3 : 0);
    let aim = 0;
    if (del.bounceZ < 3) aim = -1;                    // short: pull to leg side
    else if (del.contact.x > 0.2) aim = Math.random() < 0.6 ? 1 : 0;
    else if (del.contact.x < -0.1) aim = -1;
    else aim = pick([-1, 0, 0, 1]);
    return { delta, leave, loft, aim };
  }

  // ---------------------------------------------------------------- batting
  function getAim() {
    if (keys.ArrowLeft && !keys.ArrowRight) return -1;
    if (keys.ArrowRight && !keys.ArrowLeft) return 1;
    return stickyAim;
  }
  function getLoft() { return !!keys.ArrowUp || stickyLoft; }

  function tryPlayerSwing() {
    if (!match || !match.playerBats || swingAt !== null) return;
    if (phase !== 'delivery' && phase !== 'runup') return;
    if (phase === 'runup') { // swung way before the ball was bowled
      swingAt = -1; swingAnimT = 0; swingInfo = { miss: true, early: true };
      if (match.online && !noSwingSent) { noSwingSent = true; netSend({ t: 'swing', miss: true, swingAt: -1, info: swingInfo, n: match.ballNo }); }
      return;
    }
    swingAt = phaseT; swingAnimT = 0;
    const d = currentDiff();
    const delta = phaseT - delivery.T;
    swingInfo = resolveSwing(delta, getAim(), getLoft(), d, true);
    if (match.online && !noSwingSent) {
      noSwingSent = true;
      if (swingInfo.miss) netSend({ t: 'swing', miss: true, swingAt, info: swingInfo, n: match.ballNo });
      else { swingInfo.seed = Math.floor(Math.random() * 2 ** 31); netSend({ t: 'swing', swingAt, info: swingInfo, seed: swingInfo.seed, n: match.ballNo }); }
    }
  }

  function resolveSwing(delta, aim, loft, d, isPlayer) {
    // you cannot hit a ball that has already gone past the stumps, so the late window is limited
    const win = delta < 0 ? d.missWin : Math.max(d.perfectWin + 0.01, Math.min(d.missWin, delivery.tStumps - delivery.T - 0.008));
    if (Math.abs(delta) > win) return { miss: true, early: delta < 0, delta };
    const perfect = Math.abs(delta) <= d.perfectWin;
    const q = perfect ? 1 : 1 - (Math.abs(delta) - d.perfectWin) / (win - d.perfectWin) * 0.85;
    const edgeChance = d.edge * (isPlayer ? 1 : 0.8);
    if (q < 0.35 && Math.random() < edgeChance * 2.5) return { edge: true, delta, q };
    // timing decides the natural direction: early -> leg side, late -> off side
    let angle = clamp(delta / win, -1, 1) * 50 + aim * 55 + rand(-9, 9);
    if (delivery && delivery.contact) angle += delivery.contact.x * 30;
    let speedH, vy;
    if (loft) { speedH = 14 + 16 * q; vy = 7 + 11 * q; }
    else if (q < 0.35) { speedH = 8 + 14 * q; vy = Math.random() < 0.5 ? rand(3, 6) : rand(0.5, 1.5); }
    else { speedH = 13 + 24 * q; vy = rand(0.4, 1.6); }
    if (settings.diff === 'kids' && isPlayer) speedH *= 1.08;
    return { hit: true, angle, speedH, vy, q, perfect, delta };
  }

  function launchShot(info, seed) {
    rng = seed != null ? seeded(seed) : Math.random;
    const start = ball.position.clone();
    start.y = Math.max(start.y, 0.35);
    if (info.edge) {
      // thin edge flies to the keeper or slip
      const toSlip = rng() < 0.5;
      const target = toSlip ? fielders[0].home.clone().setY(0.9) : new THREE.Vector3(0.75, 0.9, 12.6);
      const dist = start.distanceTo(target); const tt = dist / 22;
      const pts = [];
      const caught = rng() > currentDiff().catchDrop * 0.6;
      const agent = toSlip ? { f: fielders[0], p: fielders[0].home.clone() } : { f: keeper, p: keeper.g.position.clone(), keeper: true };
      for (let t = 0; t <= tt; t += DT) {
        const p = start.clone().lerp(target, t / tt); p.y += Math.sin(Math.PI * t / tt) * 0.4; pts.push(p.x, p.y, p.z);
      }
      shot = { pts, n: pts.length / 3, outcome: caught ? { type: 'caught', runs: 0, idx: pts.length / 3 - 1, agent, at: target, edge: true, tDone: tt }
        : { type: 'fielded', runs: 0, idx: pts.length / 3 - 1, agent, at: target, edge: true, dropped: true, tDone: tt + 0.6, throwT: 0.6, throwTo: new THREE.Vector3(0, 0.8, -STUMP_Z) },
        agents: [] };
    } else {
      shot = planShot(start, info.angle, info.speedH, info.vy, true);
    }
    rng = Math.random;
    sfx('bat', info.edge ? 0.5 : 0.6 + 0.6 * (info.q || 0));
    camShake = info.perfect ? 0.25 : 0;
    setPhase('shot');
  }

  function shotResultText(o, info) {
    if (o.type === 'six') return ['SIX!', info && info.perfect ? 'Perfect timing!' : 'Out of the park!', '#d58cff'];
    if (o.type === 'four') return ['FOUR!', info && info.perfect ? 'Perfect timing!' : 'Raced to the rope', '#6fc3ff'];
    if (o.type === 'caught') return ['OUT!', o.edge ? 'Edged and caught behind' : `Caught at ${o.agent.f.name || (o.agent.keeper ? 'keeper' : 'bowler')}`, '#ff6b6b'];
    const r = o.runs;
    const sub = o.dropped ? 'Dropped catch!' : (r === 0 ? 'Good fielding' : (r === 3 ? 'Great running!' : ''));
    return [r === 0 ? 'Dot ball' : `${r} run${r > 1 ? 's' : ''}`, sub, '#fff'];
  }

  // ------------------------------------------------------------- update loop
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const desiredPos = new THREE.Vector3(), desiredLook = new THREE.Vector3();
  function defaultCamera(instant) {
    if (!match || match.playerBats) { desiredPos.set(0.45, 3.2, 16.3); desiredLook.set(0, 0.7, -2.5); }
    else { desiredPos.set(-0.3, 4.4, -18.5); desiredLook.set(0, 0.3, 6); }
    if (instant) { camPos.copy(desiredPos); camLook.copy(desiredLook); }
  }

  function setBallFrom(pts, idx) {
    idx = clamp(idx, 0, pts.length / 3 - 1);
    ball.position.set(pts[idx * 3], pts[idx * 3 + 1], pts[idx * 3 + 2]);
  }

  function update(dt, time) {
    updateWicket(strikerWicket, dt);
    updateCrowd(time, dt);
    if (!match || phase === 'menu') { menuCamera(time); updatePeople(dt, time); return; }
    phaseT += dt;
    const d = currentDiff();
    defaultCamera(false);

    // bowling meter
    if (phase === 'meter') {
      meterPos += meterDir * dt * d.meterSpeed;
      if (meterPos > 1) { meterPos = 1; meterDir = -1; } if (meterPos < 0) { meterPos = 0; meterDir = 1; }
      $('meterNeedle').style.left = `calc(${meterPos * 100}% - 2px)`;
    }

    if (phase === 'wait' && match.online && !match.playerBats && phaseT > 0.2) {
      delivery = playerDelivery();
      netSend({ t: 'ball', p: delivery.params, n: match.ballNo });
      setPhase('runup');
    } else if (phase === 'wait' && !match.online && phaseT > (match.playerBats ? 0.9 : 0.2)) {
      setPhase('runup');
      delivery = match.playerBats ? cpuDelivery() : playerDelivery();
      if (!match.playerBats) cpuPlan = planCpuSwing(delivery);
    }

    if (phase === 'runup') {
      const RUN = 1.35;
      const k = clamp(phaseT / RUN, 0, 1);
      bowler.g.position.set(lerp(1.0, 0.35, k), 0, lerp(-24, -9.4, k));
      setState(bowler, 'bowl'); bowler.k = k;
      // the ball sits in the bowler's right hand
      bowler.g.updateMatrixWorld(true);
      bowler.j.handR.getWorldPosition(ball.position);
      // batter picks the bat up as the bowler gathers
      striker.backlift = clamp((k - 0.6) / 0.4, 0, 1);
      if (k >= 1) { setPhase('delivery'); }
    }

    if (phase === 'delivery') {
      const idx = Math.floor(phaseT / DT);
      // bowler follow-through
      if (phaseT < 0.8) { bowler.g.position.z = lerp(-9.4, -6.8, phaseT / 0.8); setState(bowler, 'follow'); }
      else setState(bowler, 'ready');

      // online: the batter tells us what happened; hold the ball at the bat until we know
      if (match.online && !match.playerBats && swingAt === null) {
        if (remoteSwing) {
          const rs = remoteSwing; remoteSwing = null;
          if (rs.miss) { swingInfo = rs.info || { miss: true }; if (rs.swingAt != null) { swingAt = rs.swingAt; swingAnimT = 0; } else swingAt = -2; }
          else { swingAt = rs.swingAt; swingAnimT = 0; swingInfo = rs.info; swingInfo.seed = rs.seed; }
        } else if (phaseT >= delivery.T - 0.01) {
          phaseT = delivery.T - 0.01; waitT += dt;
          if (waitT > 6) { swingAt = -2; swingInfo = { miss: true }; }
        }
      }
      if (match.online && match.playerBats && swingAt === null && !noSwingSent && phaseT > delivery.T + d.missWin + 0.02) {
        noSwingSent = true; netSend({ t: 'swing', miss: true, swingAt: null, n: match.ballNo });
      }
      // CPU batter decides
      if (!match.online && !match.playerBats && swingAt === null && cpuPlan && !cpuPlan.leave && phaseT >= delivery.T + cpuPlan.delta - 0.001) {
        swingAt = phaseT; swingAnimT = 0;
        swingInfo = resolveSwing(cpuPlan.delta, cpuPlan.aim, cpuPlan.loft, d, false);
      }

      // timing assist ring (Kids/Easy)
      if (match.playerBats && d.assist && swingAt === null) {
        const ring = $('timingRing');
        const rem = delivery.T - phaseT;
        const p = new THREE.Vector3(0, 0.7, CONTACT_Z).project(camera);
        ring.style.left = ((p.x + 1) / 2 * window.innerWidth) + 'px';
        ring.style.top = ((1 - p.y) / 2 * window.innerHeight) + 'px';
        const s = 1 + 3 * clamp(rem / 0.9, 0, 1);
        ring.style.transform = `translate(-50%,-50%) scale(${s})`;
        ring.style.opacity = rem > -d.missWin ? 0.9 : 0;
        ring.style.borderColor = Math.abs(rem) <= d.perfectWin * 1.2 ? '#33ff66' : (Math.abs(rem) <= d.missWin ? '#ffd23f' : '#ff5252');
      } else $('timingRing').style.opacity = 0;

      // Hit happens at contact time (or immediately if swung late)
      if (swingInfo && (swingInfo.hit || swingInfo.edge) && phaseT >= Math.max(swingAt, delivery.T)) {
        setBallFrom(delivery.pts, Math.floor(Math.max(swingAt, delivery.T) / DT));
        $('timingRing').style.opacity = 0;
        if (match.playerBats && swingInfo.perfect) match.perfect++;
        launchShot(swingInfo, swingInfo.seed);
      } else {
        setBallFrom(delivery.pts, idx);
        if (idx >= delivery.n - 1 || (delivery.hitsStumps && ball.position.z >= STUMP_Z - 0.05)) {
          // ball went past the bat
          if (swingAt === -2) swingAt = null;
          if (delivery.hitsStumps) {
            knockWicket(strikerWicket, ball.position.x * 3);
            sfx('wood');
            bigMsg('BOWLED!', swingAt === null ? (match.playerBats ? 'You left a straight one!' : 'Left a straight one!') : 'Missed it!', '#ff6b6b');
            recordBall(0, true);
            reactions('out');
          } else {
            const txt = swingAt === null ? (Math.abs(delivery.contact.x) > 0.3 ? 'Well left' : 'Dot ball') : (swingInfo && swingInfo.early ? 'Too early!' : 'Too late!');
            bigMsg('Dot ball', txt, '#fff');
            recordBall(0, false);
          }
          resultHold = 1.8; setPhase('result');
        }
      }
    }

    if (phase === 'shot') {
      const o = shot.outcome;
      const idx = Math.floor(phaseT / DT);
      if (idx <= o.idx) {
        setBallFrom(shot.pts, idx);
      } else if (o.type === 'fielded') {
        const tAfter = phaseT - o.idx * DT;
        const hold = 0.35 + (o.extraT || 0);
        const ag = o.agent.f;
        if (tAfter < hold) { ball.position.copy(ag.g.position).setY(1.0); }
        else if (tAfter < hold + o.throwT) {
          const k = (tAfter - hold) / o.throwT;
          const from = ag.g.position.clone().setY(1.6);
          ball.position.lerpVectors(from, o.throwTo, k); ball.position.y += Math.sin(Math.PI * k) * Math.min(6, from.distanceTo(o.throwTo) * 0.12);
        } else ball.position.copy(o.throwTo);
      } else if (o.type === 'caught') {
        ball.position.copy(o.agent.f.g.position).setY(1.4);
      }
      // fielders chase the ball
      const target = o.at || ball.position;
      const tNow = phaseT;
      shot.agents && shot.agents.forEach((ag) => {
        if (ag.keeper) return;
        const isMain = o.agent && ag.f === o.agent.f;
        let goal;
        if (isMain) goal = o.at.clone();
        else if (o.type === 'four' || o.type === 'six') goal = null;
        else goal = null;
        if (goal) {
          const dir = new THREE.Vector3(goal.x - ag.f.g.position.x, 0, goal.z - ag.f.g.position.z);
          const dist = dir.length();
          if (tNow > 0.3 && dist > 0.6) {
            const step = Math.min(dist - 0.5, d.fielderSpeed * dt);
            dir.normalize(); ag.f.g.position.addScaledVector(dir, step);
            faceDir(ag.f, dir.x, dir.z); animateRun(ag.f, d.fielderSpeed, dt);
          } else if (o.type === 'caught') {
            setState(ag.f, idx >= o.idx ? 'celebrate' : 'catch');
          } else if (o.type === 'fielded') {
            const hold = 0.35 + (o.extraT || 0), tAfter = phaseT - o.idx * DT;
            if (tAfter > hold - 0.15) { setState(ag.f, 'throw'); faceDir(ag.f, o.throwTo.x - ag.f.g.position.x, o.throwTo.z - ag.f.g.position.z); }
            else setState(ag.f, 'ready');
          }
        }
      });
      // nearest fielders jog after boundaries
      if (o.type === 'four' || o.type === 'six') {
        const bp = ball.position;
        fielders.forEach((f) => {
          const dx = bp.x - f.g.position.x, dz = bp.z - f.g.position.z, dist = Math.hypot(dx, dz);
          if (dist < 30 && phaseT > 0.4 && Math.hypot(f.g.position.x, f.g.position.z) < BOUNDARY - 1) {
            f.g.position.x += dx / dist * d.fielderSpeed * dt; f.g.position.z += dz / dist * d.fielderSpeed * dt;
            faceDir(f, dx, dz); animateRun(f, d.fielderSpeed, dt);
          } else if (f.state === 'run') setState(f, 'ready');
        });
      }
      // batters run
      const runs = o.type === 'fielded' ? o.runs : (o.type === 'caught' ? 0 : 1);
      if (o.type === 'fielded' || ((o.type === 'four' || o.type === 'six') && phaseT < 2.6)) runBatters(phaseT, o.type === 'fielded' ? runs : 1);

      // camera follows the ball
      const bp = ball.position;
      const horiz = Math.hypot(bp.x, bp.z - CONTACT_Z);
      if (horiz > 6) {
        const dir = new THREE.Vector3(bp.x, 0, bp.z - CONTACT_Z).normalize();
        desiredPos.set(dir.x * horiz * 0.35 - dir.x * 10, 9 + horiz * 0.28, CONTACT_Z + dir.z * horiz * 0.35 - dir.z * 10);
        desiredLook.copy(bp);
      }
      const doneT = o.tDone + 0.2;
      if (phaseT >= doneT) {
        const [t1, t2, col] = shotResultText(o, swingInfo);
        bigMsg(t1, t2, col);
        recordBall(o.type === 'caught' ? 0 : o.runs, o.type === 'caught');
        reactions(o.type === 'caught' ? 'out' : o.type, o);
        resultHold = o.type === 'fielded' ? 1.6 : 2.2;
        setPhase('result');
      }
    }

    if (phase === 'result') {
      if (shot) {
        const bp = ball.position, horiz = Math.hypot(bp.x, bp.z - CONTACT_Z);
        if (horiz > 6) {
          const dir = new THREE.Vector3(bp.x, 0, bp.z - CONTACT_Z).normalize();
          desiredPos.set(dir.x * horiz * 0.35 - dir.x * 10, 9 + horiz * 0.28, CONTACT_Z + dir.z * horiz * 0.35 - dir.z * 10);
          desiredLook.copy(bp);
        }
      }
      if (phaseT > resultHold) {
        if (match.over && match.online && match.innings === 1) { inningsBreak(); return; }
        if (match.over) { finishMatch(); return; }
        startBall();
      }
    }

    // bat swing animation (both player and CPU)
    if (swingAnimT >= 0 && striker.state === 'bat') {
      swingAnimT += dt;
      striker.swingT = swingAnimT;
      striker.aimY = swingInfo && swingInfo.hit ? -clamp(swingInfo.angle / 110, -0.9, 0.9) : 0;
    }
    updatePeople(dt, time);

    // keeper tracks the ball line
    if (phase === 'delivery') keeper.g.position.x = lerp(keeper.g.position.x, clamp(ball.position.x + 0.4, -1.2, 1.6), 0.1);
  }

  function runBatters(t, runs) {
    if (runs <= 0) return;
    const per = 2.7, total = per * runs;
    const tt = clamp(t - 0.25, 0, total);
    const leg = Math.min(runs - 1, Math.floor(tt / per));
    const k = (tt - leg * per) / per;
    const dirS = leg % 2 === 0 ? 1 : -1;
    const zS = dirS > 0 ? lerp(9.2, -9.2, k) : lerp(-9.2, 9.2, k);
    striker.g.position.set(-0.9, 0, zS); striker.g.rotation.y = dirS > 0 ? Math.PI : 0;
    nonStriker.g.position.set(-1.4, 0, -zS); nonStriker.g.rotation.y = dirS > 0 ? 0 : Math.PI;
    if (tt < total) { animateRun(striker, 6); animateRun(nonStriker, 6); }
    else { setState(striker, 'ns'); setState(nonStriker, 'ns'); }
    swingAnimT = -1;
  }

  // umpire signals and player celebrations after each ball
  function reactions(type, o) {
    const fieldingTeamCheers = type === 'out';
    if (type === 'four') setState(umpire, 'sig4');
    else if (type === 'six') { setState(umpire, 'sig6'); setState(striker, 'raiseBat'); striker.g.rotation.y = Math.PI / 2; }
    else if (type === 'out') {
      setState(umpire, 'sigOut');
      [bowler, keeper].concat(fielders).forEach((f, i) => { if (i < 4 || Math.random() < 0.5) setState(f, 'celebrate'); });
    }
    void fieldingTeamCheers;
  }

  // ================================================================ online
  // Two players connect peer-to-peer (WebRTC through PeerJS). The host creates a room and gets a short code;
  // the friend types the code to join. The bowler sends each delivery, the batter sends each swing, and both
  // screens work out the same result.
  const net = { peer: null, conn: null, isHost: false, code: null, connected: false, myName: 'Player', oppName: 'Friend' };
  const ROOM_PREFIX = 'superoverstars-room-';
  function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
  function netSend(msg) { if (net.conn && net.conn.open) net.conn.send(msg); }
  function peerOptions() {
    const ph = new URLSearchParams(location.search).get('peerhost');      // for local testing only
    if (ph) { const [host, port] = ph.split(':'); return { host, port: +port, path: '/', secure: false }; }
    return { debug: 0 };
  }
  function onlineStatus(html) { $('onStatus').innerHTML = html; }
  function makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += A[Math.floor(Math.random() * A.length)]; return c; }
  function readName() { net.myName = ($('onName').value || '').trim().slice(0, 14) || 'Player'; localStorage.setItem('sos_name', net.myName); }

  function netClose() {
    try { if (net.conn) net.conn.close(); } catch (e) { /* ignore */ }
    try { if (net.peer) net.peer.destroy(); } catch (e) { /* ignore */ }
    net.peer = null; net.conn = null; net.connected = false; net.code = null;
  }

  function createRoom() {
    if (typeof Peer === 'undefined') { onlineStatus('⚠️ Online play needs the internet. Check your connection and reload.'); return; }
    readName(); netClose();
    net.isHost = true; net.code = makeCode();
    onlineStatus('Creating room…');
    const peer = net.peer = new Peer(ROOM_PREFIX + net.code, peerOptions());
    peer.on('open', () => {
      $('onCodeBox').classList.remove('hidden');
      $('onCode').textContent = net.code;
      onlineStatus('Room ready! Send the code to your friend. Waiting for them to join…');
    });
    peer.on('connection', (conn) => {
      if (net.conn && net.conn.open) { conn.on('open', () => { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); }); return; }
      wireConn(conn);
    });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') { createRoom(); return; }
      onlineStatus('⚠️ ' + esc(niceError(err)));
    });
  }

  function joinRoom(codeIn) {
    if (typeof Peer === 'undefined') { onlineStatus('⚠️ Online play needs the internet. Check your connection and reload.'); return; }
    const code = (codeIn || $('onJoinCode').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { onlineStatus('Type the room code your friend sent you.'); return; }
    readName(); netClose();
    net.isHost = false; net.code = code;
    onlineStatus('Connecting to room <b>' + esc(code) + '</b>…');
    const peer = net.peer = new Peer(undefined, peerOptions());
    peer.on('open', () => { wireConn(peer.connect(ROOM_PREFIX + code, { reliable: true })); });
    peer.on('error', (err) => {
      onlineStatus('⚠️ ' + esc(err.type === 'peer-unavailable' ? 'No room with that code. Check the code and try again.' : niceError(err)));
    });
  }
  function niceError(err) {
    if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') return 'Could not reach the online server. Check your internet.';
    if (err.type === 'browser-incompatible') return 'This browser does not support online play. Try Chrome, Edge, Safari or Firefox.';
    return 'Connection problem (' + err.type + '). Try again.';
  }

  function wireConn(conn) {
    net.conn = conn;
    conn.on('open', () => {
      net.connected = true;
      netSend({ t: 'hello', name: net.myName });
    });
    conn.on('data', handleMsg);
    conn.on('close', () => {
      const wasPlaying = match && match.online && phase !== 'menu';
      net.connected = false; net.conn = null;
      if (wasPlaying) { bigMsg('Friend left', 'The online match has ended', '#ffd76a'); setTimeout(() => { if (match && match.online) toMenu(); }, 2500); }
      onlineStatus(net.isHost ? 'Your friend left. Waiting for someone to join with code <b>' + esc(net.code || '') + '</b>…' : 'Disconnected.');
      $('onStart').classList.add('hidden');
    });
  }

  function handleMsg(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'hello':
        net.oppName = String(m.name || 'Friend').slice(0, 14);
        if (net.isHost) {
          onlineStatus(`🎉 <b>${esc(net.oppName)}</b> joined! Press <b>Start match</b>. (It uses the difficulty, overs and wickets picked in the main menu.)`);
          $('onStart').classList.remove('hidden');
        } else onlineStatus(`Connected to <b>${esc(net.oppName)}</b>'s room. Waiting for them to start the match…`);
        break;
      case 'full': onlineStatus('That room already has two players.'); break;
      case 'start': startOnlineMatch(m.cfg); break;
      case 'rematch': if (net.isHost) hostStartMatch(); break;
      case 'ball':
        if (!match || !match.online) return;
        if (match.playerBats && phase === 'wait' && m.n === match.ballNo) beginRemoteBall(m.p);
        else pendingBall = m.p;
        break;
      case 'swing':
        if (!match || !match.online || match.playerBats) return;
        if (m.n === match.ballNo) remoteSwing = m;
        break;
      default: break;
    }
  }

  function beginRemoteBall(params) {
    delivery = planDelivery(params);
    setPhase('runup');
    setHelp('Press <kbd>Space</kbd> / tap to swing. Hold <kbd>←</kbd>/<kbd>→</kbd> to aim, <kbd>↑</kbd> to loft.');
  }

  function hostStartMatch() {
    if (!net.connected) return;
    const cfg = { diff: settings.diff, ground: settings.ground, overs: +settings.overs, wkts: +settings.wkts, hostBats: Math.random() < 0.5,
      hostName: net.myName, guestName: net.oppName };
    netSend({ t: 'start', cfg });
    startOnlineMatch(cfg);
  }

  function startOnlineMatch(cfg) {
    audio(); ambience(0.05);
    if (cfg.ground) applyGround(cfg.ground);
    ['menu', 'online', 'result', 'pause'].forEach((id) => $(id).classList.add('hidden'));
    $('hud').classList.remove('hidden');
    paused = false;
    const iBat = net.isHost ? cfg.hostBats : !cfg.hostBats;
    match = {
      diff: cfg.diff, online: true, overs: cfg.overs, innings: 1, first: null,
      playerBats: iBat, practice: false, mode: 'online',
      runs: 0, wkts: 0, balls: 0, ballNo: 0, maxBalls: cfg.overs * 6, maxW: cfg.wkts,
      target: null, thisOver: [], fours: 0, sixes: 0, dots: 0, perfect: 0, outs: 0, over: false
    };
    pendingBall = null;
    setTeamColors(match.playerBats);
    $('batControls').classList.toggle('hidden', !match.playerBats);
    $('bowlControls').classList.toggle('hidden', match.playerBats);
    updateHUD();
    const tossWinner = cfg.hostBats ? cfg.hostName : cfg.guestName;
    bigMsg('Toss', `${esc(tossWinner)} will bat first`, '#ffd76a');
    defaultCamera(true);
    startBall();
  }

  function inningsBreak() {
    match.first = { runs: match.runs, wkts: match.wkts, balls: match.balls, fours: match.fours, sixes: match.sixes, batter: match.playerBats ? 'me' : 'opp' };
    match.innings = 2;
    match.target = match.runs + 1;
    match.playerBats = !match.playerBats;
    Object.assign(match, { runs: 0, wkts: 0, balls: 0, thisOver: [], fours: 0, sixes: 0, dots: 0, over: false });
    setTeamColors(match.playerBats);
    $('batControls').classList.toggle('hidden', !match.playerBats);
    $('bowlControls').classList.toggle('hidden', match.playerBats);
    updateHUD();
    bigMsg('Innings break', match.playerBats ? `You need ${match.target} to win` : `${esc(net.oppName)} needs ${match.target} to win`, '#ffd76a');
    defaultCamera(true);
    startBall();
  }

  function onlineResult(m) {
    const meRuns = m.playerBats ? m.runs : m.first.runs, oppRuns = m.playerBats ? m.first.runs : m.runs;
    let title, text;
    if (meRuns > oppRuns) { title = '🏆 You won!'; text = `You beat ${net.oppName}: ${meRuns} to ${oppRuns}.`; }
    else if (meRuns < oppRuns) { title = `😢 ${net.oppName} won`; text = `${net.oppName} scored ${oppRuns}, you scored ${meRuns}. Ask for a rematch!`; }
    else { title = '🤝 It\'s a tie!'; text = `Both of you scored ${meRuns}. What a finish!`; }
    const myInn = m.playerBats ? m : m.first, oppInn = m.playerBats ? m.first : m;
    return { title, text, stats: `You: <b>${myInn.runs}/${myInn.wkts}</b> · ${esc(net.oppName)}: <b>${oppInn.runs}/${oppInn.wkts}</b> · ${m.overs} over${m.overs > 1 ? 's' : ''} each` };
  }

  function openOnline() {
    $('menu').classList.add('hidden'); $('online').classList.remove('hidden');
    $('onName').value = localStorage.getItem('sos_name') || '';
    const code = new URLSearchParams(location.search).get('room');
    if (code) $('onJoinCode').value = code.toUpperCase();
    if (!net.peer) { onlineStatus(''); $('onCodeBox').classList.add('hidden'); $('onStart').classList.add('hidden'); }
  }
  function inviteText() {
    const link = /^https?:/.test(location.protocol) ? `${location.origin}${location.pathname}?room=${net.code}` : '';
    return `Play cricket with me in Super Over Stars! Room code: ${net.code}${link ? '\n' + link : ''}`;
  }

  let menuAngle = 0;
  function menuCamera(time) {
    menuAngle = time * 0.06;
    desiredPos.set(Math.sin(menuAngle) * 38, 16, Math.cos(menuAngle) * 38);
    desiredLook.set(0, 0, 0);
  }

  // --------------------------------------------------------------- render
  let last = performance.now();
  let simTime = 0;
  const TEST = /[?&]test\b/.test(location.search);
  function frame(now, fixedDt) {
    const dt = fixedDt || Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) { simTime += dt; update(dt, simTime); }
    if (window.__camOverride) { desiredPos.copy(window.__camOverride[0]); desiredLook.copy(window.__camOverride[1]); camPos.copy(desiredPos); camLook.copy(desiredLook); }
    camPos.lerp(desiredPos, 1 - Math.pow(0.02, dt));
    camLook.lerp(desiredLook, 1 - Math.pow(0.002, dt));
    camera.position.copy(camPos);
    if (camShake > 0) { camShake -= dt; camera.position.x += (Math.random() - 0.5) * camShake * 0.4; camera.position.y += (Math.random() - 0.5) * camShake * 0.4; }
    camera.lookAt(camLook);
    ball.rotation.x += dt * 20;
    if (!TEST || !fixedDt || fixedDt.render) renderer.render(scene, camera);
    if (!TEST) requestAnimationFrame(frame);
  }

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.fov = w < h ? 72 : 50;                 // portrait phones see more of the field
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    document.body.classList.toggle('portrait', w < h);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 300));
  onResize();
  // stop iOS pinch / double-tap zoom while playing
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // ------------------------------------------------------------- UI wiring
  function showBest() {
    const parts = Object.keys(DIFF).map((k) => { const b = localStorage.getItem('sos_best_' + k); return b ? `${DIFF[k].label}: ${b}` : null; }).filter(Boolean);
    $('bestScore').textContent = parts.length ? 'Best batting scores · ' + parts.join(' · ') : '';
  }
  function syncMenu() {
    document.querySelectorAll('#menu .opts').forEach((grp) => {
      const key = grp.dataset.opt;
      grp.querySelectorAll('button').forEach((b) => b.classList.toggle('active', String(settings[key]) === b.dataset.v));
    });
    $('diffInfo').textContent = DIFF[settings.diff].info;
    $('groundInfo').textContent = (GROUNDS[settings.ground] || GROUNDS.london).info;
    applyGround(settings.ground);
  }
  document.querySelectorAll('#menu .opts').forEach((grp) => {
    grp.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      settings[grp.dataset.opt] = b.dataset.v;
      if (grp.dataset.opt === 'sound' && ambGain && actx) ambGain.gain.setTargetAtTime(b.dataset.v === 'on' ? 0.015 : 0, actx.currentTime, 0.1);
      localStorage.setItem('sos_settings', JSON.stringify(settings));
      syncMenu(); sfx('tick');
    });
  });

  function openRules() { $('rules').classList.remove('hidden'); if (match && phase !== 'menu') paused = true; }
  function closeRules() { $('rules').classList.add('hidden'); if (match && phase !== 'menu' && $('pause').classList.contains('hidden')) paused = false; }
  $('btnRules').onclick = openRules; $('btnRulesHud').onclick = openRules; $('btnCloseRules').onclick = closeRules;
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tabBody').forEach((t) => t.classList.toggle('hidden', t.id !== 'tab-' + b.dataset.tab));
  }));

  function play() {
    audio(); ambience(0.05); applyGround(settings.ground);
    $('menu').classList.add('hidden'); $('result').classList.add('hidden');
    $('hud').classList.remove('hidden');
    paused = false;
    newMatch();
    defaultCamera(true);
  }
  function toMenu() {
    if (ambGain) ambience(0.015);
    phase = 'menu'; match = null; paused = false;
    ['hud', 'pause', 'result', 'online'].forEach((id) => $(id).classList.add('hidden'));
    $('menu').classList.remove('hidden');
    resetPositions(); showBest();
  }
  function togglePause() {
    if (!match || phase === 'menu') return;
    if (match.online) { $('pause').classList.toggle('hidden'); return; }   // online games keep running
    paused = !paused; $('pause').classList.toggle('hidden', !paused);
  }
  $('btnPlay').onclick = play; $('btnMenu').onclick = () => { netClose(); toMenu(); };
  $('btnAgain').onclick = () => {
    if (match && match.online) { if (net.isHost) hostStartMatch(); else { netSend({ t: 'rematch' }); $('resText').textContent = 'Asked your friend for a rematch…'; } return; }
    play();
  };
  $('btnQuit').onclick = () => { netClose(); toMenu(); };
  $('btnOnline').onclick = openOnline;
  $('onBack').onclick = () => { $('online').classList.add('hidden'); $('menu').classList.remove('hidden'); };
  $('onCreate').onclick = createRoom;
  $('onJoin').onclick = () => joinRoom();
  $('onStart').onclick = () => { $('online').classList.add('hidden'); hostStartMatch(); };
  $('onCopy').onclick = () => {
    const t = inviteText();
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => { $('onCopy').textContent = '✔ Copied!'; setTimeout(() => { $('onCopy').textContent = '📋 Copy invite'; }, 1500); }, () => window.prompt('Copy this invite:', t));
    else window.prompt('Copy this invite:', t);
  };
  if (new URLSearchParams(location.search).get('room')) setTimeout(openOnline, 50); $('btnPause').onclick = togglePause;
  $('btnResume').onclick = togglePause;

  // batting buttons
  document.querySelectorAll('.aimBtn').forEach((b) => b.addEventListener('click', () => {
    stickyAim = +b.dataset.aim; document.querySelectorAll('.aimBtn').forEach((x) => x.classList.toggle('active', x === b));
  }));
  $('btnLoft').onclick = () => { stickyLoft = !stickyLoft; $('btnLoft').classList.toggle('on', stickyLoft); $('btnLoft').textContent = `☁ Loft: ${stickyLoft ? 'ON' : 'OFF'}`; };
  $('btnSwing').addEventListener('pointerdown', (e) => { e.preventDefault(); tryPlayerSwing(); });
  renderer.domElement.addEventListener('pointerdown', () => { if (!paused) tryPlayerSwing(); });

  // bowling buttons
  function setBowl(key, val, sel, attr) {
    bowlChoice[key] = val;
    document.querySelectorAll(sel).forEach((x) => x.classList.toggle('active', x.dataset[attr] === String(val)));
  }
  document.querySelectorAll('.typeBtn').forEach((b) => b.addEventListener('click', () => setBowl('type', b.dataset.type, '.typeBtn', 'type')));
  document.querySelectorAll('.lineBtn').forEach((b) => b.addEventListener('click', () => setBowl('line', +b.dataset.line, '.lineBtn', 'line')));
  document.querySelectorAll('.lenBtn').forEach((b) => b.addEventListener('click', () => setBowl('len', b.dataset.len, '.lenBtn', 'len')));
  function bowlPress() {
    if (!match || match.playerBats || paused) return;
    if (match.online && !net.connected) return;
    if (phase === 'aim') { setPhase('meter'); meterPos = 0; meterDir = 1; $('btnBowl').textContent = '✋ STOP'; setHelp('Press <kbd>Space</kbd> / STOP when the needle is in the middle of the green zone!'); }
    else if (phase === 'meter') {
      accuracy = clamp(1 - Math.abs(meterPos - 0.5) / 0.5, 0, 1);
      const word = accuracy > 0.85 ? 'Spot on!' : accuracy > 0.6 ? 'Good' : accuracy > 0.35 ? 'A bit loose' : 'Wayward!';
      setHelp(`Accuracy: <b>${Math.round(accuracy * 100)}%</b> – ${word}`);
      $('btnBowl').textContent = '…';
      setPhase('wait');
    }
  }
  $('btnBowl').addEventListener('click', bowlPress);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!$('rules').classList.contains('hidden')) closeRules(); else togglePause(); return;
    }
    if (e.code === 'KeyR') { if ($('rules').classList.contains('hidden')) openRules(); else closeRules(); return; }
    if (paused) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (phase === 'menu' && !$('menu').classList.contains('hidden') && e.code === 'Enter') { play(); return; }
      if (match && match.playerBats) tryPlayerSwing(); else bowlPress();
    }
    if (match && !match.playerBats && phase === 'aim') {
      const map = { Digit1: ['type', 'fast', '.typeBtn', 'type'], Digit2: ['type', 'spin', '.typeBtn', 'type'],
        KeyQ: ['line', -1, '.lineBtn', 'line'], KeyW: ['line', 0, '.lineBtn', 'line'], KeyE: ['line', 1, '.lineBtn', 'line'],
        KeyA: ['len', 'yorker', '.lenBtn', 'len'], KeyS: ['len', 'good', '.lenBtn', 'len'], KeyD: ['len', 'short', '.lenBtn', 'len'] };
      if (map[e.code]) setBowl(...map[e.code]);
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { Object.keys(keys).forEach((k) => { keys[k] = false; }); });

  // ------------------------------------------------------- splash & install
  $('splash').addEventListener('click', () => {
    audio();                                      // unlocks sound on iPhone
    $('splash').classList.add('hidden');
    if (ambGain) ambience(0.015);
  });
  if (TEST) $('splash').classList.add('hidden');
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || navigator.standalone;
  if (isStandalone() || location.protocol === 'file:') $('btnInstall').classList.add('hidden');
  $('btnInstall').onclick = async () => {
    if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* ignore */ } installEvt = null; return; }
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('installIos').classList.toggle('hidden', !ios);
    $('installAndroid').classList.toggle('hidden', ios);
    $('menu').classList.add('hidden'); $('install').classList.remove('hidden');
  };
  $('installBack').onclick = () => { $('install').classList.add('hidden'); $('menu').classList.remove('hidden'); };
  $('btnFull').onclick = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().then(() => { try { screen.orientation.lock('landscape'); } catch (e) { /* ignore */ } }).catch(() => {});
    else if (document.exitFullscreen && document.fullscreenElement) document.exitFullscreen();
  };
  if (!document.documentElement.requestFullscreen) $('btnFull').classList.add('hidden');
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol) && !TEST) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // -------------------------------------------------------------------- go
  syncMenu(); showBest(); resetPositions();
  menuCamera(0); camPos.copy(desiredPos); camLook.copy(desiredLook);
  $('loading').classList.add('hidden');
  if (!TEST) requestAnimationFrame(frame);

  // small debug/test hook (?test stops the draw loop so a test can step the clock)
  window.__sos = { get phase() { return phase; }, get phaseT() { return phaseT; }, get delivery() { return delivery; }, get match() { return match; }, play, settings, net, crowdReact, applyGround, createRoom, joinRoom, hostStartMatch, camera, people, striker, bowler, setState, tryPlayerSwing, bowlPress,
    step(n, render) { for (let i = 0; i < n; i++) { const o = new Number(1 / 60); o.render = render && i === n - 1; frame(performance.now(), o); } } };
})();
