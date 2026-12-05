(function(){
  const models=[
    {folder:'Тестовая1',number:'01',title:'Модель 01',type:'КЛАССИКА'},
    {folder:'Тестовая2',number:'02',title:'Модель 02',type:'ДВОЙНАЯ'},
    {folder:'Тестовая3',number:'03',title:'Модель 03',type:'АВТОРСКАЯ'},
    {folder:'Тестовая4',number:'04',title:'Модель 04',type:'КОМПЛЕКС'}
  ];
  const tabs=[...document.querySelectorAll('.model-tab')],controls=document.getElementById('controls');
  const title=document.getElementById('model-title'),description=document.getElementById('model-description'),index=document.getElementById('panel-index'),kicker=document.getElementById('viewer-kicker'),status=document.getElementById('model-status');
  let active=null,requestId=0,loadedSettings=null;
  const folderUrl=name=>'/test-configurators/models/'+encodeURIComponent(name)+'/config.json';
  const modelUrl=(folder,file)=>'/test-configurators/models/'+encodeURIComponent(folder)+'/'+file.split('/').map(encodeURIComponent).join('/');
  function message(text,detail){const box=document.createElement('div');box.className='model-placeholder';const mark=document.createElement('div');mark.className='placeholder-symbol';mark.textContent='G';const h=document.createElement('strong');h.textContent=text;const p=document.createElement('p');p.textContent=detail;box.append(mark,h,p);document.getElementById('stage').append(box);}
  function fieldLabel(text,value){const label=document.createElement('div');label.className='control-label';const name=document.createElement('span');name.textContent=text;const output=document.createElement('output');output.textContent=value;label.append(name,output);return {label,output};}
  function renderControls(settings){
    controls.innerHTML='';const defs=settings.controls||[];
    if(!defs.length){const p=document.createElement('div');p.className='empty-controls';p.textContent='Для этой модели пока не заданы изменяемые параметры.';controls.append(p);return;}
    defs.forEach(def=>{
      const group=document.createElement('div');group.className='control-group';
      if(def.type==='range'){
        const {label,output}=fieldLabel(def.label,def.value+(def.unit||''));const input=document.createElement('input');input.type='range';input.min=def.min;input.max=def.max;input.step=def.step||1;input.value=def.value;
        input.addEventListener('input',()=>{output.textContent=input.value+(def.unit||'');if(def.target==='scaleX'||def.target==='scaleY'||def.target==='scaleZ')window.GigaViewer.setScale(def.target.slice(-1).toLowerCase(),Number(input.value));});group.append(label,input);
      }else if(def.type==='select'){
        const {label}=fieldLabel(def.label,'');const select=document.createElement('select');(def.options||[]).forEach(option=>{const opt=document.createElement('option');opt.value=option.value;opt.textContent=option.label;select.append(opt);});select.value=def.value||((def.options||[])[0]||{}).value||'';select.addEventListener('change',()=>{if(def.target==='materialColor')window.GigaViewer.setMaterial(select.value);});group.append(label,select);
      }else if(def.type==='color'){
        const {label}=fieldLabel(def.label,'');const row=document.createElement('div');row.className='swatches';(def.options||[]).forEach(color=>{const b=document.createElement('button');b.type='button';b.className='swatch'+(color.value===def.value?' active':'');b.style.backgroundColor=color.value;b.title=color.label;b.addEventListener('click',()=>{row.querySelectorAll('button').forEach(x=>x.classList.remove('active'));b.classList.add('active');window.GigaViewer.setMaterial(color.value);});row.append(b);});group.append(label,row);
      }else if(def.type==='checkbox'){
        const row=document.createElement('label');row.className='control-check';const input=document.createElement('input');input.type='checkbox';input.checked=!!def.value;const span=document.createElement('span');span.textContent=def.label;row.append(input,span);group.append(row);
      }
      controls.append(group);
    });
  }
  async function selectModel(folder){
    const model=models.find(m=>m.folder===folder)||models[0];active=model;const token=++requestId;
    tabs.forEach(tab=>tab.classList.toggle('active',tab.dataset.model===model.folder));
    title.textContent=model.title;description.textContent='Индивидуальная 3D-модель. Параметры загружаются из конфигурации модели.';index.textContent='МОДЕЛЬ '+model.number+' / 04';kicker.textContent='MODEL '+model.number+' / PREVIEW';status.textContent='ЗАГРУЗКА';controls.innerHTML='<div class="empty-controls">Загрузка настроек модели…</div>';
    window.GigaViewer.clearModel();document.querySelector('#stage .model-placeholder')?.remove();message('Подключаем модель…','Загружаем настройки и 3D-файл из папки '+folder+'.');
    try{
      const configUrl=folderUrl(folder);const response=await fetch(configUrl,{cache:'no-store'});
      if(!response.ok)throw new Error('В папке '+folder+' пока нет config.json.');
      const settings=await response.json();if(token!==requestId)return;
      description.textContent=settings.description||'Индивидуальная 3D-модель.';loadedSettings=settings;
      const path=modelUrl(folder,settings.model||'model.glb');
      const loaded=await new Promise((resolve,reject)=>{if(!window.THREE||!THREE.GLTFLoader)return reject(new Error('GLTFLoader не подключён.'));new THREE.GLTFLoader().load(path,gltf=>resolve(gltf.scene),undefined,e=>reject(new Error('Файл модели не найден или не читается: '+settings.model)));});
      if(token!==requestId)return;
      document.querySelector('#stage .model-placeholder')?.remove();window.GigaViewer.setModel(loaded);renderControls(settings);status.textContent='МОДЕЛЬ ЗАГРУЖЕНА';
    }catch(error){if(token!==requestId)return;controls.innerHTML='<div class="empty-controls">Параметры появятся после подключения GLB-файла.</div>';status.textContent='ОЖИДАЕТ GLB';message('Модель ещё не подключена',error.message+' Добавьте GLB в папку '+folder+' и укажите его имя в config.json.');}
  }
  tabs.forEach(tab=>tab.addEventListener('click',()=>selectModel(tab.dataset.model)));
  document.getElementById('reset-view').addEventListener('click',()=>window.GigaViewer.resetView());
  selectModel(models[0].folder);
})();