(function(){
  const loader = window.THREE && THREE.GLTFLoader ? new THREE.GLTFLoader() : null;

  async function load(folder) {
    if (!loader) {
      throw new Error('GLTFLoader не подключён. Проверьте /static/libs/GLTFLoader.js');
    }

    const configUrl = '/test-configurators/models/' + encodeURIComponent(folder) + '/config.json';
    let response;

    try {
      response = await fetch(configUrl, { cache: 'no-store' });
    } catch (error) {
      console.error('[GigaModelLoader] Ошибка запроса config.json:', error);
      throw new Error('Не удалось запросить config.json для папки ' + folder + ': ' + error.message);
    }

    if (!response.ok) {
      throw new Error('Не удалось загрузить config.json для ' + folder + '. HTTP ' + response.status);
    }

    let settings;
    try {
      settings = await response.json();
    } catch (error) {
      console.error('[GigaModelLoader] Ошибка разбора config.json:', error);
      throw new Error('config.json в папке ' + folder + ' содержит некорректный JSON: ' + error.message);
    }

    if (!settings.model) {
      throw new Error('В config.json папки ' + folder + ' не указано имя GLB-файла.');
    }

    const modelPath = '/test-configurators/models/' +
      encodeURIComponent(folder) + '/' +
      settings.model.split('/').map(encodeURIComponent).join('/');

    console.info('[GigaModelLoader] Загрузка GLB:', modelPath);

    let gltf;
    try {
      gltf = await new Promise((resolve, reject) => {
        loader.load(
          modelPath,
          resolve,
          event => {
            if (event.total) {
              console.info('[GigaModelLoader] Загрузка:', Math.round(event.loaded / event.total * 100) + '%');
            }
          },
          error => reject(error instanceof Error ? error : new Error(String(error || 'Неизвестная ошибка GLTFLoader')))
        );
      });
    } catch (error) {
      console.error('[GigaModelLoader] Ошибка GLB:', {
        path: modelPath,
        message: error && error.message,
        error
      });
      throw new Error('Не удалось разобрать GLB "' + settings.model + '". Подробности в консоли: ' +
        (error && error.message ? error.message : String(error)));
    }

    if (!gltf || !gltf.scene) {
      throw new Error('GLB загружен, но GLTFLoader не вернул сцену для модели ' + settings.model + '.');
    }

    console.info('[GigaModelLoader] Модель успешно разобрана:', modelPath);
    return { scene: gltf.scene, settings };
  }

  window.GigaModelLoader = { load };
})();
