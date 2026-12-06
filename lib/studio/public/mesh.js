// The brand's one colour, as on the sales site: a slow purple mesh with grain, drawn live on the GPU by Paper Shaders'
// MeshGradient (Apache-2.0, vendor/paper-shaders, v0.0.81, its LICENSE and NOTICE beside it). Any element marked
// data-mesh gets one, at most MAX at once (the first in the page); the CSS mesh under it (.purple-mesh, app.css) is
// what shows before WebGL starts, without WebGL, past MAX, and it is all that shows when motion is reduced.
import { ShaderMount } from "./vendor/paper-shaders/shader-mount.js";
import { meshGradientFragmentShader } from "./vendor/paper-shaders/shaders/mesh-gradient.js";
import { getShaderColorFromString } from "./vendor/paper-shaders/get-shader-color-from-string.js";

const MAX = 3;
const PURPLES = ["#12052E", "#3B0F8C", "#6D28D9", "#A855F7", "#E9D5FF"];
const UNIFORMS = {
  u_colors: PURPLES.map(getShaderColorFromString), u_colorsCount: PURPLES.length,
  u_distortion: 0.85, u_swirl: 0.55, u_grainMixer: 0.12, u_grainOverlay: 0.18,
  // (the library's object sizing defaults: fit contain, no rotation, scale 1, centred)
  u_fit: 1, u_rotation: 0, u_scale: 1, u_offsetX: 0, u_offsetY: 0, u_originX: 0.5, u_originY: 0.5, u_worldWidth: 0, u_worldHeight: 0,
};
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
const mounts = new Map();

function sync() {
  for (const [el, mount] of mounts) if (!el.isConnected || still.matches) { mount.dispose(); mount.gl?.getExtension("WEBGL_lose_context")?.loseContext(); el.querySelector(":scope > canvas")?.remove(); mounts.delete(el); }
  if (still.matches) return;
  for (const el of document.querySelectorAll("[data-mesh]")) {
    if (mounts.size >= MAX) break;
    if (mounts.has(el)) continue;
    // (each panel starts at its own frame, so two on one page never look alike)
    try { mounts.set(el, new ShaderMount(el, meshGradientFragmentShader, UNIFORMS, undefined, 0.22, (mounts.size + 1) * 4000)); } catch { return; /* no WebGL: the CSS mesh stays */ }
  }
}
let queued = false;
new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; sync(); }); } }).observe(document.body, { childList: true, subtree: true });
still.addEventListener("change", sync);
sync();
