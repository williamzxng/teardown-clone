import * as THREE from 'three';
import {coastalBank,drawCoastalBank} from './coastal-bank';

type P=[number,number,number];
type Face=(a:P,b:P,c:P,color:number,d?:P)=>void;
const hash=(i:number,j:number)=>{const n=Math.sin(i*127.1+j*311.7)*43758.5453;return n-Math.floor(n);};

function solid(face:Face,x:number,y:number,z:number,w:number,h:number,d:number,c:number){
  const a:P=[x,y,z],b:P=[x+w,y,z],e:P=[x,y,z+d],f:P=[x+w,y,z+d],
    at:P=[x,y+h,z],bt:P=[x+w,y+h,z],et:P=[x,y+h,z+d],ft:P=[x+w,y+h,z+d];
  face(e,f,ft,c,et);face(b,a,at,c,bt);face(a,e,et,c,at);face(f,b,bt,c,ft);face(at,et,ft,c,bt);
}

// Long coarse facets make a continuous ridge behind the neighborhood, with no walls at its foot.
function uplands(face:Face){
  const y=(x:number,z:number)=>{
    const north=THREE.MathUtils.smoothstep(-z,86,115),west=THREE.MathUtils.smoothstep(-x,72,102),east=THREE.MathUtils.smoothstep(x,81,113);
    return -.16+north*(8+3.5*Math.cos(.075*x)+2*Math.sin(x*.14+z*.06))+west*(5+3*Math.cos(z*.091))+east*(5+3*Math.sin(z*.068));
  };
  for(let x=-133;x<130;x+=7)for(let z=-136;z<85;z+=7){
    const a:P=[x,y(x,z),z],b:P=[x,y(x,z+7),z+7],c:P=[x+7,y(x+7,z+7),z+7],d:P=[x+7,y(x+7,z),z];
    if(Math.max(a[1],b[1],c[1],d[1])<0)continue;
    const palette=z< -105?[0x899789,0x919e8d,0x859589]:[0x7e8c71,0x89957a,0x819071];
    const tint=palette[Math.floor(hash(x,z)*palette.length)];face(a,b,d,tint);face(b,c,d,tint);
  }
}

function tree(face:Face,x:number,z:number,h:number,r:number,seed:number){
  solid(face,x-.18,0,z-.18,.36,h*.8,.36,0x7a7260);
  // Three off-centre rings form a broad, irregular crown. Different catch-light
  // on each face keeps the treeline legible through the game's distance fog.
  const colors=[0x708364,0x80916e,0x899574,0x758a68],rings:P[][]=[];
  for(const [j,[height,scale]]of [[h*.39,.64],[h*.67,1],[h*.91,.67],[h,.29]].entries()){
    const ring:P[]=[];
    for(let i=0;i<7;i++){
      const angle=i*Math.PI*2/7,rad=r*(.80+.24*hash(seed,i))*scale;
      ring.push([x+Math.cos(angle)*rad+(j-1)*.1,height+(hash(i,seed)-.5)*.16,z+Math.sin(angle)*rad]);
    }rings.push(ring);
  }
  for(let j=0;j<3;j++)for(let i=0;i<7;i++){
    const n=(i+1)%7;face(rings[j][i],rings[j+1][i],rings[j+1][n],colors[(i+Math.floor(seed))%4],rings[j][n]);
  }
  for(let i=1;i<6;i++)face(rings[3][0],rings[3][i+1],rings[3][i],colors[2]);
}

/** The exposed rock and treeline share one mesh with the distant coastal hills. */
export function buildOutskirts(){
  const positions:number[]=[],colors:number[]=[],tint=new THREE.Color();
  const face:Face=(a,b,c,color,d)=>{
    tint.setHex(color);const vertices=d?[a,b,c,a,c,d]:[a,b,c];
    for(const v of vertices){positions.push(...v);colors.push(tint.r,tint.g,tint.b);}
  };
  uplands(face);
  drawCoastalBank(face);
  function ridgeTree(x:number,z:number,h:number,r:number,seed:number){
    const lift=coastalBank.heightAt(x,z);
    const raised=(p:P):P=>[p[0],p[1]+lift,p[2]];
    tree((a,b,c,t,d)=>face(raised(a),raised(b),raised(c),t,d&&raised(d)),x,z,h,r,seed);
  }
  for(let i=0;i<48;i++){
    const x=-84+i*3.65+hash(i,30)*2,z=-94+hash(i,15)*6;
    ridgeTree(x,z,3.5+hash(i,2)*4,1.5+hash(i,3)*1.4,i);
  }
  for(let i=0;i<39;i++){
    const z=-85+i*3.45;
    if(i%5!==3)ridgeTree(-84+hash(i,38)*5,z,4.25+hash(i,11)*3.6,2+hash(i,6)*.95,i+48);
    if(i%3!==1)ridgeTree(80+hash(i,3)*6,z,3.8+hash(i,17)*2,1.5+hash(i,68),i+89);
    if(i%2===0)ridgeTree(-78+i*4.0,64+hash(i,39)*5,3.5+hash(i,31)*3,1.8+hash(i,24),i+125);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true}));mesh.name='Coastal rock banks and treeline';return mesh;
}
