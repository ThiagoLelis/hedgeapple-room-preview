import * as THREE from "three";
import { GLTFLoader } from "./vendor/GLTFLoader.js";
import { SAMPLE_ROOMS, UPLOAD_DEFAULTS } from "./rooms.js";
import { readRoom, recommend, rgbToHex } from "./analyze.js";

const $ = (id) => document.getElementById(id);
const fmt = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const IN = 0.0254; // inches -> meters
const DEG = Math.PI / 180;
const LOOK = ["Sofa", "Accent chair"];

// The pieces in the demo, each a 3D model generated from its catalog photos.
const PIECES = ["otis-sofa", "austin-velvet-swivel-chair", "dexter-chair"];

const state = {
  catalog: [],
  room: null, // { id, src, horizon, cameraHeightIn, focalMm, sun, slots, credit }
  read: null,
  ranked: [],
  items: [], // { uid, p, x, z, yaw, size, group, model, blob, ring, anim }
  selected: null,
  matchLight: true,
};
let uid = 0;

const stage = $("stage"), roomImg = $("roomImg"), toolbar = $("toolbar");

// ---------- three.js scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const canvas = renderer.domElement;
canvas.className = "gl";
stage.insertBefore(canvas, $("horizon"));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.05, 80);
const hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 2);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 });
sun.shadow.radius = 5;
sun.shadow.blurSamples = 16;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.02;
sun.target.position.set(0, 0, -4);
scene.add(hemi, sun, sun.target);

// The floor is invisible: it only catches shadows on top of the photo.
const floorMat = new THREE.ShadowMaterial({ opacity: 0.3 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// Soft contact shadow under every piece (ambient occlusion on the floor).
const blobTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,1)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.75)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const ringGeo = new THREE.RingGeometry(0.965, 1, 96).rotateX(-Math.PI / 2);
const pieceMat = new THREE.MeshLambertMaterial({ vertexColors: true });

let dirty = true;
const invalidate = () => (dirty = true);

// ---------- camera matched to the photo ----------
// Camera at the lens height, pitched so the horizon (eye level) lands on the
// row the visitor set. Focal length is 35mm-equivalent, as phones report it.
function setupCamera() {
  const { horizon, cameraHeightIn, focalMm } = state.room;
  const W = stage.clientWidth, H = stage.clientHeight;
  if (!W || !H) return;
  renderer.setSize(W, H, false);
  const aspect = W / H;
  const tanHalfV = 21.635 / focalMm / Math.hypot(aspect, 1);
  camera.fov = (2 * Math.atan(tanHalfV)) / DEG;
  camera.aspect = aspect;
  camera.position.set(0, cameraHeightIn * IN, 0);
  camera.rotation.set(-Math.atan((1 - 2 * horizon) * tanHalfV), 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  invalidate();
}

const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
// image coords 0..1 -> point on the floor
function floorAt(nx, ny) {
  raycaster.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), camera);
  const p = new THREE.Vector3();
  return raycaster.ray.intersectPlane(floorPlane, p) ? p : null;
}
const eventXY = (e) => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
};

// ---------- lighting ----------
const tint = (rgb, amount) => {
  const c = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  const m = Math.max(c.r, c.g, c.b) || 1;
  return new THREE.Color(1, 1, 1).lerp(new THREE.Color(c.r / m, c.g / m, c.b / m), amount);
};
function applyLight() {
  const r = state.read, room = state.room;
  const [sx, sy, sz] = room.sun;
  sun.position.set(sx, sy, sz).normalize().multiplyScalar(12).add(sun.target.position);
  if (state.matchLight && r) {
    const k = 0.82 + r.light * 0.4;
    hemi.color.copy(tint(r.wall, 0.22));
    hemi.groundColor.copy(tint(r.floor, 0.35)).multiplyScalar(0.5);
    sun.color.copy(new THREE.Color(1, 1, 1).lerp(new THREE.Color(1, 0.86, 0.7), Math.max(0, Math.min(0.6, r.warm * 2.5))));
    hemi.intensity = 1.55 * k;
    sun.intensity = 2.1 * k;
    floorMat.opacity = 0.38 + (1 - r.light) * 0.15;
  } else {
    hemi.color.set(0xffffff); hemi.groundColor.set(0x8a8a8a);
    sun.color.set(0xffffff);
    hemi.intensity = 1.7; sun.intensity = 2.1;
    floorMat.opacity = 0.42;
  }
  invalidate();
}

