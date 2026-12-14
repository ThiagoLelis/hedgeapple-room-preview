import { SAMPLE_ROOMS, UPLOAD_DEFAULTS } from "./rooms.js";
import { readRoom, recommend, curateLook, rgbToHex } from "./analyze.js";

const $ = (id) => document.getElementById(id);
const fmt = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const LOOK = ["Sofa", "Coffee table", "Accent chair", "Floor lamp", "Side table", "Ottoman"];
const TABS = ["For this room", "Sofa", "Accent chair", "Coffee table", "Side table", "Ottoman", "Console", "Sideboard", "Floor lamp"];

const state = {
  catalog: [],
  room: null, // { id, src, horizon, cameraHeightIn, slots, credit }
  read: null,
  ranked: [],
  items: [], // { uid, p, x, yb, scale, flip }
  selected: null,
  tab: TABS[0],
  matchLight: true,
};
let uid = 0;

const stage = $("stage"), layer = $("layer"), roomImg = $("roomImg"), toolbar = $("toolbar");

// ---------- geometry ----------
// Pinhole camera: an object standing at image row yb, with the eye level at
// row `horizon` and the camera `cameraHeightIn` above the floor, is
// (yb - horizon) * H / cameraHeight pixels per inch tall.
function boxFor(item, W, H) {
  const { horizon, cameraHeightIn } = state.room;
  const ppi = (Math.max(0.01, item.yb - horizon) * H) / cameraHeightIn;
  const h = item.p.heightIn * ppi * item.scale;
  const w = h * item.p.aspect;
  return { left: item.x * W - w / 2, top: item.yb * H - h, w, h };
}

const lightFilter = () => {
  if (!state.matchLight || !state.read) return "none";
  const f = state.read.filter;
  return `brightness(${f.brightness}) sepia(${f.sepia}) saturate(${f.saturate})`;
};

// ---------- render ----------
function renderItems() {
  const W = stage.clientWidth, H = stage.clientHeight;
  const keep = new Set(state.items.map((i) => i.uid));
  [...layer.children].forEach((el) => keep.has(+el.dataset.uid) || el.remove());
  for (const item of state.items) {
    let el = layer.querySelector(`[data-uid="${item.uid}"]`);
    if (!el) {
      el = document.createElement("div");
      el.className = "item";
      el.dataset.uid = item.uid;
      el.innerHTML = `<div class="shadow"></div><div class="contact"></div><img alt="${item.p.name}" draggable="false" src="${item.p.image}">`;
      el.addEventListener("pointerdown", (e) => startDrag(e, item));
      layer.appendChild(el);
    }
    const b = boxFor(item, W, H);
    Object.assign(el.style, {
      left: b.left + "px", top: b.top + "px", width: b.w + "px", height: b.h + "px",
      zIndex: Math.round(item.yb * 1000),
    });
    const img = el.querySelector("img");
    img.style.transform = item.flip ? "scaleX(-1)" : "";
    img.style.filter = lightFilter();
    el.classList.toggle("selected", state.selected === item.uid);
  }
  $("emptyHint").hidden = state.items.length > 0;
  renderToolbar();
  renderBar();
}

function renderToolbar() {
  const item = state.items.find((i) => i.uid === state.selected);
  toolbar.hidden = !item;
  if (!item) return;
  const b = boxFor(item, stage.clientWidth, stage.clientHeight);
  const top = Math.max(4, b.top - 44);
  toolbar.style.left = Math.min(Math.max(4, b.left + b.w / 2 - 110), stage.clientWidth - 224) + "px";
  toolbar.style.top = top + "px";
  toolbar.querySelector('[data-act="open"]').href = item.p.url;
}

function renderBar() {
  const n = state.items.length;
  $("count").textContent = `${n} piece${n === 1 ? "" : "s"}`;
  $("total").textContent = fmt(state.items.reduce((s, i) => s + i.p.price, 0));
  $("placed").innerHTML = state.items
    .map((i) => `<img src="${i.p.image}" title="${i.p.name} · ${fmt(i.p.price)}" data-uid="${i.uid}">`)
    .join("");
  $("shopBtn").disabled = !n;
}

