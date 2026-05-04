"use client";

import React, { useEffect, useRef } from "react";

/**
 * Animated WebGL plasma — flowing violet lines + soft circles over white.
 * Tuned to match the codepup.ai monochromatic + violet identity.
 *
 * Sizes itself to its parent element (not the window) so it can live inside
 * a contained hero section without bleeding across the page.
 */
const ShaderBackground = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const vsSource = `
    attribute vec4 aVertexPosition;
    void main() {
      gl_Position = aVertexPosition;
    }
  `;

  const fsSource = `
    precision highp float;
    uniform vec2 iResolution;
    uniform float iTime;

    const float overallSpeed = 0.18;
    const float gridSmoothWidth = 0.015;
    const float scale = 5.0;
    const float minLineWidth = 0.008;
    const float maxLineWidth = 0.12;
    const float lineSpeed = 1.0 * overallSpeed;
    const float lineAmplitude = 1.0;
    const float lineFrequency = 0.2;
    const float warpSpeed = 0.2 * overallSpeed;
    const float warpFrequency = 0.5;
    const float warpAmplitude = 1.0;
    const float offsetFrequency = 0.5;
    const float offsetSpeed = 1.33 * overallSpeed;
    const float minOffsetSpread = 0.6;
    const float maxOffsetSpread = 2.0;
    const int linesPerGroup = 14;

    #define drawCircle(pos, radius, coord) smoothstep(radius + gridSmoothWidth, radius, length(coord - (pos)))
    #define drawSmoothLine(pos, halfWidth, t) smoothstep(halfWidth, 0.0, abs(pos - (t)))
    #define drawCrispLine(pos, halfWidth, t) smoothstep(halfWidth + gridSmoothWidth, halfWidth, abs(pos - (t)))

    float random(float t) {
      return (cos(t) + cos(t * 1.3 + 1.3) + cos(t * 1.4 + 1.4)) / 3.0;
    }

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float getPlasmaY(float x, float horizontalFade, float offset) {
      return random(x * lineFrequency + iTime * lineSpeed) * horizontalFade * lineAmplitude + offset;
    }

    void main() {
      vec2 fragCoord = gl_FragCoord.xy;
      vec2 uv = fragCoord / iResolution.xy;
      vec2 space = (fragCoord - iResolution.xy / 2.0) / iResolution.x * 2.0 * scale;

      float horizontalFade = 1.0 - (cos(uv.x * 6.28) * 0.5 + 0.5);
      float verticalFade  = 1.0 - (cos(uv.y * 6.28) * 0.5 + 0.5);

      // Organic warp
      space.y += random(space.x * warpFrequency + iTime * warpSpeed) * warpAmplitude * (0.5 + horizontalFade);
      space.x += random(space.y * warpFrequency + iTime * warpSpeed + 2.0) * warpAmplitude * horizontalFade;

      // Accumulate line intensity
      float lineIntensity = 0.0;
      for (int l = 0; l < linesPerGroup; l++) {
        float normalizedLineIndex = float(l) / float(linesPerGroup);
        float offsetTime = iTime * offsetSpeed;
        float offsetPosition = float(l) + space.x * offsetFrequency;
        float rand = random(offsetPosition + offsetTime) * 0.5 + 0.5;
        float halfWidth = mix(minLineWidth, maxLineWidth, rand * horizontalFade) / 2.0;
        float offset = random(offsetPosition + offsetTime * (1.0 + normalizedLineIndex))
                       * mix(minOffsetSpread, maxOffsetSpread, horizontalFade);
        float linePosition = getPlasmaY(space.x, horizontalFade, offset);
        float line = drawSmoothLine(linePosition, halfWidth, space.y) * 0.55
                   + drawCrispLine(linePosition, halfWidth * 0.18, space.y);

        // Drifting circles along the line
        float circleX = mod(float(l) + iTime * lineSpeed * 1.4, 25.0) - 12.0;
        vec2 circlePos = vec2(circleX, getPlasmaY(circleX, horizontalFade, offset));
        float circle = drawCircle(circlePos, 0.012, space) * 3.0;

        lineIntensity += (line + circle) * rand;
      }

      // White paper background with violet wash where motion concentrates
      vec3 paper      = vec3(1.0, 1.0, 1.0);
      vec3 violetSoft = vec3(0.945, 0.925, 1.0);
      vec3 violetInk  = vec3(0.427, 0.157, 0.851); // ≈ #6d28d9

      // Soft violet halo in the center, fading to pure paper at the edges
      float halo = horizontalFade * verticalFade;
      vec3 color = mix(paper, violetSoft, halo * 0.85);

      // Layer the flowing lines on top — visible but faded
      color = mix(color, violetInk, clamp(lineIntensity, 0.0, 1.0) * verticalFade * 0.42);

      // Tiny grain to break up banding
      float grain = (hash(fragCoord + iTime * 41.0) - 0.5) * 0.008;
      color += grain;

      gl_FragColor = vec4(color, 1.0);
    }
  `;

  const loadShader = (
    gl: WebGLRenderingContext,
    type: number,
    source: string
  ) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const initShaderProgram = (
    gl: WebGLRenderingContext,
    vs: string,
    fs: string
  ) => {
    const vertexShader = loadShader(gl, gl.VERTEX_SHADER, vs);
    const fragmentShader = loadShader(gl, gl.FRAGMENT_SHADER, fs);
    if (!vertexShader || !fragmentShader) return null;

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Shader link error:", gl.getProgramInfoLog(program));
      return null;
    }
    return program;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const gl = canvas.getContext("webgl");
    if (!gl) return;

    const shaderProgram = initShaderProgram(gl, vsSource, fsSource);
    if (!shaderProgram) return;

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const programInfo = {
      program: shaderProgram,
      attribs: {
        position: gl.getAttribLocation(shaderProgram, "aVertexPosition"),
      },
      uniforms: {
        resolution: gl.getUniformLocation(shaderProgram, "iResolution"),
        time: gl.getUniformLocation(shaderProgram, "iTime"),
      },
    };

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const { width, height } = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.floor(width * dpr));
      const h = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    let animId = 0;
    const start = performance.now();
    const render = () => {
      resize();
      const t = (performance.now() - start) / 1000;
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(programInfo.program);
      gl.uniform2f(programInfo.uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(programInfo.uniforms.time, t);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.vertexAttribPointer(programInfo.attribs.position, 2, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(programInfo.attribs.position);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      animId = requestAnimationFrame(render);
    };
    animId = requestAnimationFrame(render);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(animId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0 pointer-events-none overflow-hidden"
      style={{
        // tight ellipse anchored just above the headline — soft falloff to
        // pure white so the plasma never fights the type or dashboard mock
        maskImage:
          "radial-gradient(ellipse 50% 40% at 50% 35%, black 0%, rgba(0,0,0,0.7) 40%, transparent 80%)",
        WebkitMaskImage:
          "radial-gradient(ellipse 50% 40% at 50% 35%, black 0%, rgba(0,0,0,0.7) 40%, transparent 80%)",
        opacity: 0.9,
      }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};

export default ShaderBackground;
