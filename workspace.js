/* Phase 1 workspace shell: command routing, document search, status, and desktop shortcuts. */
const workspaceCommands={
  open:{label:'Open PDF',shortcut:'Ctrl/Cmd O',run:()=>openPicker()},
  save:{label:'Save As / Download PDF',shortcut:'Ctrl/Cmd Shift S',run:()=>$('#saveBtn').click()},
  print:{label:'Print document',shortcut:'Ctrl/Cmd P',run:()=>window.print()},
  undo:{label:'Undo',shortcut:'Ctrl/Cmd Z',run:()=>undo()},redo:{label:'Redo',shortcut:'Ctrl/Cmd Shift Z',run:()=>redo()},
  fitWidth:{label:'Fit page width',shortcut:'',run:()=>fitDocument('width')},fitPage:{label:'Fit whole page',shortcut:'',run:()=>fitDocument('page')},
  rotate:{label:'Rotate current page',shortcut:'',run:()=>$('#rotateBtn').click()},search:{label:'Search document',shortcut:'Ctrl/Cmd F',run:()=>openSearch()},
  fullscreen:{label:'Toggle full screen',shortcut:'',run:()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()},
  palette:{label:'Open command palette',shortcut:'Ctrl/Cmd K',run:()=>openPalette()}
};
let documentSearchIndex=[];
async function buildSearchIndex(){
  documentSearchIndex=[];if(!pdfDoc)return;$('#statusOcr').textContent='Text: Indexing…';
  for(let pageNumber=1;pageNumber<=pdfDoc.numPages;pageNumber++){const page=await pdfDoc.getPage(pageNumber),content=await page.getTextContent(),text=content.items.map(i=>i.str).join(' ').replace(/\s+/g,' ').trim();documentSearchIndex.push({page:pageNumber,text});}
  $('#statusOcr').textContent=documentSearchIndex.some(p=>p.text)?'Text: Searchable':'OCR: Required';
}
function runSearch(){
  const query=$('#searchInput').value,results=$('#searchResults');results.innerHTML='';if(!query){results.innerHTML='<div class="search-empty">Enter text to search this document.</div>';return;}
  const caseSensitive=$('#searchCase').checked,whole=$('#searchWhole').checked,needle=caseSensitive?query:query.toLowerCase();let matches=0;
  documentSearchIndex.forEach(entry=>{const hay=caseSensitive?entry.text:entry.text.toLowerCase();let at=hay.indexOf(needle);while(at!==-1){const valid=!whole||!/[\p{L}\p{N}_]/u.test(hay[at-1]||'')&&!/[\p{L}\p{N}_]/u.test(hay[at+needle.length]||'');if(valid){matches++;const button=document.createElement('button');button.className='search-result';button.innerHTML=`<strong>PAGE ${entry.page}</strong><span>…${entry.text.slice(Math.max(0,at-34),at+query.length+48)}…</span>`;button.onclick=()=>{currentPage=entry.page;renderPage();};results.append(button);}at=hay.indexOf(needle,at+Math.max(1,needle.length));}}
  );if(!matches)results.innerHTML='<div class="search-empty">No matches found.</div>';
}
function openSearch(){$('#searchPanel').classList.remove('hidden');$('#searchInput').focus();}
async function fitDocument(mode){if(!pdfDoc)return;const page=await pdfDoc.getPage(currentPage),base=page.getViewport({scale:1}),area=$('#canvasArea'),availableWidth=area.clientWidth-80,availableHeight=area.clientHeight-80;scale=Math.max(.3,Math.min(2.5,mode==='width'?availableWidth/base.width:Math.min(availableWidth/base.width,availableHeight/base.height)));renderPage();}
function updateWorkspaceStatus(){if(!pdfDoc){$('#statusPage').textContent='No document';return;}$('#statusPage').textContent=`Page ${currentPage} of ${pdfDoc.numPages-deletedPages.size}`;$('#statusZoom').textContent=`${Math.round(scale/1.15*100)}%`;$('#statusSave').textContent=undoStack.length?'Unsaved changes':'Saved';$('#statusSave').classList.toggle('status-unsaved',!!undoStack.length);}
function renderPalette(filter=''){const list=$('#paletteResults');list.innerHTML='';Object.entries(workspaceCommands).filter(([,c])=>c.label.toLowerCase().includes(filter.toLowerCase())).forEach(([id,c])=>{const b=document.createElement('button');b.className='palette-item';b.innerHTML=`<span>${c.label}</span><kbd>${c.shortcut}</kbd>`;b.onclick=()=>{$('#commandPalette').classList.add('hidden');c.run();};list.append(b);});}
function openPalette(){$('#commandPalette').classList.remove('hidden');$('#paletteInput').value='';renderPalette();$('#paletteInput').focus();}
document.querySelectorAll('[data-command]').forEach(button=>button.onclick=()=>workspaceCommands[button.dataset.command]?.run());
$('#searchClose').onclick=()=>$('#searchPanel').classList.add('hidden');$('#searchInput').oninput=runSearch;$('#searchCase').onchange=runSearch;$('#searchWhole').onchange=runSearch;$('#paletteInput').oninput=e=>renderPalette(e.target.value);$('#commandPalette').onclick=e=>{if(e.target===$('#commandPalette'))$('#commandPalette').classList.add('hidden');};
const originalLoadPDF=loadPDF;loadPDF=async file=>{await originalLoadPDF(file);if(pdfDoc){$('#statusSize').textContent=`${(file.size/1024/1024).toFixed(2)} MB`;await buildSearchIndex();updateWorkspaceStatus();}};
const originalRenderPage=renderPage;renderPage=async()=>{await originalRenderPage();updateWorkspaceStatus();};
const originalUpdateHistoryButtons=updateHistoryButtons;updateHistoryButtons=()=>{originalUpdateHistoryButtons();updateWorkspaceStatus();};
window.addEventListener('keydown',event=>{const mod=event.metaKey||event.ctrlKey;if(mod&&event.key.toLowerCase()==='o'){event.preventDefault();openPicker();}if(mod&&event.key.toLowerCase()==='s'){event.preventDefault();$('#saveBtn').click();}if(mod&&event.key.toLowerCase()==='f'){event.preventDefault();openSearch();}if(mod&&event.key.toLowerCase()==='p'){event.preventDefault();window.print();}if(mod&&event.key.toLowerCase()==='k'){event.preventDefault();openPalette();}if(event.key==='Escape'){$('#searchPanel').classList.add('hidden');$('#commandPalette').classList.add('hidden');setTool('select');}});