function renderRead() {
  const r = state.read;
  $("mood").textContent = r.mood;
  $("summary").textContent = r.summary;
  $("palette").innerHTML = r.palette
    .map((c) => `<span style="background:${rgbToHex(c.rgb)};flex:${c.share}" title="${rgbToHex(c.rgb)}"></span>`)
    .join("");
  $("horizonInput").value = state.room.horizon;
  $("camInput").value = state.room.cameraHeightIn;
  $("camOut").textContent = state.room.cameraHeightIn + "″";
}

function renderTabs() {
  $("tabs").innerHTML = TABS.map(
    (t) => `<button class="${t === state.tab ? "on" : ""}" data-tab="${t}">${t === "For this room" ? "✦ " + t : t}</button>`,
  ).join("");
}

function renderGrid() {
  const list = state.tab === "For this room"
    ? state.ranked.slice(0, 12)
    : state.ranked.filter((p) => p.category === state.tab);
  $("grid").innerHTML = list
    .map(
      (p) => `<button class="product" data-id="${p.id}">
        <div class="ph"><img src="${p.image}" alt="" loading="lazy"></div>
        <div class="meta">
          <div class="vendor">${p.vendor}</div>
          <div class="name">${p.name}</div>
          <div class="row"><span>${fmt(p.price)}</span><span class="dims">${Math.round(p.widthIn)}″W · ${Math.round(p.heightIn)}″H</span></div>
          ${state.tab === "For this room" ? `<div class="why">${p.reason}</div>` : ""}
        </div>
      </button>`,
    )
    .join("");
}

// ---------- actions ----------
function addProduct(p, at) {
  const [x, yb] = at || nextSpot(p);
  const item = { uid: ++uid, p, x, yb, scale: 1, flip: false };
  state.items.push(item);
  state.selected = item.uid;
  renderItems();
  return item;
}

function nextSpot(p) {
  const spots = state.room.slots?.[p.category] || [];
  const taken = state.items.filter((i) => i.p.category === p.category).length;
  if (spots.length) {
    const [x, yb] = spots[taken % spots.length];
    return [Math.min(0.92, x + Math.floor(taken / spots.length) * 0.1), yb];
  }
  const h = state.room.horizon;
  return [0.5 + ((state.items.length % 3) - 1) * 0.2, h + (1 - h) * 0.55];
}

async function styleRoom() {
  state.items = [];
  state.selected = null;
  renderItems();
  // one piece per category the room has spots for; a category with two spots
  // gets a matching pair. Farthest spots first so the room builds back to front.
  const slots = state.room.slots;
  const look = curateLook(state.ranked, LOOK.filter((c) => slots[c]));
  const placements = look
    .flatMap((p) => slots[p.category].map((spot) => ({ p, spot })))
    .sort((a, b) => a.spot[1] - b.spot[1]);
  for (const { p, spot } of placements) {
    const item = addProduct(p, spot);
    layer.querySelector(`[data-uid="${item.uid}"]`).classList.add("pop");
    await new Promise((r) => setTimeout(r, 260));
  }
  state.selected = null;
  renderItems();
  const total = placements.reduce((s, { p }) => s + p.price, 0);
  toast(`Styled with ${placements.length} pieces picked for this room · ${fmt(total)}`);
}

async function loadRoom(room, { restore } = {}) {
  state.room = { ...UPLOAD_DEFAULTS, ...room };
  state.items = [];
  state.selected = null;
  document.querySelectorAll(".room-thumb").forEach((t) => t.classList.toggle("on", t.dataset.id === room.id));
  roomImg.src = room.src;
  await roomImg.decode();
  const ratio = roomImg.naturalWidth / roomImg.naturalHeight;
  stage.style.aspectRatio = `${ratio}`;
  // keep the whole stage and its action bar on screen on desktop
  stage.style.maxWidth = matchMedia("(min-width: 981px)").matches ? `calc((100vh - 210px) * ${ratio})` : "";
  $("credit").innerHTML = room.credit
    ? `Sample photo: <a href="${room.credit.url}" target="_blank" rel="noopener">${room.credit.author}</a>, ${room.credit.license}`
    : "";
  await scan();
  state.read = readRoom(roomImg, state.room.horizon);
  state.ranked = recommend(state.read, state.catalog);
  state.tab = TABS[0];
  renderRead(); renderTabs(); renderGrid();
  if (restore) restore();
  renderItems();
}

