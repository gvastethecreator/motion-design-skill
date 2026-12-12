// Four four-second loops. All positions derive from the requested frame.
import {onSeek, start, plan, wait, rand} from '../SKILLS/motion-design/assets/starter/motion.js';

const c = document.querySelector('canvas').getContext('2d');
const {sin, cos, PI, pow, abs, floor} = Math;
const tau = PI*2;
for (const font of ['800 190px Manrope','600 20px Manrope','148px DM']) wait(document.fonts.load(font));
const box=(x,y,w,h,color)=>{ c.fillStyle=color; c.fillRect(x,y,w,h) };
const dot=(x,y,r,color)=>{ c.beginPath(); c.arc(x,y,r,0,tau); c.fillStyle=color; c.fill() };
function text(s,x,y,font,color,align='left',space=0) {
  c.font=font; c.textAlign=align; c.letterSpacing=space+'px'; c.fillStyle=color;
  c.fillText(s,x,y);
}
function label(s,x,y,color='#111',align='left') {
  text(s,x,y,'700 18px Manrope',color,align,2);
}
function gradient(y,h,colors) {
  const g=c.createLinearGradient(0,y,0,y+h);
  colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));
  return g;
}
const noise=document.createElement('canvas');
noise.width=1280; noise.height=720;
const nc=noise.getContext('2d'), pixels=nc.createImageData(1280,720);
let seed=37;
for(let i=0;i<pixels.data.length;i+=4){
  seed=Math.imul(seed,1664525)+1013904223|0;
  pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=seed>>>24;
  pixels.data[i+3]=255;
}
nc.putImageData(pixels,0,0);
function grain(amount){
  c.save();c.globalAlpha=amount;c.globalCompositeOperation='overlay';c.drawImage(noise,0,0);c.restore();
}

function tempo(a) {
  box(0,0,1280,720,'#ff5025');
  c.save();
  c.transform(1,-.103,-.205,1,65,36);
  c.font='800 248px Manrope';c.letterSpacing='-15px';
  const width=c.measureText('TEMPO').width+30;
  for(let j=-1;j<4;j++){
    const s=1.07+.12*cos(a*2+.5*j);
    c.save();c.translate(657,201+j*205);
    c.scale(s,1.08);
    c.textAlign='center';
    const shift=(j%2 ? -1:1)*width*(a/tau-.5);
    for(let k=-2;k<=2;k++){
      const x=k*width+shift;
      if(j===1){
        c.fillStyle='#141311';c.fillText('TEMPO',x,0);
      } else {
        c.strokeStyle='#141311'; c.lineWidth=3.8;c.strokeText('TEMPO',x,0);
      }
    }
    c.restore();
  }
  c.restore();
  c.save();c.translate(1000,460);c.rotate(-a+.27);
  for(let i=0;i<10;i++){c.rotate(tau/10);box(-12,0,24,107,'#fff4d9')}
  c.restore();grain(.12);
}

function afterglow(a) {
  const rise=30*cos(a);
  box(0,0,1280,720,gradient(-50,620,['#241631','#70405b','#e88061','#ffd88a']));
  for(let i=0;i<175;i++){
    const x=rand(39,i,1)*1280,y=rand(45,i,2)*282;
    dot(x,y,.3+rand(29,i,1)*1.1,'rgba(255,245,226,'+(.34+.3*sin(a+i))+')');
  }
  const sky=c.createRadialGradient(645,340+rise,90,645,340+rise,480);
  sky.addColorStop(0,'#ffc862aa');sky.addColorStop(1,'#ff9a7200');
  box(0,0,1280,720,sky);
  dot(645,344+rise,141,gradient(213+rise,280,['#fff7c7','#ffbc61']));
  const colors=['#d37359','#ba5549','#8e3d40','#59293a','#361d2c','#1d1321','#120e16'];
  for(let layer=0;layer<7;layer++){
    const offset=sin(a+.08*layer)*(9+layer*7);
    c.beginPath();c.moveTo(0,720);
    for(let x=0;x<=1280;x+=2){
      const u=x+offset;
      let y=480+39*layer-abs(u-640)*.22+sin(.008*u+layer*2)*44+sin(.017*u+layer)*15;
      for(let j=0;j<7;j++)y+=sin(u*.037*pow(1.95,j)+8*layer+j)*13/pow(1.56,j);
      c.lineTo(x,y);
    }
    c.lineTo(1280,720);c.fillStyle=colors[layer];c.fill();
  }
  for(let k=0;k<7;k++){
    const x=876+k*32+28*sin(a),y=338+k*5+18*sin(k);
    c.strokeStyle='#542a2b';c.lineWidth=2.4;c.beginPath();
    c.moveTo(x-10,y+5*sin(a*3+k));c.quadraticCurveTo(x-4,y-2,x,y+4);
    c.quadraticCurveTo(x+4,y-2,x+10,y+5*sin(a*3+k));c.stroke();
  }
  text('Afterglow',640,152+6*cos(a),'132px DM','#fff1d6','center',-5);
  text('A   S T U D Y   I N   L I G H T',640,634,'600 16px Manrope','#ffebd5','center',4);
  grain(.19);
}

