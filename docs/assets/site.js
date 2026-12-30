'use strict';
const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const time = value => Math.floor(value/60) + ':' + String(Math.floor(value%60)).padStart(2,'0');
const two = n => String(n).padStart(2,'0');
const svg = path => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'+path+'"/></svg>';
const play = svg('M6 4.6Q6 3 7.5 3.9l13 7.3q1.4.8 0 1.6l-13 7.3Q6 21 6 19.4Z');
const pause = svg('M5 4h5v16H5zm9 0h5v16h-5z');
const skip = svg('M4 4v16l12-8zm12 0h3v16h-3z');
$('prev').innerHTML = $('next').innerHTML = skip;
$('listen').querySelector('.icon').innerHTML = play;

// Two families of cubic curves frame the title without motion or external artwork.
for (let i=0; i<54; i++) {
  const t = i/53;
  const path = (id,d) => '<path stroke="url(#'+id+')" stroke-width="1.1" opacity=".72" fill="none" d="'+d+'"/>';
  $('ribbons').insertAdjacentHTML('beforeend',
    path('left', `M-50 ${140+t*164} C 118 ${-168+t*620}, 128 ${535-t*445}, 288 ${281-t*90} S 450 ${108+t*132}, 586 ${184+t*35}`) +
    path('right', `M1014 ${210+t*52} C 1208 ${221-t*157}, 1200 ${407-t*270}, 1346 ${222+t*39} S 1486 ${-128+t*618}, 1650 ${260-t*152}`));
}

const tracks = new Map();
function register(items,group,subtitle) {
  const queue = items.map(track => track.src.split('/').pop().split('.')[0]);
  items.forEach((track,i) => {
    track.id = queue[i];
    track.group = group;
    track.subtitle = subtitle ? subtitle(i) : (track.tag || group);
    track.queue = queue;
    tracks.set(track.id,track);
  });
}
const { featured, scene, instrument, style, lyrics, comparison, models } = catalog;
register(featured,'Featured songs');
register(scene,'Diverse scenarios');
register(instrument,'Instrument control');
register(style,'Style transfer');
register(lyrics.tracks,lyrics.title);
comparison.forEach(example => {
  example.results.forEach((track,i) => Object.assign(track,{title:example.title,prompt:example.prompt,lyrics:example.lyrics,model:models[i]}));
  register(example.results,'Model comparison',i=>models[i]);
});

