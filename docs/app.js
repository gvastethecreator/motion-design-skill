const local = (en, es) => document.documentElement.lang === "es" ? es : en;
const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const economical = () => reduce.matches || navigator.connection?.saveData;
const icon = (node,id) => node.querySelector('use').setAttribute('href','#'+id);
const two = n => String(n).padStart(2,'0');

const captions = {
  'Kinetic type':'Tipografía en movimiento', 'Title sequence':'Secuencia de títulos',
  'Product film':'Video de producto', 'Generative motion':'Movimiento generativo',
  'Visual identity':'Identidad visual', 'Data animation':'Animación de datos', Film:'Video',
  'a rotating trefoil of 180 vermilion fins':'un trébol que gira con 180 aletas de color bermellón',
  'a folded ring of polished silver plates':'un anillo plegado de placas de plata pulida',
  'a six-petal lilac sculpture':'una escultura lila de seis pétalos',
  Linear:'Lineal', 'Ease out':'Desaceleración', 'Ease in-out':'Aceleración y frenado', Overshoot:'Sobrepaso'
};
const caption = text => local(text, captions[text]);
const works = [
  ['tempo','Tempo','Kinetic type','Animate TEMPO on a diagonal vermilion poster. Move the outlined rows against the solid type. Rotate a cream star on the same four-second loop.'],
  ['afterglow','Afterglow','Title sequence','Open on a film-grain sunset. Let seven mountain ridges drift at different speeds and keep the title Afterglow still enough to read. Close the loop in four seconds.'],
  ['cozy','Cozy Studio','Product film','Use the four supplied cat prints. Keep the same silhouette as each poster lands on a stack. Let the labels settle before the next cut. Give the last print two seconds.'],
  ['signal','Signal','Generative motion','Draw 74 lime sine waves on charcoal. Let two frequencies travel in opposite directions. Match position and speed at the four-second loop seam.'],
  ['orbit','Orbit','Visual identity','Design a yellow ORBIT record sleeve. Rotate the vinyl once in four seconds as it slides out and back. Keep the grooves fine and the sleeve typography crisp.'],
  ['tokens','TokenUsage','Data animation','Turn a 30-day sample into an eight-second calendar. Reveal three days per beat, count active cells only, label the sample data and hold the complete month.']
];
const forms = [
  ['coil','Coil','a rotating trefoil of 180 vermilion fins'],
  ['fold','Fold','a folded ring of polished silver plates'],
  ['bloom','Bloom','a six-petal lilac sculpture']
];
const reel = ['reel','Motion Design — Showreel','Film','Direct a 24-second reel. Open on a rotating sculpture, cut between type, music and product studies on a 120 BPM grid, then land on a sunset title.'];
const hero = $('#form'), toggle = $('#toggle'), seek = $('#seek'), modal = $('#viewer');
const previews = $('#previews'), videos = new Set();
let index = 0, playing = !economical(), gallery = !economical();
let visible = false, scrubbing = false, request = 0;
function paintTime(frame) {
  seek.value = frame;
  $('.ruler').style.setProperty('--pct',(100*frame/239)+'%');
  $('#now').textContent = '00:'+two(Math.floor(frame/30))+':'+two(frame%30);
  seek.setAttribute('aria-valuetext',local("Frame ", "Cuadro ")+(frame+1)+local(" of 240", " de 240"));
}
function tick(){
  if (!scrubbing) paintTime(Math.min(239,Math.floor(hero.currentTime*30)));
  if (!hero.paused) request = requestAnimationFrame(tick);
}
hero.addEventListener('playing',()=>{ cancelAnimationFrame(request); tick(); });
hero.addEventListener('pause',()=>cancelAnimationFrame(request));
function updateHero(){
  const [id] = forms[index];
  icon(toggle,playing ? 'pause':'play');
  toggle.setAttribute('aria-label',playing?local("Pause animation", "Pausar animación"):local("Play animation", "Reproducir animación"));
  if (!playing || !visible || modal.open || document.hidden || scrubbing) {
    hero.pause();
    return;
  }
  if (!hero.hasAttribute('src')) hero.src = '/motion-design-skill/assets/'+id+'.mp4';
  hero.play().catch(err=>{
    if (err.name==='AbortError' || forms[index][0]!==id) return;
    playing = false;
    updateHero();
    if (err.name!=='NotAllowedError') notify(local("Could not play this clip.", "No se pudo reproducir el video."));
  });
}
function changeForm(by){
  index = (index+forms.length+by)%forms.length;
  const [id,title,alt] = forms[index];
  hero.pause();
  hero.removeAttribute('src');
  hero.poster='/motion-design-skill/assets/'+id+'.webp';
  hero.setAttribute('aria-label',title+', '+caption(alt));
  hero.load();
  $('#name').textContent=title;
  $('#number').textContent=two(index+1)+' / '+two(forms.length);
  paintTime(0);
  updateHero();
}
toggle.onclick=()=>{ playing=!playing; updateHero(); };
$('#prev').onclick=()=>changeForm(-1);
$('#next').onclick=()=>changeForm(1);
seek.addEventListener('pointerdown',()=>{ scrubbing=true; hero.pause(); });
function release(){
  if (!scrubbing) return;
  scrubbing=false;updateHero();
}
window.addEventListener('pointerup',release);
window.addEventListener('pointercancel',release);
seek.addEventListener('input',()=>{
  const frame=Number(seek.value);
  hero.preload='auto';
  if (!hero.hasAttribute('src')) hero.src='/motion-design-skill/assets/'+forms[index][0]+'.mp4';
  hero.currentTime=(frame+.1)/30;
  paintTime(frame);
});
seek.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key)) {
    playing=false;updateHero();
  }
});
function previewVideo(v){
  if(!gallery || modal.open || document.hidden || !videos.has(v)) { v.pause();return; }
  if (!v.hasAttribute('src')) v.src=v.dataset.video;
  v.play().catch(e=>{ if(e.name!=='AbortError') v.pause(); });
}
function refresh(){
  updateHero();
  icon(previews,gallery?'pause':'play');
  previews.setAttribute('aria-pressed',String(gallery));
  previews.querySelector('span').textContent=gallery?local("Pause previews", "Pausar vistas previas"):local("Play previews", "Reproducir vistas previas");
  videos.forEach(previewVideo);
}
const observer = new IntersectionObserver(entries=>{
  for(const entry of entries){
    const v=entry.target;
    const inView=entry.isIntersecting && entry.intersectionRatio>=.08;
    if (v===hero){visible=inView;updateHero();continue;}
    if (inView) videos.add(v);else videos.delete(v);
    previewVideo(v);
  }
},{threshold:[0,.08]});
observer.observe(hero);
previews.onclick=()=>{ gallery=!gallery;refresh(); };
for(const [i,work] of works.entries()){
  const [id,title,tag] = work;
  const item=document.createElement('button');
  item.className='card';
  item.setAttribute('aria-label',local("Watch ", "Ver ")+title+' — '+caption(tag));
  item.innerHTML='<div class="shot"><video muted playsinline loop preload="none" tabindex="-1" aria-hidden="true" poster="/motion-design-skill/assets/'+id+'.webp" data-video="/motion-design-skill/assets/'+id+'.mp4"></video></div>'+
    '<div class="caption"><span class="index">'+two(i+1)+'</span><strong>'+title+'</strong><span class="tag">'+caption(tag)+'</span>'+
    '<span class="corner"><svg><use href="#up"/></svg></span></div>';
  $('#grid').append(item);
  document.addEventListener('site-language', () => {
    item.querySelector('.tag').textContent=caption(tag);
    item.setAttribute('aria-label', local('Watch ', 'Ver ')+title+' — '+caption(tag));
  });
  item.onclick=()=>openFilm(work);
  observer.observe(item.querySelector('video'));
}
function openFilm([id,title,tag,brief]){
  icon(modal.querySelector('[data-copy]'),'copy');
  $('#work-title').textContent=title;
  $('#prompt').textContent=brief;
  const film=document.createElement('video');
  film.controls=true;film.playsInline=true;
  film.loop=id!=='reel' && !reduce.matches;
  film.src='/motion-design-skill/assets/'+id+'.mp4';
  film.setAttribute('aria-label',title+' — '+caption(tag));
  $('#media').replaceChildren(film);
  modal.showModal();refresh();
  film.play().catch(()=>{ /* Native controls remain available. */ });
}
$('#reel').onclick=()=>openFilm(reel);
$('#close').onclick=()=>modal.close();
modal.addEventListener('click',e=>{
  if (e.target!==modal) return;
  const r=modal.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) modal.close();
});
modal.addEventListener('close',()=>{
  const film=$('#media video');
  if(film){ film.pause();film.removeAttribute('src');film.load();film.remove(); }
  $('.toast').classList.remove('show');refresh();
});