// The read itself takes a few ms; the short sequence shows what it does.
async function scan() {
  const steps = ["Reading light and colour", "Estimating perspective", `Matching ${state.catalog.length} catalog pieces`];
  const box = $("scan"), list = $("scanSteps");
  box.hidden = false;
  list.innerHTML = "";
  for (const s of steps) {
    const li = document.createElement("div");
    li.textContent = s + "…";
    list.appendChild(li);
    await new Promise((r) => setTimeout(r, 480));
    li.classList.add("done");
  }
  await new Promise((r) => setTimeout(r, 250));
  box.hidden = true;
}

function startDrag(e, item) {
  e.preventDefault();
  e.stopPropagation();
  state.selected = item.uid;
  const rect = stage.getBoundingClientRect();
  const ox = (e.clientX - rect.left) / rect.width - item.x;
  const oy = (e.clientY - rect.top) / rect.height - item.yb;
  const el = e.currentTarget;
  el.setPointerCapture(e.pointerId);
  stage.classList.add("dragging");
  const move = (ev) => {
    item.x = Math.min(1.1, Math.max(-0.1, (ev.clientX - rect.left) / rect.width - ox));
    item.yb = Math.min(1.08, Math.max(state.room.horizon + 0.04, (ev.clientY - rect.top) / rect.height - oy));
    renderItems();
  };
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    stage.classList.remove("dragging");
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  renderItems();
}

function toolbarAction(act) {
  const item = state.items.find((i) => i.uid === state.selected);
  if (!item) return;
  if (act === "smaller") item.scale = Math.max(0.6, item.scale - 0.05);
  if (act === "bigger") item.scale = Math.min(1.6, item.scale + 0.05);
  if (act === "flip") item.flip = !item.flip;
  if (act === "remove") { state.items = state.items.filter((i) => i !== item); state.selected = null; }
  renderItems();
}

// ---------- export / share ----------
async function exportImage() {
  const W = roomImg.naturalWidth, H = roomImg.naturalHeight;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(roomImg, 0, 0, W, H);
  const items = [...state.items].sort((a, b) => a.yb - b.yb);
  for (const item of items) {
    const b = boxFor(item, W, H);
    for (const [spread, depth, alpha] of [[0.62, 0.09, 0.28], [0.48, 0.035, 0.5]]) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(0,0,0,${alpha})`); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save();
      ctx.translate(b.left + b.w / 2, b.top + b.h * 0.985);
      ctx.scale(b.w * spread, Math.max(4, b.w * depth));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    const img = layer.querySelector(`[data-uid="${item.uid}"] img`);
    ctx.save();
    ctx.filter = lightFilter();
    if (item.flip) { ctx.translate(b.left + b.w, b.top); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, b.w, b.h); }
    else ctx.drawImage(img, b.left, b.top, b.w, b.h);
    ctx.restore();
  }
  ctx.font = `${Math.round(H * 0.022)}px Inter, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText("Room Preview · HedgeApple concept", W * 0.02, H * 0.965);
  const a = document.createElement("a");
  a.download = "my-room-hedgeapple.jpg";
  a.href = c.toDataURL("image/jpeg", 0.9);
  a.click();
}

function shareLink() {
  if (!state.room.src.startsWith("rooms/")) {
    toast("Shared links work with sample rooms. Your own photo never leaves this device.");
    return;
  }
  const items = state.items
    .map((i) => [i.p.id, i.x.toFixed(3), i.yb.toFixed(3), i.scale.toFixed(2), i.flip ? 1 : 0].join("~"))
    .join(",");
  const url = `${location.origin}${location.pathname}#room=${state.room.id}&items=${items}`;
  navigator.clipboard.writeText(url).then(
    () => toast("Link copied: it opens this exact room"),
    () => prompt("Copy this link", url),
  );
}

function restoreFromHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  const room = SAMPLE_ROOMS.find((r) => r.id === params.get("room"));
  if (!room) return null;
  const restore = () => {
    for (const part of (params.get("items") || "").split(",").filter(Boolean)) {
      const [id, x, yb, scale, flip] = part.split("~");
      const p = state.catalog.find((c) => c.id === id);
      if (p) state.items.push({ uid: ++uid, p, x: +x, yb: +yb, scale: +scale || 1, flip: flip === "1" });
    }
  };
  return { room, restore };
}