// ---------- models ----------
const loader = new GLTFLoader();
const modelCache = new Map();
// trimesh writes sRGB vertex colours; three.js expects linear ones.
function linearize(geo) {
  const a = geo.getAttribute("color");
  if (!a) return;
  const out = new Float32Array(a.count * 3), c = new THREE.Color();
  for (let i = 0; i < a.count; i++) {
    c.setRGB(a.getX(i), a.getY(i), a.getZ(i), THREE.SRGBColorSpace);
    out.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(out, 3));
}
// Models are glTF: y up, front facing +z. Any source works (TripoSR, Meshy,
// Tripo...): each one is centred, put on the floor and scaled to the product's
// listed size. Scaling is uniform so a good model keeps its proportions; it
// splits the difference between the listed height and footprint.
function loadModel(p) {
  if (!modelCache.has(p.id)) {
    modelCache.set(p.id, loader.loadAsync(p.model).then((g) => {
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const textured = [o.material].flat().some((m) => m?.map);
        if (textured) {
          for (const m of [o.material].flat()) if (m.map) m.map.anisotropy = 8;
        } else {
          linearize(o.geometry);
          o.material = pieceMat;
        }
        if (!o.geometry.getAttribute("normal")) o.geometry.computeVertexNormals();
        o.castShadow = true;
        o.receiveShadow = true;
      });
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene, true);
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      g.scene.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
      const f = p.fit || { w: p.widthIn, h: p.heightIn, d: p.widthIn };
      const sH = (f.h * IN) / size.y;
      const sF = (Math.max(f.w, f.d) * IN) / Math.max(size.x, size.z);
      const root = new THREE.Group();
      root.add(g.scene);
      root.scale.setScalar(Math.sqrt(sH * sF));
      root.updateMatrixWorld(true);
      root.userData.size = new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
      return root;
    }));
  }
  return modelCache.get(p.id);
}

async function buildItem(p, x, z, yaw) {
  const tpl = await loadModel(p);
  const size = tpl.userData.size;
  const group = new THREE.Group();
  const model = tpl.clone(true);
  const blob = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.72 }));
  blob.scale.set(size.x * 1.12, 1, size.z * 1.12);
  blob.position.y = 0.002;
  blob.renderOrder = 1;
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.scale.set(size.x * 0.62 + 0.06, 1, size.z * 0.62 + 0.06);
  ring.position.y = 0.004;
  ring.visible = false;
  group.add(blob, ring, model);
  const item = { uid: ++uid, p, x, z, yaw, size, group, model, blob, ring, anim: null, baseScale: model.scale.x };
  group.userData.uid = item.uid;
  scene.add(group);
  place(item);
  return item;
}

function place(item) {
  item.group.position.set(item.x, 0, item.z);
  item.group.rotation.y = item.yaw * DEG;
  invalidate();
}

// A slot is where the front of a piece meets the floor in the photo, [x, y, yaw];
// the piece's centre sits half its depth further back along the view ray.
function slotToWorld([sx, sy, yaw], size) {
  const f = floorAt(sx, sy) || new THREE.Vector3(0, 0, -3);
  const d = new THREE.Vector3(f.x, 0, f.z).normalize();
  return { x: f.x + d.x * size.z * 0.5, z: f.z + d.z * size.z * 0.5, yaw: yaw ?? faceCamera(f.x, f.z) };
}
// Turn a piece about halfway towards the camera: natural, not posed.
const faceCamera = (x, z) => (Math.atan2(-x, -z) / DEG) * 0.5;

