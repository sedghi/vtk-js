// Not part of the pull request: the rule used for its evidence.
//
// Emulates a vertex fetch that counts whole strides only, as Vulkan robust
// buffer access allows when each attribute is bound from its own offset: for
// an attribute at byte `offset` of a buffer of `size` bytes with `stride`,
// vertex v reads zeros when
//
//   v >= floor((size - offset) / stride)
//
// even when its bytes lie inside the buffer. Before each drawArrays this
// writes zeros over those bytes, draws, and puts the bytes back.
// `log` lists every attribute it zeroed.

function bytesOf(gl, type) {
  switch (type) {
    case gl.BYTE:
    case gl.UNSIGNED_BYTE:
      return 1;
    case gl.SHORT:
    case gl.UNSIGNED_SHORT:
    case gl.HALF_FLOAT:
      return 2;
    default:
      return 4;
  }
}

function attributeNames(gl) {
  const program = gl.getParameter(gl.CURRENT_PROGRAM);
  const names = {};
  if (!program) return names;
  const n = gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveAttrib(program, i);
    if (info) names[gl.getAttribLocation(program, info.name)] = info.name;
  }
  return names;
}

function zeroUnreadVertices(gl, first, count, log) {
  const patches = [];
  const previous = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
  const last = first + count - 1;
  let names = null;

  for (let i = 0; i < gl.getParameter(gl.MAX_VERTEX_ATTRIBS); i++) {
    if (
      !gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED) ||
      gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_DIVISOR)
    ) {
      continue;
    }
    const buffer = gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
    if (!buffer) continue;
    const attributeBytes =
      gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_SIZE) *
      bytesOf(gl, gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_TYPE));
    const stride =
      gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_STRIDE) || attributeBytes;
    const offset = gl.getVertexAttribOffset(i, gl.VERTEX_ATTRIB_ARRAY_POINTER);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const size = gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE);
    const records = Math.floor((size - offset) / stride);
    const zeroed = [];

    for (let v = Math.max(first, records); v <= last; v++) {
      const start = offset + v * stride;
      if (start + attributeBytes > size) continue;
      const saved = new Uint8Array(attributeBytes);
      gl.getBufferSubData(gl.ARRAY_BUFFER, start, saved);
      gl.bufferSubData(gl.ARRAY_BUFFER, start, new Uint8Array(attributeBytes));
      patches.push({ buffer, start, saved });
      zeroed.push(v);
    }
    if (zeroed.length) {
      names ??= attributeNames(gl);
      log.push({
        attribute: names[i] ?? i,
        offset,
        stride,
        bufferSize: size,
        count,
        zeroed,
      });
    }
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, previous);
  return patches;
}

/** Installs the emulation on every WebGL2 context. Returns its removal. */
export function installStrideRoundedVertexFetch(log = []) {
  const proto = WebGL2RenderingContext.prototype;
  const drawArrays = proto.drawArrays;

  proto.drawArrays = function strideRoundedDrawArrays(mode, first, count) {
    const patches =
      count > 0 ? zeroUnreadVertices(this, first, count, log) : [];
    drawArrays.call(this, mode, first, count);
    if (!patches.length) return;
    const previous = this.getParameter(this.ARRAY_BUFFER_BINDING);
    for (const { buffer, start, saved } of patches) {
      this.bindBuffer(this.ARRAY_BUFFER, buffer);
      this.bufferSubData(this.ARRAY_BUFFER, start, saved);
    }
    this.bindBuffer(this.ARRAY_BUFFER, previous);
  };

  return () => {
    proto.drawArrays = drawArrays;
  };
}
