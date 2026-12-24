// Lines up a finished page: sections by topic, notes above their screens, room for everything.
// const L = await new F("figma", <this text>)(figma); await figma.setCurrentPageAsync(page);
// return await L.run([["Desktop, results", [screen ids]], ["Phone, results", [ids]], …]); every screen of the page once.
// A page that already stands in its sections, after a screen or a longer note was added: return await L.again();
const R=Math.round;
const run=async(groups)=>{
  const page=figma.currentPage, log=[]; const ids=groups.flatMap(g=>g[1]); const dup=ids.filter((x,i)=>ids.indexOf(x)!==i); if(dup.length) throw new Error("twice "+dup);
  const frames=[]; for(const s of page.children) if(s.type==="SECTION") for(const c of s.children) if(c.type!=="TEXT") frames.push(c);
  const miss=frames.filter(f=>!ids.includes(f.id)), unk=ids.filter(i=>!frames.some(f=>f.id===i)); if(miss.length||unk.length) throw new Error("not listed "+miss.map(f=>f.name+" "+f.id).join(", ")+" | unknown "+unk.join(", "));
  const noteOf=new Map(), under=new Map(), used=new Set();
  for(const f of frames){ const t=f.parent.children.filter(c=>c.type==="TEXT"&&!used.has(c.id)&&Math.abs(c.x-f.x)<3&&c.y<f.y); const n=t.find(c=>c.name===f.name+" · note")??(t.length===1?t[0]:null); if(!n) throw new Error("no note "+f.name+" "+f.id); used.add(n.id); noteOf.set(f.id,n); for(const c of f.parent.children) if(c.type==="TEXT"&&!used.has(c.id)&&Math.abs(c.x-f.x)<3&&c.y>=f.y+f.height){ used.add(c.id); under.set(f.id,[...(under.get(f.id)??[]),c]); } }
  const loose=page.children.flatMap(s=>s.type==="SECTION"?s.children.filter(c=>c.type==="TEXT"&&!used.has(c.id)):[]); if(loose.length) throw new Error("loose notes "+loose.map(c=>c.name+" "+c.id).join(", "));
  const first=page.children.find(s=>s.type==="SECTION"), byId=new Map(frames.map(f=>[f.id,f])), keep=[]; let y=0;
  for(const [name,list] of groups){
    let s=page.children.find(c=>c.type==="SECTION"&&c.name===name); if(!s){ s=figma.createSection(); s.name=name; s.fills=first.fills; } keep.push(s); s.x=0; s.y=y;
    const per=name.startsWith("Phone")?14:8; let top=64, maxW=0; const put=[];
    for(let i=0;i<list.length;i+=per){ const row=list.slice(i,i+per).map(id=>byId.get(id)); const sy=top+Math.max(104,Math.max(...row.map(f=>noteOf.get(f.id).height))+24); let x=80, bottom=0; for(const f of row){ put.push([f,x,sy,noteOf.get(f.id),top]); x+=f.width+120; bottom=Math.max(bottom,sy+f.height+(under.get(f.id)??[]).reduce((a,c)=>a+c.height+24,0)); } maxW=Math.max(maxW,x-120+80); top=bottom+160; }
    for(const [f,x,fy,n,ny] of put.reverse()){ let uy=fy+f.height+24; for(const c of under.get(f.id)??[]){ s.appendChild(c); c.x=x; c.y=uy; uy+=c.height+24; } s.appendChild(f); f.x=x; f.y=fy; s.appendChild(n); n.x=x; n.y=ny; }
    s.resizeWithoutConstraints(maxW,top-160+80); y+=s.height+240; log.push(name+": "+list.length+", "+R(s.width)+"x"+R(s.height));
  }
  for(const s of [...page.children]) if(s.type==="SECTION"&&!keep.includes(s)){ if(s.children.length) throw new Error("left in "+s.name+": "+s.children.map(c=>c.name).join(", ")); s.remove(); }
  for(const s of [...keep].reverse()) page.appendChild(s);
  return log;
};
const again=async()=>{ const p=figma.currentPage; return run(p.children.filter(s=>s.type==="SECTION").sort((a,b)=>a.y-b.y).map(s=>[s.name,s.children.filter(c=>c.type!=="TEXT").sort((a,b)=>Math.abs(a.y-b.y)>60?a.y-b.y:a.x-b.x).map(c=>c.id)])); };
return { run, again };
