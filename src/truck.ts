import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VoxelWorld } from './voxel';
import { unlockGameAudio } from './game-audio';

const yellow = 0xe7ab39, sunny = 0xf6c153, ochre = 0xb87826;
const iron = 0x40484a, dark = 0x272e30, steel = 0x9aa4a2, rubber = 0x222527;
const cabRoof = 2.69, tireRadius = .62;
const clamp = THREE.MathUtils.clamp;
const moveToward = (from:number,to:number,max:number) => from + clamp(to-from,-max,max);
export interface TruckInput { forward:number; steer:number; brake:boolean }
interface TruckSnapshot {
  position:[number,number,number]; facing:number; speed:number; driving:boolean; turn:number;
  wheels:number; fall:number; jolt:number; pushX:number; pushZ:number; pressure:number; removed:number;
  clock:number; impactKeep:number; rampPitch:number; rampRoll:number;
  yawKick?:number; impactLean?:number; sweepTime?:number;
}

// Bake the small rivets, paint panels and tread blocks into a handful of draw calls.
class Parts {
  private parts:THREE.BufferGeometry[]=[];
  private add(g:THREE.BufferGeometry,p:THREE.Vector3,q:THREE.Quaternion,c:number) {
    if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
    g.applyQuaternion(q);g.translate(p.x,p.y,p.z);
    const tint=new THREE.Color(c),colors=new Float32Array(g.getAttribute('position').count*3);
    for(let i=0;i<colors.length;i+=3){colors[i]=tint.r;colors[i+1]=tint.g;colors[i+2]=tint.b;}
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    this.parts.push(g);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,rx=0,ry=0,rz=0) {
    this.add(new THREE.BoxGeometry(w,h,d),new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),color);
  }
  axle(x:number,y:number,z:number,r:number,width:number,color:number,sides=12) {
    this.add(new THREE.CylinderGeometry(r,r,width,sides),new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/2),color);
  }
  // Extrude a side elevation to keep bonnets, fenders and bucket cheeks angular.
  section(x:number,width:number,zy:[number,number][],color:number) {
    const shape=new THREE.Shape(zy.map(([z,y])=>new THREE.Vector2(-z,y)));
    const geo=new THREE.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false});
    geo.translate(0,0,-width/2);geo.rotateY(Math.PI/2);
    this.add(geo,new THREE.Vector3(x,0,0),new THREE.Quaternion(),color);
  }
  panel(corners:[number,number,number][],color:number) {
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(corners.flat(),3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
    geo.setIndex([0,1,2,0,2,3]);geo.computeVertexNormals();
    this.add(geo,new THREE.Vector3(),new THREE.Quaternion(),color);
  }
  beam(a:[number,number,number],b:[number,number,number],w:number,h:number,color:number) {
    const p=new THREE.Vector3(...a),v=new THREE.Vector3(...b).sub(p),len=v.length();
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),v.divideScalar(len));
    this.add(new THREE.BoxGeometry(w,h,len),p.addScaledVector(v,len*.5),q,color);
  }
  finish(material:THREE.Material,name:string) {
    const geometry=mergeGeometries(this.parts);
    this.parts.forEach(g=>g.dispose());this.parts=[];
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }
}

