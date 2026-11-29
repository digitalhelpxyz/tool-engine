/* tool-engine audio pack v1 (needs the files base in the template: IT.file, IT.script, IT.secs). Uses ffmpeg.wasm from a CDN, loaded only when an audio tool is used. */
(function(){
var IT=window.IT;if(!IT||!IT.file)return;
var AUD='audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.wma,.amr,.3gp,.mp4,.webm,.mka,.aiff,.aif';
var IMG='image/*,.jpg,.jpeg,.png,.webp';
var FF=null,LIM=200*1048576;
function val(R,n){var e=R('[name='+n+']');return e?e.value.trim():''}
function base(f){return f.name.replace(/\.[^.]+$/,'')}
function ext(f){return (f.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp3'}
function fmt(s){s=Math.round(s);var m=Math.floor(s/60),x=s%60;return m+':'+(x<10?'0':'')+x}
function r6(n){return String(Math.round(n*1e6)/1e6)}
/* ffmpeg engine (same one the video tools use, the browser keeps the 30 MB file after the first time) */
async function engine(P){if(FF)return FF;
P('Loading audio engine (about 30 MB, first time only)...');
await IT.script('@ffmpeg/ffmpeg@0.12.10/dist/umd/ffmpeg.js',function(){return window.FFmpegWASM});
await IT.script('@ffmpeg/util@0.12.1/dist/umd/index.js',function(){return window.FFmpegUtil});
var U=FFmpegUtil,hosts=[IT.host].concat((IT.hosts||[]).filter(function(h){return h!==IT.host})),err=null;
for(var i=0;i<hosts.length;i++){var H=hosts[i],f=new FFmpegWASM.FFmpeg(),core=H+'@ffmpeg/core@0.12.6/dist/esm/';
try{
await f.load({coreURL:await U.toBlobURL(core+'ffmpeg-core.js','text/javascript'),wasmURL:await U.toBlobURL(core+'ffmpeg-core.wasm','application/wasm'),classWorkerURL:await U.toBlobURL(H+'@ffmpeg/ffmpeg@0.12.10/dist/umd/814.ffmpeg.js','text/javascript')});
return FF=f}catch(e){err=e;try{f.terminate()}catch(x){}P('Retrying with another server...')}}
throw new Error('The audio engine could not start ('+((err&&err.message)||err)+'). Please try again on Wi-Fi, using the latest Chrome.')}
/* output formats */
var ENC={
mp3:{c:['-c:a','libmp3lame','-b:a','192k'],e:'mp3',m:'audio/mpeg',br:1},
wav:{c:['-c:a','pcm_s16le'],e:'wav',m:'audio/wav'},
m4a:{c:['-c:a','aac','-b:a','192k','-movflags','+faststart'],e:'m4a',m:'audio/mp4',br:1},
ogg:{c:['-c:a','libvorbis','-b:a','160k'],e:'ogg',m:'audio/ogg',br:1},
flac:{c:['-c:a','flac'],e:'flac',m:'audio/flac'}};
function kindOf(f){var e=ext(f);return({mp3:'mp3',wav:'wav',m4a:'m4a',aac:'m4a',mp4:'m4a',ogg:'ogg',oga:'ogg',opus:'ogg',flac:'flac'})[e]||'mp3'}
function enc(kind,br){var k=ENC[kind]||ENC.mp3,c=k.c.slice();if(br&&k.br){var i=c.indexOf('-b:a');if(i>-1)c[i+1]=br}return c}
function outKind(R,f){var o=val(R,'o');return(!o||o==='s')?kindOf(f):o}
function outSel(){return '<label>Output format<select name="o"><option value="s">Same as original</option><option value="mp3">MP3</option><option value="wav">WAV</option><option value="m4a">M4A</option></select></label>'}
/* run one ffmpeg command on one or more files. build(names) gives the arguments before the output file */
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
/* preview line under the chosen file */
function ainfo(f){return new Promise(function(ok){var a=document.createElement('audio'),u=URL.createObjectURL(f),done=false;
function end(t,m){if(done)return;done=true;URL.revokeObjectURL(u);ok({text:t,meta:m||{}})}
a.preload='metadata';a.onloadedmetadata=function(){var d=isFinite(a.duration)?a.duration:0;end(d?fmt(d)+' long':'',{dur:d})};
a.onerror=function(){end('Preview not available, the tool can still try this file',{})};setTimeout(function(){end('',{})},8000);a.src=u})}
function A(id,c){c.accept=c.accept||AUD;c.pick=c.pick||'Select audio file';if(!c.info)c.info=ainfo;IT.file(id,c)}
function mb(n){return n>=1048576?Math.round(n/1048576*10)/10+' MB':Math.max(1,Math.round(n/1024))+' KB'}

/* 1. cutter */
A('audio/cut',{btn:'Cut audio',
options:function(){return '<label>Start (mm:ss or seconds)<input name="a" value="0"></label><label>End (mm:ss or seconds)<input name="b" placeholder="e.g. 0:30"></label><label>Output<select name="o"><option value="s">Same format (fast)</option><option value="mp3">MP3</option><option value="wav">WAV</option><option value="m4a">M4A</option></select></label>'},
fill:function(R,m){var e=R('[name=b]');if(e&&m.dur)e.value=fmt(m.dur)},
run:async function(fs,R,D,P){var f=fs[0].file,a=IT.secs(val(R,'a')),b=IT.secs(val(R,'b'));if(!(b>a))throw new Error('The end time must be after the start time.');
var o=val(R,'o')||'s',k=o==='s'?kindOf(f):o,e=ENC[k],cp=o==='s'&&['mp3','wav','m4a','ogg','flac'].indexOf(kindOf(f))>-1&&['mp3','wav','m4a','ogg','flac'].indexOf(ext(f))>-1;
var bl=await ffrun([f],function(n){return['-ss',String(a),'-i',n[0],'-t',String(b-a),'-vn'].concat(cp?['-c','copy']:enc(k))},'out.'+e.e,e.m,P,'Cutting');
return[{blob:bl,name:base(f)+'-cut.'+e.e,note:'Length: '+(Math.round((b-a)*10)/10)+' seconds'}]}});

/* 2. joiner */
A('audio/join',{multi:true,order:true,pick:'Select audio files',btn:'Join audio',
options:function(){return '<label>Output format<select name="o"><option value="mp3">MP3</option><option value="wav">WAV</option><option value="m4a">M4A</option></select></label>'},
run:async function(fs,R,D,P){if(fs.length<2)throw new Error('Please select at least two audio files.');var k=val(R,'o')||'mp3',e=ENC[k],files=fs.map(function(x){return x.file}),n=files.length;
var bl=await ffrun(files,function(nm){var a=[],fc='',cat='',i;for(i=0;i<n;i++){a.push('-i',nm[i]);fc+='['+i+':a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a'+i+'];';cat+='[a'+i+']'}
return a.concat(['-filter_complex',fc+cat+'concat=n='+n+':v=0:a=1[a]','-map','[a]'],enc(k))},'out.'+e.e,e.m,P,'Joining');
return[{blob:bl,name:'joined-audio.'+e.e,note:n+' files joined'}]}});

/* 3. converter (also used for "opus to mp3", "wav to mp3" and similar pages through data-fmt) */
A('audio/convert',{btn:'Convert audio',
options:function(D){var f=(D&&D.fmt)||'mp3',L=[['mp3','MP3'],['wav','WAV'],['m4a','M4A (AAC)'],['ogg','OGG'],['flac','FLAC']];
return '<label>Convert to<select name="f">'+L.map(function(x){return '<option value="'+x[0]+'"'+(x[0]===f?' selected':'')+'>'+x[1]+'</option>'}).join('')+'</select></label><label>Quality (MP3, M4A, OGG)<select name="q"><option value="128k">Good (128 kbps)</option><option value="192k" selected>High (192 kbps)</option><option value="320k">Best (320 kbps)</option></select></label>'},
run:async function(fs,R,D,P){var f=fs[0].file,k=val(R,'f')||'mp3',e=ENC[k],q=val(R,'q')||'192k';
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn'].concat(enc(k,q))},'out.'+e.e,e.m,P,'Converting');
return[{blob:bl,name:base(f)+'.'+e.e,note:'Size: '+mb(f.size)+' to '+mb(bl.size)}]}});

/* 4. compressor */
A('audio/compress',{btn:'Compress audio',
options:function(){return '<label>Quality<select name="k"><option value="32k">Smallest (32 kbps, voice)</option><option value="48k">Very small (48 kbps)</option><option value="64k" selected>Small (64 kbps)</option><option value="96k">Balanced (96 kbps)</option><option value="128k">Good (128 kbps)</option></select></label><label>Channels<select name="m"><option value="1">Mono (smaller)</option><option value="2">Keep stereo</option></select></label>'},
run:async function(fs,R,D,P){var f=fs[0].file,k=val(R,'k')||'64k',m=val(R,'m')||'1',low=parseInt(k,10)<=64;
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-ac',m].concat(low?['-ar','22050']:[],['-c:a','libmp3lame','-b:a',k])},'out.mp3','audio/mpeg',P,'Compressing');
var note=bl.size>=f.size?'The new file is not smaller. Try a lower quality.':'Size: '+mb(f.size)+' to '+mb(bl.size);
return[{blob:bl,name:base(f)+'-compressed.mp3',note:note}]}});

/* 5. speed */
A('audio/speed',{btn:'Change speed',
options:function(){return '<label>Speed<select name="s"><option value="0.5">0.5x (slow)</option><option value="0.75">0.75x</option><option value="1.25">1.25x</option><option value="1.5" selected>1.5x</option><option value="2">2x</option><option value="3">3x</option><option value="4">4x (fast)</option></select></label><label>Or type a speed (0.25 to 4)<input name="c" type="number" step="0.05" min="0.25" max="4" placeholder="e.g. 1.2"></label><label>Voice<select name="k"><option value="1">Keep the pitch (natural voice)</option><option value="0">Change pitch with speed</option></select></label>'+outSel()},
run:async function(fs,R,D,P){var f=fs[0].file,s=parseFloat(val(R,'c')||val(R,'s')||'1.5');if(!(s>=0.25&&s<=4))throw new Error('Speed must be between 0.25 and 4.');
var keep=val(R,'k')!=='0',k=outKind(R,f),e=ENC[k],flt;
if(keep){var t=[];if(s>2){t.push('atempo=2');t.push('atempo='+r6(s/2))}else if(s<0.5){t.push('atempo=0.5');t.push('atempo='+r6(s/0.5))}else t.push('atempo='+r6(s));flt=t.join(',')}
else flt='aresample=44100,asetrate='+Math.round(44100*s)+',aresample=44100';
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af',flt].concat(enc(k))},'out.'+e.e,e.m,P,'Changing speed');
return[{blob:bl,name:base(f)+'-'+r6(s)+'x.'+e.e}]}});

/* 6. pitch */
A('audio/pitch',{btn:'Change pitch',
options:function(){return '<label>Change pitch by (semitones, -12 to 12)<input name="n" type="number" value="2" min="-12" max="12" step="1"></label><div class="ffs" style="width:100%">Plus numbers make the voice higher, minus numbers make it lower. The speed stays the same.</div>'+outSel()},
run:async function(fs,R,D,P){var f=fs[0].file,n=parseInt(val(R,'n'),10);if(isNaN(n)||n<-12||n>12)throw new Error('Pitch change must be between -12 and 12.');if(n===0)throw new Error('Please choose a pitch change other than 0.');
var p=Math.pow(2,n/12),k=outKind(R,f),e=ENC[k],flt='aresample=44100,asetrate='+Math.round(44100*p)+',aresample=44100,atempo='+r6(1/p);
var bl=await ffrun([f],function(nm){return['-i',nm[0],'-vn','-af',flt].concat(enc(k))},'out.'+e.e,e.m,P,'Changing pitch');
return[{blob:bl,name:base(f)+'-pitch'+(n>0?'+':'')+n+'.'+e.e}]}});

/* 7. volume */
A('audio/volume',{btn:'Change volume',
options:function(){return '<label>Volume<select name="v"><option value="0.5">50% (quieter)</option><option value="0.75">75%</option><option value="1.25">125%</option><option value="1.5" selected>150%</option><option value="2">200%</option><option value="3">300% (very loud)</option></select></label><label>Even out loudness<select name="n"><option value="">No</option><option value="1">Yes (normalize)</option></select></label>'+outSel()},
run:async function(fs,R,D,P){var f=fs[0].file,v=parseFloat(val(R,'v')||'1.5'),k=outKind(R,f),e=ENC[k],flt=(val(R,'n')?'loudnorm=I=-16:TP=-1.5:LRA=11,':'')+'volume='+r6(v)+',alimiter=limit=0.95';
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af',flt].concat(enc(k))},'out.'+e.e,e.m,P,'Changing volume');
return[{blob:bl,name:base(f)+'-volume.'+e.e,note:'Loud parts are kept below clipping.'}]}});

/* 8. fade */
A('audio/fade',{btn:'Add fade',
options:function(){return '<label>Fade in (seconds)<input name="i" type="number" value="3" min="0" max="60" step="0.5"></label><label>Fade out (seconds)<input name="u" type="number" value="3" min="0" max="60" step="0.5"></label>'+outSel()},
run:async function(fs,R,D,P){var f=fs[0].file,fi=Math.max(0,parseFloat(val(R,'i'))||0),fo=Math.max(0,parseFloat(val(R,'u'))||0),dur=fs[0].meta&&fs[0].meta.dur;
if(!fi&&!fo)throw new Error('Enter a fade in or a fade out time.');
var k=outKind(R,f),e=ENC[k],flt=[];if(fi)flt.push('afade=t=in:st=0:d='+r6(fi));
if(fo){if(dur&&dur>fo)flt.push('afade=t=out:st='+r6(dur-fo)+':d='+r6(fo));else{/* length unknown: reverse, fade in, reverse back */if(f.size>60*1048576)throw new Error('Could not read the length of this file. Please try a smaller file or another format.');flt.push('areverse','afade=t=in:st=0:d='+r6(fo),'areverse')}}
var bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af',flt.join(',')].concat(enc(k))},'out.'+e.e,e.m,P,'Adding fade');
return[{blob:bl,name:base(f)+'-fade.'+e.e}]}});

/* 9. ringtone */
A('audio/ringtone',{btn:'Make ringtone',
options:function(){return '<label>Start (mm:ss or seconds)<input name="a" value="0"></label><label>Length<select name="d"><option value="15">15 seconds</option><option value="20">20 seconds</option><option value="30" selected>30 seconds</option><option value="40">40 seconds</option></select></label><label>Phone<select name="p"><option value="a">Android (MP3)</option><option value="i">iPhone (M4R)</option></select></label><label>Fade at the end<select name="f"><option value="1">Yes</option><option value="">No</option></select></label>'},
fill:function(R,m){},
run:async function(fs,R,D,P){var f=fs[0].file,a=IT.secs(val(R,'a')),d=parseInt(val(R,'d'),10)||30,ip=val(R,'p')==='i',fd=val(R,'f')?'afade=t=out:st='+Math.max(0,d-2)+':d=2':'';
var args=function(n){return['-ss',String(a),'-i',n[0],'-t',String(d),'-vn'].concat(fd?['-af',fd]:[],ip?['-c:a','aac','-b:a','192k','-f','ipod']:enc('mp3'))};
var out=ip?'out.m4r':'out.mp3',bl=await ffrun([f],args,out,ip?'audio/mp4':'audio/mpeg',P,'Making ringtone');
return[{blob:bl,name:base(f)+'-ringtone.'+(ip?'m4r':'mp3'),note:ip?'Add this M4R file to your iPhone with iTunes or Finder.':'On Android: Settings, Sound, Phone ringtone, then choose this file.'}]}});

/* 10. reverse */
A('audio/reverse',{btn:'Reverse audio',
options:function(){return outSel()+'<div class="ffs" style="width:100%">Plays the audio backwards. Works best with files up to a few minutes.</div>'},
run:async function(fs,R,D,P){var f=fs[0].file;if(f.size>60*1048576)throw new Error('Reversing needs a lot of memory. Please use a file under 60 MB.');
var k=outKind(R,f),e=ENC[k],bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-af','areverse'].concat(enc(k))},'out.'+e.e,e.m,P,'Reversing');
return[{blob:bl,name:base(f)+'-reversed.'+e.e}]}});

/* 11. stereo to mono */
A('audio/mono',{btn:'Convert to mono',
options:function(){return outSel()+'<div class="ffs" style="width:100%">Mixes the left and right sides into one channel, so the file is smaller.</div>'},
run:async function(fs,R,D,P){var f=fs[0].file,k=outKind(R,f),e=ENC[k],bl=await ffrun([f],function(n){return['-i',n[0],'-vn','-ac','1'].concat(enc(k))},'out.'+e.e,e.m,P,'Converting');
return[{blob:bl,name:base(f)+'-mono.'+e.e,note:'Size: '+mb(f.size)+' to '+mb(bl.size)}]}});

/* 12. audio to video (one audio file and one photo) */
var IMGX=['jpg','jpeg','png','webp','bmp','gif'];
function isImg(f){return /^image\//.test(f.type||'')||IMGX.indexOf(ext(f))>-1}
A('audio/to-video',{multi:true,accept:AUD+','+IMG,pick:'Select one audio file and one photo',btn:'Make video',
info:function(f){return isImg(f)?Promise.resolve({text:'Photo',meta:{}}):ainfo(f)},
options:function(){return '<label>Video shape<select name="z"><option value="k">Keep the photo shape</option><option value="w">16:9 (YouTube)</option><option value="t">9:16 (Reels, WhatsApp status)</option><option value="s">1:1 square</option></select></label>'},
run:async function(fs,R,D,P){var files=fs.map(function(x){return x.file}),im=files.filter(isImg),au=files.filter(function(x){return!isImg(x)});
if(im.length!==1||au.length!==1)throw new Error('Please select exactly one audio file and one photo.');
var z=val(R,'z')||'k',vf={k:"scale=w='trunc(min(1280,iw)/2)*2':h=-2",w:'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black',t:'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=black',s:'scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2:color=black'}[z];
var ord=[im[0],au[0]],bl=await ffrun(ord,function(n){return['-loop','1','-framerate','2','-i',n[0],'-i',n[1],'-vf',vf,'-c:v','libx264','-tune','stillimage','-preset','ultrafast','-pix_fmt','yuv420p','-r','10','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart']},'out.mp4','video/mp4',P,'Making video');
return[{blob:bl,name:base(au[0])+'.mp4'}]}});
})();