// ---------- render ----------
function loop(t) {
  requestAnimationFrame(loop);
  let animating = false;
  for (const item of state.items) {
    if (!item.anim) continue;
    const k = Math.min(1, (t - (item.anim.t0 ??= t)) / 520);
    const e = 1 - Math.pow(1 - k, 3);
    item.model.position.y = (1 - e) * 0.35;
    item.model.scale.setScalar(item.baseScale * (0.94 + 0.06 * e));
    item.blob.material.opacity = 0.72 * e;
    if (k >= 1) item.anim = null; else animating = true;
  }
  if (dirty || animating) {
    renderer.render(scene, camera);
    dirty = false;
    renderToolbar();
  }
}

function renderItems() {
  for (const item of state.items) item.ring.visible = state.selected === item.uid;
  $("emptyHint").hidden = state.items.length > 0;
  invalidate();
  renderToolbar();
  renderBar();
}

function renderToolbar() {
  const item = state.items.find((i) => i.uid === state.selected);
  toolbar.hidden = !item || stage.classList.contains("dragging");
  if (toolbar.hidden) return;
  const top = new THREE.Vector3(item.x, item.size.y + 0.05, item.z).project(camera);
  const W = stage.clientWidth, H = stage.clientHeight;
  const px = ((top.x + 1) / 2) * W, py = ((1 - top.y) / 2) * H;
  toolbar.style.left = Math.min(Math.max(4, px - toolbar.offsetWidth / 2), W - toolbar.offsetWidth - 4) + "px";
  toolbar.style.top = Math.max(4, py - 48) + "px";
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
  $("lensInput").value = state.room.focalMm;
  $("lensOut").textContent = state.room.focalMm + "mm";
}

function renderGrid() {
  $("grid").innerHTML = state.ranked
    .map(
      (p) => `<button class="product" data-id="${p.id}">
        <div class="ph"><img src="${p.image}" alt="" loading="lazy"><span class="badge3d">3D</span></div>
        <div class="meta">
          <div class="vendor">${p.vendor}</div>
          <div class="name">${p.name}</div>
          <div class="row"><span>${fmt(p.price)}</span><span class="dims">${Math.round(p.widthIn)}″W · ${Math.round(p.heightIn)}″H</span></div>
          <div class="why">${p.reason}</div>
        </div>
      </button>`,
    )
    .join("");
}

// ---------- actions ----------
async function addProduct(p, at, { animate = true } = {}) {
  const tpl = await loadModel(p);
  const w = at && "x" in at ? at : slotToWorld(at || nextSpot(p), tpl.userData.size);
  const item = await buildItem(p, w.x, w.z, w.yaw);
  if (animate) item.anim = {};
  state.items.push(item);
  state.selected = item.uid;
  renderItems();
  return item;
}

function nextSpot(p) {
  const spots = state.room.slots?.[p.category] || [];
  const taken = state.items.filter((i) => i.p.category === p.category).length;
  if (taken < spots.length) return spots[taken];
  const h = state.room.horizon;
  return [0.5 + ((state.items.length % 3) - 1) * 0.18, h + (1 - h) * 0.6, null];
}

function removeItem(item) {
  scene.remove(item.group);
  item.blob.material.dispose();
  item.ring.material.dispose();
  state.items = state.items.filter((i) => i !== item);
  if (state.selected === item.uid) state.selected = null;
}
const clearItems = () => [...state.items].forEach(removeItem);

