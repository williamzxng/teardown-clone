import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VoxelWorld } from './voxel';

const yellow = 0xe7ab39, sunny = 0xf6c153, ochre = 0xb87826;
const iron = 0x465153, dark = 0x303b3c, steel = 0x889391, rubber = 0x344041;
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
  p.box(0,.70,.57,1.45,.38,2.62,dark);
  p.box(0,.94,1.12,1.46,.33,1.54,ochre);
  p.box(0,1.295,1.24,1.30,.38,1.30,yellow);
  p.box(0,1.53,1.29,1.18,.10,1.12,sunny);
  p.box(0,.77,1.93,1.76,.36,.28,iron);
  p.box(0,1.18,1.92,1.00,.35,.028,0x424b46);
  for(let i=0;i<7;i++)p.box(-.41+i*.135,1.18,1.945,.045,.28,.024,0x798079);
  for(const s of [-1,1]){
    p.box(s*.735,.91,1.24,.035,.13,1.1,0xe9d282);
    p.box(s*.79,1.19,1.15,.05,.25,.84,ochre);
    for(let j=0;j<5;j++)p.box(s*.822,1.21,.91+j*.115,.027,.105,.042,dark);
    p.box(s*.88,1.23,1.01,.50,.13,1.45,yellow);
    p.box(s*.83,1.20,1.91,.19,.11,.045,0xa14e39);
    p.box(s*.72,1.22,-.34,.28,.12,.42,iron);
    p.box(s*.91,.69,-.04,.36,.085,.45,steel);
    p.box(s*.78,.90,-.04,.38,.075,.49,steel);
    p.beam([s*.93,.73,.18],[s*.93,1.42,.18],.048,.048,sunny);
  }
  // Raised operator cab with glazing, four posts, sill, mirrors and work lights.
  p.box(0,1.29,-.08,1.43,.22,1.11,yellow);
  p.box(0,1.51,-.07,1.21,.31,.95,ochre);
  p.box(0,1.8725,-.08,1.16,.415,.83,0x749795);
  p.box(0,2.21,-.08,1.16,.26,.83,0x95b5ab);
  for(const s of [-1,1]){
    p.box(s*.59,2.03,-.46,.105,.96,.105,dark);
    p.box(s*.59,2.03,.32,.105,.96,.105,dark);
    p.box(s*.59,1.66,-.07,.106,.095,.86,iron);
    p.box(s*.59,2.42,-.07,.106,.070,.88,iron);
    p.box(s*.602,1.86,.15,.062,.037,.13,0xd1c9a2);
    p.beam([s*.61,2.29,-.41],[s*.82,2.37,-.60],.040,.040,iron);
    p.box(s*.84,2.34,-.60,.078,.155,.115,dark);
    p.box(s*.84,2.34,-.536,.063,.12,.017,0xb3c7c3);
    p.box(s*.51,2.53,-.61,.22,.13,.14,iron);
    p.box(s*.51,2.53,-.69,.162,.082,.025,0xffedb5);
  }
  p.box(0,2.03,-.505,.061,.81,.042,0x536866);
  p.box(0,2.50,-.075,1.37,.10,1.08,iron);
  p.box(0,2.595,-.08,1.49,.13,1.16,sunny);
  p.box(0,2.666,-.08,1.34,.046,1.01,0xf0b341);
  p.box(.42,2.71,.14,.16,.07,.16,iron);
  p.box(.42,2.80,.14,.124,.13,.124,0xef9636);
  p.box(-.49,1.82,.85,.117,.59,.116,dark);
  p.box(-.49,2.105,.82,.15,.082,.19,steel);
  return p.finish(material,'Cab and engine');
}

function liftArms(material:THREE.Material) {
  const p=new Parts();
  p.box(0,.75,-.58,1.25,.42,1.37,ochre);
  p.box(0,.96,-.55,1.29,.16,1.22,yellow);
  for(const s of [-1,1]){
    const x=s*.62;
    p.beam([x,1.31,-.39],[x,1.43,-1.19],.195,.20,sunny);
    p.beam([x,1.43,-1.19],[x,.62,-2.16],.185,.20,yellow);
    p.beam([x,.77,-.48],[x,1.11,-1.49],.105,.105,dark);
    p.beam([x,1.03,-1.23],[x,1.16,-1.64],.066,.066,steel);
    for(const [y,z] of [[1.30,-.40],[1.40,-1.18],[.62,-2.13]])p.axle(x,y,z,.113,.25,iron);
    p.box(s*.93,1.21,-.86,.48,.112,1.11,yellow);
  }
  p.box(0,1.34,-1.25,1.29,.105,.16,iron);
  p.box(0,.63,-2.14,1.38,.15,.16,dark);
  // Open-topped scoop; the dark worn lip and individual teeth read from street level.
  p.box(0,.36,-2.37,2.31,.11,.83,iron,-.09);
  p.box(0,.57,-2.04,2.30,.60,.14,yellow,-.22);
  p.box(0,.87,-2.05,2.34,.09,.18,sunny,-.15);
  for(const s of [-1,1]) {
    p.box(s*1.098,.53,-2.34,.11,.36,.67,ochre,-.19);
    p.box(s*1.098,.70,-2.18,.13,.21,.27,yellow,-.22);
  }
  p.box(0,.265,-2.75,2.35,.105,.17,0x697475);
  for(let i=0;i<6;i++)p.box(-.96+i*.384,.244,-2.87,.138,.07,.22,0x92978a,-.07);
  return p.finish(material,'Articulated front and bucket');
}

