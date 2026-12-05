(function(){
  const loader=window.THREE&&THREE.GLTFLoader?new THREE.GLTFLoader():null;
  async function load(config){
    if(!loader)throw new Error('GLTFLoader не подключён. Проверьте /static/libs/GLTFLoader.js');
    const response=await fetch(config.configUrl,{cache:'no-store'});
    if(!response.ok)throw new Error('Не удалось прочитать конфигурацию: '+config.configUrl);
    const settings=await response.json();
    const path=settings.model;
    if(!path)throw new Error('В config.json не указан путь к модели.');
    return new Promise((resolve,reject)=>loader.load(path,gltf=>resolve({scene:gltf.scene,settings}),undefined,error=>reject(new Error('Не удалось загрузить '+path+': '+(error&&error.message?error.message:'ошибка GLB')))));
  }
  window.GigaModelLoader={load};
})();