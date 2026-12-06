/**
 * A CAD file a product team has first (STEP, IGES, a FreeCAD document) turned into a GLB the film engine loads,
 * by FreeCAD's command line (FreeCADCmd, LGPL) run as a separate program when this machine has it. The factory never
 * ships or installs FreeCAD: without it the owner is asked for a GLB or USDZ export, which every CAD tool writes.
 *
 *   cadToGlb("in/part.step", "brand/part.glb")   // the GLB's path, or throws the plain reason
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { resolveBin } = require("../opus");
const { removeTree } = require("../cleanup");

/** The CAD files this reads (SolidWorks' own .sldprt is closed: its owners export STEP). */
const CAD_FILE = /\.(step|stp|iges|igs|brep|fcstd)$/i;

// (FreeCAD's Import module reads the CAD file and writes glTF through OpenCASCADE, the shapes' colours kept. Without a
// GUI nothing has meshed the shapes, and the writer then writes a glTF with no mesh: each is tessellated first, at a
// thousandth of its own size)
const SCRIPT = `import os, FreeCAD, Import
doc = FreeCAD.newDocument("cad")
Import.insert(os.environ["CF_CAD_IN"], doc.Name)
doc.recompute()
shapes = [o for o in doc.Objects if hasattr(o, "Shape") and not o.Shape.isNull() and not o.InList]
for o in shapes:
    o.Shape.tessellate(max(o.Shape.BoundBox.DiagonalLength, 1e-6) / 1000.0)
Import.export(shapes, os.environ["CF_CAD_OUT"])
`;

/** How many meshes the GLB `file` holds (0 for one that is not a GLB, or holds none). */
function meshesIn(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) return 0;
    return (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8")).meshes || []).length;
  } catch {
    return 0;
  }
}

/** FreeCAD's command line on this machine (on PATH, or where its Windows installer puts it), or null. */
function freecad() {
  if (process.platform === "win32") {
    const found = ["FreeCADCmd", "freecadcmd"].map((b) => resolveBin(b)).find((b) => path.isAbsolute(b) && fs.existsSync(b));
    if (found) return found;
    // (an install for all users goes to Program Files, a per-user one, no admin needed, to %LOCALAPPDATA%\Programs)
    const roots = [process.env.ProgramFiles || "C:\\Program Files", process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")].filter(Boolean);
    const dirs = roots.flatMap((root) => {
      try { return fs.readdirSync(root).filter((d) => /^FreeCAD/i.test(d)).sort().reverse().map((d) => path.join(root, d)); } catch { return []; }
    });
    return dirs.map((d) => path.join(d, "bin", "FreeCADCmd.exe")).find((f) => fs.existsSync(f)) || null;
  }
  return ["freecadcmd", "FreeCADCmd"].find((b) => spawnSync(b, ["--version"], { stdio: "ignore", timeout: 30000 }).status === 0) || null;
}

/** `file` (a CAD file) as the GLB `out`, through FreeCAD (`bin`, default the machine's); throws the reason it could not. */
function cadToGlb(file, out, { bin = freecad(), timeoutMs = 300000 } = {}) {
  if (!CAD_FILE.test(file)) throw new Error(`${path.basename(file)} is not a CAD file (STEP, IGES, BREP or a FreeCAD document)`);
  if (!bin) throw new Error("a CAD file is turned into a 3D model by FreeCAD, which this computer does not have: export it as GLB (or USDZ) from your CAD tool and send that");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-"));
  try {
    const script = path.join(dir, "to-glb.py");
    fs.writeFileSync(script, SCRIPT);
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    // (a .cmd shim runs through the shell, quoted: Node will not start one without it)
    const shim = /\.(cmd|bat)$/i.test(bin);
    const r = spawnSync(shim ? `"${bin}"` : bin, [shim ? `"${script}"` : script], { shell: shim, env: { ...process.env, CF_CAD_IN: path.resolve(file), CF_CAD_OUT: path.resolve(out) }, encoding: "utf8", timeout: timeoutMs, windowsHide: true });
    if (r.status !== 0 || !meshesIn(out)) throw new Error(`FreeCAD could not turn ${path.basename(file)} into a model (${String(r.stderr || r.stdout || r.error?.message || "no output").trim().split("\n").pop().slice(0, 160)}): export it as GLB from your CAD tool and send that`);
    return out;
  } finally {
    removeTree(dir);
  }
}

module.exports = { cadToGlb, freecad, CAD_FILE };