function loaderCab(material:THREE.Material) {
  const p=new Parts();
  p.box(0,.66,.50,1.40,.33,2.69,dark);
  p.section(0,1.41,[[.37,.78],[1.88,.78],[2.02,1.02],[1.89,1.46],[1.53,1.58],[.54,1.58],[.37,1.42]],yellow);
  p.section(0,1.22,[[.50,1.57],[1.53,1.57],[1.79,1.48],[1.68,1.59],[1.40,1.65],[.54,1.65]],sunny);
  p.section(0,1.91,[[1.67,.56],[1.99,.56],[2.09,.66],[2.09,.89],[1.89,1.00],[1.67,.96]],ochre);
  p.box(0,1.175,1.963,1.09,.31,.085,dark,-.28);
  for(let i=0;i<5;i++)p.box(0,1.065+i*.050,2.055-i*.014,1.01,.024,.030,0x87918e,-.28);
  // Slow-moving vehicle triangle mounted on the rear counterweight.
  p.panel([[-.17,.62,2.097],[.17,.62,2.097],[.012,.87,2.097],[-.012,.87,2.097]],0xb74b29);
  p.panel([[-.103,.66,2.1],[.103,.66,2.1],[.008,.819,2.1],[-.008,.819,2.1]],0xffbd4c);
  for (const s of [-1,1]) {
    p.section(s*.941,.47,[[.41,1.13],[.61,1.35],[1.59,1.35],[1.83,1.12],[1.75,1.09],[1.54,1.255],[.66,1.255],[.48,1.10]],yellow);
    p.box(s*.710,1.399,1.18,.024,.213,.60,dark);
    for(let i=0;i<5;i++)p.box(s*.730,1.403,.943+i*.115,.023,.16,.031,0x7e8277,-.27);
    p.box(s*.711,1.025,.95,.026,.10,.87,0xebc765);
    p.box(s*.615,1.265,1.958,.205,.139,.104,dark,-.18);
    p.box(s*.655,1.273,2.014,.083,.085,.028,0xbd3d25,-.18);
    p.box(s*.569,1.273,2.017,.068,.085,.027,0xf2d8a0,-.18);
    p.box(s*.77,.83,-.06,.24,.35,.48,dark);
    p.box(s*.91,.662,-.08,.36,.094,.49,steel);
    p.box(s*.81,.957,-.08,.31,.092,.49,steel);
    p.beam([s*.96,.74,.139],[s*.96,1.33,.139],.042,.042,sunny);
    p.beam([s*.96,1.33,.139],[s*.77,1.50,.139],.042,.042,sunny);
  }
  // Glazing is separate from the rollover frame; the seat and steering wheel are visible inside.
  p.section(0,1.38,[[-.64,1.17],[.48,1.17],[.51,1.43],[.35,1.54],[-.46,1.54],[-.64,1.45]],yellow);
  p.box(0,1.548,-.053,1.23,.045,.981,dark);
  p.box(0,1.63,.08,.31,.16,.36,iron);
  p.box(0,1.74,.023,.53,.10,.40,0x353a3c);
  p.box(0,1.948,.19,.51,.36,.095,0x373e40,.12);
  p.box(0,2.16,.212,.31,.115,.092,0x41494b,.12);
  p.box(0,1.72,-.444,.96,.20,.20,0x343e42,.14);
  p.beam([0,1.61,-.41],[0,1.887,-.263],.065,.065,iron);
  const ringY=1.899,ringZ=-.26;
  for(let i=0;i<8;i++){
    const at=(angle:number):[number,number,number]=>[Math.cos(angle)*.185,ringY+Math.sin(angle)*.092,ringZ+Math.sin(angle)*.145];
    p.beam(at(i*Math.PI/4),at((i+1)*Math.PI/4),.028,.030,dark);
    if(i%3===0)p.beam([0,ringY,ringZ],at(i*Math.PI/4),.023,.022,iron);
  }
  p.beam([.32,1.57,.08],[.35,1.86,.012],.035,.035,iron);
  p.box(.35,1.86,.012,.06,.058,.074,dark);
  for(const s of [-1,1]){
    const x=s*.599;
    p.beam([x,1.49,-.59],[x,2.56,-.365],.094,.087,dark);
    p.beam([x,1.49,.404],[x,2.56,.359],.093,.09,dark);
    p.beam([x,1.573,-.578],[x,1.573,.39],.083,.059,iron);
    p.box(s*.625,1.79,.22,.050,.034,.105,steel);
    p.beam([s*.61,2.36,-.40],[s*.85,2.47,-.55],.038,.038,iron);
    p.box(s*.87,2.42,-.55,.084,.17,.12,dark);
    p.box(s*.87,2.42,-.483,.063,.139,.018,0xb3c7c3);
    p.box(s*.48,2.543,-.481,.20,.118,.102,dark);
    p.box(s*.48,2.546,-.54,.150,.076,.02,0xffebbd);
    p.beam([s*.38,2.39,.381],[s*.06,1.68,.403],.026,.024,iron);
  }
  p.box(0,2.528,-.012,1.345,.099,.988,dark);
  p.section(0,1.42,[[-.546,2.575],[.53,2.575],[.47,2.671],[-.43,2.671]],sunny);
  p.box(.40,2.699,.18,.14,.051,.14,dark);
  p.box(.40,2.765,.18,.107,.099,.107,0xed8a25);
  p.box(-.46,1.85,.868,.103,.52,.106,dark);
  p.box(-.46,2.10,.903,.13,.068,.19,iron);
  return p.finish(material,'Cab, controls and engine hood');
}

function cabWindows(material:THREE.Material) {
  const p=new Parts(),left=-.584,right=.584;
  for(const x of [left,right]){
    p.panel([[x,1.595,-.56],[x,1.595,.393],[x,2.485,.354],[x,2.485,-.373]],0xc0d8dc);
  }
  p.panel([[left,1.593,-.566],[right,1.593,-.566],[right,2.482,-.379],[left,2.482,-.379]],0xc2d9db);
  p.panel([[right,1.594,.399],[left,1.594,.399],[left,2.48,.358],[right,2.48,.358]],0x9ab9bd);
  const mesh=p.finish(material,'Loader safety glass');mesh.castShadow=false;return mesh;
}

