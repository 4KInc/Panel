/* Panel mockups: one renderer per screen. Static by design; motion is shown only where it explains
   the moment (Scan reveal, the pulsing ring, the glide between steps). ?shot=1 freezes everything. */
(() => {
  const q = new URLSearchParams(location.search);
  const device = q.get("device") === "laptop" ? "laptop" : "phone";
  const theme = q.get("theme") === "dark" ? "dark" : "light";
  const shot = q.get("shot") === "1";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.dataset.theme = theme;
  if (shot) document.documentElement.classList.add("shot");
  const P = window.PANELS;

  // ---------- icons ----------
  const ICONS = {
    device: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
    cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.6 4.5 4.5 0 0 0 7 18.5z"/>',
    cloudoff:
      '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.6 4.5 4.5 0 0 0 7 18.5z"/><path d="M3 3l18 18"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    speaker:
      '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    camera: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    photo:
      '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>',
    wifioff:
      '<path d="M3 3l18 18M8.5 12.5a5 5 0 0 1 4.2-1.4M4.5 9a10 10 0 0 1 4.5-2.4M15.5 9.2a10 10 0 0 1 4 1.8M12 18h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    question:
      '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    retry: '<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/>',
  };
  const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
  const mark = `<svg viewBox="0 0 30 30" aria-hidden="true"><rect x="2" y="2" width="26" height="26" rx="8" fill="var(--c-ink)"/><rect x="8" y="8" width="14" height="14" rx="4" fill="none" stroke="var(--c-press)" stroke-width="3"/></svg>`;

  // ---------- device frame ----------
  function frame(inner, { onPhoto = true } = {}) {
    const chrome =
      device === "phone"
        ? `<div class="statusbar ${onPhoto ? "" : "on-bg"}" aria-hidden="true"><span>9:41</span><span class="dots">${icon("wifioff").replace("wifioff", "")}<span class="batt"></span></span></div>`
        : `<div class="browser" aria-hidden="true"><span class="lights"><i></i><i></i><i></i></span><span class="url">second-look-3ed8c.web.app</span></div>`;
    document.body.innerHTML = `<div class="device ${device}">${chrome}<div class="viewport">${inner}</div></div>`;
    // the phone status bar shows a plain signal glyph, not wifi-off
    const sb = document.querySelector(".statusbar .dots svg");
    if (sb)
      sb.innerHTML =
        '<path d="M4 18h2v-3H4zM9 18h2v-6H9zM14 18h2V9h-2zM19 18h2V6h-2z" fill="currentColor" stroke="none"/>';
  }

  // ---------- the photo plate ----------
  const inflate = (b, k, minW = 0, minH = 0) => {
    const w = Math.max(b.w * k, minW),
      h = Math.max(b.h * k, minH);
    return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
  };
  const union = (boxes, pad = 0.04) => {
    const x0 = Math.min(...boxes.map((b) => b.x)) - pad,
      y0 = Math.min(...boxes.map((b) => b.y)) - pad;
    const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + pad,
      y1 = Math.max(...boxes.map((b) => b.y + b.h)) + pad;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const ctrl = (p, id) => p.controls.find((c) => c.id === id);
  // Reveal outlines: controls in one group share one size, shrunk together until none overlap.
  function tidy(p, pad = 0.006, gap = 0.004) {
    const out = {},
      groups = {};
    p.controls.forEach((c) => (groups[c.group || c.id] ||= []).push(c));
    const med = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    for (const g of Object.values(groups)) {
      const w0 = med(g.map((c) => c.box.w)),
        h0 = med(g.map((c) => c.box.h));
      const at = (c, f) => {
        const cx = c.box.x + c.box.w / 2,
          cy = c.box.y + c.box.h / 2,
          w = w0 * f,
          h = h0 * f;
        return { x: cx - w / 2, y: cy - h / 2, w, h };
      };
      const hit = (a, b) => {
        const px = pad + gap / 2,
          py = (pad + gap / 2) * p.aspect;
        return (
          a.x - px < b.x + b.w + px &&
          b.x - px < a.x + a.w + px &&
          a.y - py < b.y + b.h + py &&
          b.y - py < a.y + a.h + py
        );
      };
      let f = 1;
      while (f > 0.4 && g.some((a, i) => g.some((b, j) => j > i && hit(at(a, f), at(b, f)))))
        f *= 0.95;
      g.forEach((c) => (out[c.id] = g.length > 1 ? at(c, f) : c.box));
    }
    return out;
  }

  function plateHtml(p, shapes = "") {
    const H = 1000 / p.aspect;
    return `<div class="plate"><img src="${p.photo}" alt=""><svg viewBox="0 0 1000 ${H}" preserveAspectRatio="none" aria-hidden="true">${shapes}</svg></div>`;
  }
  function rect(p, b, cls, pad = 0.006, style = "") {
    const H = 1000 / p.aspect;
    const x = (b.x - pad) * 1000,
      y = (b.y - pad * p.aspect) * H,
      w = (b.w + 2 * pad) * 1000,
      h = (b.h + 2 * pad * p.aspect) * H;
    return `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" style="${style}"/>`;
  }
  // Fit `region` (photo fractions) into `area` (stage px), always covering the stage edge to edge.
  function place(stage, p, area, region, fill = 1, cover = device === "phone") {
    const plate = stage.querySelector(".plate");
    const sw = stage.clientWidth,
      sh = stage.clientHeight,
      a = p.aspect;
    let W = Math.min((area.w * fill) / region.w, (area.h * fill * a) / region.h);
    if (cover) W = Math.max(W, sw, sh * a);
    const H = W / a;
    let left = area.x + area.w / 2 - (region.x + region.w / 2) * W;
    let top = area.y + area.h / 2 - (region.y + region.h / 2) * H;
    if (W >= sw) left = Math.min(0, Math.max(sw - W, left));
    if (H >= sh) top = Math.min(0, Math.max(sh - H, top));
    plate.style.width = W + "px";
    plate.style.height = H + "px";
    plate.style.transform = `translate(${left}px, ${top}px)`;
    return {
      left,
      top,
      W,
      H,
      at: (b) => ({ x: left + b.x * W, y: top + b.y * H, w: b.w * W, h: b.h * H }),
    };
  }
  // the part of the stage the photo is really seen through (not under the tray)
  function openArea(stage) {
    const sw = stage.clientWidth,
      sh = stage.clientHeight;
    const tray = document.querySelector(".tray");
    if (device === "phone") {
      const th = tray ? tray.offsetHeight : 0;
      return { x: 16, y: 112, w: sw - 32, h: Math.max(160, sh - th - 128) };
    }
    const tw = tray ? tray.offsetWidth + 48 : 0;
    return { x: 40, y: 120, w: sw - tw - 80, h: sh - 160 };
  }
  function tag(stage, pos, n) {
    const t = document.createElement("div");
    t.className = "steptag";
    t.setAttribute("aria-hidden", "true");
    t.textContent = n;
    let x = pos.x - 52,
      y = pos.y + pos.h / 2 - 22;
    if (x < 8) x = pos.x + pos.w + 10;
    t.style.left = x + "px";
    t.style.top = y + "px";
    stage.appendChild(t);
  }

  // ---------- shared bits ----------
  const photobar = (p, { back = true, title = p.name } = {}) => `
    <div class="photobar">
      ${back ? `<button class="roundbtn" aria-label="Back to your panels">${icon("back")}</button>` : ""}
      <div class="titles"><h1>${title}</h1>${p.note ? `<p class="note">${p.note}</p>` : ""}</div>
    </div>`;
  const hybrid = (where, secs, open = false) => {
    const on = where === "device";
    const label = on ? `On this device · ${secs} s` : "Answered online";
    const ex = on
      ? "Answered by the AI on this device. Your question didn't leave it."
      : "On-device AI was still getting ready, so this question was answered online. Only the words were sent, never the photo.";
    return `<button class="hybrid" aria-expanded="${open}" aria-describedby="hx">${icon(on ? (device === "phone" ? "device" : "laptop") : "cloud")}<span>${label}</span><span class="info">${icon("info")}</span></button>
      ${open ? `<p class="explain" id="hx">${ex}</p>` : `<span class="sr" id="hx">${ex}</span>`}`;
  };
  const key = (text, lang) => `<span class="keycap"${lang ? ` lang="${lang}"` : ""}>${text}</span>`;
  const recap = (goal) =>
    `<div class="recap"><span class="muted small">You asked</span><q>${goal}</q></div>`;
  const ready = (short) =>
    short
      ? `<span class="ready" aria-label="Ready on this device">${icon(device === "phone" ? "device" : "laptop")}Ready · on device</span>`
      : `<span class="ready">${icon(device === "phone" ? "device" : "laptop")}Ready on this device</span>`;

  async function settle(fn) {
    await document.fonts.ready;
    setTimeout(fn, 50); // rAF can stall under headless virtual time
    addEventListener("resize", fn);
  }

  // ---------- Home ----------
  const LAST = {
    sim: "heat for 1:30",
    mw: "defrost for 2 minutes",
    fridge: "turn on fast cool",
    dish: "quick cycle with heat dry",
  };
  function home() {
    const empty = q.get("empty") === "1";
    const keys = ["sim", "mw", "fridge", "dish"];
    const cards = keys
      .map((k) => {
        const p = P[k];
        return `<article class="card" aria-labelledby="n-${k}">
          <div class="crop" data-k="${k}">${plateHtml(p)}</div>
          <div class="body">
            <div class="text">
              <h2 id="n-${k}"><a class="open" href="#">${p.name}</a></h2>
              ${p.note ? `<p class="note">${p.note}</p>` : ""}
              <p class="last">Last: “${LAST[k]}”</p>
            </div>
            <button class="btn btn-primary ask" aria-label="Ask again: ${LAST[k]}">Ask again</button>
          </div></article>`;
      })
      .join("");
    const scanBtn = `<button class="btn btn-primary ${device === "phone" ? "btn-block btn-huge" : ""}">${icon("camera")}Scan a new appliance</button>`;
    const emptyHtml = `<section class="empty" aria-labelledby="e-h">
        <div class="viewfinder" aria-hidden="true"><i></i><i></i><i></i><i></i>
          <div class="keys"><b></b><b></b><b></b><b></b><b class="lit"></b><b></b></div></div>
        <h2 id="e-h">Scan your first appliance</h2>
        <p>Take one photo of its buttons. Panel reads them once online, then answers your questions on this ${device === "phone" ? "phone" : "computer"}.</p>
        ${scanBtn.replace("Scan a new appliance", "Scan an appliance").replace("btn-block", "")}
      </section>`;
    frame(
      `<main class="home">
        <header><span class="wordmark">${mark}Panel</span>${device === "laptop" && !empty ? `<span class="row">${ready()}${scanBtn}</span>` : ready()}</header>
        ${empty ? emptyHtml : `<h1>Your appliances</h1><div class="shelf">${cards}</div>${device === "phone" ? `<div class="dock">${scanBtn}</div>` : ""}`}
      </main>`,
      { onPhoto: false },
    );
    settle(() => {
      document.querySelectorAll(".crop").forEach((c) => {
        const p = P[c.dataset.k];
        const region = union(
          p.controls.map((x) => x.box),
          0.03,
        );
        place(c, p, { x: 0, y: 0, w: c.clientWidth, h: c.clientHeight }, region, 0.95, true);
      });
    });
  }

  // ---------- Scan ----------
  function scan() {
    const f = +(q.get("frame") || 1);
    const p = P.sim;
    const all = p.controls;
    const shown = f === 1 ? [] : f === 2 ? all.slice(0, 13) : all;
    const tidied = tidy(p);
    const shapes = shown
      .map((c, i) => {
        const landing = f === 2 && i === shown.length - 1;
        const delay = shot || reduced ? 0 : i * 70;
        const b = tidied[c.id];
        const r = rect(p, b, "found-halo") + rect(p, b, "found");
        return `<g class="${landing ? "landing" : ""} ${shot || reduced ? "" : "pop"}" style="animation-delay:${delay}ms">${r}</g>`;
      })
      .join("");
    let tray;
    if (f === 1) {
      tray =
        device === "phone"
          ? `<div class="camrow"><button class="btn btn-secondary">${icon("photo")}Choose photo</button><button class="shutter" aria-label="Take photo"><span></span></button><span></span></div>`
          : `<section class="tray" aria-labelledby="t1"><h2 id="t1">Scan a new appliance</h2>
              <p>Hold the camera square to the panel. Fit all the buttons inside the frame; the labels should be sharp.</p>
              <button class="btn btn-primary btn-block">${icon("camera")}Take photo</button>
              <button class="btn btn-secondary btn-block">${icon("photo")}Choose photo</button>
              <p class="muted small">The photo is sent once to read the buttons, then kept on this computer.</p></section>`;
    } else if (f === 2) {
      tray = `<section class="tray" aria-labelledby="t2" aria-live="polite" aria-busy="true">
          <h2 id="t2">Learning your microwave…</h2>
          <div class="meter" role="progressbar" aria-label="Reading the buttons" aria-valuetext="13 found so far"><i style="width:45%"></i></div>
          <p><strong>13 found so far.</strong> <span class="muted">Each button lights up as it's read.</span></p>
          <p class="muted small">Usually 10–30 seconds. You can leave this screen; it keeps going.</p></section>`;
    } else {
      tray = `<section class="tray" aria-labelledby="t3">
          <p class="count" id="t3">Found ${all.length} controls</p>
          <div><label class="small muted" for="nm">Name</label>
          <div class="field"><input id="nm" value="${p.name}"></div></div>
          <p class="small"><strong>Note shown under the name:</strong> ${p.note}</p>
          <ol class="flow" aria-label="What happens now">
            <li>${icon("cloud")}<span>Read once in the cloud</span></li>
            <li class="arrow" aria-hidden="true">${icon("next")}</li>
            <li>${icon(device === "phone" ? "device" : "laptop")}<span>Answers now run on this device, even offline</span></li></ol>
          <button class="btn btn-primary btn-block btn-huge">Skip</button>
          <button class="btn btn-quiet">Check the buttons</button></section>`;
    }
    const guide =
      f === 1
        ? `<div class="guide" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="overlay-text">Fit the buttons inside</p>`
        : "";
    frame(`<div class="stage">${plateHtml(p, shapes)}<div class="topscrim"></div>${guide}</div>
      ${f === 1 ? "" : photobar(p, { back: false, title: "Scanning" })}${tray}
      <p class="sr" aria-live="polite">${f === 3 ? `Found ${all.length} controls. Name: ${p.name}.` : ""}</p>`);
    settle(() => {
      const stage = document.querySelector(".stage");
      const area = openArea(stage);
      const region = union(
        all.map((c) => c.box),
        0.05,
      );
      const v = place(stage, p, area, region, 1);
      if (f === 1) {
        const g = document.querySelector(".guide"),
          r = v.at(
            union(
              all.map((c) => c.box),
              0.03,
            ),
          );
        Object.assign(g.style, {
          left: r.x + "px",
          top: r.y + "px",
          width: r.w + "px",
          height: r.h + "px",
        });
        const t = document.querySelector(".overlay-text");
        t.style.top = Math.max(device === "phone" ? 56 : 32, r.y - 64) + "px";
        if (device === "laptop") t.style.left = area.x + area.w / 2 + "px";
      }
    });
  }

  // ---------- Ask ----------
  function ask() {
    const p = P.sim;
    frame(`<div class="stage">${plateHtml(p)}<div class="topscrim"></div></div>${photobar(p)}
      <section class="tray" aria-labelledby="ah">
        <h2 id="ah">What do you want to do?</h2>
        <div class="field focused"><input aria-labelledby="ah" placeholder="e.g. heat for 1:30">
          <button class="mic" aria-label="Say it">${icon("mic")}</button></div>
        <div class="chips" aria-label="Suggestions">
          <button class="chip">Heat for 1:30</button><button class="chip">Defrost</button>
          <button class="chip">Popcorn</button><button class="chip">Reheat</button></div>
        <div class="row">${ready(true)}<span class="grow"></span><button class="btn btn-quiet">Answer settings</button></div>
      </section>`);
    settle(() => {
      const stage = document.querySelector(".stage");
      // frame the buttons, not the display: on a phone, the keypad and the keys below it
      const keys =
        device === "phone"
          ? p.controls.filter((c) => ["keypad", "time", "cancel", "start"].includes(c.group))
          : p.controls;
      place(
        stage,
        p,
        openArea(stage),
        union(
          keys.map((c) => c.box),
          0.02,
        ),
        1,
      );
    });
  }

  // ---------- Guided steps ----------
  const STEPS = [
    { id: "cook_time", where: "Below the number keys, on the left" },
    { id: "digit_1", where: "Number keys, top row" },
    { id: "digit_3", where: "Number keys, top row" },
    { id: "digit_0", where: "Number keys, second row, on the right" },
    { id: "start_pause", where: "Right of Cancel, under the number keys" },
  ];
  function guided() {
    const p = P.sim;
    const n = q.get("step") === "2" ? 5 : 1;
    const s = STEPS[n - 1],
      c = ctrl(p, s.id);
    const meaning = c.meaning[0].toUpperCase() + c.meaning.slice(1);
    const last = n === STEPS.length;
    const shapes = "";
    const progress = STEPS.map(
      (_, i) => `<i class="${i + 1 < n ? "done" : i + 1 === n ? "now" : ""}"></i>`,
    ).join("");
    frame(`<div class="stage glide">${plateHtml(p, shapes)}<div class="topscrim"></div></div>${photobar(p)}
      <section class="tray" aria-labelledby="sh">
        <div class="row"><span class="stepcount" id="sh">Step ${n} of ${STEPS.length}</span><span class="grow"></span>
          <button class="btn btn-quiet">${icon("list")}All steps</button></div>
        <div class="progress" aria-hidden="true">${progress}</div>
        <p class="stepline">Press ${key(c.printedText, "zh-Hans")}</p>
        <p class="meaning">(${meaning})</p>
        <p class="small muted">${s.where}</p>
        ${last ? `<p class="safety">${icon("check")}Check the display before pressing Start.</p>` : ""}
        <div class="row">
          <button class="btn btn-secondary" ${n === 1 ? "disabled aria-disabled=true" : ""} aria-label="Back one step">${icon("back")}Back</button>
          <button class="btn btn-secondary" aria-label="Read this step aloud">${icon("speaker")}</button>
          <button class="btn btn-primary grow">${last ? "Done" : `Next${icon("next")}`}</button>
        </div>
        ${device === "laptop" || n === 1 ? hybrid("device", "0.9", n !== 1 && device === "laptop") : ""}
        ${device === "laptop" ? recap("heat for 1:30") : ""}
      </section>
      <p class="sr" aria-live="polite">Step ${n} of ${STEPS.length}: press ${meaning}, the button marked with Chinese characters. ${s.where}.${last ? " Check the display before pressing Start." : ""}</p>`);
    settle(() => {
      const stage = document.querySelector(".stage");
      const area = openArea(stage);
      const v = place(stage, p, area, inflate(c.box, 1, 0.34, 0.2), 1);
      // the ring: the control's own map box plus a fixed 7 px, centred; never bigger
      const b = v.at(c.box),
        PAD = 7,
        BORDER = 5;
      const ring = document.createElement("div");
      ring.className = "ringbox";
      ring.setAttribute("aria-hidden", "true");
      Object.assign(ring.style, {
        left: b.x - PAD - BORDER + "px",
        top: b.y - PAD - BORDER + "px",
        width: b.w + 2 * (PAD + BORDER) + "px",
        height: b.h + 2 * (PAD + BORDER) + "px",
      });
      stage.appendChild(ring);
      tag(stage, { x: b.x - PAD - BORDER, y: b.y, w: b.w + 2 * (PAD + BORDER), h: b.h }, n);
    });
  }

  // ---------- Calm states ----------
  function calm() {
    const st = q.get("state") || "cant";
    const C = {
      cant: {
        p: P.mw,
        goal: "make toast",
        glyph: "minus",
        h: "This panel can't do that",
        body: "This microwave has no toast setting. Try one of these instead:",
        extra: `<div class="chips"><button class="chip">Reheat</button><button class="chip">Heat for 1:30</button><button class="chip">Popcorn</button></div>`,
        foot: hybrid("device", "1.7", true),
      },
      cycle: {
        p: P.dryer,
        goal: "dry for 40 minutes",
        glyph: "question",
        outline: "cycle_dial",
        h: "Which cycle should the dial be on?",
        body: "Turn the dial on the left to one of these, then I'll show the rest.",
        extra: `<div class="chips">${["Normal mixed load", "Cottons", "Delicates", "Speed dry", "Air fluff, no heat"].map((o) => `<button class="chip big">${o}</button>`).join("")}</div>`,
        foot: hybrid("cloud"),
      },
      ready: {
        p: P.sim,
        goal: "defrost for 3 minutes",
        glyph: "clock",
        h: "Getting ready… about 30 s",
        body: "On-device AI is loading. You chose to answer only on this device, so your question will be answered here as soon as it's ready.",
        extra: `<div class="bar" role="progressbar" aria-label="Getting ready" aria-valuetext="About 30 seconds"><i></i></div>`,
        foot: `<button class="btn btn-quiet">Answer settings</button>`,
      },
      offline: {
        p: P.dish,
        glyph: "wifioff",
        scan: true,
        h: "You're offline",
        body: "Scanning a new appliance needs the internet once. Your photo is kept, so you can try again when you're connected. Your saved panels still work.",
        extra: `<button class="btn btn-primary btn-block">${icon("retry")}Try again</button><button class="btn btn-secondary btn-block">Back to your panels</button>`,
      },
      cloud: {
        p: P.fridge,
        glyph: "cloudoff",
        scan: true,
        h: "Cloud features unavailable right now",
        body:
          "Scanning a new appliance needs the cloud, which isn't available right now. Your saved panels still work, and questions are answered on this " +
          (device === "phone" ? "phone" : "computer") +
          ". Your photo is kept, so you can try again later.",
        extra: `<button class="btn btn-primary btn-block">${icon("retry")}Try again</button><button class="btn btn-secondary btn-block">Back to your panels</button>`,
      },
    }[st];
    const p = C.p;
    const shapes = C.outline ? rect(p, ctrl(p, C.outline).box, "ask-outline", 0.01) : "";
    frame(`<div class="stage">${plateHtml(p, shapes)}<div class="topscrim"></div></div>${photobar(p, { back: true, title: C.scan ? "Scan a new appliance" : p.name })}
      <section class="tray" aria-labelledby="ch">
        ${C.goal ? recap(C.goal) : ""}
        <div class="calm" role="${C.scan ? "alert" : "status"}"><span class="glyph" aria-hidden="true">${icon(C.glyph)}</span>
          <div><h2 id="ch">${C.h}</h2><p>${C.body}</p></div></div>
        ${C.extra || ""}
        ${C.foot ? `<div class="row" style="flex-wrap:wrap;gap:12px">${C.foot}</div>` : ""}
      </section>`);
    settle(() => {
      const stage = document.querySelector(".stage");
      const region = C.outline
        ? inflate(ctrl(p, C.outline).box, 2.2)
        : union(
            p.controls.map((c) => c.box),
            0.03,
          );
      place(stage, p, openArea(stage), region, 1);
    });
  }

  ({ home, scan, ask, guided, calm })[document.body.dataset.page]();
})();
