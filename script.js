// ==================== ИМПОРТЫ ====================
import * as THREE from 'three';
window.THREE = THREE;
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Основные файлы
import { steleTypes, getSteleTypesList, createSteleMesh, Rectangle } from './steleTypes.js';
import { 
    customModels, 
    loadCustomStele, 
    createCustomSteleMesh, 
    loadModelList, 
    getModelList,
    positionDecalsOnCustomStele,
    updateCurrentCustomSteleMaterial
} from './customSteleLoader.js';

// ⭐ МОДУЛИ
import { getQualitySettings, CONFIG } from './modules/performance-optimized.min.js';
import { preloadCriticalTextures } from './modules/textures-optimized.min.js';
import { loadPBRMaterial, getTextureTypeFromMaterial, loadFlowerbedTexture, loadGrassTexture, clearTextureCache } from './modules/textures.min.js';
import { TileManager } from './modules/tileManager.min.js';
import { getSiteSurfaceProfile, getSiteSurfaceLayerTotals } from './modules/siteSurfaceProfiles.js';

// ⭐ МОДУЛИ (обфусцированные .min.js)
import { EngravingsManager } from './modules/engravings.min.js';
import { PhotoManager } from './modules/photo.min.js';
import {
    initBackgroundsUI,
    initBackgroundControls
} from './modules/backgrounds.js';
import { Furniture3DManager } from './modules/furniture3D.js';
import { MobileImprovements } from './modules/mobile-improvements.min.js';

import { initDragManagers } from './modules/drag/index.js';
import { VasesManager } from './modules/VasesManager.js';
import { ProjectIO } from './modules/ProjectIO.js';
import { MultiMonumentManager } from './modules/multiMonumentManager.js';
import { MonumentController } from './modules/Monument/MonumentController.js';
import { renderSteleGrid, getPreviewUrl, selectSteleModelGrid } from './modules/previews/stelePreview.js';

import { 
    updateMainMonument, 
    updateDuplicator, 
    updateFullScene,
    clearMainMonument,
    clearAllScene
} from './modules/monumentBuilder.js';


import {
    loadGraveSlabModelList,
    getGraveSlabModelList,
    getGraveSlabPreviewUrl
} from './modules/graveSlabLoader.js';

import {
    renderGraveSlabGrid
} from './modules/previews/graveSlabPreview.js';

import { initBurialRecords } from './modules/burialRecords.js';

// ============================================================
// ⭐ ИНИЦИАЛИЗАЦИЯ ОБРАБОТЧИКОВ СОБЫТИЙ
// ============================================================

import { 
    initFenceHandlers,
    initCheckboxHandlers,
    initSteleTypeHandlers,
    initSteleSizeHandlers,
    initPhotoHandlers,
    initTextHandlers,
    initFontSizeHandlers,
    initBaseHandlers,
    initFlowerbedHandlers,
    initPathHandlers,
    initSiteCurbHandlers,
    initFenceOptionsHandlers,
    initTextPositionHandlers,
    initEpitaphPositionHandlers,
    initPhotoScaleHandler
} from './modules/eventHandlers.js';

// Запускаем после загрузки DOM
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSteleTypeHandlers);
    document.addEventListener('DOMContentLoaded', initSteleSizeHandlers);
    document.addEventListener('DOMContentLoaded', initPhotoScaleHandler);
    // initSiteCurbHandlers запускается после создания window.state.
} else {
    initSteleTypeHandlers();
    initSteleSizeHandlers();
    initPhotoScaleHandler();
    // initSiteCurbHandlers запускается после создания window.state.
}

// ⭐ ГЛОБАЛЬНЫЕ ФЛАГИ ДЛЯ УПРАВЛЕНИЯ ОБНОВЛЕНИЯМИ
window._disableAutoMonument = false;   // Блокировка обновлений
window._isDuplicatorMode = false;      // Режим дублера
window._skipDuplicatorRebuild = false; // Пропуск перестроения дублеров
window._forceMainUpdate = false;       // ⭐ ПРИНУДИТЕЛЬНОЕ ОБНОВЛЕНИЕ (ДОБАВИТЬ!)
// ⭐ ДЕЛАЕМ МОДЕЛИ ГЛОБАЛЬНЫМИ ДЛЯ monumentBuilder.js
window.castingModel = null;
window.venzelModel = null;
window.fence3DModel = null;
window.fenceGateModel = null;
window.litleGateModel = null;

// ============================================================
// ⭐ 3. ЗАГЛУШКИ ДЛЯ ФУНКЦИЙ (ЧТОБЫ НЕ БЫЛО UNDEFINED)
// ============================================================

// ⭐ ОБЪЯВЛЯЕМ ПЕРЕМЕННЫЕ
let updateScene = function() {
    console.log('⏳ updateScene: заглушка, реальная функция будет загружена позже');
};

let throttledUpdate = function(...args) {
    if (window._isDuplicatorMode || window._disableAutoMonument) {
        return;
    }

    if (
        window.multiMonumentManager &&
        window.multiMonumentManager.currentMode === 'duplicator'
    ) {
        return;
    }

    if (typeof window.updateScene === 'function') {
        return window.updateScene(...args);
    }
};

// Добавляем в window
window.updateScene = updateScene;
window.throttledUpdate = throttledUpdate;

console.log('✅ Заглушки добавлены в window');
// ============================================================
// ⭐ БЕЗОПАСНОСТЬ - САНИТИЗАЦИЯ
// ============================================================

function sanitizeText(str) {
    if (!str) return '';
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
        '/': '&#x2F;',
        '`': '&#x60;',
        '=': '&#x3D;',
        '\\': '&#x5C;',      // добавили обратный слеш
        '(': '&#40;',        // добавили скобки
        ')': '&#41;',
        '[': '&#91;',
        ']': '&#93;',
        '{': '&#123;',
        '}': '&#125;',
        ';': '&#59;',
        '+': '&#43;',
        '-': '&#45;',
        '*': '&#42;'
    };
    let result = String(str);
    // Заменяем все опасные символы
    result = result.replace(/[&<>"'`=/\\()\[\]{};+\-*]/g, function(s) {
        return map[s] || s;
    });
    // Ограничиваем длину
    return result.slice(0, 5000);
}

// ✅ БЕЗОПАСНЫЙ ESCAPE HTML
function escapeHTML(str) {
    if (!str) return 'Не указано';
    return sanitizeText(str);
}

// ✅ ВАЛИДАЦИЯ URL
function isValidUrl(url) {
    if (!url) return false;
    // Только относительные пути или localhost
    if (url.startsWith('http')) {
        const allowedDomains = ['localhost', '127.0.0.1', 'giga-nt.ru'];
        try {
            const parsed = new URL(url);
            return allowedDomains.includes(parsed.hostname);
        } catch {
            return false;
        }
    }
    // Запрещаем опасные пути
    if (url.includes('..') || url.includes('//') || url.includes('\\\\')) {
        return false;
    }
    return true;
}

// ✅ ВАЛИДАЦИЯ РАЗМЕРА ФАЙЛА
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_MODEL_EXTENSIONS = ['.glb', '.gltf'];
const ALLOWED_TEXTURE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

function isValidFile(file) {
    if (!file) return false;
    if (file.size > MAX_FILE_SIZE) {
        console.warn('⚠️ Файл слишком большой:', file.size);
        return false;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        console.warn('⚠️ Недопустимый тип файла:', file.type);
        return false;
    }
    return true;
}


function isValidModelPath(path) {
    if (!path) return false;
    const ext = path.substring(path.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_MODEL_EXTENSIONS.includes(ext)) {
        console.warn('⚠️ Недопустимый тип модели:', ext);
        return false;
    }
    if (path.includes('..') || path.includes('//')) {
        console.warn('⚠️ Подозрительный путь:', path);
        return false;
    }
    return true;
}

function isValidTexturePath(path) {
    if (!path) return false;
    const ext = path.substring(path.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_TEXTURE_EXTENSIONS.includes(ext)) {
        console.warn('⚠️ Недопустимый тип текстуры:', ext);
        return false;
    }
    if (path.includes('..') || path.includes('//')) {
        console.warn('⚠️ Подозрительный путь:', path);
        return false;
    }
    return true;
}

// ✅ БЕЗОПАСНОЕ ЧТЕНИЕ ИЗ localStorage
function getSafeLocalStorage(key, defaultValue) {
    try {
        const value = localStorage.getItem(key);
        if (value === null) return defaultValue;
        const parsed = parseInt(value);
        if (isNaN(parsed) || parsed < 0 || parsed > 100000) {
            return defaultValue;
        }
        return parsed;
    } catch(e) {
        return defaultValue;
    }
}

// ✅ RATE LIMITER
class RateLimiter {
    constructor(minInterval = 100) {
        this.lastCall = 0;
        this.minInterval = minInterval;
    }
    
    check() {
        const now = Date.now();
        if (now - this.lastCall < this.minInterval) {
            return false;
        }
        this.lastCall = now;
        return true;
    }
}

const rateLimiter = new RateLimiter();

// ============================================================
// ⭐ ОПРЕДЕЛЕНИЕ УСТРОЙСТВА
// ============================================================
const isMobile = window.innerWidth < 768 || ('ontouchstart' in window);
const isLowEndDevice = isMobile || navigator.hardwareConcurrency < 4;

console.log(`📱 Устройство: ${isMobile ? 'Мобильное' : 'Десктоп'}`);
console.log(`⚡ Производительность: ${isLowEndDevice ? 'Низкая' : 'Высокая'}`);

// ============================================================
// ⭐ НАСТРОЙКИ КАЧЕСТВА
// ============================================================
const QUALITY = {
    textureSize: isMobile ? 512 : 1024,
    textureSizeLow: isLowEndDevice ? 256 : 512,
    shadowMapSize: isMobile ? 512 : 1024,
    renderScale: isMobile ? 0.75 : 1.0,
    lodLevel: isMobile ? 1 : 0,
};

// ============================================================
// ⭐ ИНИЦИАЛИЗАЦИЯ СЦЕНЫ
// ============================================================
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
window.scene = scene;

if (isMobile) {
    scene.background = new THREE.Color(0xf0f2f5);
    scene.fog = null;
} else {
    scene.background = new THREE.Color(0xf0f2f5);
    scene.fog = new THREE.Fog(0xf0f2f5, 5, 20);
}

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(2.5, 2, 3.5);

// ⭐ РЕНДЕРЕР
const renderer = new THREE.WebGLRenderer({ 
    antialias: !isMobile,
    powerPreference: "high-performance",
    alpha: false,
    stencil: false,
    depth: true,
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);

if (isMobile) {
    renderer.shadowMap.enabled = false;
} else {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

container.appendChild(renderer.domElement);

// Нейтральная карта окружения добавляет только отражённые блики.
// Цветовая температура окружения нейтральная, чтобы нержавейка
// и другие металлические детали не приобретали синий оттенок.
function createNeutralHighlightEnvironment() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const base = ctx.createLinearGradient(0, 0, 0, canvas.height);
    base.addColorStop(0, '#555555');
    base.addColorStop(0.35, '#303030');
    base.addColorStop(0.68, '#181818');
    base.addColorStop(1, '#454545');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Два широких нейтрально-белых источника для мягких бликов.
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,0.28)';
    ctx.shadowBlur = 28;
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(145, 76, 230, 58);
    ctx.fillRect(650, 88, 220, 62);
    ctx.restore();

    const environment = new THREE.CanvasTexture(canvas);
    environment.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.SRGBColorSpace !== undefined) environment.colorSpace = THREE.SRGBColorSpace;
    environment.needsUpdate = true;
    return environment;
}

scene.environment = createNeutralHighlightEnvironment();
// Сдерживаем влияние окружения на цвет металла; поддерживается актуальными версиями Three.js.
if ('environmentIntensity' in scene) {
    scene.environmentIntensity = 0.28;
}

// ============================================================
// ⭐ СВЕТ — исходные параметры сцены восстановлены
// ============================================================
const ambientLight = new THREE.AmbientLight(0xffffff, isMobile ? 0.8 : 0.6);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, isMobile ? 1.0 : 1.2);
dirLight.position.set(5, 10, 7);
if (!isMobile) {
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(QUALITY.shadowMapSize, QUALITY.shadowMapSize);
    dirLight.shadow.radius = 2;
    dirLight.shadow.bias = -0.001;
}
scene.add(dirLight);

// ============================================================
// РЕЖИМЫ ОСВЕЩЕНИЯ: ЯРКО / ПАСМУРНО
// Сохраняем исходную схему света; окружение отвечает только за блики.
// ============================================================
const lightingModeButton = document.getElementById('lightingModeBtn');
const lightingModeStorageKey = 'memorialLightingMode';

function applyLightingMode(mode, persist = false) {
    const isCloudy = mode === 'cloudy';
    ambientLight.intensity = isMobile
        ? (isCloudy ? 1.05 : 0.95)
        : (isCloudy ? 0.95 : 0.75);
    dirLight.intensity = isMobile
        ? (isCloudy ? 0.55 : 1.15)
        : (isCloudy ? 0.65 : 1.35);

    const backgroundColor = isCloudy ? 0xd7dde3 : 0xf0f2f5;
    scene.background = new THREE.Color(backgroundColor);
    if (scene.fog) {
        scene.fog.color.setHex(backgroundColor);
        scene.fog.near = isCloudy ? 4 : 5;
        scene.fog.far = isCloudy ? 18 : 20;
    }

    if (lightingModeButton) {
        lightingModeButton.textContent = isCloudy ? '☁ Пасмурно' : '☀ Ярко';
        lightingModeButton.setAttribute('aria-pressed', String(isCloudy));
        lightingModeButton.title = isCloudy
            ? 'Переключить на яркое освещение'
            : 'Переключить на пасмурное освещение';
    }

    if (persist) {
        try {
            localStorage.setItem(lightingModeStorageKey, isCloudy ? 'cloudy' : 'bright');
        } catch (error) {
            console.warn('Не удалось сохранить режим освещения:', error);
        }
    }
}

let initialLightingMode = 'bright';
try {
    const savedLightingMode = localStorage.getItem(lightingModeStorageKey);
    if (savedLightingMode === 'cloudy' || savedLightingMode === 'bright') {
        initialLightingMode = savedLightingMode;
    }
} catch (error) {
    // Если localStorage недоступен, используем яркий режим.
}
applyLightingMode(initialLightingMode);

lightingModeButton?.addEventListener('click', () => {
    const nextMode = lightingModeButton.getAttribute('aria-pressed') === 'true'
        ? 'bright'
        : 'cloudy';
    applyLightingMode(nextMode, true);
});

// ============================================================
// ⭐ УПРАВЛЕНИЕ
// ============================================================
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.5, 0);
if (isMobile) {
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.rotateSpeed = 0.5;
    controls.zoomSpeed = 0.5;
}

// ============================================================
// ⭐ МОБИЛЬНЫЕ УЛУЧШЕНИЯ
// ============================================================
let mobileInstance = null;

function initMobileOnce() {
    if (mobileInstance) {
        console.log('✅ Мобильные улучшения уже инициализированы');
        return mobileInstance;
    }
    
    try {
		mobileInstance = new MobileImprovements({
			enableZoomReset: true,
			enableDragText: false,
			enableDragEpitaph: false
		});
        window.mobileImprovements = mobileInstance;
        console.log('✅ Мобильные улучшения загружены');
        return mobileInstance;
    } catch (error) {
        console.warn('⚠️ Мобильные улучшения не загружены:', error);
        return null;
    }
}

setTimeout(initMobileOnce, 1500);

// ============================================================
// ⭐ ЗЕМЛЯ
// ============================================================
const groundGeo = new THREE.CircleGeometry(isMobile ? 8 : 12, isMobile ? 16 : 32);

async function loadGrassTextureOptimized() {
    try {
        const response = await fetch('./textures/grass.jpg');
        if (!response.ok) throw new Error('Не удалось загрузить текстуру');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.src = url;
        await new Promise((resolve) => { img.onload = resolve; });
        
        const canvas = document.createElement('canvas');
        const size = isMobile ? 256 : 512;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(4, 4);
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        
        URL.revokeObjectURL(url);
        return texture;
    } catch(e) {
        console.warn('⚠️ Не удалось загрузить текстуру травы');
        return null;
    }
}

let groundMat;
const tempGrassTex = await loadGrassTextureOptimized();

if (tempGrassTex) {
    groundMat = new THREE.MeshStandardMaterial({ 
        map: tempGrassTex, 
        roughness: 0.8,
        metalness: 0.05
    });
} else {
    groundMat = new THREE.MeshStandardMaterial({ color: 0x5c8f5c, roughness: 1 });
}

const ground = new THREE.Mesh(groundGeo, groundMat);
// Keep the terrain visually behind the exposed construction layers of the paving.
groundMat.depthWrite = false;
ground.renderOrder = -10;
ground.rotation.x = -Math.PI / 2;
ground.position.y = 0;
if (!isMobile) ground.receiveShadow = true;
scene.add(ground);

// ============================================================
// ⭐ ГРУППЫ
// ============================================================
let monumentGroup = new THREE.Group();
scene.add(monumentGroup);

window.furniture3DManager = null;

let furnitureGroup = new THREE.Group();
scene.add(furnitureGroup);

let decalsGroup = new THREE.Group();
decalsGroup.name = 'mainDecalsGroup';
monumentGroup.add(decalsGroup); // ⭐ ВАЖНО! Добавляем в сцену
window.decalsGroup = decalsGroup; // ⭐ Делаем глобальным

let tileManager = null;
let showEnvironment = true;

// ============================================================
// ⭐ КЭШ МАТЕРИАЛОВ
// ============================================================
const materialCache = new Map();

async function getCachedMaterial(materialType) {
    const cacheKey = `${materialType}_${QUALITY.textureSize}`;
    if (materialCache.has(cacheKey)) {
        return materialCache.get(cacheKey);
    }
    
    const material = await loadPBRMaterial(materialType);
    
    if (material && material.map) {
        const originalImage = material.map.image;
        if (originalImage && originalImage.width > QUALITY.textureSize) {
            const canvas = document.createElement('canvas');
            canvas.width = QUALITY.textureSize;
            canvas.height = QUALITY.textureSize;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(originalImage, 0, 0, QUALITY.textureSize, QUALITY.textureSize);
            const newTexture = new THREE.CanvasTexture(canvas);
            newTexture.wrapS = material.map.wrapS;
            newTexture.wrapT = material.map.wrapT;
            newTexture.repeat = material.map.repeat;
            newTexture.minFilter = THREE.LinearFilter;
            newTexture.magFilter = THREE.LinearFilter;
            material.map = newTexture;
        }
    }
    
    materialCache.set(cacheKey, material);
    return material;
}

// ============================================================
// ⭐ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================
function throttle(func, delay) {
    let lastCall = 0;
    return function(...args) {
        const now = Date.now();
        if (now - lastCall >= delay) {
            lastCall = now;
            func.apply(this, args);
        }
    };
}

function debounce(func, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

function disposeObject3D(obj) {
    if (!obj) return;
    obj.traverse((child) => {
        if (child.isMesh) {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach(mat => {
                        if (mat.map) mat.map.dispose();
                        if (mat.bumpMap) mat.bumpMap.dispose();
                        if (mat.normalMap) mat.normalMap.dispose();
                        if (mat.roughnessMap) mat.roughnessMap.dispose();
                        if (mat.metalnessMap) mat.metalnessMap.dispose();
                        mat.dispose();
                    });
                } else {
                    if (child.material.map) child.material.map.dispose();
                    if (child.material.bumpMap) child.material.bumpMap.dispose();
                    if (child.material.normalMap) child.material.normalMap.dispose();
                    if (child.material.roughnessMap) child.material.roughnessMap.dispose();
                    if (child.material.metalnessMap) child.material.metalnessMap.dispose();
                    child.material.dispose();
                }
            }
        }
    });
    while(obj.children.length > 0) {
        const child = obj.children[0];
        obj.remove(child);
    }
}

if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
        if (w < 2 * r) r = w / 2;
        if (h < 2 * r) r = h / 2;
        this.moveTo(x+r, y);
        this.lineTo(x+w-r, y);
        this.quadraticCurveTo(x+w, y, x+w, y+r);
        this.lineTo(x+w, y+h-r);
        this.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
        this.lineTo(x+r, y+h);
        this.quadraticCurveTo(x, y+h, x, y+h-r);
        this.lineTo(x, y+r);
        this.quadraticCurveTo(x, y, x+r, y);
        return this;
    };
}

const decalGeometryCache = new Map();
function getDecalGeometry(width, height) {
    const key = `${width.toFixed(3)}x${height.toFixed(3)}`;
    if (!decalGeometryCache.has(key)) {
        decalGeometryCache.set(key, new THREE.PlaneGeometry(width, height));
    }
    return decalGeometryCache.get(key);
}

function toggleEnvironment(show) {
    showEnvironment = show;
    console.log('🌳 Окружение:', show ? 'Показать' : 'Скрыть');
}

function mmToMeters(mm) { return mm / 1000; }

// ============================================================
// ⭐ УПРАВЛЕНИЕ МЕБЕЛЬЮ 3D
// ============================================================
let furniture3DManager = null;

function initFurniture3D() {
    if (!window.furniture3DManager) {
        window.furniture3DManager = new Furniture3DManager(scene, camera, renderer, monumentGroup, controls);
    }
    return window.furniture3DManager;
}

setTimeout(() => {
    initFurniture3D();
}, isMobile ? 2000 : 1000);

// ============================================================
// ⭐ МАТЕРИАЛЫ
// ============================================================
const stoneMaterials = {
    granite: { color: 0x1a1a1a, roughness: 0.2, metalness: 0.05 },
    black_galaxy: { color: 0x111111, roughness: 0.15, metalness: 0.08 },
    ninimyaki: { color: 0x1a2a1a, roughness: 0.25, metalness: 0.03 },
    marble: { color: 0xf5f5f5, roughness: 0.15, metalness: 0.02 },
    red_granite: { color: 0x8b0000, roughness: 0.25, metalness: 0.05 },
    beige_granite: { color: 0xd4b896, roughness: 0.2, metalness: 0.03 },
    gray_granite: { color: 0x808080, roughness: 0.2, metalness: 0.04 }
};

const fenceMaterials = {
    black_metal: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6, metalness: 0.4 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.2, metalness: 0.9 })
};

// ============================================================
// ⭐ ТЕКСТУРНЫЙ КЭШ
// ============================================================
const textureCache = {
    front: null,
    back: null,
    lastFrontData: null,
    lastBackData: null,
    invalidateFront() { this.lastFrontData = null; },
    invalidateBack() { this.lastBackData = null; },
    needsFrontUpdate(data) {
        if (!this.lastFrontData) return true;
        return JSON.stringify(this.lastFrontData) !== JSON.stringify(data);
    },
    needsBackUpdate(data) {
        if (!this.lastBackData) return true;
        return JSON.stringify(this.lastBackData) !== JSON.stringify(data);
    }
};

// ============================================================
// ⭐ ПЕРЕМЕННЫЕ
// ============================================================
let loadedFenceModel = null,
    isFenceLoaded = false,
    loadedSteleModel = null,
    currentMode = 'rect',
    fence3DModel = null, 
    venzelModel = null,
    castingModel = null,
    isVenzelLoaded = false,
    isCastingLoaded = false;

const GLOBAL_SECTION_WIDTH = 0.25;

// ============================================================
// ⭐ TILE MANAGER
// ============================================================
function getTileManager() {
    if (!tileManager) {
        tileManager = new TileManager(scene, monumentGroup);
    }
    return tileManager;
}

function resetTileManager() {
    if (tileManager) {
        tileManager.clearTiles();
        if (tileManager.tileGroup) {
            monumentGroup.remove(tileManager.tileGroup);
        }
        tileManager = null;
    }
}

function updateTileInfo() {
    const tileInfoEl = document.getElementById('tileInfo');
    if (!tileInfoEl) return;
    
    const cols = Math.ceil(state.flowerWidth / 0.3);
    const rows = Math.ceil(state.flowerLength / 0.6);
    const finalCols = cols % 2 === 0 ? cols + 1 : cols;
    const finalRows = rows % 2 === 0 ? rows + 1 : rows;
    const perimeterTiles = 2 * finalCols + 2 * finalRows - 4;
    const totalTiles = finalCols * finalRows;
    const actualWidth = finalCols * 0.3;
    const actualLength = finalRows * 0.6;
    
    tileInfoEl.innerHTML = `
        📊 Плиток по периметру: ${perimeterTiles}
        <span style="display:block;font-size:11px;color:#666;margin-top:4px;">
            Сетка: ${finalCols}×${finalRows} (${totalTiles} плиток) | 
            Размер: ${actualWidth.toFixed(1)}×${actualLength.toFixed(1)} м
        </span>
    `;
}

// ============================================================
// ⭐ КОНФИГ ДЕКАЛЕЙ
// ============================================================
const decalConfigs = {
    'custom_stl': {
        orientation: 'vertical',
        textOffsetY: 0.1,
        photoOffsetY: 0.15,
        engravingOffsetY: 0.25,
        epitaphOffsetY: -0.1,
        backEngravingOffsetY: -0.1,
        textScale: 0.85,
        photoScale: 1.0,
        engravingScale: 1.0,
    },
    'custom_stl2': {
        orientation: 'vertical',
        textOffsetY: 0.1,
        photoOffsetY: 0.15,
        engravingOffsetY: -0.15,
        epitaphOffsetY: -0.2,
        backEngravingOffsetY: -0.2,
        textScale: 0.7,
        photoScale: 0.9,
        engravingScale: 0.9,
    },
    'custom_stl4': {
        orientation: 'horizontal',
        textOffsetY: 0.0,
        photoOffsetY: 0.0,
        engravingOffsetY: 0.0,
        epitaphOffsetY: 0.0,
        backEngravingOffsetY: 0.0,
        textScale: 0.7,
        photoScale: 0.8,
        engravingScale: 0.8,
        zOffset: 0.0,
    },
    'custom_stl3': {
        orientation: 'vertical',
        textOffsetY: 0.0,
        photoOffsetY: 0.1,
        engravingOffsetY: 0.15,
        epitaphOffsetY: -0.2,
        backEngravingOffsetY: -0.2,
        textScale: 0.8,
        photoScale: 0.9,
        engravingScale: 0.9,
    }
};

let frontDecalPosition = new THREE.Vector3(-0.05, 0.74, -0.76),
    backDecalPosition = new THREE.Vector3(-0.07, 0.64, -0.69),
    photoDecalPosition = new THREE.Vector3(-0.07, 0.64, -0.65);

// ============================================================
// ⭐ СОСТОЯНИЕ
// ============================================================
const state = {
    width: 0.6,
    height: 1.2,
    depth: 0.07,
    textureUrl: null,

    // Материал стелы — старое поле, сохраняем для совместимости
    material: 'granite',

    // Независимые материалы
    baseMaterial: 'granite',
    pedestalMaterial: 'granite',
    pedestalEnabled: true,
    borderMaterial: 'granite',
    tileMaterial: '',
    decorations: [],
    includeInstall: null,
    includeDuplicatorsInPrice: false,
    fullName: "Иванов Иван Иванович", dates: "01.01.1950 — 01.01.2026",
    epitaph: "Светлая память\nо дорогих людях", textColor: '#FFFFFF',
    flowerbedType: 'grass', photoScale: 1.0, photoOffsetX: 0, photoOffsetY: 0,
	flowerbedMode: 'flowerbed',
	graveSlabMaterial: 'granite',
	graveSlabDecorMaterial: 'marble',
    isDraggingPhoto: false, enableMoveMode: false,
    fontFamily: "Arial, sans-serif", nameFontSize: 24, datesFontSize: 24, epitaphFontSize: 24,
    photoShape: 'oval', photoWidthMm: 100, photoHeightMm: 140,
    fenceHeight: 0.6, fenceType: 'pipe',
    fenceMaterial: 'steel', fenceOffset: 0.50, fenceGateEnabled: true, fenceGateSide: 'back', gateWidth: 0.8, fenceGateOffset: 0,
    modelScale: 1.0, modelPosY: 0.31, modelMaterial: 'original', modelFontFamily: "Arial, sans-serif",
    modelFrontText: "Светлая память!\nПока получается неплохо", modelFrontFontSize: 36, frontDecalSize: 0.85,
    modelBackName: "Иванов И.И.", modelBackDates: "1950 - 2026", modelBackFontSize: 48, backDecalSize: 0.65,
    frontPosX: -0.05, frontPosY: 0.74, frontPosZ: -0.76, backPosX: -0.07, backPosY: 0.64, backPosZ: -0.69,
    modelPhotoUrl: null, modelPhotoShape: 'oval', modelPhotoWidthMm: 141, modelPhotoHeightMm: 166,
    photoPosX: -0.07, photoPosY: 0.64, photoPosZ: -0.65, photoScale3d: 1.0,
    engravings: [], 
    backEngravings: [],
    activeEngravingSide: 'front',
    isDraggingEngraving: false,
    draggedEngravingId: null,
    steleType: 'rectangle',
    enableMoveEngraving: false,
    epitaphOffsetX: 0,
    epitaphOffsetY: 0,
	burials: [],
	activeBurialId: null,
    enableMoveEpitaph: false,
    frontTextureCache: null,
    backTextureCache: null,
    frontTextureNeedsUpdate: true,
    backTextureNeedsUpdate: true,
    textOffsetX: 0,
    textOffsetY: 0,
    epitaphBlockOffsetX: 0,
    epitaphBlockOffsetY: 0,
    engravingType: '',
    engravingUrl: null,
    engravingOffsetX: 0,
    engravingOffsetY: 0.15,
    engravingScale: 1.0,
    engravingBackType: '',
    engravingBackUrl: null,
    engravingBackOffsetX: 0,
    engravingBackOffsetY: 0.20,
    engravingBackScale: 1.0,
    engravingsFront: [],
    engravingsBack: [],
    graveWidth: 0.9,
    graveLength: 1.5,
    baseHeight: 0.15,
    baseEnabled: true,
    flowerWidth: 0.6,
    flowerLength: 0.9,
	flowerLength: 0.9,
    flowerEnabled: true,
    flowerPosX: 0,
    flowerPosZ: 0,
    pathEnabled: true,
    pathMaterial: 'tile_gray',
    pathSurfaceType: 'paver',
    pathSlabMaterial: 'tile_gray',
    pathPaverMaterial: 'tile_gray',
    pathColor: '#888888',
    pathTileSize: 0.2,
    pathJointColor: '#666666',
    pathTileLayout: 'brick',
	fenceOffsetX: 0,
	fenceOffsetZ: 0,
    pathTileLayout: 'brick',
    fenceOffsetX: 0,
    fenceOffsetZ: 0,

    fenceWidth: 1.5,
    fenceLength: 2.5,
    fenceEnabled: true,
    pathEnabled: true,
    curbVisible: false,
    curbMaterial: 'granite',
    curbWidth: 0.08,
    curbHeight: 0.12,
    curbInstallEnabled: true,
    curbGateOpeningEnabled: false,
	textAbsoluteX: 0,
	textAbsoluteY: 0.6,
	epitaphAbsoluteX: 0,
	epitaphAbsoluteY: -0.2,
};

window.positionDecalsOnCustomStele = positionDecalsOnCustomStele;
window.decalsGroup = decalsGroup;
window.state = state;
initPathHandlers();
initSiteCurbHandlers();
window.controls = controls;
window.renderer = renderer;
window.monumentGroup = monumentGroup;
window.decalsGroup = decalsGroup;



const dragManagers = initDragManagers({
    state: state,
    controls: controls,
    renderer: renderer,
    camera: camera,
    scene: scene,
    monumentGroup: monumentGroup,
    decalsGroup: decalsGroup,
    onUpdate: updateScene
});

window.dragManagers = dragManagers;
console.log('✅ Drag Managers инициализированы');

// ============================================================
// ⭐ ГРАВИРОВКИ
// ============================================================
let nextEngravingId = 1;
let engravingsConfig = {};
let currentEditingEngraving = null;
let currentEditingSide = null;

async function loadEngravingsConfig() {
    try {
        const response = await fetch('./engravings/engravings.json');
        if (!response.ok) throw new Error('Не удалось загрузить гравировки');
        const data = await response.json();
        data.engravings.forEach(eng => {
            engravingsConfig[eng.id] = {
                name: eng.name,
                file: eng.file,
                defaultScale: eng.defaultScale || 1.0,
                defaultOffsetY: eng.defaultOffsetY || 0.35
            };
        });
        populateEngravingsSelect(data.engravings);
        console.log('✅ Гравировки загружены из JSON:', Object.keys(engravingsConfig).length);
    } catch (error) {
        console.error('❌ Ошибка загрузки гравировок:', error);
        engravingsConfig = {
            cross: { name: "✝️ Крест", file: "./engravings/cross.png", defaultScale: 1.0, defaultOffsetY: 0.35 }
        };
    }
}

function populateEngravingsSelect(engravingsList) {
    const mainSelect = document.getElementById('engravingSelect');
    if (mainSelect) {
        mainSelect.innerHTML = '<option value="">-- Без гравировки --</option>';
        engravingsList.forEach(eng => {
            const option = document.createElement('option');
            option.value = eng.id;
            option.textContent = eng.name;
            if (eng.defaultScale) option.dataset.defaultScale = eng.defaultScale;
            if (eng.defaultOffsetY) option.dataset.defaultOffsetY = eng.defaultOffsetY;
            mainSelect.appendChild(option);
        });
    }
    
    const frontSelect = document.getElementById('addEngravingFrontSelect');
    if (frontSelect) {
        frontSelect.innerHTML = '<option value="">-- Выберите гравировку --</option>';
        engravingsList.forEach(eng => {
            const option = document.createElement('option');
            option.value = eng.id;
            option.textContent = eng.name;
            frontSelect.appendChild(option);
        });
    }
    
    const backSelect = document.getElementById('addEngravingBackSelect');
    if (backSelect) {
        backSelect.innerHTML = '<option value="">-- Выберите гравировку --</option>';
        engravingsList.forEach(eng => {
            const option = document.createElement('option');
            option.value = eng.id;
            option.textContent = eng.name;
            backSelect.appendChild(option);
        });
    }
}

function addEngravingToFront(type) {
    if (!type || !engravingsConfig[type]) return;
    const newEngraving = {
        id: nextEngravingId++,
        type: type,
        url: engravingsConfig[type].file,
        x: (state.engravingsFront.length * 0.12) - 0.2,
        y: 0.15 + (state.engravingsFront.length * 0.18),
        scale: engravingsConfig[type].defaultScale || 1.0,
        rotation: 0
    };
    state.engravingsFront.push(newEngraving);
    updateEngravingsFrontList();
    throttledUpdate();
    showToast(`Добавлена гравировка: ${engravingsConfig[type].name}`, 'success');
}

function addEngravingToBack(type) {
    if (!type || !engravingsConfig[type]) return;
    const newEngraving = {
        id: nextEngravingId++,
        type: type,
        url: engravingsConfig[type].file,
        x: (state.engravingsBack.length * 0.12) - 0.2,
        y: 0.20 + (state.engravingsBack.length * 0.18),
        scale: engravingsConfig[type].defaultScale || 1.0,
        rotation: 0
    };
    state.engravingsBack.push(newEngraving);
    updateEngravingsBackList();
    throttledUpdate();
    showToast(`Добавлена гравировка на заднюю сторону: ${engravingsConfig[type].name}`, 'success');
}

function removeEngravingFromFront(id) {
    const index = state.engravingsFront.findIndex(e => e.id === id);
    if (index !== -1) {
        const removed = state.engravingsFront.splice(index, 1)[0];
        showToast(`Удалена гравировка: ${engravingsConfig[removed.type]?.name || removed.type}`, 'success');
        updateEngravingsFrontList();
        throttledUpdate();
    }
}

function removeEngravingFromBack(id) {
    const index = state.engravingsBack.findIndex(e => e.id === id);
    if (index !== -1) {
        const removed = state.engravingsBack.splice(index, 1)[0];
        showToast(`Удалена гравировка с задней стороны: ${engravingsConfig[removed.type]?.name || removed.type}`, 'success');
        updateEngravingsBackList();
        throttledUpdate();
    }
}

const EDITOR_MAX_Y = 1.8;

function getEditorSteleMetrics() {
    const width = parseFloat(state.width);
    const height = parseFloat(state.height);
    return {
        width: Number.isFinite(width) && width > 0 ? width : 0.6,
        height: Number.isFinite(height) && height > 0 ? height : 1.2
    };
}

function getEditorXLimit(width) {
    return Math.max(width / 2, 1.0);
}

function getEditorYLimit(height) {
    return Math.min(EDITOR_MAX_Y, Math.max(0, height));
}

function normalizeEditorY(value, height) {
    const max = getEditorYLimit(height);
    return Math.min(max, Math.max(0, Number(value) || 0));
}

function configureEngravingEditorRanges() {
    const { width, height } = getEditorSteleMetrics();
    const xLimit = getEditorXLimit(width);
    const yLimit = getEditorYLimit(height);
    const controls = [
        [document.getElementById('editorX'), -xLimit, xLimit],
        [document.getElementById('editorXInput'), -xLimit, xLimit],
        [document.getElementById('editorY'), 0, yLimit],
        [document.getElementById('editorYInput'), 0, yLimit]
    ];

    controls.forEach(([input, min, max]) => {
        if (!input) return;
        input.min = String(min);
        input.max = String(max);
    });

    return { width, height, xLimit, yLimit };
}

function setEngravingEditorPairValue(rangeId, inputId, value) {
    const range = document.getElementById(rangeId);
    const input = document.getElementById(inputId);
    if (!range || !input) return null;

    const min = parseFloat(range.min);
    const max = parseFloat(range.max);
    const numeric = Number(value);
    const clamped = Math.min(max, Math.max(min, Number.isFinite(numeric) ? numeric : min));

    range.value = String(clamped);
    input.value = String(clamped);
    return clamped;
}

function prepareEngravingEditor(eng, side) {
    currentEditingEngraving = eng;
    currentEditingSide = side;
    eng._backupX = eng.x;
    eng._backupY = eng.y;
    eng._backupScale = eng.scale;

    const { height } = configureEngravingEditorRanges();
    const editorX = Number(eng.x) || 0;
    const editorY = normalizeEditorY(eng.y, height);
    const editorScale = Number(eng.scale) || 1.0;

    const preparedX = setEngravingEditorPairValue('editorX', 'editorXInput', editorX);
    const preparedY = setEngravingEditorPairValue('editorY', 'editorYInput', editorY);
    const preparedScale = setEngravingEditorPairValue('editorScale', 'editorScaleInput', editorScale);

    document.getElementById('editorXVal').textContent = preparedX.toFixed(2);
    document.getElementById('editorYVal').textContent = preparedY.toFixed(2);
    document.getElementById('editorScaleVal').textContent = preparedScale.toFixed(2);
    document.getElementById('editorModalTitle').textContent = `✏️ Редактирование: ${engravingsConfig[eng.type]?.name || eng.type}`;
    document.getElementById('engravingEditorModal').style.display = 'flex';
}

function openEngravingEditorFront(id) {
    const eng = state.engravingsFront.find(e => e.id === id);
    if (!eng) return;
    prepareEngravingEditor(eng, 'front');
}

function openEngravingEditorBack(id) {
    const eng = state.engravingsBack.find(e => e.id === id);
    if (!eng) return;
    prepareEngravingEditor(eng, 'back');
}

function readEngravingEditorValues() {
    const editorX = parseFloat(document.getElementById('editorX').value);
    const editorY = parseFloat(document.getElementById('editorY').value);
    const editorScale = parseFloat(document.getElementById('editorScale').value);

    if (!Number.isFinite(editorX) || !Number.isFinite(editorY) || !Number.isFinite(editorScale)) {
        return null;
    }

    return {
        editorX,
        editorY,
        editorScale,
        x: editorX,
        y: editorY,
        scale: editorScale
    };
}

function applyEngravingEditorValues() {
    if (!currentEditingEngraving) return null;
    const values = readEngravingEditorValues();
    if (!values) return null;

    currentEditingEngraving.x = values.x;
    currentEditingEngraving.y = values.y;
    currentEditingEngraving.scale = values.scale;
    return values;
}

function saveEngravingEditor() {
    if (!currentEditingEngraving) return;

    const values = applyEngravingEditorValues();
    if (values) {
        document.getElementById('editorXVal').textContent = values.editorX.toFixed(2);
        document.getElementById('editorYVal').textContent = values.editorY.toFixed(2);
        document.getElementById('editorScaleVal').textContent = values.editorScale.toFixed(2);
    }

    delete currentEditingEngraving._backupX;
    delete currentEditingEngraving._backupY;
    delete currentEditingEngraving._backupScale;
    if (currentEditingSide === 'front') {
        updateEngravingsFrontList();
    } else {
        updateEngravingsBackList();
    }
    closeEngravingEditor();
    throttledUpdate();
    showToast('Гравировка обновлена', 'success');
}

function previewEngravingChange() {
    const values = applyEngravingEditorValues();
    if (!values) return;

    document.getElementById('editorXVal').textContent = values.editorX.toFixed(2);
    document.getElementById('editorYVal').textContent = values.editorY.toFixed(2);
    document.getElementById('editorScaleVal').textContent = values.editorScale.toFixed(2);

    if (currentEditingSide === 'front') {
        updateEngravingsFrontList();
    } else {
        updateEngravingsBackList();
    }
    throttledUpdate();
}

function closeEngravingEditor() {
    if (currentEditingEngraving) {
        if (currentEditingEngraving._backupX !== undefined) {
            currentEditingEngraving.x = currentEditingEngraving._backupX;
            currentEditingEngraving.y = currentEditingEngraving._backupY;
            currentEditingEngraving.scale = currentEditingEngraving._backupScale;
            delete currentEditingEngraving._backupX;
            delete currentEditingEngraving._backupY;
            delete currentEditingEngraving._backupScale;
            if (currentEditingSide === 'front') {
                updateEngravingsFrontList();
            } else {
                updateEngravingsBackList();
            }
            throttledUpdate();
        }
    }
    document.getElementById('engravingEditorModal').style.display = 'none';
    currentEditingEngraving = null;
    currentEditingSide = null;
}

function updateEngravingsFrontList() {
    const container = document.getElementById('engravingsFrontList');
    if (!container) return;
    if (state.engravingsFront.length === 0) {
        container.innerHTML = '<div style="color: #aaa; text-align: center; padding: 20px;">Нет гравировок</div>';
        return;
    }
    container.innerHTML = '';
    const { height: frontSteleHeight } = getEditorSteleMetrics();
    state.engravingsFront.forEach(eng => {
        const item = document.createElement('div');
        const displayY = normalizeEditorY(eng.y, frontSteleHeight);
        item.style.cssText = 'background: rgba(0,168,150,0.2); border-radius: 6px; padding: 8px; margin-bottom: 6px;';
        item.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <strong>${escapeHTML(engravingsConfig[eng.type]?.name || eng.type)}</strong>
                    <div style="font-size: 10px; color: #aaa;">X: ${eng.x.toFixed(2)} | Y: ${displayY.toFixed(2)} | Масштаб: ${eng.scale.toFixed(1)}</div>
                </div>
                <div style="display: flex; gap: 5px;">
                    <button class="edit-engraving-front" data-id="${eng.id}" style="background: #3498db; width: auto; padding: 4px 8px; margin: 0; border-radius: 4px; cursor: pointer;">✏️</button>
                    <button class="remove-engraving-front" data-id="${eng.id}" style="background: #e74c3c; width: auto; padding: 4px 8px; margin: 0; border-radius: 4px; cursor: pointer;">🗑️</button>
                </div>
            </div>
        `;
        container.appendChild(item);
    });
    document.querySelectorAll('.remove-engraving-front').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = parseInt(btn.dataset.id);
            removeEngravingFromFront(id);
        });
    });
    document.querySelectorAll('.edit-engraving-front').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = parseInt(btn.dataset.id);
            openEngravingEditorFront(id);
        });
    });
}

function updateEngravingsBackList() {
    const container = document.getElementById('engravingsBackList');
    if (!container) return;
    if (state.engravingsBack.length === 0) {
        container.innerHTML = '<div style="color: #aaa; text-align: center; padding: 20px;">Нет гравировок</div>';
        return;
    }
    container.innerHTML = '';
    const { height: backSteleHeight } = getEditorSteleMetrics();
    state.engravingsBack.forEach(eng => {
        const item = document.createElement('div');
        const displayY = normalizeEditorY(eng.y, backSteleHeight);
        item.style.cssText = 'background: rgba(231,76,60,0.2); border-radius: 6px; padding: 8px; margin-bottom: 6px;';
        item.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <strong>${escapeHTML(engravingsConfig[eng.type]?.name || eng.type)}</strong>
                    <div style="font-size: 10px; color: #aaa;">X: ${eng.x.toFixed(2)} | Y: ${displayY.toFixed(2)} | Масштаб: ${eng.scale.toFixed(1)}</div>
                </div>
                <div style="display: flex; gap: 5px;">
                    <button class="edit-engraving-back" data-id="${eng.id}" style="background: #3498db; width: auto; padding: 4px 8px; margin: 0; border-radius: 4px; cursor: pointer;">✏️</button>
                    <button class="remove-engraving-back" data-id="${eng.id}" style="background: #e74c3c; width: auto; padding: 4px 8px; margin: 0; border-radius: 4px; cursor: pointer;">🗑️</button>
                </div>
            </div>
        `;
        container.appendChild(item);
    });
    document.querySelectorAll('.remove-engraving-back').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = parseInt(btn.dataset.id);
            removeEngravingFromBack(id);
        });
    });
    document.querySelectorAll('.edit-engraving-back').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = parseInt(btn.dataset.id);
            openEngravingEditorBack(id);
        });
    });
}

const addEngravingFrontBtn = document.getElementById('addEngravingFrontBtn');
const addEngravingFrontSelect = document.getElementById('addEngravingFrontSelect');
if (addEngravingFrontBtn && addEngravingFrontSelect) {
    addEngravingFrontBtn.addEventListener('click', () => {
        const selectedType = addEngravingFrontSelect.value;
        if (selectedType) {
            addEngravingToFront(selectedType);
            addEngravingFrontSelect.value = '';
        } else {
            showToast('Выберите гравировку', 'error');
        }
    });
}

const addEngravingBackBtn = document.getElementById('addEngravingBackBtn');
const addEngravingBackSelect = document.getElementById('addEngravingBackSelect');
if (addEngravingBackBtn && addEngravingBackSelect) {
    addEngravingBackBtn.addEventListener('click', () => {
        const selectedType = addEngravingBackSelect.value;
        if (selectedType) {
            addEngravingToBack(selectedType);
            addEngravingBackSelect.value = '';
        } else {
            showToast('Выберите гравировку', 'error');
        }
    });
}

const editorModal = document.getElementById('engravingEditorModal');
const editorSaveBtn = document.getElementById('editorSaveBtn');
const editorCancelBtn = document.getElementById('editorCancelBtn');

function bindEngravingEditorControl(rangeId, inputId, displayId) {
    const range = document.getElementById(rangeId);
    const input = document.getElementById(inputId);
    const display = document.getElementById(displayId);
    if (!range || !input) return;

    const sync = (source) => {
        const sourceElement = source === 'range' ? range : input;
        const numeric = parseFloat(sourceElement.value);
        if (!Number.isFinite(numeric)) return;

        const min = parseFloat(range.min);
        const max = parseFloat(range.max);
        const clamped = Math.min(max, Math.max(min, numeric));

        if (source === 'range') {
            input.value = String(clamped);
        } else {
            range.value = String(clamped);
            if (numeric < min || numeric > max) {
                input.value = String(clamped);
            }
        }

        if (display) display.textContent = clamped.toFixed(2);
        previewEngravingChange();
    };

    range.addEventListener('input', () => sync('range'));
    input.addEventListener('input', () => sync('input'));
    input.addEventListener('change', () => {
        sync('input');
        const normalized = parseFloat(range.value);
        if (Number.isFinite(normalized)) input.value = String(normalized);
    });
}

bindEngravingEditorControl('editorX', 'editorXInput', 'editorXVal');
bindEngravingEditorControl('editorY', 'editorYInput', 'editorYVal');
bindEngravingEditorControl('editorScale', 'editorScaleInput', 'editorScaleVal');

if (editorSaveBtn) {
    editorSaveBtn.addEventListener('click', saveEngravingEditor);
}
if (editorCancelBtn) {
    editorCancelBtn.addEventListener('click', closeEngravingEditor);
}
if (editorModal) {
    editorModal.addEventListener('click', (e) => {
        if (e.target === editorModal) closeEngravingEditor();
    });
}

const engravingBackSelect = document.getElementById('engravingBackSelect');
if (engravingBackSelect) {
    engravingBackSelect.addEventListener('change', (e) => {
        const selectedType = e.target.value;
        state.engravingBackType = selectedType;
        if (selectedType && engravingsConfig[selectedType]) {
            state.engravingBackUrl = engravingsConfig[selectedType].file;
        } else {
            state.engravingBackUrl = null;
        }
        throttledUpdate();
        showToast(selectedType ? `Гравировка на заднюю сторону: ${engravingsConfig[selectedType]?.name || selectedType}` : 'Гравировка на задней стороне отключена', 'success');
    });
}

const engravingBackScaleRange = document.getElementById('engravingBackScale');
if (engravingBackScaleRange) {
    engravingBackScaleRange.addEventListener('input', (e) => { 
        state.engravingBackScale = parseFloat(e.target.value); 
        document.getElementById('engravingBackScaleVal').textContent = state.engravingBackScale.toFixed(1);
        throttledUpdate(); 
    });
}

const engravingBackOffsetXRange = document.getElementById('engravingBackOffsetXRange');
if (engravingBackOffsetXRange) {
    engravingBackOffsetXRange.addEventListener('input', (e) => { 
        state.engravingBackOffsetX = parseFloat(e.target.value); 
        document.getElementById('engravingBackOffsetXVal').textContent = state.engravingBackOffsetX.toFixed(2);
        throttledUpdate(); 
    });
}

const engravingBackOffsetYRange = document.getElementById('engravingBackOffsetYRange');
if (engravingBackOffsetYRange) {
    engravingBackOffsetYRange.addEventListener('input', (e) => { 
        state.engravingBackOffsetY = parseFloat(e.target.value); 
        document.getElementById('engravingBackOffsetYVal').textContent = state.engravingBackOffsetY.toFixed(2);
        throttledUpdate(); 
    });
}

loadEngravingsConfig();

// ============================================================
// ⭐ ОСНОВНЫЕ ФУНКЦИИ
// ============================================================
function getMaterialHex(k) { 
    const c = stoneMaterials[k].color; 
    return '#' + c.toString(16).padStart(6, '0'); 
}

// ============================================================
// ⭐ СОЗДАНИЕ ТЕКСТУР
// ============================================================
function createTextDecal(text, fontSize, color, fontFamily) {
    const canvas = document.createElement('canvas');
    const size = isMobile ? 256 : 512;
    canvas.width = size;
    canvas.height = size / 2;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = text.split('\n');
    const lineHeight = fontSize * 1.3;
    const totalHeight = lines.length * lineHeight;
    const startY = (canvas.height - totalHeight) / 2 + lineHeight / 2;
    const scale = isMobile ? 0.6 : 1.0;
    const actualFontSize = fontSize * scale;
    lines.forEach((line, index) => {
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = isMobile ? 3 : 6;
        ctx.shadowOffsetX = isMobile ? 1 : 2;
        ctx.shadowOffsetY = isMobile ? 1 : 2;
        ctx.font = `bold ${actualFontSize}px ${fontFamily}`;
        ctx.fillText(line, canvas.width / 2, startY + index * lineHeight);
        ctx.shadowColor = 'transparent';
        ctx.fillText(line, canvas.width / 2, startY + index * lineHeight);
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
}

function createDecalMesh(texture, width, height) {
    const geometry = getDecalGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({ 
        map: texture, 
        transparent: true, 
        depthTest: true, 
        depthWrite: false, 
        side: THREE.DoubleSide, 
        alphaTest: 0.1 
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1;
    return mesh;
}

function createEngravingDecalGroup(engraving) {
    if (!engraving || engraving.type === 'none') return null;
    const canvas = document.createElement('canvas');
    const size = isMobile ? 256 : 512;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = engraving.color || '#FFFFFF';
    ctx.strokeStyle = engraving.color || '#FFFFFF';
    ctx.lineWidth = isMobile ? 15 : 30;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cx = size / 2;
    const cy = size / 2;
    const scale = engraving.size || 1.0;
    const s = size / 512;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale * s, scale * s);
    if (engraving.type === 'cross') {
        ctx.beginPath();
        ctx.moveTo(0, -100); ctx.lineTo(0, 100);
        ctx.moveTo(-70, -40); ctx.lineTo(70, -40);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-50, 60); ctx.lineTo(50, 60);
        ctx.stroke();
    } else if (engraving.type === 'dove') {
        ctx.beginPath();
        ctx.moveTo(-80, 0);
        ctx.bezierCurveTo(-40, -60, 40, -60, 80, 0);
        ctx.bezierCurveTo(40, 40, -40, 40, -80, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(70, -30, 25, 0, Math.PI * 2);
        ctx.fill();
    } else if (engraving.type === 'heart') {
        ctx.beginPath();
        ctx.moveTo(0, 30);
        ctx.bezierCurveTo(50, -20, 50, -80, 0, -80);
        ctx.bezierCurveTo(-50, -80, -50, -20, 0, 30);
        ctx.fill();
    } else if (engraving.type === 'flower') {
        for (let i = 0; i < 6; i++) {
            ctx.rotate(Math.PI / 3);
            ctx.beginPath();
            ctx.ellipse(0, -60, 20, 40, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
    } else if (engraving.type === 'angel') {
        ctx.beginPath();
        ctx.arc(0, -40, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-60, 0); ctx.lineTo(60, 0);
        ctx.lineTo(80, 60); ctx.lineTo(-80, 60);
        ctx.fill();
    }
    ctx.restore();
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const sizeM = 0.18 * scale;
    const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 0.3,
        metalness: 0.1
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData = { isEngravingDecal: true, id: engraving.id, type: engraving.type };
    mesh.renderOrder = 10;
    return mesh;
}

function createPhotoDecal() {
    if (!state.modelPhotoUrl) return null;
    const texture = new THREE.TextureLoader().load(state.modelPhotoUrl);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    let widthMeters = mmToMeters(state.modelPhotoWidthMm);
    let heightMeters = mmToMeters(state.modelPhotoHeightMm);
    if (!widthMeters || isNaN(widthMeters) || widthMeters === 0) widthMeters = 0.141;
    if (!heightMeters || isNaN(heightMeters) || heightMeters === 0) heightMeters = 0.166;
    const shape = state.modelPhotoShape;
    const scale3d = state.photoScale3d || 1.0;
    const finalWidth = widthMeters * scale3d;
    const finalHeight = heightMeters * scale3d;
    let geometry;
    if (shape === 'circle') {
        const size = Math.min(finalWidth, finalHeight);
        geometry = new THREE.CircleGeometry(size / 2, isMobile ? 32 : 64);
    } else if (shape === 'oval') {
        geometry = new THREE.CircleGeometry(0.5, isMobile ? 32 : 64);
        geometry.scale(finalWidth, finalHeight, 1);
    } else {
        geometry = new THREE.PlaneGeometry(finalWidth, finalHeight);
    }
    const group = new THREE.Group();
    const photoMat = new THREE.MeshStandardMaterial({ 
        map: texture, 
        transparent: true, 
        side: THREE.DoubleSide, 
        roughness: 0.4, 
        metalness: 0.05 
    });
    const photoMesh = new THREE.Mesh(geometry, photoMat);
    photoMesh.renderOrder = 2;
    group.add(photoMesh);
    // frame удалён
    photoDecalPosition.set(state.photoPosX, state.photoPosY, state.photoPosZ);
    group.position.copy(photoDecalPosition);
    group.lookAt(new THREE.Vector3(photoDecalPosition.x, photoDecalPosition.y, photoDecalPosition.z + 1));
    return group;
}

function drawSingleEngravingOnCanvas(ctx, x, y, engraving) {
    if (!engraving || engraving.type === 'none') return;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = engraving.color || '#FFFFFF';
    ctx.strokeStyle = engraving.color || '#FFFFFF';
    ctx.lineWidth = 3;
    if (engraving.type === 'cross') {
        const size = 40;
        ctx.beginPath();
        ctx.moveTo(0, -size); ctx.lineTo(0, size);
        ctx.moveTo(-size * 0.6, -size * 0.2); ctx.lineTo(size * 0.6, -size * 0.2);
        ctx.stroke();
    } else if (engraving.type === 'flower') {
        const r = 20;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
            ctx.rotate(Math.PI / 3);
            ctx.moveTo(0, 0);
            ctx.lineTo(0, r);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.fillRect(-20, -20, 40, 40);
    }
    ctx.restore();
}

function createEngravingMesh(engraving) {
    if (!engraving || engraving.type === 'none') return null;
    const canvas = document.createElement('canvas');
    const size = isMobile ? 256 : 512;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = engraving.color || '#FFFFFF';
    ctx.strokeStyle = engraving.color || '#FFFFFF';
    ctx.lineWidth = isMobile ? 10 : 20;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cx = size / 2;
    const cy = size / 2;
    const scale = engraving.size || 1.0;
    const s = size / 512;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale * s, scale * s);
    if (engraving.type === 'cross') {
        ctx.beginPath();
        ctx.moveTo(0, -100); ctx.lineTo(0, 80);
        ctx.moveTo(-70, -40); ctx.lineTo(70, -40);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-50, 60); ctx.lineTo(50, 60);
        ctx.stroke();
    } else if (engraving.type === 'dove') {
        ctx.beginPath();
        ctx.moveTo(-80, 0);
        ctx.bezierCurveTo(-40, -60, 40, -60, 80, 0);
        ctx.bezierCurveTo(40, 40, -40, 40, -80, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(70, -30, 25, 0, Math.PI * 2);
        ctx.fill();
    } else if (engraving.type === 'heart') {
        ctx.beginPath();
        ctx.moveTo(0, 30);
        ctx.bezierCurveTo(50, -20, 50, -80, 0, -80);
        ctx.bezierCurveTo(-50, -80, -50, -20, 0, 30);
        ctx.fill();
    } else if (engraving.type === 'flower') {
        for (let i = 0; i < 6; i++) {
            ctx.rotate(Math.PI / 3);
            ctx.beginPath();
            ctx.ellipse(0, -60, 20, 40, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
    } else if (engraving.type === 'angel') {
        ctx.beginPath();
        ctx.arc(0, -40, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-60, 0); ctx.lineTo(60, 0);
        ctx.lineTo(80, 60); ctx.lineTo(-80, 60);
        ctx.fill();
    } else {
        ctx.fillRect(-50, -50, 100, 100);
    }
    ctx.restore();
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const sizeM = 0.2 * scale;
    const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
    const material = new THREE.MeshBasicMaterial({ 
        map: texture, 
        transparent: true, 
        side: THREE.DoubleSide, 
        depthWrite: false,
        alphaTest: 0.1
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData = { isEngraving: true, id: engraving.id };
    mesh.renderOrder = 10;
    return mesh;
}

function updateDecalsForCustomStele(steleMesh) {
    while(decalsGroup.children.length > 0) {
        const child = decalsGroup.children[0];
        disposeObject3D(child);
        decalsGroup.remove(child);
    }
    if (!steleMesh) return;
    const boundingBox = new THREE.Box3().setFromObject(steleMesh);
    const center = boundingBox.getCenter(new THREE.Vector3());
    const frontZ = boundingBox.max.z + 0.015;
    const backZ = boundingBox.min.z - 0.015;
    if ((isCustomerModuleEnabled('inscriptions') && (state.fullName.trim() || state.dates.trim()))) {
        let texture;
        if (state.frontTextureNeedsUpdate || !state.frontTextureCache) {
            texture = createFrontTexture();
            state.frontTextureCache = texture;
            state.frontTextureNeedsUpdate = false;
        } else {
            texture = state.frontTextureCache;
            texture.needsUpdate = true;
        }
        const textWidth = state.width * 0.85;
        const textHeight = state.height * 0.85;
        const textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
        const textMat = new THREE.MeshBasicMaterial({ 
            map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 
        });
        const textMesh = new THREE.Mesh(textGeo, textMat);
        textMesh.position.set(0, center.y, frontZ - 0.014);
        textMesh.renderOrder = 9;
        decalsGroup.add(textMesh);
    }
    if (state.textureUrl) {
        const loader = new THREE.TextureLoader();
        loader.load(state.textureUrl, (tex) => {
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            let w, h;
            if (state.photoShape === 'custom') {
                w = mmToMeters(state.photoWidthMm) || 0.2;
                h = mmToMeters(state.photoHeightMm) || 0.2;
            } else {
                const presetSizes = { 
                    'oval':   { w: 0.22, h: 0.28 }, 
                    'circle': { w: 0.24, h: 0.24 }, 
                    'square': { w: 0.22, h: 0.22 } 
                };
                const size = presetSizes[state.photoShape] || presetSizes.oval;
                w = size.w; h = size.h;
            }
            const scale = state.photoScale || 1.0;
            const finalW = w * scale;
            const finalH = h * scale;
            let geometry;
            if (state.photoShape === 'circle') {
                geometry = new THREE.CircleGeometry(Math.max(finalW, finalH) / 2, isMobile ? 32 : 64);
            } else if (state.photoShape === 'oval') {
                geometry = new THREE.CircleGeometry(0.5, isMobile ? 32 : 64);
                geometry.scale(finalW, finalH, 1);
            } else {
                geometry = new THREE.PlaneGeometry(finalW, finalH);
            }
            const photoMat = new THREE.MeshBasicMaterial({ 
                map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 
            });
            const photoMesh = new THREE.Mesh(geometry, photoMat);
            const photoX = state.photoOffsetX || 0; 
            const photoY = center.y + (state.photoOffsetY || 0); 
            photoMesh.position.set(photoX, photoY, frontZ - 0.013);
            photoMesh.renderOrder = 11;
            decalsGroup.add(photoMesh);
        });
    }
    if (state.engravingUrl) {
        const loader = new THREE.TextureLoader();
        loader.load(state.engravingUrl, (tex) => {
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            const sizeM = 0.22 * (state.engravingScale || 1.0);
            const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
            const engravingMat = new THREE.MeshBasicMaterial({ 
                map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05
            });
            const engravingMesh = new THREE.Mesh(geometry, engravingMat);
            const engravingX = state.engravingOffsetX || 0;
            const engravingY = center.y + (state.engravingOffsetY || 0) + 0.25;
            engravingMesh.position.set(engravingX, engravingY, frontZ - 0.014);
            engravingMesh.renderOrder = 10;
            decalsGroup.add(engravingMesh);
        });
    }
    if (state.epitaph.trim()) {
        let texture;
        if (state.backTextureNeedsUpdate || !state.backTextureCache) {
            texture = createBackTexture();
            state.backTextureCache = texture;
            state.backTextureNeedsUpdate = false;
        } else {
            texture = state.backTextureCache;
            texture.needsUpdate = true;
        }
        const textWidth = state.width * 0.85;
        const textHeight = state.height * 0.85;
        const textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
        const textMat = new THREE.MeshBasicMaterial({ 
            map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 
        });
        const textMesh = new THREE.Mesh(textGeo, textMat);
        textMesh.position.set(0, center.y + 0.1, backZ + 0.014);
        textMesh.rotation.y = Math.PI;
        textMesh.renderOrder = 9;
        decalsGroup.add(textMesh);
    }
    if (state.engravingBackUrl) {
        const loader = new THREE.TextureLoader();
        loader.load(state.engravingBackUrl, (tex) => {
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            const sizeM = 0.22 * (state.engravingBackScale || 1.0);
            const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
            const engravingMat = new THREE.MeshBasicMaterial({ 
                map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05
            });
            const engravingMesh = new THREE.Mesh(geometry, engravingMat);
            const engravingX = state.engravingBackOffsetX || 0;
            const engravingY = center.y + (state.engravingBackOffsetY || 0);
            engravingMesh.position.set(engravingX, engravingY, backZ - 0.014);
            engravingMesh.rotation.y = Math.PI;
            engravingMesh.renderOrder = 10;
            decalsGroup.add(engravingMesh);
        });
    }
    if (state.engravingsFront && state.engravingsFront.length > 0) {
        state.engravingsFront.forEach(eng => {
            const loader = new THREE.TextureLoader();
            loader.load(eng.url, (tex) => {
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                const sizeM = 0.22 * (eng.scale || 1.0);
                const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                const material = new THREE.MeshBasicMaterial({ 
                    map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05
                });
                const mesh = new THREE.Mesh(geometry, material);
                mesh.position.set(eng.x || 0, center.y + (eng.y || 0), frontZ - 0.014);
                mesh.renderOrder = 10;
                decalsGroup.add(mesh);
            });
        });
    }
    if (state.engravingsBack && state.engravingsBack.length > 0) {
        state.engravingsBack.forEach(eng => {
            const loader = new THREE.TextureLoader();
            loader.load(eng.url, (tex) => {
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                const sizeM = 0.22 * (eng.scale || 1.0);
                const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                const material = new THREE.MeshBasicMaterial({ 
                    map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05
                });
                const mesh = new THREE.Mesh(geometry, material);
                mesh.position.set(eng.x || 0, center.y + (eng.y || 0), backZ + 0.014);
                mesh.rotation.y = Math.PI;
                mesh.renderOrder = 10;
                decalsGroup.add(mesh);
            });
        });
    }
}

function updateDecals() {
    while(decalsGroup.children.length > 0) { 
        const child = decalsGroup.children[0]; 
        disposeObject3D(child); 
        decalsGroup.remove(child); 
    }
    if (currentMode !== '3d' || !loadedSteleModel) return;
    frontDecalPosition.set(state.frontPosX, state.frontPosY, state.frontPosZ);
    backDecalPosition.set(state.backPosX, state.backPosY, state.backPosZ);
    if (state.modelFrontText.trim()) {
        const t = createTextDecal(state.modelFrontText, state.modelFrontFontSize, state.textColor, state.modelFontFamily);
        const d = createDecalMesh(t, state.frontDecalSize, state.frontDecalSize * 0.5);
        d.position.copy(frontDecalPosition);
        d.lookAt(new THREE.Vector3(frontDecalPosition.x, frontDecalPosition.y, frontDecalPosition.z - 1));
        decalsGroup.add(d);
    }
    const backText = `${state.modelBackName}\n${state.modelBackDates}`;
    if (backText.trim()) {
        const t = createTextDecal(backText, state.modelBackFontSize, state.textColor, state.modelFontFamily);
        const d = createDecalMesh(t, state.backDecalSize, state.backDecalSize * 0.5);
        d.position.copy(backDecalPosition);
        d.lookAt(new THREE.Vector3(backDecalPosition.x, backDecalPosition.y, backDecalPosition.z + 1));
        decalsGroup.add(d);
    }
    const pg = createPhotoDecal();
    if (pg) decalsGroup.add(pg);
}

// ============================================================
// ⭐ СОЗДАНИЕ ТЕКСТУР (С УМЕНЬШЕННЫМ РАЗМЕРОМ)
// ============================================================
// Проверка активных разделов комплектации для отображения текста на памятнике.
function isCustomerModuleEnabled(moduleName) {
    const toggle = document.querySelector('[data-module-toggle="' + moduleName + '"]');
    return !toggle || toggle.checked;
}

function createFrontTexture() {
    const canvasSize = isMobile ? 512 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = state.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = isMobile ? 4 : 8;
    const offsetX = state.textOffsetX * canvas.width;
    const offsetY = state.textOffsetY * canvas.height;
    let currentY = isMobile ? 40 : 80 + offsetY;
    if (isCustomerModuleEnabled('inscriptions') && state.fullName.trim()) {
        const safeFullName = sanitizeText(state.fullName);
        let fontFamily = state.fontFamily;
        if (fontFamily.includes('Yermak')) fontFamily = 'Yermak';
        if (fontFamily.includes('Bodega Script')) fontFamily = 'Bodega Script';
        if (fontFamily.includes('Brusher')) fontFamily = 'Brusher';
        if (fontFamily.includes('Drevnerusskij')) fontFamily = 'Drevnerusskij';
        if (fontFamily.includes('Drina')) fontFamily = 'Drina';
        if (fontFamily.includes('DS-BroadBrush')) fontFamily = 'DS-BroadBrush';
        if (fontFamily.includes('Federico')) fontFamily = 'Federico';
        if (fontFamily.includes('Feofan')) fontFamily = 'Feofan';
        if (fontFamily.includes('Figurny')) fontFamily = 'Figurny';
        if (fontFamily.includes('Pochaevsk')) fontFamily = 'Pochaevsk';
        if (fontFamily.includes('Remeslo')) fontFamily = 'Remeslo';
        if (fontFamily.includes('Tsarevich')) fontFamily = 'Tsarevich';
        const fontSize = state.nameFontSize * (isMobile ? 0.8 : 1.5);
        ctx.font = `bold ${fontSize}px ${fontFamily}`;
        const rawLines = safeFullName.split(/\r?\n/);
        const allLines = [];
        rawLines.forEach(line => {
            if (line.includes('/')) {
                const subLines = line.split('/');
                subLines.forEach(sub => {
                    if (sub.trim()) allLines.push(sub.trim());
                });
            } else {
                if (line.trim()) allLines.push(line.trim());
            }
        });
        allLines.forEach(line => {
            ctx.fillText(line, canvas.width/2 + offsetX, currentY);
            currentY += state.nameFontSize * (isMobile ? 0.9 : 1.8);
        });
        currentY += isMobile ? 12 : 25;
    }
    if (isCustomerModuleEnabled('inscriptions') && state.dates.trim()) {
        const safeDates = sanitizeText(state.dates);
        let fontFamily = state.fontFamily;
        if (fontFamily.includes('Yermak')) {
            fontFamily = 'Yermak';
        }
        const fontSize = state.datesFontSize * (isMobile ? 0.8 : 1.3);
        ctx.font = `bold ${fontSize}px ${fontFamily}`;
        ctx.fillText(safeDates, canvas.width/2 + offsetX, currentY);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    state.frontTextureNeedsUpdate = false;
    return texture;
}

function createBackTexture() {
    const canvasSize = isMobile ? 512 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = state.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = isMobile ? 3 : 6;
    const textAreaWidthM = state.width * 0.6;
    const textAreaHeightM = state.height * 0.6;
    const pxPerMeterX = canvas.width / textAreaWidthM;
    const pxPerMeterY = canvas.height / textAreaHeightM;
    const offsetXPx = state.epitaphOffsetX * pxPerMeterX;
    const offsetYPx = state.epitaphOffsetY * pxPerMeterY;
    let currentY = isMobile ? 40 : 80 + offsetYPx;
    if (state.epitaph.trim()) {
        const safeEpitaph = sanitizeText(state.epitaph);
        const lines = safeEpitaph.split(/\r?\n|\//);
        let fontFamily = state.fontFamily;
        if (fontFamily.includes('Yermak')) fontFamily = 'Yermak';
        if (fontFamily.includes('Bodega Script')) fontFamily = 'Bodega Script';
        if (fontFamily.includes('Brusher')) fontFamily = 'Brusher';
        if (fontFamily.includes('Drevnerusskij')) fontFamily = 'Drevnerusskij';
        if (fontFamily.includes('Drina')) fontFamily = 'Drina';
        if (fontFamily.includes('DS-BroadBrush')) fontFamily = 'DS-BroadBrush';
        if (fontFamily.includes('Federico')) fontFamily = 'Federico';
        if (fontFamily.includes('Feofan')) fontFamily = 'Feofan';
        if (fontFamily.includes('Figurny')) fontFamily = 'Figurny';
        if (fontFamily.includes('Pochaevsk')) fontFamily = 'Pochaevsk';
        if (fontFamily.includes('Remeslo')) fontFamily = 'Remeslo';
        if (fontFamily.includes('Tsarevich')) fontFamily = 'Tsarevich';
        const fontSize = state.epitaphFontSize * (isMobile ? 0.8 : 1.2);
        lines.forEach(line => {
            if (line.trim()) {
                ctx.font = `bold ${fontSize}px ${fontFamily}`;
                ctx.fillText(line.trim(), canvas.width/2 + offsetXPx, currentY);
                currentY += state.epitaphFontSize * (isMobile ? 0.9 : 1.5);
            }
        });
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    state.backTextureNeedsUpdate = false;
    return texture;
}

// ============================================================
// ⭐ ЗАГРУЗКА МОДЕЛЕЙ
// ============================================================
const gltfLoader = new GLTFLoader();
document.getElementById('loading-msg').style.display = 'none';

const fenceAssetLoadPromises = new Map();

function loadFenceAsset(key, url, getModel, setModel, successMessage, afterLoad) {
    const existingModel = getModel();
    if (existingModel) return Promise.resolve(existingModel);

    const pendingLoad = fenceAssetLoadPromises.get(key);
    if (pendingLoad) return pendingLoad;

    const loadPromise = new Promise((resolve, reject) => {
        gltfLoader.load(url, (gltf) => {
            const model = gltf.scene;
            model.traverse((child) => {
                if (child.isMesh) {
                    child.castShadow = !isMobile;
                    child.receiveShadow = !isMobile;
                }
            });

            setModel(model);
            if (typeof afterLoad === 'function') afterLoad(model);
            console.log(successMessage);
            resolve(model);
        }, undefined, (error) => {
            fenceAssetLoadPromises.delete(key);
            console.error(`Ошибка загрузки ${url}:`, error);
            reject(error);
        });
    });

    fenceAssetLoadPromises.set(key, loadPromise);
    return loadPromise;
}

function loadFenceGateModel() {
    return loadFenceAsset(
        'fence-gate',
        './models/gates/fence_gate.glb',
        () => window.fenceGateModel,
        model => { window.fenceGateModel = model; },
        '✅ Калитка для Вензеля и Литья загружена'
    );
}

function loadLittleGateModel() {
    return loadFenceAsset(
        'little-gate',
        './models/gates/litle.glb',
        () => window.litleGateModel,
        model => { window.litleGateModel = model; },
        '✅ Калитка для 3D-ограды загружена'
    );
}

// Оставляем общий загрузчик для совместимости с возможными внешними вызовами.
function loadGateModels() {
    return Promise.all([loadFenceGateModel(), loadLittleGateModel()]);
}

function loadFence3DModel() {
    return loadFenceAsset(
        'fence-3d',
        './models/fence/11.glb',
        () => window.fence3DModel,
        model => {
            fence3DModel = model;
            window.fence3DModel = model;
        },
        '✅ 3D модель оградки 11.glb загружена',
        () => updateFence3DMaterials()
    );
}

function loadVenzelModel() {
    return loadFenceAsset(
        'venzel',
        './models/fence/rozetka2.glb',
        () => window.venzelModel,
        model => {
            venzelModel = model;
            window.venzelModel = model;
            isVenzelLoaded = true;
        },
        '✅ Модель вензеля загружена и сохранена в window.venzelModel'
    );
}

function loadCastingModel() {
    return loadFenceAsset(
        'casting',
        './fence_section.glb',
        () => window.castingModel,
        model => {
            castingModel = model;
            window.castingModel = model;
            isCastingLoaded = true;
        },
        '✅ Модель литья fence_section.glb загружена'
    );
}

async function ensureFenceModelsForState(currentState) {
    if (!currentState || !currentState.fenceEnabled || currentState.fenceType === 'none') {
        return;
    }

    const loads = [];

    if (currentState.fenceType === 'model_3d') {
        loads.push(loadFence3DModel());
    } else if (currentState.fenceType === 'casting') {
        loads.push(loadCastingModel());
    } else if (currentState.fenceType === 'venzel') {
        loads.push(loadVenzelModel());
    }

    if (currentState.fenceGateEnabled !== false && currentState.fenceGateSide && currentState.fenceGateSide !== 'none') {
        if (currentState.fenceType === 'venzel' || currentState.fenceType === 'casting') {
            loads.push(loadFenceGateModel());
        } else if (currentState.fenceType === 'model_3d') {
            loads.push(loadLittleGateModel());
        }
    }

    await Promise.all(loads.map(load => load.catch(error => {
        console.error('Не удалось подготовить модель выбранной ограды:', error);
        return null;
    })));
}

function updateFence3DMaterials() {
    if (!fence3DModel) return;
    const material = fenceMaterials[state.fenceMaterial];
    fence3DModel.traverse((child) => {
        if (child.isMesh) {
            if (child.material) { 
                if (Array.isArray(child.material)) child.material.forEach(mat => mat.dispose()); 
                else child.material.dispose(); 
            }
            child.material = material.clone();
            child.castShadow = !isMobile;
            child.receiveShadow = !isMobile;
        }
    });
}

function loadSteleModel(file) {
    if (loadedSteleModel) { 
        disposeObject3D(loadedSteleModel); 
        monumentGroup.remove(loadedSteleModel); 
        loadedSteleModel = null; 
    }
    while(decalsGroup.children.length > 0) { 
        const child = decalsGroup.children[0]; 
        disposeObject3D(child); 
        decalsGroup.remove(child); 
    }
    const url = URL.createObjectURL(file);
    const loadingMsg = document.getElementById('loading-msg');
    loadingMsg.style.display = 'block'; 
    loadingMsg.innerText = 'Загрузка модели стелы...';
    gltfLoader.load(url, (gltf) => {
        loadedSteleModel = gltf.scene;
        if (state.modelMaterial !== 'original') {
            const matProps = stoneMaterials[state.modelMaterial];
            const newMaterial = new THREE.MeshStandardMaterial(matProps);
            loadedSteleModel.traverse((child) => { 
                if (child.isMesh) { 
                    if (child.material) child.material.dispose(); 
                    child.material = newMaterial.clone(); 
                    child.castShadow = !isMobile; 
                    child.receiveShadow = !isMobile; 
                } 
            });
        } else { 
            loadedSteleModel.traverse((child) => { 
                if (child.isMesh) { 
                    child.castShadow = !isMobile; 
                    child.receiveShadow = !isMobile; 
                } 
            }); 
        }
        updateSteleModelPosition(); 
        monumentGroup.add(loadedSteleModel); 
        updateDecals(); 
        throttledUpdate();
        loadingMsg.style.display = 'none'; 
        URL.revokeObjectURL(url);
    }, undefined, (error) => { 
        console.error(error); 
        loadingMsg.innerText = 'Ошибка загрузки модели!'; 
        setTimeout(() => loadingMsg.style.display = 'none', 3000); 
        URL.revokeObjectURL(url); 
    });
}

function updateSteleModelPosition() {
    if (!loadedSteleModel) return;
    const baseH = 0.2; 
    const baseL = state.flowerLength;
    const stelePosZ = -(baseL / 2 - state.depth / 2 - 0.05);
    loadedSteleModel.position.set(0, baseH + state.modelPosY, stelePosZ);
    loadedSteleModel.scale.set(state.modelScale, state.modelScale, state.modelScale);
}

// ============================================================
// ⭐ ЛОГИКА ЗАБОРА (ИСПРАВЛЕННАЯ)
// ============================================================


// ============================================================
// ⭐ ОГРАДКА (С НОВЫМИ РАЗМЕРАМИ И ОТКЛЮЧЕНИЕМ)
// ============================================================

function createFence(targetGroup) {
    // ⭐ 1. Проверяем, включена ли оградка
    if (!state.fenceEnabled) return;
    if (state.fenceType === 'none' && state.fenceGateSide === 'none') return;
    
    const fenceGroup = new THREE.Group();
    fenceGroup.userData.isFence = true;
    
    // ⭐ 2. Берем размеры из новых ползунков
    const totalWidth = state.fenceWidth || 1.5;
    const totalLength = state.fenceLength || 2.5;
    const halfW = totalWidth / 2;
    const halfL = totalLength / 2;
    
    const corners = [
        new THREE.Vector3(-halfW, 0, -halfL),
        new THREE.Vector3(halfW, 0, -halfL),
        new THREE.Vector3(halfW, 0, halfL),
        new THREE.Vector3(-halfW, 0, halfL)
    ];
    
    const sides = [
        { start: corners[0], end: corners[1], name: 'front' },
        { start: corners[1], end: corners[2], name: 'right' },
        { start: corners[2], end: corners[3], name: 'back' },
        { start: corners[3], end: corners[0], name: 'left' }
    ];
    
    sides.forEach(side => {
        let isGate = false;
        if (state.fenceGateSide === 'front' && side.name === 'front') isGate = true;
        if (state.fenceGateSide === 'right' && side.name === 'right') isGate = true;
        if (state.fenceGateSide === 'back' && side.name === 'back') isGate = true;
        if (state.fenceGateSide === 'left' && side.name === 'left') isGate = true;
        
        if (isGate && state.fenceGateSide !== 'none') {
            createSideWithGate(side.start, side.end, side.name, fenceGroup);
        } else {
            createSolidSide(side.start, side.end, side.name, fenceGroup);
        }
    });
    
    targetGroup.add(fenceGroup);
}


// Вспомогательная функция (она уже была в вашем коде, оставляем как есть)
function placeSmallSection(position, direction, modelSource, is3DModel = false, fenceGroup) {
    if (!modelSource) return;
    const clone = modelSource.clone();
    const material = fenceMaterials[state.fenceMaterial];
    clone.traverse((child) => {
        if (child.isMesh) {
            if (child.material) child.material.dispose();
            child.material = material.clone();
            child.castShadow = !isMobile;
        }
    });
    const scaleY = state.fenceHeight / 0.5; 
    clone.scale.set(1.0, scaleY, 1.0);
    clone.position.copy(position);
    clone.position.y = (state.fenceHeight / 2);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(1, 0, 0), 
        direction
    );
    clone.quaternion.copy(quaternion);
    if (is3DModel) {
        clone.rotateY(Math.PI / 2); 
    }
    fenceGroup.add(clone);
}

function placeSectionModel(pStart, pEnd, heightScale, is3DModel = false, fenceGroup) {
    let sourceModel;
    if (state.fenceType === 'casting') {
        sourceModel = castingModel;
    } else if (is3DModel) {
        sourceModel = fence3DModel;
    } else {
        sourceModel = loadedFenceModel;
    }
    if (!sourceModel) {
        console.warn("Модель для placeSectionModel не загружена!", state.fenceType);
        return;
    }
    const clone = sourceModel.clone();
    const material = fenceMaterials[state.fenceMaterial];
    clone.traverse((child) => {
        if (child.isMesh) {
            if (child.material) child.material.dispose();
            child.material = material.clone();
            child.castShadow = !isMobile;
            child.receiveShadow = !isMobile;
        }
    });
    const midPoint = pStart.clone().add(pEnd).multiplyScalar(0.5);
    const distance = pStart.distanceTo(pEnd);
    const modelBaseWidth = 1.0; 
    clone.scale.set(distance / modelBaseWidth, heightScale/1.5, 1.0);
    clone.position.copy(midPoint);
    clone.position.y = (state.fenceHeight / 4);
    const direction = new THREE.Vector3().subVectors(pEnd, pStart).normalize();
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(1, 0, 0), 
        direction
    );
    clone.quaternion.copy(quaternion);
    if (is3DModel) {
        clone.rotateY(Math.PI / 2); 
    }
    fenceGroup.add(clone);
}


function createSolidSide(pStart, pEnd, sideName, fenceGroup) {
    const totalLength = pStart.distanceTo(pEnd);
    if (totalLength < 0.3) return;
    const direction = pEnd.clone().sub(pStart).normalize();
    
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, state.fenceHeight, 0.08), fenceMaterials[state.fenceMaterial]);
    leftPost.position.copy(pStart);
    leftPost.position.y = state.fenceHeight / 2;
    leftPost.castShadow = !isMobile;
    fenceGroup.add(leftPost);
    
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, state.fenceHeight, 0.08), fenceMaterials[state.fenceMaterial]);
    rightPost.position.copy(pEnd);
    rightPost.position.y = state.fenceHeight / 2;
    rightPost.castShadow = !isMobile;
    fenceGroup.add(rightPost);
    
    if (state.fenceType === 'casting') {
        let numSections = Math.round(totalLength / 1.0); 
        if (numSections < 1) numSections = 1;
        const actualSectionWidth = totalLength / numSections;
        const heightScale = state.fenceHeight / 0.5; 
        for (let i = 0; i < numSections; i++) {
            const sectionStart = pStart.clone().add(direction.clone().multiplyScalar(i * actualSectionWidth));
            const sectionEnd = pStart.clone().add(direction.clone().multiplyScalar((i + 1) * actualSectionWidth));
            placeSectionModel(sectionStart, sectionEnd, heightScale, false, fenceGroup);
        }
        return; 
    }
    
    let stepWidth = GLOBAL_SECTION_WIDTH; 
    let numSections = Math.floor(totalLength / stepWidth); 
    const remainder = totalLength - (numSections * stepWidth);
    if (remainder > (stepWidth * 0.3)) {
        numSections++;
    }
    if (numSections < 1) numSections = 1;
    const actualStep = totalLength / numSections;
    
    if (state.fenceType === 'venzel' || state.fenceType === 'model_3d') {
        createProfileBars(pStart, pEnd, fenceGroup);
    }
    
    for (let i = 0; i < numSections; i++) {
        const centerPos = pStart.clone().add(direction.clone().multiplyScalar((i * actualStep) + (actualStep / 2)));
        if (state.fenceType === 'venzel') {
             placeSmallSection(centerPos, direction, venzelModel, false, fenceGroup);
        } 
        else if (state.fenceType === 'model_3d') {
            placeSmallSection(centerPos, direction, fence3DModel, true, fenceGroup);
        } 
        else if (state.fenceType === 'pipe') {
             createPipeSection(pStart, pEnd, fenceGroup);
             break; 
        } 
        else if (state.fenceType === 'chain') {
             createChainSection(pStart, pEnd, fenceGroup);
            break; 
        }
    }
}


function createProfileBars(pStart, pEnd, fenceGroup) {
    const material = fenceMaterials[state.fenceMaterial];
    const radius = 0.015;
    const topStart = new THREE.Vector3(pStart.x, state.fenceHeight - 0.05, pStart.z);
    const topEnd = new THREE.Vector3(pEnd.x, state.fenceHeight - 0.05, pEnd.z);
    createBar(topStart, topEnd, radius, material, fenceGroup);
    const botStart = new THREE.Vector3(pStart.x, 0.05, pStart.z);
    const botEnd = new THREE.Vector3(pEnd.x, 0.05, pEnd.z);
    createBar(botStart, botEnd, radius, material, fenceGroup);
}

function createBar(p1, p2, radius, material, fenceGroup) {
    const dist = p1.distanceTo(p2);
    if (dist < 0.01) return;
    const geo = new THREE.CylinderGeometry(radius, radius, dist, isMobile ? 6 : 8);
    const mesh = new THREE.Mesh(geo, material);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    mesh.position.copy(mid);
    mesh.lookAt(p2);
    mesh.rotateX(Math.PI / 2);
    mesh.castShadow = !isMobile;
    fenceGroup.add(mesh);
}

function createChainSection(pStart, pEnd, fenceGroup) {
    const linkGeo = new THREE.TorusGeometry(0.04, 0.008, isMobile ? 6 : 8, isMobile ? 12 : 16);
    const segmentDist = pStart.distanceTo(pEnd);
    const count = Math.floor(segmentDist / 0.08);
    const material = fenceMaterials[state.fenceMaterial];
    for(let k=0; k<count; k++) {
        const t = k / count;
        const sag = Math.sin(t * Math.PI) * 0.05;
        const lx = pStart.x + (pEnd.x - pStart.x) * t;
        const lz = pStart.z + (pEnd.z - pStart.z) * t;
        const ly = state.fenceHeight - 0.05 - sag;
        const link = new THREE.Mesh(linkGeo, material);
        link.position.set(lx, ly, lz);
        link.rotation.y = -Math.atan2(pEnd.z - pStart.z, pEnd.x - pStart.x);
        link.castShadow = !isMobile;
        fenceGroup.add(link);
    }
}

function createPipeSection(pStart, pEnd, fenceGroup) {
    const material = fenceMaterials[state.fenceMaterial];
    const radius = 0.015;
    const topStart = new THREE.Vector3(pStart.x, state.fenceHeight - 0.08, pStart.z);
    const topEnd = new THREE.Vector3(pEnd.x, state.fenceHeight - 0.08, pEnd.z);
    createBar(topStart, topEnd, radius, material, fenceGroup);
    const botStart = new THREE.Vector3(pStart.x, 0.12, pStart.z);
    const botEnd = new THREE.Vector3(pEnd.x, 0.12, pEnd.z);
    createBar(botStart, botEnd, radius, material, fenceGroup);
}

function createSideWithGate(pStart, pEnd, sideName, fenceGroup) {
    const totalLength = pStart.distanceTo(pEnd);
    const gateWidth = parseFloat(state.gateWidth) || 0.8;
    if (gateWidth >= totalLength) {
        createSolidSide(pStart, pEnd, sideName, fenceGroup);
        return;
    }
    const remainingLength = totalLength - gateWidth;
    const halfRemaining = remainingLength / 2;
    const direction = pEnd.clone().sub(pStart).normalize();
    const gateStartPoint = pStart.clone().add(direction.clone().multiplyScalar(halfRemaining));
    const gateEndPoint = gateStartPoint.clone().add(direction.clone().multiplyScalar(gateWidth));
    if (halfRemaining > 0.2) {
        createSolidSide(pStart, gateStartPoint, sideName + '_left', fenceGroup);
    } else if (halfRemaining > 0.05) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, state.fenceHeight, 0.06), fenceMaterials[state.fenceMaterial]);
        post.position.copy(gateStartPoint);
        post.position.y = state.fenceHeight / 2;
        post.castShadow = !isMobile;
        fenceGroup.add(post);
    }
    if (halfRemaining > 0.2) {
        createSolidSide(gateEndPoint, pEnd, sideName + '_right', fenceGroup);
    } else if (halfRemaining > 0.05) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, state.fenceHeight, 0.06), fenceMaterials[state.fenceMaterial]);
        post.position.copy(gateEndPoint);
        post.position.y = state.fenceHeight / 2;
        post.castShadow = !isMobile;
        fenceGroup.add(post);
    }
    const gatePostGeo = new THREE.BoxGeometry(0.08, state.fenceHeight, 0.08);
    const gp1 = new THREE.Mesh(gatePostGeo, fenceMaterials[state.fenceMaterial]);
    gp1.position.copy(gateStartPoint);
    gp1.position.y = state.fenceHeight / 2;
    gp1.castShadow = !isMobile;
    fenceGroup.add(gp1);
    const gp2 = new THREE.Mesh(gatePostGeo, fenceMaterials[state.fenceMaterial]);
    gp2.position.copy(gateEndPoint);
    gp2.position.y = state.fenceHeight / 2;
    gp2.castShadow = !isMobile;
    fenceGroup.add(gp2);
}


// ============================================================
// ⭐ ФУНКЦИИ ПРИВЯЗКИ К РАЗМЕРУ ПЛИТКИ
// ============================================================
const TILE_SIZE = 0.3;

function snapToTile(value) {
    return Math.round(value / 0.3) * 0.3;
}

// ============================================================
// ⭐ ТЕКСТУРЫ (ОПТИМИЗИРОВАННЫЕ)
// ============================================================
async function createBottomTexture(materialType) {
    const texWidth = isMobile ? 256 : 512;
    const texHeight = isMobile ? 256 : 512;
    const canvas = document.createElement('canvas');
    canvas.width = texWidth;
    canvas.height = texHeight;
    const ctx = canvas.getContext('2d');
    const materialColors = {
        'granite': '#1a1a1a',
        'black_galaxy': '#111111',
        'ninimyaki': '#1a2a1a',
        'marble': '#e8e8e8',
        'red_granite': '#8b0000',
        'beige_granite': '#d4b896',
        'gray_granite': '#808080',
    };
    ctx.fillStyle = materialColors[materialType] || '#1a1a1a';
    ctx.fillRect(0, 0, texWidth, texHeight);
    addStoneTextureToCanvas(ctx, texWidth, texHeight);
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
}

async function createUnifiedTextureWithJoints(
    graveWidth,
    graveLength,
    height,
    materialType,
    flowerWidth,
    flowerLength
) {
    const texWidth = isMobile ? 1024 : 4096;
    const texHeight = isMobile ? 1024 : 4096;
    const canvas = document.createElement('canvas');
    canvas.width = texWidth;
    canvas.height = texHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let baseImage = null;
    try {
        const textureType = getTextureTypeFromMaterial(materialType);
        const pbrMaterial = await loadPBRMaterial(textureType);
        if (pbrMaterial && pbrMaterial.map && pbrMaterial.map.image) {
            baseImage = pbrMaterial.map.image;
        }
    } catch(e) {}
    if (baseImage) {
        ctx.drawImage(baseImage, 0, 0, texWidth, texHeight);
        addLightNoise(ctx, texWidth, texHeight);
    } else {
        const materialColors = {
            'granite': '#1a1a1a',
            'black_galaxy': '#111111',
            'ninimyaki': '#1a2a1a',
            'marble': '#e8e8e8',
            'red_granite': '#8b0000',
            'beige_granite': '#d4b896',
            'gray_granite': '#808080',
        };
        ctx.fillStyle = materialColors[materialType] || '#1a1a1a';
        ctx.fillRect(0, 0, texWidth, texHeight);
        addStoneTextureToCanvas(ctx, texWidth, texHeight);
    }
    const TILE_WIDTH = 0.3;
    const TILE_HEIGHT = 0.6;
    let avgBrightness = 0.5;
    try {
        const imageData = ctx.getImageData(0, 0, 100, 100);
        const data = imageData.data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
            const brightness = (data[i] * 0.299 + data[i+1] * 0.587 + data[i+2] * 0.114);
            sum += brightness;
        }
        avgBrightness = sum / (data.length / 4) / 255;
    } catch(e) {}
    let jointColor, jointShadow;
    if (avgBrightness > 0.5) {
        jointColor = '#333333';
        jointShadow = '#666666';
    } else {
        jointColor = '#cccccc';
        jointShadow = '#999999';
    }
    const scaleX = texWidth / graveWidth;
    const scaleY = texHeight / graveLength;
    let flowerLeft = 0, flowerRight = 0, flowerTop = 0, flowerBottom = 0;
    let hasFlower = flowerWidth > 0 && flowerLength > 0;
    if (hasFlower) {
        const halfW = flowerWidth / 2;
        const halfL = flowerLength / 2;
        flowerLeft = (-halfW) * scaleX + texWidth / 2;
        flowerRight = (halfW) * scaleX + texWidth / 2;
        flowerTop = (-halfL) * scaleY + texHeight / 2;
        flowerBottom = (halfL) * scaleY + texHeight / 2;
    }
    const cols = Math.ceil(graveWidth / TILE_WIDTH);
    for (let col = 1; col < cols; col++) {
        const x = (col * TILE_WIDTH - graveWidth / 2) * scaleX + texWidth / 2;
        const inFlowerZone = hasFlower && x > flowerLeft && x < flowerRight;
        if (!inFlowerZone) {
            drawJointWithShadow(ctx, x, 0, x, texHeight, jointColor, jointShadow, isMobile ? 2 : 3);
        } else {
            drawJointWithShadow(ctx, x, 0, x, flowerTop, jointColor, jointShadow, isMobile ? 2 : 3);
            drawJointWithShadow(ctx, x, flowerBottom, x, texHeight, jointColor, jointShadow, isMobile ? 2 : 3);
        }
    }
    const rows = Math.ceil(graveLength / TILE_HEIGHT);
    for (let row = 1; row < rows; row++) {
        const y = (row * TILE_HEIGHT - graveLength / 2) * scaleY + texHeight / 2;
        const inFlowerZone = hasFlower && y > flowerTop && y < flowerBottom;
        if (!inFlowerZone) {
            drawJointWithShadow(ctx, 0, y, texWidth, y, jointColor, jointShadow, isMobile ? 2 : 3);
        } else {
            drawJointWithShadow(ctx, 0, y, flowerLeft, y, jointColor, jointShadow, isMobile ? 2 : 3);
            drawJointWithShadow(ctx, flowerRight, y, texWidth, y, jointColor, jointShadow, isMobile ? 2 : 3);
        }
    }
    ctx.strokeStyle = jointColor;
    ctx.lineWidth = isMobile ? 4 : 6;
    ctx.beginPath();
    ctx.moveTo(3, 3);
    if (hasFlower) {
        ctx.lineTo(flowerLeft, 3);
        ctx.moveTo(flowerRight, 3);
        ctx.lineTo(texWidth - 3, 3);
    } else {
        ctx.lineTo(texWidth - 3, 3);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3, texHeight - 3);
    if (hasFlower) {
        ctx.lineTo(flowerLeft, texHeight - 3);
        ctx.moveTo(flowerRight, texHeight - 3);
        ctx.lineTo(texWidth - 3, texHeight - 3);
    } else {
        ctx.lineTo(texWidth - 3, texHeight - 3);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3, 3);
    if (hasFlower) {
        ctx.lineTo(3, flowerTop);
        ctx.moveTo(3, flowerBottom);
        ctx.lineTo(3, texHeight - 3);
    } else {
        ctx.lineTo(3, texHeight - 3);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(texWidth - 3, 3);
    if (hasFlower) {
        ctx.lineTo(texWidth - 3, flowerTop);
        ctx.moveTo(texWidth - 3, flowerBottom);
        ctx.lineTo(texWidth - 3, texHeight - 3);
    } else {
        ctx.lineTo(texWidth - 3, texHeight - 3);
    }
    ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = !isMobile;
    texture.anisotropy = isMobile ? 1 : 4;
    return texture;
}

async function createSideTexture(graveWidth, graveLength, height, materialType) {
    const texWidth = isMobile ? 1024 : 2048;
    const texHeight = isMobile ? 512 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = texWidth;
    canvas.height = texHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let baseImage = null;
    try {
        const textureType = getTextureTypeFromMaterial(materialType);
        const pbrMaterial = await loadPBRMaterial(textureType);
        if (pbrMaterial && pbrMaterial.map && pbrMaterial.map.image) {
            baseImage = pbrMaterial.map.image;
        }
    } catch(e) {}
    if (baseImage) {
        const imgAspect = baseImage.width / baseImage.height;
        const canvasAspect = texWidth / texHeight;
        let drawWidth, drawHeight;
        let offsetX = 0, offsetY = 0;
        if (imgAspect > canvasAspect) {
            drawWidth = texWidth;
            drawHeight = texWidth / imgAspect;
            offsetY = (texHeight - drawHeight) / 2;
        } else {
            drawHeight = texHeight;
            drawWidth = texHeight * imgAspect;
            offsetX = (texWidth - drawWidth) / 2;
        }
        ctx.drawImage(baseImage, offsetX, offsetY, drawWidth, drawHeight);
        addLightNoise(ctx, texWidth, texHeight);
    } else {
        const materialColors = {
            'granite': '#1a1a1a',
            'black_galaxy': '#111111',
            'ninimyaki': '#1a2a1a',
            'marble': '#e8e8e8',
            'red_granite': '#8b0000',
            'beige_granite': '#d4b896',
            'gray_granite': '#808080',
        };
        ctx.fillStyle = materialColors[materialType] || '#1a1a1a';
        ctx.fillRect(0, 0, texWidth, texHeight);
        addStoneTextureToCanvas(ctx, texWidth, texHeight);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = !isMobile;
    texture.anisotropy = isMobile ? 1 : 4;
    return texture;
}

function drawJointWithShadow(ctx, x1, y1, x2, y2, color, shadowColor, width) {
    ctx.strokeStyle = shadowColor;
    ctx.lineWidth = width;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(x1 + 1, y1 + 1);
    ctx.lineTo(x2 + 1, y2 + 1);
    ctx.stroke();
    ctx.globalAlpha = 1.0;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}

function addLightNoise(ctx, width, height) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const intensity = isMobile ? 4 : 6;
    for (let i = 0; i < data.length; i += 4) {
        const noise = (Math.random() - 0.5) * intensity;
        data[i] = Math.max(0, Math.min(255, data[i] + noise));
        data[i+1] = Math.max(0, Math.min(255, data[i+1] + noise));
        data[i+2] = Math.max(0, Math.min(255, data[i+2] + noise));
    }
    ctx.putImageData(imageData, 0, 0);
}

function addStoneTextureToCanvas(ctx, width, height) {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const intensity = isMobile ? 12 : 15;
    for (let i = 0; i < data.length; i += 4) {
        const noise1 = (Math.random() - 0.5) * intensity;
        const grainX = Math.floor(Math.random() * 10);
        const grainY = Math.floor(Math.random() * 10);
        const grainNoise = (grainX + grainY) / 20 - 0.5;
        const totalNoise = noise1 + grainNoise * 20;
        data[i] = Math.max(0, Math.min(255, data[i] + totalNoise));
        data[i+1] = Math.max(0, Math.min(255, data[i+1] + totalNoise));
        data[i+2] = Math.max(0, Math.min(255, data[i+2] + totalNoise));
    }
    ctx.putImageData(imageData, 0, 0);
}

// ============================================================
// ⭐ ДОРОЖКА (ТОЧНЫЙ РАЗМЕР)
// ============================================================

async function createPathBetweenGraveAndFence() {
    if (!state.pathEnabled) return null;
    
    const totalWidth = state.fenceWidth || 1.5;
    const totalLength = state.fenceLength || 2.5;
    
    // ⭐ Дорожка чуть больше оградки (по 1 см с каждой стороны), чтобы не было зазора.
    const extra = 0.01; 
    const outerHalfW = totalWidth / 2 + extra;
    const outerHalfL = totalLength / 2 + extra;
    
    const shape = new THREE.Shape();
    shape.moveTo(-outerHalfW, -outerHalfL);
    shape.lineTo(outerHalfW, -outerHalfL);
    shape.lineTo(outerHalfW, outerHalfL);
    shape.lineTo(-outerHalfW, outerHalfL);
    shape.closePath();
    
    const geometry = new THREE.ShapeGeometry(shape);
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    
    // Правильно рассчитываем UV-координаты для текстуры
    if (pos && uv) {
        let minX = Infinity, minY = Infinity;
        let maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
        const rangeX = maxX - minX;
        const rangeY = maxY - minY;
        if (rangeX > 0 && rangeY > 0) {
            for (let i = 0; i < pos.count; i++) {
                const x = pos.getX(i);
                const y = pos.getY(i);
                uv.setXY(i, (x - minX) / rangeX, (y - minY) / rangeY);
            }
            uv.needsUpdate = true;
        }
    }
    
    // Считываем актуальный выбор прямо из интерфейса перед созданием 3D-покрытия.
    // Это не даёт старому состоянию проекта подменить выбранную тротуарную плитку брусчаткой.
    const surfaceSelect = document.getElementById('pathSurfaceType');
    const liveSurfaceType = surfaceSelect?.value || state.pathSurfaceType || 'paver';
    const liveMaterial = liveSurfaceType === 'slab'
        ? (document.getElementById('slabMaterial')?.value || state.pathSlabMaterial || 'tile_gray')
        : (document.getElementById('pathMaterial')?.value || state.pathPaverMaterial || state.pathMaterial || 'tile_gray');
    state.pathSurfaceType = liveSurfaceType;
    state.pathMaterial = liveMaterial;

    let material;
    const isTile = state.pathMaterial && state.pathMaterial.startsWith('tile_');
    
    if (isTile) {
        const isSlab = state.pathSurfaceType === 'slab';
        const slabFormat = state.pathSlabFormat || 'square300';
        const texture = isSlab
            ? createSlabTexture(slabFormat, state.pathMaterial, state.pathJointColor || '#666666')
            : await createPavingTexture(0.2, state.pathMaterial, state.pathJointColor || '#666666');
        // Для плитки повторяем модуль 1,2×1,2 м; для брусчатки — 0,4×0,4 м.
        const repeatModule = isSlab
            ? (slabFormat === 'old_city' ? 0.48 : (slabFormat === 'square500' ? 1.0 : 1.2))
            : 0.4;
        const repeatX = totalWidth / repeatModule;
        const repeatY = totalLength / repeatModule;
        if (texture) {
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.RepeatWrapping;
            texture.repeat.set(repeatX, repeatY);
        }
        material = new THREE.MeshStandardMaterial({
            map: texture || null,
            roughness: 0.6,
            metalness: 0.05,
            side: THREE.DoubleSide,
        });
    } else {
        const fallbackColors = {
            'gravel': 0x888888,
            'grass': 0x4caf50,
            'sand': 0xf4e4a0,
            'marble_chips': 0xf5f5f5,
            'flowers': 0x7cb342,
        };
        let texture = null;
        if (['grass', 'gravel', 'marble_chips', 'sand', 'flowers'].includes(state.pathMaterial)) {
            texture = await loadFlowerbedTexture(state.pathMaterial);
        }
        material = new THREE.MeshStandardMaterial({
            map: texture || null,
            color: texture ? null : (fallbackColors[state.pathMaterial] || 0x888888),
            roughness: 0.7,
            metalness: 0.05,
            side: THREE.DoubleSide,
        });
    }
    
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.001;
    mesh.receiveShadow = !isMobile;
    mesh.castShadow = false;
    mesh.userData.isPath = true;
    
    return mesh;
}

// ============================================================
// ⭐ ТЕКСТУРА БРУСЧАТКИ
// ============================================================
// Отдельная раскладка тротуарной плитки: физические размеры привязаны к модулю 1,2 м.
function createSlabTexture(format, tileType, jointColor) {
    const mobile = isMobile;
    const size = mobile ? 768 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    const colors = {
        tile_black:'#303030', tile_gray:'#929292', tile_beige:'#c8b99a',
        tile_dark:'#484848', tile_light:'#d0d0cc', tile_red:'#96534b',
        tile_marble:'#aaa69c', tile_brown:'#765b49'
    };
    const base = new THREE.Color(colors[tileType] || colors.tile_gray);
    const joint = jointColor || '#514e49';
    // Braer «Ландхаус»: модуль 480 мм для камней 240×160, 160×160 и 80×160 мм.
    const isOldCity = format === 'old_city';
    const moduleMm = isOldCity ? 480 : (format === 'square500' ? 1000 : 1200);
    const px = size / moduleMm;
    const gap = mobile ? 5 : 6;
    ctx.fillStyle = joint;
    ctx.fillRect(0, 0, size, size);
    const hash = (x, y, salt = 0) => {
        const v = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
        return v - Math.floor(v);
    };
    const paintTile = (x, y, w, h, seed) => {
        const shade = 0.88 + hash(seed, Math.floor(x), 13) * 0.22;
        const rgb = [base.r, base.g, base.b].map(v => Math.max(0, Math.min(255, Math.round(v * 255 * shade))));
        const inset = gap / 2;
        const rx = x + inset, ry = y + inset, rw = Math.max(1, w - gap), rh = Math.max(1, h - gap);
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        ctx.fillRect(rx + 1, ry + 2, rw, rh);
        const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
        grad.addColorStop(0, 'rgb(' + rgb.map(v=>Math.min(255,v+13)).join(',') + ')');
        grad.addColorStop(0.48, 'rgb(' + rgb.join(',') + ')');
        grad.addColorStop(1, 'rgb(' + rgb.map(v=>Math.max(0,v-17)).join(',') + ')');
        ctx.fillStyle = grad;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
        // Мелкая минеральная неоднородность, не меняющая основной цвет камня.
        const specks = Math.max(10, Math.round(rw * rh / 900));
        for (let n = 0; n < specks; n++) {
            const sx = rx + hash(seed, n, 31) * rw;
            const sy = ry + hash(seed, n, 47) * rh;
            const alpha = 0.025 + hash(seed, n, 59) * 0.07;
            ctx.fillStyle = hash(seed, n, 71) > 0.5
                ? 'rgba(255,255,255,' + alpha + ')'
                : 'rgba(0,0,0,' + alpha + ')';
            ctx.fillRect(sx, sy, 1 + hash(seed,n,83) * 2, 1 + hash(seed,n,97) * 2);
        }
    };
    if (isOldCity) {
        // BRAER «Ландхаус», модуль 480×480 мм. Варианты размеров:
        // 240×160, 160×160, 80×160 мм или смешанный комплект.
        const u = 80 * px;
        // Только малый формат 80×160 мм. Рисунок — смещённая раскладка.
        const tiles = [];
        for (let y = 0; y < 6; y += 2) {
            const offset = (y / 2) % 2;
            for (let x = -1; x < 6; x++) {
                tiles.push([x + offset, y, 1, 2]);
            }
        }
        tiles.forEach((tile, index) => {
            paintTile(tile[0] * u, tile[1] * u, tile[2] * u, tile[3] * u, index + 1);
        });
    } else if (format === 'stone') {
        // Камень природной формы: соседние ячейки Вороного имеют общие, неразорванные швы.
        const count = 4, step = size / count, points = [];
        const rand = (x,y) => hash(x,y,113);
        for (let ty=-1; ty<=1; ty++) for (let tx=-1; tx<=1; tx++) {
            for (let gy=0; gy<count; gy++) for (let gx=0; gx<count; gx++) {
                points.push({
                    x:(gx+0.5+(rand(gx+tx*count,gy+ty*count)-0.5)*0.55)*step+tx*size,
                    y:(gy+0.5+(rand(gx+tx*count+37,gy+ty*count+61)-0.5)*0.55)*step+ty*size,
                    gx,gy,tx,ty
                });
            }
        }
        const clip=(poly,nx,ny,limit)=>{
            const out=[];
            for(let i=0;i<poly.length;i++){
                const p=poly[i],q=poly[(i+1)%poly.length];
                const dp=p.x*nx+p.y*ny-limit,dq=q.x*nx+q.y*ny-limit;
                if(dp<=0) out.push(p);
                if((dp<0&&dq>0)||(dp>0&&dq<0)){
                    const t=dp/(dp-dq);
                    out.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
                }
            }
            return out;
        };
        for(const p of points){
            if(p.tx!==0||p.ty!==0) continue;
            let poly=[{x:0,y:0},{x:size,y:0},{x:size,y:size},{x:0,y:size}];
            for(const q of points){
                if(q===p||!poly.length) continue;
                const nx=q.x-p.x,ny=q.y-p.y;
                poly=clip(poly,nx,ny,(q.x*q.x+q.y*q.y-p.x*p.x-p.y*p.y)/2);
            }
            if(poly.length<3) continue;
            const shade=0.82+rand(p.gx+p.tx*count,p.gy+p.ty*count+7)*0.32;
            const rgb=[base.r,base.g,base.b].map(v=>Math.max(0,Math.min(255,Math.round(v*255*shade))));
            const cx=poly.reduce((v,a)=>v+a.x,0)/poly.length,cy=poly.reduce((v,a)=>v+a.y,0)/poly.length;
            const grad=ctx.createLinearGradient(cx-step*.55,cy-step*.55,cx+step*.55,cy+step*.55);
            grad.addColorStop(0,'rgb('+rgb.map(v=>Math.min(255,v+20)).join(',')+')');
            grad.addColorStop(.55,'rgb('+rgb.join(',')+')');
            grad.addColorStop(1,'rgb('+rgb.map(v=>Math.max(0,v-24)).join(',')+')');
            ctx.beginPath();ctx.moveTo(poly[0].x,poly[0].y);
            for(let i=1;i<poly.length;i++)ctx.lineTo(poly[i].x,poly[i].y);
            ctx.closePath();ctx.fillStyle=grad;ctx.fill();
            ctx.strokeStyle='rgba(0,0,0,0.42)';ctx.lineWidth=gap+1;ctx.lineJoin='round';ctx.stroke();
            ctx.strokeStyle='rgba(255,255,255,0.20)';ctx.lineWidth=1;ctx.stroke();
            // Лёгкие природные прожилки и минеральные точки внутри каждой плиты.
            ctx.save();ctx.clip();
            for(let n=0;n<18;n++){
                const x=rand(p.gx+n,p.gy+31)*size,y=rand(p.gx+71,p.gy+n+17)*size;
                ctx.fillStyle='rgba(255,255,255,'+(0.025+rand(n,p.gx)*.045)+')';
                ctx.beginPath();ctx.arc(x,y,1+rand(n,p.gy)*2,0,Math.PI*2);ctx.fill();
            }
            ctx.restore();
        }
    } else if (format === 'square500') {
        const u=500*px;for(let y=0;y<size;y+=u)for(let x=0;x<size;x+=u)paintTile(x,y,u,u,Math.round(x+y));
    } else if (format === 'rectangle') {
        const w=200*px,h=100*px;for(let row=0,y=0;y<size;row++,y+=h)for(let x=-(row%2?w/2:0);x<size;x+=w)paintTile(x,y,w,h,row+Math.round(x/w));
    } else {
        const u=300*px;for(let y=0;y<size;y+=u)for(let x=0;x<size;x+=u)paintTile(x,y,u,u,Math.round(x+y));
    }
    const texture=new THREE.CanvasTexture(canvas);
    texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.RepeatWrapping;
    texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
    texture.anisotropy=mobile?1:4;
    texture.needsUpdate=true;
    return texture;
}

function createPavingTexture(tileSize, tileType, jointColor) {
    const texWidth = isMobile ? 256 : 512;
    const texHeight = isMobile ? 256 : 512;
    const canvas = document.createElement('canvas');
    canvas.width = texWidth;
    canvas.height = texHeight;
    const ctx = canvas.getContext('2d');
    const colors = {tile_black:'#2a2a2a',tile_gray:'#8a8a8a',tile_beige:'#c4b89a',tile_dark:'#3a3a3a',tile_light:'#c8c8c8',tile_marble:'#e8e8e0',tile_red:'#8b2a2a',tile_brown:'#6b4a3a',tile_blue:'#3a5a7a',tile_green:'#4a7a4a'};
    const baseColor = colors[tileType] || '#8a8a8a';
    const jointPx = isMobile ? 3 : 4;
    const unit = isMobile ? 64 : 128; // 200 мм
    const half = unit / 2; // 100 мм
    ctx.fillStyle = jointColor || '#666666';
    ctx.fillRect(0,0,texWidth,texHeight);
    const draw = (x,y,w,h) => {
        const brightness = 0.9 + Math.random()*0.2;
        const c = new THREE.Color(baseColor);
        const rgb = [c.r,c.g,c.b].map(v=>Math.round(Math.min(255,v*255*brightness)));
        const px=x+jointPx/2, py=y+jointPx/2, pw=w-jointPx, ph=h-jointPx;
        ctx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
        ctx.fillRect(px,py,pw,ph);
        addStoneNoiseToTile(ctx,px,py,pw,ph);
    };
    // 400×400 мм: два квадрата 200×200 и четыре прямоугольника 200×100.
    const module = unit*2;
    for(let y=0;y<texHeight;y+=module) for(let x=0;x<texWidth;x+=module){
        draw(x,y,unit,unit);
        draw(x+unit,y,unit,half); draw(x+unit,y+half,unit,half);
        draw(x,y+unit,unit,unit);
        draw(x+unit,y+unit,unit,half); draw(x+unit,y+unit+half,unit,half);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter=THREE.LinearFilter; texture.magFilter=THREE.LinearFilter;
    texture.anisotropy=isMobile?1:2;
    return Promise.resolve(texture);
}

function addStoneNoiseToTile(ctx, x, y, w, h) {
    if (w < 2 || h < 2) return;
    try {
        let imageData;
        try {
            imageData = ctx.getImageData(
                Math.round(x), 
                Math.round(y), 
                Math.round(w), 
                Math.round(h),
                { willReadFrequently: true }
            );
        } catch(e) {
            imageData = ctx.getImageData(
                Math.round(x), 
                Math.round(y), 
                Math.round(w), 
                Math.round(h)
            );
        }
        const data = imageData.data;
        const intensity = isMobile ? 6 : 10;
        for (let i = 0; i < data.length; i += 4) {
            const noise = (Math.random() - 0.5) * intensity;
            data[i] = Math.max(0, Math.min(255, data[i] + noise));
            data[i+1] = Math.max(0, Math.min(255, data[i+1] + noise));
            data[i+2] = Math.max(0, Math.min(255, data[i+2] + noise));
        }
        ctx.putImageData(imageData, Math.round(x), Math.round(y));
    } catch(e) {}
}

function addTileShadow(ctx, x, y, w, h) {
    const gradient = ctx.createLinearGradient(x, y, x + w, y);
    gradient.addColorStop(0, 'rgba(0,0,0,0.05)');
    gradient.addColorStop(0.3, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.7, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.05)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, w, h);
    const gradient2 = ctx.createLinearGradient(x, y, x, y + h);
    gradient2.addColorStop(0, 'rgba(0,0,0,0.05)');
    gradient2.addColorStop(0.3, 'rgba(0,0,0,0)');
    gradient2.addColorStop(0.7, 'rgba(0,0,0,0)');
    gradient2.addColorStop(1, 'rgba(0,0,0,0.05)');
    ctx.fillStyle = gradient2;
    ctx.fillRect(x, y, w, h);
}

async function createTileTexture(width, length, tileSize, tileColor, jointColor) {
    const texWidth = isMobile ? 1024 : 2048;
    const texHeight = isMobile ? 1024 : 2048;
    const canvas = document.createElement('canvas');
    canvas.width = texWidth;
    canvas.height = texHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = jointColor || '#444444';
    ctx.fillRect(0, 0, texWidth, texHeight);
    const cols = Math.ceil(width / tileSize);
    const rows = Math.ceil(length / tileSize);
    const scaleX = texWidth / width;
    const scaleY = texHeight / length;
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const x = (col * tileSize + tileSize / 2 - width / 2) * scaleX + texWidth / 2;
            const y = (row * tileSize + tileSize / 2 - length / 2) * scaleY + texHeight / 2;
            const w = tileSize * scaleX - 3;
            const h = tileSize * scaleY - 3;
            ctx.fillStyle = tileColor || '#888888';
            ctx.fillRect(x - w/2, y - h/2, w, h);
            addStoneNoiseToTile(ctx, x - w/2, y - h/2, w, h);
        }
    }
    ctx.strokeStyle = jointColor || '#444444';
    ctx.lineWidth = 2;
    for (let col = 1; col < cols; col++) {
        const x = (col * tileSize - width / 2) * scaleX + texWidth / 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, texHeight);
        ctx.stroke();
    }
    for (let row = 1; row < rows; row++) {
        const y = (row * tileSize - length / 2) * scaleY + texHeight / 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(texWidth, y);
        ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = !isMobile;
    return texture;
}


// ============================================================
// ⭐ СОЗДАНИЕ ТЕКСТУР ДЛЯ ПРЯМОУГОЛЬНЫХ СТЕЛ С УЧЁТОМ СМЕЩЕНИЙ
// ============================================================

function createFrontTextureWithOffset() {
    const canvas = document.createElement('canvas');
    const isMobile = window.innerWidth < 768;
    const canvasSize = isMobile ? 512 : 1024;
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    const ctx = canvas.getContext('2d');
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = state.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = isMobile ? 4 : 8;
    
    const offsetX = state.textOffsetX * canvas.width * 0.4;
    const offsetY = state.textOffsetY * canvas.height * 0.4;
    
    let currentY = 80 + offsetY;
    
    if (isCustomerModuleEnabled('inscriptions') && state.fullName.trim()) {
        const safeFullName = sanitizeText(state.fullName);
        let fontFamily = state.fontFamily;
        if (fontFamily.includes('Yermak')) fontFamily = 'Yermak';
        else if (fontFamily.includes('Bodega Script')) fontFamily = 'Bodega Script';
        else if (fontFamily.includes('Brusher')) fontFamily = 'Brusher';
        else if (fontFamily.includes('Drevnerusskij')) fontFamily = 'Drevnerusskij';
        else if (fontFamily.includes('Drina')) fontFamily = 'Drina';
        else if (fontFamily.includes('DS-BroadBrush')) fontFamily = 'DS-BroadBrush';
        else if (fontFamily.includes('Federico')) fontFamily = 'Federico';
        else if (fontFamily.includes('Feofan')) fontFamily = 'Feofan';
        else if (fontFamily.includes('Figurny')) fontFamily = 'Figurny';
        else if (fontFamily.includes('Pochaevsk')) fontFamily = 'Pochaevsk';
        else if (fontFamily.includes('Remeslo')) fontFamily = 'Remeslo';
        else if (fontFamily.includes('Tsarevich')) fontFamily = 'Tsarevich';
        
        const fontSize = state.nameFontSize * (isMobile ? 0.8 : 1.5);
        ctx.font = `bold ${fontSize}px ${fontFamily}`;
        
        const rawLines = safeFullName.split(/\r?\n/);
        const allLines = [];
        rawLines.forEach(line => {
            if (line.includes('/')) {
                const subLines = line.split('/');
                subLines.forEach(sub => {
                    if (sub.trim()) allLines.push(sub.trim());
                });
            } else {
                if (line.trim()) allLines.push(line.trim());
            }
        });
        
        allLines.forEach(line => {
            ctx.fillText(line, canvas.width/2 + offsetX, currentY);
            currentY += state.nameFontSize * (isMobile ? 0.9 : 1.8);
        });
        currentY += isMobile ? 12 : 25;
    }
    
    if (isCustomerModuleEnabled('inscriptions') && state.dates.trim()) {
        const safeDates = sanitizeText(state.dates);
        let fontFamily = state.fontFamily;
        if (fontFamily.includes('Yermak')) fontFamily = 'Yermak';
        const fontSize = state.datesFontSize * (isMobile ? 0.8 : 1.3);
        ctx.font = `bold ${fontSize}px ${fontFamily}`;
        ctx.fillText(safeDates, canvas.width/2 + offsetX, currentY);
    }
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
}

function createBackTextureWithOffset() {
    const canvas = document.createElement('canvas');
    const isMobile = window.innerWidth < 768;
    const canvasSize = isMobile ? 512 : 1024;
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    const ctx = canvas.getContext('2d');
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = state.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = isMobile ? 3 : 6;
    
    const offsetX = state.epitaphOffsetX * canvas.width * 0.4;
    const offsetY = state.epitaphOffsetY * canvas.height * 0.4;
    
    let currentY = 80 + offsetY;
    
    if (state.epitaph.trim()) {
        const safeEpitaph = sanitizeText(state.epitaph);
        const lines = safeEpitaph.split(/\r?\n|\//);
        let fontFamily = state.fontFamily;
        if (fontFamily.includes('Yermak')) fontFamily = 'Yermak';
        else if (fontFamily.includes('Bodega Script')) fontFamily = 'Bodega Script';
        else if (fontFamily.includes('Brusher')) fontFamily = 'Brusher';
        else if (fontFamily.includes('Drevnerusskij')) fontFamily = 'Drevnerusskij';
        else if (fontFamily.includes('Drina')) fontFamily = 'Drina';
        else if (fontFamily.includes('DS-BroadBrush')) fontFamily = 'DS-BroadBrush';
        else if (fontFamily.includes('Federico')) fontFamily = 'Federico';
        else if (fontFamily.includes('Feofan')) fontFamily = 'Feofan';
        else if (fontFamily.includes('Figurny')) fontFamily = 'Figurny';
        else if (fontFamily.includes('Pochaevsk')) fontFamily = 'Pochaevsk';
        else if (fontFamily.includes('Remeslo')) fontFamily = 'Remeslo';
        else if (fontFamily.includes('Tsarevich')) fontFamily = 'Tsarevich';
        
        const fontSize = state.epitaphFontSize * (isMobile ? 0.8 : 1.2);
        ctx.font = `bold ${fontSize}px ${fontFamily}`;
        
        lines.forEach(line => {
            if (line.trim()) {
                ctx.fillText(line.trim(), canvas.width/2 + offsetX, currentY);
                currentY += state.epitaphFontSize * (isMobile ? 0.9 : 1.5);
            }
        });
    }
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
}

// ============================================================
// ⭐ ОБНОВЛЕНИЕ СЦЕНЫ (ПОЛНАЯ ВЕРСИЯ)
// ============================================================

// let sceneUpdateTimeout = null;
// let isSceneUpdating = false;

// async function updateSceneReal() {
    // ⭐ ПРОВЕРКА: ЕСЛИ ВКЛЮЧЕН РЕЖИМ ДУБЛЕРА
    // if (window._isDuplicatorMode || window._disableAutoMonument) {
        // if (!window._forceMainUpdate) {
            // console.log('⏭️ updateScene пропущена (режим дублера)');
            // return;
        // }
    // }
    
    // if (window.multiMonumentManager && window.multiMonumentManager.currentMode === 'duplicator') {
        // if (!window._forceMainUpdate) {
            // console.log('⏭️ updateScene пропущена (режим дублера)');
            // return;
        // }
    // }
    
    // if (isSceneUpdating) {
        // console.log('⏳ updateScene уже выполняется');
        // return;
    // }
    // isSceneUpdating = true;
    
    // try {
        // ============================================================
        // ⭐ 4. УДАЛЯЕМ СТАРЫЕ ОБЪЕКТЫ (КРОМЕ ДУБЛЕРОВ И СПЕЦИАЛЬНЫХ ГРУПП)
        // ============================================================
        // const childrenToRemove = [];
        // monumentGroup.children.forEach(child => {
            // ⭐ НЕ УДАЛЯЕМ ГРУППУ ДУБЛЕРОВ
            // if (child.userData && child.userData.isMonumentGroup) {
                // return;
            // }
            // ⭐ НЕ УДАЛЯЕМ СПЕЦИАЛЬНЫЕ ГРУППЫ
            // if (child !== loadedSteleModel && child !== decalsGroup && child !== furnitureGroup) {
                // childrenToRemove.push(child);
            // }
        // });
        // childrenToRemove.forEach(obj => {
            // disposeObject3D(obj);
            // monumentGroup.remove(obj);
        // });

        // ============================================================
        // ⭐ 5. ПОЛУЧАЕМ ПАРАМЕТРЫ ИЗ STATE
        // ============================================================
        // let graveWidth = state.graveWidth;
        // let graveLength = state.graveLength;
        // const baseH = state.baseHeight;
        // let flowerWidth = state.flowerEnabled ? state.flowerWidth : 0;
        // let flowerLength = state.flowerEnabled ? state.flowerLength : 0;
        
        // Корректировка размеров цветника
        // if (flowerWidth > graveWidth - 0.3) {
            // flowerWidth = Math.max(0.3, graveWidth - 0.3);
            // state.flowerWidth = flowerWidth;
            // document.getElementById('flowerWidth').value = flowerWidth;
            // document.getElementById('flowerWidthVal').textContent = flowerWidth.toFixed(2) + ' м';
        // }
        // if (flowerLength > graveLength - 0.3) {
            // flowerLength = Math.max(0.3, graveLength - 0.3);
            // state.flowerLength = flowerLength;
            // document.getElementById('flowerLength').value = flowerLength;
            // document.getElementById('flowerLengthVal').textContent = flowerLength.toFixed(2) + ' м';
        // }
        
        // Обновляем информацию об отступах
        // const offsetX = (graveWidth - flowerWidth) / 2;
        // const offsetZ = (graveLength - flowerLength) / 2;
        // const offsetInfo = document.getElementById('offsetInfo');
        // if (offsetInfo) {
            // offsetInfo.textContent = 
                // `${offsetX.toFixed(2)} м (по ширине) × ${offsetZ.toFixed(2)} м (по длине)`;
        // }
        // const graveArea = document.getElementById('graveArea');
        // if (graveArea) {
            // graveArea.textContent = (graveWidth * graveLength).toFixed(2);
        // }
        // const isTileSelected = state.flowerbedType && state.flowerbedType.startsWith('tile_');

        // ============================================================
        // ⭐ 6. СОЗДАНИЕ ОСНОВАНИЯ
        // ============================================================
        // const baseGeo = new THREE.BoxGeometry(graveWidth, baseH, graveLength);
        // const flowerW = state.flowerEnabled ? state.flowerWidth : 0;
        // const flowerL = state.flowerEnabled ? state.flowerLength : 0;
        // const baseTexture = await createUnifiedTextureWithJoints(
            // graveWidth,
            // graveLength,
            // baseH,
            // state.material,
            // flowerW,
            // flowerL
        // );
        // const baseMat = new THREE.MeshStandardMaterial({
            // map: baseTexture,
            // roughness: 0.6,
            // metalness: 0.05,
        // });
        // const baseMesh = new THREE.Mesh(baseGeo, baseMat);
        // baseMesh.position.y = baseH / 2;
        // baseMesh.castShadow = !isMobile;
        // baseMesh.receiveShadow = !isMobile;
        // monumentGroup.add(baseMesh);

        // ============================================================
        // ⭐ 7. ГРУППА ДЛЯ ОГРАДКИ И ДОРОЖКИ
        // ============================================================
        // const fenceAndPathGroup = new THREE.Group();
        // fenceAndPathGroup.userData.isFenceAndPath = true;

        // ============================================================
        // ⭐ 8. ДОРОЖКА
        // ============================================================
        // const pathMesh = await createPathBetweenGraveAndFence();
        // if (pathMesh) {
            // fenceAndPathGroup.add(pathMesh);
        // }

        // ============================================================
        // ⭐ 9. ЦВЕТНИК
        // ============================================================
        // if (state.flowerEnabled && flowerWidth > 0.05 && flowerLength > 0.05) {
            // if (!isTileSelected) {
                // const flowerBedGeo = new THREE.PlaneGeometry(flowerWidth, flowerLength);
                // const flowerbedTexture = await loadFlowerbedTexture(state.flowerbedType);
                // const flowerColor = state.flowerColor || '#4caf50';
                // let flowerMat;
                // if (flowerbedTexture) {
                    // flowerMat = new THREE.MeshStandardMaterial({
                        // map: flowerbedTexture,
                        // roughness: 0.7,
                        // metalness: 0.05
                    // });
                // } else {
                    // const fallbackColors = {
                        // grass: 0x4caf50,
                        // gravel: 0x888888,
                        // marble_chips: 0xf5f5f5,
                        // red_gravel: 0xcd5c5c,
                        // blue_gravel: 0x4682b4,
                        // black_gravel: 0x333333,
                        // sand: 0xf4e4a0,
                        // flowers: 0x7cb342,
                        // moss: 0x5d8c3e
                    // };
                    // flowerMat = new THREE.MeshStandardMaterial({ 
                        // color: fallbackColors[state.flowerbedType] || flowerColor, 
                        // roughness: 0.8 
                    // });
                // }
                // const flowerBed = new THREE.Mesh(flowerBedGeo, flowerMat);
                // flowerBed.rotation.x = -Math.PI / 2;
                // flowerBed.position.set(0, baseH + 0.005, 0);
                // flowerBed.receiveShadow = !isMobile;
                // monumentGroup.add(flowerBed);
            // } else {
                // const manager = getTileManager();
                // const materialColors = {
                    // 'granite': '#1a1a1a',
                    // 'black_galaxy': '#111111',
                    // 'ninimyaki': '#1a2a1a',
                    // 'marble': '#f5f5f5',
                    // 'red_granite': '#8b0000',
                    // 'beige_granite': '#d4b896',
                    // 'gray_granite': '#808080',
                // };
                // const tileColor = materialColors[state.material] || '#1a1a1a';
                // const tileColors = {
                    // 'tile_gray': '#9e9e9e',
                    // 'tile_dark': '#424242',
                    // 'tile_light': '#d4d4d4',
                    // 'tile_marble': '#f5f5f0',
                    // 'tile_beige': '#d4c4a8',
                    // 'tile_red': '#8b1a1a',
                    // 'tile_black': '#1a1a1a',
                // };
                // const finalTileColor = tileColors[state.flowerbedType] || tileColor;
                // const layout = document.getElementById('tileLayout')?.value || 'auto';
                // const direction = document.getElementById('tileDirection')?.value || 'lengthwise';
                // const fillCenter = document.getElementById('tileFillCenter')?.checked !== false;
                // const gridInfo = manager.updateTileLayout(flowerWidth, flowerLength, {
                    // tileColor: finalTileColor,
                    // gapColor: '#444444',
                    // layout: layout,
                    // direction: direction,
                    // fillCenter: fillCenter,
                    // centerColor: '#4caf50',
                    // centerType: 'grass',
                    // perimeterOnly: true
                // });
                // manager.setPosition(0, baseH + 0.005, 0);
                // updateTileInfo(flowerWidth, flowerLength);
            // }
        // }

        // ============================================================
        // ⭐ 10. СТЕЛА
        // ============================================================
        // let steleObj;
        // if (state.steleType === 'rectangle') {
            // Прямоугольная стела
            // steleObj = Rectangle.createMesh(state.width, state.height, state.depth, state.material);
            // monumentGroup.add(steleObj);
            // steleObj.position.y = baseH + (state.height / 2);
            // steleObj.position.z = -(graveLength / 2 - state.depth / 2 - 0.05);
            
            // if (state.width > 0.3 && state.height > 0.8) {
                // window._currentRectangleStele = steleObj;
                // console.log('🟦 СОЗДАНА ОСНОВНАЯ ПРЯМОУГОЛЬНАЯ СТЕЛА:', {
                    // width: state.width,
                    // height: state.height,
                    // depth: state.depth,
                    // position: steleObj.position
                // });
            // } else {
                // console.log('📏 Пропущен маленький объект (не основная стела):', {
                    // width: state.width,
                    // height: state.height
                // });
            // }
            
            // Очищаем старые декали
            // while(decalsGroup.children.length > 0) {
                // const child = decalsGroup.children[0];
                // disposeObject3D(child);
                // decalsGroup.remove(child);
            // }
            
            // const center = steleObj.position;
            // const frontZ = center.z + state.depth / 2 + 0.015;
            // const backZ = center.z - state.depth / 2 - 0.015;
            
            // Передняя сторона (ФИО + Даты)
            // if ((isCustomerModuleEnabled('inscriptions') && (state.fullName.trim() || state.dates.trim()))) {
                // let texture;
                // if (state.frontTextureNeedsUpdate || !state.frontTextureCache) {
                    // texture = createFrontTextureWithOffset();
                    // state.frontTextureCache = texture;
                    // state.frontTextureNeedsUpdate = false;
                // } else {
                    // texture = state.frontTextureCache;
                // }
                
                // const textWidth = state.width * 0.85;
                // const textHeight = state.height * 0.85;
                // const textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
                // const textMat = new THREE.MeshBasicMaterial({ 
                    // map: texture, 
                    // transparent: true, 
                    // side: THREE.DoubleSide, 
                    // depthWrite: false, 
                    // alphaTest: 0.05 
                // });
                // const textMesh = new THREE.Mesh(textGeo, textMat);
                // textMesh.position.set(0, center.y, frontZ - 0.015);
                // textMesh.renderOrder = 9;
                // decalsGroup.add(textMesh);
            // }
            
            // Фото
            // if (state.textureUrl) {
                // const loader = new THREE.TextureLoader();
                // loader.load(state.textureUrl, (tex) => {
                    // tex.minFilter = THREE.LinearFilter;
                    // tex.magFilter = THREE.LinearFilter;
                    // let w, h;
                    // if (state.photoShape === 'custom') {
                        // w = mmToMeters(state.photoWidthMm) || 0.2;
                        // h = mmToMeters(state.photoHeightMm) || 0.2;
                    // } else {
                        // const presetSizes = { 
                            // 'oval':   { w: 0.22, h: 0.28 }, 
                            // 'circle': { w: 0.24, h: 0.24 }, 
                            // 'square': { w: 0.22, h: 0.22 } 
                        // };
                        // const size = presetSizes[state.photoShape] || presetSizes.oval;
                        // w = size.w;
                        // h = size.h;
                    // }
                    // const scale = state.photoScale || 1.0;
                    // const finalW = w * scale;
                    // const finalH = h * scale;
                    // let geometry;
                    // if (state.photoShape === 'circle') {
                        // geometry = new THREE.CircleGeometry(Math.max(finalW, finalH) / 2, isMobile ? 32 : 64);
                    // } else if (state.photoShape === 'oval') {
                        // geometry = new THREE.CircleGeometry(0.5, isMobile ? 32 : 64);
                        // geometry.scale(finalW, finalH, 1);
                    // } else {
                        // geometry = new THREE.PlaneGeometry(finalW, finalH);
                    // }
                    // const photoMat = new THREE.MeshBasicMaterial({ 
                        // map: tex, 
                        // transparent: true, 
                        // side: THREE.DoubleSide, 
                        // depthWrite: false, 
                        // alphaTest: 0.05 
                    // });
                    // const photoMesh = new THREE.Mesh(geometry, photoMat);
                    // const photoX = state.photoOffsetX || 0; 
                    // const photoY = center.y + (state.photoOffsetY || 0); 
                    // photoMesh.position.set(photoX, photoY, frontZ - 0.013);
                    // photoMesh.renderOrder = 11;
                    // decalsGroup.add(photoMesh);
                // });
            // }
            
            // Гравировки (перед)
            // if (state.engravingUrl) {
                // const loader = new THREE.TextureLoader();
                // loader.load(state.engravingUrl, (tex) => {
                    // tex.minFilter = THREE.LinearFilter;
                    // tex.magFilter = THREE.LinearFilter;
                    // const sizeM = 0.22 * (state.engravingScale || 1.0);
                    // const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                    // const engravingMat = new THREE.MeshBasicMaterial({ 
                        // map: tex, 
                        // transparent: true, 
                        // side: THREE.DoubleSide, 
                        // depthWrite: false, 
                        // alphaTest: 0.05
                    // });
                    // const engravingMesh = new THREE.Mesh(geometry, engravingMat);
                    // const engravingX = state.engravingOffsetX || 0;
                    // const engravingY = center.y + (state.engravingOffsetY || 0) + 0.3;
                    // engravingMesh.position.set(engravingX, engravingY - 0.5, frontZ - 0.014);
                    // engravingMesh.renderOrder = 10;
                    // decalsGroup.add(engravingMesh);
                // });
            // }
            
            // Задняя сторона (Эпитафия)
            // if (state.epitaph.trim()) {
                // let texture;
                // if (state.backTextureNeedsUpdate || !state.backTextureCache) {
                    // texture = createBackTextureWithOffset();
                    // state.backTextureCache = texture;
                    // state.backTextureNeedsUpdate = false;
                // } else {
                    // texture = state.backTextureCache;
                // }
                
                // const textWidth = state.width * 0.85;
                // const textHeight = state.height * 0.85;
                // const textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
                // const textMat = new THREE.MeshBasicMaterial({ 
                    // map: texture, 
                    // transparent: true, 
                    // side: THREE.DoubleSide, 
                    // depthWrite: false, 
                    // alphaTest: 0.05 
                // });
                // const textMesh = new THREE.Mesh(textGeo, textMat);
                // textMesh.position.set(0, center.y, backZ + 0.014);
                // textMesh.rotation.y = Math.PI;
                // textMesh.renderOrder = 9;
                // decalsGroup.add(textMesh);
            // }
            
            // Гравировки (зад)
            // if (state.engravingBackUrl) {
                // const loader = new THREE.TextureLoader();
                // loader.load(state.engravingBackUrl, (tex) => {
                    // tex.minFilter = THREE.LinearFilter;
                    // tex.magFilter = THREE.LinearFilter;
                    // const sizeM = 0.22 * (state.engravingBackScale || 1.0);
                    // const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                    // const engravingMat = new THREE.MeshBasicMaterial({ 
                        // map: tex, 
                        // transparent: true, 
                        // side: THREE.DoubleSide, 
                        // depthWrite: false, 
                        // alphaTest: 0.05
                    // });
                    // const engravingMesh = new THREE.Mesh(geometry, engravingMat);
                    // const engravingX = state.engravingBackOffsetX || 0;
                    // const engravingY = center.y + (state.engravingBackOffsetY || 0);
                    // engravingMesh.position.set(engravingX, engravingY, backZ + 0.014);
                    // engravingMesh.rotation.y = Math.PI;
                    // engravingMesh.renderOrder = 10;
                    // decalsGroup.add(engravingMesh);
                // });
            // }
            
            // Множественные гравировки (перед)
            // if (state.engravingsFront && state.engravingsFront.length > 0) {
                // state.engravingsFront.forEach(eng => {
                    // const loader = new THREE.TextureLoader();
                    // loader.load(eng.url, (tex) => {
                        // tex.minFilter = THREE.LinearFilter;
                        // tex.magFilter = THREE.LinearFilter;
                        // const sizeM = 0.22 * (eng.scale || 1.0);
                        // const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                        // const material = new THREE.MeshBasicMaterial({ 
                            // map: tex, 
                            // transparent: true, 
                            // side: THREE.DoubleSide, 
                            // depthWrite: false, 
                            // alphaTest: 0.05
                        // });
                        // const mesh = new THREE.Mesh(geometry, material);
                        // mesh.position.set(eng.x || 0, center.y + (eng.y || 0), frontZ - 0.014);
                        // mesh.renderOrder = 10;
                        // decalsGroup.add(mesh);
                    // });
                // });
            // }
            
            // Множественные гравировки (зад)
            // if (state.engravingsBack && state.engravingsBack.length > 0) {
                // state.engravingsBack.forEach(eng => {
                    // const loader = new THREE.TextureLoader();
                    // loader.load(eng.url, (tex) => {
                        // tex.minFilter = THREE.LinearFilter;
                        // tex.magFilter = THREE.LinearFilter;
                        // const sizeM = 0.22 * (eng.scale || 1.0);
                        // const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                        // const material = new THREE.MeshBasicMaterial({ 
                            // map: tex, 
                            // transparent: true, 
                            // side: THREE.DoubleSide, 
                            // depthWrite: false, 
                            // alphaTest: 0.05
                        // });
                        // const mesh = new THREE.Mesh(geometry, material);
                        // mesh.position.set(eng.x || 0, center.y + (eng.y || 0), backZ + 0.014);
                        // mesh.rotation.y = Math.PI;
                        // mesh.renderOrder = 10;
                        // decalsGroup.add(mesh);
                    // });
                // });
            // }
            
        // } else if (state.steleType && state.steleType.startsWith('custom_stl')) {
            // Кастомная 3D стела
            // steleObj = createCustomSteleMesh(
                // state.steleType, 
                // state.width, 
                // state.height, 
                // state.depth, 
                // state.material
            // );
            // steleObj.position.y = baseH + (state.height / 2);
            // steleObj.position.z = -(graveLength / 2 - state.depth / 2 - 0.05);
            // monumentGroup.add(steleObj);
            
            // (async () => {
                // let loaded = false;
                // let attempts = 0;
                // const maxAttempts = isMobile ? 150 : 100;
                // while (!loaded && attempts < maxAttempts) {
                    // if (steleObj.userData && steleObj.userData.isLoaded) {
                        // loaded = true;
                        // break;
                    // }
                    // await new Promise(resolve => setTimeout(resolve, 50));
                    // attempts++;
                // }
                // if (loaded) {
                    // console.log('✅ Модель загружена, размещаем декали');
                    // while(decalsGroup.children.length > 0) {
                        // const child = decalsGroup.children[0];
                        // disposeObject3D(child);
                        // decalsGroup.remove(child);
                    // }
                    // positionDecalsOnCustomStele(steleObj, decalsGroup, state);
                // } else {
                    // console.warn('⚠️ Модель не загрузилась за ' + (isMobile ? 7.5 : 5) + ' секунд');
                // }
            // })();
        // } else {
            // Другие типы стел
            // steleObj = createSteleMesh(state.steleType, state.width, state.height, state.depth);
            // const materialType = getTextureTypeFromMaterial(state.material);
            // const pbrMaterial = await loadPBRMaterial(materialType);
            // steleObj.traverse((child) => {
                // if (child.isMesh) {
                    // if (pbrMaterial) {
                        // child.material = pbrMaterial.clone();
                    // } else {
                        // child.material = new THREE.MeshStandardMaterial({ 
                            // ...stoneMaterials[state.material], 
                            // roughness: 0.3 
                        // });
                    // }
                    // child.castShadow = !isMobile;
                    // child.receiveShadow = !isMobile;
                // }
            // });
            // monumentGroup.add(steleObj);
            // steleObj.position.y = baseH + (state.height / 2);
            // steleObj.position.z = -(graveLength / 2 - state.depth / 2 - 0.05);
            // updateDecalsForCustomStele(steleObj);
        // }

        // ============================================================
        // ⭐ 11. ОГРАДКА
        // ============================================================
        // createFence(fenceAndPathGroup);

        // ============================================================
        // ⭐ 12. ДОБАВЛЯЕМ ГРУППУ В СЦЕНУ И СДВИГАЕМ
        // ============================================================
        // monumentGroup.add(fenceAndPathGroup);
        // const shiftX = state.fenceOffsetX || 0;
        // const shiftZ = state.fenceOffsetZ || 0;
        // fenceAndPathGroup.position.set(shiftX, 0, shiftZ);

        // ============================================================
        // ⭐ 13. РАСЧЕТ СТОИМОСТИ
        // ============================================================
        // calculatePrice();

		// ⭐ 14. НЕ ПЕРЕСТРАИВАЕМ ДУБЛЕРЫ ПРИ ОБНОВЛЕНИИ ОСНОВНОГО!
		// Дублеры перестраиваются только когда пользователь нажимает "Применить" на дублере
		// if (window.multiMonumentManager && window.multiMonumentManager.monuments.length > 0) {
			// ⭐ ВСЕГДА ПРОПУСКАЕМ ПЕРЕСТРОЕНИЕ ДУБЛЕРОВ ПРИ ОБНОВЛЕНИИ ОСНОВНОГО
			// console.log('⏭️ Пропускаем перестроение дублеров (обновление основного)');
			// НЕ вызываем rebuildAllMonuments()!
		// }

        // console.log('✅ ОСНОВНОЙ ПАМЯТНИК УСПЕШНО СОЗДАН!');
        
    // } catch (error) {
        // console.error('❌ Ошибка обновления сцены:', error);
    // } finally {
        // ⭐ ВАЖНО! Сбрасываем флаг ВСЕГДА
        // isSceneUpdating = false;
        // console.log('🎬 === UPDATE SCENE END ===');
    // }
// }

// ============================================================
// ⭐ UPDATE SCENE — ОСНОВНОЙ ПАМЯТНИК
// ============================================================
// Не допускаем параллельных пересборок: создание GLB асинхронное,
// поэтому старый запуск мог завершиться позже нового и добавить
// уже неактуальную модель поверх выбранной.
let mainSceneUpdateVersion = 0;
let mainSceneUpdateQueue = Promise.resolve();

async function updateSceneReal() {
    // ============================================================
    // 🔒 ДУБЛЕР
    // ============================================================
    if (
        window.multiMonumentManager &&
        window.multiMonumentManager.currentMode === 'duplicator'
    ) {
        console.log(
            '⏭️ updateSceneReal пропущен: сейчас редактируется дублер'
        );
        return;
    }

    if (
        window._isDuplicatorMode ||
        window._disableAutoMonument
    ) {
        console.log(
            '⏭️ updateSceneReal пропущен: установлен флаг дублера'
        );
        return;
    }

    const requestVersion = ++mainSceneUpdateVersion;

    const runUpdate = async () => {
        // Пока запрос ждал очередь, пользователь мог выбрать другую модель.
        if (requestVersion !== mainSceneUpdateVersion) {
            console.log('⏭️ Устаревшее обновление сцены пропущено');
            return;
        }

        if (
            (window.multiMonumentManager &&
                window.multiMonumentManager.currentMode === 'duplicator') ||
            window._isDuplicatorMode ||
            window._disableAutoMonument
        ) {
            console.log('⏭️ Обновление сцены отменено: активен режим дублера');
            return;
        }

        console.log(
            '🔄 ВЫЗОВ updateSceneReal для основного памятника',
            requestVersion
        );

        // Готовим только те GLB ограды, которые нужны текущей конфигурации.
        // Это также покрывает восстановление fenceType из JSON до пересборки сцены.
        await ensureFenceModelsForState(state);

        if (requestVersion !== mainSceneUpdateVersion) {
            console.log('⏭️ Обновление сцены устарело во время загрузки моделей ограды');
            return;
        }

        await updateMainMonument(
            state,
            monumentGroup,
            decalsGroup
        );

        // Не обновляем превью/цену по устаревшему завершившемуся запросу.
        if (requestVersion !== mainSceneUpdateVersion) {
            console.log('⏭️ Результат пересборки устарел; ожидается актуальное обновление');
            return;
        }

        if (typeof updateStelePreview === 'function') {
            updateStelePreview();
        }

        if (typeof updateGraveSlabPreview === 'function') {
            updateGraveSlabPreview();
        }

        if (typeof window.calculatePrice === 'function') {
            window.calculatePrice();
        }
    };

    const queuedUpdate = mainSceneUpdateQueue.then(runUpdate, runUpdate);
    mainSceneUpdateQueue = queuedUpdate.catch(error => {
        console.error('❌ Ошибка обновления основной сцены:', error);
    });

    return queuedUpdate;
}
// ============================================================
// ⭐ ПЕРЕОПРЕДЕЛЯЕМ ЗАГЛУШКИ
// ============================================================
window.updateScene = updateSceneReal;
window.updateMainMonument = updateMainMonument;
window.updateDuplicator = updateDuplicator;
window.updateFullScene = updateFullScene;

// ============================================================
// ⭐ ПЕРЕОПРЕДЕЛЯЕМ ЗАГЛУШКИ
// ============================================================

// ⭐ ПЕРЕОПРЕДЕЛЯЕМ updateScene
updateScene = updateSceneReal;

window.throttledUpdate = function() {
    // ⭐ ЕСЛИ УСТАНОВЛЕН ФЛАГ ПРИНУДИТЕЛЬНОГО ОБНОВЛЕНИЯ - ПРОПУСКАЕМ ПРОВЕРКУ
    if (window._forceMainUpdate) {
        console.log('🔥 throttledUpdate: принудительное обновление');
        if (typeof updateSceneReal === 'function') {
            updateSceneReal();
        }
        return;
    }
    
    if (window._isDuplicatorMode || window._disableAutoMonument) {
        console.log('⏭️ throttledUpdate пропущена (режим дублера)');
        return;
    }
    
    if (typeof rateLimiter !== 'undefined' && rateLimiter.check()) {
        updateSceneReal();
    } else if (typeof updateSceneReal === 'function') {
        updateSceneReal();
    }
};

// Обновляем window
window.updateScene = updateScene;
window.throttledUpdate = throttledUpdate;

console.log('✅ updateScene и throttledUpdate переопределены');


// Специализированные модели ограды загружаются по требованию при выборе типа.



// ============================================================
// ⭐ УПРАВЛЕНИЕ ПЕРЕМЕЩЕНИЕМ ОГРАДКИ
// ============================================================

// ⭐ ОБРАБОТЧИКИ ДЛЯ РАЗМЕРОВ ОГРАДКИ
document.getElementById('fenceWidth')?.addEventListener('input', function(e) {
    state.fenceWidth = parseFloat(e.target.value);
    document.getElementById('fenceWidthVal').textContent = state.fenceWidth.toFixed(1) + ' м';
    throttledUpdate();
});

document.getElementById('fenceLength')?.addEventListener('input', function(e) {
    state.fenceLength = parseFloat(e.target.value);
    document.getElementById('fenceLengthVal').textContent = state.fenceLength.toFixed(1) + ' м';
    throttledUpdate();
});

// ⭐ ОБРАБОТЧИКИ ДЛЯ ГАЛОЧЕК ОТКЛЮЧЕНИЯ
document.getElementById('baseEnabled')?.addEventListener('change', function(e) {
    state.baseEnabled = e.target.checked;
    const controls = document.getElementById('baseControls');
    if (controls) controls.style.display = state.baseEnabled ? 'block' : 'none';
    throttledUpdate();
    calculatePrice();
});

document.getElementById('fenceEnabled')?.addEventListener('change', function(e) {
    state.fenceEnabled = e.target.checked;
    throttledUpdate();
});

// ⭐ Если у тебя была старая галочка pathEnabled, замени её обработчик на этот:
document.getElementById('pathEnabled')?.addEventListener('change', function(e) {
    state.pathEnabled = e.target.checked;
    throttledUpdate();
});

// Обработчик кнопки
document.getElementById('moveFenceModeBtn')?.addEventListener('click', function() {
    this.classList.toggle('active');
    const isActive = this.classList.contains('active');
    this.style.background = isActive ? '#e67e22' : '#e67e22';
    this.textContent = isActive ? '✅ Перемещение активно' : '✋ Перемещать оградку';
    
    const canvas = document.getElementById('canvas-container');
    if (canvas) {
        canvas.style.cursor = isActive ? 'grab' : 'default';
    }
    
    showToast(isActive ? '🚧 Режим перемещения оградки включен' : '🚧 Режим выключен', 'info');
});

// Сброс позиции
document.getElementById('resetFencePositionBtn')?.addEventListener('click', function() {
    // ⭐ ВАЖНО: используем window._fenceDrag
    if (window._fenceDrag) {
        window._fenceDrag.resetPosition();
        showToast('🚧 Оградка возвращена в центр', 'success');
    } else {
        console.warn('⚠️ window._fenceDrag не найден');
    }
});

// Слайдеры
document.getElementById('fenceOffsetX')?.addEventListener('input', function(e) {
    if (window._fenceDrag) {
        const val = parseFloat(e.target.value);
        // Сначала обновляем состояние, чтобы слайдер знал актуальное значение
        state.fenceOffsetX = val; 
        // Передаем значение в драг
        window._fenceDrag.updateOffsets('fence', val, state.fenceOffsetZ || 0);
    }
});

document.getElementById('fenceOffsetZ')?.addEventListener('input', function(e) {
    if (window._fenceDrag) {
        const val = parseFloat(e.target.value);
        // Сначала обновляем состояние
        state.fenceOffsetZ = val;
        // Передаем значение в драг
        window._fenceDrag.updateOffsets('fence', state.fenceOffsetX || 0, val);
    }
});

// Инициализация
setTimeout(() => {
    if (window._fenceDrag) {
        window._fenceDrag.updateDisplay();
    }
}, 1000);

// ============================================================
// ⭐ УПРАВЛЕНИЕ МЕБЕЛЬЮ
// ============================================================
let furnitureVisible = true;
let furnitureScale = 1.0;
let isRotateMode = false;

document.getElementById('moveModeBtn')?.addEventListener('click', function() {
    isRotateMode = false;
    this.style.background = '#00a896';
    document.getElementById('rotateModeBtn').style.background = '#2c3e50';
    if (window.furniture3DManager) {
        window.furniture3DManager.rotateMode = false;
        window.furniture3DManager.moveMode = true;
    }
    showToast('✋ Режим: Перемещение', 'info');
});

document.getElementById('rotateModeBtn')?.addEventListener('click', function() {
    isRotateMode = true;
    this.style.background = '#e67e22';
    document.getElementById('moveModeBtn').style.background = '#2c3e50';
    if (window.furniture3DManager) {
        window.furniture3DManager.rotateMode = true;
        window.furniture3DManager.moveMode = false;
    }
    showToast('🔄 Режим: Поворот (тяни мышкой)', 'info');
});

document.getElementById('deleteSelectedBtn')?.addEventListener('click', function() {
    if (window.furniture3DManager) {
        if (window.furniture3DManager.deleteSelected()) {
            calculatePrice();
            showToast('🗑️ Объект удалён', 'success');
        } else {
            showToast('❌ Сначала выбери объект', 'error');
        }
    }
});

document.getElementById('rotateLeftBtn')?.addEventListener('click', function() {
    if (window.furniture3DManager) {
        if (window.furniture3DManager.rotateSelected(-Math.PI / 12)) {
            showToast('↺ Поворот на -15°', 'info');
        } else {
            showToast('❌ Сначала выбери объект', 'error');
        }
    }
});

document.getElementById('rotateRightBtn')?.addEventListener('click', function() {
    if (window.furniture3DManager) {
        if (window.furniture3DManager.rotateSelected(Math.PI / 12)) {
            showToast('↻ Поворот на +15°', 'info');
        } else {
            showToast('❌ Сначала выбери объект', 'error');
        }
    }
});

document.getElementById('rotateResetBtn')?.addEventListener('click', function() {
    if (window.furniture3DManager) {
        const selected = window.furniture3DManager.getSelected();
        if (selected) {
            selected.group.rotation.y = 0;
            selected.rotation = 0;
            showToast('⟲ Сброс поворота', 'info');
        } else {
            showToast('❌ Сначала выбери объект', 'error');
        }
    }
});

document.getElementById('clearFurnitureBtn')?.addEventListener('click', function() {
    if (window.furniture3DManager) {
        window.furniture3DManager.clearAll();
        calculatePrice();
        showToast('🗑️ Вся мебель убрана', 'success');
    }
});

document.getElementById('showFurniture')?.addEventListener('change', function(e) {
    furnitureVisible = e.target.checked;
    if (window.furniture3DManager) {
        window.furniture3DManager.setVisible(furnitureVisible);
    }
});

document.getElementById('snapToGrid')?.addEventListener('change', function(e) {
    if (window.furniture3DManager) {
        window.furniture3DManager.setSnapToGrid(e.target.checked, 0.1);
        showToast(e.target.checked ? '✅ Привязка к сетке включена' : '❌ Привязка к сетке выключена', 'success');
    }
});

document.getElementById('addTableBtn')?.addEventListener('click', async function() {
    const manager = initFurniture3D();
    const { x, z } = manager.getDefaultPlacement();
    this.textContent = '⏳...';
    this.disabled = true;
    try {
        await manager.placeTable(x, z, 0, furnitureScale);
        calculatePrice();
        showToast('🪵 Стол добавлен! Выделен автоматически', 'success');
    } catch (error) {
        showToast('❌ Ошибка', 'error');
    } finally {
        this.textContent = '🪵 Стол';
        this.disabled = false;
    }
});

// ============================================================
// ⭐ УПРАВЛЕНИЕ ВАЗАМИ
// ============================================================
let vasesManager = null;

function initVasesManager() {
    if (!vasesManager) {
        vasesManager = new VasesManager(
            scene,
            camera,
            renderer,
            monumentGroup,
            controls
        );
        window.vasesManager = vasesManager;
        console.log('✅ VasesManager создан');
    }
    return vasesManager;
}

// Менеджер ваз создаётся при первом обращении к вазам, а не при запуске.
window.initVasesManager = initVasesManager;

// Обработчики кнопок
document.getElementById('addVaseBtn')?.addEventListener('click', async function() {
    const manager = initVasesManager();

    // Получаем выбранный тип вазы из списка
    const vaseTypeSelect = document.getElementById('vaseTypeSelect');
    const vaseId = vaseTypeSelect?.value;

    if (!vaseId) {
        showToast('❌ Не выбран тип вазы', 'error');
        return;
    }

    console.log(`🏺 Добавление выбранной вазы: ${vaseId}`);

    const vase = await manager.addVase(vaseId);

    if (vase) {
        calculatePrice();
        showToast('🏺 Ваза добавлена!', 'success');
    } else {
        showToast('❌ Не удалось добавить вазу', 'error');
    }
});

document.getElementById('removeSelectedVaseBtn')?.addEventListener('click', function() {
    const manager = initVasesManager();
    if (manager.removeSelected()) {
        calculatePrice();
        showToast('🗑️ Ваза удалена', 'success');
    } else {
        showToast('❌ Сначала выберите вазу', 'error');
    }
});

document.getElementById('clearVasesBtn')?.addEventListener('click', function() {
    const manager = initVasesManager();
    manager.clearAll();
    calculatePrice();
    showToast('🗑️ Все вазы удалены', 'success');
});

document.getElementById('vaseScale')?.addEventListener('input', function(e) {
    const scale = parseFloat(e.target.value);
    document.getElementById('vaseScaleVal').textContent = scale.toFixed(2);
    const manager = initVasesManager();
    manager.setScale(scale);
    calculatePrice();
});

document.getElementById('showVases')?.addEventListener('change', function(e) {
    const manager = initVasesManager();
    manager.setVisible(e.target.checked);
});

// Смена материала для ваз
document.getElementById('vaseMaterialSelect')?.addEventListener('change', async function(e) {
    const manager = initVasesManager();
    await manager.setMaterial(e.target.value);
    calculatePrice();
    showToast(`🎨 Материал ваз изменён на: ${e.target.options[e.target.selectedIndex].text}`, 'success');
});

document.getElementById('vasesList')?.addEventListener('click', function(e) {
    if (e.target.closest('.remove-vase-btn')) {
        setTimeout(calculatePrice, 0);
    }
});

// ============================================================
// ⭐ ДОБАВЛЕНИЕ САДОВОГО СТОЛА
// ============================================================
document.getElementById('addTableGardenBtn')?.addEventListener('click', async function() {
    const manager = initFurniture3D();
    const { x, z } = manager.getDefaultPlacement();
    
    this.textContent = '⏳...';
    this.disabled = true;
    
    try {
        await manager.placeTableGarden(x, z, 0, furnitureScale);
        calculatePrice();
        showToast('🌳 Садовый стол добавлен!', 'success');
    } catch (error) {
        console.error(error);
        showToast('❌ Ошибка добавления', 'error');
    } finally {
        this.textContent = '🌳 Стол садовый';
        this.disabled = false;
    }
});


// ============================================================
// ⭐ ГЛОБАЛЬНЫЙ ОБРАБОТЧИК ДЛЯ СНЯТИЯ ВЫДЕЛЕНИЯ
// ============================================================

document.addEventListener('click', function(event) {
    const canvas = document.querySelector('#canvas-container canvas');
    if (!canvas) return;
    
    if (!canvas.contains(event.target)) return;
    
    const manager = window.furniture3DManager;
    if (!manager) return;
    
    if (manager.isDragging) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2(x, y);
    raycaster.setFromCamera(mouse, camera);
    
    const furnitureMeshes = [];
    manager.furnitureGroup.children.forEach(group => {
        group.traverse((node) => {
            if (node.isMesh) {
                furnitureMeshes.push(node);
            }
        });
    });
    
    const intersects = raycaster.intersectObjects(furnitureMeshes);
    
    if (intersects.length === 0) {
        manager.deselectAll();
    }
}, true);

document.getElementById('addBenchBtn')?.addEventListener('click', async function() {
    const manager = initFurniture3D();
    const { x, z } = manager.getDefaultPlacement();
    this.textContent = '⏳...';
    this.disabled = true;
    try {
        await manager.placeBench(x, z, 0, furnitureScale);
        calculatePrice();
        showToast('🪑 Скамейка добавлена! Выделена автоматически', 'success');
    } catch (error) {
        showToast('❌ Ошибка', 'error');
    } finally {
        this.textContent = '🪑 Скамейка';
        this.disabled = false;
    }
});

document.getElementById('addPicnicSetBtn')?.addEventListener('click', async function() {
    const manager = initFurniture3D();
    const { x, z } = manager.getDefaultPlacement();
    this.textContent = '⏳...';
    this.disabled = true;
    try {
        await manager.placePicnicSet(x, z, 0, furnitureScale);
        calculatePrice();
        showToast('🧺 Набор добавлен! Стол выделен', 'success');
    } catch (error) {
        showToast('❌ Ошибка', 'error');
    } finally {
        this.textContent = '🧺 Набор';
        this.disabled = false;
    }
});

document.getElementById('furnitureScale')?.addEventListener('input', function(e) {
    furnitureScale = parseFloat(e.target.value);
    document.getElementById('furnitureScaleVal').textContent = furnitureScale.toFixed(2);
    calculatePrice();
    throttledUpdate();
});


// ⭐ ОБРАБОТКА ВЫБОРА МОДЕЛИ ИЗ СЕТКИ
document.addEventListener('steleModelSelected', (e) => {
    const modelId = e.detail?.modelId;
    if (!modelId) return;

    const modelConfig = customModels[modelId];
    const isCarvedModel = String(modelConfig?.category || '').toLowerCase() === 'carved';
    const materialSelect = document.getElementById('materialSelect');
    if (materialSelect) {
        materialSelect.disabled = isCarvedModel;
        materialSelect.title = isCarvedModel
            ? 'Для резной стелы сохраняются оригинальные материалы модели'
            : '';
        materialSelect.setAttribute('aria-disabled', String(isCarvedModel));
    }

    // Размеры выбранной позиции каталога — стартовые размеры модели в конструкторе.
    // После выбора пользователь по-прежнему может изменить их ползунками.
    const dimensions = {
        width: Number(modelConfig?.defaultWidth),
        height: Number(modelConfig?.defaultHeight),
        depth: Number(modelConfig?.defaultDepth)
    };
    const hasCatalogDimensions = Object.values(dimensions).every(value =>
        Number.isFinite(value) && value > 0
    );

    if (hasCatalogDimensions) {
        const controls = [
            ['widthRange', dimensions.width],
            ['widthInput', dimensions.width],
            ['heightRange', dimensions.height],
            ['heightInput', dimensions.height]
        ];
        controls.forEach(([id, value]) => {
            const control = document.getElementById(id);
            if (control) {
                control.max = String(Math.max(Number(control.max) || 0, value, 5));
                control.value = String(value);
            }
        });
        const widthVal = document.getElementById('widthVal');
        const heightVal = document.getElementById('heightVal');
        if (widthVal) widthVal.textContent = dimensions.width.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' м';
        if (heightVal) heightVal.textContent = dimensions.height.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' м';

        const depthSelect = document.getElementById('depthRange');
        if (depthSelect) {
            const depthValue = String(dimensions.depth);
            if (![...depthSelect.options].some(option => option.value === depthValue)) {
                const option = document.createElement('option');
                option.value = depthValue;
                option.textContent = Math.round(dimensions.depth * 100) + ' см';
                depthSelect.appendChild(option);
            }
            depthSelect.value = depthValue;
        }

        const manager = window.multiMonumentManager;
        const isDuplicator = manager?.currentMode === 'duplicator' && manager.activeIndex >= 0;
        if (isDuplicator) {
            const target = manager.monuments?.[manager.activeIndex];
            const nextData = {
                ...(manager.pendingChanges || {}),
                steleModel: modelId,
                steleType: modelId,
                width: dimensions.width,
                height: dimensions.height,
                depth: dimensions.depth,
                steleWidth: dimensions.width,
                steleHeight: dimensions.height,
                steleDepth: dimensions.depth
            };
            manager.pendingChanges = nextData;
            if (target?.data) {
                Object.assign(target.data, nextData);
                manager._duplicatorDataCache[manager.activeIndex] = { ...target.data };
            }
        } else if (window.state) {
            window.state.width = dimensions.width;
            window.state.height = dimensions.height;
            window.state.depth = dimensions.depth;
        }

        console.log('📐 Размеры взяты из каталога:', dimensions);
    }

    console.log('📐 Получено событие выбора модели:', modelId);

    if (
        window.multiMonumentManager?.currentMode === 'duplicator' &&
        window.multiMonumentManager?.activeIndex >= 0
    ) {
        console.log('🔒 steleModelSelected: MAIN window.state НЕ изменяем');
        return;
    }

    if (window.state) {
        window.state.steleModel = modelId;
        window.state.steleType = modelId;
    }
});


// ============================================================
// ⭐ ОГРАДКА
// ============================================================
const fenceGateEnabledCheckbox = document.getElementById('fenceGateEnabled');
if (fenceGateEnabledCheckbox) {
    fenceGateEnabledCheckbox.addEventListener('change', (e) => {
        state.fenceGateEnabled = e.target.checked;
        const gateControls = ['fenceGateSide', 'gateWidth', 'gateWidthInput', 'fenceGateOffset'];
        gateControls.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = !e.target.checked;
        });
        throttledUpdate();
    });
}

const fenceGateSideSelect = document.getElementById('fenceGateSide');
if (fenceGateSideSelect) fenceGateSideSelect.addEventListener('change', (e) => { 
    state.fenceGateSide = e.target.value;
    syncGateOffsetSlider();
    throttledUpdate(); 
});

function getGateOffsetLimit() {
    const side = state.fenceGateSide;
    const sideLength = (side === 'front' || side === 'back')
        ? (parseFloat(document.getElementById('fenceWidth')?.value) || state.fenceWidth || 1.5)
        : (parseFloat(document.getElementById('fenceLength')?.value) || state.fenceLength || 2.5);
    const width = parseFloat(document.getElementById('gateWidth')?.value) || state.gateWidth || 0.8;
    return Math.max(0, (sideLength - width) / 2);
}

function syncGateOffsetSlider() {
    const slider = document.getElementById('fenceGateOffset');
    const display = document.getElementById('fenceGateOffsetDisplay');
    if (!slider) return;

    const limit = getGateOffsetLimit();
    const current = Number(state.fenceGateOffset) || 0;
    const clamped = Math.max(-limit, Math.min(limit, current));
    state.fenceGateOffset = clamped;
    slider.min = String(-limit);
    slider.max = String(limit);
    slider.value = String(clamped);
    slider.disabled = state.fenceGateSide === 'none' || limit <= 0;
    if (display) display.textContent = clamped.toFixed(2) + ' м';
}

const gatePositionRange = document.getElementById('fenceGateOffset');
if (gatePositionRange) {
    gatePositionRange.addEventListener('input', (e) => {
        const limit = getGateOffsetLimit();
        state.fenceGateOffset = Math.max(-limit, Math.min(limit, parseFloat(e.target.value) || 0));
        e.target.value = String(state.fenceGateOffset);
        const display = document.getElementById('fenceGateOffsetDisplay');
        if (display) display.textContent = state.fenceGateOffset.toFixed(2) + ' м';
        throttledUpdate();
    });
}

const gateWidthRange = document.getElementById('gateWidth');
if (gateWidthRange) gateWidthRange.addEventListener('input', (e) => {
    state.gateWidth = parseFloat(e.target.value);
    document.getElementById('gateWidthVal').textContent = state.gateWidth.toFixed(1) + ' м';
    syncGateOffsetSlider();
    throttledUpdate();
});

document.getElementById('fenceWidth')?.addEventListener('input', syncGateOffsetSlider);
document.getElementById('fenceLength')?.addEventListener('input', syncGateOffsetSlider);
document.getElementById('fenceWidthInput')?.addEventListener('input', syncGateOffsetSlider);
document.getElementById('fenceLengthInput')?.addEventListener('input', syncGateOffsetSlider);


syncGateOffsetSlider();
setTimeout(syncGateOffsetSlider, 1000);

const fenceOffsetRange = document.getElementById('fenceOffset');
if (fenceOffsetRange) fenceOffsetRange.addEventListener('input', (e) => { 
    state.fenceOffset = parseFloat(e.target.value); 
    document.getElementById('fenceOffsetVal').textContent = state.fenceOffset.toFixed(2) + ' м'; 
    throttledUpdate(); 
});

const fenceHeightRange = document.getElementById('fenceHeight');
if (fenceHeightRange) fenceHeightRange.addEventListener('input', (e) => { 
    state.fenceHeight = parseFloat(e.target.value); 
    document.getElementById('fenceHeightVal').textContent = state.fenceHeight.toFixed(1) + ' м'; 
    throttledUpdate(); 
});

const fenceTypeSelect = document.getElementById('fenceType');
if (fenceTypeSelect) fenceTypeSelect.addEventListener('change', (e) => { 
    state.fenceType = e.target.value; 
    throttledUpdate(); 
});

const fenceMaterialSelect = document.getElementById('fenceMaterial');
if (fenceMaterialSelect) fenceMaterialSelect.addEventListener('change', (e) => { 
    state.fenceMaterial = e.target.value; 
    updateFence3DMaterials(); 
    throttledUpdate(); 
});

// ============================================================
// ⭐ КНОПКИ
// ============================================================
const resetViewBtn = document.getElementById('resetViewBtn');
if (resetViewBtn) resetViewBtn.addEventListener('click', () => { 
    camera.position.set(2.5, 2, 3.5); 
    controls.target.set(0, 0.5, 0); 
    controls.update(); 
});

const refreshPriceBtn = document.getElementById('refreshPriceBtn');
if (refreshPriceBtn) refreshPriceBtn.addEventListener('click', calculatePrice);

const showAdminBtn = document.getElementById('showAdminBtn');
const adminPanel = document.getElementById('adminPanel');
const toggleAdminBtn = document.getElementById('toggleAdminBtn');
if (showAdminBtn && adminPanel && toggleAdminBtn) {
    showAdminBtn.addEventListener('click', () => { 
        adminPanel.style.display = 'block'; 
        showAdminBtn.style.display = 'none'; 
    });
    toggleAdminBtn.addEventListener('click', () => { 
        adminPanel.style.display = 'none'; 
        showAdminBtn.style.display = 'block'; 
    });
}

function exportScreenshot() { 
    renderer.render(scene, camera); 
    const canvas = renderer.domElement; 
    const dataURL = canvas.toDataURL('image/png'); 
    const link = document.createElement('a'); 
    link.download = `monument_${Date.now()}.png`; 
    link.href = dataURL; 
    link.click(); 
    showToast('Скриншот сохранён!', 'success'); 
}

function showToast(message, type) { 
    let toast = document.getElementById('toast-notification'); 
    if (!toast) { 
        toast = document.createElement('div'); 
        toast.id = 'toast-notification'; 
		toast.className = 'mobile-toast';
		toast.textContent = message;
		toast.style.opacity = '1';
		toast.style.transform = 'translateX(-50%) translateY(0)';
        document.body.appendChild(toast); 
    } 
    toast.style.backgroundColor = type === 'success' ? '#00a896' : '#333'; 
    toast.textContent = message; 
    toast.style.opacity = '1'; 
    setTimeout(() => { toast.style.opacity = '0'; }, 3000); 
}

const screenshotBtn = document.getElementById('screenshotBtn');
if (screenshotBtn) screenshotBtn.addEventListener('click', exportScreenshot);

// ============================================================
// ⭐ DEBOUNCE ДЛЯ ТЕКСТОВЫХ ПОЛЕЙ
// ============================================================
function debounceInput(callback, delay = 500) {
    let timeout = null;
    return function(...args) {
        if (timeout) clearTimeout(timeout);
        timeout = setTimeout(() => {
            callback.apply(this, args);
        }, delay);
    };
}

document.querySelectorAll('input[type="text"], textarea').forEach(input => {
    const debouncedHandler = debounceInput(function(e) {
        const key = this.id;
        if (key === 'fullName') {
            state.fullName = this.value;
            textureCache.invalidateFront();
        } else if (key === 'datesText') {
            state.dates = this.value;
            textureCache.invalidateFront();
        } else if (key === 'epitaphText') {
            state.epitaph = this.value;
            textureCache.invalidateBack();
        }
        throttledUpdate();
    }, 500);
    input.addEventListener('input', debouncedHandler);
});

// ============================================================
// ⭐ ФУНКЦИЯ ДЛЯ ДОБАВЛЕНИЯ ДЕКАЛЕЙ НА КАСТОМНУЮ МОДЕЛЬ
// ============================================================
function addDecalsToCustomStele(center, frontZ, backZ, modelType = 'custom_stl') {
    if (!center || isNaN(center.y)) {
        console.warn('❌ Неверные координаты для декалей');
        return;
    }
    
    const config = decalConfigs[modelType] || decalConfigs['custom_stl'];
    const isHorizontal = config.orientation === 'horizontal';
    const steleCenterY = center.y;
    const steleCenterX = center.x || 0;
    const steleCenterZ = center.z || 0;
    const steleFrontZ = frontZ;
    const steleBackZ = backZ;
    const zOffset = config.zOffset || -0.005;

    // ============================================================
    // ⛔️ ТЕКСТ НА ЛИЦЕВОЙ СТОРОНЕ (ОТКЛЮЧЕН)
    // ============================================================
    /*
    if ((isCustomerModuleEnabled('inscriptions') && (state.fullName.trim() || state.dates.trim()))) {
        let texture;
        if (state.frontTextureNeedsUpdate || !state.frontTextureCache) {
            texture = createFrontTexture();
            state.frontTextureCache = texture;
            state.frontTextureNeedsUpdate = false;
        } else {
            texture = state.frontTextureCache;
            texture.needsUpdate = true;
        }
        const textWidth = state.width * config.textScale;
        const textHeight = state.height * config.textScale;
        const textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
        const textMat = new THREE.MeshBasicMaterial({ 
            map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 
        });
        const textMesh = new THREE.Mesh(textGeo, textMat);
        if (isHorizontal) {
            textMesh.position.set(0, steleCenterY + 0.015, steleCenterZ);
            textMesh.rotation.x = -Math.PI / 2;
            textMesh.renderOrder = 9;
        } else {
            textMesh.position.set(0, steleCenterY + config.textOffsetY, steleFrontZ + zOffset);
            textMesh.rotation.x = 0;
            textMesh.renderOrder = 9;
        }
        decalsGroup.add(textMesh);
    }
    */

    // ============================================================
    // 📸 ФОТО (ОСТАВЛЯЕМ)
    // ============================================================
    if (state.textureUrl) {
        const loader = new THREE.TextureLoader();
        loader.load(state.textureUrl, (tex) => {
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            
            let w, h;
            if (state.photoShape === 'custom') {
                w = mmToMeters(state.photoWidthMm) || 0.2;
                h = mmToMeters(state.photoHeightMm) || 0.2;
            } else {
                const presetSizes = { 
                    'oval':   { w: 0.22, h: 0.28 }, 
                    'circle': { w: 0.24, h: 0.24 }, 
                    'square': { w: 0.22, h: 0.22 } 
                };
                const size = presetSizes[state.photoShape] || presetSizes.oval;
                w = size.w;
                h = size.h;
            }
            
            const scale = (state.photoScale || 1.0) * config.photoScale;
            const finalW = w * scale;
            const finalH = h * scale;
            
            let geometry;
            if (state.photoShape === 'circle') {
                geometry = new THREE.CircleGeometry(Math.max(finalW, finalH) / 2, isMobile ? 32 : 64);
            } else if (state.photoShape === 'oval') {
                geometry = new THREE.CircleGeometry(0.5, isMobile ? 32 : 64);
                geometry.scale(finalW, finalH, 1);
            } else {
                geometry = new THREE.PlaneGeometry(finalW, finalH);
            }
            
            const photoMat = new THREE.MeshBasicMaterial({ 
                map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 
            });
            const photoMesh = new THREE.Mesh(geometry, photoMat);
            
            const photoX = state.photoOffsetX || 0; 
            const photoY = steleCenterY + (state.photoOffsetY || 0) + config.photoOffsetY;
            
            if (isHorizontal) {
                photoMesh.position.set(photoX, steleCenterY + 0.015, steleCenterZ + 0.1);
                photoMesh.rotation.x = -Math.PI / 2;
                photoMesh.renderOrder = 11;
            } else {
                photoMesh.position.set(photoX, photoY, steleFrontZ + zOffset);
                photoMesh.rotation.x = 0;
                photoMesh.renderOrder = 11;
            }
            
            decalsGroup.add(photoMesh);
        });
    }

    // ============================================================
    // 🖼️ ГРАВИРОВКИ СПЕРЕДИ (ОСТАВЛЯЕМ)
    // ============================================================
    if (state.engravingsFront && state.engravingsFront.length > 0) {
        state.engravingsFront.forEach(eng => {
            const loader = new THREE.TextureLoader();
            loader.load(eng.url, (tex) => {
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                
                const sizeM = 0.22 * (eng.scale || 1.0) * config.engravingScale;
                const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                const material = new THREE.MeshBasicMaterial({ 
                    map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05
                });
                const mesh = new THREE.Mesh(geometry, material);
                
                if (isHorizontal) {
                    mesh.position.set(eng.x || 0, steleCenterY + 0.015, steleCenterZ + (eng.y || 0));
                    mesh.rotation.x = -Math.PI / 2;
                } else {
                    mesh.position.set(eng.x || 0, steleCenterY + (eng.y || 0) + config.engravingOffsetY, steleFrontZ + zOffset);
                    mesh.rotation.x = 0;
                }
                mesh.renderOrder = 10;
                decalsGroup.add(mesh);
            });
        });
    }

    // ============================================================
    // ⛔️ ЭПИТАФИЯ НА ЗАДНЕЙ СТОРОНЕ (ОТКЛЮЧЕНА)
    // ============================================================
    /*
    if (state.epitaph.trim()) {
        let texture;
        if (state.backTextureNeedsUpdate || !state.backTextureCache) {
            texture = createBackTexture();
            state.backTextureCache = texture;
            state.backTextureNeedsUpdate = false;
        } else {
            texture = state.backTextureCache;
            texture.needsUpdate = true;
        }
        const textWidth = state.width * config.textScale;
        const textHeight = state.height * config.textScale;
        const textGeo = new THREE.PlaneGeometry(textWidth, textHeight);
        const textMat = new THREE.MeshBasicMaterial({ 
            map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 
        });
        const textMesh = new THREE.Mesh(textGeo, textMat);
        if (isHorizontal) {
            textMesh.position.set(0, steleCenterY + 0.015, steleCenterZ - 0.1);
            textMesh.rotation.x = -Math.PI / 2;
            textMesh.rotation.y = Math.PI;
            textMesh.renderOrder = 9;
        } else {
            textMesh.position.set(0, steleCenterY + config.epitaphOffsetY, steleBackZ + 0.005);
            textMesh.rotation.y = Math.PI;
            textMesh.rotation.x = 0;
            textMesh.renderOrder = 9;
        }
        decalsGroup.add(textMesh);
    }
    */

    // ============================================================
    // 🖼️ ГРАВИРОВКИ СЗАДИ (ОСТАВЛЯЕМ)
    // ============================================================
    if (state.engravingsBack && state.engravingsBack.length > 0) {
        state.engravingsBack.forEach(eng => {
            const loader = new THREE.TextureLoader();
            loader.load(eng.url, (tex) => {
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                
                const sizeM = 0.22 * (eng.scale || 1.0) * config.engravingScale;
                const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
                const material = new THREE.MeshBasicMaterial({ 
                    map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05
                });
                const mesh = new THREE.Mesh(geometry, material);
                
                if (isHorizontal) {
                    mesh.position.set(eng.x || 0, steleCenterY + 0.015, steleCenterZ - 0.1 + (eng.y || 0));
                    mesh.rotation.x = -Math.PI / 2;
                    mesh.rotation.y = Math.PI;
                } else {
                    mesh.position.set(eng.x || 0, steleCenterY + (eng.y || 0) + config.backEngravingOffsetY, steleBackZ + 0.005);
                    mesh.rotation.y = Math.PI;
                    mesh.rotation.x = 0;
                }
                mesh.renderOrder = 10;
                decalsGroup.add(mesh);
            });
        });
    }
}

// ============================================================
// ⭐ ЗАГРУЗКА ЦЕН
// ============================================================
let prices = {};
let priceFlags = {};
let priceSettings = {};
let materialPriceRows = [];

async function loadPrices() {
    try {
        console.log('📡 Запрос конфигурации цен с сервера...');
        const response = await fetch('/api/price-config');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        const materialResponse = await fetch('/api/material-prices', { cache: 'no-store' });
        if (materialResponse.ok) {
            const materialData = await materialResponse.json();
            materialPriceRows = Array.isArray(materialData.rows) ? materialData.rows : [];
        } else {
            materialPriceRows = [];
        }
        const validated = {};
        const sourcePrices =
            data?.prices && typeof data.prices === 'object'
                ? data.prices
                : {};

        for (const [key, rawValue] of Object.entries(sourcePrices)) {
            const value = Number(rawValue);
            if (Number.isFinite(value) && value >= 0 && value < 1000000000) {
                validated[key] = value;
            }
        }

        prices = validated;
        priceFlags =
            data?.flags && typeof data.flags === 'object'
                ? data.flags
                : {};
        priceSettings =
            data?.settings && typeof data.settings === 'object'
                ? data.settings
                : {};

        const installCheckbox = document.getElementById('includeInstall');
        if (installCheckbox && state.includeInstall === null) {
            installCheckbox.checked = isPriceSettingEnabled('include_install');
            state.includeInstall = installCheckbox.checked;
        }

        console.log('✅ Прайс загружен:', Object.keys(prices).length);
    } catch (error) {
        console.warn('⚠️ Ошибка загрузки прайса с сервера:', error.message);
        prices = {};
        priceFlags = {};
        priceSettings = {};
    }
    calculatePrice();
    updateAdminPrices();
}

function updateAdminPrices() {
    try {
        const adminFrame = document.getElementById('adminFrame');
        if (adminFrame && adminFrame.contentWindow) {
            adminFrame.contentWindow.postMessage({
                type: 'priceConfigUpdated',
                prices,
                flags: priceFlags,
                settings: priceSettings
            }, '*');
        }
    } catch(e) {}
}

// Размер каждого измерения округляется вверх отдельно до 100 мм.
function roundDimensionUp100(mm) {
    const value = Math.max(0, Number(mm) || 0);
    return value === 0 ? 0 : Math.ceil(value / 100) * 100;
}
function findMaterialPrice(product, material, dimensions = {}, finish = '') {
    const keepExactDimensions = product === 'tile' || product === 'curb';
    const normalizeDimension = value => keepExactDimensions
        ? Math.max(0, Number(value) || 0)
        : roundDimensionUp100(value);
    const target = {
        width_mm: normalizeDimension(dimensions.width_mm),
        height_mm: normalizeDimension(dimensions.height_mm),
        // У стелы ровно три размера: ширина, высота и толщина.
        depth_mm: product === 'stele' ? 0 : normalizeDimension(dimensions.depth_mm),
        thickness_mm: normalizeDimension(dimensions.thickness_mm)
    };
    const dimensionKeys = product === 'stele'
        ? ['width_mm', 'height_mm', 'thickness_mm']
        : product === 'tile'
            ? (finish === 'slab'
                ? ['width_mm', 'height_mm', 'depth_mm', 'thickness_mm']
                : ['depth_mm', 'thickness_mm'])
            : ['width_mm', 'height_mm', 'depth_mm', 'thickness_mm'];
    const candidates = materialPriceRows.filter(row =>
        row.material === material && row.product === product &&
        dimensionKeys.every(key => Number(row[key] || 0) === target[key]) &&
        (product !== 'stele' || Number(row.depth_mm || 0) === 0) &&
        String(row.finish || '') === String(finish || '') &&
        (product !== 'tile' || finish === 'slab' || (
            (Number(row.width_mm) === 200 && Number(row.height_mm) === 200) ||
            (Number(row.width_mm) === 200 && Number(row.height_mm) === 100)
        ))
    );
    // Бордюр подбирается по ближайшему большему типоразмеру:
    // длина секции должна покрывать запрос, высота и сечение — быть не меньше выбранных.
    if (product === 'curb') {
        const targetSection = Math.max(target.depth_mm, target.thickness_mm);
        const suitable = materialPriceRows.filter(row => {
            if (row.material !== material || row.product !== 'curb' ||
                String(row.finish || '') !== String(finish || '')) return false;
            const rowLength = Number(row.width_mm) || 0;
            const rowHeight = Number(row.height_mm) || 0;
            const rowSection = Math.max(Number(row.depth_mm) || 0, Number(row.thickness_mm) || 0);
            return rowLength >= target.width_mm && rowHeight >= target.height_mm && rowSection >= targetSection;
        }).sort((a,b) => {
            const score = row => {
                const h = Number(row.height_mm)||0;
                const d = Math.max(Number(row.depth_mm)||0,Number(row.thickness_mm)||0);
                return (Number(row.width_mm)||0) * h * d;
            };
            return score(a)-score(b) || Number(a.price)-Number(b.price);
        });
        if (suitable.length) {
            const row = suitable[0];
            return {
                price: Number(row.price),
                dimensions: {
                    width_mm: Number(row.width_mm)||0,
                    height_mm: Number(row.height_mm)||0,
                    depth_mm: Number(row.depth_mm)||0,
                    thickness_mm: Number(row.thickness_mm)||0
                }
            };
        }
        return null;
    }
    if (product === 'tile' && candidates.length > 0) {
        const uniquePrices = [...new Set(candidates.map(row => Number(row.price)))];
        return uniquePrices.length === 1
            ? { price: uniquePrices[0], dimensions: { ...target, width_mm: 200, height_mm: 200 } }
            : null;
    }
    return candidates.length === 1 ? { price: Number(candidates[0].price), dimensions: target } : null;
}

// Для тумб и отдельных палок цветника выбираем минимальную позицию,
// которая не меньше требуемого размера ни по одному измерению.
function findNearestLargerMaterialPrice(product, material, dimensions = {}, finish = '') {
    const dimensionKeys = product === 'pedestal'
        ? ['width_mm', 'height_mm', 'depth_mm']
        : ['width_mm', 'height_mm', 'depth_mm', 'thickness_mm'];
    const target = Object.fromEntries(
        dimensionKeys.map(key => [key, Math.max(0, Number(dimensions[key]) || 0)])
    );
    const candidates = materialPriceRows.filter(row =>
        row.material === material &&
        row.product === product &&
        dimensionKeys.every(key => Number(row[key] || 0) >= target[key]) &&
        String(row.finish || '') === String(finish || '') &&
        (product !== 'pedestal' || Number(row.thickness_mm || 0) === 0)
    );
    const volume = row => dimensionKeys.reduce(
        (result, key) => result * Math.max(1, Number(row[key]) || 0),
        1
    );
    const excess = row => dimensionKeys.reduce(
        (result, key) => result + Number(row[key] || 0) - target[key],
        0
    );
    candidates.sort((a, b) =>
        volume(a) - volume(b) ||
        excess(a) - excess(b) ||
        Number(a.width_mm || 0) - Number(b.width_mm || 0) ||
        Number(a.height_mm || 0) - Number(b.height_mm || 0) ||
        Number(a.depth_mm || 0) - Number(b.depth_mm || 0)
    );
    if (!candidates.length) return null;
    const row = candidates[0];
    return {
        price: Number(row.price),
        dimensions: {
            width_mm: Number(row.width_mm) || 0,
            height_mm: Number(row.height_mm) || 0,
            depth_mm: Number(row.depth_mm) || 0,
            thickness_mm: Number(row.thickness_mm) || 0
        }
    };
}

// ============================================================
// ⭐ РАСЧЕТ СТОИМОСТИ
// ============================================================
const materialPriceLabels = {
    granite: 'Габбро-диабаз',
    black_galaxy: 'Галактика чёрная',
    ninimyaki: 'Нинимяки',
    marble: 'Белый мрамор',
    red_granite: 'Красный гранит',
    beige_granite: 'Бежевый гранит',
    gray_granite: 'Серый гранит',
    tile_gray: 'Серая брусчатка',
    tile_black: 'Чёрная брусчатка',
    tile_beige: 'Бежевая брусчатка',
    tile_dark: 'Тёмная брусчатка',
    tile_light: 'Светлая брусчатка',
    tile_marble: 'Мраморная брусчатка',
    tile_red: 'Красная брусчатка',
    tile_brown: 'Коричневая брусчатка',
    tile_blue: 'Синяя брусчатка',
    tile_green: 'Зелёная брусчатка',
    sand: 'Песок',
    gravel: 'Щебень',
    geotextile: 'Геотекстиль',
    concrete: 'Бетон'
};

const catalogFinishLabels = {
    paver: 'Укладка брусчатки',
    slab: 'Тротуарная плитка',
    'site_layer:sand': 'Песчаная постель',
    'site_layer:gravel': 'Щебёночный слой основания',
    'site_layer:geotextile': 'Разделительный геотекстиль',
    site_fill: 'Отсыпка площадки'
};

const flowerbedPriceLabels = {
    grass: 'Газон',
    gravel: 'Гравий',
    marble_chips: 'Мраморная крошка',
    red_gravel: 'Красный гравий',
    blue_gravel: 'Синий гравий',
    black_gravel: 'Чёрная галька',
    sand: 'Песок',
    flowers: 'Цветущий газон',
    moss: 'Мох'
};

const fencePriceLabels = {
    pipe: 'Труба',
    chain: 'Цепь',
    casting: 'Литье',
    model_3d: '3D Модель',
    venzel: 'Вензель'
};

function getPriceValue(key) {
    const value = Number(prices?.[key]);
    return Number.isFinite(value) && value >= 0 ? value : 0;
}

function getPriceValueOrDefault(key, fallback) {
    return prices && Object.prototype.hasOwnProperty.call(prices, key)
        ? getPriceValue(key)
        : fallback;
}

function isPriceSettingEnabled(key) {
    const value = priceSettings?.[key];
    return value === true || value === 1 || value === '1' || value === 'true';
}

function isPriceIntentionallyZero(key) {
    return priceFlags?.[key]?.zero_means_included === true;
}

function addMissingWorkRate(target, key, label, unit) {
    if (getPriceValue(key) <= 0 && !isPriceIntentionallyZero(key)) {
        target.push(`${label}: не задана цена работы (${unit})`);
    }
}

function getPriceSettingNumber(key) {
    const value = Number(priceSettings?.[key]);
    return Number.isFinite(value) && value >= 0 ? value : 0;
}

const tileMaterialLabels = {
    marble: 'Мрамор',
    gabbro: 'Габбро',
    other: 'Другое'
};

function getSceneMonuments() {
    const manager = window.multiMonumentManager;
    const duplicates = Array.isArray(manager?.monuments)
        ? manager.monuments.map((monument, index) => {
            const duplicateData = (
                manager.currentMode === 'duplicator' &&
                manager.activeIndex === index
            )
                ? getActivePricingMonument()
                : (monument?.data || {});
            return { ...state, ...duplicateData };
        })
        : [];
    return [state, ...duplicates];
}

function getPricingMonuments() {
    const checkbox = document.getElementById('includeDuplicatorsInPrice');
    const shouldInclude = checkbox
        ? checkbox.checked
        : state.includeDuplicatorsInPrice === true;

    if (!shouldInclude) return [state];
    return getSceneMonuments();
}

function getActivePricingMonument() {
    const manager = window.multiMonumentManager;
    if (
        manager?.currentMode === 'duplicator' &&
        manager.activeIndex >= 0 &&
        manager.monuments?.[manager.activeIndex]
    ) {
        const monument = manager.monuments[manager.activeIndex];
        return manager.pendingIndex === manager.activeIndex && manager.pendingChanges
            ? { ...(monument.data || {}), ...manager.pendingChanges }
            : (monument.data || state);
    }
    return state;
}

function buildPriceBreakdown() {
    const rows = [];
    let total = 0;
    const addRow = (name, desc, price) => {
        const amount = Number(price);
        if (!(amount > 0)) return;
        total += amount;
        rows.push({ name, desc, price: amount });
    };

    const missingCatalogPrices = [];
    const addCatalogComponent = (name, product, material, dimensions, finish = '', count = 1) => {
        const match = findMaterialPrice(product, material, dimensions, finish);
        if (!match) {
            const d = match?.dimensions || Object.fromEntries(
                Object.entries(dimensions).map(([key,value]) => [key, roundDimensionUp100(value)])
            );
            const missingMaterialLabel = materialPriceLabels[material] || 'Материал';
            const missingFinishLabel = catalogFinishLabels[finish] || finish;
            missingCatalogPrices.push(`${name}: ${missingMaterialLabel}, ${d.width_mm || 0}×${d.height_mm || 0}×${d.depth_mm || 0} мм${missingFinishLabel ? ', ' + missingFinishLabel : ''}`);
            return 0;
        }
        const amount = match.price * count;
        const unit = product === 'curb'
            ? 'п.м.'
            : product === 'tile'
                ? 'м²'
                : finish === 'site_fill'
                    ? 'м²'
                    : finish.startsWith('site_layer:geotextile')
                        ? 'м²'
                        : finish.startsWith('site_layer:')
                            ? 'м³'
                            : 'шт.';
        total += amount;
        const materialLabel = materialPriceLabels[material] || 'Материал';
        const finishLabel = catalogFinishLabels[finish] || '';
        const isSiteLayer = finish.startsWith('site_layer:');
        const dimensionsLabel = isSiteLayer || finish === 'site_fill'
            ? ''
            : product === 'tile'
                ? (finish === 'slab'
                    ? `${dimensions.width_mm}×${dimensions.height_mm}×${dimensions.thickness_mm} мм`
                    : '200×200 и 200×100 мм, толщина 60 мм')
                : `${match.dimensions.width_mm}×${match.dimensions.height_mm}×${match.dimensions.depth_mm} мм`;
        const descriptionParts = [
            finishLabel && finish !== 'paver' && finish !== 'slab' ? finishLabel : materialLabel,
            dimensionsLabel,
            `${match.price} ₽/${unit} × ${Number(count).toFixed(2)} ${unit}`
        ].filter(Boolean);
        rows.push({
            name,
            desc: descriptionParts.join('; '),
            price: amount
        });
        return amount;
    };
    const addStoneLikeCharges = (name, workName, material, area, scale, dimensions = {}) => {
        const safeScale = Number(scale) > 0 ? Number(scale) : 1;
        const baseDimensions = {
            width_mm: dimensions.width_mm || Math.sqrt(Math.max(0, area)) * 1000,
            height_mm: dimensions.height_mm || Math.sqrt(Math.max(0, area)) * 1000,
            depth_mm: dimensions.depth_mm || 50,
            thickness_mm: dimensions.thickness_mm || 50
        };
        addCatalogComponent(name, 'grave_slab', material, baseDimensions, dimensions.finish || '', safeScale);
        addRow(workName, safeScale === 1 ? 'Фиксированная цена' : `Фиксированная цена × ${safeScale.toFixed(2)}`, getPriceValue('stele_work') * safeScale);
    };

    const monuments = getPricingMonuments();
    const steleParts = [];
    const pedestalParts = [];
    let steleTotal = 0;
    let pedestalCount = 0;
    let pedestalTotal = 0;
    monuments.forEach((monument, index) => {
        const material = monument.material || 'granite';
        const width = Number(monument.width) || 0.6;
        const height = Number(monument.height) || 1.2;
        const depth = Math.max(0.001, Number(monument.depth) || 0.07);
        const dimensions = {
            width_mm: width * 1000,
            height_mm: height * 1000,
            depth_mm: 0,
            thickness_mm: depth * 1000
        };
        // Совместимость со старыми строками прайса: толщина стелы
        // могла ошибочно сохраняться в поле finish (например, "70").
        const getSteleThicknessMm = row => {
            const savedThickness = Number(row?.thickness_mm);
            if (Number.isFinite(savedThickness) && savedThickness > 0) return savedThickness;
            const legacyFinishThickness = String(row?.finish ?? '').trim().match(/^(\d+(?:[.,]\d+)?)$/);
            return legacyFinishThickness ? Number(legacyFinishThickness[1].replace(',', '.')) : 0;
        };
        const baseRows = materialPriceRows.filter(row =>
            row.material === material &&
            row.product === 'stele' &&
            Number(row.width_mm) > 0 &&
            Number(row.height_mm) > 0 &&
            getSteleThicknessMm(row) > 0 &&
            Number(row.price) > 0
        );
        // Для стел используем только цену конкретного размера из клиентского прайса.
        // Ширина и высота могут быть записаны в обратном порядке: поворот стелы
        // не меняет её цену. Пропорциональный пересчёт от маленькой заготовки запрещён.
        const requestedWidthMm = Math.round(dimensions.width_mm);
        const requestedHeightMm = Math.round(dimensions.height_mm);
        const requestedThicknessMm = Math.round(dimensions.thickness_mm);
        const modelIdForPrice=monument.steleModel||monument.steleType;
        const modelConfigForPrice=modelIdForPrice?customModels[modelIdForPrice]:null;
        const isCarvedPrice=String(modelConfigForPrice?.category||'').toLowerCase()==='carved';
        const selectedCarvedBase=isCarvedPrice
            ? materialPriceRows.find(row=>Number(row.id)===Number(modelConfigForPrice.base_material_price_row_id))
            : null;
        const baseMaterial=isCarvedPrice?(selectedCarvedBase?.material||modelConfigForPrice?.base_material||material):material;
        const exactRows = isCarvedPrice
            ? (selectedCarvedBase&&selectedCarvedBase.product==='stele'&&
                ((Number(selectedCarvedBase.width_mm)===requestedWidthMm&&Number(selectedCarvedBase.height_mm)===requestedHeightMm)||
                 (Number(selectedCarvedBase.width_mm)===requestedHeightMm&&Number(selectedCarvedBase.height_mm)===requestedWidthMm))&&
                getSteleThicknessMm(selectedCarvedBase)===requestedThicknessMm&&Number(selectedCarvedBase.depth_mm||0)===0
                ? [selectedCarvedBase] : [])
            : baseRows.filter(row => {
                const rowWidthMm = Number(row.width_mm);
                const rowHeightMm = Number(row.height_mm);
                const sameOrientation =
                    rowWidthMm === requestedWidthMm && rowHeightMm === requestedHeightMm;
                const rotatedOrientation =
                    rowWidthMm === requestedHeightMm && rowHeightMm === requestedWidthMm;
                return (sameOrientation || rotatedOrientation) &&
                    getSteleThicknessMm(row) === requestedThicknessMm &&
                    Number(row.depth_mm || 0) === 0;
            });
        const exactPrices = [...new Set(exactRows.map(row => Number(row.price)))];
        const exactPrice = exactPrices.length === 1 ? exactPrices[0] : null;
        if (exactPrice !== null) {
            steleTotal += exactPrice;
            steleParts.push(`Основной памятник: ${requestedWidthMm}×${requestedHeightMm}×${requestedThicknessMm} мм (Ш×В×Т), ${materialPriceLabels[baseMaterial] || baseMaterial}; точная цена из клиентского прайса: ${exactPrice} ₽`);
        } else if (exactPrices.length > 1) {
            missingCatalogPrices.push(
                `Стела: для ${requestedWidthMm}×${requestedHeightMm}×${requestedThicknessMm} мм, ${materialPriceLabels[baseMaterial] || baseMaterial}, в клиентском прайсе указаны разные цены (${exactPrices.join(' ₽, ')} ₽). Требуется проверить прайс`
            );
        } else {
            missingCatalogPrices.push(
                `Стела: в клиентском прайсе нет точной цены для ${requestedWidthMm}×${requestedHeightMm}×${requestedThicknessMm} мм, ${materialPriceLabels[baseMaterial] || baseMaterial}. Пропорциональный расчёт не применяется`
            );
        }

        if (monument.pedestalEnabled !== false) {
            pedestalCount++;
            const pedestalMaterial = monument.pedestalMaterial || material;

            // Размеры тумбы рассчитываются по той же формуле, что и 3D-модель:
            // ширина стелы + 10% с каждой стороны, высота не менее 120 мм,
            // глубина не менее 150 мм и 1.875 толщины стелы.
            const steleWidthMm = (Number(monument.width) || 0.6) * 1000;
            const steleHeightMm = (Number(monument.height) || 1.2) * 1000;
            const steleThicknessMm = (Number(monument.depth) || 0.07) * 1000;
            const sideMarginMm = Number(monument.stelePedestalSideMargin) > 0
                ? Number(monument.stelePedestalSideMargin) * 1000
                : steleWidthMm * 0.10;
            const pedestalDimensions = {
                width_mm: steleWidthMm + sideMarginMm * 2,
                height_mm: Number(monument.stelePedestalHeight) > 0
                    ? Number(monument.stelePedestalHeight) * 1000
                    : Math.max(120, steleHeightMm * 0.10),
                depth_mm: Number(monument.stelePedestalDepth) > 0
                    ? Number(monument.stelePedestalDepth) * 1000
                    : Math.max(150, steleThicknessMm * 1.875),
                thickness_mm: 0
            };
            const pedestalMatch = findNearestLargerMaterialPrice(
                'pedestal',
                pedestalMaterial,
                pedestalDimensions,
                monument.pedestalFinish || ''
            );
            if (pedestalMatch) {
                pedestalTotal += pedestalMatch.price;
                pedestalParts.push(
                    `№${index + 1}: требуется ${Math.ceil(pedestalDimensions.width_mm)}×${Math.ceil(pedestalDimensions.height_mm)}×${Math.ceil(pedestalDimensions.depth_mm)} мм; подобрана ${pedestalMatch.dimensions.width_mm}×${pedestalMatch.dimensions.height_mm}×${pedestalMatch.dimensions.depth_mm} мм — ${pedestalMatch.price} ₽`
                );
            } else {
                missingCatalogPrices.push(
                    `Тумба №${index + 1}: ${pedestalMaterial}, нет позиции не меньше ${Math.ceil(pedestalDimensions.width_mm)}×${Math.ceil(pedestalDimensions.height_mm)}×${Math.ceil(pedestalDimensions.depth_mm)} мм`
                );
            }
        }
    });

    addRow(
        monuments.length === 1 ? '🪦 Стела' : `🪦 Стелы (${monuments.length} шт)`,
        steleParts.join('; '),
        steleTotal
    );
    const workTotals={machine:0,master:0,other:0,polish:0};
    const workDetails={machine:[],master:[],other:[],polish:[]};
    const defaultRates=window.steleWorkSettings||{machine_rate:1300,master_rate:1300};
    monuments.forEach((monument,index)=>{
        const modelId=monument.steleModel||monument.steleType;
        const config=modelId?customModels[modelId]:null;
        if(!config)return;
        let snap=monument.steleWorkSnapshot;
        if(!snap||snap.modelId!==modelId){
            const machineHours=Number(config.machine_hours)||0,masterHours=Number(config.master_hours)||0;
            const machineRate=config.machine_rate==null?(Number(defaultRates.machine_rate)||1300):Number(config.machine_rate);
            const masterRate=config.master_rate==null?(Number(defaultRates.master_rate)||1300):Number(config.master_rate);
            const polishMode=['hours','fixed'].includes(config.polish_mode)?config.polish_mode:'none';
            snap={
                modelId,modelName:config.name||modelId,machineHours,machineRate,machineCost:machineHours*machineRate,
                masterHours,masterRate,masterCost:masterHours*masterRate,otherCost:Number(config.other_cost)||0,
                polishMode,polishHours:polishMode==='hours'?(Number(config.polish_hours)||0):0,
                polishCost:polishMode==='hours'?(Number(config.polish_hours)||0)*masterRate:
                    polishMode==='fixed'?(Number(config.polish_cost)||0):0
            };
            monument.steleWorkSnapshot=snap;
            if (index > 0) {
                const duplicate = window.multiMonumentManager?.monuments?.[index - 1];
                if (duplicate?.data) duplicate.data.steleWorkSnapshot = snap;
            }
        }
        const label=`Стела №${index+1} «${snap.modelName}»`;
        if(snap.machineCost>0){workTotals.machine+=snap.machineCost;workDetails.machine.push(`${label}: ${snap.machineHours} ч × ${snap.machineRate} ₽ = ${snap.machineCost.toFixed(0)} ₽`);}
        if(snap.masterCost>0){workTotals.master+=snap.masterCost;workDetails.master.push(`${label}: ${snap.masterHours} ч × ${snap.masterRate} ₽ = ${snap.masterCost.toFixed(0)} ₽`);}
        const carvedModel=String(config.category||'').toLowerCase()==='carved';
        if(!carvedModel&&snap.otherCost>0){workTotals.other+=snap.otherCost;workDetails.other.push(`${label}: фиксированно ${snap.otherCost.toFixed(0)} ₽`);}
        if(!carvedModel&&snap.polishCost>0){workTotals.polish+=snap.polishCost;workDetails.polish.push(snap.polishMode==='hours'
            ? `${label}: полировка ${snap.polishHours} ч × ${snap.masterRate} ₽ = ${snap.polishCost.toFixed(0)} ₽`
            : `${label}: полировка фиксированно ${snap.polishCost.toFixed(0)} ₽`);}
    });
    addRow('⚙️ Работа станка',workDetails.machine.join('; '),workTotals.machine);
    addRow('🧑‍🔧 Работа мастера',workDetails.master.join('; '),workTotals.master);
    addRow('Прочие расходы по стелам',workDetails.other.join('; '),workTotals.other);
    addRow('✨ Полировка резьбы',workDetails.polish.join('; '),workTotals.polish);
    addRow(
        pedestalCount === 1 ? '🧱 Тумба' : `🧱 Тумбы (${pedestalCount} шт)`,
        pedestalParts.join('; '),
        pedestalTotal
    );
    const backgroundPricePerM2 = getPriceValue('background_price_per_m2');
    let backgroundAreaTotal = 0;
    const backgroundParts = [];

    monuments.forEach((monument, index) => {
        if (!monument.backgroundId || monument.backgroundId === 'none') return;

        const width = Number(monument.width) || 0.6;
        const height = Number(monument.height) || 1.2;
        const area = width * height;
        backgroundAreaTotal += area;
        backgroundParts.push(`№${index + 1}: ${area.toFixed(2)} м²`);
    });

    addRow(
        '🖼️ Фон стелы',
        `Площадь: ${backgroundAreaTotal.toFixed(2)} м² × ${backgroundPricePerM2} ₽/м²; ${backgroundParts.join('; ')}`,
        backgroundAreaTotal * backgroundPricePerM2
    );

    const tileWorkPrice = getPriceValue('tile_work_per_m2');
    let tileAreaTotal = 0;
    const tileParts = [];

    monuments.forEach((monument, index) => {
        const area = monument.flowerEnabled !== false
            ? (Number(monument.flowerWidth) || 0) * (Number(monument.flowerLength) || 0)
            : 0;
        if (!['marble', 'gabbro', 'other'].includes(monument.tileMaterial) || area <= 0) return;

        tileAreaTotal += area;
        addCatalogComponent(
            `🧱 Плитка облицовки №${index + 1}`,
            'tile',
            monument.tileMaterial,
            { width_mm: 0, height_mm: 0, depth_mm: 0, thickness_mm: 0 },
            'flowerbed_cladding',
            area
        );
        tileParts.push(`№${index + 1}: ${tileMaterialLabels[monument.tileMaterial] || monument.tileMaterial}, ${area.toFixed(2)} м²`);
    });

    if (tileAreaTotal > 0) {
        addRow(
            '🔧 Работа по облицовке плиткой',
            `Площадь: ${tileAreaTotal.toFixed(2)} м² × ${tileWorkPrice} ₽/м²`,
            tileAreaTotal * tileWorkPrice
        );
    }

    // Текст включается в стоимость только для активных разделов комплектации.
    const inscriptionsEnabled = document.querySelector('[data-module-toggle="inscriptions"]')?.checked !== false;
    const epitaphEnabled = document.querySelector('[data-module-toggle="epitaph"]')?.checked !== false;
    const textCharacterPrice = getPriceValueOrDefault('text_character_price', 80);
    let textCharacterCount = 0;
    const textCharacterParts = [];
    monuments.forEach((monument, index) => {
        const fields = [];
        if (inscriptionsEnabled) {
            fields.push(['ФИО', monument.fullName], ['Даты', monument.dates]);
        }
        if (epitaphEnabled) {
            fields.push(['Эпитафия', monument.epitaph]);
        }
        fields.forEach(([label, value]) => {
            const count = Array.from(String(value || '').replace(/[\\r\\n]/g, '')).length;
            if (!count) return;
            textCharacterCount += count;
            textCharacterParts.push(`№${index + 1} ${label}: ${count} симв.`);
        });
    });
    if (textCharacterCount > 0) {
        addRow(
            '✍️ Нанесение текста',
            `${textCharacterParts.join('; ')}; ${textCharacterCount} символов × ${textCharacterPrice} ₽`,
            textCharacterCount * textCharacterPrice
        );
    }

    let engravingPriceTotal = 0;
    let engravingCount = 0;
    const engravingDescParts = [];
    const addEngravings = (list, sideLabel) => {
        if (!Array.isArray(list)) return;
        list.forEach(eng => {
            const scale = Number(eng.scale) > 0 ? Number(eng.scale) : 1;
            const price = getPriceValue('engraving') * scale;
            engravingPriceTotal += price;
            engravingCount++;
            const name = engravingsConfig[eng.type]?.name || eng.type;
            engravingDescParts.push(`${name} (${sideLabel}) ×${scale.toFixed(1)}`);
        });
    };
    monuments.forEach((monument, index) => {
        addEngravings(monument.engravingsFront, `№${index + 1} перед`);
        addEngravings(monument.engravingsBack, `№${index + 1} зад`);
    });
    if (engravingPriceTotal > 0) {
        addRow(
            `🎨 Гравировки (${engravingCount} шт)`,
            engravingDescParts.join('; '),
            engravingPriceTotal
        );
    }

    const hasPhotoPrice = prices && Object.prototype.hasOwnProperty.call(prices, 'photo_price');
    const configuredPhotoPrice = hasPhotoPrice ? getPriceValue('photo_price') : 0;
    const photoPriceIsIntentionallyZero = priceFlags?.photo_price?.zero_means_included === true;
    const photoBasePrice = hasPhotoPrice && (configuredPhotoPrice > 0 || photoPriceIsIntentionallyZero)
        ? configuredPhotoPrice
        : getPriceValue('photo');
    const photoTypicalWidthMm = 300;
    const photoTypicalHeightMm = 150;
    let photoTotal = 0;
    let photoCount = 0;
    const photoParts = [];

    monuments.forEach((monument, index) => {
        if (!monument.textureUrl) return;

        const widthMm = Number(monument.photoWidthMm) || 100;
        const heightMm = Number(monument.photoHeightMm) || 140;
        const areaRatio = (widthMm * heightMm) /
            (photoTypicalWidthMm * photoTypicalHeightMm);
        const photoScale = Math.max(1, areaRatio);
        const price = photoBasePrice * photoScale;

        photoCount++;
        photoTotal += price;
        photoParts.push(
            `№${index + 1}: ${widthMm}×${heightMm} мм ×${photoScale.toFixed(2)}`
        );
    });

    addRow(
        photoCount === 1 ? '🖼️ Фото на памятник' : `🖼️ Фото (${photoCount} шт)`,
        `${photoParts.join('; ')}; типовое ${photoTypicalWidthMm / 10}×${photoTypicalHeightMm / 10} см`,
        photoTotal
    );

    const decorations = Array.isArray(state.decorations) ? state.decorations : [];
    if (decorations.length) {
        const labels = decorations.map((item, index) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object') {
                return item.name || item.title || item.type || `элемент №${index + 1}`;
            }
            return `элемент №${index + 1}`;
        });
        missingCatalogPrices.push(
            `Декор не включён в итог: для выбранных элементов пока не настроены правила цены (${labels.join(', ')})`
        );
    }

    monuments.forEach((monument, index) => {
        if (monument.flowerEnabled === false) return;
        const flowerWidth = Number(monument.flowerWidth) || 0;
        const flowerLength = Number(monument.flowerLength) || 0;
        if (flowerWidth <= 0 || flowerLength <= 0) return;

        const flowerArea = flowerWidth * flowerLength;
        if ((monument.flowerbedMode || state.flowerbedMode) === 'slab') {
            const slabMaterial = monument.graveSlabMaterial || state.graveSlabMaterial || monument.material || 'granite';
            const slabScale = Number(monument.graveSlabScale ?? state.graveSlabScale) > 0
                ? Number(monument.graveSlabScale ?? state.graveSlabScale)
                : 1;
            addStoneLikeCharges(
                `🪦 Надгробная плита №${index + 1}`,
                `🔧 Изготовление плиты №${index + 1}`,
                slabMaterial,
                flowerArea,
                slabScale,
                {
                    width_mm: flowerWidth * 1000,
                    height_mm: flowerLength * 1000,
                    depth_mm: 50,
                    thickness_mm: 50
                }
            );
        } else {
            const flowerMaterial = monument.borderMaterial || monument.baseMaterial || monument.material || 'granite';
            const borderWidthMm = 50;
            const borderHeightMm = 60;
            const overlapMm = 10;

            // В 3D-цветнике четыре отдельные балки:
            // две короткие по внешней ширине и две длинные по внешней длине.
            const shortBoardLengthMm = flowerWidth * 1000 + borderWidthMm * 2;
            const longBoardLengthMm = flowerLength * 1000 + borderWidthMm * 2 - overlapMm * 2;
            const boardSpecs = [
                { label: '2 короткие палки', length_mm: shortBoardLengthMm, count: 2 },
                { label: '2 длинные палки', length_mm: longBoardLengthMm, count: 2 }
            ];
            const boardPriceParts = [];
            let flowerbedTotal = 0;
            let missingBoardPrice = false;

            boardSpecs.forEach(board => {
                const boardDimensions = {
                    width_mm: board.length_mm,
                    height_mm: borderHeightMm,
                    depth_mm: borderWidthMm,
                    thickness_mm: borderWidthMm
                };
                const boardMatch = findNearestLargerMaterialPrice(
                    'flowerbed',
                    flowerMaterial,
                    boardDimensions,
                    monument.flowerbedFinish || ''
                );

                if (!boardMatch) {
                    missingBoardPrice = true;
                    missingCatalogPrices.push(
                        `Цветник №${index + 1}, ${board.label}: ${flowerMaterial}, нет палки не меньше ${Math.ceil(boardDimensions.width_mm)}×${boardDimensions.height_mm}×${boardDimensions.depth_mm} мм`
                    );
                    return;
                }

                const lineTotal = boardMatch.price * board.count;
                flowerbedTotal += lineTotal;
                boardPriceParts.push(
                    `${board.label}: ${boardMatch.dimensions.width_mm}×${boardMatch.dimensions.height_mm}×${boardMatch.dimensions.depth_mm} мм × ${board.count} × ${boardMatch.price} ₽ = ${lineTotal} ₽`
                );
            });

            // Не показываем частичную стоимость: цветник считается только
            // если найдены цены и для коротких, и для длинных палок.
            if (!missingBoardPrice) {
                addRow(
                    `🌿 Цветник №${index + 1}`,
                    `${materialPriceLabels[flowerMaterial] || flowerMaterial}; ${boardPriceParts.join('; ')}`,
                    flowerbedTotal
                );
            }
        }
    });

    if (state.fenceEnabled && state.fenceType !== 'none') {
        const fenceWidth = Number(state.fenceWidth) || 0;
        const fenceLength = Number(state.fenceLength) || 0;
        let fencePerimeter = (fenceWidth + fenceLength) * 2;
        if (state.fenceGateSide !== 'none') {
            const gateWidth = Number(state.gateWidth) || 0;
            fencePerimeter = Math.max(0, fencePerimeter - gateWidth);
        }
        const fenceHeight = Number(state.fenceHeight) || 0;
        const fenceBaseHeight = getPriceValue('fence_base_height');
        const fenceHeightFactor = fenceBaseHeight > 0 ? fenceHeight / fenceBaseHeight : 0;
        const fencePriceKey = {
            pipe: 'fence_pipe_per_m',
            chain: 'fence_chain_per_m',
            model_3d: 'fence_model_3d_per_m',
            casting: 'fence_casting_per_m',
            venzel: 'fence_venzel_per_m'
        }[state.fenceType];
        const fencePrice = fencePriceKey && Object.prototype.hasOwnProperty.call(prices || {}, fencePriceKey)
            ? getPriceValue(fencePriceKey)
            : getPriceValue('fence_per_m');
        addRow(
            '🚧 Оградка',
            `${fencePriceLabels[state.fenceType] || state.fenceType}, ${fencePerimeter.toFixed(2)} м × ${fencePrice} ₽/м × ${fenceHeightFactor.toFixed(2)} (высота ${fenceHeight.toFixed(2)} м)`,
            fencePerimeter * fencePrice * fenceHeightFactor
        );

        if (state.fenceGateEnabled !== false && state.fenceGateSide !== 'none') {
            const gatePrice = getPriceValue('gate_price');
            addRow('🚪 Калитка', '1 шт.', gatePrice);
        }
    }

    if (state.pathEnabled) {
        const fenceWidth = Math.max(0, Number(state.fenceWidth) || 0);
        const fenceLength = Math.max(0, Number(state.fenceLength) || 0);
        // Match the 3D top surface: 50 mm of paving beyond every fence edge.
        const pavedWidth = fenceWidth + 0.10;
        const pavedLength = fenceLength + 0.10;
        const siteArea = pavedWidth * pavedLength;
        const monumentsArea = getSceneMonuments().reduce((sum, monument) => {
            if (monument.baseEnabled === false) return sum;
            const baseWidth = Number(monument.graveWidth) || 0.9;
            const baseLength = Number(monument.graveLength) || 1.5;
            return sum + baseWidth * baseLength;
        }, 0);
        const coverageArea = Math.max(0, siteArea - monumentsArea);
        const material = state.pathMaterial || 'tile_gray';
        const surfaceType = state.pathSurfaceType || 'paver';
        const surfaceLabel = surfaceType === 'slab' ? 'тротуарная плитка' : 'брусчатка';
        const tileMaterials = material.startsWith('tile_');
        const materialLabels = {
            tile_black: surfaceType === 'slab' ? 'Чёрная тротуарная плитка' : 'Чёрная брусчатка',
            tile_gray: surfaceType === 'slab' ? 'Серая тротуарная плитка' : 'Серая брусчатка',
            tile_beige: surfaceType === 'slab' ? 'Бежевая тротуарная плитка' : 'Бежевая брусчатка',
            tile_dark: surfaceType === 'slab' ? 'Тёмная тротуарная плитка' : 'Тёмная брусчатка',
            tile_light: surfaceType === 'slab' ? 'Светлая тротуарная плитка' : 'Светлая брусчатка',
            tile_marble: 'Мраморная брусчатка',
            tile_red: 'Красная тротуарная плитка',
            gravel: 'Гравий', sand: 'Песок', grass: 'Газон',
            flowers: 'Цветы', marble_chips: 'Мраморная крошка'
        };
        if (tileMaterials) {
            const catalogMaterial = surfaceType === 'slab'
                ? (state.pathSlabMaterial || material)
                : (state.pathPaverMaterial || material);
            const slabFormat = state.pathSlabFormat || 'square300';
            const slabSpecs = {
                square300: { width_mm: 300, height_mm: 300, depth_mm: 50, thickness_mm: 50 },
                square500: { width_mm: 500, height_mm: 500, depth_mm: 50, thickness_mm: 50 },
                rectangle: { width_mm: 200, height_mm: 100, depth_mm: 60, thickness_mm: 60 },
                old_city: { width_mm: 80, height_mm: 160, depth_mm: 60, thickness_mm: 60 },
                stone: { width_mm: 300, height_mm: 300, depth_mm: 50, thickness_mm: 50 }
            };
            const tileDimensions = surfaceType === 'slab'
                ? (slabSpecs[slabFormat] || slabSpecs.square300)
                : { width_mm: 200, height_mm: 200, depth_mm: 60, thickness_mm: 60 };
            // Keep the installed area for labor, but buy 5% extra for cuts and breakage.
            const tileMaterialArea = coverageArea * 1.05;
            addCatalogComponent(
                `🛤️ Покрытие площадки — ${surfaceLabel} (запас 5% на подрезку)`,
                'tile',
                catalogMaterial,
                tileDimensions,
                surfaceType,
                tileMaterialArea
            );
            const tileWorkPriceKey = surfaceType === 'slab' && Object.prototype.hasOwnProperty.call(prices || {}, 'path_slab_work_per_m2')
                ? 'path_slab_work_per_m2'
                : 'path_tile_work_per_m2';
            const tileWorkPrice = getPriceValue(tileWorkPriceKey);
            addRow(
                `🔧 Укладка ${surfaceLabel}`,
                `${coverageArea.toFixed(2)} м² × ${tileWorkPrice} ₽/м²`,
                coverageArea * tileWorkPrice
            );
            if (coverageArea > 0) {
                addMissingWorkRate(missingCatalogPrices,
                    tileWorkPriceKey,
                    `Укладка ${surfaceLabel}`,
                    '₽/м²'
                );
            }
        } else {
            addCatalogComponent(
                `🪨 Покрытие площадки — ${materialLabels[material] || material}`,
                'other',
                material,
                { width_mm: 0, height_mm: 0, depth_mm: 0, thickness_mm: 0 },
                'site_fill',
                coverageArea
            );
            const workPrice = getPriceValue('site_fill_work_per_m2');
            addRow(
                '🔧 Устройство отсыпки / покрытия',
                `${coverageArea.toFixed(2)} м² × ${workPrice} ₽/м² работы`,
                coverageArea * workPrice
            );
            if (coverageArea > 0) {
                addMissingWorkRate(missingCatalogPrices,'site_fill_work_per_m2', 'Устройство отсыпки / покрытия', '₽/м²');
            }
        }

        // Add the underlying construction layers by actual thickness and volume.
        const layerTotals = getSiteSurfaceLayerTotals(
            material,
            coverageArea,
            surfaceType,
            state.pathSlabFormat || 'square300',
            { width: pavedWidth, length: pavedLength, excludedArea: monumentsArea }
        );
        const profile = layerTotals.profile;
        const excavationDepth = profile.top.thickness + profile.layers.reduce((sum, layer) => sum + layer.thickness, 0);
        const excavationVolume = coverageArea * profile.top.thickness +
            layerTotals.layers.reduce((sum, layer) => sum + layer.volume, 0);
        const excavationRate = getPriceValue('site_excavation_per_m3');
        const prepRate = getPriceValue('site_base_preparation_per_m2');
        const preparationArea = layerTotals.layers[0]?.area || coverageArea;
        if (prepRate > 0 && preparationArea > 0) {
            addRow('🔧 Подготовка и планировка основания',
                `${preparationArea.toFixed(2)} м² × ${prepRate} ₽/м²`,
                preparationArea * prepRate);
        } else if (preparationArea > 0) {
            addMissingWorkRate(missingCatalogPrices,'site_base_preparation_per_m2', 'Подготовка и планировка основания', '₽/м²');
        }
        if (excavationRate > 0 && excavationVolume > 0) {
            addRow('🚜 Выемка грунта под конструкцию',
                `${excavationVolume.toFixed(3)} м³ × ${excavationRate} ₽/м³ (объём учитывает расширение нижних слоёв; максимальная глубина ${(excavationDepth * 100).toFixed(1)} см)`,
                excavationVolume * excavationRate);
        } else if (excavationVolume > 0) {
            addMissingWorkRate(missingCatalogPrices,'site_excavation_per_m3', 'Выемка грунта под конструкцию', '₽/м³');
        }

        for (const layer of layerTotals.layers) {
            const thicknessCm = (layer.thickness * 100).toFixed(1);
            if (layer.kind === 'sand' || layer.kind === 'gravel' || layer.kind === 'screenings' || layer.kind === 'geotextile') {
                const isGeotextile = layer.kind === 'geotextile';
                const materialKey = isGeotextile ? 'geotextile' : (layer.kind === 'sand' ? 'sand' : 'gravel');
                const quantity = isGeotextile ? layer.area * 1.10 : layer.volume;
                const unit = isGeotextile ? 'м²' : 'м³';
                addCatalogComponent(
                    `📦 ${layer.label} — материал${isGeotextile ? ' (запас 10% на нахлёсты)' : ''}`,
                    'other',
                    materialKey,
                    { width_mm: 0, height_mm: 0, depth_mm: 0, thickness_mm: 0 },
                    `site_layer:${materialKey}`,
                    quantity
                );
                void thicknessCm;
                void unit;
            }
        }
        const compactionRate = getPriceValue('site_compaction_per_m3');
        const compactableVolume = layerTotals.layers
            .filter(layer => layer.kind === 'sand' || layer.kind === 'gravel' || layer.kind === 'screenings')
            .reduce((sum, layer) => sum + layer.volume, 0);
        if (compactionRate > 0 && compactableVolume > 0) {
            addRow('🔧 Уплотнение песка и щебня',
                `${compactableVolume.toFixed(3)} м³ × ${compactionRate} ₽/м³`,
                compactableVolume * compactionRate);
        } else if (compactableVolume > 0) {
            addMissingWorkRate(missingCatalogPrices,'site_compaction_per_m3', 'Уплотнение песка и щебня', '₽/м³');
        }
    }

    // Смета учитывает бордюр только после его фактического добавления
    // в основную сцену, а не только по включённому флажку интерфейса.
    const hasSiteCurbInScene = window.monumentGroup?.children?.some(
        child => child.userData?.isSiteCurb === true
    ) === true;

    if (state.curbVisible && hasSiteCurbInScene) {
        const width = Math.max(0.2, Number(state.fenceWidth) || 1.5);
        const length = Math.max(0.2, Number(state.fenceLength) || 2.5);
        const gateSide = state.curbGateOpeningEnabled ? (state.fenceGateSide || 'none') : 'none';
        const requestedGateWidth = gateSide === 'none' ? 0 : Math.max(0, Number(state.gateWidth) || 0);
        const gateSpan = gateSide === 'left' || gateSide === 'right' ? length : width;
        const curbWidth = Math.max(0.03, Number(state.curbWidth) || 0.08);
        const gateOpening = Math.min(requestedGateWidth, Math.max(0, gateSpan - curbWidth * 2));
        const perimeter = 2 * (width + length);
        const curbLength = Math.max(0, perimeter - gateOpening);
        const curbMaterial = state.curbMaterial || 'granite';
        const curbHeightMm = Number(state.curbHeight) * 1000;
        const curbWidthMm = curbWidth * 1000;
        addCatalogComponent(
            '🧱 Бордюр площадки — материал',
            'curb',
            curbMaterial,
            {
                width_mm: 1000,
                height_mm: curbHeightMm,
                depth_mm: curbWidthMm,
                thickness_mm: curbWidthMm
            },
            '',
            curbLength
        );
        if (state.curbInstallEnabled !== false) {
            const installPrice = getPriceValue('site_curb_install_per_m');
            addRow('🔧 Установка бордюра площадки',
                `${curbLength.toFixed(2)} п.м. × ${installPrice} ₽/п.м.`,
                curbLength * installPrice);
            if (curbLength > 0) {
                addMissingWorkRate(missingCatalogPrices, 'site_curb_install_per_m', 'Установка бордюра площадки', '₽/п.м.');
            }
        }
    }

    const furnitureList = window.furniture3DManager?.furniture || [];
    const furnitureTotals = {
        table: { count: 0, total: 0, price: getPriceValue('table') },
        bench: { count: 0, total: 0, price: getPriceValue('bench') },
        picnic_set: { count: 0, total: 0, price: getPriceValue('picnic_set') }
    };
    furnitureList.forEach(item => {
        const group = furnitureTotals[item.type];
        if (!group) return;
        const scale = Number(item.scale) > 0 ? Number(item.scale) : 1;
        group.count++;
        group.total += group.price * scale;
    });
    addRow(
        '🪵 Столы',
        `${furnitureTotals.table.count} шт, с учётом масштаба каждого предмета`,
        furnitureTotals.table.total
    );
    addRow(
        '🪑 Скамейки',
        `${furnitureTotals.bench.count} шт, с учётом масштаба каждого предмета`,
        furnitureTotals.bench.total
    );
    addRow(
        '🧺 Наборы',
        `${furnitureTotals.picnic_set.count} шт, с учётом масштаба каждого предмета`,
        furnitureTotals.picnic_set.total
    );

    const vases = window.vasesManager?.vases || [];
    const vaseGroups = new Map();
    vases.forEach(vase => {
        const material = vase.material || vase.config?.defaultMaterial || 'marble';
        const scale = Number(vase.scale) > 0 ? Number(vase.scale) : 1;
        const vaseType = vase.vaseType || 'standard';
        const heightMm = Number(vase.config?.defaultHeight || 0.5) * 1000 * scale;
        const vaseDimensions = {
            width_mm: 0,
            height_mm: heightMm,
            depth_mm: 0,
            thickness_mm: 0
        };
        const vaseMatch = findMaterialPrice('other', material, vaseDimensions, `vase:${vaseType}`);
        if (!vaseMatch) {
            missingCatalogPrices.push(
                `Ваза ${vase.config?.name || vaseType}: материал ${material}, высота ${roundDimensionUp100(heightMm)} мм, тип vase:${vaseType}`
            );
        }
        const effectiveVasePrice = vaseMatch ? vaseMatch.price : 0;
        const key = `${material}|${scale}|${vaseType}`;
        const group = vaseGroups.get(key) || {
            material,
            scale,
            vaseType,
            count: 0,
            unitPrice: effectiveVasePrice,
            total: 0
        };
        group.count++;
        group.total += effectiveVasePrice;
        vaseGroups.set(key, group);
    });
    const vaseSummaryParts = [];
    vaseGroups.forEach(group => {
        const materialName = materialPriceLabels[group.material] || group.material;
        addRow(
            '🏺 Вазы',
            `${group.count} шт × ${group.unitPrice.toFixed(0)} ₽ (${group.vaseType}, ${materialName}, масштаб ${group.scale.toFixed(1)})`,
            group.total
        );
        vaseSummaryParts.push(`${group.count} шт. (${materialName}, масштаб ${group.scale.toFixed(1)})`);
    });

    if (isPriceSettingEnabled('include_delivery')) {
        addRow('🚚 Доставка', 'По городу', getPriceValue('delivery'));
    }

    const includeInstall =
        typeof state.includeInstall === 'boolean'
            ? state.includeInstall
            : isPriceSettingEnabled('include_install');

    if (includeInstall) {
        const installStelePedestal = getPriceValueOrDefault('install_stele_pedestal', 5000);
        const installFlowerbedPerMeter = getPriceValueOrDefault('install_flowerbed_per_m', 1000);
        const installationCount = monuments.length;
        addRow(
            '🔧 Установка стелы и тумбы',
            `${installationCount} компл. × ${installStelePedestal.toLocaleString('ru-RU')} ₽`,
            installStelePedestal * installationCount
        );

        let totalFlowerbedPerimeter = 0;
        let flowerbedCount = 0;
        const installFlowerbedParts = [];
        monuments.forEach((monument, index) => {
            if (monument.flowerEnabled === false) return;
            const width = Number(monument.flowerWidth) || 0;
            const length = Number(monument.flowerLength) || 0;
            if (width <= 0 || length <= 0) return;
            const perimeter = 2 * (width + length);
            totalFlowerbedPerimeter += perimeter;
            flowerbedCount++;
            installFlowerbedParts.push(`№${index + 1}: ${perimeter.toFixed(2)} м.п.`);
        });
        if (flowerbedCount > 0) {
            addRow(
                '🔧 Установка цветника',
                `${installFlowerbedParts.join('; ')}; всего ${totalFlowerbedPerimeter.toFixed(2)} м.п. × ${installFlowerbedPerMeter.toLocaleString('ru-RU')} ₽/м.п.`,
                totalFlowerbedPerimeter * installFlowerbedPerMeter
            );
        }
    }

    if (missingCatalogPrices.length) {
        rows.push({
            name: '⚠️ Требуется настройка прайса',
            desc: [...new Set(missingCatalogPrices)].join('; '),
            price: 0,
            missing: true
        });
    }

    return {
        total,
        rows,
        details: rows.map(row => `${row.name}: ${row.price.toFixed(0)} ₽`),
        vaseCount: vases.length,
        vaseSummary: vaseSummaryParts.join('; '),
        missingCatalogPrices: [...new Set(missingCatalogPrices)]
    };
}

function calculatePrice() {
    const breakdown = buildPriceBreakdown();
    const totalDisplay = document.getElementById('totalPriceDisplay');
    if (totalDisplay) {
        totalDisplay.innerText = breakdown.total.toLocaleString('ru-RU') + ' ₽';
    }
    const warningDisplay = document.getElementById('priceWarnings');
    if (warningDisplay) {
        const missing = breakdown.missingCatalogPrices || [];
        warningDisplay.textContent = missing.length
            ? `Предварительный расчёт: не найдены цены для ${missing.length} позиции(й). ${missing.join('; ')}`
            : '';
        warningDisplay.hidden = missing.length === 0;
    }
    return breakdown.total;
}

window.calculatePrice = calculatePrice;

document.addEventListener('memorial:configuration-changed', () => {
    calculatePrice();
    state.frontTextureNeedsUpdate = true;
    if (typeof updateScene === 'function') updateScene();
    if (typeof updateStelePreview === 'function') updateStelePreview();
});

const includeDuplicatorsCheckbox = document.getElementById('includeDuplicatorsInPrice');
if (includeDuplicatorsCheckbox) {
    includeDuplicatorsCheckbox.checked = state.includeDuplicatorsInPrice === true;
    includeDuplicatorsCheckbox.addEventListener('change', () => {
        state.includeDuplicatorsInPrice = includeDuplicatorsCheckbox.checked;
        calculatePrice();
    });
}

// ============================================================
// ⭐ ЗАГРУЗКА ИЗ URL
// ============================================================
function loadFromURL() {
    const params = new URLSearchParams(window.location.search);
    
    if (params.get('fn')) {
        const raw = decodeURIComponent(params.get('fn'));
        // ⭐ ОГРАНИЧЕНИЕ ДЛИНЫ
        if (raw.length > 500) {
            console.warn('⚠️ Слишком длинное имя в URL, обрезано');
            state.fullName = sanitizeText(raw.substring(0, 500));
        } else {
            state.fullName = sanitizeText(raw);
        }
        const fullNameInput = document.getElementById('fullName');
        if (fullNameInput) fullNameInput.value = state.fullName;
    }
    
    if (params.get('d')) {
        const raw = decodeURIComponent(params.get('d'));
        if (raw.length > 200) {
            console.warn('⚠️ Слишком длинная дата в URL, обрезано');
            state.dates = sanitizeText(raw.substring(0, 200));
        } else {
            state.dates = sanitizeText(raw);
        }
        const datesTextInput = document.getElementById('datesText');
        if (datesTextInput) datesTextInput.value = state.dates;
    }
    
    if (params.get('e')) {
        const raw = decodeURIComponent(params.get('e'));
        if (raw.length > 1000) {
            console.warn('⚠️ Слишком длинная эпитафия в URL, обрезано');
            state.epitaph = sanitizeText(raw.substring(0, 1000));
        } else {
            state.epitaph = sanitizeText(raw);
        }
        const epitaphTextarea = document.getElementById('epitaphText');
        if (epitaphTextarea) epitaphTextarea.value = state.epitaph;
    }
    
    if (params.get('c')) {
        const color = params.get('c');
        // ⭐ СТРОГАЯ ПРОВЕРКА ЦВЕТА
        if (/^[0-9a-fA-F]{6}$/.test(color) && color.length === 6) {
            state.textColor = '#' + color;
            const textColorInput = document.getElementById('textColor');
            if (textColorInput) textColorInput.value = state.textColor;
        } else {
            console.warn('⚠️ Невалидный цвет в URL:', color);
        }
    }
    
    if (params.get('w')) {
        const val = parseFloat(params.get('w'));
        if (!isNaN(val) && val > 0 && val < 10) {
            state.width = val;
            const widthRange = document.getElementById('widthRange');
            if (widthRange) widthRange.value = val;
            const widthVal = document.getElementById('widthVal');
            if (widthVal) widthVal.textContent = val.toFixed(1) + ' м';
        }
    }
    
    if (params.get('h')) {
        const val = parseFloat(params.get('h'));
        if (!isNaN(val) && val > 0 && val < 10) {
            state.height = val;
            const heightRange = document.getElementById('heightRange');
            if (heightRange) heightRange.value = val;
            const heightVal = document.getElementById('heightVal');
            if (heightVal) heightVal.textContent = val.toFixed(1) + ' м';
        }
    }
    
    if (params.get('m')) {
        const allowedMaterials = ['granite', 'black_galaxy', 'ninimyaki', 'rombak', 'marble', 'red_granite', 'beige_granite', 'gray_granite'];
        const material = params.get('m');
        if (allowedMaterials.includes(material)) {
            state.material = material;
            const materialSelect = document.getElementById('materialSelect');
            if (materialSelect) materialSelect.value = material;
        } else {
            console.warn('⚠️ Неизвестный материал в URL:', material);
        }
    }
    
    if (params.get('fw')) {
        const val = parseFloat(params.get('fw'));
        if (!isNaN(val) && val > 0 && val < 10) {
            state.flowerWidth = val;
            const flowerWidthRange = document.getElementById('flowerWidth');
            if (flowerWidthRange) flowerWidthRange.value = val;
            const flowerWidthVal = document.getElementById('flowerWidthVal');
            if (flowerWidthVal) flowerWidthVal.textContent = val.toFixed(2) + ' м';
        }
    }
    
    if (params.get('fl')) {
        const val = parseFloat(params.get('fl'));
        if (!isNaN(val) && val > 0 && val < 10) {
            state.flowerLength = val;
            const flowerLengthRange = document.getElementById('flowerLength');
            if (flowerLengthRange) flowerLengthRange.value = val;
            const flowerLengthVal = document.getElementById('flowerLengthVal');
            if (flowerLengthVal) flowerLengthVal.textContent = val.toFixed(2) + ' м';
        }
    }
    
    if (params.get('ft')) {
        const allowedFenceTypes = ['pipe', 'chain', 'casting', 'none', 'model_3d', 'venzel'];
        const fenceType = params.get('ft');
        if (allowedFenceTypes.includes(fenceType)) {
            state.fenceType = fenceType;
            const fenceTypeSelect = document.getElementById('fenceType');
            if (fenceTypeSelect) fenceTypeSelect.value = fenceType;
        } else {
            console.warn('⚠️ Неизвестный тип оградки в URL:', fenceType);
        }
    }
    
    if (params.get('fh')) {
        const val = parseFloat(params.get('fh'));
        if (!isNaN(val) && val > 0 && val < 5) {
            state.fenceHeight = val;
            const fenceHeightRange = document.getElementById('fenceHeight');
            if (fenceHeightRange) fenceHeightRange.value = val;
            const fenceHeightVal = document.getElementById('fenceHeightVal');
            if (fenceHeightVal) fenceHeightVal.textContent = val.toFixed(1) + ' м';
        }
    }
    
    if (params.get('ps')) {
        const allowedShapes = ['oval', 'circle', 'square', 'custom'];
        const shape = params.get('ps');
        if (allowedShapes.includes(shape)) {
            state.photoShape = shape;
            document.querySelectorAll('.shape-option').forEach(el => {
                el.classList.toggle('active', el.dataset.shape === shape);
            });
            const customSize = document.getElementById('customPhotoSize');
            if (customSize) customSize.style.display = shape === 'custom' ? 'block' : 'none';
        } else {
            console.warn('⚠️ Неизвестная форма фото в URL:', shape);
        }
    }
    
    if (params.get('fe')) {
        const val = params.get('fe').toLowerCase();
        if (val === 'true' || val === '1') {
            state.flowerEnabled = true;
            const flowerEnabled = document.getElementById('flowerEnabled');
            if (flowerEnabled) flowerEnabled.checked = true;
        } else if (val === 'false' || val === '0') {
            state.flowerEnabled = false;
            const flowerEnabled = document.getElementById('flowerEnabled');
            if (flowerEnabled) flowerEnabled.checked = false;
        }
    }
    
    textureCache.invalidateFront();
    textureCache.invalidateBack();
    throttledUpdate();
    console.log('✅ Настройки загружены из URL с санитизацией');
}

// ============================================================
// ⭐ ИНИЦИАЛИЗАЦИЯ МОДУЛЕЙ
// ============================================================
let engravingsManager = null;
let photoManager = null;

const initDelay = isMobile ? 1500 : 500;

setTimeout(() => {
    console.log('Инициализация модулей...');
    // ============================================================
    // ⭐ ЗАЩИТА ОТ КОПИПАСТЕРОВ (С ЛОГИРОВАНИЕМ)
    // ============================================================
    console.log('🛡️ Запуск проверки лицензии...');

    async function checkDeviceLicense() {
        console.log('🛡️ checkDeviceLicense() вызвана!');
        try {
            // Собираем отпечаток устройства
            function getFingerprint() {
                console.log('🛡️ Сбор цифрового отпечатка...');
                let components = [];
                components.push(navigator.userAgent);
                components.push(screen.width + 'x' + screen.height);
                components.push(navigator.language);
                components.push(new Date().getTimezoneOffset());
                let fonts = [];
                const fontList = ['Arial', 'Verdana', 'Times New Roman', 'Courier New', 'Helvetica', 'Comic Sans MS'];
                for (let f of fontList) {
                    if (document.fonts.check('12px "' + f + '"')) fonts.push(f);
                }
                components.push(fonts.join(','));
                let str = components.join('|||');
                let hash = 0;
                for (let i = 0; i < str.length; i++) {
                    const char = str.charCodeAt(i);
                    hash = ((hash << 5) - hash) + char;
                    hash = hash & hash;
                }
                const id = 'device_' + Math.abs(hash).toString(16);
                console.log(`🛡️ Отпечаток собран: ${id}`);
                return id;
            }

            const deviceId = getFingerprint();
            console.log(`🛡️ Отправка ID на сервер: ${deviceId}`);

            // Отправляем запрос на сервер
            const response = await fetch('/api/check-license', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deviceId: deviceId })
            });

            const data = await response.json();
            console.log(`🛡️ Ответ сервера:`, data);

            // Если сервер не разрешил — ломаем сайт
            if (!data.valid) {
                console.error('🚨 ЗАЩИТА СРАБОТАЛА! ДОСТУП ЗАКРЫТ!');
                document.documentElement.innerHTML = '';
                document.body.innerHTML = `
                    <div style="position:fixed; top:0; left:0; width:100%; height:100%; background:#0a0000; color:#ff0000; display:flex; justify-content:center; align-items:center; flex-direction:column; font-family:Arial Black; font-size:10vw; text-align:center;">
                        <div style="text-shadow:0 0 50px #ff0000;">🚫 ДОСТУП ЗАКРЫТ</div>
                        <div style="font-size:2vw; color:#888; margin-top:20px;">Данный код лицензирован для другого оборудования.</div>
                        <div style="font-size:1.5vw; color:#444; margin-top:40px;">Device ID: ${deviceId}</div>
                    </div>
                `;
                throw new Error('License violation');
            } else {
                console.log('✅ Лицензия подтверждена для устройства:', deviceId);
            }
        } catch (e) {
            console.warn('⚠️ Ошибка проверки лицензии:', e);
            // Если сервер недоступен — всё равно блокируем
            if (!navigator.onLine) {
                console.warn('⚠️ Нет соединения с сервером лицензий.');
                document.body.innerHTML = '<h1 style="color:red;">Нет соединения с сервером лицензий.</h1>';
            }
        }
    }

    console.log('🛡️ Вызов checkDeviceLicense()...');
    checkDeviceLicense();
    // ============================================================
    
    try {
        engravingsManager = new EngravingsManager(state, () => {
            textureCache.invalidateFront();
            textureCache.invalidateBack();
            throttledUpdate();
        });
        window.engravingsManager = engravingsManager;  // ⭐
        console.log('✅ EngravingsManager инициализирован');
    } catch (e) {
        console.error('❌ Ошибка инициализации EngravingsManager:', e);
    }
    
    try {
        photoManager = new PhotoManager(state, () => {
            textureCache.invalidateFront();
            throttledUpdate();
        });
        window.photoManager = photoManager;  // ⭐
        // ⭐ БЛОКИРУЕМ глобальную запись state.photoScale из PhotoManager (photo.min.js).
        // Масштаб фото теперь индивидуальный (burial.photoScale) и управляется
        // исключительно через modules/eventHandlers.js (#photoScale).
        photoManager.setScale = function () {
            const scaleVal = document.getElementById('photoScaleVal');
            if (scaleVal) {
                const input = document.getElementById('photoScale');
                if (input) scaleVal.textContent = parseFloat(input.value).toFixed(1);
            }
        };
        console.log('✅ PhotoManager инициализирован');
    } catch (e) {
        console.error('❌ Ошибка инициализации PhotoManager:', e);
    }
    // ============================================================
    // ⭐ ИНИЦИАЛИЗАЦИЯ ФОНОВ СТЕЛЫ
    // ============================================================
    try {
        initBackgroundsUI(state, () => {
            console.log('🎨 Фон стелы изменён');
            throttledUpdate();
        });

		initBackgroundControls(state, () => {
			console.log('🎛️ Параметры фона изменены:', {
				scale: state.backgroundScale,
				offsetX: state.backgroundOffsetX,
				offsetY: state.backgroundOffsetY
			});

			throttledUpdate();
		});

        console.log('✅ Backgrounds UI инициализирован');
    } catch (e) {
        console.error('❌ Ошибка инициализации Backgrounds:', e);
    }


    loadPrices();
    loadFromURL();
    // Первичный расчёт выполняется внутри loadPrices() после загрузки прайса.
    // Не рассчитываем стоимость по пустому каталогу до ответа сервера.
    console.log("3D Конструктор загружен! ✅ Наборная решетка для всех типов.");

    // ⭐ СЮДА ВСТАВЛЯЕМ НОВЫЙ КОД ⭐
    // ИНИЦИАЛИЗАЦИЯ МОДУЛЯ СОХРАНЕНИЯ ПРОЕКТА
	const projectIO = new ProjectIO(state, null);
	window.projectIO = projectIO;

    // Привязываем обработчики кнопок
    document.getElementById('saveProjectBtn')?.addEventListener('click', async () => {
        const saved = await projectIO.saveToFile();
        if (!saved) showToast('Не удалось сохранить проект', 'error');
    });


	document.getElementById('loadProjectBtn')?.addEventListener('click', () => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.json';
		input.onchange = (e) => {
			const file = e.target.files[0];
			if (file) {
				console.log('📂 Загружаем проект через ProjectIO');
				
				// ⭐ Используем ProjectIO, а не fromJSON
				if (window.projectIO) {
					window.projectIO.loadFromFile(file);
				} else {
					console.error('❌ ProjectIO не найден');
					showToast('❌ Ошибка: ProjectIO не инициализирован', 'error');
				}
			}
		};
		input.click();
	});

	document.getElementById('exportGlbBtn')?.addEventListener('click', async (event) => {
		const button = event.currentTarget;
		if (button.disabled) return;

		const originalText = button.textContent;

		button.disabled = true;
		button.setAttribute('aria-busy', 'true');
		button.textContent = 'Собираем GLB...';

		try {
			const { downloadProjectAsGLB, formatFileSize } =
				await import('./modules/GLBExporter.js');

			projectIO.syncStateFromUI();

			const result = await downloadProjectAsGLB({
				scene,
				state,
				includeEnvironment: true
			});

			console.log('GLB export:', {
				fileName: result.fileName,
				byteLength: result.byteLength,
				meshCount: result.meshCount,
				textureCount: result.textureCount
			});

			showToast(
				`GLB готов: ${result.fileName} (${formatFileSize(result.byteLength)})`,
				'success'
			);
		} catch (error) {
			console.error('GLB export failed:', error);
			showToast('Не удалось экспортировать GLB. Подробности в консоли.', 'error');
		} finally {
			button.disabled = false;
			button.removeAttribute('aria-busy');
			button.textContent = originalText;
		}
	});

}, initDelay);

const enableMovePhoto = document.getElementById('enableMovePhoto');
if (enableMovePhoto) {
    enableMovePhoto.addEventListener('change', (e) => {
        state.enableMoveMode = e.target.checked;
        if (state.enableMoveMode) {
            state.enableMoveEngraving = false;
            state.enableMoveEpitaph = false;
            const engravingCheck = document.getElementById('enableMoveEngravingGlobal');
            if (engravingCheck) engravingCheck.checked = false;
            const epitaphCheck = document.getElementById('enableMoveEpitaph');
            if (epitaphCheck) epitaphCheck.checked = false;
        }
        const canvas = document.getElementById('canvas-container');
        if (canvas) canvas.style.cursor = state.enableMoveMode ? 'grab' : 'default';
        if (typeof controls !== 'undefined') {
            controls.enabled = !state.enableMoveMode;
        }
    });
}

// ============================================================
// ⭐ ЛОГИКА КНОПОК СДВИГА
// ============================================================
function markTexturesDirty() {
    if (typeof textureCache !== 'undefined') {
        textureCache.invalidateFront();
        textureCache.invalidateBack();
    }
    state.frontTextureNeedsUpdate = true;
    state.backTextureNeedsUpdate = true;
    throttledUpdate();
}

function updateTextOffsetDisplay() {
    const xVal = document.getElementById('textOffsetXVal');
    const yVal = document.getElementById('textOffsetYVal');
    if (xVal) xVal.textContent = state.textOffsetX.toFixed(2);
    if (yVal) yVal.textContent = state.textOffsetY.toFixed(2);
}

const step = 0.02;
document.getElementById('btnTextUp')?.addEventListener('click', () => {
    state.textOffsetY -= step;
    updateTextOffsetDisplay();
    markTexturesDirty();
});
document.getElementById('btnTextDown')?.addEventListener('click', () => {
    state.textOffsetY += step;
    updateTextOffsetDisplay();
    markTexturesDirty();
});
document.getElementById('btnTextLeft')?.addEventListener('click', () => {
    state.textOffsetX -= step;
    updateTextOffsetDisplay();
    markTexturesDirty();
});
document.getElementById('btnTextRight')?.addEventListener('click', () => {
    state.textOffsetX += step;
    updateTextOffsetDisplay();
    markTexturesDirty();
});
document.getElementById('btnTextReset')?.addEventListener('click', () => {
    state.textOffsetX = 0;
    state.textOffsetY = 0;
    updateTextOffsetDisplay();
    markTexturesDirty();
});

updateTextOffsetDisplay();

// ============================================================
// ⭐ ЛОГИКА ПЕРЕМЕЩЕНИЯ ГРАВИРОВОК
// ============================================================
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let draggedEngraving = null;

window.addEventListener('mousedown', (event) => {
    if (!state.enableMoveEngraving) return;
    if (event.target.tagName !== 'CANVAS') return;
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(decalsGroup.children, true);
    if (intersects.length > 0) {
        for (let i = 0; i < intersects.length; i++) {
            let obj = intersects[i].object;
            while(obj.parent && obj.parent !== decalsGroup) {
                if (obj.userData.isEngraving) break;
                obj = obj.parent;
            }
            if (obj.userData.isEngraving) {
                draggedEngraving = obj;
                controls.enabled = false;
                document.body.style.cursor = 'grabbing';
                const engData = state.engravings.find(e => e.id === obj.userData.id);
                if (engData) {
                    const planePoint = intersects[i].point;
                    draggedEngraving.userData.offsetX = planePoint.x - obj.position.x;
                    draggedEngraving.userData.offsetY = planePoint.y - obj.position.y;
                }
                break;
            }
        }
    }
});

window.addEventListener('mousemove', (event) => {
    if (!draggedEngraving) return;
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const steleZ = draggedEngraving.position.z;
    const planeGeo = new THREE.PlaneGeometry(10, 10);
    const planeMat = new THREE.MeshBasicMaterial({ visible: false });
    const tempPlane = new THREE.Mesh(planeGeo, planeMat);
    tempPlane.position.z = steleZ;
    scene.add(tempPlane);
    const intersects = raycaster.intersectObject(tempPlane);
    scene.remove(tempPlane);
    if (intersects.length > 0) {
        const point = intersects[0].point;
        draggedEngraving.position.x = point.x - draggedEngraving.userData.offsetX;
        draggedEngraving.position.y = point.y - draggedEngraving.userData.offsetY;
        const engData = state.engravings.find(e => e.id === draggedEngraving.userData.id);
        if (engData) {
            const steleCenterY = monumentGroup.children.find(c => c.geometry && c.geometry.type === 'BoxGeometry')?.position.y || 0.8;
            engData.x = draggedEngraving.position.x;
            engData.y = draggedEngraving.position.y - steleCenterY;
        }
    }
});

window.addEventListener('mouseup', () => {
    if (draggedEngraving) {
        draggedEngraving = null;
        controls.enabled = true;
        document.body.style.cursor = 'default';
        throttledUpdate();
    }
});

// ============================================================
// ⭐ 3D ГРАВИРОВКА
// ============================================================
let current3DEngraving = null;
let engravingSide = 'front';

function add3DEngraving(imageUrl, width = 0.25, height = 0.35) {
    if (current3DEngraving) {
        monumentGroup.remove(current3DEngraving);
        if (current3DEngraving.geometry) current3DEngraving.geometry.dispose();
        if (current3DEngraving.material) current3DEngraving.material.dispose();
    }
    const texture = new THREE.TextureLoader().load(imageUrl);
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
        emissive: 0x222222,
        roughness: 0.3,
        metalness: 0.1
    });
    current3DEngraving = new THREE.Mesh(geometry, material);
    current3DEngraving.userData = { is3DEngraving: true };
    updateEngravingPosition(0, 0);
    monumentGroup.add(current3DEngraving);
    console.log('✅ 3D гравировка добавлена');
}

function updateEngravingPosition(x, y) {
    if (!current3DEngraving) return;
    let steleY = 0.8;
    let steleZ = 0;
    monumentGroup.children.forEach(child => {
        if (child.isMesh && child.geometry && (child.geometry.type === 'BoxGeometry' || child.type === 'Group')) {
            steleY = child.position.y;
            steleZ = child.position.z;
        }
    });
    const depth = state.depth || 0.1;
    let zOffset;
    if (engravingSide === 'front') {
        zOffset = (depth + 0.55) + 0.001;
    } else {
        zOffset = -(depth - 0.65) - 0.001;
    }
    current3DEngraving.position.set(x, steleY + y, steleZ + zOffset);
    if (!state.engraving3DPos) state.engraving3DPos = {};
    state.engraving3DPos = { x, y, side: engravingSide, z: zOffset };
}

function setEngravingSize(size) {
    if (!current3DEngraving) return;
    current3DEngraving.scale.set(size, size, 1);
    state.engraving3DSize = size;
}

function toggleEngravingSide() {
    engravingSide = engravingSide === 'front' ? 'back' : 'front';
    if (current3DEngraving && state.engraving3DPos) {
        updateEngravingPosition(state.engraving3DPos.x, state.engraving3DPos.y);
    }
    updateEngravingSideButton();
}

function updateEngravingSideButton() {
    const btn = document.getElementById('engravingSideToggle');
    if (btn) {
        btn.textContent = engravingSide === 'front' ? '📷 Передняя' : '🔙 Задняя';
        btn.style.background = engravingSide === 'front' ? '#00a896' : '#e74c3c';
    }
}

function createEngravingControls() {
    const container = document.getElementById('multiEngravingPanelContainer');
    if (!container) return;
    
    const controlsPanel = document.createElement('div');
    controlsPanel.id = 'engraving3DControls';
    controlsPanel.className = 'engraving-3d-panel';
    
    controlsPanel.innerHTML = `
        <div class="panel-header">
            <h3 class="panel-title">
                <span>🎨</span>
                <span>3D Гравировка</span>
            </h3>
            <div id="engravingButtonsContainer" class="btn-group"></div>
        </div>
        <div id="multiEngravingList" class="engraving-list">
            <div class="empty">Нет добавленных гравировок</div>
        </div>
        <div class="position-controls">
            <div class="title">Позиционирование</div>
            <div class="position-grid">
                <div></div>
                <button class="pos-btn engraving-move" data-dir="up">⬆️</button>
                <div></div>
                <button class="pos-btn engraving-move" data-dir="left">⬅️</button>
                <button class="pos-btn reset engraving-move" data-dir="reset">⟲</button>
                <button class="pos-btn engraving-move" data-dir="right">➡️</button>
                <div></div>
                <button class="pos-btn engraving-move" data-dir="down">⬇️</button>
                <div></div>
            </div>
            <div class="position-coords">
                <span>X: <span id="engravingPosX" class="value">0.00</span> м</span>
                <span>Y: <span id="engravingPosY" class="value">0.00</span> м</span>
            </div>
        </div>
        <div class="settings-section">
            <div class="title">Настройки</div>
            <div>
                <label class="scale-label">Масштаб: <span id="engravingSizeVal" class="value">1.0</span>x</label>
                <input type="range" id="engravingSizeRange" min="0.3" max="2.0" step="0.05" value="1.0">
            </div>
            <button id="engravingSideToggle" class="btn-side-toggle">📍 Передняя сторона</button>
        </div>
        <button id="remove3DEngraving" class="btn-remove-engraving">🗑️ Удалить гравировку</button>
    `;
    
    container.appendChild(controlsPanel);

    document.querySelectorAll('.engraving-move').forEach(btn => {
        btn.addEventListener('mouseenter', () => {
            if (btn.dataset.dir !== 'reset') {
                btn.style.background = 'linear-gradient(145deg, #3a3a3a, #2a2a2a)';
                btn.style.transform = 'scale(1.05)';
            }
        });
        btn.addEventListener('mouseleave', () => {
            if (btn.dataset.dir !== 'reset') {
                btn.style.background = 'linear-gradient(145deg, #2a2a2a, #1a1a1a)';
                btn.style.transform = 'scale(1)';
            }
        });
    });
    let posX = 0, posY = 0;
    document.querySelectorAll('.engraving-move').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (!current3DEngraving) {
                showToast('Сначала добавьте гравировку', 'error');
                return;
            }
            const dir = btn.dataset.dir;
            switch(dir) {
                case 'up': posY += step; break;
                case 'down': posY -= step; break;
                case 'left': posX -= step; break;
                case 'right': posX += step; break;
                case 'reset': posX = 0; posY = 0; break;
            }
            posX = Math.max(-0.35, Math.min(0.35, posX));
            posY = Math.max(-0.6, Math.min(0.6, posY));
            updateEngravingPosition(posX, posY);
            updateEngravingPosDisplay(posX, posY);
        });
    });
    const sizeRange = document.getElementById('engravingSizeRange');
    const sizeVal = document.getElementById('engravingSizeVal');
    if (sizeRange) {
        sizeRange.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            sizeVal.textContent = val.toFixed(1);
            setEngravingSize(val);
        });
    }
    const sideToggle = document.getElementById('engravingSideToggle');
    if (sideToggle) {
        sideToggle.addEventListener('click', () => {
            toggleEngravingSide();
        });
    }
    const removeBtn = document.getElementById('remove3DEngraving');
    if (removeBtn) {
        removeBtn.addEventListener('click', () => {
            if (current3DEngraving) {
                monumentGroup.remove(current3DEngraving);
                if (current3DEngraving.geometry) current3DEngraving.geometry.dispose();
                if (current3DEngraving.material) current3DEngraving.material.dispose();
                current3DEngraving = null;
                showToast('Гравировка удалена', 'success');
            } else {
                showToast('Нет активной гравировки', 'error');
            }
        });
    }
}

function updateEngravingPosDisplay(x, y) {
    const xSpan = document.getElementById('engravingPosX');
    const ySpan = document.getElementById('engravingPosY');
    if (xSpan) xSpan.textContent = x.toFixed(2);
    if (ySpan) ySpan.textContent = y.toFixed(2);
}

function addEngravingFromPNG() {
    add3DEngraving('./krest2.png', 0.28, 0.38);
}

setTimeout(() => {
    createEngravingControls();
    const buttonsContainer = document.getElementById('engravingButtonsContainer');
    if (buttonsContainer) {
        const testBtn = document.createElement('button');
        testBtn.textContent = '➕ Добавить 3D крест';
        testBtn.style.cssText = 'background: #00a896; width: auto; border-radius: 8px; border: none; padding: 6px 12px;';
        testBtn.onclick = () => addEngravingFromPNG();
        buttonsContainer.appendChild(testBtn);
    }
}, isMobile ? 1000 : 600);

// ============================================================
// ⭐ ИНИЦИАЛИЗАЦИЯ СПИСКА МОДЕЛЕЙ
// ============================================================
async function initModelList() {
    // Загружаем модели стел
    await loadModelList();

    const models = getModelList();

    console.log(
        `✅ Загружено ${models.length} моделей стел в интерфейс`
    );

    renderSteleGrid();

    // Загружаем модели надгробных плит
    const graveSlabModels =
        await loadGraveSlabModelList();

    console.log(
        `✅ Загружено ${graveSlabModels.length} моделей надгробных плит`
    );

    renderGraveSlabGrid();
    updateGraveSlabPreview();
}

initModelList();

window.monumentGroup = monumentGroup;

const materialSelect = document.getElementById('materialSelect');
if (materialSelect) {
    materialSelect.addEventListener('change', (e) => {
        const selectedModelId = state.steleModel || state.steleType;
        if (String(customModels[selectedModelId]?.category || '').toLowerCase() === 'carved') {
            // Защита на случай программного изменения disabled-поля.
            e.target.value = state.material || 'granite';
            return;
        }
        state.material = e.target.value;
        textureCache.invalidateFront();
        textureCache.invalidateBack();
        updateCurrentCustomSteleMaterial(state.material);
        resetTileManager();
        throttledUpdate();
        calculatePrice();
    });
}

const isDuplicatorMode = () =>
    window.multiMonumentManager?.currentMode === 'duplicator';

const depthSelect = document.getElementById('depthRange');
if (depthSelect) {
    depthSelect.addEventListener('change', (e) => {
        if (!isDuplicatorMode()) {
            state.depth = parseFloat(e.target.value) || 0.07;
            throttledUpdate();
        }
        calculatePrice();
        updateStelePreview();
    });
}

const tileMaterialSelect = document.getElementById('tileMaterialSelect');
if (tileMaterialSelect) {
    tileMaterialSelect.addEventListener('change', (e) => {
        if (!isDuplicatorMode()) {
            state.tileMaterial = e.target.value;
        }
        calculatePrice();
        updateStelePreview();
    });
}

const pedestalEnabledCheckbox = document.getElementById('pedestalEnabled');
if (pedestalEnabledCheckbox) {
    pedestalEnabledCheckbox.addEventListener('change', (e) => {
        if (!isDuplicatorMode()) {
            state.pedestalEnabled = e.target.checked;
            throttledUpdate();
        }
        calculatePrice();
        updateStelePreview();
    });
}

const includeInstallCheckbox = document.getElementById('includeInstall');
if (includeInstallCheckbox) {
    includeInstallCheckbox.addEventListener('change', (e) => {
        state.includeInstall = e.target.checked;
        calculatePrice();
    });
}

// ============================================================
// НЕЗАВИСИМЫЕ МАТЕРИАЛЫ КОМПЛЕКСА
// ============================================================

const baseMaterialSelect =
    document.getElementById('baseMaterialSelect');

if (baseMaterialSelect) {
    baseMaterialSelect.addEventListener('change', (e) => {

        state.baseMaterial = e.target.value;

        console.log(
            '🎨 Материал основания:',
            state.baseMaterial
        );

        throttledUpdate();
    });
}


const pedestalMaterialSelect =
    document.getElementById('pedestalMaterialSelect');

if (pedestalMaterialSelect) {
    pedestalMaterialSelect.addEventListener('change', (e) => {

        state.pedestalMaterial = e.target.value;

        console.log(
            '🎨 Материал тумбы:',
            state.pedestalMaterial
        );

        throttledUpdate();
    });
}


const borderMaterialSelect =
    document.getElementById('borderMaterialSelect');

if (borderMaterialSelect) {
    borderMaterialSelect.addEventListener('change', (e) => {

        state.borderMaterial = e.target.value;

        console.log(
            '🎨 Материал бордюра:',
            state.borderMaterial
        );

        throttledUpdate();
    });
}

const graveSlabMaterialSelect =
    document.getElementById('graveSlabMaterialSelect');

if (graveSlabMaterialSelect) {
    graveSlabMaterialSelect.addEventListener('change', (e) => {
        state.graveSlabMaterial = e.target.value;

        console.log(
            '🪦 Материал плиты:',
            state.graveSlabMaterial
        );

        throttledUpdate();
        updateGraveSlabPreview();
    });
}

const graveSlabDecorMaterialSelect =
    document.getElementById('graveSlabDecorMaterialSelect');

if (graveSlabDecorMaterialSelect) {
    graveSlabDecorMaterialSelect.addEventListener('change', (e) => {
        state.graveSlabDecorMaterial = e.target.value;

        console.log(
            '✝️ Материал креста:',
            state.graveSlabDecorMaterial
        );

        throttledUpdate();
        updateGraveSlabPreview();
    });
}

// ============================================================
// ⭐ ПРЕДПРОСМОТР РАСКЛАДКИ
// ============================================================
function updateLayoutPreview() {
    const preview = document.getElementById('layoutPreview');
    const layout = document.getElementById('tileLayout')?.value || 'auto';
    if (!preview) return;
    const layouts = {
        'auto': '🤖 Автоматический подбор',
        'vertical': '📐 Все вертикальные (300×600)',
        'horizontal': '📐 Все горизонтальные (600×300)',
        'mixed': '🔄 Вертикальные по краям, горизонтальные в центре',
        'checker': '🏁 Шахматная (чередование)',
        'herringbone': '〰️ Ёлочка (только периметр)'
    };
    let html = `<span style="color: #00a896; font-weight: bold;">${layouts[layout] || layouts.auto}</span><br>`;
    const size = state.flowerEnabled ? state.flowerWidth : 0.6;
    const length = state.flowerEnabled ? state.flowerLength : 0.6;
    const cols = Math.round(size / 0.3);
    const rows = Math.round(length / 0.6);
    const finalCols = cols % 2 === 0 ? cols + 1 : cols;
    const finalRows = rows % 2 === 0 ? rows + 1 : rows;
    const totalCols = finalCols;
    const totalRows = finalRows + 2;
    const displayCols = Math.min(totalCols, 8);
    const displayRows = Math.min(totalRows, 8);
    html += `<div style="display: grid; grid-template-columns: repeat(${displayCols}, 16px); gap: 2px; margin: 8px auto; max-width: 200px;">`;
    for (let row = 0; row < displayRows; row++) {
        for (let col = 0; col < displayCols; col++) {
            const isPerimeter = (row === 0 || row === displayRows - 1 || col === 0 || col === displayCols - 1);
            let color = isPerimeter ? '#00a896' : '#4caf50';
            if (layout === 'vertical') {
                color = '#00a896';
            } else if (layout === 'horizontal') {
                color = '#3498db';
            } else if (layout === 'mixed') {
                color = isPerimeter ? '#00a896' : '#3498db';
            } else if (layout === 'checker') {
                color = (row + col) % 2 === 0 ? '#00a896' : '#3498db';
            } else if (layout === 'herringbone') {
                color = isPerimeter ? ((row + col) % 2 === 0 ? '#00a896' : '#3498db') : '#4caf50';
            }
            html += `<div style="width: 16px; height: 16px; background: ${color}; border-radius: 2px;"></div>`;
        }
    }
    html += `</div>`;
    html += `<div style="font-size: 10px; color: #888;">🟢 Периметр | 🟢 Центр (зелёный - заполнение)</div>`;
    preview.innerHTML = html;
}

const stelePreviewColors = {
    granite: '#2f2f31',
    black_galaxy: '#111113',
    ninimyaki: '#26302a',
    marble: '#e8e8e2',
    red_granite: '#6f2a2a',
    beige_granite: '#b9a88e',
    gray_granite: '#767676'
};

function drawStelePreview(data) {
    const canvas = document.getElementById('stelePreviewCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = Math.max(0.1, Number(data.width) || 0.6);
    const height = Math.max(0.2, Number(data.height) || 1.2);
    const depth = Math.max(0.07, Number(data.depth) || 0.07);
    const material = data.material || 'granite';
    const color = stelePreviewColors[material] || '#777777';
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, 0, w, h);

    const scale = Math.min((w * 0.52) / width, (h * 0.58) / height);
    const steleWidth = width * scale;
    const steleHeight = height * scale;
    const centerX = w / 2;
    const baseY = h * 0.79;
    const topY = baseY - steleHeight;
    const left = centerX - steleWidth / 2;
    const side = Math.min(steleWidth * 0.22, depth * scale * 1.6);

    if (data.pedestalEnabled !== false) {
        const pedestalWidth = steleWidth + side + 18;
        const pedestalHeight = Math.max(12, Math.min(26, steleHeight * 0.12));
        ctx.fillStyle = '#55575a';
        ctx.fillRect(centerX - pedestalWidth / 2, baseY, pedestalWidth, pedestalHeight);
        ctx.fillStyle = '#707377';
        ctx.beginPath();
        ctx.moveTo(centerX + pedestalWidth / 2, baseY);
        ctx.lineTo(centerX + pedestalWidth / 2 + 7, baseY - 5);
        ctx.lineTo(centerX + pedestalWidth / 2 + 7, baseY + pedestalHeight - 5);
        ctx.lineTo(centerX + pedestalWidth / 2, baseY + pedestalHeight);
        ctx.closePath();
        ctx.fill();
    }

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(left, topY + 8);
    ctx.quadraticCurveTo(left, topY, left + 8, topY);
    ctx.lineTo(left + steleWidth - 8, topY);
    ctx.quadraticCurveTo(left + steleWidth, topY, left + steleWidth, topY + 8);
    ctx.lineTo(left + steleWidth, baseY);
    ctx.lineTo(left, baseY);
    ctx.closePath();
    ctx.fill();

    if (side > 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.13)';
        ctx.beginPath();
        ctx.moveTo(left + steleWidth, topY + 6);
        ctx.lineTo(left + steleWidth + side, topY - 4);
        ctx.lineTo(left + steleWidth + side, baseY - 4);
        ctx.lineTo(left + steleWidth, baseY);
        ctx.closePath();
        ctx.fill();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(left, baseY - 2, steleWidth + side, 2);
}

let stelePreviewRequest = 0;

async function updateStelePreview() {
    const canvas = document.getElementById('stelePreviewCanvas');
    const image = document.getElementById('stelePreviewImage');
    const caption = document.getElementById('stelePreviewCaption');
    if (!canvas) return;

    const data = getActivePricingMonument();
    const width = Math.max(0.1, Number(data.width) || 0.6);
    const height = Math.max(0.2, Number(data.height) || 1.2);
    const depth = Math.max(0.07, Number(data.depth) || 0.07);
    const material = data.material || 'granite';
    const modelId = String(data.steleModel || data.steleType || '');
    const isCustom = modelId.startsWith('custom_');
    const requestId = ++stelePreviewRequest;

    if (isCustom) {
        const url = await getPreviewUrl(modelId);
        if (requestId !== stelePreviewRequest) return;
        if (url && image) {
            image.src = url;
            image.style.display = 'block';
            canvas.style.display = 'none';
        } else {
            if (image) image.style.display = 'none';
            canvas.style.display = 'block';
            drawStelePreview(data);
        }
    } else {
        if (image) image.style.display = 'none';
        canvas.style.display = 'block';
        drawStelePreview(data);
    }

    if (caption) {
        const pedestal = data.pedestalEnabled !== false ? 'тумба есть' : 'без тумбы';
        caption.textContent =
            `${Math.round(width * 100)} × ${Math.round(height * 100)} × ${Math.round(depth * 100)} см · ` +
            `${materialPriceLabels[material] || material} · ${pedestal}`;
    }
}

window.updateStelePreview = updateStelePreview;

function updateGraveSlabPreview() {
    const panel = document.getElementById('graveSlabPreviewPanel');
    const image = document.getElementById('graveSlabPreviewImage');
    const caption = document.getElementById('graveSlabPreviewCaption');
    if (!panel) return;

    const data = getActivePricingMonument();
    const isSlab = data.flowerbedMode === 'slab';
    panel.style.display = isSlab ? 'flex' : 'none';
    if (!isSlab) return;

    const modelId = data.graveSlabModel || 'slab1';
    const model = getGraveSlabModelList().find(item => item.id === modelId);
    const previewUrl = getGraveSlabPreviewUrl(modelId);

    if (image) {
        image.style.display = previewUrl ? 'block' : 'none';
        if (previewUrl) image.src = previewUrl;
    }

    if (caption) {
        const material = data.graveSlabMaterial || 'granite';
        const width = Number(data.graveWidth) || 0;
        const length = Number(data.graveLength) || 0;
        caption.textContent =
            `${model?.name || modelId} · ` +
            `${width.toFixed(2)} × ${length.toFixed(2)} м · ` +
            `${materialPriceLabels[material] || material}`;
    }
}

window.updateGraveSlabPreview = updateGraveSlabPreview;

document.addEventListener('graveSlabModelSelected', updateGraveSlabPreview);

function applyFlowerbedMode(mode, options = {}) {
    const modeSelect = document.getElementById('flowerbedMode');
    const nextMode = mode || modeSelect?.value || 'flowerbed';
    const isSlab = nextMode === 'slab';

    if (window.state) window.state.flowerbedMode = nextMode;
    if (modeSelect && modeSelect.value !== nextMode) modeSelect.value = nextMode;

    const slabModelControls = document.getElementById('graveSlabModelControls');
    if (slabModelControls) slabModelControls.style.display = isSlab ? 'block' : 'none';

    const slabMaterialControls = document.getElementById('graveSlabMaterialControls');
    if (slabMaterialControls) slabMaterialControls.style.display = isSlab ? 'block' : 'none';

    const flowerControls = document.getElementById('flowerControls');
    if (flowerControls) flowerControls.style.display = isSlab ? 'none' : 'block';

    if (typeof updateGraveSlabPreview === 'function') {
        updateGraveSlabPreview();
    }

    if (options.soft) return;

    if (typeof resetTileManager === 'function') resetTileManager();
    if (typeof updateLayoutPreview === 'function') updateLayoutPreview();

    const manager = window.multiMonumentManager;
    if (manager && manager.currentMode === 'duplicator') {
        manager.pendingChanges = manager.collectUIData();
        manager.pendingIndex = manager.activeIndex;
        manager.renderMonumentList();
    } else if (typeof throttledUpdate === 'function') {
        throttledUpdate();
    }

    if (typeof calculatePrice === 'function') calculatePrice();
}

window.applyFlowerbedMode = applyFlowerbedMode;

document.getElementById('flowerbedMode')?.addEventListener('change', (e) => {
    applyFlowerbedMode(e.target.value);
});

applyFlowerbedMode(
    (window.state && window.state.flowerbedMode) ||
    document.getElementById('flowerbedMode')?.value ||
    'flowerbed',
    { soft: true }
);

['graveWidth', 'graveWidthInput', 'graveLength', 'graveLengthInput']
    .forEach(id => {
        document.getElementById(id)?.addEventListener('input', updateGraveSlabPreview);
    });

document.getElementById('tileLayout')?.addEventListener('change', () => {
    updateLayoutPreview();
    resetTileManager();
    throttledUpdate();
});
document.getElementById('tileDirection')?.addEventListener('change', () => {
    updateLayoutPreview();
    resetTileManager();
    throttledUpdate();
});
document.getElementById('flowerWidth')?.addEventListener('input', updateLayoutPreview);
document.getElementById('flowerLength')?.addEventListener('input', updateLayoutPreview);
document.getElementById('flowerEnabled')?.addEventListener('change', () => {
    setTimeout(updateLayoutPreview, 100);
});
setTimeout(updateLayoutPreview, 500);
setTimeout(updateStelePreview, 700);
setTimeout(updateGraveSlabPreview, 700);

// ============================================================
// ⭐ ОБНОВЛЕНИЕ UI ВЫБРАННОГО ОБЪЕКТА
// ============================================================
function updateSelectionUI(selected) {
    const infoEl = document.getElementById('selectedFurnitureInfo');
    if (!infoEl) return;
    const typeNames = {
        'table': '🪵 Стол',
        'bench': '🪑 Скамейка'
    };
    infoEl.innerHTML = `
        <span style="color: #00ff88;">⬤</span>
        <span style="color: #fff;">${typeNames[selected.type] || selected.type} (${selected.x.toFixed(2)}, ${selected.z.toFixed(2)})</span>
        <span style="background: #ff3366; color: white; padding: 2px 10px; border-radius: 12px; font-size: 10px; font-weight: bold;">✦ ВЫБРАНО</span>
    `;
}



// ⭐ СИНХРОНИЗАЦИЯ ЦВЕТНИКА
document.getElementById('flowerEnabled')?.addEventListener('change', function() {
    const val = this.checked;
    if (window.state) window.state.flowerEnabled = val;
    const controls = document.getElementById('flowerControls');
    const isSlab = window.state?.flowerbedMode === 'slab';
    if (controls) controls.style.display = val && !isSlab ? 'block' : 'none';
    if (window.multiMonumentManager && window.multiMonumentManager.currentMode === 'duplicator') {
        const manager = window.multiMonumentManager;
        const uiData = manager.collectUIData();
        manager.pendingChanges = uiData;
        manager.pendingIndex = manager.activeIndex;
        manager.renderMonumentList();
    } else {
        throttledUpdate();
    }
});

document.getElementById('flowerWidth')?.addEventListener('input', function() {
    const val = parseFloat(this.value);
    document.getElementById('flowerWidthVal').textContent = val.toFixed(2) + ' м';
    if (window.state) window.state.flowerWidth = val;
    if (window.multiMonumentManager && window.multiMonumentManager.currentMode === 'duplicator') {
        const manager = window.multiMonumentManager;
        const uiData = manager.collectUIData();
        manager.pendingChanges = uiData;
        manager.pendingIndex = manager.activeIndex;
        manager.renderMonumentList();
    } else {
        throttledUpdate();
    }
});

document.getElementById('flowerLength')?.addEventListener('input', function() {
    const val = parseFloat(this.value);
    document.getElementById('flowerLengthVal').textContent = val.toFixed(2) + ' м';
    if (window.state) window.state.flowerLength = val;
    if (window.multiMonumentManager && window.multiMonumentManager.currentMode === 'duplicator') {
        const manager = window.multiMonumentManager;
        const uiData = manager.collectUIData();
        manager.pendingChanges = uiData;
        manager.pendingIndex = manager.activeIndex;
        manager.renderMonumentList();
    } else {
        throttledUpdate();
    }
});

document.getElementById('flowerbedType')?.addEventListener('change', function() {
    const val = this.value;
    if (window.state) window.state.flowerbedType = val;
    if (window.multiMonumentManager && window.multiMonumentManager.currentMode === 'duplicator') {
        const manager = window.multiMonumentManager;
        const uiData = manager.collectUIData();
        manager.pendingChanges = uiData;
        manager.pendingIndex = manager.activeIndex;
        manager.renderMonumentList();
    } else {
        throttledUpdate();
    }
});

// ============================================================
// ⭐ АНИМАЦИЯ
// ============================================================
// script.js - в самом низу
function animate() {
    requestAnimationFrame(animate);
    controls.update();
    
    if (window.furniture3DManager) {
        window.furniture3DManager.update();
    }

    try {
        renderer.render(scene, camera);
    } catch (error) {
        // Игнорируем ошибку рендера одного кадра, чтобы приложение не умерло
        // console.warn('Render error skipped:', error); 
    }
}
animate();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================
// ОТПРАВКА ЗАЯВКИ (ПОЛНАЯ ВЕРСИЯ С БОЛЕЕ УМНЫМ СБОРОМ)
// ============================================================
document.getElementById('sendOrderBtn')?.addEventListener('click', async function() {
    const statusEl = document.getElementById('orderStatus');
    statusEl.textContent = '⏳ Отправка...';
    statusEl.style.color = '#f1c40f';
    
    try {
        // --- 1. КЛИЕНТСКИЕ ДАННЫЕ ---
        const clientName = document.getElementById('clientName')?.value || 'Не указан';
        const clientPhone = document.getElementById('clientPhone')?.value || 'Не указан';
        const clientEmail = document.getElementById('clientEmail')?.value || 'Не указан';
        const comment = document.getElementById('orderComment')?.value || 'Нет';
        
        // --- 2. ДАННЫЕ О ПРОЕКТЕ ---
        const projectName = document.getElementById('projectName')?.value || 'Без названия';
        const fontFamily = document.getElementById('fontFamily')?.value || 'Arial, sans-serif';
        const steleType = document.getElementById('steleTypeSelect')?.value || 'rectangle';
        const materialSelect = document.getElementById('materialSelect');
        const materialKey = materialSelect?.value || 'granite';
        const fullName = document.getElementById('fullName')?.value || '';
        const dates = document.getElementById('datesText')?.value || '';
        const epitaph = document.getElementById('epitaphText')?.value || '';
        const textColor = document.getElementById('textColor')?.value || '#FFFFFF';
        const nameFontSize = parseInt(document.getElementById('nameFontSize')?.value) || 24;
        const datesFontSize = parseInt(document.getElementById('datesFontSize')?.value) || 24;
        const epitaphFontSize = parseInt(document.getElementById('epitaphFontSize')?.value) || 24;
        
        // --- 3. РАЗМЕРЫ ---
        const width = parseFloat(document.getElementById('widthRange')?.value) || 0.6;
        const height = parseFloat(document.getElementById('heightRange')?.value) || 1.2;
        const depth = parseFloat(document.getElementById('depthRange')?.value) || 0.07;
        const graveWidth = parseFloat(document.getElementById('graveWidth')?.value) || 0.9;
        const graveLength = parseFloat(document.getElementById('graveLength')?.value) || 1.5;
        const baseHeight = parseFloat(document.getElementById('baseHeight')?.value) || 0.15;
        
        // --- 4. ЦВЕТНИК ---
        const flowerEnabled = document.getElementById('flowerEnabled')?.checked || false;
        const flowerWidth = parseFloat(document.getElementById('flowerWidth')?.value) || 0.6;
        const flowerLength = parseFloat(document.getElementById('flowerLength')?.value) || 0.9;
        const flowerbedType = document.getElementById('flowerbedType')?.value || 'grass';
        const flowerColor = document.getElementById('flowerColor')?.value || '#4caf50';
        
        // --- 5. ДОРОЖКА ---
        const pathEnabled = document.getElementById('pathEnabled')?.checked ?? state.pathEnabled ?? true;
        const pathSurfaceType = document.getElementById('pathSurfaceType')?.value || state.pathSurfaceType || 'paver';
        const pathMaterial = pathSurfaceType === 'slab'
            ? (document.getElementById('slabMaterial')?.value || state.pathSlabMaterial || 'tile_gray')
            : (document.getElementById('pathMaterial')?.value || state.pathPaverMaterial || 'tile_gray');
        state.pathSurfaceType = pathSurfaceType;
        state.pathMaterial = pathMaterial;
        state.pathSlabMaterial = document.getElementById('slabMaterial')?.value || state.pathSlabMaterial || 'tile_gray';
        state.pathPaverMaterial = document.getElementById('pathMaterial')?.value || state.pathPaverMaterial || 'tile_gray';
        state.pathEnabled = pathEnabled;
        const pathColor = document.getElementById('pathColor')?.value || '#888888';
        const pathTileSize = 0.2;
        const pathJointColor = document.getElementById('pathJointColor')?.value || '#666666';
        const pathTileLayout = document.getElementById('pathTileLayout')?.value || 'brick';
        state.pathSlabFormat = document.getElementById('pathSlabFormat')?.value || state.pathSlabFormat || 'square300';
        
        // --- 6. ОГРАДКА ---
        const fenceEnabled = document.getElementById('fenceEnabled')?.checked || false;
        const fenceWidth = parseFloat(document.getElementById('fenceWidth')?.value) || 1.5;
        const fenceLength = parseFloat(document.getElementById('fenceLength')?.value) || 2.5;
        const fenceType = document.getElementById('fenceType')?.value || 'none';
        const fenceHeight = parseFloat(document.getElementById('fenceHeight')?.value) || 0.6;
        const fenceMaterial = document.getElementById('fenceMaterial')?.value || 'steel';
        const fenceGateSide = document.getElementById('fenceGateSide')?.value || 'none';
        const gateWidth = parseFloat(document.getElementById('gateWidth')?.value) || 0.8;
        const fenceOffsetX = parseFloat(document.getElementById('fenceOffsetX')?.value) || 0;
        const fenceOffsetZ = parseFloat(document.getElementById('fenceOffsetZ')?.value) || 0;
        
		// ============================================================
		// ⭐ 7. ФОТО (ИЗ PhotoManager.state)
		// ============================================================
		let textureUrl = null;
		let photoShape = 'oval';
		let photoScale = 1.0;
		let photoWidthMm = 100;
		let photoHeightMm = 140;
		let photoOffsetX = 0;
		let photoOffsetY = 0;

		if (window.photoManager) {
			const state = window.photoManager.state || {};
			textureUrl = state.textureUrl || null;
			photoShape = state.photoShape || 'oval';
			photoScale = state.photoScale || 1.0;
			photoWidthMm = state.photoWidthMm || 100;
			photoHeightMm = state.photoHeightMm || 140;
			photoOffsetX = state.photoOffsetX || 0;
			photoOffsetY = state.photoOffsetY || 0;
		}

		// Fallback через UI
		if (!textureUrl) {
			const photoPreview = document.getElementById('photoPreview');
			if (photoPreview && photoPreview.src && photoPreview.src.startsWith('data:')) {
				textureUrl = photoPreview.src;
			}
		}

		const shapeActive = document.querySelector('.shape-option.active');
		if (shapeActive) photoShape = shapeActive.dataset.shape || 'oval';

		const photoWidthInput = document.getElementById('photoWidthMm');
		const photoHeightInput = document.getElementById('photoHeightMm');
		if (photoWidthInput) photoWidthMm = parseInt(photoWidthInput.value) || 100;
		if (photoHeightInput) photoHeightMm = parseInt(photoHeightInput.value) || 140;

		const photoScaleInput = document.getElementById('photoScale');
		if (photoScaleInput) photoScale = parseFloat(photoScaleInput.value) || 1.0;

		console.log('📸 Фото:', textureUrl ? 'Есть' : 'Нет');

		// ============================================================
		// ⭐ 8. ГРАВИРОВКИ (ИЗ EngravingsManager.state)
		// ============================================================
		let frontEngravings = [];
		let backEngravings = [];

		if (window.engravingsManager) {
			const state = window.engravingsManager.state || {};
			frontEngravings = state.engravingsFront || [];
			backEngravings = state.engravingsBack || [];
		}

		// Fallback через UI
		if (frontEngravings.length === 0) {
			document.querySelectorAll('#engravingsFrontList .engraving-item').forEach(el => {
				frontEngravings.push({
					type: el.dataset?.type || 'unknown',
					scale: parseFloat(el.dataset?.scale) || 1.0,
					name: el.dataset?.name || el.dataset?.type || 'Гравировка',
					x: parseFloat(el.dataset?.x) || 0,
					y: parseFloat(el.dataset?.y) || 0
				});
			});
		}

		if (backEngravings.length === 0) {
			document.querySelectorAll('#engravingsBackList .engraving-item').forEach(el => {
				backEngravings.push({
					type: el.dataset?.type || 'unknown',
					scale: parseFloat(el.dataset?.scale) || 1.0,
					name: el.dataset?.name || el.dataset?.type || 'Гравировка',
					x: parseFloat(el.dataset?.x) || 0,
					y: parseFloat(el.dataset?.y) || 0
				});
			});
		}

		console.log('🎨 Гравировки перед:', frontEngravings.length);
		console.log('🎨 Гравировки зад:', backEngravings.length);
        
        // --- 9. МЕБЕЛЬ (ИЗ Furniture3DManager) ---
        let furnitureData = [];
        let tableCount = 0;
        let benchCount = 0;
        let picnicCount = 0;
        
        if (window.furniture3DManager) {
            const allFurniture = window.furniture3DManager.getAllFurniture?.() || window.furniture3DManager.furniture || [];
            furnitureData = allFurniture.map(item => ({
                type: item.type || 'table',
                x: item.x || 0,
                z: item.z || 0,
                rotation: item.rotation || 0,
                scale: item.scale || 1
            }));
            
            allFurniture.forEach(item => {
                const type = item.type || 'table';
                if (type === 'table' || type === 'table_garden') tableCount++;
                else if (type === 'bench' || type === 'garden_bench') benchCount++;
                else if (type === 'picnic_set') picnicCount++;
            });
        }
        
        const furnitureScale = parseFloat(document.getElementById('furnitureScale')?.value) || 1.0;
        const showFurniture = document.getElementById('showFurniture')?.checked || true;
        
        // --- 10. ВАЗЫ (ИЗ VasesManager) ---
        let vasesData = [];
        if (window.vasesManager) {
            const allVases = window.vasesManager.getAllVases?.() || window.vasesManager.vases || [];
            vasesData = allVases.map(v => ({
                type: v.vaseType || v.type || 'vase1',
                x: v.group ? v.group.position.x : (v.x || 0),
                y: v.group ? v.group.position.y : 0,
                z: v.group ? v.group.position.z : (v.z || 0),
                rotation: v.group ? v.group.rotation.y : (v.rotation || 0),
                scale: v.scale || 1,
                material: v.material || 'marble'
            }));
        }
        
        const vaseScale = parseFloat(document.getElementById('vaseScale')?.value) || 1.0;
        const vaseMaterial = document.getElementById('vaseMaterialSelect')?.value || 'marble';
        const showVases = document.getElementById('showVases')?.checked || true;
        
        // --- 11. НАЗВАНИЕ СТЕЛЛЫ ---
        const steleSelect = document.getElementById('steleTypeSelect');
        let steleName = 'Стандартная';
        if (steleSelect) {
            const selected = steleSelect.options[steleSelect.selectedIndex];
            if (selected && selected.text) {
                steleName = selected.text;
            }
        }
        
        // --- 12. СТОИМОСТЬ ---
        const priceBreakdown = buildPriceBreakdown();
        const totalPrice = priceBreakdown.total;
        
        // ============================================================
        // ФОРМИРУЕМ ДАННЫЕ ДЛЯ ОТПРАВКИ
        // ============================================================
        // Синхронизируем состояние конструктора перед отправкой заказа.
        // Это сохраняет и те настройки, которые не перечислены отдельно в форме заказа.
        const orderProjectIO = window.projectIO;
        if (orderProjectIO) {
            orderProjectIO.syncStateFromUI();
        }
        const orderMonuments = orderProjectIO
            ? [
                orderProjectIO.getMainMonumentData(),
                ...orderProjectIO.getDuplicatorsData()
            ]
            : [];
        const orderCamera = orderProjectIO?.getCameraState?.() || null;

        const orderData = {
            // Полный state конструктора — дополнительные и новые параметры тоже попадут в JSON.
            ...state,
            // Клиент
            clientName,
            clientPhone,
            clientEmail,
            comment,
            
            // Проект
            projectName,
            steleName,
            fontFamily,
            steleType,
            steleMaterial: materialKey,
            
            // Размеры стелы
            steleWidth: width,
            steleHeight: height,
            depth: depth,
            
            // Текст
            fullName,
            dates,
            epitaph,
            textColor,
            nameFontSize,
            datesFontSize,
            epitaphFontSize,
            textOffsetX: parseFloat(document.getElementById('textOffsetX')?.value) || 0,
            textOffsetY: parseFloat(document.getElementById('textOffsetY')?.value) || 0,
            epitaphOffsetX: parseFloat(document.getElementById('epitaphOffsetX')?.value) || 0,
            epitaphOffsetY: parseFloat(document.getElementById('epitaphOffsetY')?.value) || 0,
            
            // Основание
            graveWidth,
            graveLength,
            baseHeight,
            baseEnabled: state.baseEnabled !== false,
            
            // Цветник
            flowerEnabled,
            flowerWidth,
            flowerLength,
            flowerbedType,
            flowerColor,
            flowerPosX: 0,
            flowerPosZ: 0,
            
            // Дорожка
            pathEnabled,
            pathMaterial,
            pathSurfaceType,
            pathEnabled,
            pathSlabMaterial: state.pathSlabMaterial,
            pathSlabFormat: state.pathSlabFormat || 'square300',
            pathPaverMaterial: state.pathPaverMaterial,
            pathColor,
            pathTileSize,
            pathJointColor,
            pathTileLayout,
            
            // Оградка
            fenceEnabled,
            fenceWidth,
            fenceLength,
            fenceType,
            fenceHeight,
            fenceMaterial,
            fenceGateSide,
            gateWidth,
            fenceOffsetX,
            fenceOffsetZ,
            
            // ⭐ ФОТО
            textureUrl: textureUrl,
            photoShape: photoShape,
            photoWidthMm: photoWidthMm,
            photoHeightMm: photoHeightMm,
            photoScale: photoScale,
            photoOffsetX: photoOffsetX,
            photoOffsetY: photoOffsetY,
            
            // ⭐ ГРАВИРОВКИ
            engravingsFront: frontEngravings,
            engravingsBack: backEngravings,
            
            // Основной памятник и все дополнительные памятники в формате ProjectIO.
            monuments: orderMonuments,
            camera: orderCamera,

            // ⭐ МЕБЕЛЬ
            furniture: furnitureData,
            furnitureScale: furnitureScale,
            showFurniture: showFurniture,
            tableCount: tableCount,
            benchCount: benchCount,
            picnicCount: picnicCount,
            
            // ⭐ ВАЗЫ
            vases: vasesData,
            vaseScale: vaseScale,
            vaseMaterial: vaseMaterial,
            showVases: showVases,
            vasesCount: vasesData.length,
            
            // 3D модель
            modelScale: parseFloat(document.getElementById('modelScale')?.value) || 1.0,
            modelPosY: parseFloat(document.getElementById('modelPosY')?.value) || 0.31,
            modelMaterial: document.getElementById('modelMaterial')?.value || 'original',
            modelFrontText: document.getElementById('modelFrontText')?.value || '',
            modelFrontFontSize: parseInt(document.getElementById('modelFrontFontSize')?.value) || 36,
            modelBackName: document.getElementById('modelBackName')?.value || '',
            modelBackDates: document.getElementById('modelBackDates')?.value || '',
            modelBackFontSize: parseInt(document.getElementById('modelBackFontSize')?.value) || 48,
            frontDecalSize: 0.85,
            backDecalSize: 0.65,
            frontPosX: -0.05,
            frontPosY: 0.74,
            frontPosZ: -0.76,
            backPosX: -0.07,
            backPosY: 0.64,
            backPosZ: -0.69,
            
            // Стоимость — один и тот же расчёт используется в интерфейсе, заказе и PDF
            totalPrice: totalPrice,
            priceBreakdown: priceBreakdown
        };
        
        // ============================================================
        // ОТПРАВКА НА СЕРВЕР
        // ============================================================
        const response = await fetch('/api/order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderData)
        });
        
        const result = await response.json();
        
        if (result.success) {
            statusEl.textContent = '✅ ' + result.message;
            statusEl.style.color = '#4ade80';
        } else {
            statusEl.textContent = '❌ ' + (result.message || 'Ошибка отправки');
            statusEl.style.color = '#e74c3c';
        }
        
    } catch (error) {
        console.error('❌ Ошибка отправки заявки:', error);
        statusEl.textContent = '❌ Ошибка: ' + error.message;
        statusEl.style.color = '#e74c3c';
    }
});

window.controls = controls;

// ============================================================
// ⭐ ПЕЧАТЬ СМЕТЫ
// ============================================================


function getEstimateSceneBounds() {
    const bounds = new THREE.Box3();
    let found = false;
    const roots = [window.monumentGroup, window.multiMonumentManager?.monumentsGroup]
        .filter(root => root?.isObject3D && root.visible !== false);
    for (const root of roots) {
        root.updateWorldMatrix(true,true);
        const box = new THREE.Box3().setFromObject(root);
        if (box.isEmpty()) continue;
        if (!found) { bounds.copy(box); found=true; } else bounds.union(box);
    }
    if (!found) bounds.set(new THREE.Vector3(-1,0,-1),new THREE.Vector3(1,2.5,1));
    return bounds;
}
function getEstimateCameraFit(bounds) {
    const sphere=bounds.getBoundingSphere(new THREE.Sphere());
    const vfov=THREE.MathUtils.degToRad(camera.fov||45);
    const aspect=Math.max(0.1,camera.aspect||renderer.domElement.width/Math.max(1,renderer.domElement.height));
    const hfov=2*Math.atan(Math.tan(vfov/2)*aspect);
    const half=Math.max(0.05,Math.min(vfov,hfov)/2);
    return {center:sphere.center,distance:Math.max(2,sphere.radius/Math.sin(half)*1.45)};
}
function getEstimateMonumentRoots() {
    const manager = window.multiMonumentManager;
    const roots = [];
    if (window.monumentGroup?.isObject3D) roots.push({ root: window.monumentGroup, data: state, label: 'Основной памятник' });
    (manager?.monuments || []).forEach((monument, index) => {
        if (monument?.group?.isObject3D) roots.push({
            root: monument.group,
            data: monument.data || {},
            label: `Памятник ${index + 2}`
        });
    });
    return roots.filter(item => item.root.visible !== false);
}

function makeMonumentDetailScreenshot(targetRoot, angle) {
    const roots = getEstimateMonumentRoots();
    const visibility = roots.map(item => [item.root, item.root.visible]);
    const savedPos = camera.position.clone();
    const savedTarget = controls.target.clone();
    const savedZoom = camera.zoom;
    try {
        roots.forEach(item => { item.root.visible = item.root === targetRoot; });
        targetRoot.updateWorldMatrix(true, true);
        const bounds = new THREE.Box3().setFromObject(targetRoot);
        if (bounds.isEmpty()) return '';
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        // Кадрируем по габаритам комплекта, а не по описанной сфере:
        // так стела занимает большую часть кадра, но цветник/плита остаются видны.
        const verticalFov = THREE.MathUtils.degToRad(camera.fov || 45);
        const aspect = Math.max(0.1, camera.aspect || renderer.domElement.width / Math.max(1, renderer.domElement.height));
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
        const fitHeight = size.y / (2 * Math.tan(verticalFov / 2));
        const fitWidth = size.x / (2 * Math.tan(horizontalFov / 2));
        const fitDepth = size.z / (2 * Math.tan(verticalFov / 2));
        const distance = Math.max(0.8, fitHeight, fitWidth, fitDepth) * 1.08;
        const rad = angle * Math.PI / 180;
        const target = new THREE.Vector3(center.x, bounds.min.y + size.y * 0.48, center.z);
        controls.target.copy(target);
        camera.position.set(
            target.x + Math.sin(rad) * distance,
            target.y + Math.max(0.025, distance * 0.025),
            target.z + Math.cos(rad) * distance
        );
        controls.update();
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/jpeg', 0.9);
    } finally {
        visibility.forEach(([root, visible]) => { root.visible = visible; });
        camera.position.copy(savedPos);
        controls.target.copy(savedTarget);
        camera.zoom = savedZoom;
        camera.updateProjectionMatrix();
        controls.update();
        renderer.render(scene, camera);
    }
}

function makeScreenshot(angle,height=2.5,distance=6.0,targetY=0.6,fitAll=true) {
    const savedPos=camera.position.clone(), savedTarget=controls.target.clone(), savedZoom=camera.zoom;
    try {
        const rad=angle*Math.PI/180;
        if(fitAll){
            const fit=getEstimateCameraFit(getEstimateSceneBounds());
            const slope=Math.max(0.08,(Number(height)||2.5)/Math.max(0.1,Number(distance)||6));
            const horizontal=fit.distance/Math.sqrt(1+slope*slope);
            controls.target.copy(fit.center);
            camera.position.set(fit.center.x+Math.sin(rad)*horizontal,fit.center.y+horizontal*slope,fit.center.z+Math.cos(rad)*horizontal);
        } else {
            camera.position.set(Math.sin(rad)*distance,height,Math.cos(rad)*distance);
            controls.target.set(0,targetY,0);
        }
        controls.update(); renderer.render(scene,camera);
        return renderer.domElement.toDataURL('image/jpeg',0.85);
    } finally {
        camera.position.copy(savedPos); controls.target.copy(savedTarget); camera.zoom=savedZoom;
        camera.updateProjectionMatrix(); controls.update(); renderer.render(scene,camera);
    }
}

function generateEstimatePDF() {
    const {
        total,
        rows: tableRows,
        vaseCount,
        vaseSummary,
        missingCatalogPrices
    } = buildPriceBreakdown();
    
    // ========== 11. ДЕЛАЕМ СКРИНШОТЫ ==========
    let screenshotFront = '', screenshotBack = '', screenshotSide = '', screenshotTop = '', screenshotSteleFront = '', screenshotSteleBack = '';
    let monumentDetailShots = [];
    
    try {
        const distance = 7.0;
        const height = 2.8;
        screenshotFront = makeScreenshot(0, height, distance);
        screenshotBack = makeScreenshot(180, height, distance);
        screenshotSide = makeScreenshot(90, height, distance);
        
        const savedPos = camera.position.clone();
        const savedTarget = controls.target.clone();
        const topFit = getEstimateCameraFit(getEstimateSceneBounds());
        camera.position.set(topFit.center.x,topFit.center.y+topFit.distance,topFit.center.z+0.001);
        controls.target.copy(topFit.center);
        controls.update();
        renderer.render(scene, camera);
        screenshotTop = renderer.domElement.toDataURL('image/jpeg', 0.85);
        camera.position.copy(savedPos);
        controls.target.copy(savedTarget);
        controls.update();
        
        const steleHeight = state.height || 1.2;
        const targetY = steleHeight / 2 + 0.2;
        const closeDistance = 1.8;
        const closeHeight = targetY + 0.1;
        screenshotSteleFront = makeScreenshot(0, closeHeight, closeDistance, targetY, false);
        screenshotSteleBack = makeScreenshot(180, closeHeight, closeDistance, targetY, false);

        const monumentRoots = getEstimateMonumentRoots();
        if (monumentRoots.length > 1) {
            monumentDetailShots = monumentRoots.map((item, index) => ({
                label: item.label || `Памятник ${index + 1}`,
                front: makeMonumentDetailScreenshot(item.root, 0),
                back: makeMonumentDetailScreenshot(item.root, 180)
            }));
        }
    } catch(e) {
        console.warn('Ошибка создания скриншотов:', e);
    }
    
    // ========== 12. ДАННЫЕ ДЛЯ HTML ==========
    const date = new Date().toLocaleDateString('ru-RU');
    const orderNumber = '№ ' + String(Math.floor(100000 + Math.random() * 900000));
    const safeMaterial = escapeHTML(materialPriceLabels[state.material] || state.material || 'Гранит');
    const safeFullName = escapeHTML(state.fullName || 'Не указано');
    const safeDates = escapeHTML(state.dates || 'Не указаны');
    const safeEpitaph = escapeHTML(state.epitaph || 'Не указана');
    const safeFlowerbed = escapeHTML(state.flowerbedType || 'Нет');
    const safeFenceType = escapeHTML(state.fenceType !== 'none' ? state.fenceType : 'Нет');
    const safeVaseSummary = escapeHTML(vaseSummary);
    const clientPhone = document.getElementById('clientPhone')?.value || 'Не указан';
    const clientEmail = document.getElementById('clientEmail')?.value || 'Не указан';
    
    // Гравировки для отображения
    const engravingNames = [];
    if (state.engravingsFront && state.engravingsFront.length > 0) {
        for (let i = 0; i < state.engravingsFront.length; i++) {
            const e = state.engravingsFront[i];
            if (engravingsConfig[e.type]) {
                const scale = e.scale || 1.0;
                engravingNames.push(`${engravingsConfig[e.type].name} (перед, ×${scale.toFixed(1)})`);
            }
        }
    }
    if (state.engravingsBack && state.engravingsBack.length > 0) {
        for (let i = 0; i < state.engravingsBack.length; i++) {
            const e = state.engravingsBack[i];
            if (engravingsConfig[e.type]) {
                const scale = e.scale || 1.0;
                engravingNames.push(`${engravingsConfig[e.type].name} (зад, ×${scale.toFixed(1)})`);
            }
        }
    }
    const engravingText = engravingNames.length > 0 ? engravingNames.join('; ') : 'Нет';
    
    // ========== 13. ГЕНЕРАЦИЯ HTML ==========
    let html = `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Смета на памятник</title>
    <style>
        * { margin:0; padding:0; box-sizing:border-box; }
        body { font-family:'Times New Roman',serif; background:#fff; padding:30px; color:#222; max-width:1100px; margin:0 auto; }
        .header { text-align:center; border-bottom:3px double #1a1a2e; padding-bottom:20px; margin-bottom:25px; }
        .header h1 { font-size:28px; letter-spacing:3px; color:#1a1a2e; }
        .header .sub { font-size:14px; color:#666; margin-top:5px; }
        .header .order-info { font-size:13px; color:#888; margin-top:5px; }
        .section { margin:20px 0; padding:15px 20px; background:#f9f9f9; border-radius:8px; page-break-inside:avoid; }
        .section-title { font-size:18px; font-weight:bold; color:#1a1a2e; border-bottom:2px solid #1a1a2e; padding-bottom:8px; margin-bottom:15px; }
        .params-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px 30px; }
        .params-grid .item { display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px dashed #eee; }
        .params-grid .label { color:#666; }
        .params-grid .value { font-weight:500; }
        .screenshots { display:grid; grid-template-columns:1fr 1fr; gap:15px; margin:20px 0; }
        .screenshots-2 { display:grid; grid-template-columns:1fr 1fr; gap:15px; margin:10px 0 20px 0; }
        .screenshots-stele { display:grid; grid-template-columns:1fr 1fr; gap:15px; margin:20px 0; border-top:2px dashed #ddd; padding-top:20px; }
        .stele-title { grid-column:span 2; text-align:center; font-size:16px; font-weight:bold; color:#1a1a2e; margin-bottom:5px; }
        .stele-title span { background:#f0f0f0; padding:5px 20px; border-radius:20px; }
        .screenshot-box { text-align:center; padding:10px; background:#f0f0f0; border-radius:8px; border:1px solid #ddd; page-break-inside:avoid; }
        .screenshot-box .caption { font-size:13px; color:#555; margin-top:8px; font-weight:bold; }
        .screenshot-box img { width:100%; height:auto; max-height:200px; object-fit:contain; border:1px solid #ccc; border-radius:4px; background:#fff; }
        .screenshot-box-top img { max-height:280px; }
        .screenshot-box-stele img { max-height:620px; min-height:420px; width:100%; object-fit:contain; }
        .price-table { width:100%; border-collapse:collapse; margin:15px 0; font-size:15px; }
        .price-table th { background:#1a1a2e; color:white; padding:10px 15px; text-align:left; font-weight:600; }
        .price-table td { padding:8px 15px; border-bottom:1px solid #eee; }
        .price-table .total-row { font-weight:bold; font-size:18px; border-top:3px double #1a1a2e; }
        .price-table .total-row td { padding-top:12px; }
        .price-table .price { text-align:right; }
        .total-amount { font-size:28px; font-weight:bold; color:#00a896; }
        .notes { margin-top:20px; padding:15px 20px; background:#f0f8f6; border-left:4px solid #00a896; border-radius:4px; }
        .notes ul { list-style:none; padding:0; }
        .notes li { margin:5px 0; color:#555; }
        .footer { margin-top:30px; padding-top:20px; border-top:1px solid #ddd; text-align:center; font-size:12px; color:#888; }
        .footer a { color:#00a896; text-decoration:none; }
        @media print { body { padding:15px; } .no-print { display:none; } .section { background:#f5f5f5; } }
        @media (max-width:700px) { .screenshots, .screenshots-2, .screenshots-stele { grid-template-columns:1fr; } .params-grid { grid-template-columns:1fr; } }
    </style>
</head>
<body>
    <div class="header">
        <h1>🪦 СМЕТА НА ПАМЯТНИК</h1>
        <div class="sub">ООО «Гига-НТ» • Ростов-на-Дону</div>
        <div class="order-info">Коммерческое предложение ${orderNumber} от ${date}</div>
    </div>
    <div class="section">
        <div class="section-title">📋 Данные клиента</div>
        <div class="params-grid">
            <div class="item"><span class="label">Клиент:</span><span class="value">${safeFullName}</span></div>
            <div class="item"><span class="label">Дата заявки:</span><span class="value">${date}</span></div>
            <div class="item"><span class="label">Телефон:</span><span class="value">${escapeHTML(clientPhone)}</span></div>
            <div class="item"><span class="label">Email:</span><span class="value">${escapeHTML(clientEmail)}</span></div>
        </div>
    </div>
    <div class="section">
        <div class="section-title">📐 Параметры памятника</div>
        <div class="params-grid">
            <div class="item"><span class="label">Стела:</span><span class="value">${state.width.toFixed(1)}×${state.height.toFixed(1)} м</span></div>
            <div class="item"><span class="label">Материал:</span><span class="value">${safeMaterial}</span></div>
            <div class="item"><span class="label">Основание:</span><span class="value">${state.baseEnabled === false ? 'Нет' : state.graveWidth.toFixed(1)+'×'+state.graveLength.toFixed(1)+' м'}</span></div>
            <div class="item"><span class="label">Цветник:</span><span class="value">${state.flowerEnabled ? state.flowerWidth.toFixed(1)+'×'+state.flowerLength.toFixed(1)+' м ('+safeFlowerbed+')' : 'Нет'}</span></div>
            <div class="item"><span class="label">Оградка:</span><span class="value">${safeFenceType} (высота ${state.fenceHeight.toFixed(1)} м)</span></div>
            <div class="item"><span class="label">Вход:</span><span class="value">${state.fenceGateSide !== 'none' ? state.fenceGateSide : 'Нет'}</span></div>
            <div class="item"><span class="label">Вазы:</span><span class="value">${vaseCount > 0 ? safeVaseSummary : 'Нет'}</span></div>
        </div>
    </div>
    <div class="section">
        <div class="section-title">🎨 Элементы на памятнике</div>
        <div class="params-grid">
            <div class="item"><span class="label">ФИО:</span><span class="value">${safeFullName}</span></div>
            <div class="item"><span class="label">Даты:</span><span class="value">${safeDates}</span></div>
            <div class="item" style="grid-column:span 2;"><span class="label">Эпитафия:</span><span class="value">${safeEpitaph}</span></div>
            <div class="item"><span class="label">Фото:</span><span class="value">${state.textureUrl ? '✅ Загружено' : '❌ Не загружено'}</span></div>
            <div class="item" style="grid-column:span 2;"><span class="label">Гравировки:</span><span class="value">${escapeHTML(engravingText)}</span></div>
        </div>
    </div>
    <div class="screenshots">
        ${screenshotFront ? `<div class="screenshot-box"><img src="${screenshotFront}"><div class="caption">📷 Вид спереди</div></div>` : ''}
        ${screenshotSide ? `<div class="screenshot-box"><img src="${screenshotSide}"><div class="caption">📷 Вид сбоку</div></div>` : ''}
    </div>
    <div class="screenshots-2">
        ${screenshotBack ? `<div class="screenshot-box"><img src="${screenshotBack}"><div class="caption">📷 Вид сзади</div></div>` : ''}
        ${screenshotTop ? `<div class="screenshot-box screenshot-box-top"><img src="${screenshotTop}"><div class="caption">📷 Вид сверху</div></div>` : ''}
    </div>
    ${monumentDetailShots.length > 1 ? monumentDetailShots.map((item, index) => `
        <div class="screenshots-stele">
            <div class="stele-title"><span>🔍 ${escapeHTML(item.label)} — крупный план</span></div>
            ${item.front ? `<div class="screenshot-box screenshot-box-stele"><img src="${item.front}"><div class="caption">📷 Вид спереди</div></div>` : ''}
            ${item.back ? `<div class="screenshot-box screenshot-box-stele"><img src="${item.back}"><div class="caption">📷 Вид сзади</div></div>` : ''}
        </div>`).join('') : `
        <div class="screenshots-stele">
            <div class="stele-title"><span>🔍 Крупный план стелы</span></div>
            ${screenshotSteleFront ? `<div class="screenshot-box screenshot-box-stele"><img src="${screenshotSteleFront}"><div class="caption">📷 Стела (вид спереди)</div></div>` : ''}
            ${screenshotSteleBack ? `<div class="screenshot-box screenshot-box-stele"><img src="${screenshotSteleBack}"><div class="caption">📷 Стела (вид сзади)</div></div>` : ''}
        </div>`}
    <div class="section">
        <div class="section-title">💰 Стоимость</div>
        <table class="price-table">
            <thead><tr><th>Наименование</th><th style="text-align:left;">Расчёт</th><th style="text-align:right;">Стоимость</th></tr></thead>
            <tbody>`;
    
    for (let i = 0; i < tableRows.length; i++) {
        const row = tableRows[i];
        const safeName = escapeHTML(row.name);
        const safeDesc = escapeHTML(row.desc);
        const priceLabel = row.missing === true
            ? '<strong style="color:#a15c00;">Цена не задана</strong>'
            : `${Number(row.price || 0).toFixed(0)} ₽`;
        html += `<tr><td>${safeName}</td><td style="font-size:13px;color:#555;">${safeDesc}</td><td class="price">${priceLabel}</td></tr>`;
    }

    const hasMissingPrices = Array.isArray(missingCatalogPrices) && missingCatalogPrices.length > 0;
    html += `
                <tr class="total-row"><td colspan="2" style="font-size:20px;">${hasMissingPrices ? 'ПРЕДВАРИТЕЛЬНЫЙ ИТОГ:' : 'ИТОГО:'}</td><td class="price"><span class="total-amount">${total.toFixed(0)} ₽</span></td></tr>
            </tbody>
        </table>
    </div>
    <div class="notes">
        <div style="font-weight:bold;margin-bottom:8px;">📌 Примечания</div>
        <ul>
            <li>• Срок изготовления: 7-14 рабочих дней</li>
            <li>• Предоплата 50%</li>
            <li>• Окончательная стоимость уточняется</li>
            <li>• Цена действительна в течение 30 дней</li>
        </ul>
    </div>
    <div class="footer">
        <p>Giga-NT 3D Конструктор Памятников</p>
        <p><a href="https://giga-nt.ru">https://giga-nt.ru</a></p>
    </div>
    <div class="no-print" style="text-align:center;margin-top:30px;">
        <button onclick="window.print()" style="padding:12px 30px;background:#1a1a2e;color:white;border:none;border-radius:8px;font-size:16px;cursor:pointer;">🖨️ Распечатать</button>
        <button onclick="window.close()" style="padding:12px 30px;background:#666;color:white;border:none;border-radius:8px;font-size:16px;cursor:pointer;margin-left:10px;">✖ Закрыть</button>
    </div>
    <script>setTimeout(function(){window.print();},1500);<\/script>
</body>
</html>`;
    
    return html;
}

document.getElementById('printQuoteBtn')?.addEventListener('click', function() {
    try {
        const html = generateEstimatePDF();
        const win = window.open('', '_blank', 'width=1000,height=1000,scrollbars=yes,menubar=yes');
        if (!win) {
            showToast('❌ Блокировщик всплывающих окон! Разрешите для этого сайта.', 'error');
            return;
        }
		win.document.open();
		win.document.write(html);
		win.document.close(); // Важно закрыть поток записи
        win.onload = function() {
            setTimeout(function(){ win.print(); }, 1500);
        };
        showToast('🖨️ Открыто окно для печати', 'success');
    } catch(error) {
        console.error('Ошибка печати:', error);
        showToast('❌ Ошибка при печати: ' + error.message, 'error');
    }
});

console.log('✅ 3D Конструктор загружен с оптимизациями для мобильных');
console.log(`📱 Мобильный режим: ${isMobile ? 'ВКЛЮЧЕН' : 'ВЫКЛЮЧЕН'}`);
console.log(`📐 Размер текстур: ${QUALITY.textureSize}px`);
console.log(`🎯 Уровень детализации: ${isLowEndDevice ? 'НИЗКИЙ' : 'ВЫСОКИЙ'}`);



// ============================================================
// ⭐ ИНИЦИАЛИЗАЦИЯ КОНТРОЛЛЕРА ПЕРЕМЕЩЕНИЯ (ДУБЛЕРЫ)
// ============================================================

let monumentController = null;

// Функция ожидания менеджера
function waitForManagerAndInit() {
    if (!window.multiMonumentManager) {
        console.log('⏳ Ожидаем window.multiMonumentManager...');
        setTimeout(waitForManagerAndInit, 300);
        return;
    }

    // Если менеджер есть, создаем контроллер
    initMonumentController();
}

function initMonumentController() {
    if (!window.multiMonumentManager) {
        console.warn('❌ multiMonumentManager всё ещё не найден!');
        return;
    }

    // Создаем контроллер
    monumentController = new MonumentController(
        scene,
        camera,
        renderer,
        window.multiMonumentManager, // ⭐ Передаём через window
        controls
    );
    
    // Сохраняем глобально
    window.monumentController = monumentController;

    // Привязываем кнопку "Переместить"
    const moveBtn = document.getElementById('toggleMoveModeBtn');
    if (moveBtn) {
        moveBtn.addEventListener('click', () => {
            const isEnabled = monumentController.moveMode;
            monumentController.setMoveMode(!isEnabled);
            // Меняем текст кнопки
            moveBtn.textContent = isEnabled ? '✋ Переместить' : '✋ Выйти';
        });
    }

    // Привязываем кнопку "Выровнять в ряд"
    const arrangeBtn = document.getElementById('arrangeInRowBtn');
    if (arrangeBtn) {
        arrangeBtn.addEventListener('click', () => {
            monumentController.arrangeInRow(0.7);
        });
    }

    console.log('✅ MonumentController инициализирован и привязан к UI');
}

// Запускаем процесс ожидания
waitForManagerAndInit();

// ============================================================
// ⭐ СОЗДАНИЕ МЕНЕДЖЕРА ПРИ ЗАГРУЗКЕ (СРАЗУ В РЕЖИМЕ СНА)
// ============================================================

setTimeout(() => {
    if (!window.multiMonumentManager && window.scene && window.renderer && window.controls) {
        console.log('💤 Создаём MultiMonumentManager в режиме сна...');
        window.multiMonumentManager = new MultiMonumentManager(
            window.scene,
            window.renderer,
            window.controls
        );
        console.log('💤 Менеджер создан и заснул (ждет нажатия кнопки).');
    }
}, 1000);

// ============================================================
// ⭐ ЭКСПОРТ ДЛЯ eventHandlers.js
// ============================================================

// Убедись что эти функции объявлены как функции, а не только через window

// 1. state - уже объявлен как const state = {...}
// 2. textureCache - уже объявлен как const textureCache = {...}
// 3. resetTileManager - функция
// 4. throttledUpdate - функция (нужно объявить как функцию)
// 5. markTexturesDirty - функция
// 6. updateLayoutPreview - функция
// 7. showToast - функция
// 8. updateFence3DMaterials - функция

export {
    state,
    textureCache,
    resetTileManager,
    throttledUpdate,
    calculatePrice,
    markTexturesDirty,
    updateLayoutPreview,
    showToast,
    updateFence3DMaterials
};

// Также делаем глобальными через window для других модулей
window.state = state;
window.textureCache = textureCache;
window.resetTileManager = resetTileManager;
window.throttledUpdate = throttledUpdate;
window.calculatePrice = calculatePrice;

initBurialRecords(
    window.state,
    window.textureCache,
    window.throttledUpdate
);
window.markTexturesDirty = markTexturesDirty;
window.updateLayoutPreview = updateLayoutPreview;
window.showToast = showToast;
window.updateFence3DMaterials = updateFence3DMaterials;

console.log('✅ Глобальные функции и переменные экспортированы');