async function styleRoom() {
  clearItems();
  renderItems();
  // one piece per category the room has a spot for; a category with two spots
  // gets a matching pair. Farthest spots first so the room builds back to front.
  const slots = state.room.slots;
  // Spots of one category take the best-ranked pieces in turn, so two chair
  // spots get two different chairs when there are two.
  const placements = LOOK.filter((c) => slots[c])
    .flatMap((c) => {
      const pieces = state.ranked.filter((p) => p.category === c);
      return pieces.length ? slots[c].map((spot, i) => ({ p: pieces[i % pieces.length], spot })) : [];
    })
    .sort((a, b) => a.spot[1] - b.spot[1]);
  await Promise.all(placements.map(({ p }) => loadModel(p)));
  for (const { p, spot } of placements) {
    await addProduct(p, spot);
    await new Promise((r) => setTimeout(r, 280));
  }
  state.selected = null;
  renderItems();
  const total = placements.reduce((s, { p }) => s + p.price, 0);
  toast(`Styled with ${placements.length} pieces picked for this room · ${fmt(total)}`);
}

async function loadRoom(room, { restore } = {}) {
  state.room = { ...UPLOAD_DEFAULTS, ...room };
  clearItems();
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
  setupCamera();
  const preload = Promise.all(state.catalog.map(loadModel));
  await scan(preload);
  state.read = readRoom(roomImg, state.room.horizon);
  state.ranked = recommend(state.read, state.catalog);
  applyLight();
  renderRead();
  renderGrid();
  if (restore) await restore();
  renderItems();
}

// The read itself takes a few ms; the short sequence shows what it does while
// the 3D models load.
async function scan(work) {
  const steps = ["Reading light and colour", "Matching the camera to the photo", `Loading ${state.catalog.length} pieces in 3D`];
  const box = $("scan"), list = $("scanSteps");
  box.hidden = false;
  list.innerHTML = "";
  for (const s of steps) {
    const li = document.createElement("div");
    li.textContent = s + "…";
    list.appendChild(li);
    await new Promise((r) => setTimeout(r, 450));
    if (s === steps.at(-1)) await work;
    li.classList.add("done");
  }
  await new Promise((r) => setTimeout(r, 220));
  box.hidden = true;
}

// ---------- pointer: select, drag on the floor, wheel to rotate ----------
function pick(e) {
  const [nx, ny] = eventXY(e);
  raycaster.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), camera);
  const hits = raycaster.intersectObjects(state.items.map((i) => i.model), true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && o.userData.uid == null) o = o.parent;
  return state.items.find((i) => i.uid === o?.userData.uid) || null;
}

