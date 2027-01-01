const compiled = (gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader => {
  const shader = gl.createShader(kind) as WebGLShader;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader) ?? 'The shader would not compile');
  return shader;
};
export interface Program {
  readonly use: () => void;
  readonly at: (name: string) => WebGLUniformLocation | null;
}
/** Every program finds its inputs in the order they are named here, whichever of them it uses. */
export const programOf = (
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
  inputs: readonly string[] = ['corner', 'patch_'],
): Program => {
  const program = gl.createProgram() as WebGLProgram;
  gl.attachShader(program, compiled(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compiled(gl, gl.FRAGMENT_SHADER, fragment));
  for (const [i, name] of inputs.entries()) gl.bindAttribLocation(program, i, name);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'The shaders do not fit together');
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    at: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name) ?? null;
    },
  };
};