function seatedOperator(material:THREE.Material) {
  const p=new Parts(),workwear=0x34444d,vest=0xdf7434,reflector=0xe1dba8,skin=0xb38162;
  p.box(0,1.784,-.036,.325,.137,.33,workwear);
  p.box(0,1.964,.018,.351,.286,.209,vest,.035);
  p.box(0,1.929,.019,.356,.043,.218,reflector,.035);
  p.box(0,2.125,.021,.111,.077,.13,skin);
  p.box(0,2.220,.014,.214,.159,.186,skin);
  p.box(0,2.250,.106,.203,.079,.026,0x534335);
  p.box(0,2.303,.002,.263,.039,.251,0xdad9bf);
  p.box(0,2.352,.019,.216,.07,.189,0xe4e3cf);
  for(const s of [-1,1]){
    p.box(s*.112,2.037,.019,.045,.093,.217,reflector,.035);
    p.beam([s*.17,2.049,.023],[s*.221,1.935,-.075],.098,.097,workwear);
    p.beam([s*.221,1.935,-.075],[s*.166,1.903,-.231],.067,.067,skin);
    p.box(s*.163,1.908,-.228,.069,.065,.075,skin);
    p.beam([s*.097,1.788,.006],[s*.108,1.736,-.225],.13,.12,workwear);
  }
  return p.finish(material,'Seated operator');
}

function liftArms(material:THREE.Material) {
  const p=new Parts();
  p.section(0,1.25,[[-1.42,.64],[-.43,.59],[-.38,.90],[-.67,1.08],[-1.20,1.06]],ochre);
  p.box(0,.76,-.40,.61,.28,.49,iron);
  for(const s of [-1,1]){
    const x=s*.598;
    p.section(x,.177,[[-.39,1.05],[-.55,1.40],[-1.05,1.62],[-1.28,1.56],[-2.166,.71],[-2.12,.50],[-1.10,1.30],[-.55,1.14]],yellow);
    p.axle(x,1.294,-.548,.126,.216,iron);
    p.axle(x,1.294,-.548,.074,.24,steel);
    p.axle(x,.617,-2.12,.119,.218,iron);
    p.axle(x,.617,-2.12,.071,.233,steel);
    p.beam([s*.419,.78,-.351],[s*.419,1.07,-1.05],.106,.106,dark);
    p.beam([s*.419,1.04,-.986],[s*.419,1.344,-1.544],.06,.061,steel);
    p.section(s*.945,.45,[[-1.49,1.12],[-1.30,1.34],[-.56,1.34],[-.36,1.19],[-.415,1.13],[-.60,1.25],[-1.25,1.25],[-1.429,1.08]],yellow);
    p.box(s*.904,1.38,-1.259,.256,.162,.161,dark,-.12);
    p.box(s*.904,1.385,-1.346,.194,.105,.029,0xffe8b3,-.12);
  }
  p.box(0,1.442,-1.165,1.18,.144,.145,ochre);
  p.beam([0,.98,-.67],[0,1.24,-1.35],.156,.161,iron);
  p.beam([0,1.235,-1.314],[0,1.348,-1.625],.079,.083,steel);
  p.beam([0,1.335,-1.615],[0,.822,-2.008],.112,.11,ochre);
  // A continuous folded bucket with deep cheeks, heel, wear edge and replaceable teeth.
  p.section(0,2.21,[[-2.02,.923],[-1.966,.90],[-1.978,.52],[-2.12,.331],[-2.74,.25],[-2.79,.303],[-2.19,.416],[-2.097,.54]],0x555f60);
  for(const s of [-1,1]){
    p.section(s*1.104,.102,[[-2.037,.927],[-1.982,.888],[-1.989,.5],[-2.13,.326],[-2.775,.253],[-2.75,.36],[-2.48,.545]],ochre);
    p.beam([s*1.11,.911,-2.042],[s*1.11,.369,-2.747],.111,.045,yellow);
  }
  p.box(0,.914,-2.024,2.33,.082,.129,yellow);
  p.box(0,.299,-2.737,2.30,.073,.174,steel,-.12);
  for(let i=0;i<6;i++)p.section(-.96+i*.384,.132,[[-2.66,.254],[-2.71,.324],[-2.93,.254],[-2.957,.212],[-2.836,.216]],0xa0a39b);
  return p.finish(material,'Steering knuckle, hydraulic arms and scoop');
}

function loaderTire(material:THREE.Material) {
  const p=new Parts();
  p.axle(0,0,0,.574,.373,rubber,20);
  p.axle(0,0,0,.512,.424,0x303234,20);
  p.axle(0,0,0,.411,.44,0x26282a,20);
  p.axle(0,0,0,.315,.458,ochre,16);
  p.axle(0,0,0,.26,.467,0x8e692f,16);
  p.axle(0,0,0,.188,.480,sunny);
  p.axle(0,0,0,.092,.513,iron,8);
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    for(const s of [-1,1]){
      p.box(s*.101,Math.cos(a)*.582,Math.sin(a)*.582,.232,.078,.127,j%2?0x353739:0x3a3b3c,a,s*.47);
    }
  }
  for(let i=0;i<8;i++)p.axle(0,Math.cos(i*Math.PI/4)*.216,Math.sin(i*Math.PI/4)*.216,.024,.486,steel,6);
  return p.finish(material,'Lugged loader tire and hub');
}

