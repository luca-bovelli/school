/** Feature-test renderable/filterable half-float textures. Unsupported browsers retain
 * the dense sRGB kernel; this changes storage and work, never the requested blur radius.
 */
export function linearBlurType(gl: WebGLRenderingContext): number | undefined {
  const half = gl.getExtension("OES_texture_half_float");
  if (
    !half ||
    !gl.getExtension("OES_texture_half_float_linear") ||
    !gl.getExtension("EXT_color_buffer_half_float")
  )
    return;
  const texture = gl.createTexture(),
    frame = gl.createFramebuffer();
  try {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      2,
      2,
      0,
      gl.RGBA,
      half.HALF_FLOAT_OES,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE)
      return half.HALF_FLOAT_OES;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(texture);
  }
}
