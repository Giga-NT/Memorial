(function(){
  const stage=document.getElementById('stage');
  if(!window.THREE){stage.innerHTML='<div class="model-placeholder"><strong>Не удалось загрузить 3D-библиотеку</strong><p>Проверьте подключение Three.js.</p></div>';return;}
  const scene=new THREE.Scene();scene.background=null;
  const camera=new THREE.PerspectiveCamera(38,1,.05,500);camera.position.set(4,3,6);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;stage.appendChild(renderer.domElement);
  const controls=new THREE.OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.065;controls.minDistance=.5;controls.maxDistance=40;
  scene.add(new THREE.HemisphereLight(0xffffff,0x39332b,2));
  const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(5,8,6);scene.add(key);
  const fill=new THREE.DirectionalLight(0xd5bd91,1.25);fill.position.set(-5,3,-4);scene.add(fill);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0x25231f,roughness:.94}));floor.rotation.x=-Math.PI/2;floor.position.y=-.02;scene.add(floor);
  const grid=new THREE.GridHelper(20,20,0x65563c,0x39352e);grid.position.y=-.012;scene.add(grid);grid.material.transparent=true;grid.material.opacity=.24;
  let currentModel=null,baseMaterials=[];
  function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}
  function frameObject(object){const bounds=new THREE.Box3().setFromObject(object);if(bounds.isEmpty())return;const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());object.position.x-=center.x;object.position.y-=bounds.min.y;object.position.z-=center.z;const max=Math.max(size.x,size.y,size.z)||1;camera.position.set(max*1.7,max*1.15,max*2.2);camera.near=Math.max(max/1000,.001);camera.far=max*100;camera.updateProjectionMatrix();controls.target.set(0,size.y*.48,0);controls.minDistance=max*.65;controls.maxDistance=max*8;controls.update();}
  function disposeObject(object){object.traverse(n=>{if(n.geometry)n.geometry.dispose();if(n.material){(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose());}});}
  function setModel(object){if(currentModel){scene.remove(currentModel);disposeObject(currentModel);}currentModel=object;scene.add(object);baseMaterials=[];object.traverse(n=>{if(n.isMesh&&n.material){const mats=Array.isArray(n.material)?n.material:[n.material];mats.forEach(m=>baseMaterials.push({material:m,color:m.color?m.color.clone():null,roughness:m.roughness,metalness:m.metalness}));}});frameObject(object);}
  function clearModel(){if(currentModel){scene.remove(currentModel);disposeObject(currentModel);currentModel=null;}baseMaterials=[];}
  function resetView(){if(currentModel)frameObject(currentModel);else{camera.position.set(4,3,6);controls.target.set(0,0,0);controls.update();}}
  function setScale(axis,value){if(!currentModel)return;currentModel.scale[axis]=Number(value);}
  function setMaterial(color){baseMaterials.forEach(item=>{if(item.color)item.material.color.set(color);});}
  function getModel(){return currentModel;}
  new ResizeObserver(resize).observe(stage);resize();
  window.addEventListener('resize',resize);
  (function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);})();
  window.GigaViewer={setModel,clearModel,resetView,setScale,setMaterial,getModel};
})();