function loaderTire(material:THREE.Material) {
  const p=new Parts();
  p.axle(0,0,0,.583,.379,rubber,16);p.axle(0,0,0,.476,.419,0x303b3b,16);
  p.axle(0,0,0,.303,.442,ochre);p.axle(0,0,0,.224,.466,yellow);p.axle(0,0,0,.105,.486,iron);
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    p.box(0,Math.cos(a)*.587,Math.sin(a)*.587,.398,.075,.132,j%2?0x435051:0x3b4748,a);
  }
  for(let i=0;i<6;i++)p.axle(0,Math.cos(i*Math.PI/3)*.159,Math.sin(i*Math.PI/3)*.159,.022,.474,steel,6);
  return p.finish(material,'Loader tire');
}

class Diesel {
  private context?:AudioContext;
  private gain?:GainNode;
  private motor?:OscillatorNode;
  private idle?:OscillatorNode;
  private filter?:BiquadFilterNode;
  private muted=false;
  private paused=false;
  private target=0;
  private lastImpact=-1;
  start() {
    if(typeof AudioContext==='undefined')return;
    if(!this.context){
      const ctx=this.context=new AudioContext();
      this.gain=ctx.createGain();this.gain.gain.value=0;this.gain.connect(ctx.destination);
      this.filter=ctx.createBiquadFilter();this.filter.type='lowpass';this.filter.frequency.value=180;this.filter.Q.value=.5;this.filter.connect(this.gain);
      this.motor=ctx.createOscillator();this.motor.type='sawtooth';this.motor.connect(this.filter);this.motor.start();
      this.idle=ctx.createOscillator();this.idle.type='triangle';this.idle.connect(this.filter);this.idle.start();
    }
    if(this.context.state==='suspended')void this.context.resume().catch(()=>{});
  }
  tick(speed:number,throttle:number,driving:boolean) {
    if(!this.context)return;
    const t=this.context.currentTime;
    const load=Math.min(1,Math.abs(speed)/10+.19*Math.abs(throttle));
    this.motor!.frequency.setTargetAtTime(33+load*40,t,.08);
    this.idle!.frequency.setTargetAtTime(52+load*42,t,.11);
    this.filter!.frequency.setTargetAtTime((driving?173:110)+load*290,t,.12);
    this.target=driving?.034+load*.022:.007;
    this.volume();
  }
  private volume(){if(this.context)this.gain!.gain.setTargetAtTime(this.muted||this.paused?0:this.target,this.context.currentTime,.065);}
  hit(speed:number,side:number) {
    const ctx=this.context;
    if(!ctx||this.muted||this.paused||speed<2.8||ctx.currentTime-this.lastImpact<.14)return;
    const t=ctx.currentTime,load=clamp(speed/10,0,1);
    this.lastImpact=t;
    const tone=ctx.createOscillator(),gain=ctx.createGain(),pan=ctx.createStereoPanner();
    tone.type='triangle';tone.frequency.setValueAtTime(126+load*42,t);tone.frequency.exponentialRampToValueAtTime(37,t+.17);
    gain.gain.setValueAtTime(.015+load*.12,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.22);
    pan.pan.value=clamp(side*.55,-1,1);tone.connect(gain);gain.connect(pan);pan.connect(ctx.destination);
    tone.onended=()=>{tone.disconnect();gain.disconnect();pan.disconnect();};tone.start(t);tone.stop(t+.23);
  }
  setMuted(b:boolean){this.muted=b;this.volume();}
  setPaused(b:boolean){this.paused=b;this.volume();}
  dispose(){
    this.motor?.stop();this.idle?.stop();
    if(this.context)void this.context.close().catch(()=>{});
  }
}

export class ConstructionTruck {
  readonly position=new THREE.Vector3(-5.85,0,12.25);
  driving=false;
  speed=0;
  facing=0;
  removed=0;
  private readonly chassis=new THREE.Group();
  private readonly front=new THREE.Group();
  private readonly wheels:THREE.Mesh[]=[];
  private readonly material=new THREE.MeshLambertMaterial({vertexColors:true});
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
    const cab=loaderCab(this.material),arms=liftArms(this.material),tire=loaderTire(this.material);
    this.geometries=[cab.geometry,arms.geometry,tire.geometry];
    this.chassis.add(cab,this.front);this.front.add(arms);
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
  enter(){this.driving=true;this.cameraReady=false;this.diesel.start();}
  exit(){this.driving=false;this.speed=0;this.pressure=0;this.diesel.tick(0,0,false);this.cameraReady=false;}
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
      if(Math.abs(p.x)>48.6||Math.abs(p.z)>48.6)continue;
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
    const pz=clamp(this.position.z-Math.cos(yaw)*this.speed*dt+this.pushZ*dt,-46,46);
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
    const ideal=this.localPoint(.28,4.10+speed*.45,6.50+speed*.70,this.chase);
    const focus=this.localPoint(0,1.49,-.89-speed*.35,this.aim);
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
    this.diesel.tick(this.speed,input.forward,this.driving);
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
    this.driving=s.driving;this.cameraReady=false;this.impactKeep=s.impactKeep;this.clock=s.clock;
    this.rampPitch=s.rampPitch;this.rampRoll=s.rampRoll;
    this.yawKick=s.yawKick??0;this.impactLean=s.impactLean??0;this.sweepTime=s.sweepTime??0;
    if(this.driving)this.diesel.start();
    this.pose();
  }
  dispose(){this.chassis.removeFromParent();this.geometries.forEach(g=>g.dispose());this.material.dispose();this.diesel.dispose();}
}
