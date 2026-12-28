// script.js: the open book, the reader, and the button that copies the email address.

// ---------- 1. The open book ----------
// You turn its pages by hand. The pictures of the pages are never changed: the rest is shape, light and shadow.

const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
// How dark a page gets towards the fold: [distance from the fold, darkness]. The left page is a little darker, as the light comes from the left.
const FOLD = [[0, 0.62], [0.004, 0.44], [0.014, 0.27], [0.04, 0.14], [0.09, 0.055], [0.17, 0.012], [0.24, 0]];
const CURL = 0.36; // how much a page bends as it turns
const dark = (alpha) => `rgb(16 28 44 / ${alpha})`;
const foldShadow = `linear-gradient(90deg, ${[...FOLD].reverse().map(([d, a]) => `${dark(a)} ${50 - d * 50}%`)}, ${FOLD.map(([d, a]) => `${dark(a * 0.8)} ${50 + d * 50}%`)})`;

// Draws one page in the air, bent like paper, with its shadow on the pages below. The graphics chip does the work.
// Gives back nothing where that isn't possible, and then the pages simply change without the turn.
function leafPainter(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true });
  if (!gl) return null;
  // Seen from the bottom edge, the page is flat, then an arc, then flat again. The outer edge goes first and the rest follows.
  const shape = `#version 300 es
    precision highp float;
    uniform vec4 view; uniform vec3 page; uniform vec2 under; uniform float t, twist, above; // canvas size and the fold's middle; page width, height and your eye; is there a page to the left and right; how far above it you are
    const float PI = 3.14159265, CURL = ${CURL};
    vec3 bend(float s, float t) { // s runs from the fold (0) to the outer edge (1). Gives x to the right, z towards you, and the slope
      float q = t * (1. + CURL) - CURL, a = clamp(-q / CURL, 0., s), b = clamp((1. - q) / CURL, a, s);
      float A = PI * clamp(q + CURL * a, 0., 1.), B = PI * clamp(q + CURL * b, 0., 1.);
      return vec3(a + (sin(B) - sin(A)) / (PI * CURL) - (s - b), (cos(A) - cos(B)) / (PI * CURL), PI * clamp(q + CURL * s, 0., 1.));
    }
    float over(float v) { return clamp(t + twist * (2. * v - 1.), 0., 1.); } // the bottom corner is a little ahead, as if a hand had it
    vec2 place(vec2 dots) { return vec2(dots.x / view.x * 2. - 1., 1. - dots.y / view.y * 2.); }`;
  const programs = [
    // 0: the shadow, on both pages below. The light comes from the upper left.
    [`in vec2 p; out vec2 at;
      void main() { at = vec2(p.x * 2. - 1., p.y); gl_Position = vec4(place(view.zw + vec2(at.x, at.y - .5) * page.xy), 0., 1.); }`,
     `in vec2 at; out vec4 color;
      void main() {
        float T = over(at.y), q = T * (1. + CURL) - CURL;
        vec3 tip = bend(clamp((.648 - q) / CURL, 0., 1.), T), end = bend(1., T);
        float reach = tip.x + .5 * tip.y, soft = .045 + .42 * tip.y, along = clamp(at.x / max(reach, .01), 0., 1.) * tip.y;
        float right = .4 * (1. - .4 * tip.y) * smoothstep(0., .22, tip.y) * (1. - smoothstep(reach - soft, reach + .3 * soft, at.x)) * smoothstep(-.004, .004, at.x)
          * smoothstep(-.03, .02 + .2 * along, at.y - .27 * along);
        float left = .34 * (1. - clamp(end.y, 0., 1.)) * clamp(-3. * end.x, 0., 1.) * smoothstep(0., .05, end.y) * exp(-max(0., end.x - at.x) / (.012 + .16 * end.y)) * step(at.x, 0.);
        float a = max(right * under.y, left * under.x);
        color = vec4(vec3(.063, .11, .173) * a, a);
      }`],
    // 1: the page itself, first its front and then its back
    [`in vec2 p; out vec2 at; out float slope;
      void main() {
        vec3 b = bend(p.x, over(p.y));
        float near = (above - b.y) / above;
        vec2 dots = view.zw + vec2(page.z + (b.x * page.x - page.z) / near, (p.y - .5) * page.y / near);
        at = p; slope = b.z; gl_Position = vec4(place(dots) * near, -.5 * b.y * near, near);
      }`,
     `in vec2 at; in float slope; out vec4 color; uniform sampler2D face; uniform float side;
      void main() {
        vec3 c = texture(face, vec2(side > 0. ? at.x : 1. - at.x, at.y)).rgb;
        float light = side * (.45 * sin(slope) + .87 * cos(slope)) / .87; // 1 when the page lies flat
        float shine = max(0., pow(max(0., side * (.233 * sin(slope) + .967 * cos(slope))), 70.) - .096) * .11;
        c = c * mix(.62, 1., clamp(light, 0., 1.)) * (1. + .35 * max(0., light - 1.)) + shine;
        c = mix(c, vec3(.97), .85 * smoothstep(1. - 1.6 * fwidth(at.x), 1., at.x) * smoothstep(.05, .3, sin(slope))); // the edge of the paper
        color = vec4(c, 1.);
      }`],
  ].map((pair) => {
    const program = gl.createProgram();
    pair.forEach((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
      gl.shaderSource(shader, shape + source); gl.compileShader(shader); gl.attachShader(program, shader);
    });
    gl.bindAttribLocation(program, 0, "p"); gl.linkProgram(program);
    const where = Object.fromEntries(["view", "page", "under", "t", "twist", "above", "side"].map((name) => [name, gl.getUniformLocation(program, name)]));
    return { program, set: (name, ...values) => gl[`uniform${values.length}f`](where[name], ...values) };
  });
  if (!programs.every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS))) return null;

  const ACROSS = 80, DOWN = 14, points = [], corners = [];
  for (let y = 0; y <= DOWN; y++) for (let x = 0; x <= ACROSS; x++) points.push(x / ACROSS, y / DOWN);
  for (let y = 0; y < DOWN; y++) for (let x = 0; x < ACROSS; x++) { const i = y * (ACROSS + 1) + x, j = i + ACROSS + 1; corners.push(i, j, i + 1, i + 1, j, j + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic"), faces = new Map();

  // One page as it lies in the book, already darker towards the fold
  function face(img, right, w, h) {
    const known = faces.get(img);
    if (known?.w === w && known.right === right) return known.texture;
    if (!img.complete || !img.naturalWidth) return null;
    const c = document.createElement("canvas"), p = c.getContext("2d");
    c.width = w; c.height = h;
    p.imageSmoothingQuality = "high"; p.drawImage(img, 0, 0, w, h);
    const g = p.createLinearGradient(right ? 0 : w, 0, right ? w : 0, 0);
    for (const [d, a] of FOLD) g.addColorStop(d, dark(right ? a * 0.8 : a));
    p.fillStyle = g; p.fillRect(0, 0, w, h);
    const texture = known?.texture ?? gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    faces.delete(img); faces.set(img, { texture, w, right });
    if (faces.size > 8) { const [oldest, { texture: old }] = faces.entries().next().value; gl.deleteTexture(old); faces.delete(oldest); } // keep only the latest few
    return texture;
  }

  return {
    face,
    // t is how far over the page is: 0 flat on the right, 1 flat on the left. (x, y) is the middle of the fold, in dots.
    // A flat turn is the calmer one: the page crosses without swinging up towards you.
    draw({ front, back, under = [1, 1], t, w, h, x, y, eye, flat }) {
      const sides = [face(front, true, w, h), face(back, false, w, h)];
      if (!sides[0] || !sides[1]) return false;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      programs.forEach(({ program, set }, n) => {
        gl.useProgram(program);
        set("view", canvas.width, canvas.height, x, y); set("page", w, h, eye); set("under", ...under); set("t", t);
        set("twist", flat ? 0 : 0.055 * clamp(7 * Math.min(t, 1 - t))); set("above", flat ? 60 : 6.4);
        if (n) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
        if (n) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
        for (let i = 0; i <= n; i++) {
          if (n) { gl.cullFace(i ? gl.FRONT : gl.BACK); gl.bindTexture(gl.TEXTURE_2D, sides[i]); set("side", i ? -1 : 1); }
          gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_SHORT, 0);
        }
      });
      return !gl.isContextLost();
    },
  };
}