class Diesel {
  private context?:AudioContext;
  private master?:GainNode;
  private gain?:GainNode;
  private motor?:OscillatorNode;
  private idle?:OscillatorNode;
  private filter?:BiquadFilterNode;
  private muted=false;
  private paused=false;
  private target=0;
  private lastImpact=-1;
  private nextReverse=0;
  private nextBrake=0;
  private braking=false;
  private brakeAir?:AudioBuffer;
  start() {
    if(!this.context){
      const ctx=unlockGameAudio();if(!ctx)return;
      this.context=ctx;
      this.master=ctx.createGain();this.master.gain.value=this.muted||this.paused?0:1;this.master.connect(ctx.destination);
      this.gain=ctx.createGain();this.gain.gain.value=0;this.gain.connect(this.master);
      this.filter=ctx.createBiquadFilter();this.filter.type='lowpass';this.filter.frequency.value=180;this.filter.Q.value=.5;this.filter.connect(this.gain);
      this.motor=ctx.createOscillator();this.motor.type='sawtooth';this.motor.connect(this.filter);this.motor.start();
      this.idle=ctx.createOscillator();this.idle.type='triangle';this.idle.connect(this.filter);this.idle.start();
    }
    if(this.context.state==='suspended')void this.context.resume().catch(()=>{});
  }
  tick(speed:number,throttle:number,driving:boolean,brake=false) {
    if(!this.context)return;
    const t=this.context.currentTime;
    const load=Math.min(1,Math.abs(speed)/10+.19*Math.abs(throttle));
    this.motor!.frequency.setTargetAtTime(33+load*40,t,.08);
    this.idle!.frequency.setTargetAtTime(52+load*42,t,.11);
    this.filter!.frequency.setTargetAtTime((driving?173:110)+load*290,t,.12);
    this.target=driving?.034+load*.022:0;
    this.gain!.gain.setTargetAtTime(this.target,t,.09);
    const reversing=driving&&speed<-.65&&throttle<0;
    if(reversing&&!this.muted&&!this.paused&&t>=this.nextReverse){
      this.reverseAlarm(t);this.nextReverse=t+1.42;
    }
    const slowing=driving&&brake;
    if(slowing&&!this.braking&&Math.abs(speed)>2&&!this.muted&&!this.paused&&t>=this.nextBrake){
      this.brakeHiss(t);this.nextBrake=t+.85;
    }
    this.braking=slowing;
  }
  private reverseAlarm(t:number){
    const ctx=this.context!,tone=ctx.createOscillator(),gain=ctx.createGain();
    tone.type='sine';tone.frequency.value=824;
    gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(.030,t+.021);
    gain.gain.setValueAtTime(.030,t+.14);gain.gain.exponentialRampToValueAtTime(.0001,t+.18);
    tone.connect(gain);gain.connect(this.master!);
    tone.onended=()=>{tone.disconnect();gain.disconnect();};tone.start(t);tone.stop(t+.19);
  }
  private brakeHiss(t:number){
    const ctx=this.context!,source=ctx.createBufferSource(),band=ctx.createBiquadFilter(),gain=ctx.createGain();
    if(!this.brakeAir){
      this.brakeAir=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.22),ctx.sampleRate);
      const data=this.brakeAir.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    }
    source.buffer=this.brakeAir;band.type='bandpass';band.frequency.value=1510;band.Q.value=.65;
    gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(.082,t+.018);gain.gain.exponentialRampToValueAtTime(.0001,t+.21);
    source.connect(band);band.connect(gain);gain.connect(this.master!);
    source.onended=()=>{source.disconnect();band.disconnect();gain.disconnect();};source.start(t);
  }
  private volume(){if(this.context)this.master!.gain.setTargetAtTime(this.muted||this.paused?0:1,this.context.currentTime,.012);}
  hit(speed:number,side:number) {
    const ctx=this.context;
    if(!ctx||this.muted||this.paused||speed<2.8||ctx.currentTime-this.lastImpact<.14)return;
    const t=ctx.currentTime,load=clamp(speed/10,0,1);
    this.lastImpact=t;
    const tone=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
    tone.type='triangle';tone.frequency.setValueAtTime(126+load*42,t);tone.frequency.exponentialRampToValueAtTime(37,t+.17);
    gain.gain.setValueAtTime(.015+load*.12,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.22);
    pan.pan.value=clamp(side*.55,-1,1);tone.connect(gain);gain.connect(pan);pan.connect(this.master!);
    tone.onended=()=>{tone.disconnect();gain.disconnect();pan.disconnect();};tone.start(t);tone.stop(t+.23);
  }
  setMuted(b:boolean){this.muted=b;this.volume();}
  setPaused(b:boolean){this.paused=b;this.volume();}
  dispose(){
    this.motor?.stop();this.idle?.stop();
    this.motor?.disconnect();this.idle?.disconnect();this.filter?.disconnect();this.gain?.disconnect();this.master?.disconnect();
  }
}

