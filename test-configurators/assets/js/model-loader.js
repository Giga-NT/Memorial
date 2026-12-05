(function(){
  const loader=window.THREE&&THREE.GLTFLoader?new THREE.GLTFLoader():null;
  async function load(folder){
    if(!loader)throw new Error('GLTFLoader не подключён. Проверьте /static/libs/GLTFLoader.js');
    const configUrl='/test-configurators/models/'+encodeURIComponent(folder)+'/config.json';
    const response=await fetch(configUrl,{cache:'no-store'});
    if(!response.ok)throw new Error('В папке '+folder+' пока нет config.json.');
    const settings=await response.json();
    if(!settings.model)throw new Error('В config.json не указано имя GLB-файла.');
    const path='/test-configurators/models/'+encodeURIComponent(folder)+'/'+settings.model.split('/').map(encodeURIComponent).join('/');
    const scene=await new Promise((resolve,reject)=>loader.load(path,gltf=>resolve(gltf.scene),undefined,error=>reject(new Error('Файл модели не найден или не читается: '+settings.model))));
    return {scene,settings};
  }
  window.GigaModelLoader={load};
})();