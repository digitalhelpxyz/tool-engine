/* tool-engine audio pack v2: audio editor tools with waveform, sliders and play preview (needs the template engine: IT.script, IT.secs).
   Uses ffmpeg.wasm from a CDN, loaded only when a file is processed or a preview is rendered. */
(function(){
var IT=window.IT;if(!IT||!IT.script||IT.audioPack)return;IT.audioPack=1;
var D=document,FF=null,LIM=200*1048576;
function $(r,s){return r.querySelector(s)}
function $$(r,s){return [].slice.call(r.querySelectorAll(s))}
function base(f){return f.name.replace(/\.[^.]+$/,'')}
function ext(f){return (f.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp3'}
function cl(v,a,b){return v<a?a:v>b?b:v}
function r6(n){return String(Math.round(n*1e6)/1e6)}
function fmtT(t){t=Math.max(0,t||0);var m=Math.floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+s.toFixed(1)}
function fmtL(t){t=Math.round(t||0);var m=Math.floor(t/60),s=t%60;return m+':'+(s<10?'0':'')+s}
function mb(n){return n>=1048576?Math.round(n/1048576*10)/10+' MB':Math.max(1,Math.round(n/1024))+' KB'}
function parseT(v){v=String(v||'').trim();return v?(IT.secs?IT.secs(v):parseFloat(v)||0):0}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
var AUD='audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.wma,.amr,.3gp,.mp4,.webm,.mka,.aiff,.aif';
var IMG='image/*,.jpg,.jpeg,.png,.webp';
var AUDRE=/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|wma|amr|3gp|mp4|webm|mka|aiff?)$/i;

/* ---------- ffmpeg engine (same one the video tools use; the browser keeps the 30 MB file after the first time) ---------- */
async function engine(P){if(FF)return FF;
P('Loading the audio engine (about 30 MB, first time only)...');
await IT.script('@ffmpeg/ffmpeg@0.12.10/dist/umd/ffmpeg.js',function(){return window.FFmpegWASM});
await IT.script('@ffmpeg/util@0.12.1/dist/umd/index.js',function(){return window.FFmpegUtil});
var U=FFmpegUtil,hosts=[IT.host].concat((IT.hosts||[]).filter(function(h){return h!==IT.host})),err=null;
for(var i=0;i<hosts.length;i++){var H=hosts[i],f=new FFmpegWASM.FFmpeg(),core=H+'@ffmpeg/core@0.12.6/dist/esm/';
try{await f.load({coreURL:await U.toBlobURL(core+'ffmpeg-core.js','text/javascript'),wasmURL:await U.toBlobURL(core+'ffmpeg-core.wasm','application/wasm'),classWorkerURL:await U.toBlobURL(H+'@ffmpeg/ffmpeg@0.12.10/dist/umd/814.ffmpeg.js','text/javascript')});
return FF=f}catch(e){err=e;try{f.terminate()}catch(x){}P('Retrying with another server...')}}
throw new Error('The audio engine could not start ('+((err&&err.message)||err)+'). Please try again on Wi-Fi, using the latest Chrome.')}
var ENC={
mp3:{c:['-c:a','libmp3lame','-b:a','192k'],e:'mp3',m:'audio/mpeg',br:1},
wav:{c:['-c:a','pcm_s16le'],e:'wav',m:'audio/wav'},
m4a:{c:['-c:a','aac','-b:a','192k','-movflags','+faststart'],e:'m4a',m:'audio/mp4',br:1},
ogg:{c:['-c:a','libvorbis','-b:a','160k'],e:'ogg',m:'audio/ogg',br:1},
flac:{c:['-c:a','flac'],e:'flac',m:'audio/flac'}};
function kindOf(f){return({mp3:'mp3',wav:'wav',m4a:'m4a',aac:'m4a',mp4:'m4a',ogg:'ogg',oga:'ogg',opus:'ogg',flac:'flac'})[ext(f)]||'mp3'}
function enc(kind,br){var k=ENC[kind]||ENC.mp3,c=k.c.slice();if(br&&k.br){var i=c.indexOf('-b:a');if(i>-1)c[i+1]=br}return c}
async function ffrun(files,build,out,mime,P,label){
var tot=0,i;for(i=0;i<files.length;i++)tot+=files[i].size;
if(tot>LIM)throw new Error('These files are very large. Please use files under 200 MB in total.');
var ff=await engine(P),names=[],h=function(e){P(label+' '+Math.max(0,Math.min(100,Math.round((e.progress||0)*100)))+'%')};
async function clean(){for(var j=0;j<names.length;j++){try{await ff.deleteFile(names[j])}catch(e){}}try{await ff.deleteFile(out)}catch(e){}}
for(i=0;i<files.length;i++){var n='in'+i+'.'+ext(files[i]);names.push(n);await ff.writeFile(n,await FFmpegUtil.fetchFile(files[i]))}
ff.on('progress',h);P(label+' 0%');var code;
try{code=await ff.exec(build(names).concat([out]))}finally{ff.off('progress',h)}
if(code!==0){await clean();throw new Error('This audio could not be processed. Try a different file or format.')}
var data=await ff.readFile(out);await clean();
if(!data||!data.length)throw new Error('The result is empty. Please check the settings (for example the start and end time).');
return new Blob([data.buffer],{type:mime})}

/* ---------- decoding and waveform ---------- */
function AC(){return window.AudioContext||window.webkitAudioContext}
async function decodeBuf(blob){var ab=await blob.arrayBuffer(),c=new (AC())(),b;try{b=await c.decodeAudioData(ab)}finally{try{c.close()}catch(e){}}return b}
function peaks(buf,n){var ch=buf.numberOfChannels,len=buf.length,out=new Float32Array(n),step=len/n,data=[],c,i,j;for(c=0;c<ch;c++)data.push(buf.getChannelData(c));
for(i=0;i<n;i++){var a=Math.floor(i*step),b=Math.min(len,Math.max(a+1,Math.floor((i+1)*step))),m=0,st=Math.max(1,Math.floor((b-a)/48));for(c=0;c<ch;c++){var d=data[c];for(j=a;j<b;j+=st){var v=d[j]<0?-d[j]:d[j];if(v>m)m=v}}out[i]=m}return out}
function metaDur(url){return new Promise(function(ok){var a=D.createElement('audio'),done=false;function end(d){if(done)return;done=true;ok(d)}a.preload='metadata';a.onloadedmetadata=function(){end(isFinite(a.duration)?a.duration:0)};a.onerror=function(){end(0)};setTimeout(function(){end(0)},8000);a.src=url})}
async function prepare(S,file,P){
S.file=file;if(S.url)URL.revokeObjectURL(S.url);S.url=URL.createObjectURL(file);S.buf=null;S.pk=null;S.dur=0;
if(file.size<=80*1048576){try{S.buf=await decodeBuf(file)}catch(e){S.buf=null}
 if(!S.buf){try{P('Preparing the preview...');var wb=await ffrun([file],function(n){return['-i',n[0],'-vn','-ac','1','-ar','22050']},'w.wav','audio/wav',P,'Preparing');S.buf=await decodeBuf(wb);URL.revokeObjectURL(S.url);S.url=URL.createObjectURL(wb)}catch(e){S.buf=null}}}
S.dur=S.buf?S.buf.duration:await metaDur(S.url);
S.pk=S.buf?peaks(S.buf,1800):null;
if(!S.dur)throw new Error('This audio could not be read. Try another file or format.')}

/* ---------- styles ---------- */
var CSS='.au{--aln:var(--line,#d9dfe7);--amut:#617087;--aacc:#176b59;margin:12px 0;font:inherit;color:inherit}.au *{box-sizing:border-box}.au [hidden]{display:none!important}'+
'.au-pick{display:flex;flex-direction:column;align-items:center;gap:6px;padding:34px 14px;border:2px dashed #b6c3d3;border-radius:14px;text-align:center;cursor:pointer;background:rgba(127,150,180,.07)}.au-pick b{font-size:19px}.au-pick span{font-size:13px;color:var(--amut)}.au-pick.over{border-color:var(--aacc);background:rgba(23,107,89,.1)}'+
'.au-card{border:1px solid var(--aln);border-radius:14px;padding:10px;background:var(--card,transparent)}.au-top{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-bottom:6px}.au-fn{font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'+
'.au-b{font:inherit;font-size:14px;font-weight:700;padding:10px 14px;min-height:42px;border:0;border-radius:10px;background:var(--aacc);color:#fff;cursor:pointer}.au-b.alt{background:transparent;color:inherit;border:1px solid var(--aln)}.au-b:disabled{opacity:.5;cursor:not-allowed}.au-b.sm{padding:6px 10px;min-height:34px;font-size:12px}'+
'.au-wave{position:relative;height:150px;border-radius:10px;background:rgba(127,150,180,.1);overflow:hidden;margin:8px 0}.au-wave canvas{width:100%;height:100%;display:block;touch-action:none;cursor:pointer}.au-wl{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:10px;font-size:13px;color:var(--amut);background:rgba(127,150,180,.12)}'+
'.au-tr{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:6px 0}.au-play{width:48px;height:48px;border-radius:50%;border:0;background:var(--aacc);color:#fff;font-size:18px;cursor:pointer;flex:none}.au-time{font-weight:700;font-variant-numeric:tabular-nums}.au-ck{display:flex;align-items:center;gap:6px;font-size:13px}'+
'.au-ctl{display:grid;gap:10px;margin:8px 0}.au-f{display:grid;gap:4px;font-size:13px;font-weight:650}.au-f small{font-weight:400;color:var(--amut)}.au-rw{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end}.au-rw>*{flex:1 1 120px;min-width:0}'+
'.au input[type=range]{width:100%;accent-color:var(--aacc)}.au select,.au input[type=text],.au input[type=number]{width:100%;padding:9px;border:1px solid var(--aln);border-radius:9px;background:var(--card,transparent);color:inherit;font:inherit}'+
'.au-q{display:flex;gap:6px;flex-wrap:wrap}.au-q button{flex:1 1 52px;padding:7px 4px;border:1px solid var(--aln);border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:700;cursor:pointer}.au-q button.on{background:#e7f5ef;border-color:#8fcdb6;color:#135c48}'+
'.au-big{font-size:26px;font-weight:800;text-align:center;font-variant-numeric:tabular-nums}.au-info{font-size:13px;color:var(--amut);text-align:center}.au-st{font-size:13px;min-height:20px;margin:6px 0;color:var(--amut)}.au-st.err{color:#b02a2a;font-weight:700}'+
'.au-r{border:1px solid var(--aln);border-radius:12px;padding:10px;margin-top:10px;display:grid;gap:8px}.au-r audio,.au-r video{width:100%}.au-r .au-rw>*{flex:1 1 140px}'+
'.au-list{display:grid;gap:6px;margin:8px 0}.au-it{display:flex;align-items:center;gap:6px;border:1px solid var(--aln);border-radius:10px;padding:6px 8px}.au-it span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}.au-it button{border:1px solid var(--aln);background:transparent;color:inherit;border-radius:8px;min-width:34px;height:34px;cursor:pointer;font:inherit}'+
'.au-vp{background:#000;border-radius:10px;overflow:hidden;margin:8px auto;max-width:360px;display:flex;align-items:center;justify-content:center}.au-vp img{width:100%;height:100%;object-fit:contain}'+
'html.dark .au-q button.on{background:#16382f;border-color:#2c7a67;color:#9ff0d3}html.dark .au-pick{border-color:#3b4b61}';
function addCss(){if(!D.getElementById('au-css')){var s=D.createElement('style');s.id='au-css';s.textContent=CSS;D.head.appendChild(s)}}

function F(l,i){return '<label class="au-f"><span>'+l+'</span>'+i+'</label>'}
function RG(n,a,b,s,v){return '<input type="range" name="'+n+'" min="'+a+'" max="'+b+'" step="'+s+'" value="'+v+'">'}
function SEL(n,o,c){return '<select name="'+n+'">'+o.map(function(x){return '<option value="'+x[0]+'"'+(x[0]===c?' selected':'')+'>'+x[1]+'</option>'}).join('')+'</select>'}
function QB(arr,key){return '<div class="au-q" data-q="'+key+'">'+arr.map(function(x){return '<button type="button" data-v="'+x[0]+'">'+x[1]+'</button>'}).join('')+'</div>'}
function OUT(){return F('Output format',SEL('o',[['s','Same as original'],['mp3','MP3'],['wav','WAV'],['m4a','M4A']],'s'))}
function outKind(S){var o=S.v('o');return(!o||o==='s')?kindOf(S.file):o}
function boot(id,fn){$$(D,'[data-it-tool="'+id+'"]').forEach(function(el){if(el._it)return;el._it=1;fn(el);el.setAttribute('data-it',id);el.removeAttribute('data-it-tool')})}

/* ---------- the editor ---------- */
function mount(el,C){
addCss();
var S={el:el,C:C,view:{z:1,p:0},file:null,dur:0,pk:null,playing:false,au:new Audio(),pa:new Audio(),hs:[]};
el.className+=' au';
el.innerHTML='<label class="au-pick"><input type="file" accept="'+(C.accept||AUD)+'" hidden><b>'+(C.pick||'Select audio file')+'</b><span>MP3, WAV, M4A, OGG, FLAC and more, up to 200 MB. Your file is not uploaded.</span></label>'+
'<div class="au-card" hidden><div class="au-top"><div class="au-fn"></div><label class="au-b alt sm">Change<input type="file" accept="'+(C.accept||AUD)+'" hidden></label></div>'+
'<div class="au-wave"><canvas></canvas><div class="au-wl" hidden>Loading the waveform...</div></div>'+
(C.zoom?'<div class="au-rw"><label class="au-f"><span>Zoom</span><input type="range" name="zm" min="1" max="24" step="0.1" value="1"></label><label class="au-f" hidden data-zp><span>Move</span><input type="range" name="zp" min="0" max="1" step="0.001" value="0"></label></div>':'')+
'<div class="au-tr"><button type="button" class="au-play" aria-label="Play">&#9654;</button><span class="au-time">0:00.0 / 0:00.0</span>'+(C.selEnd?'<label class="au-ck"><input type="checkbox" class="au-loop"> Loop</label>':'')+(C.pv?'<button type="button" class="au-b alt sm au-pvb">Preview 10 s</button>':'')+'</div>'+
'<div class="au-ctl">'+C.ctl(S)+'</div>'+
'<div class="au-rw"><button type="button" class="au-b au-go">'+C.btn+'</button></div><div class="au-st" role="status" aria-live="polite"></div><div class="au-res"></div></div>';
var cv=$(el,'canvas'),st=$(el,'.au-st'),playB=$(el,'.au-play'),timeE=$(el,'.au-time'),card=$(el,'.au-card'),pick=$(el,'.au-pick'),pvb=$(el,'.au-pvb');
S.cv=cv;S.q=function(s){return $(el,s)};
S.v=function(n){var e=$(el,'[name='+n+']');return e?e.value:''};
S.say=function(t,err){st.textContent=t;st.className='au-st'+(err?' err':'')};
var P=function(t){S.say(t)};S.P=P;
function graph(){if(S.ctx)return;S.ctx=new (AC())();S.src=S.ctx.createMediaElementSource(S.au);S.gn=S.ctx.createGain();S.src.connect(S.gn);
if(C.limit){S.cp=S.ctx.createDynamicsCompressor();S.cp.threshold.value=-2;S.cp.knee.value=0;S.cp.ratio.value=20;S.cp.attack.value=.003;S.cp.release.value=.1;S.gn.connect(S.cp);S.cp.connect(S.ctx.destination)}else S.gn.connect(S.ctx.destination)}
function pos(){return C.pos?C.pos(S):S.au.currentTime}
function applyRate(){var r=C.rate?C.rate(S):null,a=S.au,k=r?r.keep:true;a.preservesPitch=k;a.mozPreservesPitch=k;a.webkitPreservesPitch=k;a.playbackRate=r?r.r:1}
function tick(){timeE.textContent=fmtT(pos())+' / '+fmtT(S.dur)}
S.draw=function(){if(!cv||!S.dur)return;var w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;var dpr=Math.min(2,window.devicePixelRatio||1);if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
var g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
var dk=D.documentElement.classList.contains('dark'),col=dk?'#5fd0b0':'#176b59',span=S.dur/S.view.z,t0=S.view.p*(S.dur-span),mid=h/2,gv=C.vis?C.vis(S):1,x;
S.w=w;S.h=h;S.t0=t0;S.span=span;S.t2x=function(t){return(t-t0)/span*w};S.x2t=function(x){return cl(t0+x/w*span,0,S.dur)};
if(S.pk){var n=S.pk.length;for(x=0;x<w;x+=2){var t=t0+(x+1)/w*span,i=cl(Math.floor(t/S.dur*n),0,n-1);if(C.rev)i=n-1-i;var a=S.pk[i]*gv,clip=a>1;a=Math.min(1,a);var bh=Math.max(1,a*(h*.42));g.fillStyle=clip?'#d62f2f':col;g.fillRect(x,mid-bh,1.6,bh*2)}}
else{g.fillStyle=col;g.fillRect(0,mid-1,w,2)}
if(C.over)C.over(S,g,w,h);
var px=S.t2x(pos());if(px>=0&&px<=w){g.fillStyle='#f2c230';g.fillRect(px-1,0,2,h)}};
S.hdl=function(g,x,h,label,color){var lx=cl(x,2,S.w-2),gx=cl(x,14,S.w-14);g.fillStyle=color||'#f2c230';g.fillRect(lx-1.5,0,3,h);g.fillRect(gx-14,0,28,18);g.fillStyle='#000';g.font='bold 11px sans-serif';g.textAlign='center';g.fillText(label,gx,13)};
function frame(){if(!S.playing)return;S.raf=requestAnimationFrame(frame);var t=pos();
if(C.selEnd){var e=C.selEnd(S);if(t>=e-0.02){var lp=$(el,'.au-loop');if(lp&&lp.checked){S.au.currentTime=C.selStart(S)}else{pause();S.au.currentTime=C.selStart(S);tick();S.draw();return}}}
if(S.gn&&C.gain)S.gn.gain.value=C.gain(S,t);
if(S.view.z>1&&(t<S.t0||t>S.t0+S.span)){S.view.p=cl((t-S.span*.1)/(S.dur-S.span),0,1);var zp=$(el,'[name=zp]');if(zp)zp.value=S.view.p}
tick();S.draw()}
function pause(){S.playing=false;cancelAnimationFrame(S.raf);if(C.stop)C.stop(S);try{S.au.pause()}catch(e){}playB.innerHTML='&#9654;';playB.setAttribute('aria-label','Play')}
S.pause=pause;
async function play(){if(!S.dur)return;S.pa.pause();if(pvb)pvb.textContent='Preview 10 s';
if(C.tgl)return C.tgl(S,function(on){S.playing=on;playB.innerHTML=on?'&#10074;&#10074;':'&#9654;';if(on)frame()});
if(S.playing){pause();return}
graph();if(S.ctx.state==='suspended')await S.ctx.resume();applyRate();
if(C.selEnd){var s=C.selStart(S),e=C.selEnd(S);if(S.au.currentTime<s||S.au.currentTime>=e-.05)S.au.currentTime=s}else if(S.au.ended||S.au.currentTime>=S.dur-.05)S.au.currentTime=0;
if(C.mono&&S.gn){var mn=$(el,'[name=mono]');S.gn.channelCountMode='explicit';S.gn.channelInterpretation='speakers';S.gn.channelCount=mn&&mn.checked?1:2}
if(S.gn&&C.gain)S.gn.gain.value=C.gain(S,S.au.currentTime);
await S.au.play();S.playing=true;playB.innerHTML='&#10074;&#10074;';playB.setAttribute('aria-label','Pause');frame()}
S.play=play;
S.au.addEventListener('ended',function(){if(!C.tgl){pause();S.au.currentTime=0;tick();S.draw()}});
playB.addEventListener('click',play);
function seekTo(t){if(C.seek)C.seek(S,t);else S.au.currentTime=t;tick();S.draw()}
cv.addEventListener('pointerdown',function(e){if(!S.dur)return;var r=cv.getBoundingClientRect(),x=e.clientX-r.left,best=null,bd=24;S.hs.forEach(function(h){var d=Math.abs(cl(S.t2x(h.get()),2,S.w-2)-x);if(d<bd){bd=d;best=h}});S.drag=best;try{cv.setPointerCapture(e.pointerId)}catch(x2){}if(!best&&!C.noSeek)seekTo(S.x2t(x))});
cv.addEventListener('pointermove',function(e){if(!S.dur)return;var r=cv.getBoundingClientRect(),x=e.clientX-r.left;if(S.drag){S.drag.set(S.x2t(x));if(C.sync)C.sync(S);S.draw()}else if(e.buttons&&!C.noSeek)seekTo(S.x2t(x))});
function up(){S.drag=null}cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
S.sync=function(){if(C.sync)C.sync(S);tick();S.draw()};
var zm=$(el,'[name=zm]'),zp=$(el,'[name=zp]');
if(zm)zm.addEventListener('input',function(){var z=+zm.value,span0=S.dur/S.view.z,c=S.view.p*(S.dur-span0)+span0/2,span1=S.dur/z;S.view.z=z;S.view.p=z>1?cl((c-span1/2)/(S.dur-span1),0,1):0;zp.value=S.view.p;$(el,'[data-zp]').hidden=z<=1;S.draw()});
if(zp)zp.addEventListener('input',function(){S.view.p=+zp.value;S.draw()});
el.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.au-q button');if(!b)return;var key=b.parentNode.getAttribute('data-q'),inp=$(el,'[name='+key+']');if(inp){inp.value=b.getAttribute('data-v');inp.dispatchEvent(new Event('input',{bubbles:true}))}});
S.syncQ=function(){$$(el,'.au-q').forEach(function(q){var inp=$(el,'[name='+q.getAttribute('data-q')+']');$$(q,'button').forEach(function(b){b.classList.toggle('on',!!inp&&String(+inp.value)===String(+b.getAttribute('data-v')))})})};
el.addEventListener('input',function(e){var n=e.target.getAttribute&&e.target.getAttribute('name');if(!n||n==='zm'||n==='zp')return;if(C.rate)applyRate();if(C.upd)C.upd(S,n);S.syncQ();S.sync()});
el.addEventListener('change',function(e){var n=e.target.getAttribute&&e.target.getAttribute('name');if(!n)return;if(n==='mono'&&S.gn){S.gn.channelCount=e.target.checked?1:2}if(C.upd)C.upd(S,n);S.syncQ();S.sync()});
if(window.ResizeObserver)new ResizeObserver(function(){S.draw()}).observe(cv);
if(pvb)pvb.addEventListener('click',async function(){
if(!S.pa.paused){S.pa.pause();pvb.textContent='Preview 10 s';return}
var pv=C.pv(S);if(!pv)return;pause();var t0=cl(S.au.currentTime,0,Math.max(0,S.dur-1)),key=JSON.stringify([pv.args,Math.round(t0),pv.kind||'mp3']);
try{pvb.disabled=true;if(S.pkey!==key){S.say('Making a 10 second preview...');var k=pv.kind||'mp3',e=ENC[k],bl=await ffrun([S.file],function(n){return['-ss',String(t0),'-t','10','-i',n[0]].concat(pv.args)},'pv.'+e.e,e.m,P,'Preview');if(S.pu)URL.revokeObjectURL(S.pu);S.pu=URL.createObjectURL(bl);S.pa.src=S.pu;S.pkey=key;S.say('Preview ready. Playing the 10 second sample...')}
S.pa.currentTime=0;await S.pa.play();pvb.textContent='Stop preview'}catch(err){S.say(err.message||String(err),true)}finally{pvb.disabled=false}});
S.pa.addEventListener('ended',function(){if(pvb)pvb.textContent='Preview 10 s'});
async function load(f){if(!f)return;S.say('');var wl=$(el,'.au-wl');
if(!/^audio\//.test(f.type||'')&&!AUDRE.test(f.name)){S.say('Please choose an audio file.',true);return}
if(f.size>LIM){S.say('This file is larger than 200 MB. Please choose a smaller file.',true);return}
pick.hidden=true;card.hidden=false;$(el,'.au-fn').textContent=f.name+' ('+mb(f.size)+')';wl.hidden=false;wl.textContent='Loading the waveform...';pause();
try{await prepare(S,f,P);S.au.src=S.url;S.au.preload='auto';S.view={z:1,p:0};if(zm){zm.value=1;$(el,'[data-zp]').hidden=true}wl.hidden=true;S.say('');
if(!S.pk){wl.hidden=false;wl.textContent='The waveform is not shown for this file, but you can still play and edit it.'}
if(C.load)C.load(S);S.syncQ();S.sync()}catch(e){S.say(e.message||String(e),true);wl.hidden=true}}
S.load=load;
$$(el,'input[type=file]').forEach(function(i){if(i.getAttribute('name')==='photo')return;i.addEventListener('change',function(){load(i.files&&i.files[0]);i.value=''})});
['dragover','dragenter'].forEach(function(n){pick.addEventListener(n,function(e){e.preventDefault();pick.classList.add('over')})});['dragleave','drop'].forEach(function(n){pick.addEventListener(n,function(e){e.preventDefault();pick.classList.remove('over')})});
pick.addEventListener('drop',function(e){load(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0])});
var go=$(el,'.au-go');if(el.getAttribute('data-btn'))go.textContent=el.getAttribute('data-btn');
go.addEventListener('click',async function(){if(!S.file){S.say('Please select a file first.',true);return}pause();S.pa.pause();go.disabled=true;$(el,'.au-res').innerHTML='';
try{var list=await C.run(S,P);S.say('Done. You can play the result below and download it.');showRes(S,list)}catch(e){S.say(e.message||String(e),true)}finally{go.disabled=false}});
if(C.extra)C.extra(S);
return S}
function showRes(S,list){var box=$(S.el,'.au-res');box.innerHTML='';list.forEach(function(r){var u=URL.createObjectURL(r.blob),isV=/^video\//.test(r.blob.type),d=D.createElement('div');d.className='au-r';
d.innerHTML=(isV?'<video controls playsinline src="'+u+'"></video>':'<audio controls src="'+u+'"></audio>')+'<div class="au-rw"><a class="au-b" style="text-align:center;text-decoration:none" href="'+u+'" download="'+esc(r.name)+'">Download '+esc(r.name)+' ('+mb(r.blob.size)+')</a>'+(navigator.canShare?'<button type="button" class="au-b alt au-sh">Share</button>':'')+'</div>'+(r.note?'<div class="au-info">'+esc(r.note)+'</div>':'');
var sh=$(d,'.au-sh');if(sh)sh.addEventListener('click',function(){var f=new File([r.blob],r.name,{type:r.blob.type});if(navigator.canShare&&navigator.canShare({files:[f]}))navigator.share({files:[f],title:r.name,text:'Made with Tools Xyz: '+location.href.split('#')[0]}).catch(function(){})});
box.appendChild(d)});if(box.scrollIntoView)box.scrollIntoView({behavior:'smooth',block:'nearest'})}
function T(id,C){boot(id,function(el){el._au=mount(el,C)})}

/* ===== 1. cutter ===== */
T('audio/cut',{btn:'Cut audio',zoom:1,
ctl:function(){return '<div class="au-rw">'+F('Start (mm:ss)','<input type="text" name="a" value="0:00.0">')+F('End (mm:ss)','<input type="text" name="b" value="0:00.0">')+'</div><div class="au-rw"><button type="button" class="au-b alt sm" data-set="a">Set start at the playhead</button><button type="button" class="au-b alt sm" data-set="b">Set end at the playhead</button></div><div class="au-info au-sel"></div><div class="au-rw">'+F('Mode',SEL('m',[['k','Keep the selected part'],['r','Remove the selected part']],'k'))+F('Output',SEL('o',[['s','Same format (fast)'],['mp3','MP3'],['wav','WAV'],['m4a','M4A']],'s'))+'</div>'},
load:function(S){S.a=0;S.b=S.dur;S.hs=[{get:function(){return S.a},set:function(t){S.a=cl(t,0,S.b-.05)}},{get:function(){return S.b},set:function(t){S.b=cl(t,S.a+.05,S.dur)}}];
if(!S._set){S._set=1;S.q('.au-ctl').addEventListener('click',function(e){var k=e.target.getAttribute&&e.target.getAttribute('data-set');if(!k)return;var t=S.au.currentTime;if(k==='a')S.a=cl(t,0,S.b-.05);else S.b=cl(t,S.a+.05,S.dur);S.sync()})}},
upd:function(S,n){if(!S.dur)return;if(n==='a'){S.a=cl(parseT(S.v('a')),0,S.b-.05)}if(n==='b'){S.b=cl(parseT(S.v('b')),S.a+.05,S.dur)}},
sync:function(S){if(!S.dur)return;var a=S.q('[name=a]'),b=S.q('[name=b]');if(a&&document.activeElement!==a)a.value=fmtT(S.a);if(b&&document.activeElement!==b)b.value=fmtT(S.b);var i=S.q('.au-sel');if(i)i.textContent='Selected: '+fmtT(S.a)+' to '+fmtT(S.b)+'  ('+(Math.round((S.b-S.a)*10)/10)+' seconds)'},
selStart:function(S){return S.a},selEnd:function(S){return S.b},
over:function(S,g,w,h){var xa=S.t2x(S.a),xb=S.t2x(S.b);if(S.v('m')==='r'){g.fillStyle='rgba(214,47,47,.35)';g.fillRect(xa,0,xb-xa,h)}else{g.fillStyle='rgba(0,0,0,.38)';g.fillRect(0,0,Math.max(0,xa),h);g.fillRect(xb,0,Math.max(0,w-xb),h)}S.hdl(g,xa,h,'S');S.hdl(g,xb,h,'E')},
run:async function(S,P){var f=S.file,a=S.a,b=S.b,m=S.v('m')||'k';if(!(b>a))throw new Error('The end time must be after the start time.');
var o=S.v('o')||'s',k=o==='s'?kindOf(f):o,e=ENC[k],cp=o==='s'&&m==='k'&&['mp3','wav','m4a','ogg','flac'].indexOf(ext(f))>-1&&ext(f)===e.e,bl;
if(m==='r'){if(a<=0.05&&b>=S.dur-0.05)throw new Error('Nothing would be left. Choose a smaller part to remove.');
var fc;if(a>0.05&&b<S.dur-0.05)fc='[0:a]atrim=0:'+r6(a)+',asetpts=PTS-STARTPTS[x];[0:a]atrim='+r6(b)+',asetpts=PTS-STARTPTS[y];[x][y]concat=n=2:v=0:a=1[a]';else if(a<=0.05)fc='[0:a]atrim='+r6(b)+',asetpts=PTS-STARTPTS[a]';else fc='[0:a]atrim=0:'+r6(a)+',asetpts=PTS-STARTPTS[a]';
bl=await ffrun([f],function(n){return['-i',n[0],'-filter_complex',fc,'-map','[a]'].concat(enc(k))},'out.'+e.e,e.m,P,'Cutting')}
else bl=await ffrun([f],function(n){return['-ss',String(a),'-i',n[0],'-t',String(b-a),'-vn'].concat(cp?['-c','copy']:enc(k))},'out.'+e.e,e.m,P,'Cutting');
return[{blob:bl,name:base(f)+'-cut.'+e.e,note:m==='r'?'Removed '+(Math.round((b-a)*10)/10)+' seconds':'Length: '+(Math.round((b-a)*10)/10)+' seconds'}]}});

/* ===== 2. speed ===== */
T('audio/speed',{btn:'Change speed',
ctl:function(){return '<div class="au-big au-sv">1.5x</div><div class="au-info au-sl"></div>'+RG('s',0.25,4,0.05,1.5)+QB([[0.5,'0.5x'],[0.75,'0.75x'],[1,'1x'],[1.25,'1.25x'],[1.5,'1.5x'],[2,'2x'],[3,'3x']],'s')+'<div class="au-rw">'+F('Voice',SEL('k',[['1','Keep the pitch (natural voice)'],['0','Change pitch with speed']],'1'))+'</div>'+OUT()},
rate:function(S){return{r:cl(+S.v('s')||1,.25,4),keep:S.v('k')!=='0'}},
sync:function(S){var s=+S.v('s')||1,e=S.q('.au-sv');if(e)e.textContent=(Math.round(s*100)/100)+'x';var l=S.q('.au-sl');if(l&&S.dur)l.textContent='New length: '+fmtL(S.dur/s)+' (was '+fmtL(S.dur)+')'},
run:async function(S,P){var f=S.file,s=cl(+S.v('s')||1.5,.25,4),keep=S.v('k')!=='0',k=outKind(S),e=ENC[k],flt;
if(keep){var t=[];if(s>2){t.push('atempo=2','atempo='+r6(s/2))}else if(s<0.5){t.push('atempo=0.5','atempo='+r6(s/0.5))}else t.push('atempo='+r6(s));flt=t.join(',')}else flt='aresample=44100,asetrate='+Math.round(44100*s)+',aresample=44100';
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af',flt].concat(enc(k))},'out.'+e.e,e.m,P,'Changing speed');
return[{blob:bl,name:base(f)+'-'+r6(s)+'x.'+e.e,note:'New length: about '+fmtL(S.dur/s)}]}});

/* ===== 3. volume ===== */
T('audio/volume',{btn:'Change volume',limit:1,
ctl:function(){return '<div class="au-big au-sv">150%</div>'+RG('v',0,300,5,150)+QB([[50,'50%'],[100,'100%'],[150,'150%'],[200,'200%'],[300,'300%']],'v')+'<div class="au-info">Red bars on the waveform show sound that may be too loud.</div><div class="au-rw">'+F('Even out loudness',SEL('n',[['','No'],['1','Yes (normalize)']],''))+'</div>'+OUT()},
vis:function(S){return(+S.v('v')||0)/100},
gain:function(S){return(+S.v('v')||0)/100},
sync:function(S){var e=S.q('.au-sv');if(e)e.textContent=(+S.v('v')||0)+'%'},
run:async function(S,P){var f=S.file,v=(+S.v('v')||0)/100,k=outKind(S),e=ENC[k],flt=(S.v('n')?'loudnorm=I=-16:TP=-1.5:LRA=11,':'')+'volume='+r6(v)+',alimiter=limit=0.95';
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af',flt].concat(enc(k))},'out.'+e.e,e.m,P,'Changing volume');
return[{blob:bl,name:base(f)+'-volume.'+e.e,note:'Loud parts are kept below clipping.'}]}});

/* ===== 4. fade ===== */
T('audio/fade',{btn:'Add fade',
ctl:function(){return '<div class="au-rw">'+F('Fade in (seconds)',RG('i',0,30,0.5,3))+F('Fade out (seconds)',RG('u',0,30,0.5,3))+'</div><div class="au-info au-sel"></div>'+OUT()},
load:function(S){S.hs=[{get:function(){return +S.v('i')||0},set:function(t){S.q('[name=i]').value=cl(Math.round(t*2)/2,0,Math.min(30,S.dur))}},{get:function(){return S.dur-(+S.v('u')||0)},set:function(t){S.q('[name=u]').value=cl(Math.round((S.dur-t)*2)/2,0,Math.min(30,S.dur))}}];
['i','u'].forEach(function(n){var e=S.q('[name='+n+']');e.max=Math.min(30,Math.floor(S.dur*2)/2)||1;if(+e.value>S.dur/3)e.value=Math.max(0,Math.floor(S.dur/3*2)/2)})},
gain:function(S,t){var fi=+S.v('i')||0,fo=+S.v('u')||0,g=1;if(fi&&t<fi)g=t/fi;if(fo&&t>S.dur-fo)g=Math.min(g,(S.dur-t)/fo);return cl(g,0,1)},
sync:function(S){var l=S.q('.au-sel');if(l)l.textContent='Fade in '+(+S.v('i')||0)+' s, fade out '+(+S.v('u')||0)+' s'},
over:function(S,g,w,h){var fi=+S.v('i')||0,fo=+S.v('u')||0,dk=D.documentElement.classList.contains('dark');g.fillStyle=dk?'rgba(0,0,0,.45)':'rgba(255,255,255,.55)';
if(fi){var x1=S.t2x(fi),x0=S.t2x(0);g.beginPath();g.moveTo(x0,0);g.lineTo(x1,0);g.lineTo(x0,h);g.fill()}
if(fo){var xs=S.t2x(S.dur-fo),xe=S.t2x(S.dur);g.beginPath();g.moveTo(xs,0);g.lineTo(xe,0);g.lineTo(xe,h);g.fill()}
if(fi)S.hdl(g,S.t2x(fi),h,'IN');if(fo)S.hdl(g,S.t2x(S.dur-fo),h,'OUT')},
run:async function(S,P){var f=S.file,fi=+S.v('i')||0,fo=+S.v('u')||0,dur=S.dur;if(!fi&&!fo)throw new Error('Set a fade in or a fade out time above 0.');
var k=outKind(S),e=ENC[k],flt=[];if(fi)flt.push('afade=t=in:st=0:d='+r6(fi));if(fo)flt.push('afade=t=out:st='+r6(Math.max(0,dur-fo))+':d='+r6(fo));
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af',flt.join(',')].concat(enc(k))},'out.'+e.e,e.m,P,'Adding fade');return[{blob:bl,name:base(f)+'-fade.'+e.e}]}});

/* ===== 5. pitch ===== */
function pitchArgs(n){var p=Math.pow(2,n/12);return['-af','aresample=44100,asetrate='+Math.round(44100*p)+',aresample=44100,atempo='+r6(1/p)]}
T('audio/pitch',{btn:'Change pitch',
ctl:function(){return '<div class="au-big au-sv">+2</div><div class="au-info">semitones (plus is higher, minus is lower)</div>'+RG('n',-12,12,1,2)+QB([[-12,'-12'],[-5,'-5'],[-2,'-2'],[0,'0'],[2,'+2'],[5,'+5'],[12,'+12']],'n')+'<div class="au-info">Press Play to hear the original, and Preview 10 s to hear the new pitch.</div>'+OUT()},
sync:function(S){var n=parseInt(S.v('n'),10)||0,e=S.q('.au-sv');if(e)e.textContent=(n>0?'+':'')+n},
pv:function(S){var n=parseInt(S.v('n'),10)||0;if(!n){S.say('Move the slider away from 0 to hear a change.',true);return null}return{args:['-vn'].concat(pitchArgs(n),enc('mp3'))}},
run:async function(S,P){var f=S.file,n=parseInt(S.v('n'),10)||0;if(n===0)throw new Error('Please choose a pitch change other than 0.');
var k=outKind(S),e=ENC[k],a=pitchArgs(n),bl=await ffrun([f],function(nm){return['-i',nm[0],'-vn'].concat(a,enc(k))},'out.'+e.e,e.m,P,'Changing pitch');return[{blob:bl,name:base(f)+'-pitch'+(n>0?'+':'')+n+'.'+e.e}]}});

/* ===== 6. ringtone ===== */
T('audio/ringtone',{btn:'Make ringtone',zoom:1,
ctl:function(){return '<div class="au-rw">'+F('Start (mm:ss)','<input type="text" name="a" value="0:00.0">')+F('Length',SEL('d',[['15','15 seconds'],['20','20 seconds'],['30','30 seconds'],['40','40 seconds']],'30'))+'</div><div class="au-rw"><button type="button" class="au-b alt sm" data-set="a">Start at the playhead</button></div><div class="au-info au-sel"></div><div class="au-rw">'+F('Phone',SEL('p',[['a','Android (MP3)'],['i','iPhone (M4R)']],'a'))+F('Fade at the end',SEL('f',[['1','Yes'],['','No']],'1'))+'</div>'},
load:function(S){S.a=0;S.hs=[{get:function(){return S.a},set:function(t){S.a=cl(t,0,Math.max(0,S.dur-1))}}];if(!S._set){S._set=1;S.q('.au-ctl').addEventListener('click',function(e){if(e.target.getAttribute&&e.target.getAttribute('data-set')==='a'){S.a=cl(S.au.currentTime,0,Math.max(0,S.dur-1));S.sync()}})}},
upd:function(S,n){if(n==='a'&&S.dur)S.a=cl(parseT(S.v('a')),0,Math.max(0,S.dur-1))},
len:function(S){return Math.min(parseInt(S.v('d'),10)||30,Math.max(1,S.dur-S.a))},
sync:function(S){if(!S.dur)return;var a=S.q('[name=a]');if(a&&document.activeElement!==a)a.value=fmtT(S.a);var l=S.q('.au-sel');if(l)l.textContent='Ringtone: '+fmtT(S.a)+' to '+fmtT(S.a+S.C.len(S))+' ('+Math.round(S.C.len(S))+' seconds)'},
selStart:function(S){return S.a},selEnd:function(S){return Math.min(S.dur,S.a+S.C.len(S))},
gain:function(S,t){if(!S.v('f'))return 1;var e=S.C.selEnd(S);return cl((e-t)/2,0,1)},
over:function(S,g,w,h){var xa=S.t2x(S.a),xb=S.t2x(S.C.selEnd(S));g.fillStyle='rgba(0,0,0,.38)';g.fillRect(0,0,Math.max(0,xa),h);g.fillRect(xb,0,Math.max(0,w-xb),h);S.hdl(g,xa,h,'S')},
run:async function(S,P){var f=S.file,a=S.a,d=Math.round(S.C.len(S)),ip=S.v('p')==='i',fd=S.v('f')?'afade=t=out:st='+Math.max(0,d-2)+':d=2':'';
var args=function(n){return['-ss',String(a),'-i',n[0],'-t',String(d),'-vn'].concat(fd?['-af',fd]:[],ip?['-c:a','aac','-b:a','192k','-f','ipod']:enc('mp3'))};
var bl=await ffrun([f],args,ip?'out.m4r':'out.mp3',ip?'audio/mp4':'audio/mpeg',P,'Making ringtone');
return[{blob:bl,name:base(f)+'-ringtone.'+(ip?'m4r':'mp3'),note:ip?'Add this M4R file to your iPhone with iTunes or Finder.':'On Android: Settings, Sound, Phone ringtone, then choose this file.'}]}});

/* ===== 7. converter (also used for "opus to mp3" style pages through data-fmt) ===== */
var KB=[[128,'Good (128 kbps)'],[192,'High (192 kbps)'],[320,'Best (320 kbps)']];
T('audio/convert',{btn:'Convert audio',
ctl:function(S){var f=S.el.getAttribute('data-fmt')||'mp3';return '<div class="au-rw">'+F('Convert to',SEL('f',[['mp3','MP3'],['wav','WAV'],['m4a','M4A (AAC)'],['ogg','OGG'],['flac','FLAC']],f))+F('Quality (MP3, M4A, OGG)',SEL('q',KB.map(function(x){return[x[0]+'k',x[1]]}),'192k'))+'</div><div class="au-info au-sel"></div><div class="au-info">Press Preview 10 s to hear a short sample with these settings.</div>'},
sync:function(S){var l=S.q('.au-sel');if(!l||!S.dur)return;var f=S.v('f'),br=parseInt(S.v('q'),10)||192,est=f==='wav'?S.dur*44100*4:f==='flac'?S.dur*44100*2.2:f==='ogg'?S.dur*br*125*.85:S.dur*br*125;l.textContent='Estimated size: about '+mb(est)+'  (original '+mb(S.file.size)+')'},
pv:function(S){var k=S.v('f')||'mp3';return{kind:k,args:['-vn'].concat(enc(k,S.v('q')||'192k'))}},
run:async function(S,P){var f=S.file,k=S.v('f')||'mp3',e=ENC[k],q=S.v('q')||'192k';var bl=await ffrun([f],function(n){return['-i',n[0],'-vn'].concat(enc(k,q))},'out.'+e.e,e.m,P,'Converting');
return[{blob:bl,name:base(f)+'.'+e.e,note:'Size: '+mb(f.size)+' to '+mb(bl.size)}]}});

/* ===== 8. compressor ===== */
T('audio/compress',{btn:'Compress audio',
ctl:function(){return '<div class="au-big au-sv">64 kbps</div><div class="au-info au-sel"></div>'+RG('k',32,192,16,64)+QB([[32,'32'],[48,'48'],[64,'64'],[96,'96'],[128,'128'],[192,'192']],'k')+'<div class="au-rw">'+F('Channels',SEL('m',[['1','Mono (smaller)'],['2','Keep stereo']],'1'))+'</div>'},
sync:function(S){var k=+S.v('k')||64,e=S.q('.au-sv');if(e)e.textContent=k+' kbps';var l=S.q('.au-sel');if(l&&S.dur)l.textContent='New size: about '+mb(S.dur*k*125)+'  (original '+mb(S.file.size)+')'},
args:function(S){var k=(+S.v('k')||64),m=S.v('m')||'1';return['-vn','-ac',m].concat(k<=64?['-ar','22050']:[],['-c:a','libmp3lame','-b:a',k+'k'])},
pv:function(S){return{args:S.C.args(S)}},
run:async function(S,P){var f=S.file,a=S.C.args(S),bl=await ffrun([f],function(n){return['-i',n[0]].concat(a)},'out.mp3','audio/mpeg',P,'Compressing');
return[{blob:bl,name:base(f)+'-compressed.mp3',note:bl.size>=f.size?'The new file is not smaller. Try a lower quality.':'Size: '+mb(f.size)+' to '+mb(bl.size)}]}});

/* ===== 9. mono ===== */
T('audio/mono',{btn:'Convert to mono',mono:1,
ctl:function(){return '<label class="au-ck"><input type="checkbox" name="mono" checked> Hear it in mono while playing</label><div class="au-info">Mono is usually about half the size. Press Play, then tick or untick the box to compare.</div>'+OUT()},
pv:function(S){return{args:['-vn','-ac','1'].concat(enc(kindOf(S.file)==='wav'?'wav':'mp3'))}},
run:async function(S,P){var f=S.file,k=outKind(S),e=ENC[k],bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-ac','1'].concat(enc(k))},'out.'+e.e,e.m,P,'Converting');
return[{blob:bl,name:base(f)+'-mono.'+e.e,note:'Size: '+mb(f.size)+' to '+mb(bl.size)}]}});

/* ===== 10. reverse (plays the reversed sound in the browser) ===== */
T('audio/reverse',{btn:'Reverse audio',rev:1,noSeek:1,
ctl:function(){return '<div class="au-info">The waveform is shown backwards. Press Play to hear it reversed.</div>'+OUT()},
load:function(S){S.rbuf=null;S.rpos=0;if(S.buf&&S.buf.length<44100*60*12){var b=S.buf,c=new (AC())(),r=c.createBuffer(b.numberOfChannels,b.length,b.sampleRate),i,j;for(i=0;i<b.numberOfChannels;i++){var s=b.getChannelData(i),d=r.getChannelData(i),n=s.length;for(j=0;j<n;j++)d[j]=s[n-1-j]}S.rbuf=r;try{c.close()}catch(e){}}},
pos:function(S){if(S.rnode&&S.rctx)return Math.min(S.dur,S.roff+(S.rctx.currentTime-S.rt0));return S.rpos||0},
stop:function(S){if(S.rnode){S.rpos=Math.min(S.dur,S.roff+(S.rctx.currentTime-S.rt0));try{S.rnode.onended=null;S.rnode.stop()}catch(e){}S.rnode=null}},
tgl:function(S,ui){if(S.rnode){S.C.stop(S);ui(false);return}if(!S.rbuf){S.say('This file is too large for the reverse preview, but you can still reverse it below.',true);return}
S.rctx=S.rctx||new (AC())();var n=S.rctx.createBufferSource();n.buffer=S.rbuf;n.connect(S.rctx.destination);if(S.rpos>=S.dur-.05)S.rpos=0;S.roff=S.rpos;S.rt0=S.rctx.currentTime;n.onended=function(){if(S.rnode===n){S.rnode=null;S.rpos=0;ui(false);S.sync()}};S.rnode=n;if(S.rctx.resume)S.rctx.resume();n.start(0,S.rpos);ui(true)},
run:async function(S,P){var f=S.file;if(f.size>60*1048576)throw new Error('Reversing needs a lot of memory. Please use a file under 60 MB.');var k=outKind(S),e=ENC[k],bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af','areverse'].concat(enc(k))},'out.'+e.e,e.m,P,'Reversing');
return[{blob:bl,name:base(f)+'-reversed.'+e.e}]}});

/* ===== 11. audio to video ===== */
var AR={k:'16/9',w:'16/9',t:'9/16',s:'1/1'};
T('audio/to-video',{btn:'Make video',
ctl:function(){return '<div class="au-rw"><label class="au-b alt" style="text-align:center">Select photo<input type="file" accept="'+IMG+'" hidden name="photo"></label>'+F('Video shape',SEL('z',[['k','Keep the photo shape'],['w','16:9 (YouTube)'],['t','9:16 (Reels, WhatsApp status)'],['s','1:1 square']],'w'))+'</div><div class="au-vp" style="aspect-ratio:16/9" hidden><img alt="Photo preview"></div><div class="au-info au-sel">Choose one photo for the video.</div>'},
extra:function(S){var inp=S.q('[name=photo]');inp.addEventListener('change',function(){var f=inp.files&&inp.files[0];if(!f)return;S.photo=f;var im=S.q('.au-vp img');if(S.purl)URL.revokeObjectURL(S.purl);S.purl=URL.createObjectURL(f);im.onload=function(){S.C.upd(S,'z')};im.src=S.purl;S.q('.au-vp').hidden=false;S.q('.au-sel').textContent='Photo: '+f.name;S.C.upd(S,'z')})},
upd:function(S,n){var z=S.v('z'),vp=S.q('.au-vp'),im=S.q('.au-vp img');if(!vp)return;if(z==='k'&&im&&im.naturalWidth)vp.style.aspectRatio=im.naturalWidth+'/'+im.naturalHeight;else vp.style.aspectRatio=AR[z]||'16/9'},
run:async function(S,P){if(!S.photo)throw new Error('Please select a photo first.');var z=S.v('z')||'w',vf={k:"scale=w='trunc(min(1280,iw)/2)*2':h=-2",w:'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black',t:'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=black',s:'scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2:color=black'}[z];
var bl=await ffrun([S.photo,S.file],function(n){return['-loop','1','-framerate','2','-i',n[0],'-i',n[1],'-vf',vf,'-c:v','libx264','-tune','stillimage','-preset','ultrafast','-pix_fmt','yuv420p','-r','10','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart']},'out.mp4','video/mp4',P,'Making video');
return[{blob:bl,name:base(S.file)+'.mp4'}]}});

/* ===== 12. joiner ===== */
boot('audio/join',function(el){addCss();
var S={el:el,files:[],au:new Audio(),cur:-1,all:false};el.className+=' au';
el.innerHTML='<label class="au-pick"><input type="file" accept="'+AUD+'" multiple hidden><b>Select audio files</b><span>Select two or more files. You can change the order after that.</span></label><div class="au-card" hidden><div class="au-list"></div><div class="au-rw"><label class="au-b alt sm">Add more files<input type="file" accept="'+AUD+'" multiple hidden></label></div><div class="au-tr"><button type="button" class="au-play" aria-label="Play all">&#9654;</button><span class="au-time">Play all files in order</span></div><div class="au-info au-tot"></div><div class="au-ctl">'+F('Output format',SEL('o',[['mp3','MP3'],['wav','WAV'],['m4a','M4A']],'mp3'))+'</div><div class="au-rw"><button type="button" class="au-b au-go">Join audio</button></div><div class="au-st" role="status" aria-live="polite"></div><div class="au-res"></div></div>';
var card=$(el,'.au-card'),pick=$(el,'.au-pick'),list=$(el,'.au-list'),st=$(el,'.au-st'),pl=$(el,'.au-play');
function say(t,err){st.textContent=t;st.className='au-st'+(err?' err':'')}
function stop(){S.au.pause();S.cur=-1;S.all=false;pl.innerHTML='&#9654;';render()}
function playIdx(i,all){if(i<0||i>=S.files.length){stop();return}S.au.pause();S.cur=i;S.all=!!all;S.au.src=S.files[i].url;S.au.play().catch(function(){});pl.innerHTML=all?'&#10074;&#10074;':'&#9654;';render()}
S.au.addEventListener('ended',function(){if(S.all&&S.cur+1<S.files.length)playIdx(S.cur+1,true);else stop()});
function render(){list.innerHTML='';var tot=0;S.files.forEach(function(f,i){tot+=f.dur||0;var d=D.createElement('div');d.className='au-it';d.innerHTML='<button type="button" data-a="p" aria-label="Play">'+(S.cur===i?'&#10074;&#10074;':'&#9654;')+'</button><span>'+(i+1)+'. '+esc(f.file.name)+' ('+fmtL(f.dur)+')</span><button type="button" data-a="u" aria-label="Move up">&uarr;</button><button type="button" data-a="d" aria-label="Move down">&darr;</button><button type="button" data-a="x" aria-label="Remove">&times;</button>';
d.addEventListener('click',function(e){var a=e.target.getAttribute&&e.target.getAttribute('data-a');if(!a)return;if(a==='p'){if(S.cur===i){stop()}else playIdx(i,false)}else{stop();if(a==='u'&&i>0){S.files.splice(i-1,2,S.files[i],S.files[i-1])}else if(a==='d'&&i<S.files.length-1){S.files.splice(i,2,S.files[i+1],S.files[i])}else if(a==='x'){URL.revokeObjectURL(f.url);S.files.splice(i,1)}render()}});list.appendChild(d)});
$(el,'.au-tot').textContent=S.files.length?S.files.length+' files, total length '+fmtL(tot):''}
async function add(fl){fl=[].slice.call(fl||[]);if(!fl.length)return;pick.hidden=true;card.hidden=false;say('Reading files...');
for(var i=0;i<fl.length;i++){var f=fl[i];if(!/^audio\//.test(f.type||'')&&!AUDRE.test(f.name))continue;var u=URL.createObjectURL(f),d=await metaDur(u);S.files.push({file:f,url:u,dur:d})}say('');render()}
$$(el,'input[type=file]').forEach(function(i){i.addEventListener('change',function(){add(i.files);i.value=''})});
['dragover','dragenter'].forEach(function(n){pick.addEventListener(n,function(e){e.preventDefault();pick.classList.add('over')})});['dragleave','drop'].forEach(function(n){pick.addEventListener(n,function(e){e.preventDefault();pick.classList.remove('over')})});pick.addEventListener('drop',function(e){add(e.dataTransfer&&e.dataTransfer.files)});
pl.addEventListener('click',function(){if(S.all&&S.cur>-1){stop()}else playIdx(0,true)});
var go=$(el,'.au-go');go.addEventListener('click',async function(){if(S.files.length<2){say('Please select at least two audio files.',true);return}stop();go.disabled=true;$(el,'.au-res').innerHTML='';
try{var k=$(el,'[name=o]').value||'mp3',e=ENC[k],files=S.files.map(function(x){return x.file}),n=files.length;
var bl=await ffrun(files,function(nm){var a=[],fc='',cat='',i;for(i=0;i<n;i++){a.push('-i',nm[i]);fc+='['+i+':a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a'+i+'];';cat+='[a'+i+']'}return a.concat(['-filter_complex',fc+cat+'concat=n='+n+':v=0:a=1[a]','-map','[a]'],enc(k))},'out.'+e.e,e.m,function(t){say(t)},'Joining');
say('Done. You can play the result below and download it.');showRes({el:el},[{blob:bl,name:'joined-audio.'+e.e,note:n+' files joined'}])}catch(err){say(err.message||String(err),true)}finally{go.disabled=false}});
el._au=S});
})();