function orbit(a) {
  box(0,0,1280,720,'#e7dac1');
  const offset=58*(1-cos(a));
  c.save();c.translate(825-offset,360);c.shadowColor='#371a1488';c.shadowBlur=20;c.shadowOffsetY=14;
  dot(0,0,275,'#111');c.shadowColor='transparent';
  const wax=c.createConicGradient(.4+.05*cos(a*2),0,0);
  ['#0e0e0e','#151515','#595758','#262628','#111','#111','#1e1d1b','#5f5d57','#171616','#111','#0e0e0e'].forEach((v,i)=>wax.addColorStop(i/10,v));
  dot(0,0,271,wax);
  for(let i=106;i<270;i+=2.4){
    c.beginPath();c.arc(0,0,i,0,tau);c.strokeStyle='#0008';c.lineWidth=1;c.stroke();
  }
  c.rotate(a);
  dot(0,0,99,'#f85631');dot(0,0,88,'#141414');dot(0,0,86,'#fac725');
  label('ORBIT',0,-35,'#141414','center');label('Side A',0,50,'#141414','center');
  dot(0,0,10,'#221f18');c.restore();
  c.save();c.translate(127+offset*.46,69);c.shadowColor='#39251188';c.shadowBlur=30;c.shadowOffsetY=18;
  box(0,0,584,584,'#ffca21');c.shadowColor='transparent';
  text('ORBIT',21,150,'800 175px Manrope','#141414','left',-12);
  box(27,177,530,3,'#171717');label('STEREO',27,562);label('33⅓ RPM',557,562,'#171717','right');
  c.save(); c.beginPath();c.rect(25,194,534,328);c.clip();c.translate(292,352);
  for(let i=0;i<17;i++){
    c.save();c.translate((i-8)*22,0);c.rotate(.18*sin(a)+.2);
    c.beginPath();c.ellipse(0,0,62+sin(i*.34+a)*32,158,0,0,tau);c.strokeStyle='#141414';c.lineWidth=8;c.stroke();
    c.restore();
  }
  c.restore();c.restore();grain(.16);
}

function signal(a) {
  box(0,0,1280,720,'#141610');
  for(let x=40;x<1280;x+=40)for(let y=40;y<720;y+=40)box(x,y,2,2,'#444836');
  c.save();c.globalCompositeOperation='lighter';
  for(let j=0;j<74;j++){
    const v=j/74;
    c.beginPath();
    for(let i=0;i<=440;i++){
      const u=i/440,x=1280*u;
      const amp=pow(sin(u*PI),1.4)*182;
      const y=350+148*(v-.5)+amp*(.94*sin(u*10+a+v*3)+.36*sin(17*u-2*a+v*2)+.12*cos(30*u+a*3-v*8));
      c.lineTo(x,y);
    }
    c.lineWidth=j%11===0?2:1.2;c.strokeStyle=j%11===0?'#c2ff4b':'#b3f64c88';c.stroke();
  }
  c.restore();
  label('SIGNAL   /   04',48,65,'#d5fa75');
  label('WAVE FIELD',1232,65,'#d5fa75','right');
  for(let k=0;k<84;k++){
    const h=5+35*pow(sin(k*.075+a),2)*abs(sin(k*8+a));
    box(47+4*k,662-h,2,h,'#c9fd56');
  }
  text('SINE',1230,668,'800 83px Manrope','#d4ff7a','right',-5);
  grain(.09);
}

plan(['Tempo','Afterglow','Orbit','Signal'].map((name,i)=>({name,at:i*4,profile:['dynamic','elegant','smooth','dynamic'][i]})));
onSeek((t,frame)=>{
  const draw=[tempo,afterglow,orbit,signal][floor(frame/120)%4];
  c.save();draw((frame%120)/120*tau);c.restore();
});
await start();
