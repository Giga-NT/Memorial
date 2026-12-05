(function(){
  const loader = window.THREE && THREE.GLTFLoader ? new THREE.GLTFLoader() : null;

  async function load(folder, options = {}) {
    const signal = options.signal;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : function(){};
    if (!loader) throw new Error('GLTFLoader не подключён. Проверьте /static/libs/GLTFLoader.js');
    if (signal && signal.aborted) throw new DOMException('Загрузка отменена', 'AbortError');

    const configUrl = '/test-configurators/models/' + encodeURIComponent(folder) + '/config.json';
    let response;
    try {
      response = await fetch(configUrl, { cache: 'no-store', signal });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      console.error('[GigaModelLoader] Ошибка запроса config.json:', error);
      throw new Error('Не удалось запросить config.json для папки ' + folder + ': ' + error.message);
    }
    if (!response.ok) throw new Error('Не удалось загрузить config.json для ' + folder + '. HTTP ' + response.status);

    let settings;
    try { settings = await response.json(); }
    catch (error) {
      console.error('[GigaModelLoader] Ошибка разбора config.json:', error);
      throw new Error('config.json в папке ' + folder + ' содержит некорректный JSON: ' + error.message);
    }
    if (!settings.model) throw new Error('В config.json папки ' + folder + ' не указано имя GLB-файла.');

    const modelPath = '/test-configurators/models/' + encodeURIComponent(folder) + '/' +
      settings.model.split('/').map(encodeURIComponent).join('/');
    console.info('[GigaModelLoader] Асинхронная загрузка GLB:', modelPath);

    const buffer = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;
      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', abort);
      };
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn(value);
      };
      const abort = () => {
        xhr.abort();
        finish(reject, new DOMException('Загрузка отменена', 'AbortError'));
      };
      if (signal) signal.addEventListener('abort', abort, { once: true });
      xhr.open('GET', modelPath, true);
      xhr.responseType = 'arraybuffer';
      xhr.onprogress = event => {
        const percent = event.lengthComputable && event.total ? Math.round(event.loaded / event.total * 100) : null;
        onProgress({ loaded: event.loaded, total: event.total || 0, percent });
      };
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          finish(reject, new Error('Ошибка загрузки GLB: HTTP ' + xhr.status));
          return;
        }
        finish(resolve, xhr.response);
      };
      xhr.onerror = () => finish(reject, new Error('Сетевая ошибка при загрузке GLB.'));
      xhr.onabort = () => finish(reject, new DOMException('Загрузка отменена', 'AbortError'));
      xhr.send();
    });

    if (signal && signal.aborted) throw new DOMException('Загрузка отменена', 'AbortError');
    console.info('[GigaModelLoader] GLB получен, разбираем сцену:', modelPath);
    const basePath = modelPath.slice(0, modelPath.lastIndexOf('/') + 1);
    let gltf;
    try {
      gltf = await new Promise((resolve, reject) => {
        loader.parse(buffer, basePath, resolve, reject);
      });
    } catch (error) {
      console.error('[GigaModelLoader] Ошибка разбора GLB:', { path: modelPath, error });
      throw new Error('Файл получен, но не удалось разобрать GLB: ' +
        (error && error.message ? error.message : String(error)));
    }
    if (!gltf || !gltf.scene) throw new Error('GLB разобран, но сцена модели отсутствует.');
    console.info('[GigaModelLoader] Модель успешно разобрана:', modelPath);
    return { scene: gltf.scene, settings };
  }

  window.GigaModelLoader = { load };
})();