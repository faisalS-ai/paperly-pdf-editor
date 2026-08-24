/* global pdfjsLib, PDFLib */
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#pdfCanvas'), ctx = canvas.getContext('2d'), drawCanvas = $('#drawCanvas'), dctx = drawCanvas.getContext('2d');
let pdfDoc, originalBytes, currentPage = 1, scale = 1.15, tool = 'select', elements = [], selected = null, drawing = false, start = null, points = [], deletedPages = new Set(), pageRotations = {}, undoStack = [], redoStack = [], textRunsByPage = {};
const state = { color: '#18253D', size: 18, opacity: 100 };

function toast(message){ const el=$('#toast'); el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2200); }
function captureState(){return{elements:JSON.parse(JSON.stringify(elements)),deletedPages:[...deletedPages],pageRotations:{...pageRotations}};}
function restoreState(saved){elements=saved.elements;deletedPages=new Set(saved.deletedPages);pageRotations={...saved.pageRotations};selected=null;renderThumbnails();renderPage();updateHistoryButtons();}
function recordChange(){undoStack.push(captureState());if(undoStack.length>50)undoStack.shift();redoStack=[];updateHistoryButtons();}
function updateHistoryButtons(){$('#undoBtn').disabled=!undoStack.length;$('#redoBtn').disabled=!redoStack.length;}
function undo(){if(!undoStack.length)return;redoStack.push(captureState());restoreState(undoStack.pop());toast('Last change undone.');}
function redo(){if(!redoStack.length)return;undoStack.push(captureState());restoreState(redoStack.pop());toast('Change restored.');}
function setTool(next){
  tool=next;
  document.querySelectorAll('.tool').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));
  drawCanvas.style.cursor=(tool==='select'||tool==='editText')?'default':'crosshair';
  $('#pageWrap').classList.toggle('editing-text',tool==='editText');
  $('#overlayLayer').style.pointerEvents=tool==='text'?'auto':'none';
  document.querySelectorAll('.pdf-text-hit').forEach(hit=>{hit.style.pointerEvents=tool==='editText'?'auto':'none';});
  if(tool==='editText') toast('Blue text regions are editable — click one to replace it.');
  if(tool==='text') toast('Click anywhere on the page, then start typing.');
}
function openPicker(){ $('#fileInput').click(); }
async function loadPDF(file){
  if(!file || file.type !== 'application/pdf'){ toast('Please choose a PDF file.'); return; }
  originalBytes = await file.arrayBuffer(); pdfDoc = await pdfjsLib.getDocument({data: originalBytes.slice(0)}).promise;
  currentPage=1; deletedPages.clear(); pageRotations={}; elements=[]; selected=null; undoStack=[];redoStack=[];textRunsByPage={};updateHistoryButtons(); $('#fileName').textContent=file.name; $('#filePill .dot').style.background='#4cc889'; $('#saveBtn').disabled=false;
  $('#emptyState').classList.add('hidden'); $('#editorStage').classList.remove('hidden'); renderThumbnails(); renderPage();
}
async function renderPage(){
  if(!pdfDoc) return; if(deletedPages.has(currentPage)){ currentPage=[...Array(pdfDoc.numPages)].map((_,i)=>i+1).find(p=>!deletedPages.has(p))||1; }
  const page=await pdfDoc.getPage(currentPage), viewport=page.getViewport({scale, rotation: pageRotations[currentPage] || 0});
  canvas.width=drawCanvas.width=Math.floor(viewport.width); canvas.height=drawCanvas.height=Math.floor(viewport.height); canvas.style.width=drawCanvas.style.width=`${viewport.width}px`; canvas.style.height=drawCanvas.style.height=`${viewport.height}px`;
  await page.render({canvasContext:ctx,viewport}).promise; dctx.clearRect(0,0,drawCanvas.width,drawCanvas.height); renderElements(); await renderTextTargets(page,viewport);
  $('#pageLabel').textContent=`Page ${currentPage} of ${pdfDoc.numPages-deletedPages.size}`; $('#zoomValue').textContent=`${Math.round(scale/1.15*100)}%`;
  document.querySelectorAll('.thumbnail').forEach(t=>t.classList.toggle('active',+t.dataset.page===currentPage));
}
async function renderThumbnails(){ const list=$('#thumbnailList'); list.innerHTML=''; $('#pageCount').textContent=pdfDoc.numPages-deletedPages.size;
  for(let n=1;n<=pdfDoc.numPages;n++){ if(deletedPages.has(n))continue; const page=await pdfDoc.getPage(n), vp=page.getViewport({scale:.2}), c=document.createElement('canvas'); c.width=vp.width;c.height=vp.height; await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise; const box=document.createElement('button');box.className='thumbnail';box.dataset.page=n;box.append(c,Object.assign(document.createElement('span'),{className:'thumb-number',textContent:n}));box.onclick=()=>{currentPage=n;selected=null;renderPage();};list.append(box); }
}
async function renderTextTargets(page, viewport){
  const layer=$('#overlayLayer'); const content=await page.getTextContent();
  const textItems=content.items.filter(item=>item.str.trim());
  textRunsByPage[currentPage]=[];
  if(tool==='editText' && textItems.length===0) toast('No embedded text found on this page. This looks scanned and needs OCR.');
  textItems.forEach(item=>{
    const t=pdfjsLib.Util.transform(viewport.transform,item.transform);
    const size=Math.max(8,Math.hypot(t[2],t[3]));
    const width=Math.max(12,item.width*scale);
    const top=t[5]-size;
    const pdfStyle=content.styles[item.fontName]||{};
    let embeddedFont={};try{embeddedFont=page.commonObjs.get(item.fontName)||{};}catch(_error){embeddedFont={};}
    const fontSignature=`${item.fontName||''} ${embeddedFont.name||''} ${embeddedFont.fallbackName||''} ${pdfStyle.fontFamily||''}`;
    const fontFamily=embeddedFont.loadedName?`"${embeddedFont.loadedName}"`:(pdfStyle.fontFamily||embeddedFont.fallbackName||'Arial, sans-serif');
    const fontWeight=embeddedFont.black?900:(embeddedFont.bold||/bold|black|heavy|semi.?bold|demi/i.test(fontSignature)?700:400);
    const fontStyle=embeddedFont.italic||/italic|oblique/i.test(fontSignature)?'italic':'normal';
    const backgroundColor=sampleBackgroundColor(t[4],top,width,size*1.25);
    const color=sampleTextColor(t[4],top,width,size*1.25,backgroundColor);
    const run={x:t[4],y:top,w:width,h:size*1.25,text:item.str,size,fontFamily,fontWeight,fontStyle,color,backgroundColor,fontName:embeddedFont.name||item.fontName};
    textRunsByPage[currentPage].push(run);
    const hit=document.createElement('div'); hit.className='pdf-text-hit';
    hit.style.cssText=`position:absolute;left:${t[4]}px;top:${top}px;width:${width}px;height:${size*1.25}px;pointer-events:${tool==='editText'?'auto':'none'};cursor:text;`;
    hit.title=`Edit “${item.str}”`;
    hit.onclick=ev=>{ev.stopPropagation();if(tool==='editText')startTextEditor({...run,replace:true});};
    layer.append(hit);
  });
}
function sampleTextColor(x,y,w,h,backgroundColor='#FFFFFF'){
  const sx=Math.max(0,Math.floor(x)),sy=Math.max(0,Math.floor(y)),sw=Math.max(1,Math.min(canvas.width-sx,Math.ceil(w))),sh=Math.max(1,Math.min(canvas.height-sy,Math.ceil(h)));
  if(sw<1||sh<1)return '#18253D';
  const br=parseInt(backgroundColor.slice(1,3),16),bg=parseInt(backgroundColor.slice(3,5),16),bb=parseInt(backgroundColor.slice(5,7),16);
  const pixels=ctx.getImageData(sx,sy,sw,sh).data,samples=[];
  for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<100)continue;const distance=Math.hypot(pixels[i]-br,pixels[i+1]-bg,pixels[i+2]-bb);if(distance>18)samples.push({r:pixels[i],g:pixels[i+1],b:pixels[i+2],distance});}
  if(!samples.length)return (.2126*br+.7152*bg+.0722*bb)<140?'#FFFFFF':'#18253D';
  samples.sort((a,b)=>b.distance-a.distance);const core=samples.slice(0,Math.max(1,Math.ceil(samples.length*.2)));let r=0,g=0,b=0;core.forEach(p=>{r+=p.r;g+=p.g;b+=p.b;});
  const hex=n=>Math.round(n/core.length).toString(16).padStart(2,'0');return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
}
function sampleBackgroundColor(x,y,w,h){
  const sx=Math.max(0,Math.floor(x-4)),sy=Math.max(0,Math.floor(y-4)),sw=Math.max(1,Math.min(canvas.width-sx,Math.ceil(w+8))),sh=Math.max(1,Math.min(canvas.height-sy,Math.ceil(h+8)));
  if(sw<1||sh<1)return '#FFFFFF';const pixels=ctx.getImageData(sx,sy,sw,sh).data,buckets=new Map(),ring=3;
  for(let py=0;py<sh;py++)for(let px=0;px<sw;px++){if(px>=ring&&px<sw-ring&&py>=ring&&py<sh-ring)continue;const i=(py*sw+px)*4;if(pixels[i+3]<100)continue;const qr=Math.round(pixels[i]/8)*8,qg=Math.round(pixels[i+1]/8)*8,qb=Math.round(pixels[i+2]/8)*8,key=`${qr},${qg},${qb}`;buckets.set(key,(buckets.get(key)||0)+1);}
  if(!buckets.size)return '#FFFFFF';const dominant=[...buckets.entries()].sort((a,b)=>b[1]-a[1])[0][0].split(',').map(Number);const hex=n=>Math.min(255,n).toString(16).padStart(2,'0');return `#${hex(dominant[0])}${hex(dominant[1])}${hex(dominant[2])}`.toUpperCase();
}
function startTextEditor(data){
  const layer=$('#overlayLayer'); const input=document.createElement('div'); input.contentEditable='true'; input.className='inline-editor'; input.textContent=data.text||'';
  const color=data.color||state.color,backgroundColor=data.backgroundColor||'#FFFFFF',fontFamily=data.fontFamily||'Arial, sans-serif',fontWeight=data.fontWeight||400,fontStyle=data.fontStyle||'normal';
  input.style.cssText=`position:absolute;z-index:9;left:${data.x}px;top:${data.y}px;min-width:${data.w}px;min-height:${data.h||26}px;padding:0;border:2px solid #326bff;background:${backgroundColor};color:${color};font-family:${fontFamily};font-size:${data.size||state.size}px;font-weight:${fontWeight};font-style:${fontStyle};line-height:1.2;outline:none;white-space:pre;`; layer.append(input); input.focus(); document.getSelection().selectAllChildren(input);
  let finished=false; const finish=()=>{if(finished)return;finished=true;const text=input.textContent.trim();input.remove();if(text){recordChange();if(data.replace)elements.push({type:'mask',page:currentPage,x:data.x-2,y:data.y-2,w:data.w+4,h:data.h+4,color:backgroundColor,opacity:100});const e={type:'text',page:currentPage,x:data.x,y:data.y,text,color,size:data.size||state.size,opacity:state.opacity,fontFamily,fontWeight,fontStyle,fontName:data.fontName||''};elements.push(e);updateHistoryButtons();selectElement(e);}else renderPage();}; input.onkeydown=e=>{if(e.key==='Escape'){finished=true;input.remove();renderPage();}if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finish();}}; input.onblur=finish;
}
function renderElements(){ const layer=$('#overlayLayer'); layer.innerHTML=''; elements.filter(e=>e.page===currentPage && e.type!=='draw').forEach(e=>{const el=document.createElement('div');el.className=`${e.type}-element ${selected===e?'selected':''}`;el.style.position='absolute';el.style.left=e.x+'px';el.style.top=e.y+'px';el.style.color=e.color;el.style.opacity=e.opacity/100;if(e.type==='text'){el.textContent=e.text;el.style.fontFamily=e.fontFamily||'Arial, sans-serif';el.style.fontSize=e.size+'px';el.style.fontWeight=e.fontWeight||400;el.style.fontStyle=e.fontStyle||'normal';el.style.zIndex='8';}else if(e.type==='mask'||e.type==='whiteout'){el.style.width=e.w+'px';el.style.height=e.h+'px';el.style.background=e.type==='mask'?e.color:'#fff';el.style.border='0';el.style.zIndex='7';}else{el.style.width=e.w+'px';el.style.height=e.h+'px';el.style.borderColor=e.color;} el.onmousedown=(ev)=>beginMove(ev,e);layer.append(el);});
  elements.filter(e=>e.page===currentPage&&e.type==='draw').forEach(e=>paintStroke(e.points,e.color,e.size,e.opacity));
}
function paintStroke(pts,color,size,opacity){if(pts.length<2)return;dctx.save();dctx.strokeStyle=color;dctx.globalAlpha=opacity/100;dctx.lineWidth=size;dctx.lineCap='round';dctx.lineJoin='round';dctx.beginPath();dctx.moveTo(pts[0].x,pts[0].y);pts.slice(1).forEach(p=>dctx.lineTo(p.x,p.y));dctx.stroke();dctx.restore();}
function selectElement(e){selected=e; state.color=e.color;state.size=e.size||18;state.opacity=e.opacity; $('#colorInput').value=state.color;$('#colorHex').textContent=state.color;$('#sizeInput').value=state.size;$('#sizeValue').textContent=state.size+' px';$('#opacityInput').value=state.opacity;$('#opacityValue').textContent=state.opacity+'%';$('#noSelection').classList.add('hidden');$('#stylePanel').classList.remove('hidden');renderPage();}
function beginMove(ev,e){if(tool!=='select')return;ev.preventDefault();recordChange();selectElement(e);const r=drawCanvas.getBoundingClientRect(),ox=ev.clientX-r.left-e.x,oy=ev.clientY-r.top-e.y;const move=x=>{e.x=x.clientX-r.left-ox;e.y=x.clientY-r.top-oy;renderElements();};window.addEventListener('mousemove',move);window.addEventListener('mouseup',()=>window.removeEventListener('mousemove',move),{once:true});}
function pos(ev){const r=drawCanvas.getBoundingClientRect();return{x:(ev.clientX-r.left)*(canvas.width/r.width),y:(ev.clientY-r.top)*(canvas.height/r.height)};}
$('#overlayLayer').addEventListener('mousedown',ev=>{
  if(!pdfDoc||tool!=='text'||ev.target!==$('#overlayLayer'))return;
  ev.preventDefault();ev.stopPropagation();
  const r=$('#overlayLayer').getBoundingClientRect();
  const x=(ev.clientX-r.left)*(canvas.width/r.width),y=(ev.clientY-r.top)*(canvas.height/r.height);
  startTextEditor({x,y,w:180,h:state.size*1.5,text:'',size:state.size,color:state.color,backgroundColor:'transparent'});
});
drawCanvas.addEventListener('mousedown',ev=>{if(!pdfDoc||tool==='select'||tool==='editText')return;start=pos(ev);drawing=true;points=[start];if(tool==='text'){drawing=false;startTextEditor({x:start.x,y:start.y,w:160,h:state.size*1.5,text:'',size:state.size});}});
drawCanvas.addEventListener('mousemove',ev=>{if(!drawing||tool==='text')return;const p=pos(ev);if(tool==='draw'||tool==='highlight'){points.push(p);dctx.clearRect(0,0,drawCanvas.width,drawCanvas.height);renderElements();paintStroke(points,tool==='highlight'?'#ffd94f':state.color,tool==='highlight'?state.size*1.25:state.size,tool==='highlight'?45:state.opacity);}else if(tool==='rectangle'){dctx.clearRect(0,0,drawCanvas.width,drawCanvas.height);renderElements();dctx.save();dctx.strokeStyle=state.color;dctx.lineWidth=2;dctx.strokeRect(start.x,start.y,p.x-start.x,p.y-start.y);dctx.restore();}});
window.addEventListener('mouseup',ev=>{if(!drawing||tool==='text')return;drawing=false;const p=pos(ev);if(tool==='draw'||tool==='highlight'){recordChange();const e={type:'draw',page:currentPage,points:[...points],color:tool==='highlight'?'#ffd94f':state.color,size:tool==='highlight'?state.size*1.25:state.size,opacity:tool==='highlight'?45:state.opacity};elements.push(e);updateHistoryButtons();selectElement(e);}if(tool==='rectangle'||tool==='whiteout'){recordChange();const e={type:tool==='whiteout'?'whiteout':'shape',page:currentPage,x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y),color:state.color,opacity:state.opacity,size:2};elements.push(e);updateHistoryButtons();selectElement(e);}renderPage();});
$('#fileInput').onchange=e=>loadPDF(e.target.files[0]); $('#openBtn').onclick=openPicker;$('#emptyOpenBtn').onclick=openPicker;
$('#undoBtn').onclick=undo;$('#redoBtn').onclick=redo;
document.querySelectorAll('.tool').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
$('#zoomIn').onclick=()=>{scale=Math.min(2.3,scale+.15);renderPage()};$('#zoomOut').onclick=()=>{scale=Math.max(.55,scale-.15);renderPage()};
$('#colorInput').oninput=e=>{state.color=e.target.value.toUpperCase();$('#colorHex').textContent=state.color;if(selected){selected.color=state.color;renderPage();}};$('#sizeInput').oninput=e=>{state.size=+e.target.value;$('#sizeValue').textContent=state.size+' px';if(selected){selected.size=state.size;renderPage();}};$('#opacityInput').oninput=e=>{state.opacity=+e.target.value;$('#opacityValue').textContent=state.opacity+'%';if(selected){selected.opacity=state.opacity;renderPage();}};
$('#removeElement').onclick=()=>{if(!selected)return;recordChange();elements=elements.filter(e=>e!==selected);selected=null;updateHistoryButtons();$('#stylePanel').classList.add('hidden');$('#noSelection').classList.remove('hidden');renderPage();};
$('#deleteBtn').onclick=()=>{if(!pdfDoc)return;if(pdfDoc.numPages-deletedPages.size<=1){toast('A PDF must have at least one page.');return;}recordChange();deletedPages.add(currentPage);elements=elements.filter(e=>e.page!==currentPage);updateHistoryButtons();renderThumbnails();renderPage();toast('Page removed.');};
$('#duplicateBtn').onclick=()=>toast('Duplicate page is available in the exported-document workflow.');
$('#rotateBtn').onclick=()=>{if(!pdfDoc)return;recordChange();pageRotations[currentPage]=((pageRotations[currentPage]||0)+90)%360;updateHistoryButtons();renderPage();toast('Page rotated 90°.');};
$('#saveBtn').onclick=async()=>{
  if(!originalBytes)return;
  const out=await PDFLib.PDFDocument.load(originalBytes);
  Object.entries(pageRotations).forEach(([n,angle])=>{if(!deletedPages.has(+n)){const p=out.getPage(+n-1);p.setRotation(PDFLib.degrees((p.getRotation().angle+angle)%360));}});
  [...deletedPages].sort((a,b)=>b-a).forEach(p=>out.removePage(p-1));
  const {rgb,StandardFonts}=PDFLib;
  const fonts={sans:await out.embedFont(StandardFonts.Helvetica),sansBold:await out.embedFont(StandardFonts.HelveticaBold),sansItalic:await out.embedFont(StandardFonts.HelveticaOblique),sansBoldItalic:await out.embedFont(StandardFonts.HelveticaBoldOblique),serif:await out.embedFont(StandardFonts.TimesRoman),serifBold:await out.embedFont(StandardFonts.TimesRomanBold),serifItalic:await out.embedFont(StandardFonts.TimesRomanItalic),serifBoldItalic:await out.embedFont(StandardFonts.TimesRomanBoldItalic),mono:await out.embedFont(StandardFonts.Courier),monoBold:await out.embedFont(StandardFonts.CourierBold),monoItalic:await out.embedFont(StandardFonts.CourierOblique),monoBoldItalic:await out.embedFont(StandardFonts.CourierBoldOblique)};
  const exportFont=e=>{const signature=`${e.fontFamily||''} ${e.fontName||''}`,family=/times|serif|georgia|garamond|baskerville/i.test(signature)?'serif':/courier|mono|consolas/i.test(signature)?'mono':'sans',bold=(e.fontWeight||400)>=600,italic=e.fontStyle==='italic';return fonts[family+(bold?'Bold':'')+(italic?'Italic':'')];};
  elements.forEach(e=>{
    if(deletedPages.has(e.page))return;
    const index=e.page-1-[...deletedPages].filter(p=>p<e.page).length,page=out.getPage(index),h=page.getHeight(),factor=1/scale,hex=e.color.replace('#',''),col=rgb(parseInt(hex.slice(0,2),16)/255,parseInt(hex.slice(2,4),16)/255,parseInt(hex.slice(4),16)/255);
    if(e.type==='mask'||e.type==='whiteout')page.drawRectangle({x:e.x*factor,y:h-(e.y+e.h)*factor,width:e.w*factor,height:e.h*factor,color:e.type==='mask'?col:rgb(1,1,1)});
    if(e.type==='text')page.drawText(e.text,{x:e.x*factor,y:h-(e.y+e.size)*factor,size:e.size*factor,font:exportFont(e),color:col,opacity:e.opacity/100});
    if(e.type==='shape')page.drawRectangle({x:e.x*factor,y:h-(e.y+e.h)*factor,width:e.w*factor,height:e.h*factor,borderColor:col,borderWidth:2*factor,opacity:e.opacity/100});
    if(e.type==='draw'&&e.points.length>1)for(let i=1;i<e.points.length;i++)page.drawLine({start:{x:e.points[i-1].x*factor,y:h-e.points[i-1].y*factor},end:{x:e.points[i].x*factor,y:h-e.points[i].y*factor},thickness:e.size*factor,color:col,opacity:e.opacity/100});
  });
  const bytes=await out.save(),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));a.download=($('#fileName').textContent||'edited').replace(/\.pdf$/i,'')+'-edited.pdf';a.click();URL.revokeObjectURL(a.href);toast('Your edited PDF is ready.');
};
['dragover','drop'].forEach(type=>$('#canvasArea').addEventListener(type,e=>{e.preventDefault();if(type==='drop')loadPDF(e.dataTransfer.files[0]);}));
window.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return;}if(e.target.tagName==='INPUT'||e.target.contentEditable==='true')return;const map={v:'select',e:'editText',t:'text',h:'highlight',d:'draw',s:'rectangle',w:'whiteout'};if(map[e.key.toLowerCase()])setTool(map[e.key.toLowerCase()]);});