if (document.querySelector("#book")) {
  const book = document.querySelector("#book"), table = book.querySelector(".table"), open = book.querySelector(".open");
  const pages = [...open.children], count = book.querySelector("output"), buttons = book.querySelectorAll("[data-turn]");
  const phone = matchMedia("(max-width: 599px)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  const middle = () => open.offsetLeft + pages[1].offsetLeft; // where the fold is
  const fold = document.createElement("i"), air = document.createElement("canvas"), painter = leafPainter(air);
  fold.className = "fold"; fold.style.background = foldShadow; open.append(fold);
  air.className = "air"; table.append(air);
  table.style.setProperty("--wide", table.clientWidth + "px");
  book.classList.add("live");

  // The steps. On a phone you see one page at a time, so between turns the view slides across to the facing page.
  let steps, w, step = 0;              // the step you are on
  let shown = 0, speed = 0, lift = 0;  // where the book is on its way there, and how far a corner is lifted
  let running = 0, hand = null, dragged = false, flat = false;

  function measure() {
    const before = steps?.length;
    steps = phone.matches ? ["slide", "turn", "slide", "turn", "slide"] : ["turn", "turn"];
    if (before && before !== steps.length) step = before > steps.length ? Math.floor(step / 2) : step * 2;
    table.style.setProperty("--wide", table.clientWidth + "px");
    w = pages[0].getBoundingClientRect().width;
    shown = step; speed = 0; hand = null;
    draw();
  }

  // Where you look from during a step, in page widths from the fold. As a page turns, the view waits, crosses with it, and waits again.
  const smooth = (n) => { const k = clamp(n); return k * k * (3 - 2 * k); };
  function eyeAt(i, part) {
    if (!phone.matches) return 0;
    const from = i % 2 ? 0.5 : -0.5;
    return from - 2 * from * smooth(steps[i] === "turn" ? (part - 0.22) / 0.56 : part);
  }

  function draw() {
    const i = clamp(Math.floor(shown + 1e-6), 0, steps.length - 1), part = clamp(shown - i), eye = eyeAt(i, part);
    const turned = !phone.matches ? i + part : steps[i] === "turn" ? (i - 1) / 2 + part : i / 2; // pages turned so far
    const k = Math.floor(turned + 0.0015), t = turned - k;
    let flying = t > 0.0015;
    if (flying) {
      const scale = Math.min(devicePixelRatio, 3), across = phone.matches ? innerWidth / 2 : w * 1.12, down = w * 0.54;
      const wide = Math.round(2 * across * scale), high = Math.round(2 * down * scale), dots = Math.round(w * scale);
      if (air.width !== wide || air.height !== high) {
        air.width = wide; air.height = high;
        air.style.cssText = `width:${2 * across}px;height:${2 * down}px;left:${middle() - across}px;top:${table.clientHeight / 2 - down}px`;
      }
      flying = !!painter?.draw({ front: pages[2 * k + 1], back: pages[2 * k + 2], t, w: dots, h: Math.round(dots * 0.8), x: (across - eye * w) * scale, y: down * scale, eye: eye * dots, flat });
    }
    air.hidden = !flying;
    const left = 2 * (flying ? k : Math.round(turned)), right = left + (flying ? 3 : 1);
    pages.forEach((page, n) => page.classList.toggle("up", n === left || n === right));
    open.style.transform = `translateX(${-eye * w}px)`;

    const words = phone.matches ? `Page ${step + 1} of 6` : `Pages ${2 * step + 1} and ${2 * step + 2} of 6`;
    if (count.textContent !== words) count.textContent = words;
    for (const b of buttons) b.disabled = b.dataset.turn < 0 ? step === 0 : step === steps.length;
  }

  // Let go, and the book finishes the move like something with a little weight: it sets off at once, lands softly and never bounces.
  // If someone has asked their device to reduce motion, a page still turns when they turn it, only quicker and flatter.
  function run() { if (!running) { running = performance.now(); requestAnimationFrame(tick); } }
  function tick(now) {
    if (!hand?.moved) {
      const goal = step + lift, [pull, brake] = calm.matches ? [240, 31] : [90, 19];
      for (let time = clamp((now - running) / 1000, 0.001, 0.05); time > 0; time -= 0.008) {
        const dt = Math.min(time, 0.008);
        speed += ((goal - shown) * pull - brake * speed) * dt;
        shown += speed * dt;
      }
      if (Math.abs(goal - shown) < 0.0008 && Math.abs(speed) < 0.01) { shown = goal; speed = 0; }
    }
    running = shown === step + lift && !hand?.moved ? 0 : now;
    draw();
    if (running) requestAnimationFrame(tick);
  }
  function turn(way) {
    step = clamp(step + way, 0, steps.length);
    lift = 0; flat = calm.matches;
    run();
    draw();
  }

  // By hand: the edge of the page (or, between turns, the whole book) stays under your finger as you drag it.
  // `spot` is how far that has moved across the screen, in page widths, when a step is part-way done.
  function edge(t) { // the outer edge of a turning page, worked out the same way as in leafPainter
    const q = t * (1 + CURL) - CURL, a = clamp(-q / CURL), b = clamp((1 - q) / CURL, a), A = Math.PI * clamp(q + CURL * a), B = Math.PI * clamp(q + CURL * b);
    return a + (Math.sin(B) - Math.sin(A)) / (Math.PI * CURL) - (1 - b);
  }
  const spot = (i, part) => (steps[i] === "turn" ? edge(part) : 0) - eyeAt(i, part);
  function drag(dx) {
    const i = dx < 0 ? step : step - 1, allowed = phone.matches || (dx < 0 ? hand.side > 0 : hand.side < 0);
    if (i < 0 || i >= steps.length || !allowed) return step;
    const goal = spot(i, dx < 0 ? 0 : 1) + dx / w;
    let low = 0, high = 1;
    for (let n = 0; n < 16; n++) { const half = (low + high) / 2; if (spot(i, half) > goal) low = half; else high = half; }
    return i + (low + high) / 2;
  }
  const side = (e) => (e.clientX > table.getBoundingClientRect().left + (phone.matches ? table.clientWidth / 2 : middle()) ? 1 : -1);
  table.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (e.isPrimary && !e.button) hand = { x: e.clientX, side: side(e), moved: false, time: e.timeStamp, pace: 0 };
  });
  table.addEventListener("pointermove", (e) => {
    if (!hand) { // only pointing: the edge of that page lifts a little, to show it can be turned
      const way = side(e), next = step + way, wish = e.pointerType === "mouse" && !calm.matches && !phone.matches && next >= 0 && next <= steps.length ? way * 0.06 : 0;
      if (wish !== lift) { lift = wish; run(); }
      return;
    }
    if (!hand.moved) {
      if (Math.abs(e.clientX - hand.x) < 7) return;
      hand.moved = dragged = true; hand.x = e.clientX; lift = 0; flat = false;
      table.setPointerCapture(e.pointerId);
      run();
    }
    const to = drag(e.clientX - hand.x), passed = Math.max(1, e.timeStamp - hand.time) / 1000;
    hand.pace = 0.6 * hand.pace + 0.4 * ((to - shown) / passed);
    hand.time = e.timeStamp;
    shown = to;
  });
  function letGo(e) {
    if (!hand) return;
    const { moved, pace } = hand, gone = shown - step, still = e.timeStamp - hand.time > 90;
    hand = null;
    if (!moved) return;
    const way = !still && Math.abs(pace) > 0.8 ? Math.sign(pace) : Math.abs(gone) > 0.38 ? Math.sign(gone) : 0; // a flick, or far enough over
    if (e.type === "pointerup" && way && way === Math.sign(gone)) step += way;
    speed = still ? 0 : clamp(pace, -7, 7);
    run();
  }
  for (const end of ["pointerup", "pointercancel"]) table.addEventListener(end, letGo);
  table.addEventListener("pointerleave", () => { if (!hand && lift) { lift = 0; run(); } });
  table.addEventListener("click", (e) => { if (!dragged) turn(side(e)); }); // a plain click turns the page you click
  table.addEventListener("dragstart", (e) => e.preventDefault());
  for (const b of buttons) b.addEventListener("click", () => turn(Number(b.dataset.turn)));
  book.querySelector(".shelf").addEventListener("keydown", (e) => { const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (way) { e.preventDefault(); turn(way); } });

  new ResizeObserver(() => { if (table.clientWidth + "px" !== table.style.getPropertyValue("--wide") || !steps) measure(); }).observe(table);
  phone.addEventListener("change", measure);
  measure();
  // Get the pictures ready just before they are needed, so the first turn is smooth
  new IntersectionObserver((seen, watch) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    pages.forEach((img, n) => {
      img.loading = "eager"; img.decoding = "sync";
      img.decode().then(() => { const dots = Math.round(w * Math.min(devicePixelRatio, 3)); if (n % 5) painter?.face(img, n % 2 === 1, dots, Math.round(dots * 0.8)); }, () => {});
    });
  }, { rootMargin: "900px" }).observe(book);
}

