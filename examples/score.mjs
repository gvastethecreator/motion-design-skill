// A 24-second score at 120 BPM. No samples. Run with node score.mjs <output.wav>.
import {writeFileSync} from 'node:fs';

const rate = 48000, seconds = 24, frames = rate*seconds;
const audio = [new Float32Array(frames), new Float32Array(frames)];
const tau = 2*Math.PI, hz = note=>440*2**((note-69)/12);
let seed=2415;
function hiss() { seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1; }
function voice(at,len,pan,fn){
  const start=Math.round(rate*at);
  for(let i=0; i<Math.min(frames-start,len*rate);i++){
    const t=i/rate;
    const s=fn(t)*Math.min(1,t*600,(len-t)*55);
    audio[0][i+start]+=s*Math.sqrt(1-pan);
    audio[1][i+start]+=s*Math.sqrt(1+pan);
  }
}
function key(at,n,vol,decay,pan=0){
  const w=tau*hz(n);
  voice(at,Math.min(2,decay*8),pan,t=>vol*Math.exp(-t/decay)*(
    Math.sin(w*t)+.31*Math.sin(w*t*2.004)*Math.exp(-t*5)+.15*Math.sin(w*t*3.03)*Math.exp(-t*17)));
}
const chords=[[38,57,60,64,65],[34,53,57,60,62],[41,57,60,65,67],[36,55,59,62,64]];
for(let bar=0;bar<12;bar++){
  const at=bar*2, chord=chords[bar<10 ? bar%4:0];
  for(const [i,n] of chord.entries()){
    const w=hz(n)*tau;
    voice(at,2.55,(i-2)*.19,t=>.031*Math.sin(t*w+.7*Math.sin(5*t))*Math.min(1,t*4)*Math.min(1,(2.55-t)*1.4));
  }
  key(at,chord[0]-(bar===0?0:12),.18,.61);
  if(bar<10){
    for(let i=0;i<4;i++){
      const beat=at+i*.5;
      if(i!==3||bar%2===1)voice(beat,.32,0,t=>.22*Math.exp(-t*14)*Math.sin(tau*(48*t+4*(1-Math.exp(-t*44)))));
      if(bar&&i%2)voice(beat,.19,.12,t=>.062*hiss()*Math.exp(-t*24));
      if(bar>=1)voice(beat+.25,.1,-.3,t=>.042*hiss()*Math.exp(-t*64));
    }
    for(const [i,n] of [1,2,4,3,2,4].entries()){
      const t=at+[0,.375,.625,1,1.375,1.75][i];
      if(bar===0 && i%2) continue;
      key(t,chord[n]+(i===2?12:0),.083,.15,i%2 ? .38:-.38);
      key(t+.375,chord[n],.017,.19,i%2 ? -.44:.44);
    }
  }else{
    key(at,chord[4]+12,.056,.49);
    if(bar===10)key(at+.5,chord[2]+12,.048,.68);
  }
}
for(const cut of [2,4,6,10,12,14,18,20]){
  let low=0;
  voice(cut-.36,.57,.15,t=>{
    low=low*.80+.20*hiss();
    return .11*low*Math.sin(Math.PI*t/.57)**3;
  });
}
const out=Buffer.alloc(44+frames*4);
out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);
out.writeUInt16LE(1,20);out.writeUInt16LE(2,22);out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*4,28);
out.writeUInt16LE(4,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(frames*4,40);
for(let i=0;i<frames;i++)for(let ch=0;ch<2;ch++){
  const sample=Math.tanh(audio[ch][i]*1.26)*Math.min(1,(frames-i)/rate);
  out.writeInt16LE(Math.round(sample*32767),44+4*i+2*ch);
}
writeFileSync(process.argv[2],out,{flag:'wx'});
