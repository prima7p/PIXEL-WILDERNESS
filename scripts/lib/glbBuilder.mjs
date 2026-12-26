/**
 * Pure Node.js glTF 2.0 Binary (`.glb`) + Pixel-Art PNG Atlas Builder.
 * Zero external dependencies — uses only Node's built-in `zlib`.
 */
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0;
    rgba.copy(raw, rowOff + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

export function hexToRgba(hex, alpha = 255) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}

export class PixelAtlas {
  constructor(gridCols = 4, tileSize = 16) {
    this.gridCols = gridCols;
    this.tileSize = tileSize;
    this.width = gridCols * tileSize;
    this.height = gridCols * tileSize;
    this.rgba = Buffer.alloc(this.width * this.height * 4, 255);
    this.tiles = new Map();
    this.nextIndex = 0;
  }

  defineTile(name, paintFn) {
    const idx = this.nextIndex++;
    if (idx >= this.gridCols * this.gridCols) {
      throw new Error(`PixelAtlas capacity exceeded (${this.gridCols}x${this.gridCols}) adding "${name}"`);
    }
    const col = idx % this.gridCols;
    const row = Math.floor(idx / this.gridCols);
    const ox = col * this.tileSize;
    const oy = row * this.tileSize;
    const S = this.tileSize;

    const px = (x, y, w, h, hex, a = 255) => {
      const [r, g, b, al] = hexToRgba(hex, a);
      const x0 = Math.max(0, Math.floor(x));
      const y0 = Math.max(0, Math.floor(y));
      const x1 = Math.min(S, Math.floor(x + w));
      const y1 = Math.min(S, Math.floor(y + h));
      for (let py = y0; py < y1; py++) {
        for (let px2 = x0; px2 < x1; px2++) {
          const off = ((oy + py) * this.width + (ox + px2)) * 4;
          this.rgba[off] = r;
          this.rgba[off + 1] = g;
          this.rgba[off + 2] = b;
          this.rgba[off + 3] = al;
        }
      }
    };

    const fill = (hex) => px(0, 0, S, S, hex);
    const noise = (colors, seed = 17) => {
      let s = seed;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          s = (s * 1103515245 + 12345) & 0x7fffffff;
          px(x, y, 1, 1, colors[s % colors.length]);
        }
      }
    };
    const border = (hex) => {
      px(0, 0, S, 1, hex);
      px(0, S - 1, S, 1, hex);
      px(0, 0, 1, S, hex);
      px(S - 1, 0, 1, S, hex);
    };

    paintFn({ px, fill, noise, border, S });

    const eps = 0.05 / this.width;
    this.tiles.set(name, {
      u0: col / this.gridCols + eps,
      u1: (col + 1) / this.gridCols - eps,
      v0: row / this.gridCols + eps,
      v1: (row + 1) / this.gridCols - eps
    });
    return name;
  }

  getUV(name) {
    const uv = this.tiles.get(name);
    if (!uv) throw new Error(`Unknown pixel tile "${name}"`);
    return uv;
  }

  toPNG() {
    return encodePNG(this.width, this.height, this.rgba);
  }
}

export function eulerXYZToQuat(rx, ry, rz) {
  const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
  const x = sx * cy * cz + cx * sy * sz;
  const y = cx * sy * cz - sx * cy * sz;
  const z = cx * cy * sz + sx * sy * cz;
  const w = cx * cy * cz - sx * sy * sz;
  const len = Math.hypot(x, y, z, w) || 1;
  return [x / len, y / len, z / len, w / len];
}

/**
 * Smooth easing & keyframe curve baker for fluid glTF 2.0 motion.
 * Samples `evalFn(u)` across `u in [0, 1]` over `steps` intervals to produce
 * silky-smooth anticipation, follow-through, squash-and-stretch, and seamless loops.
 */
export function bakeTrack(node, path, duration, steps, evalFn) {
  const times = [];
  const values = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    times.push(Number((u * duration).toFixed(4)));
    values.push(evalFn(u));
  }
  return { node, path, times, values };
}

