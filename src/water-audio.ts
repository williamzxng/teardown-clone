import { Vector3, type Camera } from 'three';
import { existingGameAudio, unlockGameAudio } from './game-audio';

type MovingWater={x:number;y:number;z:number;vx:number;vy:number;vz:number};
type Outlet=MovingWater&{rate:number};
type Parcel=MovingWater&{volume:number};
type Voice={source:AudioBufferSourceNode;cut:BiquadFilterNode;level:GainNode};
type WaterBuffers={noise:AudioBuffer;plip:AudioBuffer};
const buffers=new WeakMap<AudioContext,WaterBuffers>();

function waterBuffers(ctx:AudioContext):WaterBuffers{
  const previous=buffers.get(ctx);if(previous)return previous;
  const rate=ctx.sampleRate,noise=ctx.createBuffer(1,Math.ceil(rate*2.7),rate),plip=ctx.createBuffer(1,Math.ceil(rate*.18),rate);
  let seed=1298437;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
  const hiss=noise.getChannelData(0);let brown=0;
  for(let i=0;i<hiss.length;i++){
    const white=random();brown=.951*brown+.049*white;
    hiss[i]=white*.40+brown*1.75;
  }
  const drip=plip.getChannelData(0);let phase=0;
  for(let i=0;i<drip.length;i++){
    const t=i/rate;
    phase+=2*Math.PI*(570+570*(1-Math.exp(-26*t)))/rate;
    const attack=1-Math.exp(-730*t),tail=1-i/drip.length;
    drip[i]=attack*tail*(Math.sin(phase)*.28*Math.exp(-51*t)+hiss[i]*.94*Math.exp(-28*t));
  }
  const result={noise,plip};buffers.set(ctx,result);return result;
}

class FlowSound{
  readonly master:GainNode;
  readonly lip:StereoPannerNode;
  readonly landing:StereoPannerNode;
  readonly hiss:Voice;
  readonly surge:Voice;
  readonly wash:Voice;
  private readonly bubbles=new Map<AudioBufferSourceNode,GainNode>();
  private readonly buffers:WaterBuffers;

  constructor(readonly ctx:AudioContext){
    this.buffers=waterBuffers(ctx);
    this.master=ctx.createGain();this.master.gain.value=0;this.master.connect(ctx.destination);
    this.lip=ctx.createStereoPanner();this.landing=ctx.createStereoPanner();
    this.lip.connect(this.master);this.landing.connect(this.master);
    this.hiss=this.layer('bandpass',2150,.68,this.lip,0);
    this.surge=this.layer('lowpass',410,.62,this.lip,.91);
    this.wash=this.layer('bandpass',1020,.52,this.landing,1.63);
  }

  private layer(type:BiquadFilterType,hz:number,q:number,pan:StereoPannerNode,offset:number):Voice{
    const source=this.ctx.createBufferSource(),cut=this.ctx.createBiquadFilter(),level=this.ctx.createGain();
    source.buffer=this.buffers.noise;source.loop=true;cut.type=type;cut.frequency.value=hz;cut.Q.value=q;level.gain.value=0;
    source.connect(cut);cut.connect(level);level.connect(pan);source.start(0,offset);
    return {source,cut,level};
  }

  plip(volume:number,pitch:number){
    if(this.bubbles.size>=3)return;
    const src=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    src.buffer=this.buffers.plip;src.playbackRate.value=pitch;gain.gain.value=volume;
    src.connect(gain);gain.connect(this.landing);this.bubbles.set(src,gain);
    src.onended=()=>{src.disconnect();gain.disconnect();this.bubbles.delete(src);};
    src.start();
  }

  dispose(){
    for(const {source,cut,level} of [this.hiss,this.surge,this.wash]){
      source.stop();source.disconnect();cut.disconnect();level.disconnect();
    }
    for(const [src,gain] of this.bubbles){src.onended=null;src.stop();src.disconnect();gain.disconnect();}
    this.bubbles.clear();this.lip.disconnect();this.landing.disconnect();this.master.disconnect();
  }
}

function approach(param:AudioParam,value:number,now:number,seconds:number){param.setTargetAtTime(value,now,seconds);}

/** One spatial sound at the breach and another at the actual point of impact. */
export class WaterAudio{
  private graph?:FlowSound;
  private muted=false;
  private paused=true;
  private readonly listener=new Vector3();
  private readonly right=new Vector3(1,0,0);
  private readonly lip=new Vector3();
  private readonly hit=new Vector3();
  private readonly hitSum=new Vector3();
  private impactWeight=0;
  private wash=0;
  private previousRate=0;
  private surge=0;
  private quiet=0;
  private cadence=0;
  private bubble=0;
  private sequence=0;

