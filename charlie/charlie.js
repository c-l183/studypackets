// charlie.js: the three live figures. Each is one drawing and one slider.
// They solve simplified versions of the models, fresh every time a slider moves.
{
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const g = 9.81;

  /* ---------- Small helpers for drawing ---------- */
  const at = (points) => points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
  const line = (points, kind) => `<path class="${kind}" d="M${at(points)}"/>`;
  const words = (x, y, text, more = "") => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${more}>${text}</text>`;
  const dot = (x, y, r, kind) => `<circle class="${kind}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
  // A measuring line with a tick at each end
  function measure([x1, y1], [x2, y2]) {
    const n = Math.hypot(x2 - x1, y2 - y1), tx = -(y2 - y1) / n * 4, ty = (x2 - x1) / n * 4;
    return `<path class="size" d="M${x1} ${y1}L${x2} ${y2}M${x1 - tx} ${y1 - ty}L${x1 + tx} ${y1 + ty}M${x2 - tx} ${y2 - ty}L${x2 + tx} ${y2 + ty}"/>`;
  }
  const digits = (n, d = 2) => Number(n.toPrecision(d)).toLocaleString("en-NZ");

  /* ---------- 1. Rockets ----------
     Each rocket gets the thrust its letter needs, but the thrust is slightly wrong in size and aim.
     Feedback steers it back like a critically damped spring of frequency omega. */
  const SUN = 5.93e-3;                       // the Sun's gravity at 1 AU, m/s^2, pulling left
  const STROKE = 8e4;                        // seconds for each stroke
  const TALL = 1e7, WIDE = 6e6, GAP = 3e6;   // letter height, width and spacing, m
  const corner = { TL: [0, TALL], TR: [WIDE, TALL], ML: [0, TALL / 2], MR: [WIDE, TALL / 2], BL: [0, 0], BR: [WIDE, 0] };
  const rockets = [
    { route: "TR TL ML BL BR", size: -.024, aim: -.016 },             // C
    { route: "BL ML TL TR MR ML MR BR", size: .004, aim: .029 },      // A: flies its bar twice
    { route: "TL ML BL BR", size: .024, aim: -.016 },                 // L
  ].map((r, n) => ({ ...r, route: r.route.split(" ").map((c) => [corner[c][0] + n * (WIDE + GAP), corner[c][1]]) }));

  // Where the plan puts the rocket at time t, starting and ending every stroke at rest
  function plan(route, t) {
    const i = Math.min(Math.floor(t / STROKE), route.length - 2), u = Math.min(t / STROKE - i, 1);
    const s = u * u * u * (10 - 15 * u + 6 * u * u), v = 30 * u * u * (1 - u) * (1 - u) / STROKE, a = 60 * u * (1 - u) * (1 - 2 * u) / STROKE / STROKE;
    const [x, y] = route[i], dx = route[i + 1][0] - x, dy = route[i + 1][1] - y;
    return [x + dx * s, y + dy * s, dx * v, dy * v, dx * a, dy * a];
  }

  function fly({ route, size, aim }, omega) {
    const step = 400, c = (1 + size) * Math.cos(aim), s = (1 + size) * Math.sin(aim), k = omega * omega;
    const rate = (t, [x, y, vx, vy]) => {
      const p = plan(route, t);
      const ax = p[4] + SUN + k * (p[0] - x) + 2 * omega * (p[2] - vx);   // thrust asked for
      const ay = p[5] + k * (p[1] - y) + 2 * omega * (p[3] - vy);
      return [vx, vy, c * ax - s * ay - SUN, s * ax + c * ay];            // thrust delivered, plus gravity
    };
    const nudge = (q, r, h) => q.map((n, i) => n + h * r[i]);
    let q = [...route[0], 0, 0];
    const path = [[q[0], q[1]]];
    for (let n = 0, end = (route.length - 1) * STROKE / step; n < end; n++) {   // RK4
      const t = n * step, a = rate(t, q), b = rate(t + step / 2, nudge(q, a, step / 2)), d = rate(t + step / 2, nudge(q, b, step / 2)), e = rate(t + step, nudge(q, d, step));
      q = q.map((v, i) => v + step / 6 * (a[i] + 2 * b[i] + 2 * d[i] + e[i]));
      if (n % 4 === 3) path.push([q[0], q[1]]);
    }
    const goal = route[route.length - 1];
    return { path, miss: Math.hypot(q[0] - goal[0], q[1] - goal[1]) };
  }

  function drawRockets(x, w, h) {
    const omega = x === 0 ? 0 : 1e-6 * 10 ** (3 * x);
    const across = 3 * WIDE + 2 * GAP, k = Math.min(w * .7 / across, h * .54 / TALL);
    const left = (w - across * k) / 2, foot = h / 2 + TALL * k / 2 + 6;
    const place = ([px, py]) => [left + px * k, foot - py * k];
    let art = "", worst = 0;
    for (const r of rockets) art += line(r.route.map(place), "planned");
    for (const r of rockets) {
      const { path, miss } = fly(r, omega), pts = path.map(place), parts = 10;
      worst = Math.max(worst, miss);
      for (let i = 0; i < parts; i++) {   // the trail brightens towards the rocket
        const a = Math.floor(i * (pts.length - 1) / parts), b = Math.floor((i + 1) * (pts.length - 1) / parts);
        art += `<path class="live" style="stroke-opacity:1;stroke:color-mix(in srgb, var(--live) ${50 + 50 * (i + 1) / parts}%, #000)" d="M${at(pts.slice(a, b + 1))}"/>`;
      }
      art += dot(...pts[pts.length - 1], 4.5, "rocket");
    }
    const mx = left - 18, top = foot - TALL * k;
    art += measure([mx, top], [mx, foot]) + words(0, 0, "10,000 km", `text-anchor="middle" transform="translate(${mx - 9} ${(top + foot) / 2}) rotate(-90)"`);
    const power = Math.floor(Math.log10(omega || 1));
    return {
      art,
      set: omega ? `${(omega / 10 ** power).toFixed(1)} × 10<sup>−${-power}</sup> rad/s` : "No feedback",
      get: worst > 1000 ? digits(worst / 1000) + " km" : digits(worst) + " m",
    };
  }

  /* ---------- 2. Faucet ----------
     The shape with the least surface and gravitational energy for its volume (the Young-Laplace equation),
     integrated from the bottom of the drop up to the edge of the faucet. */
  const CAP = Math.sqrt(.0725 / 998 / g);    // capillary length of water, m
  const LIP = .0015;                         // faucet radius, m
  const lip = LIP / CAP;

  function drop(curve, length, keep) {       // everything here is in capillary lengths
    const n = 140, ds = length / n, rate = ([r, z, p]) => [Math.cos(p), Math.sin(p), 2 * curve - z - (r < 1e-6 ? curve : Math.sin(p) / r), Math.PI * r * r * Math.sin(p)];
    const nudge = (q, k, d) => q.map((v, i) => v + d * k[i]);
    let q = [0, 0, 0, 0];
    const side = [[0, 0]];
    for (let i = 0; i < n; i++) {
      const a = rate(q), b = rate(nudge(q, a, ds / 2)), c = rate(nudge(q, b, ds / 2)), d = rate(nudge(q, c, ds));
      q = q.map((v, j) => v + ds / 6 * (a[j] + 2 * b[j] + 2 * c[j] + d[j]));
      if (keep) side.push([q[0], q[1]]);
    }
    return { r: q[0], tall: q[1], volume: q[3], side };
  }

  // Follow the drop as it grows, until no larger one can hang
  const family = [{ length: lip, curve: 0, volume: 0 }];
  for (let length = lip * 1.002, c0 = 0, c1 = .05; ; length += .02) {
    let a = 2 * c1 - c0, b = a + .01, fa = drop(a, length).r - lip;
    for (let i = 0; i < 12 && Math.abs(b - a) > 1e-9; i++) {
      const fb = drop(b, length).r - lip, next = b - fb * (b - a) / (fb - fa || 1e-12);
      a = b; fa = fb; b = next;
    }
    const { volume } = drop(b, length);
    if (!(volume > family[family.length - 1].volume)) break;
    family.push({ length, curve: b, volume });
    c0 = family.length > 2 ? c1 : b * .98; c1 = b;
  }
  const most = family[family.length - 1].volume, microlitres = CAP ** 3 * 1e9;

  function shape(volume) {
    const i = Math.max(1, family.findIndex((f) => f.volume >= volume)), a = family[i - 1], b = family[i], t = (volume - a.volume) / (b.volume - a.volume);
    return drop(a.curve + t * (b.curve - a.curve), a.length + t * (b.length - a.length), true);
  }

  // Surface energy minus the energy gained by hanging lower, in units of (surface tension x capillary length squared)
  function energy({ side, tall }) {
    let sum = 0;
    for (let i = 1; i < side.length; i++) {
      const [r1, z1] = side[i - 1], [r2, z2] = side[i], r = (r1 + r2) / 2, z = (z1 + z2) / 2;
      sum += 2 * Math.PI * r * Math.hypot(r2 - r1, z2 - z1) - Math.PI * r * r * (z2 - z1) * (tall - z);
    }
    return sum;
  }

  function drawFaucet(x, w, h) {
    const volume = most * Math.max(.02, x), now = shape(volume), tallest = shape(most * .99999).tall;
    const mouth = h * .28, k = (h - mouth - 30) / tallest, mid = w / 2;
    const outline = ({ side, tall }) => {
      const right = side.map(([r, z]) => [mid + r * k, mouth + (tall - z) * k]);
      return [...right.slice().reverse(), ...right.slice(1).map(([a, b]) => [2 * mid - a, b])];
    };
    let art = "";
    for (let v = 10; v < most * microlitres; v += 10) art += line(outline(shape(v / microlitres)), "ghost");
    art += line(outline(now), "live water");
    const wall = lip * k;
    art += line([[mid - wall, 0], [mid - wall, mouth]], "solid") + line([[mid + wall, 0], [mid + wall, mouth]], "solid");
    art += measure([mid - wall + 6, mouth - 22], [mid + wall - 6, mouth - 22]) + words(mid, mouth - 31, "3 mm", 'text-anchor="middle"');
    const zx = mid + wall + 46;
    art += `<path class="size" marker-end="url(#tip)" d="M${zx} ${mouth}V${mouth + 62}"/>` + line([[zx - 7, mouth], [zx + 7, mouth]], "size") + words(zx + 11, mouth + 38, "z", 'class="maths"');
    return {
      art,
      set: `${Math.round(volume * microlitres)} µL${x > .995 ? ", the most it can hold" : ""}`,
      get: `${(energy(now) * .0725 * CAP * CAP * 1e6).toFixed(1)} µJ`,
    };
  }

  /* ---------- 3. Pump ----------
     Centrifugal pressure lifts the water; entrance, exit and wall losses slow it down.
     The straw is an equilateral triangle, half under water, so the water climbs smoothly to the top. */
  const SIDE = .12, OUT = SIDE / 2, LIFT = SIDE * Math.cos(Math.PI / 6) / 2, BORE = .006;   // m
  const START = Math.sqrt(2 * g * LIFT) / OUT;   // rotation speed that just reaches the top, rad/s

  // Darcy friction factor (Churchill's formula, smooth wall)
  function friction(re) {
    const a = (2.457 * Math.log((re / 7) ** .9)) ** 16, b = (37530 / re) ** 16;
    return 8 * ((8 / re) ** 12 + (a + b) ** -1.5) ** (1 / 12);
  }

  function flowSpeed(spin) {
    const spare = .5 * (spin * OUT) ** 2 - g * LIFT;
    if (spare <= 0) return 0;
    let v = Math.sqrt(spare);
    for (let i = 0; i < 60; i++) v = (v + Math.sqrt(2 * spare / (1.5 + friction(v * BORE / 1e-6) * SIDE / BORE))) / 2;
    return v;
  }

  function drawPump(x, w, h) {
    const rpm = 480 * x, spin = rpm * Math.PI / 30, v = flowSpeed(spin);
    const k = h / .25, tilt = .5, mid = w / 2, level = h * .6;
    const glass = .044, rim = .012, base = -LIFT - .012, mast = LIFT + .03;
    // a point at (px, py) across the table and height z above the water; py points away from us
    const place = (px, py, z) => [mid + px * k, level - (z * Math.cos(tilt) + py * Math.sin(tilt)) * k];
    const ring = (r, z, kind) => `<ellipse class="${kind}" cx="${mid}" cy="${place(0, 0, z)[1].toFixed(1)}" rx="${(r * k).toFixed(1)}" ry="${(r * k * Math.sin(tilt)).toFixed(1)}"/>`;

    let art = ring(glass, base, "ghost") + ring(glass, 0, "pool") + ring(glass, rim, "size");
    for (const s of [-glass, glass]) art += line([place(s, 0, rim), place(s, 0, base)], "size");

    // Water leaves each corner along the straw, keeps the straw's own spin, and falls
    const near = [], far = [];
    if (v) for (const side of [0, Math.PI]) {
      let last = place(side ? -OUT : OUT, 0, LIFT);
      for (let t = 0; t < .6; t += .0004) {
        const a = side - spin * t, out = OUT + v * .5 * t, along = spin * OUT * t, z = LIFT + v * Math.cos(Math.PI / 6) * t - g * t * t / 2;
        const px = out * Math.cos(a) - along * Math.sin(a), py = out * Math.sin(a) + along * Math.cos(a), p = place(px, py, z);
        const fade = 1 - (Math.hypot(px, py) - OUT) / .2;
        if (z < base || fade <= 0) break;
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 6) continue;
        last = p;
        (py > 0 ? far : near).push(`<circle class="drop" style="opacity:${(fade * (py > 0 ? .6 : 1)).toFixed(2)}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(1.2 + 1.4 * fade).toFixed(1)}"/>`);
      }
    }

    const foot = place(0, 0, -LIFT);
    art += far.join("") + line([place(0, 0, mast), foot], "planned");
    art += `<path class="straw" style="stroke-width:${(BORE * 1.45 * k).toFixed(1)}" d="M${at([foot, place(OUT, 0, LIFT), place(-OUT, 0, LIFT)])}Z"/>`;
    // How far out the water has climbed: where the spinning water's surface meets the straw
    const slope = 2 * LIFT / OUT;
    const reach = spin >= START ? OUT : spin < .5 ? OUT / 2 : (slope - Math.sqrt(slope * slope - 2 * spin * spin * LIFT / g)) * g / (spin * spin);
    for (const s of [-reach, reach]) art += `<path class="live" style="stroke-width:${(BORE * .75 * k).toFixed(1)}" d="M${at([foot, place(s, 0, -LIFT + slope * reach)])}"/>`;
    art += near.join("");

    // Which way it turns, and the two lengths in the equation
    const [tx, ty] = place(0, 0, mast);
    art += `<path class="size" marker-end="url(#tip)" d="M${tx - 6} ${ty - 5}A17 7 0 1 0 ${tx + 9} ${ty - 4}"/>`;
    const hx = mid - OUT * k - 26, top = place(0, 0, LIFT)[1], bottom = place(0, 0, 0)[1], ry = top - 20;
    art += measure([hx, top], [hx, bottom]) + words(hx - 10, (top + bottom) / 2 + 5, "h", 'class="maths" text-anchor="end"');
    art += measure([mid, ry], [mid + OUT * k, ry]) + words(mid + OUT * k / 2 + 6, ry - 8, "R", 'class="maths" text-anchor="middle"');
    return {
      art,
      set: `${Math.round(rpm)} rpm`,
      get: v ? `${v.toFixed(2)} m/s` : `0, starts at ${Math.round(START * 30 / Math.PI)} rpm`,
    };
  }

  /* ---------- Join each drawing to its slider ---------- */
  function figure(id, draw) {
    const box = document.getElementById(id), svg = box.querySelector("svg"), dial = box.querySelector("input");
    const set = box.querySelector(".set"), get = box.querySelector(".get");
    const rest = Number(dial.value);
    let frame = 0;

    function show(position) {
      const w = svg.clientWidth, h = svg.clientHeight;
      if (!w) return;
      const now = draw(position / 1000, w, h);
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.innerHTML = '<defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M2 1 9 5 2 9"/></marker><linearGradient id="wet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46c7bd" stop-opacity=".04"/><stop offset="1" stop-color="#46c7bd" stop-opacity=".34"/></linearGradient></defs>' + now.art;
      set.innerHTML = now.set;
      get.textContent = now.get;
      dial.value = position;
      dial.style.setProperty("--at", position / 1000);
      dial.setAttribute("aria-valuetext", `${set.textContent}. ${get.previousElementSibling.textContent}: ${now.get}`);
    }

    dial.addEventListener("input", () => { cancelAnimationFrame(frame); show(Number(dial.value)); });
    const resized = new ResizeObserver(() => show(Number(dial.value)));
    resized.observe(svg);

    // The first time a figure comes into view, its slider moves up by itself, to show what it does
    if (calm.matches) return;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) { show(0); return; }
      seen.disconnect();
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, Math.max(0, (now - start) / 2200)), eased = t * t * (3 - 2 * t);
        show(Math.round(rest * eased));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: .4 });
    seen.observe(box);
    dial.addEventListener("pointerdown", () => { cancelAnimationFrame(frame); seen.disconnect(); });
    dial.addEventListener("keydown", () => { cancelAnimationFrame(frame); seen.disconnect(); });
  }

  figure("rockets", drawRockets);
  figure("faucet", drawFaucet);
  figure("pump", drawPump);
}
