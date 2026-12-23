var e=[`auto`,`en`,`vi`],t=[`line`,`words`],n=1e6,r=[{id:`tiny`,name:`Whisper tiny`,repo:`onnx-community/whisper-tiny_timestamped`,dtypes:{wasm:{encoder_model:`q8`,decoder_model_merged:`q8`},webgpu:{encoder_model:`fp32`,decoder_model_merged:`q4`}},bytes:{wasm:41*n,webgpu:120*n}},{id:`base`,name:`Whisper base`,repo:`onnx-community/whisper-base_timestamped`,dtypes:{wasm:{encoder_model:`q8`,decoder_model_merged:`q8`},webgpu:{encoder_model:`fp32`,decoder_model_merged:`q4`}},bytes:{wasm:77*n,webgpu:206*n}},{id:`small`,name:`Whisper small`,repo:`onnx-community/whisper-small_timestamped`,dtypes:{wasm:{encoder_model:`q8`,decoder_model_merged:`q8`},webgpu:{encoder_model:`fp16`,decoder_model_merged:`q4`}},bytes:{wasm:249*n,webgpu:410*n}},{id:`turbo`,name:`Whisper large-v3-turbo`,repo:`onnx-community/whisper-large-v3-turbo_timestamped`,dtypes:{wasm:{encoder_model:`q4`,decoder_model_merged:`q4`},webgpu:{encoder_model:`q4f16`,decoder_model_merged:`q4f16`}},bytes:{wasm:759*n,webgpu:564*n}}],i={repo:`onnx-community/silero-vad`,bytes:2.2*n};function a(e,t){return e===`tiny`||e===`base`?`wasm`:t.webgpu&&t.f16?`webgpu`:`wasm`}function o(e,t=`auto`){return e.mobile?`base`:e.webgpu&&e.f16?t===`en`?`small`:`turbo`:t===`en`?`base`:`small`}var s=e=>e>=1e9?`${(e/1e9).toFixed(1)} GB`:`${Math.round(e/n)} MB`,c=/[.!?…。？！]["'”’)]*$/u,l=/[,;:，、]["'”’)]*$/u;function u(e,{maxChars:t=32,maxGap:n=.7,maxSeconds:r=5}={}){let i=[],a=[],o=0,s=()=>{a.length&&i.push({words:a}),a=[],o=0};for(let i of e){let e=a.at(-1);if(e){let u=o+1+i.text.length;(c.test(e.text)||i.start-e.end>n||u>t||i.end-a[0].start>r||l.test(e.text)&&o>=t/2)&&(u>t&&!c.test(e.text)&&!l.test(e.text)&&a.length>=3&&e.text.length<=3&&e.text.length+1+i.text.length<=t?(a.pop(),o-=e.text.length+1,s(),a=[e],o=e.text.length):s())}o+=+!!a.length+i.text.length,a.push({...i})}s();for(let e=1;e<i.length;e++){let t=i[e-1].words,r=i[e].words,a=t.at(-1);r.length!==1||t.length<3||c.test(a.text)||l.test(a.text)||r[0].start-a.end>n||(i[e]={words:[t.pop(),...r]})}return i}var d=e=>e.words.map(e=>e.text).join(` `),f=e=>e.words[0]?.start??0,p=e=>e.words.at(-1)?.end??0;function m(e,t){if(t<0||t>=e.length-1)return e.slice();let n=e.slice();return n.splice(t,2,{words:[...e[t].words,...e[t+1].words]}),n}function h(e,t,n){let r=e[t];if(!r||n<=0||n>=r.words.length)return e.slice();let i=e.slice();return i.splice(t,1,{words:r.words.slice(0,n)},{words:r.words.slice(n)}),i}function g(e,t,n,r){let i=e[t],a=i?.words[n];if(!a)return e.slice();let o=Math.max(0,r.start??a.start),s=Math.max(o,r.end??a.end),c=(r.text??a.text).trim().split(/\s+/).filter(Boolean),l=c.reduce((e,t)=>e+t.length,0),u=o,d=c.map(e=>{let t=(s-o)*e.length/l,n={text:e,start:u,end:u+t};return u+=t,n});d.length&&(d[d.length-1].end=s);let f=[...i.words.slice(0,n),...d,...i.words.slice(n+1)],p=e.slice();return f.length?p[t]={words:f}:p.splice(t,1),p}var _=e=>e.toFixed(2);function v(e){let t=/^\s*(?:(\d+):)?(\d+(?:[.,]\d*)?)\s*$/.exec(e);return t?(t[1]?Number(t[1])*60:0)+Number(t[2].replace(`,`,`.`)):null}function y(e,t){return Math.round(Math.min(t/1080*64,e/1080*72))}function b(e,t){let n=y(e,t);return Math.max(14,Math.min(42,Math.floor(e*.84/(n*.56))))}function x(e,t){let n=Math.round,r=t.fps,i=e.filter(e=>e.words.length),a=i.length?f(i[0]):0,o=Math.max(0,Math.min(t.durationInFrames-1,t.at+n(a*r))),s=i.length?t.at+Math.ceil((p(i[i.length-1])+.2)*r):o+1,c=Math.max(1,Math.min(t.durationInFrames-o,s-o)),l=e=>Math.max(0,t.at+n(e*r)-o),u=i.map((e,t)=>{let n=i[t+1],r=l(f(e)),a=l(p(e)+.2);return`  { from: ${r}, to: ${Math.max(r+1,Math.min(a,n?l(f(n)):c))}, words: [${e.words.map(e=>`[${JSON.stringify(e.text)}, ${l(e.start)}, ${Math.max(l(e.start)+1,l(e.end))}]`).join(`, `)}] },`}),d=y(t.width,t.height),m=n(d*1.25),h=n(t.height*.78-m/2),g=JSON.stringify(t.name),_=`// ${t.name} (from the studio's captions): each line shows from its frame to its \`to\`; each word is
// [text, from, to], in frames of this sequence. Edit the words or the times here.
const lines = [
${u.join(`
`)}
];
const now = (local) => lines.find((l) => local >= l.from && local < l.to);`,v=n(d*.4),b=n(d*.16),x=`const band = s.node({ name: ${JSON.stringify(t.style===`words`?t.name:`${t.name} band`)}, y: ${h-b}, h: ${m+2*b}, color: "#000000b3", allowOverlap: true, hidden: true });`,S;if(t.style===`line`){let e=n(t.width*.06);S=`${_}
const style = { fontSize: ${d}, fontWeight: 800 };
const widths = lines.map((l) => Math.ceil(s.measure(l.words.map((w) => w[0]).join(" "), style).width));
${x}
const text = s.node({ name: ${g}, x: ${e}, y: ${h}, w: ${t.width-2*e}, text: lines[0]?.words.map((w) => w[0]).join(" ") ?? "", fontSize: ${d}, lineHeight: ${m}, fontWeight: 800, textAlign: "center", color: "#ffffff", hidden: true });
return (local) => {
  const i = lines.indexOf(now(local));
  text.hidden = band.hidden = i < 0;
  if (i < 0) return;
  text.text = lines[i].words.map((w) => w[0]).join(" ");
  band.x = Math.round((${t.width} - widths[i]) / 2) - ${v};
  band.w = widths[i] + ${2*v};
};`}else{let e=n(d*.12);S=`${_}
// Each line's words measured once, and placed side by side in the middle of the picture.
const style = { fontSize: ${d}, fontWeight: 800 };
const gap = ${n(d*.28)};
const places = lines.map((l) => {
  const widths = l.words.map((w) => Math.ceil(s.measure(w[0], style).width));
  let x = (${t.width} - widths.reduce((a, b) => a + b, 0) - gap * (widths.length - 1)) / 2;
  return widths.map((w) => {
    const at = x;
    x += w + gap;
    return { x: Math.round(at), w };
  });
});
const most = Math.max(1, ...lines.map((l) => l.words.length));
// The band and the box behind the word being said are made before the words, so they are drawn under them.
${x}
const mark = s.node({ name: ${JSON.stringify(`${t.name} mark`)}, y: ${h-e}, h: ${m+2*e}, color: "#ffd23f", allowOverlap: true, hidden: true });
const words = Array.from({ length: most }, (_, i) => s.node({ name: \`${t.name.replace(/[`$\\]/g,``)} \${i + 1}\`, y: ${h}, text: "", fontSize: ${d}, lineHeight: ${m}, fontWeight: 800, color: "#ffffff", hidden: true }));
return (local) => {
  const i = lines.indexOf(now(local));
  const line = lines[i];
  // The word being said: the last one started.
  const said = line ? line.words.findLastIndex((w) => local >= w[1]) : -1;
  band.hidden = !line;
  if (line) {
    const first = places[i][0];
    const last = places[i][line.words.length - 1];
    band.x = first.x - ${v};
    band.w = last.x + last.w - first.x + ${2*v};
  }
  words.forEach((node, k) => {
    const w = line?.words[k];
    node.hidden = !w;
    if (!w) return;
    const place = places[i][k];
    node.text = w[0];
    node.x = place.x;
    node.w = place.w + 4;
    node.color = k === said ? "#111111" : "#ffffff";
    node.alpha = k <= said ? 1 : 0.6;
  });
  mark.hidden = said < 0;
  if (said >= 0) {
    const place = places[i][said];
    mark.x = place.x - ${e};
    mark.w = place.w + ${2*e};
  }
};`}let C=S.split(`
`).map(e=>e&&`  ${e}`).join(`
`);return{code:`// ${t.name}\n$stage.sequence({ from: ${o}, durationInFrames: ${c} }, (s) => {\n${C}\n});`,imports:[],name:t.name,from:o,durationInFrames:c}}export{h as _,a,o as c,f as d,d as f,s as g,_ as h,i,g as l,v as m,r as n,b as o,m as p,t as r,x as s,e as t,u};