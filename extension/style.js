globalThis.atlasStyle = `
:host {all:initial!important;color-scheme:dark!important}
*,*::before,*::after {box-sizing:border-box;letter-spacing:normal}
dialog {
  --paper:#f6f2ef;--soft:#bdb8b9;--rose:#ff96a6;--wine:#690229;--coral:#ff605e;
  --block:#282728;--inset:#1b1a1b;--radius:17px;
  display:block; width:min(866px,calc(100vw - 32px));max-width:none;max-height:calc(100dvh - 30px);
  overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#575153 transparent;
  color:var(--paper);background:#191819;border:1px solid #ffffff20;border-radius:29px;
  padding:0 21px;margin:auto;box-shadow:0 22px 75px #0008;
  font:14px/1.4 "Helvetica Neue",Arial,sans-serif;text-align:left;direction:ltr;
  font-variant-numeric:tabular-nums;isolation:isolate;
}
dialog:not([open]),[hidden]{display:none!important}
dialog::backdrop{background:#080609bb;backdrop-filter:blur(12px) saturate(.7)}
h2,h3,p {margin:0;font-weight:500}
button,input,select {appearance:none;font:inherit;font-weight:500;letter-spacing:-.025em;outline:0;border:none;
  margin:0;padding:0;color:inherit;border-radius:0;background:transparent;min-width:0}
button,select {cursor:pointer}
button {display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap;
  transition:background-color .15s,color .15s,box-shadow .15s}
button:disabled{opacity:.55;cursor:default}
button:active:not(:disabled){transform:scale(.98)}
dialog:focus{outline:0}
:focus-visible{outline:2px solid #ffafbd;outline-offset:2px}
svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.65;
  stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;display:block}
button span {letter-spacing:inherit}
.row,header,footer,.source,.meta,.actions,.controls,.presets,.transport,.format,#note {display:flex;align-items:center}
.fill{flex:1;min-width:0}
.ellipsis,.item h3{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
header{height:74px;gap:6px}
.brand {display:flex;align-items:center;gap:7px;letter-spacing:-1.25px;font-weight:600;font-size:25px}
.brand .logo{width:65px;height:auto;stroke:none}
.nav,.plain,.circle,.secondary{color:var(--soft);border-radius:30px;height:36px;padding:0 12px}
.nav:hover,.plain:hover,.circle:hover,.secondary:hover,#sources:hover{background:#ffffff10;color:var(--paper)}
.nav.on,.secondary.on{color:#ffabb7;background:#ff97ae15}
.nav svg {width:17px;height:17px}
.circle,.secondary{padding:0;width:36px;flex-shrink:0;border:1px solid #ffffff32;color:#efe9e8}
#close{margin-left:8px}
#back{margin-right:5px}
#editor{display:grid;grid-template-columns:minmax(0,1.64fr) minmax(270px,1fr);gap:14px}
.media,.options {display:flex;flex-direction:column;min-width:0}
.media{gap:12px}
.preview{position:relative;isolation:isolate;display:grid;place-items:center;overflow:hidden;
  background:#0e0c0d;aspect-ratio:16/9;border-radius:var(--radius);width:100%;flex:auto;min-height:0}
.preview::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;box-shadow:inset 0 0 0 1px #ffffff0d;
  background:linear-gradient(0deg,#000b,transparent 28%,transparent 78%,#0004)}
.preview>img,.preview>#frame,.art{width:100%;height:100%;position:absolute;inset:0;object-fit:contain;z-index:-2}
.art{background:var(--wine)}
.art svg{width:100%;height:100%;stroke:none;fill:none}
#type{position:absolute;top:15px;left:15px;display:flex;gap:6px;align-items:center;
  font-size:12px;background:#131013ad;border:1px solid #ffffff28;backdrop-filter:blur(8px);
  padding:5px 9px;line-height:1.25;border-radius:99px}
#type svg{width:15px;height:15px}
#play{width:54px;height:54px;background:#18151960;backdrop-filter:blur(8px);color:#fff;
  border-radius:50%;border:1px solid #ffffffe0}
#play svg{fill:currentColor;stroke-width:1.4;width:22px;height:22px}
#play:hover{background:var(--paper);color:var(--inset)}
#play.playing{opacity:.18}
.preview:hover #play,#play:focus-visible{opacity:1}
.transport{position:absolute;bottom:15px;left:17px;right:17px;gap:10px;
  font-size:12px;line-height:1;font-weight:500;text-shadow:0 1px 5px black}
#seek{flex:1;min-width:0;height:18px;cursor:pointer;background:linear-gradient(to right,#fff var(--seek,0%),#fff6 var(--seek,0%)) center/100% 3px no-repeat}
#seek::-webkit-slider-thumb{appearance:none;background:white;width:9px;height:9px;border-radius:50%}
#seek::-moz-range-thumb{background:white;width:9px;height:9px;border:0;border-radius:50%}
.source{order:2;gap:8px;padding:0 5px;min-height:64px}
#title {font-size:clamp(19px,2.4vw,24px);letter-spacing:-.044em;line-height:1.13;
  overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere}
.meta{margin-top:6px;color:var(--soft);gap:8px;font-size:13px}
#host{display:flex;align-items:center;gap:6px;min-width:0}
#host svg{height:14px;width:14px}
#sources{color:var(--paper);font-size:13px;gap:4px;height:26px;padding:0 7px;border-radius:8px;background:#ffffff0b}
#sources svg{width:13px;height:13px}
.secondary.on svg {fill:currentColor}
.options{gap:10px}
.controls{background:#292829;border-radius:99px;padding:4px;gap:4px;min-height:46px}
.controls button {transition:none;flex:1;gap:7px;border-radius:99px;height:38px;color:#c2bdbd}
.controls button:hover{background:#ffffff10}
.controls button[aria-pressed=true]{background:var(--paper);color:#211e20;box-shadow:0 2px 4px #0002}
.controls button svg{width:17px;height:17px}
.duration-card {background:#650029;color:#ffe9eb;border-radius:var(--radius);position:relative;
  overflow:hidden;flex:1;min-height:151px;padding:18px 19px 16px;isolation:isolate;
  display:flex;flex-direction:column;align-items:flex-start;justify-content:center}
.duration-card::after{content:"";background:radial-gradient(circle,#ffbbc52e .5px,transparent .85px) 0 0/3px 3px;
  mask-image:linear-gradient(108deg,transparent 23%,#000 96%);position:absolute;inset:0;z-index:-2}
.dial {position:absolute;width:51%;height:auto;right:-9%;top:-13%;color:#ff786e;z-index:-1;
  transform:rotate(-18deg);stroke-width:1.45;stroke-linecap:butt}
.rail{stroke:#ffaeaa52;stroke-width:1.3}
.arc{stroke-width:4;stroke:#ff786e}
.needle{stroke-width:2.7;stroke-linecap:round;transform-origin:80px 80px}
.duration-card label,.fields label,.format>span{font-size:13px;letter-spacing:-.02em;font-weight:500;color:var(--soft)}
#duration-label{color:#ffceda}
#duration{width:100%;font-size:clamp(38px,5.4vw,50px);line-height:1.05;font-weight:500;
  letter-spacing:-.062em;position:relative;margin:4px 0 auto -2px;border-radius:5px;cursor:text}
#duration[readonly]{cursor:default}
#duration:not([readonly]):hover{text-decoration:underline 1px #ffffff80;text-underline-offset:6px}
#duration.long{font-size:36px}
#duration.longer{font-size:29px}
.presets,#quick{margin-top:15px;gap:5px;width:100%}
.presets button,#quick{font-size:12px;line-height:1;height:30px;color:#ffe1e6;
  padding:0 12px;background:#ffffff10;border-radius:30px;border:1px solid #ffa6b445}
.presets button:last-child{margin-left:auto;padding:0 10px}
.presets button:hover,#quick:hover,.presets [aria-pressed=true]{background:#ffe4e7;color:#650029}
#quick{width:auto;gap:5px}
#quick svg{height:14px;width:14px}
.fields{display:grid;grid-template-columns:1fr 1fr;gap:6px;position:relative}
.fields label,.format{background:var(--block);border-radius:15px;padding:12px 16px;
  display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0}
.fields label:focus-within,.format:focus-within{box-shadow:inset 0 0 0 1px var(--rose)}
.fields input{display:block;color:var(--paper);width:100%;font-size:20px;letter-spacing:-.04em;line-height:1.15;outline:none}
.fields input.long{font-size:16px}
.fields label:last-child{padding-left:22px}
.between {position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  width:26px;height:26px;display:grid;place-items:center;border-radius:50%;background:#191819;color:#dccece}
.between svg{width:16px}
.format {position:relative;min-height:51px;flex-direction:row;align-items:center;gap:7px}
.format select {position:absolute;inset:0;flex:1;text-align:right;text-align-last:right;color:var(--paper);
  padding:0 38px 0 59px;font-size:15px;outline:none;width:100%;height:100%;border-radius:15px}
.format option,#mode option{background:#292729;color:white}
.format svg{width:16px;margin-left:auto;pointer-events:none}
.format:hover,.fields label:hover{background:#302e2f}
.primary{background:var(--rose);color:#3c0a18;padding:0 16px;height:44px;border-radius:13px;font-weight:600}
.primary:hover{background:#ffb2bd}
#download {transition:none;justify-content:space-between;min-height:59px;height:auto;padding:0 15px 0 20px;font-size:20px;
  letter-spacing:-.045em;border-radius:var(--radius);font-weight:500}
#download i{display:grid;place-items:center;border:1.4px solid currentColor;border-radius:50%;width:32px;height:32px}
#download i svg{height:20px;width:20px;transition:transform .16s}
#download:hover i svg{transform:translateY(2px)}
#range {padding:2px 8px 0;order:1}
.timeline{--a:0%;--b:100%;height:53px;position:relative;cursor:crosshair;isolation:isolate}
.track,.ticks,.selected{position:absolute;border-radius:7px}
.track{inset:3px 0;overflow:hidden;background:#322b30}
.ticks{inset:0;background:repeating-linear-gradient(90deg,#f9ded76b 0 1px,transparent 1px 7px) center/100% 35% no-repeat,
  repeating-linear-gradient(90deg,#f9ded76b 0 1px,transparent 1px 35px) center/100% 61% no-repeat}
#strip {width:100%;height:100%;display:block}
#strip:not([hidden])+.ticks{display:none}
.track::after{position:absolute;inset:0;content:"";background:linear-gradient(90deg,#0e0b0ebf var(--a),transparent var(--a), transparent var(--b),#0e0b0ebf var(--b))}
.selected{inset:1px calc(100% - var(--b)) 1px var(--a);border-radius:1px;box-shadow:inset 0 2px var(--rose),inset 0 -2px var(--rose);background:#ff71951e}
#playhead{position:absolute;width:2px;height:calc(100% + 4px);top:-2px;background:#fff;
  box-shadow:0 0 4px #0009;pointer-events:none;left:var(--at,0%)}
#playhead::before{content:"";position:absolute;top:-1px;left:-3px;width:8px;height:8px;background:#fff;clip-path:polygon(0 0,100% 0,100% 55%,50% 100%,0 55%)}
.timeline input{pointer-events:none;position:absolute;height:100%;width:calc(100% + 16px);inset:0 auto auto -8px;outline-offset:3px}
.timeline input::-webkit-slider-thumb{appearance:none;width:16px;height:53px;cursor:ew-resize;pointer-events:auto;border-radius:6px;
  background:linear-gradient(#611f33,#611f33) center/2px 17px no-repeat,var(--rose)}
.timeline input::-moz-range-thumb{width:16px;height:53px;cursor:ew-resize;pointer-events:auto;border-radius:6px;
  background:linear-gradient(#611f33,#611f33) center/2px 17px no-repeat,var(--rose);border:0}
#scale{margin:6px -6px 0;display:flex;justify-content:space-between;color:#b3abae;font-size:11px}
footer{margin-top:17px;height:51px;border-top:1px solid #ffffff14;gap:6px}
#about{color:#b3aaae;font-size:12px;gap:7px;padding:6px 2px}
#about svg{width:77px;height:auto;stroke:none;opacity:.84}
#about:hover svg{opacity:1}
#paste{padding:0 2px;height:30px;font-size:13px;color:#e2dcdc}
#paste:hover{background:none;color:#ff9cab}
#paste svg{width:16px;height:16px;border:1px solid currentColor;border-radius:50%;padding:2px;stroke-width:2}
.dest-pill{max-width:290px;padding:0 9px;height:28px;font-size:12px;color:#c9c1c4;background:#ffffff0a;border:1px solid #ffffff16;border-radius:99px;gap:6px;min-width:0}
.dest-pill:hover,.dest-pill[aria-expanded=true]{color:var(--paper);background:#ffffff14;border-color:#ff96a655}
.dest-pill svg{width:14px;height:14px;color:var(--rose)}
#dest-panel{margin-top:12px;padding:12px 14px;border-radius:15px;background:#232123;border:1px solid #ffffff1a;display:flex;flex-direction:column;gap:10px}
.dest-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dest-title{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:500;color:var(--paper);margin-right:auto}
.dest-title svg{width:15px;height:15px;color:var(--rose)}
.dest-modes{display:inline-flex;background:#191819;border-radius:99px;padding:3px;gap:3px}
.dest-modes button{height:26px;padding:0 10px;border-radius:99px;font-size:12px;color:#c2bdbd}
.dest-modes button[aria-pressed=true]{background:var(--paper);color:#211e20}
.dest-util{height:28px;padding:0 10px;border-radius:99px;font-size:12px;background:#302e2f;color:var(--paper)}
.dest-util:hover{background:#464143}
#dest-form{display:flex;align-items:center;gap:6px}
#dest-input{flex:1;height:36px;padding:0 12px;border-radius:10px;background:#191819;border:1px solid #ffffff1a;color:var(--paper);font-size:13px}
#dest-input:focus{border-color:var(--rose)}
#dest-browse{height:36px;padding:0 12px;border-radius:10px;background:#302e2f;color:var(--paper);font-size:13px}
#dest-browse:hover{background:#464143}
#dest-form .primary{height:36px;padding:0 14px;border-radius:10px;font-size:13px}
#dest-hint{font-size:12px;color:var(--soft);line-height:1.35}
#note,#notice{padding:12px 15px;border-radius:12px;background:#372327;color:#ffc3ca;font-size:13px;overflow-wrap:anywhere}
#note{grid-column:1/-1;gap:10px}
#notice{margin-top:10px}
#notice:not(.error){background:#272427;color:#efe9e8;border:1px solid #ffffff16}
#note button{padding:6px 9px;border:1px solid currentColor;border-radius:20px}
#list{min-height:290px;padding-top:3px}
#list h2{font-size:35px;letter-spacing:-.06em;margin:5px 0 16px}
.item{display:flex;align-items:center;gap:13px;padding:14px 1px;border-bottom:1px solid #ffffff15}
.item:last-child{border-bottom:none}
.item h3{font-size:16px;margin-bottom:3px;letter-spacing:-.03em}
.item .sub{font-size:12px;color:var(--soft);overflow-wrap:anywhere}
.item .sub.error{color:#ffb3bc}
.item .badge{height:40px;width:40px;border-radius:50%;display:grid;place-items:center;border:1px solid #ffffff35;color:#f9dfdf}
.item .badge.complete{color:#ffb7c4;border:1px solid #ff94a680}
.item .badge.failed,.item .badge.interrupted{color:#ff8e96;border:1px solid #ff605e70;background:#ff605e14}
.item .badge.canceled{color:#b3abae;border:1px solid #ffffff20}
.actions{gap:6px}
.item button{padding:0 13px;background:#302e2f;height:34px;border-radius:22px;font-size:13px}
.item button:hover{background:#4b4346}
.item button.pick{color:#ffe5eb;background:#64233a}
#add{display:flex;align-items:center;gap:8px;margin-bottom:8px}
#add input,#add select{background:#292729;border:1px solid #ffffff10;border-radius:12px;padding:0 14px;height:44px}
#add select{appearance:auto}
#link{flex:1}
.empty{display:grid;justify-items:center;text-align:center;gap:10px;padding:26px 12px 36px;color:var(--soft)}
.empty svg{width:58px;height:58px;padding:15px;border-radius:50%;background:var(--wine);color:#ffc3ca}
.empty h3{color:var(--paper);font-size:23px;letter-spacing:-.04em}
progress{display:block;width:100%;height:5px;accent-color:var(--rose);margin-top:6px}
@media(min-width:761px) and (max-height:620px){header{height:57px}footer{height:39px;margin-top:12px}
  .duration-card{min-height:122px;padding:11px 16px}.options{gap:7px}.media{gap:8px}.presets,#quick{margin-top:8px}
  #download{min-height:52px}.preview{aspect-ratio:1.93}.source{min-height:54px}}
@media(max-width:760px){
  dialog{width:min(586px,calc(100vw - 24px));padding:0 16px;border-radius:23px}
  header{height:62px}.brand{font-size:22px}.brand .logo{width:58px}
  #editor{grid-template-columns:1fr;gap:13px}.media{gap:10px}.source{min-height:50px;padding:0 2px}
  .preview{max-height:32dvh;flex:auto}.options{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .controls{grid-column:1/-1;min-height:40px}.controls button{height:33px}
  .duration-card{grid-column:1;grid-row:2/4;min-height:131px;padding:13px 15px}
  .fields{grid-row:2;grid-column:2;gap:4px}
  .fields label{padding:9px 11px}.fields label:last-child{padding-left:16px}.fields input{font-size:16px}
  .fields input.long{font-size:13px}
  .clipping .duration-card{padding:12px}
  .clipping .presets button{padding:0 8px}
  .clipping .presets button:last-child{padding:0 6px}
  .clipping .dial{width:46%}
  .presets{margin-top:8px;gap:4px}.presets button{padding:0 9px;height:28px}
  #duration{font-size:40px}#duration.long{font-size:32px}#duration.longer{font-size:26px}
  .format{min-height:48px}.format select{font-size:14px}
  #download{min-height:52px;font-size:18px}
  .options.clipping #download{grid-column:1/-1}
  .options.simple{display:flex}
  footer{height:43px;margin-top:12px}
  .timeline,.timeline input::-webkit-slider-thumb{height:46px}
}
@media(max-width:550px){
  dialog{padding:0 12px;width:calc(100vw - 16px);max-height:calc(100dvh - 16px);border-radius:19px}
  header{height:54px;gap:5px}.brand{font-size:21px;gap:7px}.brand .logo{width:51px}
  .nav span{display:none}.nav,.circle,.secondary{width:32px;height:32px;padding:0}#close{margin-left:3px}
  .preview{max-height:29dvh;border-radius:13px}.transport{bottom:9px;left:11px;right:11px}#type{top:9px;left:9px}
  #play{width:42px;height:42px}#editor{gap:10px}.source{gap:5px}
  #title{font-size:18px}.meta{margin-top:4px;font-size:12px;gap:4px}
  #sources{font-size:12px;height:22px}.options{display:flex;gap:7px}
  .duration-card{min-height:85px;padding:12px 14px}
  .dial{width:39%;top:-38%;right:-3%}.clipping .dial{top:-20%}
  .duration-card label{font-size:12px}#duration{font-size:34px;width:71%;margin-top:2px}
  .presets{width:auto;gap:5px}.presets button:last-child{margin-left:2px}
  .fields label,.fields label:last-child{padding:8px 14px}.fields input{font-size:18px}
  .fields input.long{font-size:16px}
  #quick{display:none}.format{min-height:43px}.format select{font-size:15px}
  footer{height:39px;margin-top:9px}.dest-pill{max-width:130px;padding:0 7px;height:26px;font-size:11px}#dest-form{flex-wrap:wrap}#dest-input{min-width:100%}.item{gap:6px}.item h3{font-size:14px}.item .badge{display:none}
  .item button{padding:0 9px;font-size:12px}.actions{flex-wrap:wrap;justify-content:flex-end;max-width:44%}
  #add{gap:4px}#add input,#add select,#add button{padding:0 8px;font-size:13px;max-width:100%}
  #list h2{font-size:28px}.between{width:22px;height:22px}
  .options.clipping{display:grid;grid-template-columns:1fr 1.15fr}
  .clipping .duration-card,.clipping .fields,.options.clipping #download{grid-column:1/-1;grid-row:auto}
  .clipping .format{grid-column:1;grid-row:4}.clipping .format>span{display:none}.clipping .format select{padding-left:10px;text-align:left;text-align-last:left}
  .options.clipping:not(:has(.format[hidden])) #download{grid-column:2;grid-row:4;font-size:16px;min-height:47px;padding:0 10px 0 12px}
  #download i{width:26px;height:26px}
  .timeline,.timeline input::-webkit-slider-thumb{height:36px}
  .timeline input::-moz-range-thumb{height:36px}
  #range{padding-top:0}.media{gap:7px}.fields label{gap:2px}
  .clipping .duration-card{padding:9px 13px;min-height:78px;justify-content:center}
  .clipping #duration{width:47%;font-size:31px;margin-bottom:0}.clipping #duration.long{font-size:24px}
  .clipping .dial{width:35%;top:-25%;right:15%;opacity:.43}
  .clipping .presets{position:absolute;right:9px;margin:0;max-width:49%;flex-wrap:wrap;justify-content:flex-end}
  .presets button{height:25px;padding:0 9px;background:#68072d}
  .presets button:last-child{margin-left:2px}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`;
