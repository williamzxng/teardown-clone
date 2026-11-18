import * as THREE from 'three';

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

function house(worldFace:Face,x:number,z:number,yaw:number,kind:number){
  const co=Math.cos(yaw),si=Math.sin(yaw),point=([a,y,f]:P):P=>[x+co*a+si*f,y,z-si*a+co*f];
  const face:Face=(a,b,c,t,d)=>worldFace(point(a),point(b),point(c),t,d&&point(d));
  const palettes=[[0xcbb995,0x627468],[0xb38670,0x68747b],[0xc8bcaa,0x936c57],[0xb0b8a4,0x697c76],[0xb79770,0x6d7472]];
  const [wall,roof]=palettes[kind%palettes.length],cream=0xd6c8a8,window=0x617d7e,wood=0x71695b;
  const w=[6.8,8.6,6,7.5,8][kind%5],d=[4.9,4.5,5.8,5,5.5][kind%5],h=kind%4===1?4.55:3.05;
  const front=d/2,left=-w/2;
  solid(face,left,0,-front,w,h,d,wall);
  const pitch=(l:number,r:number,back:number,f:number,base:number,apex:number,ridgeFront:boolean,material:number)=>{
    const mid=(l+r)/2,cz=(back+f)/2;
    if(ridgeFront){
      face([l,base,f],[r,base,f],[mid,apex,f],wall);face([r,base,back],[l,base,back],[mid,apex,back],wall);
      face([l,base-.12,back],[l,base-.12,f],[mid,apex,f],material,[mid,apex,back]);
      face([mid,apex,back],[mid,apex,f],[r,base-.12,f],material,[r,base-.12,back]);
      face([l,base-.18,f+.012],[mid,apex-.14,f+.012],[mid,apex+.04,f+.012],material,[l,base+.02,f+.012]);
      face([mid,apex-.14,f+.012],[r,base-.18,f+.012],[r,base+.02,f+.012],material,[mid,apex+.04,f+.012]);
    }else{
      face([l,base,back],[l,base,f],[l,apex,cz],wall);face([r,base,f],[r,base,back],[r,apex,cz],wall);
      face([l,base,back],[l,apex,cz],[r,apex,cz],material,[r,base,back]);
      face([l,apex,cz],[l,base,f],[r,base,f],material,[r,apex,cz]);
      solid(face,l,base-.14,f-.10,r-l,.16,.12,wood);
    }
  };
  pitch(left-.32,-left+.32,-front-.30,front+.32,h,h+2.15,kind%3===0,roof);
  for(const wx of [left+.72,-left-2]){
    solid(face,wx-.1,.8,front,1.40,1.5,.17,cream);solid(face,wx,1,front+.17,1.20,1.14,.09,window);
    solid(face,wx+.52,1,front+.26,.12,1.14,.06,cream);
    if(kind%4===1)solid(face,wx,3.04,front+.02,1.2,1,.12,window);
  }
  for(const wz of [-front+.8,.6]){
    solid(face,-left,1,wz,.09,1.18,1.1,window);solid(face,left-.09,1,wz,.09,1.18,1.1,window);
  }
  solid(face,-.54,0,front,1.08,2.24,.13,wood);solid(face,-.35,1.18,front+.13,.70,.76,.06,window);
  solid(face,-1,0,front,2,.18,.86,0xaa9e85);
  for(const px of [-1.1,.91])solid(face,px,0,front+.72,.17,2.3,.19,cream);
  pitch(-1.35,1.35,front-.02,front+1.1,2.3,2.95,true,roof);
  solid(face,left+w*.22,h-1,-.75,.68,3.1,.72,0xa77158);solid(face,left+w*.22-.09,h+2.1,-.84,.86,.20,.90,0xb09175);
  if(kind%3===2){
    solid(face,left-.75,0,-front+1.6,2,2.4,2.9,wall);pitch(left-1,-w/2+1.5,-front+1.4,-front+4.8,2.4,3.2,true,roof);
  }
  for(const [a,e] of [[left-.55,-.70],[.68,-left+.55]]){
    for(let px=a;px<e;px+=1.2)solid(face,px,0,front+2.20,.15,.84,.15,cream);
    solid(face,a,.45,front+2.20,e-a,.12,.14,cream);
  }
}

/** The hills, trees and houses past the playable boundary share one static draw. */
export function buildOutskirts(){
  const positions:number[]=[],colors:number[]=[],tint=new THREE.Color();
  const face:Face=(a,b,c,color,d)=>{
    tint.setHex(color);const vertices=d?[a,b,c,a,c,d]:[a,b,c];
    for(const v of vertices){positions.push(...v);colors.push(tint.r,tint.g,tint.b);}
  };
  uplands(face);
  const homes:[number,number,number,number][]=[[-60,-55,1.50,3],[-65,-46,1.64,0],[-58,-31,1.46,2],[-67,-21,1.8,1],
    [-61,-10,1.39,4],[-65,3,1.65,2],[-59,15,1.85,0],[-69,26,1.38,3],[-45,-74,.10,2],[-29,-69,.15,1],
    [-15,-74,-.15,0],[3,-73,.18,4],[18,-69,-.25,2],[32,-75,.26,3],[48,-71,-.28,0],[58,-52,-1.7,4],[62,-37,-1.4,2],[62,-20,-1.62,0]];
  for(const [x,z,yaw,kind] of homes)house(face,x,z,yaw,kind);
  for(let i=0;i<48;i++){
    const x=-76+i*3.45+hash(i,30)*2.0,z=-86+hash(i,15)*6;
    tree(face,x,z,3.5+hash(i,2)*4,1.5+hash(i,3)*1.4,i);
  }
  for(let i=0;i<38;i++){
    const z=-79+i*3.45;
    if(i%5!==3)tree(face,-74+hash(i,38)*4,z,4.25+hash(i,11)*3.6,2+hash(i,6)*.95,i+48);
    if(i%3===1)tree(face,69+hash(i,3)*3,z,3.8+hash(i,17)*2,1.5+hash(i,68),i+89);
  }
  for(const [x,z,h] of [[-57,-48,5],[-58,-19,4.3],[-54,-7,4.8],[-58,9,5],[-35,-69,4.9],[-6,-72,6],[25,-67,4.9],[57,-45,5.3]])tree(face,x,z,h,2.1,13);
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true}));mesh.name='Outer neighborhood and coastal hills';return mesh;
}
