(function(){
const stage=document.getElementById('stage'), controlsBox=document.getElementById('controls');
if(!window.THREE){const error=el('p',{class:'load-error'},'Не удалось загрузить Three.js. Проверьте /static/libs/three.min.js');stage.appendChild(error);return;}
const scene=new THREE.Scene();scene.background=new THREE.Color(0x242321);
const camera=new THREE.PerspectiveCamera(36,1,.1,100);camera.position.set(4,3.2,6);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;stage.appendChild(renderer.domElement);
const orbit=new THREE.OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.target.set(0,1.15,0);
scene.add(new THREE.HemisphereLight(0xffffff,0x39332b,2.2));
const key=new THREE.DirectionalLight(0xffffff,2.5);key.position.set(4,8,5);scene.add(key);
const rim=new THREE.DirectionalLight(0xc6a365,1.6);rim.position.set(-5,4,-3);scene.add(rim);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:0x292825,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=-.035;scene.add(floor);
const grid=new THREE.GridHelper(16,16,0x64543a,0x3c3932);scene.add(grid);
const root=new THREE.Group();scene.add(root);
const mats={black:new THREE.MeshStandardMaterial({color:0x202326,roughness:.24,metalness:.18}),red:new THREE.MeshStandardMaterial({color:0x512c29,roughness:.3,metalness:.12}),grey:new THREE.MeshStandardMaterial({color:0x777b7b,roughness:.35,metalness:.08}),green:new THREE.MeshStandardMaterial({color:0x263b35,roughness:.28,metalness:.14})};
let state={kind:'classic',material:'black',height:1.8,width:.75,depth:.12,base:true,shape:'arch',doubleStyle:'pair',ornament:true,flower:true,fence:false,slab:true};
const configs={
classic:{title:'Классический памятник',desc:'Одинарная стела: пропорции, основание и материал.',label:'01 / CLASSIC STELE'},
double:{title:'Двойной памятник',desc:'Парная композиция с регулировкой ширины и расстояния.',label:'02 / DOUBLE MEMORIAL'},
art:{title:'Фигурный памятник',desc:'Выразительный силуэт и декоративная верхняя часть.',label:'03 / ART SHAPE'},
complex:{title:'Мемориальный комплекс',desc:'Стела, основание, плита, цветник и ограждение.',label:'04 / MEMORIAL COMPLEX'}
};
function el(tag,attrs={},text){const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>{if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else n.setAttribute(k,v)});if(text!==undefined)n.textContent=text;return n}
function addBox(parent,w,h,d,x,y,z,mat){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);parent.add(m);return m}
function addStone(parent,w,h,d,x,y,shape,mat){
 const s=new THREE.Shape();const half=w/2,bottom=0,top=h;
 if(shape==='arch'){s.moveTo(-half,0);s.lineTo(half,0);s.lineTo(half,top*.78);s.quadraticCurveTo(half,top,0,top);s.quadraticCurveTo(-half,top,-half,top*.78);}
 else if(shape==='shoulder'){s.moveTo(-half,0);s.lineTo(half,0);s.lineTo(half,top*.78);s.lineTo(half*.62,top);s.lineTo(-half*.62,top);s.lineTo(-half,top*.78);}
 else if(shape==='wave'){s.moveTo(-half,0);s.lineTo(half,0);s.lineTo(half,top*.72);s.quadraticCurveTo(0,top*1.08,-half,top*.82);}
 else{s.moveTo(-half,0);s.lineTo(half,0);s.lineTo(half,top);s.lineTo(-half,top);}
 const geo=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.018,bevelThickness:.018});geo.computeVertexNormals();
 const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z-d/2);parent.add(mesh);return mesh;
}
function clear(){while(root.children.length){const o=root.children.pop();o.geometry?.dispose();}}
function build(){
 clear();const mat=mats[state.material],dark=mats.black;
 const H=state.height,W=state.width,D=state.depth;
 if(state.kind==='classic'){
  if(state.base)addBox(root,W*1.3,.16,D*2.0,0,.08,0,mat);
  addStone(root,W,H,D,0,.16,state.shape,mat);
  addBox(root,W*1.12,.08,D*1.55,0,.2,0,dark);
  if(state.ornament){const ring=new THREE.Mesh(new THREE.TorusGeometry(W*.16,.012,8,48),mats.grey);ring.position.set(0,.16+H*.68,D*.51);root.add(ring);}
 }else if(state.kind==='double'){
  const gap=state.gap||.32,style=state.doubleStyle;
  if(style==='shared')addBox(root,W*2.35,.18,D*2.0,0,.09,0,mat);
  [-1,1].forEach(side=>{const x=side*(W*.57+gap*.35);if(style==='pair')addBox(root,W*1.12,.14,D*1.8,x,.07,0,mat);addStone(root,W,H,D,x,.14,state.shape,mat);});
  addBox(root,W*2.1+gap,.12,D*1.7,0,.06,0,dark);
 }else if(state.kind==='art'){
  addBox(root,W*1.25,.15,D*2,0,.075,0,dark);
  addStone(root,W,H,D,0,.15,state.shape==='arch'?'wave':state.shape,mat);
  if(state.ornament){const ring=new THREE.Mesh(new THREE.TorusGeometry(W*.19,.018,8,48),mats.grey);ring.position.set(0,.15+H*.62,D*.52);root.add(ring);const bar=addBox(root,.025,H*.34,.025,0,.15+H*.28,D*.54,mats.grey);}
 }else{
  addBox(root,W*2.8,.14,D*3.4,0,.07,0,dark);
  if(state.slab)addBox(root,W*2.5,.09,D*2.9,0,.18,-.05,mat);
  addBox(root,W*1.4,.15,D*2.1,0,.27,.25,mat);
  addStone(root,W,H,D,0,.42,state.shape,mat);
  if(state.flower){addBox(root,W*.65,.22,D*.7,-W*1.05,.11,.65,mats.grey);addBox(root,W*.65,.22,D*.7,W*1.05,.11,.65,mats.grey);}
  if(state.fence){const fw=W*2.9,fd=D*3.6;[-1,1].forEach(side=>{addBox(root,.045,.48,fd,side*fw/2,.42,0,mats.grey);addBox(root,fw,.045,.045,0,.62,side*fd/2,mats.grey);});}
 }
 const box=new THREE.Box3().setFromObject(root),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 root.position.x=-center.x;root.position.z=-center.z;orbit.target.set(0,Math.max(.7,size.y*.48),0);orbit.update();
 document.getElementById('summary').textContent='Высота: '+Math.round(H*100)+' см · Ширина: '+Math.round(W*100)+' см · Толщина: '+Math.round(D*100)+' см · Материал: '+({black:'чёрный гранит',red:'красный гранит',grey:'серый гранит',green:'зелёный гранит'}[state.material]);
}
function rangeField(key,label,min,max,step,unit){const wrap=el('div',{class:'field'}),lab=el('label'),out=el('output');lab.append(el('span',{},label));lab.append(out);const input=el('input',{type:'range',min,max,step,value:state[key]});const update=()=>{state[key]=Number(input.value);out.textContent=Math.round(state[key]*100)+' '+unit;build()};input.addEventListener('input',update);out.textContent=Math.round(state[key]*100)+' '+unit;wrap.append(lab,input);controlsBox.append(wrap)}
function selectField(key,label,opts){const wrap=el('div',{class:'field'}),lab=el('label',{},label),sel=el('select');opts.forEach(([v,t])=>sel.append(el('option',{value:v},t)));sel.value=state[key];sel.addEventListener('change',()=>{state[key]=sel.value;build()});wrap.append(lab,sel);controlsBox.append(wrap)}
function checkField(key,label){const wrap=el('div',{class:'field'}),lab=el('label',{},label),check=el('input',{type:'checkbox'});check.checked=!!state[key];check.addEventListener('change',()=>{state[key]=check.checked;build()});const row=el('div',{class:'check'});row.append(check,el('span',{},label));wrap.append(row);controlsBox.append(wrap)}
function materialField(){const wrap=el('div',{class:'field'});wrap.append(el('label',{},'Цвет камня'));const row=el('div',{class:'swatches'});[['black','#202326'],['red','#512c29'],['grey','#777b7b'],['green','#263b35']].forEach(([key,color])=>{const b=el('button',{class:'swatch swatch-'+key+(state.material===key?' active':''),type:'button'});b.title=key;b.addEventListener('click',()=>{state.material=key;renderControls();build()});row.append(b)});wrap.append(row);controlsBox.append(wrap)}
function renderControls(){
 controlsBox.innerHTML='';const k=state.kind;
 rangeField('height','Высота стелы',1.2,2.2,.05,'см');
 rangeField('width','Ширина стелы',.45,1.15,.025,'см');
 if(k==='double')rangeField('gap','Расстояние между стелами',.1,.65,.025,'см');
 rangeField('depth','Толщина камня',.06,.24,.01,'см');
 selectField('shape','Форма верхней части',[['arch','Арочная'],['shoulder','С плечиками'],['straight','Прямая'],['wave','Волнообразная']]);
 if(k==='double')selectField('doubleStyle','Основание композиции',[['pair','Два отдельных основания'],['shared','Общее основание']]);
 materialField();
 if(k==='classic')checkField('base','Подставка');
 if(k==='classic'||k==='art')checkField('ornament','Декоративный элемент');
 if(k==='complex'){checkField('slab','Плита вокруг памятника');checkField('flower','Цветники по сторонам');checkField('fence','Добавить ограждение');}
}
function setKind(kind){
 state.kind=kind;const c=configs[kind];document.getElementById('config-title').textContent=c.title;document.getElementById('config-description').textContent=c.desc;document.getElementById('model-label').textContent=c.label;
 document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.kind===kind));
 renderControls();build();
}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>setKind(b.dataset.kind)));
document.getElementById('reset').addEventListener('click',()=>{camera.position.set(4,3.2,6);orbit.target.set(0,1.15,0);orbit.update()});
function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)}
new ResizeObserver(resize).observe(stage);resize();setKind('classic');
(function animate(){requestAnimationFrame(animate);orbit.update();renderer.render(scene,camera)})();
})();