export function easeInOut(t) {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export function easeOutBack(t) {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

/** Smooth bell pulse peaking at `center` with half-width `width`. */
export function bell(u, center, width) {
  const d = Math.abs(u - center) / Math.max(0.0001, width);
  if (d >= 1) return 0;
  return 0.5 * (1 + Math.cos(d * Math.PI));
}

export class MeshAccumulator {
  constructor(atlas, materialIndex = 0) {
    this.atlas = atlas;
    this.materialIndex = materialIndex;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.indices = [];
  }

  addBox(w, h, d, cx = 0, cy = 0, cz = 0, faces = 'default', rot = [0, 0, 0]) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const resolveTile = (faceName) => {
      if (typeof faces === 'string') return faces;
      return faces[faceName] || (faceName !== 'top' && faceName !== 'bottom' ? faces.side : null) || faces.all || Object.values(faces)[0];
    };

    const [rx, ry, rz] = rot;
    const hasRot = rx !== 0 || ry !== 0 || rz !== 0;
    const cxR = Math.cos(rx), sxR = Math.sin(rx);
    const cyR = Math.cos(ry), syR = Math.sin(ry);
    const czR = Math.cos(rz), szR = Math.sin(rz);

    const rotVec = (x, y, z) => {
      if (!hasRot) return [x, y, z];
      const y1 = y * cxR - z * sxR;
      const z1 = y * sxR + z * cxR;
      const x2 = x * cyR + z1 * syR;
      const z2 = -x * syR + z1 * cyR;
      return [x2 * czR - y1 * szR, x2 * szR + y1 * czR, z2];
    };

    const faceDefs = [
      { name: 'front', n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
      { name: 'back', n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
      { name: 'right', n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
      { name: 'left', n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
      { name: 'top', n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
      { name: 'bottom', n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] }
    ];

    for (const f of faceDefs) {
      const uv = this.atlas.getUV(resolveTile(f.name));
      const baseVertex = this.positions.length / 3;
      const [nx, ny, nz] = rotVec(f.n[0], f.n[1], f.n[2]);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const uvCoords = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];

      for (let i = 0; i < 4; i++) {
        const [vx, vy, vz] = rotVec(f.v[i][0], f.v[i][1], f.v[i][2]);
        this.positions.push(vx + cx, vy + cy, vz + cz);
        this.normals.push(nx / nLen, ny / nLen, nz / nLen);
        this.uvs.push(uvCoords[i][0], uvCoords[i][1]);
      }
      this.indices.push(baseVertex, baseVertex + 1, baseVertex + 2, baseVertex, baseVertex + 2, baseVertex + 3);
    }
  }
}

export class GLBModelBuilder {
  constructor(name, atlas) {
    this.name = name;
    this.atlas = atlas;
    this.materials = [
      {
        name: `${name}_matte`,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.04,
          roughnessFactor: 0.92
        }
      }
    ];
    this.nodes = [];
    this.rootChildren = [];
    this.animations = [];
  }

  addEmissiveMaterial(matName, emissiveFactor = [1, 0.7, 0.2]) {
    const idx = this.materials.length;
    this.materials.push({
      name: matName,
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0.0,
        roughnessFactor: 0.85
      },
      emissiveTexture: { index: 0 },
      emissiveFactor
    });
    return idx;
  }

  addTranslucentMaterial(matName, alpha = 0.84) {
    const idx = this.materials.length;
    this.materials.push({
      name: matName,
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        baseColorFactor: [1, 1, 1, alpha],
        metallicFactor: 0.0,
        roughnessFactor: 0.65
      },
      alphaMode: 'BLEND'
    });
    return idx;
  }

  addNode({ name, parent = null, translation = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1], primitives = [] }) {
    const nodeIdx = this.nodes.length;
    this.nodes.push({
      name,
      translation,
      rotation: eulerXYZToQuat(rotation[0], rotation[1], rotation[2]),
      scale,
      children: [],
      primitives
    });
    if (parent === null) this.rootChildren.push(nodeIdx);
    else this.nodes[parent].children.push(nodeIdx);
    return nodeIdx;
  }

  mesh(materialIndex = 0) {
    return new MeshAccumulator(this.atlas, materialIndex);
  }

  addAnimation(clipName, tracks) {
    this.animations.push({ name: clipName, tracks });
  }

  buildGLB() {
    const binChunks = [];
    let binOffset = 0;

    const appendBin = (buffer) => {
      const pad = (4 - (binOffset % 4)) % 4;
      if (pad > 0) {
        binChunks.push(Buffer.alloc(pad));
        binOffset += pad;
      }
      const offset = binOffset;
      binChunks.push(buffer);
      binOffset += buffer.length;
      return { offset, length: buffer.length };
    };

    const bufferViews = [];
    const accessors = [];

    const addBufferView = (buf, target) => {
      const { offset, length } = appendBin(buf);
      const idx = bufferViews.length;
      const bv = { buffer: 0, byteOffset: offset, byteLength: length };
      if (target !== undefined) bv.target = target;
      bufferViews.push(bv);
      return idx;
    };

    const addAccessor = (typedArray, componentType, type, target, computeMinMax = false) => {
      const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
      const bvIdx = addBufferView(buf, target);
      const components = type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : 4;
      const count = typedArray.length / components;
      const acc = { bufferView: bvIdx, componentType, count, type };
      if (computeMinMax && count > 0) {
        const min = new Array(components).fill(Infinity);
        const max = new Array(components).fill(-Infinity);
        for (let i = 0; i < count; i++) {
          for (let c = 0; c < components; c++) {
            const v = typedArray[i * components + c];
            if (v < min[c]) min[c] = v;
            if (v > max[c]) max[c] = v;
          }
        }
        acc.min = min;
        acc.max = max;
      }
      const idx = accessors.length;
      accessors.push(acc);
      return idx;
    };

    const pngBuf = this.atlas.toPNG();
    const imgBvIdx = addBufferView(pngBuf);

    const gltfMeshes = [];
    const gltfNodes = [];

    for (const n of this.nodes) {
      const gn = { name: n.name };
      if (n.translation.some((v) => v !== 0)) gn.translation = n.translation;
      if (n.rotation[0] !== 0 || n.rotation[1] !== 0 || n.rotation[2] !== 0 || n.rotation[3] !== 1) gn.rotation = n.rotation;
      if (n.scale.some((v) => v !== 1)) gn.scale = n.scale;
      if (n.children.length > 0) gn.children = n.children;

      const validPrims = n.primitives.filter((p) => p && p.positions.length > 0);
      if (validPrims.length > 0) {
        const primDefs = validPrims.map((p) => {
          const posAcc = addAccessor(new Float32Array(p.positions), 5126, 'VEC3', 34962, true);
          const normAcc = addAccessor(new Float32Array(p.normals), 5126, 'VEC3', 34962, false);
          const uvAcc = addAccessor(new Float32Array(p.uvs), 5126, 'VEC2', 34962, false);
          const maxIdx = p.positions.length / 3;
          const idxArr = maxIdx > 65535 ? new Uint32Array(p.indices) : new Uint16Array(p.indices);
          const idxAcc = addAccessor(idxArr, maxIdx > 65535 ? 5125 : 5123, 'SCALAR', 34963, false);
          return {
            attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc },
            indices: idxAcc,
            material: p.materialIndex
          };
        });
        const meshIdx = gltfMeshes.length;
        gltfMeshes.push({ name: `${n.name}_mesh`, primitives: primDefs });
        gn.mesh = meshIdx;
      }
      gltfNodes.push(gn);
    }

    const gltfAnimations = [];
    for (const anim of this.animations) {
      const channels = [];
      const samplers = [];
      for (const track of anim.tracks) {
        const inputAcc = addAccessor(new Float32Array(track.times), 5126, 'SCALAR', undefined, true);
        let outputAcc;
        if (track.path === 'rotation') {
          const flat = [];
          let prev = null;
          for (const e of track.values) {
            const q = eulerXYZToQuat(e[0], e[1], e[2]);
            // Ensure shortest-arc quaternion continuity between adjacent keyframes
            if (prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0) {
              q[0] = -q[0]; q[1] = -q[1]; q[2] = -q[2]; q[3] = -q[3];
            }
            prev = q;
            flat.push(q[0], q[1], q[2], q[3]);
          }
          outputAcc = addAccessor(new Float32Array(flat), 5126, 'VEC4', undefined, false);
        } else {
          // Handles both `translation` and `scale` (VEC3)
          const flat = [];
          for (const v of track.values) flat.push(v[0], v[1], v[2]);
          outputAcc = addAccessor(new Float32Array(flat), 5126, 'VEC3', undefined, false);
        }
        const samplerIdx = samplers.length;
        samplers.push({ input: inputAcc, output: outputAcc, interpolation: 'LINEAR' });
        channels.push({ sampler: samplerIdx, target: { node: track.node, path: track.path } });
      }
      if (channels.length > 0) gltfAnimations.push({ name: anim.name, channels, samplers });
    }

    const binPad = (4 - (binOffset % 4)) % 4;
    if (binPad > 0) {
      binChunks.push(Buffer.alloc(binPad));
      binOffset += binPad;
    }
    const binData = Buffer.concat(binChunks);

    const gltf = {
      asset: { version: '2.0', generator: 'Pixel Wilderness Voxel GLB Builder' },
      scene: 0,
      scenes: [{ name: this.name, nodes: this.rootChildren }],
      nodes: gltfNodes,
      meshes: gltfMeshes,
      materials: this.materials,
      textures: [{ sampler: 0, source: 0 }],
      samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
      images: [{ name: `${this.name}_atlas`, bufferView: imgBvIdx, mimeType: 'image/png' }],
      accessors,
      bufferViews,
      buffers: [{ byteLength: binData.length }]
    };
    if (gltfAnimations.length > 0) gltf.animations = gltfAnimations;

    const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
    const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
    const jsonChunk = jsonPad > 0 ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;

    const totalLen = 12 + 8 + jsonChunk.length + 8 + binData.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(totalLen, 8);

    const jsonHeader = Buffer.alloc(8);
    jsonHeader.writeUInt32LE(jsonChunk.length, 0);
    jsonHeader.writeUInt32LE(0x4e4f534a, 4);

    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binData.length, 0);
    binHeader.writeUInt32LE(0x004e4942, 4);

    return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binData]);
  }
}