const playButton = (track,extra='') => `<button class="play" data-play="${track.id}" aria-label="Play ${esc(track.title+' · '+track.subtitle)}" ${extra}><span class="icon">${play}</span></button>`;
const info = (track,field) => `<button class="info" data-info="${track.id}" data-field="${field}">${field==='prompt'?'Prompt':'Lyrics'}</button>`;
function waveform(track) {
  const path = track.peaks.map((v,i) => 'M'+(i*4+2)+' '+(50-v*.47)+'v'+Math.max(3,v*.94)).join('');
  const marker = track.interlude ? `<i style="left:${track.interlude[0]/track.duration*100}%;width:${(track.interlude[1]-track.interlude[0])/track.duration*100}%"></i>` : '';
  return `<div class="wave" data-wave="${track.id}">
    ${marker}<svg viewBox="0 0 512 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/><path class="ink" d="${path}"/></svg>
    <input type="range" min="0" max="${track.duration}" value="0" step=".05" aria-label="Seek in ${esc(track.title)}" data-seek="${track.id}">
  </div>`;
}
function row(track,i) {
  const excerpt = track.interlude ? `<button class="excerpt" data-snippet="${track.id}">${play} <span>In context</span> ${time(track.interlude[0]-16)}–${time(track.interlude[1]+10)}</button>` : '';
  return `<article class="track" data-id="${track.id}" data-language="${/[\u4e00-\u9fff]/.test(track.title)?'Mandarin':'English'}">
      <span class="num">${two(i+1)}</span>
      ${playButton(track)}
      <div class="trackName"><h3>${esc(track.title)}</h3>${track.tag?'<small>'+esc(track.tag)+'</small>':''}</div>
      ${waveform(track)}<time>${time(track.duration)}</time>${excerpt}
      <div class="links">${info(track,'lyrics')}${info(track,'prompt')}</div>
    </article>`;
}
for (const [id,rows] of [['featured',featured],['instruments',instrument],['styles',style],['takes',lyrics.tracks]]) {
  $(id).innerHTML = rows.map(row).join('');
}
all('.filters button').forEach(button => button.onclick=()=>{
  all('.filters button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  all('#featured .track').forEach(t=>t.hidden=button.textContent!=='All' && t.dataset.language!==button.textContent);
});
$('gallery').innerHTML = scene.map((track,i)=>{
  const tile = i===6?7:i;
  return `<article class="album" data-id="${track.id}">
    <div class="cover" style="background-position:${tile%3*50}% ${Math.floor(tile/3)*50}%">${playButton(track)}</div>
    <small>${esc(track.tag)}</small><h3>${esc(track.title)}</h3>
    <div class="albumWave">${waveform(track)}<time>${time(track.duration)}</time></div>
    <div class="links">${info(track,'lyrics')}${info(track,'prompt')}</div>
  </article>`;
}).join('');
const gallery = $('gallery');
function checkScroll() {
  $('back').disabled=gallery.scrollLeft<2;
  $('forward').disabled=gallery.scrollWidth-gallery.clientWidth-gallery.scrollLeft<2;
}
gallery.onscroll=checkScroll;
new ResizeObserver(checkScroll).observe(gallery);
for(const direction of [-1,1]) $(direction===1?'forward':'back').onclick=()=>{
  const cards=gallery.children;
  const step=cards[1].offsetLeft-cards[0].offsetLeft;
  gallery.scrollBy({left:direction*step*Math.max(1,Math.floor(gallery.clientWidth/step)),behavior:'smooth'});
};

const panels=all('.panel');
function route(){
  const selected=panels.find(p=>p.id===location.hash.slice(1)) || panels.find(p=>!p.hidden) || panels[0];
  panels.forEach(p=>p.hidden=p!==selected);
  all('#control .tabs a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+selected.id?'true':'false'));
  if (location.hash==='#'+selected.id) $('control').scrollIntoView();
}
all('#control .tabs a').forEach(a=>a.onclick=e=>{
  if (e.ctrlKey||e.metaKey||e.shiftKey||e.altKey) return;
  e.preventDefault();
  history.pushState(null,'',a.hash);
  route();
});
window.addEventListener('hashchange',route);
route();
const highlight = new IntersectionObserver(entries=>{
  for (const e of entries) if (e.isIntersecting) {
    all('nav a').forEach(a=>a.classList.toggle('here',a.hash==='#'+e.target.id));
  }
},{rootMargin:'-12% 0px -72% 0px'});
all('main .wrap > section').forEach(section=>highlight.observe(section));

const lines=lyrics.rows.filter(r=>r.cells);
const verse=lines.filter(r=>r.cells[1][1]);
const changes=lines.filter(r=>r.cells[2][1]);
const pairs = [verse,...changes.map(change=>[change])].map((rows,n)=>{
  const variant=n===0?1:2;
  const clips=[0,variant].map(i=>({track:lyrics.tracks[i],start:rows[0].cues[i][0],end:rows[rows.length-1].cues[i][1]}));
  function words(i){
    if (!n) return rows.map(r=>esc(r.cells[i].join(''))).join('<br>');
    const [before,afterWord,after]=rows[0].cells[variant];
    const original=rows[0].cells[0].join('');
    return esc(before)+'<mark>'+esc(i?afterWord:original.slice(before.length,original.length-after.length))+'</mark>'+esc(after);
  }
  return {clips,words:[words(0),words(variant)]};
});
$('edits').innerHTML=pairs.map(({clips,words},n)=>
  (n<2?'<h3>'+(n?'Targeted lyric edits':'Full verse rewrite')+'</h3>':'')+
  `<div class="pair">
  ${clips.map((clip,i)=>`<button data-pair="${n}" data-version="${i}"><span class="label"><span class="icon">${play}</span>${i?'Revised':'Original'} · ${time(clip.start)}</span><span lang="zh">${words[i]}</span></button>`).join('')}
  <button data-pair="${n}" class="both">${play} Play both</button></div>`
).join('');

$('matrix').innerHTML=`<table aria-label="Model comparison recordings"><thead><tr><th scope="col">Song</th>
 ${models.map(m=>'<th scope="col">'+esc(m)+'</th>').join('')}</tr></thead>
 <tbody>${comparison.map(ex=>`<tr><th scope="row">${esc(ex.title)}<div class="links">${info(ex.results[0],'lyrics')}${info(ex.results[0],'prompt')}</div></th>
  ${ex.results.map(t=>`<td data-id="${t.id}">${playButton(t)}<time>${time(t.duration)}</time></td>`).join('')}</tr>`).join('')}</tbody></table>`;

let detailTrack;
function details(track,field){
  detailTrack=track;
  $('detailTitle').textContent=track.title;
  all('[data-detail]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.detail===field)));
  $('text').className=field;
  if(field==='lyrics'){
    $('text').innerHTML=esc(track.lyrics.trim()).replace(/^(\[[^\n\]]+\])\s*$/gm,'<b>$1</b>');
  } else $('text').textContent=track.prompt;
  $('text').scrollTop=0;
  if(!$('detail').open) $('detail').showModal();
}
all('[data-detail]').forEach(b=>b.onclick=()=>details(detailTrack,b.dataset.detail));
all('dialog').forEach(dialog=>{
  dialog.querySelector('.close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom) dialog.close();
  });
});
function setZoom(on){
  $('viewport').classList.toggle('large',on);
  $('zoom').textContent=on?'Fit to window':'Zoom in';
  $('viewport').scrollTo(0,0);
}
$('expand').onclick=$('zoomLink').onclick=()=>{$('figure').showModal();setZoom(false)};
$('zoom').onclick=$('viewport').querySelector('img').onclick=()=>setZoom(!$('viewport').classList.contains('large'));

// One audio element keeps recordings mutually exclusive, including timed excerpts.
const audio=new Audio();
audio.preload='none';
let current=null, clip=null, nextClip=null, timer=null, useFallback=false;
let activeButton=null, generation=0;
let seekTo=0, objectURL=null, request=null, supportsRanges=null;
const waveFor=id=>document.querySelector('[data-wave="'+id+'"]');
function paintWave(track,seconds) {
  const wave=waveFor(track.id);
  if(!wave) return;
  wave.style.setProperty('--played',100*Math.min(1,seconds/track.duration)+'%');
  const seek=wave.querySelector('input');
  seek.value=seconds;
  seek.setAttribute('aria-valuetext',time(seconds));
}
function syncButtons(){
  const playing=!audio.paused && !audio.ended;
  $('toggle').innerHTML=playing?pause:play;
  $('toggle').setAttribute('aria-label',playing?'Pause':'Play');
  all('[data-play]').forEach(b=>{
    const track=tracks.get(b.dataset.play);
    const on=current===track && playing && !clip;
    const state=String(on);
    if (b.getAttribute('aria-pressed')===state) return;
    b.querySelector('.icon').innerHTML=on?pause:play;
    b.setAttribute('aria-pressed',state);
    b.setAttribute('aria-label',(on?'Pause ':'Play ')+track.title+' · '+track.subtitle);
    if(b.id==='listen') b.lastElementChild.textContent=on?'Pause demo':'Listen to demo';
  });
  all('[data-id]').forEach(el=>el.classList.toggle('selected',el.dataset.id===current?.id));
  all('[data-pair],[data-snippet]').forEach(b=>b.setAttribute('aria-pressed',String(playing && (activeButton===b || b===clip?.button))));
}
function updateTime() {
  if(!current) return;
  const seconds=seekTo || audio.currentTime || 0;
  $('elapsed').textContent=time(seconds);
  $('position').value=seconds;
  $('position').setAttribute('aria-valuetext',time(seconds)+' of '+time(current.duration));
  $('position').style.setProperty('--played',Math.min(100,seconds/current.duration*100)+'%');
  paintWave(current,seconds);
}
function clearClip(){
  clearInterval(timer);
  timer=null;
  clip=null;
  nextClip=null;
  activeButton=null;
}
function checkClip(){
  if(!clip||audio.seeking||audio.paused||audio.currentTime<clip.end-.02) return;
  const next=nextClip, button=activeButton;
  if(next) start(next.track,next.start,next,null,button);
  else {
    audio.pause();
    clearClip();
    syncButtons();
  }
}
function resume(){
  const id=++generation;
  $('message').textContent='';
  audio.play().catch(error=>{
    if (generation!==id || error.name==='AbortError') return;
    if(error.name==='NotSupportedError') failed();
    else $('message').textContent='Press play to continue listening.';
    syncButtons();
  });
}
function releaseSource(){
  request?.abort();
  request=null;
  audio.removeAttribute('src');
  audio.load();
  if(objectURL) URL.revokeObjectURL(objectURL);
  objectURL=null;
}
async function load(startAt){
  releaseSource();
  seekTo=startAt;
  const url=useFallback?current.fallback:current.src;
  const controller=new AbortController();
  request=controller;
  const {signal}=controller;
  $('message').textContent='';
  // Plain HTTP preview servers may ignore byte ranges. Give those browsers a
  // seekable blob for the selected song. Local files and Pages stream directly.
  if(location.protocol==='http:' && supportsRanges===null){
    try {
      const response=await fetch(url,{method:'HEAD',signal});
      supportsRanges=response.headers.get('Accept-Ranges')==='bytes';
    } catch {
      if(signal.aborted) return;
      supportsRanges=true;
    }
  }
  if(supportsRanges===false){
    try {
      const response=await fetch(url,{signal});
      if(!response.ok) throw new Error('Audio unavailable');
      const blob=await response.blob();
      if(signal.aborted) return;
      objectURL=URL.createObjectURL(blob);
    } catch {
      if(signal.aborted) return;
      failed();
      return;
    }
  }
  if(signal.aborted) return;
  request=null;
  audio.src=objectURL || url;
  resume();
}
function failed(){
  if(!current) return;
  if(current.fallback && !useFallback){
    useFallback=true;
    load(seekTo || audio.currentTime || clip?.start || 0);
    return;
  }
  audio.pause();
  clearClip();
  $('message').textContent='This recording could not be loaded. Press play to retry.';
  syncButtons();
}
function start(track,at=0,fragment=null,following=null,button=null){
  generation++;
  audio.pause();
  clearClip();
  if(current) paintWave(current,0);
  current=track;
  clip=fragment;
  nextClip=following;
  activeButton=button;
  useFallback=!!(track.fallback && !audio.canPlayType('audio/mp4; codecs="opus"'));
  $('trackTitle').textContent=track.title;
  $('artist').textContent=track.subtitle;
  $('position').max=track.duration;
  $('total').textContent=time(track.duration);
  $('player').hidden=false;
  document.body.classList.add('listening');
  load(at);
  if (clip) timer=setInterval(checkClip,35);
  updateTime();
  syncButtons();
}
function toggle(){
  if (request) {closePlayer();return}
  if (!audio.paused) audio.pause();
  else if (audio.error || !audio.hasAttribute('src')) start(current);
  else resume();
}
function seek(seconds){
  clearClip();
  if(audio.readyState<1) seekTo=seconds;
  else audio.currentTime=seconds;
  updateTime();
  syncButtons();
}
function closePlayer(){
  generation++;
  clearClip();
  audio.pause();
  if(current) paintWave(current,0);
  current=null;
  releaseSource();
  $('player').hidden=true;
  document.body.classList.remove('listening');
  syncButtons();
}
audio.onloadedmetadata=()=>{
  if(!current) return;
  if(seekTo) audio.currentTime=seekTo;
  seekTo=0;
  updateTime();
};
audio.ontimeupdate=updateTime;
audio.onplay=audio.onpause=syncButtons;
audio.onended=()=>{clearClip();syncButtons();updateTime()};
audio.onerror=failed;
audio.onplaying=()=>{$('message').textContent=''};
$('dismiss').onclick=closePlayer;
$('showLyrics').onclick=()=>details(current,'lyrics');
$('toggle').onclick=toggle;
$('position').oninput=e=>seek(Number(e.target.value));
for (const direction of [-1,1]) $(direction===1?'next':'prev').onclick=()=>{
  const list=current.queue.filter(id=>!document.querySelector('#featured [data-id="'+id+'"]')?.hidden);
  const index=list.indexOf(current.id);
  start(tracks.get(list[index<0?0:(index+list.length+direction)%list.length]));
};
all('[data-seek]').forEach(input=>input.oninput=()=>{
  const track=tracks.get(input.dataset.seek);
  const at=Number(input.value);
  if (current!==track) start(track,at);
  else seek(at);
});
document.addEventListener('click',event=>{
  const b=event.target.closest('button');
  if(!b) return;
  const d=b.dataset;
  if(d.info) details(tracks.get(d.info),d.field);
  else if(d.play) {
    const track=tracks.get(d.play);
    if(current===track && !clip) toggle();
    else start(track);
  } else if(d.snippet || d.pair!==undefined) {
    if(b===activeButton || b===clip?.button) { toggle();return; }
    if(d.snippet){
      const track=tracks.get(d.snippet);
      start(track,track.interlude[0]-16,{end:track.interlude[1]+10},null,b);
    } else {
      const both=d.version===undefined;
      const [a,c]=pairs[Number(d.pair)].clips.map((part,i)=>({
        ...part,button:document.querySelector(`[data-pair="${d.pair}"][data-version="${i}"]`)
      }));
      const first=d.version==='1'?c:a;
      start(first.track,first.start,first,both?c:null,b);
    }
  }
});
syncButtons();

const matrix=$('matrix');
function syncModels(){
  $('prevModels').disabled=matrix.scrollLeft<=1;
  $('nextModels').disabled=matrix.scrollLeft+matrix.clientWidth>=matrix.scrollWidth-1;
}
matrix.onscroll=syncModels;
new ResizeObserver(syncModels).observe(matrix);
for (const direction of [-1,1]) $(direction===1?'nextModels':'prevModels').onclick=()=>{
  const pinned=matrix.querySelector('th').offsetWidth;
  const column=matrix.querySelector('td').getBoundingClientRect().width;
  const count=Math.max(1,Math.floor((matrix.clientWidth-pinned)/column));
  matrix.scrollBy({left:direction*count*column,behavior:'smooth'});
};
