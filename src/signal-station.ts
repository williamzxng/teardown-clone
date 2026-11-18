import { relativeBox, type RoomBox, type RoomLabel, type RoomPlace } from './interiors';

const sx=-20,sz=12;
const dark=0x385b5c, teal=0x557d79, pale=0xe8d9b4, oak=0x9e7854,
  iron=0x526363, glass=0x94b7b1, yellow=0xddab51, red=0xb85742;

// All solid parts, including the radios and furniture, can be rebuilt on a legacy save.
export function buildSignalStation(box:RoomBox){
  const b=relativeBox(box,sx,0,sz);
  b(0,0,0,10,.25,9,0xa09982,'stone');
  b(3.5,0,-1,6.5,.25,0,0xb8af98,'stone');
  const siding=[0x678d85,0x6b9288,0x74998c,0x678d83];
  // Ground floor. White framed bay windows face the street on the north and east.
  for(let j=0;j<6;j++){
    const y=.25+j*.5,c=siding[j%4],windows=j>=2&&j<5;
    b(0,y,8.75,10,y+.5,9,c,'wood');b(0,y,0,.25,y+.5,8.75,c,'wood');
    for(const [l,r] of windows?[[0,.75],[3.5,4.25],[6.25,6.75],[9.25,10]]:[[0,4.25],[6.25,10]])
      b(l,y,0,r,y+.5,.25,c,'wood');
    for(const [back,front] of windows?[[.25,1],[3.5,4],[6.5,8.75]]:[[.25,8.75]])
      b(9.75,y,back,10,y+.5,front,c,'wood');
  }
  b(4.25,2.5,0,6.25,3.25,.25,dark,'wood');
  for(const [a,e] of [[.75,3.5],[6.75,9.25]]){
    b(a,1,0,e,1.25,.25,pale,'wood');b(a,2.75,0,e,3,.25,pale,'wood');
    b(a,1.25,0,e,2.75,.25,glass,'glass');
    b(a+1.25,1.25,0,a+1.5,2.75,.25,pale,'wood');
  }
  for(const z of [1,4]){
    b(9.75,1,z,10.25,1.25,z+2.5,pale,'wood');
    b(9.75,1.25,z,10,2.75,z+2.5,glass,'glass');
    b(9.75,1.25,z+1.25,10,2.75,z+1.5,pale,'wood');
  }
  for(const x of [0,9.75])for(const z of [0,8.75])b(x,.25,z,x+.25,3.25,z+.25,pale,'wood');
  // A 13-tread stair reaches the open gallery through a matching hole in the floor.
  b(0,3.25,0,.75,3.5,9,oak,'wood');b(2.5,3.25,0,10,3.5,9,oak,'wood');
  b(.75,3.25,0,2.5,3.5,1.75,oak,'wood');b(.75,3.25,8.25,2.5,3.5,9,oak,'wood');
  for(let i=0;i<13;i++){
    const z=8.25-(i+1)*.5,y=.5+i*.25;
    b(.75,Math.max(.25,y-.5),z,2.5,y,z+.5,i%3?oak:0xb09062,'wood');
  }
  b(-.25,3,0,10.25,3.25,.25,dark,'wood');
  b(9.75,2.75,3.5,10.25,3.50,6.75,dark,'wood');
  // Radio desk with two different receivers, tuning controls, a speaker and a chart.
  for(const x of [5.75,8.75])b(x,.25,7.25,x+.50,1,8.50,oak,'wood');
  b(5.5,1,7,9.5,1.25,8.75,0xb79668,'wood');
  for(let i=0;i<2;i++){
    const x=6+i*1.5,col=i?dark:0x687d72;
    b(x,1.25,7.5,x+1.25,2,8.5,col,'metal');
    b(x+.25,1.50,7.25,x+.75,1.75,7.5,i?0x8fbaba:yellow,'glass');
    b(x+.75,1.25,7.25,x+1,1.50,7.5,iron,'metal');
  }
  b(6.75,.25,5.75,7.5,.75,6.5,oak,'wood');
  b(6.5,.75,5.5,7.75,1,6.75,teal,'wood');b(6.5,1,5.5,7.75,1.50,5.75,teal,'wood');
  // Signal locker and pennants; coloured blocks are part of the destructible building.
  b(3,.25,8,5,1.5,8.75,dark,'wood');
  for(const x of [3.25,4.25])b(x,.5,7.75,x+.5,1.25,8,pale,'wood');
  b(3,2.5,8.5,5.5,2.75,8.75,oak,'wood');
  for(let i=0;i<3;i++){
    const x=3+i*.75;
    b(x,1.75,8.25,x+.5,2.5,8.5,[red,yellow,teal][i],'wood');
    b(x,2,8,x+.5,2.25,8.25,i===1?dark:pale,'wood');
  }
  // The lookout has a working-height chart desk, window seats and a roof signal mast.
  const left=3.25,right=9.25,near=2.25,far=8.25;
  b(left,3.5,far-.25,right,6,far,dark,'wood');
  b(left,3.5,near,left+.25,6,far,dark,'wood');
  b(5.25,3.5,near,right,4.5,near+.25,teal,'wood');b(left,3.5,near,3.75,6,near+.25,teal,'wood');
  b(3.75,5.75,near,5.25,6,near+.25,pale,'wood');
  b(5.25,4.5,near,right,5.75,near+.25,glass,'glass');
  b(5.25,5.75,near,right,6,near+.25,pale,'wood');
  b(right-.25,3.5,near,right,4.5,far,teal,'wood');b(right-.25,4.5,near,right,5.75,far,glass,'glass');
  for(const z of [near,4.25,6.25,far-.25])b(right-.25,4.5,z,right,6,z+.25,pale,'wood');
  for(const x of [5.25,7.25])b(x,4.5,near,x+.25,6,near+.25,pale,'wood');
  b(left-.25,6,near-.25,right+.25,6.25,far+.25,pale,'wood');
  b(left-.50,6.25,near-.5,right+.5,6.50,far+.50,dark,'metal');
  b(4,6.5,7,4.50,8.25,7.5,oak,'wood');b(3.50,7.75,7,5.5,8,7.25,oak,'wood');
  b(4.5,7.25,7,5,7.75,7.25,yellow,'wood');b(5,7.5,7,5.5,7.75,7.25,dark,'wood');
  b(3.5,7.25,7,4,7.75,7.25,red,'wood');
  b(7.75,6.5,5.75,8.25,7,6.25,iron,'metal');b(7.75,7,5.75,8.25,7.5,6.25,0xe5b96c,'glass');
  b(7.50,7.5,5.50,8.50,7.75,6.50,iron,'metal');
  // Low rail, open staircase landing and binocular stand overlooking the old town.
  for(const x of [.25,2.75,5.25,7.75,9.5])b(x,3.50,0,x+.25,4.25,.25,pale,'wood');
  b(0,4.25,0,10,4.50,.25,teal,'wood');
  b(7.50,3.50,1,8,4.25,1.5,iron,'metal');
  b(7.25,4.25,.75,8.25,4.50,1.50,iron,'metal');
  for(const x of [7.25,8])b(x,4.50,.50,x+.25,4.75,1.50,dark,'metal');
  for(const x of [4.5,7.25])b(x,3.50,6.50,x+.25,4.25,7.50,oak,'wood');
  b(4.25,4.25,6.25,7.75,4.50,7.75,0xbea476,'wood');
  b(8,3.50,3.25,8.75,3.75,5.25,oak,'wood');b(7.75,3.75,3.25,8.75,4,5.25,teal,'wood');
}

export function labelAndSetStation(label:RoomLabel,place:RoomPlace) {
  label('SIGNAL STATION',sx+10.255,3.14,sz+5.13,2.8,.30,'#f2dfaf',[sx+10.12,3.14,sz+5.13],Math.PI/2,'bold 90px Georgia');
  label('HARBOUR RADIO',sx+6.92,3.12,sz-.008,4.33,.175,'#ebd7a4',[sx+6.9,3.11,sz+.12],Math.PI);
  label('TIDE TABLE',sx+6.18,5.23,sz+7.993,2.05,.27,'#e5d7ae',[sx+6.18,5.23,sz+8.12],Math.PI);
  place(sx+5.87,1.25,sz+7.47,.22,'loose-page');
  place(sx+9.03,1.25,sz+7.79,-.13,'green-book');
  place(sx+5.44,4.50,sz+6.78,.21,'blue-book','loose-page');
  place(sx+6.60,4.50,sz+7.04,-.29,'newspaper');
}