function openShop() {
  $("shopList").innerHTML = state.items
    .map((i) => `<a class="shop-row" href="${i.p.url}" target="_blank" rel="noopener">
      <img src="${i.p.image}" alt=""><span><b>${i.p.name}</b><br><small>${i.p.vendor}</small></span><span>${fmt(i.p.price)} ↗</span></a>`)
    .join("") + `<div class="shop-total">Total <b>${fmt(state.items.reduce((s, i) => s + i.p.price, 0))}</b></div>`;
  $("shopDialog").showModal();
}

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

// ---------- wiring ----------
function readUpload(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  loadRoom({ id: "upload", src: url, ...UPLOAD_DEFAULTS, credit: null });
  document.getElementById("studio").scrollIntoView({ behavior: "smooth" });
  toast("Tip: open “Adjust perspective” and set the dashed line to your camera's eye level.");
}

async function init() {
  state.catalog = await (await fetch("catalog.json")).json();

  $("rooms").insertAdjacentHTML(
    "afterbegin",
    SAMPLE_ROOMS.map((r) => `<button class="room-thumb" data-id="${r.id}" title="${r.label}"><img src="${r.src}" alt="${r.label}"></button>`).join(""),
  );
  $("rooms").addEventListener("click", (e) => {
    const b = e.target.closest("button.room-thumb");
    if (b) loadRoom(SAMPLE_ROOMS.find((r) => r.id === b.dataset.id));
  });
  document.querySelectorAll(".upload-input").forEach((inp) =>
    inp.addEventListener("change", () => { readUpload(inp.files[0]); inp.value = ""; }),
  );
  document.querySelector('[data-scroll="studio"]').addEventListener("click", () =>
    $("studio").scrollIntoView({ behavior: "smooth" }),
  );

  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.tab = b.dataset.tab; renderTabs(); renderGrid();
  });
  $("grid").addEventListener("click", (e) => {
    const b = e.target.closest(".product");
    if (b) addProduct(state.catalog.find((p) => p.id === b.dataset.id));
  });
  $("styleBtn").addEventListener("click", styleRoom);

  toolbar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b && b.dataset.act !== "open") toolbarAction(b.dataset.act);
  });
  stage.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".item") && !e.target.closest(".toolbar")) { state.selected = null; renderItems(); }
  });
  $("placed").addEventListener("click", (e) => {
    const u = +e.target.dataset.uid;
    if (u) { state.selected = u; renderItems(); }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && state.selected && !e.target.closest("input")) toolbarAction("remove");
  });

  const showHorizon = (on) => $("horizon").classList.toggle("show", on);
  $("horizonInput").addEventListener("input", (e) => {
    state.room.horizon = +e.target.value;
    $("horizon").style.top = state.room.horizon * 100 + "%";
    showHorizon(true);
    state.items.forEach((i) => (i.yb = Math.max(i.yb, state.room.horizon + 0.04)));
    renderItems();
  });
  $("camInput").addEventListener("input", (e) => {
    state.room.cameraHeightIn = +e.target.value;
    $("camOut").textContent = e.target.value + "″";
    renderItems();
  });
  $("horizonInput").addEventListener("change", () => setTimeout(() => showHorizon(false), 900));
  document.querySelector(".calibrate").addEventListener("toggle", (e) => {
    $("horizon").style.top = state.room.horizon * 100 + "%";
    showHorizon(e.target.open);
  });
  $("lightInput").addEventListener("change", (e) => { state.matchLight = e.target.checked; renderItems(); });

  const before = (on) => stage.classList.toggle("before", on);
  $("compareBtn").addEventListener("pointerdown", () => before(true));
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => $("compareBtn").addEventListener(ev, () => before(false)));
  $("downloadBtn").addEventListener("click", exportImage);
  $("shareBtn").addEventListener("click", shareLink);
  $("shopBtn").addEventListener("click", openShop);
  new ResizeObserver(() => state.room && renderItems()).observe(stage);

  const fromHash = restoreFromHash();
  if (fromHash) {
    await loadRoom(fromHash.room, { restore: fromHash.restore });
    state.selected = null;
    renderItems();
  } else {
    await loadRoom(SAMPLE_ROOMS[0]);
  }
}

init();
