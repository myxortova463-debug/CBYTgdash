(() => {
'use strict';
const canvas = document.querySelector('#game');
if (!canvas) return;
const ctx = canvas.getContext('2d', { alpha: false });
const $ = s => document.querySelector(s);
const ui = {
 start: $('#start'), pause: $('#pause'), restart: $('#restart'), status: $('#status'),
 pct: $('#pct'), best: $('#best'), attempt: $('#attempt'), level: $('#levelName'),
 practice: $('#practice'), mute: $('#mute')
};
const BASE_W=960, BASE_H=540, FLOOR=420, CUBE=34;
let dpr=1, scaleX=1, scaleY=1, raf=0, lastTime=0, accumulator=0;
let state='ready', practice=false, muted=false, attempt=1, camera=0, progress=0, best=0;
let speed=300, gravity=2100, jumpVelocity=-690, player, particles=[], stars=[];
let audio=null, levelIndex=0, checkpoint=0, checkpointX=0, runStart=0;
const levels=[
 {name:'CBYT • Yellow Starter',length:6200,color:'#ffd43b',speed:300,
  spikes:[480,510,820,1160,1190,1580,1610,2050,2390,2420,2980,3010,3550,3880,3910,4350,4380,4930,5260,5290,5820,5850],
  blocks:[[700,70,2],[1030,70,2],[1450,100,3],[1900,70,2],[2230,70,2],[2800,110,3],[3400,70,2],[3700,70,2],[4150,100,3],[4750,70,2],[5080,70,2],[5600,110,3]],
  pads:[950,2510,4000],orbs:[1320,2670,4500],portals:[3100],checkpoints:[1800,3900]},
 {name:'Neon Run',length:7200,color:'#ff66dc',speed:325,
  spikes:[420,450,780,1150,1180,1640,1670,2180,2520,2550,3050,3080,3650,4050,4080,4550,4580,5150,5550,5580,6150,6180,6750,6780],
  blocks:[[650,80,2],[1050,80,2],[1500,130,3],[2050,80,2],[2400,80,2],[2900,130,3],[3500,80,2],[3900,80,2],[4400,130,3],[5000,80,2],[5400,80,2],[6000,130,3],[6600,80,2]],
  pads:[900,2600,4200,5700],orbs:[1300,3200,4700,6300],portals:[3600],checkpoints:[2100,4500]},
 {name:'Pulse Finale',length:8000,color:'#ffc857',speed:345,
  spikes:[450,480,850,1250,1280,1780,1810,2330,2730,2760,3280,3310,3950,4350,4380,4880,4910,5530,5930,5960,6480,6510,7130,7430,7460,7700],
  blocks:[[700,90,2],[1150,90,2],[1650,140,3],[2200,90,2],[2600,90,2],[3150,140,3],[3800,90,2],[4200,90,2],[4750,140,3],[5400,90,2],[5800,90,2],[6350,140,3],[7000,90,2],[7400,90,2]],
  pads:[1000,2800,4450,6100],orbs:[1450,3500,5100,6700],portals:[4000],checkpoints:[2500,5100]}
];
let level=levels[0], objects=[];
function resize(){
 const r=canvas.getBoundingClientRect(); dpr=Math.min(window.devicePixelRatio||1,2);
 canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));
 scaleX=canvas.width/BASE_W;scaleY=canvas.height/BASE_H;
}
window.addEventListener('resize',resize,{passive:true});resize();
function buildLevel(n){
 levelIndex=n;level=levels[n];objects=[];
 level.spikes.forEach(x=>objects.push({type:'spike',x,w:34,h:36}));
 level.blocks.forEach(([x,w,h])=>objects.push({type:'block',x,w,h:h*34}));
 level.pads.forEach(x=>objects.push({type:'pad',x,w:42}));
 level.orbs.forEach(x=>objects.push({type:'orb',x,w:32,used:false}));
 level.portals.forEach(x=>objects.push({type:'portal',x,w:48,used:false}));
 objects.sort((a,b)=>a.x-b.x);
 ui.level.textContent=level.name;
 reset(false);
}
function newPlayer(){return {x:170,y:FLOOR-CUBE,w:CUBE,h:CUBE,vy:0,grounded:true,gravityDir:1,rotation:0,alive:true};}
function reset(count=true){
 objects.forEach(o=>{o.used=false;});
 if(count)attempt++;camera=checkpointX;progress=0;player=newPlayer();particles=[];state='ready';accumulator=0;
 ui.attempt.textContent='ATTEMPT '+attempt;ui.start.textContent='▶ PLAY';ui.status.textContent='Нажми PLAY или коснись поля';
 ui.pct.textContent='0%';$('#overlay')?.classList.remove('show');
}
function start(){if(state==='dead'||state==='complete')reset();state='run';runStart=performance.now();ui.start.textContent='▶ RUN';ui.status.textContent=practice?'ТРЕНИРОВКА':'В РИТМ!';}
function jump(){
 if(state==='ready'){start();}
 if(state!=='run')return;
 if(player.grounded){player.vy=-jumpVelocity*player.gravityDir;player.grounded=false;sound(520,.055);return;}
 const orb=objects.find(o=>o.type==='orb'&&!o.used&&Math.abs(o.x-(camera+player.x+player.w))<66);
 if(orb){orb.used=true;player.vy=-jumpVelocity*1.06*player.gravityDir;burst(player.x+player.w/2,player.y+player.h/2,level.color,14);sound(820,.07);}
}
function sound(freq,dur){if(muted)return;try{audio ||= new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();let o=audio.createOscillator(),g=audio.createGain();o.type='square';o.frequency.value=freq;g.gain.setValueAtTime(.028,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+dur);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+dur);}catch(_){}}
function burst(x,y,color,count=10){for(let i=0;i<count;i++)particles.push({x,y,vx:(Math.random()-.5)*220,vy:(Math.random()-.8)*220,life:.5,max:.5,color,size:2+Math.random()*4});}
function rectHit(a,b){return a.x+a.w>b.x&&a.x<b.x+b.w&&a.y+a.h>b.y&&a.y<b.y+b.h;}
function collision(){
 const worldX=camera+player.x, p={x:worldX+4,y:player.y+4,w:player.w-8,h:player.h-8};
 for(const o of objects){
  if(o.x>worldX+160)break;if(o.x+o.w<worldX-40)continue;
  if(o.type==='spike'){
   const tri={x:o.x+7,y:FLOOR-o.h+8,w:o.w-14,h:o.h-8};
   if(rectHit(p,tri))return true;
  } else if(o.type==='block'){
   const b={x:o.x,y:FLOOR-o.h,w:o.w,h:o.h};
   if(rectHit(p,b))return true;
  } else if(o.type==='pad'&&!o.used&&player.grounded&&worldX+player.w>o.x&&worldX<o.x+o.w){
   o.used=true;player.vy=-jumpVelocity*1.28*player.gravityDir;player.grounded=false;sound(720,.07);
  } else if(o.type==='portal'&&!o.used&&worldX+player.w>o.x&&worldX<o.x+o.w){
   o.used=true;player.gravityDir*=-1;player.vy=0;player.grounded=false;burst(player.x+16,player.y+16,'#b88cff',18);
  }
 }
 return false;
}
function die(){
 state='dead';ui.status.textContent='СТОЛКНОВЕНИЕ • RETRY';ui.start.textContent='↻ RETRY';sound(130,.16);burst(player.x+17,player.y+17,'#ff477e',24);
 if(!practice&&progress>best){best=progress;localStorage.setItem('cbytDashBest',String(best));ui.best.textContent=best+'%';fetch('/api/score',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({score:best})}).catch(()=>{});}
}
function finish(){state='complete';progress=100;ui.pct.textContent='100%';ui.status.textContent='УРОВЕНЬ ПРОЙДЕН!';ui.start.textContent='▶ СЛЕДУЮЩИЙ';sound(900,.25);burst(player.x+17,player.y+12,'#72ffb5',32);}
function update(dt){
 if(state==='run'){
  camera+=level.speed*dt;player.vy+=gravity*dt*player.gravityDir;player.y+=player.vy*dt;
  const floor=player.gravityDir===1?FLOOR:90;
  if(player.gravityDir===1&&player.y+player.h>=floor){player.y=floor-player.h;player.vy=0;player.grounded=true;player.rotation=Math.round(player.rotation/(Math.PI/2))*(Math.PI/2);}
  else if(player.gravityDir===-1&&player.y<=floor){player.y=floor;player.vy=0;player.grounded=true;player.rotation=Math.round(player.rotation/(Math.PI/2))*(Math.PI/2);}
  else {player.grounded=false;player.rotation+=dt*4.8;}
  if(collision())die();
  progress=Math.min(100,Math.floor(camera/level.length*100));ui.pct.textContent=progress+'%';
  if(practice){const cp=level.checkpoints.find(x=>x>checkpointX&&camera>=x);if(cp){checkpointX=cp;checkpoint=cp;ui.status.textContent='КОНТРОЛЬНАЯ ТОЧКА';}}
  if(camera>=level.length)finish();
 }
 particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=400*dt;p.life-=dt;});particles=particles.filter(p=>p.life>0);
}
function draw(){
 ctx.setTransform(scaleX,0,0,scaleY,0,0);ctx.clearRect(0,0,BASE_W,BASE_H);
 const grad=ctx.createLinearGradient(0,0,0,BASE_H);grad.addColorStop(0,'#111a35');grad.addColorStop(1,'#070a13');ctx.fillStyle=grad;ctx.fillRect(0,0,BASE_W,BASE_H);
 ctx.fillStyle='#182544';ctx.fillRect(0,FLOOR,BASE_W,BASE_H-FLOOR);
 ctx.strokeStyle='#243452';ctx.lineWidth=1;for(let x=-(camera%60);x<BASE_W;x+=60){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,BASE_H);ctx.stroke();}
 ctx.fillStyle=level.color;ctx.shadowColor=level.color;ctx.shadowBlur=14;ctx.fillRect(0,FLOOR,BASE_W,4);ctx.shadowBlur=0;
 for(const o of objects){const x=o.x-camera;if(x<-100||x>BASE_W+100)continue;
  if(o.type==='spike'){ctx.fillStyle='#ff477e';ctx.shadowColor='#ff477e';ctx.shadowBlur=12;ctx.beginPath();ctx.moveTo(x,FLOOR);ctx.lineTo(x+17,FLOOR-36);ctx.lineTo(x+34,FLOOR);ctx.closePath();ctx.fill();ctx.shadowBlur=0;}
  if(o.type==='block'){ctx.fillStyle='#263c68';ctx.strokeStyle=level.color;ctx.lineWidth=2;ctx.fillRect(x,FLOOR-o.h,o.w,o.h);ctx.strokeRect(x,FLOOR-o.h,o.w,o.h);}
  if(o.type==='pad'){ctx.fillStyle='#ffe66d';ctx.shadowColor='#ffe66d';ctx.shadowBlur=10;ctx.fillRect(x,FLOOR-8,o.w,8);ctx.shadowBlur=0;}
  if(o.type==='orb'&&!o.used){ctx.strokeStyle='#ffe66d';ctx.lineWidth=4;ctx.beginPath();ctx.arc(x+16,FLOOR-115,16,0,Math.PI*2);ctx.stroke();}
  if(o.type==='portal'&&!o.used){ctx.strokeStyle='#b88cff';ctx.lineWidth=6;ctx.shadowColor='#b88cff';ctx.shadowBlur=15;ctx.beginPath();ctx.ellipse(x+24,FLOOR-55,22,50,0,0,Math.PI*2);ctx.stroke();ctx.shadowBlur=0;}
 }
 ctx.save();ctx.translate(player.x+17,player.y+17);ctx.rotate(player.rotation);ctx.fillStyle=level.color;ctx.shadowColor=level.color;ctx.shadowBlur=20;ctx.fillRect(-17,-17,34,34);ctx.shadowBlur=0;ctx.fillStyle='#111a35';ctx.fillRect(-8,-7,5,6);ctx.fillRect(4,-7,5,6);ctx.fillRect(-6,5,12,3);ctx.restore();
 for(const p of particles){ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.fillRect(p.x-camera,p.y,p.size,p.size);}ctx.globalAlpha=1;
 if(state!=='run'){ctx.fillStyle='#ffffffcc';ctx.font='bold 26px system-ui';ctx.textAlign='center';ctx.fillText(state==='dead'?'CRASH!':state==='complete'?'LEVEL COMPLETE':state==='paused'?'PAUSED':'CBYT DASH',BASE_W/2,130);ctx.font='16px system-ui';ctx.fillText(state==='ready'?'Нажми PLAY или коснись экрана':'Нажми PLAY для продолжения',BASE_W/2,160);}
}
function frame(now){const dt=Math.min((now-lastTime)/1000||0,0.05);lastTime=now;accumulator+=dt;const step=1/120;while(accumulator>=step){update(step);accumulator-=step;}draw();raf=requestAnimationFrame(frame);}
ui.start.addEventListener('click',()=>{if(state==='complete'){buildLevel((levelIndex+1)%levels.length);start();}else start();});
ui.restart.addEventListener('click',()=>{checkpointX=practice?checkpoint:0;reset();});
ui.pause.addEventListener('click',()=>{if(state==='run'){state='paused';ui.status.textContent='ПАУЗА';}else if(state==='paused'){state='run';ui.status.textContent='В РИТМ!';}});
ui.practice.addEventListener('change',()=>{practice=ui.practice.checked;checkpointX=0;checkpoint=0;});
ui.mute.addEventListener('click',()=>{muted=!muted;ui.mute.textContent=muted?'🔇':'♪';});
$('#levelSelect').addEventListener('change',e=>{checkpointX=0;checkpoint=0;buildLevel(Number(e.target.value)||0);});
window.addEventListener('keydown',e=>{if(['Space','ArrowUp','KeyW'].includes(e.code)){e.preventDefault();if(!e.repeat)jump();}if(e.code==='Escape'){if(state==='run')state='paused';else if(state==='paused')state='run';}});
canvas.addEventListener('pointerdown',e=>{e.preventDefault();jump();});$('#touchJump')?.addEventListener('pointerdown',e=>{e.preventDefault();jump();});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
best=Number(localStorage.getItem('cbytDashBest')||0);ui.best.textContent=best+'%';
fetch('/api/me').then(r=>r.json()).then(u=>{if(u.logged){best=Math.max(best,Number(u.best)||0);ui.best.textContent=best+'%';}}).catch(()=>{});
buildLevel(0);requestAnimationFrame(frame);
})();