export function addCommonTiles(atlas) {
  atlas.defineTile('bark', ({ fill, px, S }) => {
    fill('#6b4124');
    for (let x = 0; x < S; x += 3) {
      px(x, 0, 1, S, '#452814');
      px(x + 1, (x * 5) % 10, 1, 6, '#8c5834');
    }
    px(2, 4, 2, 3, '#331c0d');
    px(10, 11, 2, 3, '#331c0d');
  });
  atlas.defineTile('log_end', ({ fill, px, border }) => {
    fill('#cfa06b');
    border('#4a2b16');
    px(2, 2, 12, 12, '#b8824d');
    px(4, 4, 8, 8, '#d9ad79');
    px(6, 6, 4, 4, '#9c6838');
    px(7, 7, 2, 2, '#6b4124');
  });
  atlas.defineTile('plank', ({ fill, px, S }) => {
    fill('#9c6838');
    for (let y = 0; y < S; y += 4) {
      px(0, y, S, 1, '#57351a');
      px(0, y + 1, S, 1, '#bf854d');
      px(((y * 3 + 6) % 14) + 1, y, 1, 4, '#57351a');
    }
  });
  atlas.defineTile('stone', ({ fill, px, S }) => {
    fill('#7b8391');
    for (let y = 0; y < S; y += 4) {
      px(0, y, S, 1, '#464c57');
      px(0, y + 1, S, 1, '#a4adbd');
      const off = y % 8 === 0 ? 0 : 4;
      for (let x = off; x < S; x += 8) px(x, y, 1, 4, '#464c57');
    }
  });
  atlas.defineTile('dark_stone', ({ fill, px, S }) => {
    fill('#474d59');
    for (let y = 0; y < S; y += 4) {
      px(0, y, S, 1, '#262a33');
      px(0, y + 1, S, 1, '#687182');
      const off = y % 8 === 0 ? 2 : 6;
      for (let x = off; x < S; x += 8) px(x, y, 1, 4, '#262a33');
    }
  });
  atlas.defineTile('gold', ({ fill, px, border }) => {
    fill('#eab308');
    border('#854d0e');
    px(2, 2, 10, 4, '#fde047');
    px(3, 3, 4, 2, '#fef9c3');
    px(10, 10, 4, 4, '#ca8a04');
  });
  atlas.defineTile('iron', ({ fill, px, border }) => {
    fill('#94a3b8');
    border('#334155');
    px(2, 2, 10, 4, '#cbd5e1');
    px(3, 3, 4, 2, '#f8fafc');
    px(9, 10, 5, 4, '#64748b');
  });
  atlas.defineTile('obsidian', ({ fill, px }) => {
    fill('#1f2430');
    px(0, 0, 16, 2, '#333b4d');
    px(0, 13, 16, 3, '#10131a');
    px(3, 5, 4, 4, '#2d3445');
  });
}