export class ConstructionTruck {
  readonly position=new THREE.Vector3(-5.88,0,11.32);
  driving=false;
  speed=0;
  facing=0;
  removed=0;
  private readonly chassis=new THREE.Group();
  private readonly front=new THREE.Group();
  private readonly wheels:THREE.Mesh[]=[];
  private readonly material=new THREE.MeshLambertMaterial({vertexColors:true});
  private readonly operator=seatedOperator(this.material);
  private readonly glass=new THREE.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.26,shininess:74,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
  private readonly diesel=new Diesel();
  private readonly scratch=new THREE.Vector3();
  private readonly aim=new THREE.Vector3();
  private readonly chase=new THREE.Vector3();
  private readonly direction=new THREE.Vector3();
  private readonly local=new THREE.Vector3();
  private readonly camFocus=new THREE.Vector3();
  private readonly contact=new THREE.Vector3();
  private readonly alternate=new THREE.Vector3();
  private readonly geometries:THREE.BufferGeometry[]=[];
  private turn=0;
  private wheelAngle=0;
  private fall=0;
  private jolt=0;
  private pushX=0;
  private pushZ=0;
  private pressure=0;
  private clock=0;
  private impactKeep=0;
  private yawKick=0;
  private impactLean=0;
  private sweepTime=0;
  private readonly impulse=new THREE.Vector3();
  private cameraReady=false;
  private rampPitch=0;
  private rampRoll=0;
  private readonly tireLocations=[[-.99,1.12],[.99,1.12],[-.99,-.87],[.99,-.87]];
  // The actual clearance envelope changes at the bucket, chassis and cab.
  private readonly probes:number[][]=[];
  constructor(scene:THREE.Scene,private readonly world:VoxelWorld) {
    this.chassis.name='Waiver Bay works loader';this.front.name='Steering joint';
    const cab=loaderCab(this.material),panes=cabWindows(this.glass),arms=liftArms(this.material),tire=loaderTire(this.material);
    this.operator.visible=false;
    this.geometries=[cab.geometry,panes.geometry,arms.geometry,tire.geometry,this.operator.geometry];
    this.chassis.add(cab,panes,this.operator,this.front);this.front.add(arms);
    this.tireLocations.forEach(([x,z],i)=>{
      const wheel=i===0?tire:tire.clone();wheel.position.set(x,tireRadius,z);
      (z<0?this.front:this.chassis).add(wheel);this.wheels.push(wheel);
    });
    for(let z=-2.88;z<=1.98;z+=.29){
      const width=z< -1.86?1.1:z< -1.35?.73:1.10;
      const top=z< -1.86?.80:z< -.72?1.37:z<.52?2.64:1.57;
      for(let x=-width;x<width+.001;x+=.255){
        for(let y=.41;y<top+.09;y+=.28) {
          if(y>1.42&&Math.abs(x)>.65)continue;
          this.probes.push([x,y,z]);
        }
      }
      this.probes.push([width,.46,z],[-width,.46,z]);
    }
    scene.add(this.chassis);this.pose();
  }
  private localPoint(x:number,y:number,z:number,out:THREE.Vector3) {
    const s=Math.sin(this.facing),c=Math.cos(this.facing);
    return out.set(this.position.x+c*x+s*z,this.position.y+y,this.position.z-s*x+c*z);
  }
  private intoLocal(x:number,y:number,z:number) {
    const s=Math.sin(this.facing),c=Math.cos(this.facing),dx=x-this.position.x,dz=z-this.position.z;
    return this.local.set(c*dx-s*dz,y-this.position.y,s*dx+c*dz);
  }
  roofAt(x:number,z:number):number|null {
    const p=this.intoLocal(x,0,z);
    return Math.abs(p.x)<.744&&p.z>-.66&&p.z<.51?this.position.y+cabRoof:null;
  }
  containsPoint(x:number,y:number,z:number) {
    const p=this.intoLocal(x,y,z),ax=Math.abs(p.x);
    if(p.y<.05||p.y>cabRoof||ax>1.18||p.z< -2.93||p.z>2.08)return false;
    if(ax<.744&&p.z>-.66&&p.z<.51&&p.y>1.15)return true;
    if(ax<.77&&p.z>-.77&&p.z<1.98&&p.y>.43&&p.y<1.56)return true;
    if(p.z< -1.96&&p.y<.88&&p.y>.16)return true;
    if(ax<.79&&p.z<-.45&&p.z>-2.20&&p.y<1.43&&p.y>.49)return true;
    return ax>.69&&ax<1.20&&[1.12,-.87].some(z=>Math.hypot(p.z-z,p.y-.62)<.64);
  }
  canEnter(feet:THREE.Vector3) {
    if(this.driving)return false;
    const p=this.intoLocal(feet.x,feet.y,feet.z);
    if(p.y<-.85||p.y>cabRoof+.28)return false;
    if(Math.hypot(Math.max(0,Math.abs(p.x)-.72),Math.max(0,Math.abs(p.z)-1.25))>2.05)return false;
    const eye=new THREE.Vector3(feet.x,feet.y+1.22,feet.z);
    const target=this.localPoint(0,1.64,-.09,this.aim).sub(eye);
    const reach=target.length();
    return !this.world.raycast(eye,target,Math.max(0,reach-.25));
  }
  enter(){this.driving=true;this.operator.visible=true;this.cameraReady=false;this.diesel.start();}
  exit(){this.driving=false;this.operator.visible=false;this.speed=0;this.pressure=0;this.diesel.tick(0,0,false);this.cameraReady=false;}
  setMuted(b:boolean){this.diesel.setMuted(b);}
  setPaused(b:boolean){this.diesel.setPaused(b);}
  private groundAt(x:number,z:number,ceiling:number):number|null {
    if(this.world.solidAt(x,ceiling,z))return null;
    for(let j=Math.floor(ceiling*4);j>=0;j--)if(this.world.solidAt(x,j*.25+.125,z))return (j+1)*.25;
    return 0;
  }
  private room(x:number,y:number,z:number,allowRoof=false) {
    for(const dx of [-.225,0,.225])for(const dz of [-.225,0,.225]){
      const bottom=allowRoof?this.roofAt(x+dx,z+dz):this.groundAt(x+dx,z+dz,y+.14);
      if(bottom==null||Math.abs(y-bottom)>.31)return false;
      for(let h=.045;h<1.82;h+=.19)if(this.world.solidAt(x+dx,y+h,z+dz)||this.containsPoint(x+dx,y+h,z+dz))return false;
    }
    return true;
  }
  findExit():THREE.Vector3|null {
    for(const [x,z] of [[-1.63,.03],[1.63,.03],[-1.76,1.0],[1.76,1.0],[0,2.58],[-1.77,-1.4],[1.77,-1.4],[0,-3.45],[-2.19,1.90],[2.19,1.90]]) {
      const p=this.localPoint(x,0,z,new THREE.Vector3());
      if(Math.abs(p.x)>48.6||p.z < -58.6||p.z>48.6)continue;
      const floor=this.groundAt(p.x,p.z,this.position.y+1);
      if(floor!==null&&this.room(p.x,floor,p.z))return p.setY(floor+.024);
    }
    const roof=this.localPoint(0,cabRoof,-.08,new THREE.Vector3());
    return this.room(roof.x,roof.y,roof.z,true)?roof.addScaledVector(new THREE.Vector3(0,1,0),.016):null;
  }
  reactToBlast(point:THREE.Vector3,radius:number) {
    const dx=this.position.x-point.x,dz=this.position.z-point.z;
    const dist=Math.hypot(dx,dz,this.position.y+1.10-point.y);
    const power=1-clamp((dist-1.15)/(radius+1.5),0,1);
    if(power<=0)return;
    const horizontal=Math.max(.35,Math.hypot(dx,dz));
    this.pushX+=dx/horizontal*power*2.8;this.pushZ+=dz/horizontal*power*2.8;
    this.fall=Math.max(this.fall,1.30*power);
    this.jolt=Math.min(1,this.jolt+power*.88);
  }
  private terrain(dt:number) {
    const heights=this.tireLocations.map(([x,z])=>{
      const p=this.localPoint(x,0,z,this.scratch);
      return this.groundAt(p.x,p.z,this.position.y+.40)??this.position.y;
    });
    const ground=Math.max(...heights);
    this.fall-=13*dt;
    this.position.y+=this.fall*dt;
    if(this.position.y<ground){this.position.y=ground;this.fall=0;}
    const mix=1-Math.exp(-dt*7);
    this.rampPitch+=(clamp((heights[2]+heights[3]-heights[0]-heights[1])*.20,-.12,.12)-this.rampPitch)*mix;
    this.rampRoll+=(clamp((heights[1]+heights[3]-heights[0]-heights[2])*.21,-.11,.11)-this.rampRoll)*mix;
  }
  private contactAt(px:number,pz:number,yaw:number) {
    const s=Math.sin(yaw),c=Math.cos(yaw);
    for(const [x,y,z] of this.probes){
      const wx=px+x*c+z*s,wz=pz-x*s+z*c,wy=this.position.y+y;
      if(this.world.solidAt(wx,wy,wz)){this.contact.set(x,y,z);return true;}
    }
    return false;
  }
  private cut(px:number,pz:number,yaw:number) {
    const s=Math.sin(yaw),c=Math.cos(yaw);
    const z=this.contact.z,speed=Math.abs(this.speed);
    // The lip shears a low slot first; the bonnet and cab only cut higher material when they reach it.
    const levels=z< -1.86?[.59]:z<-.72?[.65,1.13]:z<.52?[.66,1.28,2.19]:[.65,1.24];
    const contactColumns:number[]=[];
    for(const x of [-1,-.66,-.33,0,.33,.66,1]){
      const wx=px+x*c+z*s,wz=pz-x*s+z*c;
      if(this.world.solidAt(wx,this.position.y+this.contact.y,wz))contactColumns.push(x);
    }
    if(!contactColumns.length)contactColumns.push(this.contact.x);
    const side=clamp(contactColumns.reduce((sum,x)=>sum+x,0)/contactColumns.length,-1,1);
    const direction=Math.sign(this.speed)||1;
    this.impulse.set(-s*direction,0,-c*direction).multiplyScalar(Math.max(.85,speed));
    let removed=0;
    for(const x of [-.85,0,.85]){
      if(!contactColumns.some(hit=>Math.abs(hit-x)<.65))continue;
      for(const y of levels){
        this.scratch.set(px+x*c+z*s,this.position.y+y,pz-x*s+z*c);
        const radius=.74+clamp(speed/10,0,1)*.18;
        removed+=this.world.damage(this.scratch,radius,1,{velocity:this.impulse,side:clamp((side*.48+x*.72)*direction,-1,1)});
      }
    }
    if(removed){
      const load=clamp(speed/10.8,0,1),contactLoad=clamp(removed/48,.18,1);
      this.removed+=removed;
      this.jolt=clamp(this.jolt+(.14+load*.72)*contactLoad,0,1);
      this.yawKick=clamp(this.yawKick+side*direction*load*.84*contactLoad,-.85,.85);
      this.impactLean=clamp(this.impactLean-side*load*.17*contactLoad,-.18,.18);
      this.pushX-=c*side*load*.72;this.pushZ+=s*side*load*.72;
      this.diesel.hit(speed,side);
    }
    return removed;
  }
  private drive(dt:number,input:TruckInput) {
    const forward=this.driving?clamp(input.forward,-1,1):0;
    this.turn=moveToward(this.turn,this.driving?clamp(input.steer,-1,1):0,dt*3.4);
    if(input.brake&&this.driving)this.speed=moveToward(this.speed,0,dt*14);
    else if(forward!==0){
      const opposed=this.speed*forward<-.04;
      this.speed=moveToward(this.speed,forward*(forward>0?10.8:5.1),dt*(opposed?11:forward>0?6.8:4.8));
    }else this.speed=moveToward(this.speed,0,dt*(this.driving?2.55:9));
    const yaw=this.facing-this.speed*this.turn*dt*.46/(1+Math.abs(this.speed)*.052)+this.yawKick*dt;
    this.yawKick*=Math.exp(-dt*5.8);this.impactLean*=Math.exp(-dt*6.5);
    const px=clamp(this.position.x-Math.sin(yaw)*this.speed*dt+this.pushX*dt,-46,46);
    const pz=clamp(this.position.z-Math.cos(yaw)*this.speed*dt+this.pushZ*dt,-56,46);
    this.pushX*=Math.exp(-dt*4);this.pushZ*=Math.exp(-dt*4);
    if(Math.abs(px-this.position.x)+Math.abs(pz-this.position.z)+Math.abs(yaw-this.facing)<.00003)return;
    if(this.contactAt(px,pz,yaw)){
      this.pressure=forward!==0?this.pressure+dt:0;
      if((Math.abs(this.speed)>2.0||this.pressure>.29)&&this.impactKeep<=0){
        if(this.cut(px,pz,yaw))this.speed*=.80;
        this.pressure=0;this.impactKeep=.055;
      }
      if(this.contactAt(px,pz,yaw)){
        this.speed*=Math.exp(-dt*17);this.pushX*=.26;this.pushZ*=.26;return;
      }
    }else this.pressure=0;
    this.facing=yaw;this.position.x=px;this.position.z=pz;
    this.wheelAngle-=this.speed*dt/tireRadius;
  }
  private pose() {
    this.chassis.position.copy(this.position);
    this.chassis.position.y+=this.jolt*Math.abs(Math.sin(this.clock*22))*.045;
    this.chassis.rotation.set(this.rampPitch+this.jolt*Math.sin(this.clock*31)*.046,this.facing,this.rampRoll+this.impactLean+this.jolt*Math.sin(this.clock*20)*.032,'YXZ');
    this.front.rotation.y=-this.turn*.27;
    this.wheels.forEach(w=>w.rotation.x=this.wheelAngle);
  }
  private cameraFollow(camera:THREE.PerspectiveCamera,dt:number) {
    const speed=Math.min(1,Math.abs(this.speed)/10.8);
    const ideal=this.localPoint(5.08-speed*2.52,2.96+speed*.69,4.16+speed*2.20,this.chase);
    const focus=this.localPoint(0,1.29,-.68-speed*.64,this.aim);
    if(!this.cameraReady){this.camFocus.copy(focus);camera.position.copy(ideal);this.cameraReady=true;}
    else {this.camFocus.lerp(focus,1-Math.exp(-dt*12));camera.position.lerp(ideal,1-Math.exp(-dt*6.5));}
    // Probe the smoothed chase position as well; a nearby wall must never hide the truck.
    this.direction.copy(camera.position).sub(this.camFocus);
    const distance=this.direction.length();
    if(distance>.01){
      this.direction.divideScalar(distance);
      const hit=this.world.raycast(this.camFocus,this.direction,distance+.18);
      if(hit){
        let clear=Math.max(.08,this.camFocus.distanceTo(hit.point)-.24);
        camera.position.copy(this.camFocus).addScaledVector(this.direction,clear);
        if(clear<3.0) {
          // Tight driving spaces favour a high rear-quarter view over parking the lens inside the cab.
          for(const side of [.12,-3.15,3.15]){
            const target=this.localPoint(side,5.4,2.35,this.alternate);
            this.direction.copy(target).sub(this.camFocus);
            const length=this.direction.length();this.direction.divideScalar(length);
            const obstruction=this.world.raycast(this.camFocus,this.direction,length+.18);
            const available=obstruction?Math.max(.08,this.camFocus.distanceTo(obstruction.point)-.24):length;
            if(available>clear){clear=available;camera.position.copy(this.camFocus).addScaledVector(this.direction,clear);}
            if(clear>4.2)break;
          }
        }
      }
    }
    camera.position.y=Math.max(.22,camera.position.y);
    camera.lookAt(this.camFocus);camera.updateMatrixWorld();
  }
  update(dt:number,input:TruckInput,camera:THREE.PerspectiveCamera) {
    dt=clamp(dt,0,.12);this.clock+=dt;
    const steps=Math.max(1,Math.ceil(dt/.025)),delta=dt/steps;
    for(let i=0;i<steps;i++){this.impactKeep=Math.max(0,this.impactKeep-delta);this.drive(delta,input);this.terrain(delta);}
    this.jolt=Math.max(0,this.jolt-dt*1.9);this.pose();
    this.sweepTime=Math.max(0,this.sweepTime-dt);
    if(dt>0 && this.driving && Math.abs(this.speed)>1.3 && this.sweepTime===0){
      this.sweepTime=.14;
      const z=this.speed>0?-2.59:1.81;
      this.impulse.set(-Math.sin(this.facing)*this.speed,0,-Math.cos(this.facing)*this.speed);
      this.world.pushDebris(this.localPoint(0,.53,z,this.scratch),1.35,{velocity:this.impulse});
    }
    this.diesel.tick(this.speed,input.forward,this.driving,input.brake);
    if(this.driving)this.cameraFollow(camera,dt);
  }
  saveState():TruckSnapshot {
    return {position:this.position.toArray(),facing:this.facing,speed:this.speed,driving:this.driving,turn:this.turn,wheels:this.wheelAngle,
      fall:this.fall,jolt:this.jolt,pushX:this.pushX,pushZ:this.pushZ,pressure:this.pressure,removed:this.removed,
      clock:this.clock,impactKeep:this.impactKeep,rampPitch:this.rampPitch,rampRoll:this.rampRoll,
      yawKick:this.yawKick,impactLean:this.impactLean,sweepTime:this.sweepTime};
  }
  restoreState(s:TruckSnapshot) {
    this.position.fromArray(s.position);this.facing=s.facing;this.speed=s.speed;this.turn=s.turn;this.wheelAngle=s.wheels;
    this.fall=s.fall;this.jolt=s.jolt;this.pushX=s.pushX;this.pushZ=s.pushZ;this.pressure=s.pressure;this.removed=s.removed;
    this.driving=s.driving;this.operator.visible=this.driving;this.cameraReady=false;this.impactKeep=s.impactKeep;this.clock=s.clock;
    this.rampPitch=s.rampPitch;this.rampRoll=s.rampRoll;
    this.yawKick=s.yawKick??0;this.impactLean=s.impactLean??0;this.sweepTime=s.sweepTime??0;
    if(this.driving)this.diesel.start();
    this.pose();
  }
  dispose(){this.chassis.removeFromParent();this.geometries.forEach(g=>g.dispose());this.material.dispose();this.glass.dispose();this.diesel.dispose();}
}