  unlock(){unlockGameAudio();}
  setState(muted:boolean,paused:boolean){
    if(muted===this.muted&&paused===this.paused)return;
    this.muted=muted;this.paused=paused;
    if(this.graph)approach(this.graph.master.gain,muted||paused?0:1,this.graph.ctx.currentTime,.018);
  }
  setListener(camera:Camera){
    camera.getWorldPosition(this.listener);this.right.setFromMatrixColumn(camera.matrixWorld,0).normalize();
  }

  impact(x:number,y:number,z:number,volume:number,speed:number){
    if(this.muted||this.paused)return;
    const impulse=volume*Math.min(14,speed);
    this.impactWeight+=impulse;
    this.hitSum.x+=x*impulse;this.hitSum.y+=y*impulse;this.hitSum.z+=z*impulse;
  }

  private position(point:Vector3,pan:StereoPannerNode,now:number){
    const dx=point.x-this.listener.x,dy=point.y-this.listener.y,dz=point.z-this.listener.z;
    const distance=Math.hypot(dx,dy,dz);
    const stereo=(dx*this.right.x+dy*this.right.y+dz*this.right.z)/Math.max(distance,1);
    approach(pan.pan,Math.max(-1,Math.min(1,stereo*.92)),now,.065);
    return 1/(1+(distance/10)**1.65);
  }

  update(dt:number,outlets:readonly Outlet[],drops:readonly Parcel[],collapsed:boolean){
    if(dt<=0||this.paused||this.muted)return;
    const ctx=existingGameAudio();if(!ctx||ctx.state!=='running'){this.impactWeight=0;this.hitSum.set(0,0,0);return;}
    this.cadence+=dt;
    if(this.cadence<.045)return;
    const step=this.cadence;this.cadence=0;
    let rate=0,speed=0,x=0,y=0,z=0;
    for(const o of outlets){
      if(o.rate<=0)continue;
      rate+=o.rate;speed+=o.rate*Math.hypot(o.vx,o.vy,o.vz);x+=o.x*o.rate;y+=o.y*o.rate;z+=o.z*o.rate;
    }
    // When the floor disappears, the falling mass carries its rush toward the ground.
    if(collapsed)for(const d of drops){
      const weight=d.volume*Math.min(1,Math.max(0,-d.vy)/5)*.3;
      rate+=weight;speed+=weight*Math.hypot(d.vx,d.vy,d.vz);x+=weight*d.x;y+=weight*d.y;z+=weight*d.z;
    }
    if(rate>0){this.lip.set(x/rate,y/rate,z/rate);speed/=rate;}
    const hits=this.impactWeight;
    if(hits>0)this.hit.copy(this.hitSum).multiplyScalar(1/hits);
    this.impactWeight=0;this.hitSum.set(0,0,0);
    const persistence=Math.exp(-step/.21);
    this.wash=this.wash*persistence+(1-persistence)*hits/step;
    this.surge=this.surge*Math.exp(-step/.54)+Math.max(0,rate-this.previousRate);
    this.previousRate=rate;
    if(rate<.0005&&this.wash<.008&&this.surge<.002){
      this.quiet+=step;
      if(this.quiet>1.1){if(this.graph){this.graph.dispose();this.graph=undefined;}return;}
      if(!this.graph)return;
    }else this.quiet=0;
    if(!this.graph)this.graph=new FlowSound(ctx);
    const g=this.graph,now=ctx.currentTime;
    const lipDistance=this.position(this.lip,g.lip,now),hitDistance=this.position(this.hit,g.landing,now);
    const leak=Math.sqrt(rate/(rate+.24)),pour=rate/(1.45+rate),surge=this.surge/(.7+this.surge),wash=this.wash/(3.6+this.wash);
    approach(g.master.gain,1,now,.03);
    approach(g.hiss.cut.frequency,900+Math.min(2350,470*speed)*(.58+.42*lipDistance),now,.085);
    approach(g.surge.cut.frequency,210+430*pour+220*surge,now,.12);
    approach(g.wash.cut.frequency,(690+1350*Math.sqrt(wash))*(.53+.47*hitDistance),now,.11);
    approach(g.hiss.level.gain,lipDistance*leak*(.49-.21*pour),now,.06);
    approach(g.surge.level.gain,lipDistance*(pour*.40+surge*.44),now,.1);
    approach(g.wash.level.gain,hitDistance*Math.sqrt(wash)*.69,now,.095);
    this.bubble-=step;
    if(hits>.008&&this.bubble<=0){
      // Successive spray impacts have different resonances; a thin trickle has more distinct drops.
      const variation=(++this.sequence*.61803399)%1;
      g.plip(hitDistance*(.095+.09*(1-wash)),.73+variation*.62);
      this.bubble=.16+.31*variation+.15*wash;
    }
  }

  reset(){
    this.graph?.dispose();this.graph=undefined;
    this.impactWeight=this.wash=this.previousRate=this.surge=this.quiet=this.cadence=this.bubble=0;
    this.hitSum.set(0,0,0);
  }
}