// ---------- 2. The reader: opens the whole book, full screen, and turns its pages the same way ----------
if (document.querySelector("#reader")) {
  const reader = document.querySelector("#reader");
  const stage = document.querySelector(".stage-book");
  const pages = document.querySelector(".pages");
  const back = document.querySelector("#back");
  const next = document.querySelector("#next");
  const place = document.querySelector("#place");
  const upright = matchMedia("(max-aspect-ratio: 1/1)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let page = 1;  // the page being read
  let width = 0; // the width of the reader when we last looked

  // Upright, each stop is one page. Wide, it is an open book, two pages at a time.
  const stops = () => [...pages.querySelectorAll(upright.matches ? "img" : "figure")];
  const inside = (stop) => (stop.matches("img") ? [stop] : [...stop.querySelectorAll("img")]);
  const here = () => Math.round(pages.scrollLeft / pages.clientWidth);

  function show() {
    if (!reader.open || pages.clientWidth !== width) return;
    const all = stops(), i = Math.max(0, Math.min(here(), all.length - 1));
    page = Number(inside(all[i])[0].dataset.page);
    place.value = i === 0 ? "Front cover" : i === all.length - 1 ? "Back cover" : `${i + 1} of ${all.length}`;
    back.disabled = i === 0;
    next.disabled = i === all.length - 1;
    for (const stop of all.slice(i, i + 3)) for (const img of inside(stop)) img.loading = "eager";
  }

  const slide = (i, smooth) => pages.scrollTo({ left: i * pages.clientWidth, behavior: smooth ? "smooth" : "instant" });

  // Upright, the next page slides in. As an open book, a page lifts, bends over the middle and lands.
  const TIME = 860, air = document.createElement("canvas");
  const land = (part) => (1 - (1 + 8.2 * part) * Math.exp(-8.2 * part)) / 0.9975; // sets off at once and lands softly, like the book on the home page
  air.className = "air";
  let painter, leaf = null, wanted = 0;
  function settle() { leaf?.remove(); leaf = null; }
  const crease = () => { const i = document.createElement("i"); i.className = "fold"; i.style.background = foldShadow; return i; };
  const figures = [...pages.querySelectorAll("figure")], last = figures.length - 1;
  figures.forEach((figure, n) => { // each one is an open book, except the two covers
    const closed = n === 0 || n === last;
    figure.className = closed ? "spread shut" : "spread";
    [...figure.children].forEach((img, side) => { img.className = side || n === 0 ? "right" : "left"; });
    figure.append(crease());
  });

  async function go(i) {
    const all = stops(), from = here();
    if (i < 0 || i >= all.length || i === from) return;
    const turning = ++wanted;
    settle();
    if (upright.matches || Math.abs(i - from) > 1 || !(painter ??= leafPainter(air))) return slide(i, !calm.matches);
    const flat = calm.matches, time = flat ? TIME * 0.5 : TIME;

    // The page in the air has a front and a back. Under it lie one page on the left and one on the right.
    const low = Math.min(from, i), forward = i > from, find = (n, side) => figures[n].querySelector("." + side);
    const left = find(low, "left"), front = find(low, "right"), back = find(low + 1, "left"), right = find(low + 1, "right");
    try { await Promise.all([left, front, back, right].map((img) => { if (img) { img.loading = "eager"; return img.decode(); } })); } catch { return slide(i, true); }
    if (turning !== wanted || !reader.open) return;

    const under = document.createElement("figure"), box = stage.getBoundingClientRect(), w = front.getBoundingClientRect().width, scale = Math.min(devicePixelRatio, 3);
    under.className = "spread leafing";
    for (const img of [left, right]) if (img) { const copy = img.cloneNode(); copy.decoding = "sync"; under.append(copy); }
    under.append(crease());
    air.width = Math.round(box.width * scale); air.height = Math.round(box.height * scale);
    const fold = (n) => (n === 0 ? -w / 2 : n === last ? w / 2 : 0); // a closed book sits in the middle, an open one has its fold there
    leaf = { remove() { under.remove(); air.remove(); pages.style.opacity = ""; } };
    const start = performance.now();
    (function frame(now) {
      if (turning !== wanted) return;
      const part = clamp((now - start) / time), t = forward ? clamp(land(part)) : 1 - clamp(land(part));
      const x = fold(low) + (fold(low + 1) - fold(low)) * t;
      under.style.transform = `translateX(${x}px)`;
      under.style.clipPath = low === 0 && t < 0.93 ? "inset(0 0 0 50%)" : low + 1 === last && t > 0.07 ? "inset(0 50% 0 0)" : ""; // no cover shows where there is none yet
      if (!painter.draw({ front, back, under: [left ? 1 : 0, right ? 1 : 0], t: clamp(t, 0.002, 0.998), w: Math.round(w * scale), h: Math.round(w * scale * 0.8), x: (box.width / 2 + x) * scale, y: air.height / 2, eye: -x * scale, flat })) { settle(); return slide(i, false); }
      if (!under.isConnected) { stage.append(under, air); pages.style.opacity = 0; slide(i, false); }
      if (part < 1) requestAnimationFrame(frame); else settle();
    })(start);
  }

  function goToPage(number) {
    width = pages.clientWidth;
    settle();
    slide(stops().findIndex((stop) => inside(stop).some((img) => Number(img.dataset.page) === number)), false);
    show();
  }

  for (const opener of document.querySelectorAll("[data-open]"))
    opener.addEventListener("click", () => { reader.showModal(); goToPage(Number(opener.dataset.open)); pages.focus(); });
  document.querySelector("#close").addEventListener("click", () => reader.close());
  reader.addEventListener("close", () => { wanted++; settle(); });

  back.addEventListener("click", () => go(here() - 1));
  next.addEventListener("click", () => go(here() + 1));
  addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step && reader.open) { e.preventDefault(); go(here() + step); }
  });
  pages.addEventListener("click", (e) => go(here() + (e.clientX > innerWidth / 2 ? 1 : -1))); // or click the page itself
  pages.addEventListener("scroll", () => requestAnimationFrame(show), { passive: true });

  let wait;
  const resized = new ResizeObserver(() => {
    if (!reader.open || pages.clientWidth === width) return;
    clearTimeout(wait);
    wait = setTimeout(() => goToPage(page), 150);
  });
  resized.observe(pages);
}

// ---------- 3. Copying the email address ----------
document.querySelector(".email button")?.addEventListener("click", async ({ target: button }) => {
  const address = button.previousElementSibling;
  try { await navigator.clipboard.writeText(address.textContent); }
  catch { getSelection().selectAllChildren(address); if (!document.execCommand("copy")) return; } // older browsers
  button.textContent = "Copied";
  setTimeout(() => { button.textContent = "Copy"; }, 1600);
});
