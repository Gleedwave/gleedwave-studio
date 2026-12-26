/**
 * Minimal, dependency-free GLB helpers for scripts/upload-stage-models-r2.mjs.
 *
 *  - parseGlb / buildGlb  : read & write glTF-Binary 2.0 containers
 *  - makeSelfContained    : embeds relative external images (e.g. Kenney's
 *                           "Textures/colormap.png") into the BIN chunk so every
 *                           uploaded .glb is a single, CORS-friendly R2 object
 *  - validateForStage     : rejects models that Studio's lazy GLTFLoader can't
 *                           decode (Draco / Meshopt / Basis need extra decoders)
 */

const GLB_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** Extensions GLTFLoader decodes natively with no extra decoder wiring. */
const SUPPORTED_EXTENSIONS = new Set([
  'KHR_materials_unlit',
  'KHR_materials_emissive_strength',
  'KHR_materials_clearcoat',
  'KHR_materials_transmission',
  'KHR_materials_volume',
  'KHR_materials_ior',
  'KHR_materials_specular',
  'KHR_materials_sheen',
  'KHR_materials_iridescence',
  'KHR_materials_anisotropy',
  'KHR_materials_pbrSpecularGlossiness',
  'KHR_texture_transform',
  'KHR_mesh_quantization',
  'KHR_lights_punctual',
]);

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export function isGlb(buf) {
  return buf.length >= 20 && buf.readUInt32LE(0) === GLB_MAGIC;
}

export function parseGlb(buf) {
  if (!isGlb(buf)) throw new Error('not a glTF-Binary file');
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`unsupported GLB version ${version}`);
  const total = Math.min(buf.readUInt32LE(8), buf.length);
  let offset = 12;
  let json = null;
  let bin = null;
  while (offset + 8 <= total) {
    const len = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + len;
    if (end > buf.length) throw new Error('truncated GLB chunk');
    if (type === CHUNK_JSON && json === null) {
      json = JSON.parse(buf.subarray(start, end).toString('utf8'));
    } else if (type === CHUNK_BIN && bin === null) {
      bin = buf.subarray(start, end);
    }
    offset = end;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  return { json, bin };
}

function pad4(buf, fill) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem, fill)]);
}

export function buildGlb(json, bin) {
  const jsonBuf = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binBuf = bin && bin.length > 0 ? pad4(bin, 0) : null;
  const total = 12 + 8 + jsonBuf.length + (binBuf ? 8 + binBuf.length : 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  let o = 12;
  out.writeUInt32LE(jsonBuf.length, o);
  out.writeUInt32LE(CHUNK_JSON, o + 4);
  jsonBuf.copy(out, o + 8);
  o += 8 + jsonBuf.length;
  if (binBuf) {
    out.writeUInt32LE(binBuf.length, o);
    out.writeUInt32LE(CHUNK_BIN, o + 4);
    binBuf.copy(out, o + 8);
  }
  return out;
}

/**
 * Returns { ok:true } or { ok:false, reason }.
 */
export function validateForStage(json) {
  const required = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
  for (const ext of required) {
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      return { ok: false, reason: `requires unsupported extension ${ext}` };
    }
  }
  if (!Array.isArray(json.meshes) || json.meshes.length === 0) {
    return { ok: false, reason: 'contains no meshes' };
  }
  for (const [i, b] of (json.buffers ?? []).entries()) {
    if (b.uri && !String(b.uri).startsWith('data:')) {
      return { ok: false, reason: `buffer ${i} is an external file` };
    }
  }
  return { ok: true };
}

/**
 * Embeds relative image URIs into the GLB BIN chunk.
 * `resolveUri(uri)` must return a Buffer (or null if the file doesn't exist).
 * Returns { buffer, embedded } where `buffer` is the original bytes if nothing
 * needed embedding.
 */
export async function makeSelfContained(original, parsed, resolveUri) {
  const { json } = parsed;
  const images = Array.isArray(json.images) ? json.images : [];
  const external = images.filter((img) => img.uri && !String(img.uri).startsWith('data:'));
  if (external.length === 0) return { buffer: original, embedded: 0 };

  let bin = parsed.bin ? Buffer.from(parsed.bin) : Buffer.alloc(0);
  json.bufferViews = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  if (!Array.isArray(json.buffers) || json.buffers.length === 0) json.buffers = [{ byteLength: 0 }];

  const viewByUri = new Map();
  for (const img of external) {
    const uri = decodeURIComponent(String(img.uri));
    const ext = uri.slice(uri.lastIndexOf('.')).toLowerCase();
    const mime = MIME_BY_EXT[ext];
    if (!mime) throw new Error(`unsupported image type for ${uri}`);
    let viewIndex = viewByUri.get(uri);
    if (viewIndex === undefined) {
      const data = await resolveUri(uri);
      if (!data) throw new Error(`missing texture ${uri}`);
      const padded = pad4(bin, 0);
      bin = Buffer.concat([padded, data]);
      json.bufferViews.push({ buffer: 0, byteOffset: padded.length, byteLength: data.length });
      viewIndex = json.bufferViews.length - 1;
      viewByUri.set(uri, viewIndex);
    }
    delete img.uri;
    img.bufferView = viewIndex;
    img.mimeType = mime;
  }
  json.buffers[0].byteLength = pad4(bin, 0).length;
  return { buffer: buildGlb(json, bin), embedded: external.length };
}