let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  const item = pick(e);
  state.selected = item?.uid ?? null;
  if (item) {
    e.preventDefault();
    const f = floorAt(...eventXY(e)) || new THREE.Vector3(item.x, 0, item.z);
    drag = { item, dx: item.x - f.x, dz: item.z - f.z };
    canvas.setPointerCapture(e.pointerId);
    stage.classList.add("dragging");
  }
  renderItems();
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) {
    canvas.style.cursor = pick(e) ? "grab" : "";
    return;
  }
  const f = floorAt(...eventXY(e));
  if (!f) return;
  const { item } = drag;
  item.x = f.x + drag.dx;
  item.z = Math.min(-0.6, f.z + drag.dz); // stay in front of the camera
  place(item);
});
const endDrag = () => {
  if (!drag) return;
  drag = null;
  stage.classList.remove("dragging");
  renderItems();
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("wheel", (e) => {
  const item = pick(e);
  if (!item) return;
  e.preventDefault();
  state.selected = item.uid;
  item.yaw += Math.sign(e.deltaY) * 7.5;
  place(item);
  renderItems();
}, { passive: false });

function toolbarAction(act) {
  const item = state.items.find((i) => i.uid === state.selected);
  if (!item) return;
  if (act === "left") item.yaw += 15;
  if (act === "right") item.yaw -= 15;
  if (act === "remove") removeItem(item);
  else place(item);
  renderItems();
}

// ---------- export / share ----------
async function exportImage() {
  const W = roomImg.naturalWidth, H = roomImg.naturalHeight;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(roomImg, 0, 0, W, H);
  // re-render the 3D layer at the photo's full resolution, without selection
  state.items.forEach((i) => (i.ring.visible = false));
  const pr = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2());
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.render(scene, camera);
  ctx.drawImage(canvas, 0, 0, W, H);
  renderer.setPixelRatio(pr);
  renderer.setSize(size.x, size.y, false);
  renderItems();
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
    .map((i) => [i.p.id, i.x.toFixed(2), i.z.toFixed(2), Math.round(i.yaw)].join("~"))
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
  const restore = async () => {
    for (const part of (params.get("items") || "").split(",").filter(Boolean)) {
      const [id, x, z, yaw] = part.split("~");
      const p = state.catalog.find((c) => c.id === id);
      if (p) await addProduct(p, { x: +x, z: +z, yaw: +yaw || 0 }, { animate: false });
    }
    state.selected = null;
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
  toastTimer = setTimeout(() => (t.hidden = true), 3400);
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
  const all = await (await fetch("catalog.json")).json();
  state.catalog = PIECES.map((id) => all.find((p) => p.id === id)).filter(Boolean)
    .map((p) => ({ ...p, model: `models/${p.id}.glb` }));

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

  $("grid").addEventListener("click", (e) => {
    const b = e.target.closest(".product");
    if (b) addProduct(state.catalog.find((p) => p.id === b.dataset.id));
  });
  $("styleBtn").addEventListener("click", styleRoom);

  toolbar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b && b.dataset.act !== "open") toolbarAction(b.dataset.act);
  });
  $("placed").addEventListener("click", (e) => {
    const u = +e.target.dataset.uid;
    if (u) { state.selected = u; renderItems(); }
  });
  document.addEventListener("keydown", (e) => {
    if (!state.selected || e.target.closest("input")) return;
    if (e.key === "Delete" || e.key === "Backspace") toolbarAction("remove");
    if (e.key === "q" || e.key === "[") toolbarAction("left");
    if (e.key === "e" || e.key === "]") toolbarAction("right");
  });

  const showHorizon = (on) => $("horizon").classList.toggle("show", on);
  $("horizonInput").addEventListener("input", (e) => {
    state.room.horizon = +e.target.value;
    $("horizon").style.top = state.room.horizon * 100 + "%";
    showHorizon(true);
    setupCamera();
  });
  $("camInput").addEventListener("input", (e) => {
    state.room.cameraHeightIn = +e.target.value;
    $("camOut").textContent = e.target.value + "″";
    setupCamera();
  });
  $("lensInput").addEventListener("input", (e) => {
    state.room.focalMm = +e.target.value;
    $("lensOut").textContent = e.target.value + "mm";
    setupCamera();
  });
  $("horizonInput").addEventListener("change", () => setTimeout(() => showHorizon(false), 900));
  document.querySelector(".calibrate").addEventListener("toggle", (e) => {
    $("horizon").style.top = state.room.horizon * 100 + "%";
    showHorizon(e.target.open);
  });
  $("lightInput").addEventListener("change", (e) => { state.matchLight = e.target.checked; applyLight(); });

  const before = (on) => stage.classList.toggle("before", on);
  $("compareBtn").addEventListener("pointerdown", () => before(true));
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => $("compareBtn").addEventListener(ev, () => before(false)));
  $("downloadBtn").addEventListener("click", exportImage);
  $("shareBtn").addEventListener("click", shareLink);
  $("shopBtn").addEventListener("click", openShop);
  new ResizeObserver(() => state.room && setupCamera()).observe(stage);
  requestAnimationFrame(loop);

  const fromHash = restoreFromHash();
  if (fromHash) await loadRoom(fromHash.room, { restore: fromHash.restore });
  else await loadRoom(SAMPLE_ROOMS[0]);
}

init();

// handy for calibrating sample rooms from the console
window.roomPreview = { state, floorAt, camera };
