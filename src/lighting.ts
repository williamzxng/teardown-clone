import * as THREE from 'three';

const movingLayer=2;
type Caster={mesh:THREE.Mesh; transform:THREE.Matrix4; instanceVersion:number};

/** Cache the town's sunlight until its geometry changes. Moving objects use the
 * same sun projection and a second, hardware-filtered depth map. */
export class TownShadows {
  private readonly target:THREE.WebGLRenderTarget;
  private readonly depthMaterial=new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.BackSide});
  private readonly receivers=new WeakSet<THREE.Material>();
  private casters:Caster[]=[];
  private revision=-1;

  constructor(private renderer:THREE.WebGLRenderer,private scene:THREE.Scene,private sun:THREE.DirectionalLight){
    const size=1024;
    const depth=new THREE.DepthTexture(size,size,THREE.UnsignedIntType);
    depth.compareFunction=THREE.LessEqualCompare;
    depth.magFilter=depth.minFilter=THREE.LinearFilter;
    this.target=new THREE.WebGLRenderTarget(size,size,{depthTexture:depth});
    this.target.texture.name='Moving object shadows';
    renderer.shadowMap.autoUpdate=false;
  }
  invalidate(){this.revision=-1;}
  private receive(material:THREE.Material){
    if(this.receivers.has(material))return;
    this.receivers.add(material);
    const depth=this.target.depthTexture;
    const prepare=material.onBeforeCompile.bind(material);
    const originalKey=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>originalKey+'/moving-shadows';
    material.onBeforeCompile=(shader,renderer)=>{
      prepare(shader,renderer);
      if(!shader.fragmentShader.includes('#include <lights_fragment_begin>'))return;
      shader.uniforms.movingShadowDepth={value:depth};
      const anchor='getDirectionalLightInfo( directionalLight, directLight );';
      const lighting=THREE.ShaderChunk.lights_fragment_begin.replace(anchor,anchor+`
        #if defined(USE_SHADOWMAP) && (UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS)
          if (receiveShadow) {
            vec3 coord = vDirectionalShadowCoord[i].xyz / vDirectionalShadowCoord[i].w;
            if (all(greaterThanEqual(coord, vec3(0.))) && all(lessThanEqual(coord, vec3(1.)))) {
              directLight.color *= texture(movingShadowDepth, vec3(coord.xy, coord.z - .00035));
            }
          }
        #endif`);
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\nuniform highp sampler2DShadow movingShadowDepth;')
        .replace('#include <lights_fragment_begin>',lighting);
    };
    material.needsUpdate=true;
  }
  private indexScene(){
    this.casters=[];
    this.scene.traverse(mesh=>{
      if(!(mesh instanceof THREE.Mesh))return;
      if(mesh.receiveShadow){
        for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])this.receive(material);
      }
      if(mesh.castShadow&&!mesh.userData.terrainShadow){
        mesh.layers.enable(movingLayer);
        mesh.castShadow=false;
      }
      if(mesh.layers.isEnabled(movingLayer))this.casters.push({mesh,transform:new THREE.Matrix4(),instanceVersion:-1});
    });
  }
  update(revision:number){
    const rebuild=revision!==this.revision;
    if(rebuild){
      this.revision=revision;
      this.indexScene();
      this.renderer.shadowMap.needsUpdate=true;
    }
    let changed=rebuild;
    for(const caster of this.casters){
      const mesh=caster.mesh;
      mesh.updateWorldMatrix(true,false);
      const version=mesh instanceof THREE.InstancedMesh?mesh.instanceMatrix.version:0;
      if(!caster.transform.equals(mesh.matrixWorld)||caster.instanceVersion!==version){
        changed=true;caster.transform.copy(mesh.matrixWorld);caster.instanceVersion=version;
      }
    }
    if(!changed)return;
    this.sun.updateWorldMatrix(true,false);
    this.sun.target.updateWorldMatrix(true,false);
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.updateMatrices(this.sun);
    const camera=this.sun.shadow.camera,layer=camera.layers.mask;
    const target=this.renderer.getRenderTarget(),bg=this.scene.background,material=this.scene.overrideMaterial;
    const rebuildStatic=this.renderer.shadowMap.needsUpdate;
    this.renderer.shadowMap.needsUpdate=false;
    camera.layers.set(movingLayer);this.scene.background=null;this.scene.overrideMaterial=this.depthMaterial;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene,camera);
    this.renderer.setRenderTarget(target);
    camera.layers.mask=layer;this.scene.background=bg;this.scene.overrideMaterial=material;
    this.renderer.shadowMap.needsUpdate=rebuildStatic;
  }
}