const curves = [
  ['Linear','#e7e7e3',t=>t],
  ['Ease out','#ff643c',t=>1-(1-t)**4],
  ['Ease in-out','#cfa2f9',t=>t*t*(3-2*t)],
  ['Overshoot','#d0f570',t=>1+2.7*(t-1)**3+1.7*(t-1)**2]
];
const balls=curves.map(([title,color,curve])=>{
  const row=document.createElement('div');
  document.addEventListener('site-language', () => row.querySelector('strong').textContent=caption(title));
  row.className='track';
  row.style.setProperty('--tone',color);
  const points=Array.from({length:65},(_,i)=>(2+i*1.18)+','+(46-curve(i/64)*37)).join(' ');
  row.innerHTML='<strong>'+caption(title)+'</strong><svg viewBox="0 0 80 50" aria-hidden="true"><polyline points="'+points+'"/></svg><div class="path"><i class="ball"></i></div>';
  $('.tracks').append(row);
  return row.querySelector('.ball');
});
const duration=$('#duration');
let demo=0, reversed=false;
function position(t) {
  curves.forEach(([, ,curve],i)=>{
    balls[i].style.left=100*(reversed ? 1-curve(t):curve(t))+'%';
  });
}
function finishDemo(){
  cancelAnimationFrame(demo);demo=0;
  position(1); reversed=!reversed;
}
$('#race').onclick=()=>{
  cancelAnimationFrame(demo);
  const start=performance.now();
  const ms=Number(duration.value);
  function advance(now){
    const t=Math.min(1,Math.max(0,(now-start)/ms));
    if(t===1){finishDemo();return;}
    position(t);demo=requestAnimationFrame(advance);
  }
  advance(start);
};
duration.oninput=()=>{ $('#ms').textContent=duration.value+' ms'; };
reduce.addEventListener('change',()=>{
  if(reduce.matches && demo) finishDemo();
  gallery=playing=!economical();refresh();
});
document.addEventListener('visibilitychange',refresh);
refresh();

let toastTimer;
document.addEventListener('site-language', () => {
  const [,title,alt] = forms[index];
  hero.setAttribute('aria-label', title+', '+caption(alt));
  paintTime(Number(seek.value));
  refresh();
});
function notify(message){
  const toast=$('.toast');
  (modal.open?modal:document.body).append(toast);
  toast.textContent=message;toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove('show'),2300);
}
document.querySelectorAll('[data-copy]').forEach(btn=>{
  btn.addEventListener('click',async()=>{
    const node=document.getElementById(btn.dataset.copy);
    try{
      await navigator.clipboard.writeText(node.textContent);
      icon(btn,'check');notify(node.id==='cli'?local("Install command copied", "Comando de instalación copiado"):local("Prompt copied", "Pedido copiado"));
      clearTimeout(btn.resetTimer);
      btn.resetTimer=setTimeout(()=>icon(btn,'copy'),1800);
    }catch{
      const range=document.createRange();range.selectNodeContents(node);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      notify(local("Text selected. Use your copy shortcut.", "Texto seleccionado. Usá el atajo para copiar."));
    }
  });
});
