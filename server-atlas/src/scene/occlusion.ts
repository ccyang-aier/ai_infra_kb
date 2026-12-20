import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// A short depth-aware pass darkens creases between nearby parts. Opposed
// samples cancel a sloped surface, so a flat chassis wall stays evenly lit.
export function occlusion(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera) {
  const size = new T.Vector2()
  const target = new T.WebGLRenderTarget(1, 1, {
    samples: Math.min(4, renderer.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(1, 1),
    colorSpace: T.SRGBColorSpace,
  })
  const draft = new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace })
  const material = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      image: { value: target.texture },
      depth: { value: target.depthTexture },
      viewport: { value: size },
      focal: { value: 0 },
      clip: { value: new T.Vector2(camera.near, camera.far) },
    },
    vertexShader: `
      varying vec2 tex;
      void main(){ tex = uv; gl_Position = vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      varying vec2 tex;
      uniform sampler2D image, depth;
      uniform vec2 clip, viewport;
      uniform float focal;
      float depthAt(vec2 p) {
        return clip.x*clip.y / mix(clip.y,clip.x,texture2D(depth,p).r);
      }
      float slope(vec2 p, float z, float r){
        float dz = z-depthAt(p);
        return clamp(dz / r, -1., 1.) * (1.-smoothstep(.12,1.65,abs(dz)));
      }
      void main(){
        vec4 base = texture2D(image,tex);
        float z = depthAt(tex);
        if(z < clip.y - 1.){
          float ao = 0.;
          float pitch = max(1., focal/z);
          float seed = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
          vec2 v = vec2(cos(3.14*seed),sin(3.14*seed));
          for(int i=0;i<12;i++){
            float radius = .016+.52*pow((float(i)+seed)/12.,2.);
            vec2 offset = v * max(1.,radius*pitch)/viewport;
            float pair = slope(tex+offset,z,radius)+slope(tex-offset,z,radius);
            ao += max(pair-.08,0.);
            v = mat2(.36236,.93204,-.93204,.36236)*v;
          }
          float grain = fract(91.017*fract(dot(gl_FragCoord.xy,vec2(.0311,.0198))));
          base.rgb *= (.96+.08*grain)*exp(-ao*.185);
        }
        gl_FragColor = base;
        #include <colorspace_fragment>
      }
    `,
  })
  const fast = new T.MeshBasicMaterial({
    map: draft.texture,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    blending: T.NoBlending,
  })
  const quad = new FullScreenQuad(material)
  return {
    render(scene: T.Scene, preview: boolean) {
      renderer.getDrawingBufferSize(size)
      if (preview) {
        const ratio = Math.min(1, Math.sqrt(370000 / (size.x * size.y)))
        draft.setSize(Math.round(size.x * ratio), Math.round(size.y * ratio))
        quad.material = fast
      } else {
        target.setSize(size.x, size.y)
        material.uniforms.focal.value = camera.projectionMatrix.elements[5] * size.y * 0.5
        quad.material = material
      }
      renderer.setRenderTarget(preview ? draft : target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      quad.render(renderer)
    },
    dispose() {
      quad.dispose()
      material.dispose()
      target.dispose()
      draft.dispose()
      fast.dispose()
    },
  }
}
