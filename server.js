// ============================================
// ЗАГРУЗКА ПЕРЕМЕННЫХ ОКРУЖЕНИЯ
// ============================================
require('dotenv').config();

// Секреты берутся только из окружения. Встроенных паролей и почтовых ключей нет.
if (!process.env.ADMIN_PASSWORD) {
    console.warn('⚠️ ADMIN_PASSWORD не задан. Если администратор ещё не создан, запуск остановится.');
}

if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn('⚠️ EMAIL_USER/EMAIL_PASS не заданы. Отправка писем отключена.');
}

const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

const app = express();

// ============================================
// КОНСТАНТЫ ИЗ .ENV
// ============================================
const ADMIN_LOGIN = process.env.ADMIN_LOGIN || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const EMAIL_USER = process.env.EMAIL_USER || '';
const EMAIL_PASS = process.env.EMAIL_PASS || '';
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'storage', 'database.db');

// ============================================
// САНИТИЗАЦИЯ ДЛЯ СЕРВЕРА
// ============================================

function sanitizeForServer(str) {
    if (!str) return 'Не указано';
    // Преобразуем в строку
    let result = String(str);
    // Удаляем HTML-теги
    result = result.replace(/<[^>]*>/g, '');
    // Удаляем скрипты
    result = result.replace(/<script[\s\S]*?<\/script>/gi, '');
    // Ограничиваем длину
    result = result.slice(0, 2000);
    // Экранируем опасные символы
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
        '/': '&#x2F;',
        '\\': '&#x5C;',
        '`': '&#x60;'
    };
    return result.replace(/[&<>"'/\\`]/g, function(s) {
        return map[s] || s;
    });
}

// Санитизация объекта
function sanitizeObject(obj) {
    if (!obj || typeof obj !== 'object') return {};
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string') {
            sanitized[key] = sanitizeForServer(value);
        } else if (typeof value === 'number') {
            sanitized[key] = isFinite(value) ? value : 0;
        } else if (value === null || value === undefined) {
            sanitized[key] = 'Не указано';
        } else if (Array.isArray(value)) {
            sanitized[key] = value.map(item => {
                if (typeof item === 'string') return sanitizeForServer(item);
                if (typeof item === 'object' && item !== null) return sanitizeObject(item);
                return item;
            });
        } else if (typeof value === 'object') {
            sanitized[key] = sanitizeObject(value);
        } else {
            sanitized[key] = value;
        }
    }
    return sanitized;
}

// ============================================
// ОПТИМИЗАЦИЯ - ПАКЕТНАЯ ЗАГРУЗКА
// ============================================

const fileCache = new Map();
const MAX_CACHE_SIZE = 50 * 1024 * 1024;

function cacheFile(filePath) {
    try {
        if (fileCache.has(filePath)) return;
        
        const stat = fs.statSync(filePath);
        if (stat.size > MAX_CACHE_SIZE) return;
        
        const content = fs.readFileSync(filePath);
        fileCache.set(filePath, {
            content,
            size: stat.size,
            mtime: stat.mtimeMs
        });
    } catch (e) {}
}

function preCacheFiles() {
    const dirs = [
        __dirname,
        path.join(__dirname, 'modules'),
        path.join(__dirname, 'textures'),
        path.join(__dirname, 'models')
    ];
    
    dirs.forEach(dir => {
        if (fs.existsSync(dir)) {
            const files = fs.readdirSync(dir);
            files.forEach(file => {
                const ext = path.extname(file).toLowerCase();
                if (['.js', '.css', '.webp', '.png', '.jpg', '.glb', '.json'].includes(ext)) {
                    cacheFile(path.join(dir, file));
                }
            });
        }
    });
}

// ============================================
// MIDDLEWARE
// ============================================

// Rate Limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    message: 'Слишком много запросов, попробуйте позже'
});
app.use('/api/', limiter);

// Сжатие
app.use(compression({
    level: 6,
    threshold: 1024
}));

// Ограничиваем размер JSON-тела, чтобы один запрос не мог занять чрезмерно много памяти.
app.use(express.json({ limit: '10mb' }));
app.use(cors());

// ============================================
// CSP - ПРАВИЛЬНАЯ НАСТРОЙКА
// ============================================

app.use((req, res, next) => {
    // Тестовый 3D-конфигуратор: отдельная CSP без inline/eval и с поддержкой blob URL Three.js.
    const isTestConfigurator = req.path === '/test-configurators' ||
        req.path === '/test-configurators/' ||
        req.path === '/test-configurators/index.html';

    // Определяем, это HTML страница или нет
    const isHTML = req.path.endsWith('.html') || req.path === '/' || req.path === '/index.html' || req.path === '/admin' || req.path === '/admin.html';

    if (isTestConfigurator) {
        res.setHeader('Content-Security-Policy', [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' data: blob:",
            "connect-src 'self' blob:",
            "font-src 'self' data:",
            "worker-src 'self' blob:",
            "base-uri 'self'",
            "object-src 'none'",
            "frame-ancestors 'self'"
        ].join('; '));
    } else if (isHTML) {
        // Разрешаем загрузку из CDN
        res.setHeader('Content-Security-Policy', [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com",
            "script-src-elem 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com",
            "script-src-attr 'unsafe-inline'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "connect-src 'self' ws: wss: blob:",
            "font-src 'self' data: https://cdn.jsdelivr.net",
            "worker-src 'self' blob:",
            "base-uri 'self'"
        ].join('; '));
    } else {
        // Для API и статики - строгий CSP
        res.setHeader('Content-Security-Policy', "default-src 'self'");
    }
    
    // Другие заголовки
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    
    next();
});

// ============================================
// ОПТИМИЗИРОВАННАЯ РАЗДАЧА СТАТИКИ
// ============================================

// Скачиваем Three.js с CDN и сохраняем локально
async function downloadThreeJS() {
    const modulesDir = path.join(__dirname, 'modules');
    if (!fs.existsSync(modulesDir)) {
        fs.mkdirSync(modulesDir, { recursive: true });
    }
    
    const files = [
        { url: 'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js', name: 'three.module.js' },
        { url: 'https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/controls/OrbitControls.js', name: 'OrbitControls.js' },
        { url: 'https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/loaders/GLTFLoader.js', name: 'GLTFLoader.js' },
        { url: 'https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/loaders/DRACOLoader.js', name: 'DRACOLoader.js' },
        { url: 'https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/geometries/DecalGeometry.js', name: 'DecalGeometry.js' }
    ];
    
    for (const file of files) {
        const filePath = path.join(modulesDir, file.name);
        if (!fs.existsSync(filePath)) {
            try {
                console.log(`📥 Скачивание ${file.name}...`);
                const response = await fetch(file.url, { signal: AbortSignal.timeout(15000) });
                if (!response.ok) throw new Error(`HTTP ${response.status} при загрузке ${file.name}`);
                const content = await response.text();
                if (!content || content.length < 1000) throw new Error(`Получен пустой или неполный файл ${file.name}`);
                const temporaryPath = `${filePath}.tmp`;
                fs.writeFileSync(temporaryPath, content);
                fs.renameSync(temporaryPath, filePath);
                console.log(`✅ ${file.name} сохранен локально`);
            } catch (e) {
                console.log(`⚠️ Не удалось скачать ${file.name}, будет использоваться CDN`);
            }
        } else {
            console.log(`✅ ${file.name} уже существует локально`);
        }
    }
}

// Запускаем скачивание
const threeJsDownloadPromise = downloadThreeJS();

// Не публикуем внутренние каталоги и файлы через корневую раздачу статики.
app.use((req, res, next) => {
    let requestPath;
    try {
        requestPath = decodeURIComponent(req.path || '/');
    } catch (error) {
        return res.status(400).end();
    }

    const normalizedPath = path.posix.normalize(requestPath).toLowerCase();
    const segments = normalizedPath.split('/').filter(Boolean);
    const blockedDirectories = new Set([
        'storage', 'data', 'tests', '.git', 'node_modules', 'blender'
    ]);
    const blockedFiles = new Set([
        '.env', '.env.local', '.env.production',
        'database.db', 'fake_admin.txt', 'audit_report.html',
        'security_report.json', 'server.js', 'models.py', 'dast.py'
    ]);
    const fileName = segments[segments.length - 1] || '';
    const hasBlockedDirectory = segments.some(segment => blockedDirectories.has(segment));
    const hasBlockedFile = blockedFiles.has(fileName) ||
        fileName.startsWith('.') ||
        /\.(?:db|sqlite|sqlite3|log|backup\d*|bak(?:[-_.][\w-]+)?|old|orig|swp|tmp|py|sql|md|lock|ya?ml|sh|bat|ps1|map)$/i.test(fileName) ||
        /(?:^|[._-])(?:backup\d*|bak(?:[-_.][\w-]+)?|old|orig|swp|tmp)(?:$|[._-])/i.test(fileName) ||
        /^package(?:-lock)?\.json$/i.test(fileName);

    if (hasBlockedDirectory || hasBlockedFile) {
        return res.status(404).end();
    }

    next();
});

// Статика с кэшированием
app.use(express.static(__dirname, {
    maxAge: '1h',
    setHeaders: (res, filePath) => {
        const extension = path.extname(filePath).toLowerCase();
        if (extension === '.html') {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (extension === '.js' || extension === '.css' || extension === '.json') {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        } else if (extension === '.glb') {
            res.setHeader('Content-Type', 'model/gltf-binary');
            res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
        } else if (['.webp', '.png', '.jpg', '.jpeg'].includes(extension)) {
            res.setHeader('Cache-Control', 'public, max-age=86400, must-revalidate');
        }
    }
}));

app.use('/models', express.static(path.join(__dirname, 'storage', 'models'), {
    maxAge: '1h',
    setHeaders: (res, filePath) => {
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.glb') res.setHeader('Content-Type', 'model/gltf-binary');
        else if (ext === '.png') res.setHeader('Content-Type', 'image/png');
        else if (ext === '.jpg' || ext === '.jpeg') res.setHeader('Content-Type', 'image/jpeg');
        else if (ext === '.webp') res.setHeader('Content-Type', 'image/webp');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
    }
}));

// ============================================
// КАТАЛОГ СТЕЛ
// ============================================

const CATALOG_MODELS_DIR = path.join(__dirname, 'storage', 'models');
const CATALOG_PREVIEWS_DIR = path.join(CATALOG_MODELS_DIR, 'previews');

if (!fs.existsSync(CATALOG_MODELS_DIR)) {
    fs.mkdirSync(CATALOG_MODELS_DIR, { recursive: true });
}

if (!fs.existsSync(CATALOG_PREVIEWS_DIR)) {
    fs.mkdirSync(CATALOG_PREVIEWS_DIR, { recursive: true });
}

app.use('/textures', express.static(path.join(__dirname, 'storage', 'textures'), {
    maxAge: '1d',
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.webp')) res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=86400, must-revalidate');
    }
}));

app.use('/modules', express.static(path.join(__dirname, 'storage', 'modules'), {
    maxAge: 0,
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache, must-revalidate')
}));

app.use('/fonts', express.static(path.join(__dirname, 'storage', 'fonts')));
app.use('/engravings', express.static(path.join(__dirname, 'storage', 'engravings')));


// ============================================
// АДМИНКА
// ============================================

app.get('/favicon.ico', (req, res) => {
    res.status(204).end();
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/admin.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/downloads/admin_panel', (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'Не определен';
    const userAgent = req.headers['user-agent'] || 'Не определен';
    const time = new Date().toISOString();

    const logIp = String(ip).replace(/[\r\n]+/g, ' ').slice(0, 100);
    const logUserAgent = String(userAgent).replace(/[\r\n]+/g, ' ').slice(0, 500);
    fs.appendFileSync(path.join(__dirname, 'hackers.log'), `[${time}] IP: ${logIp} | User-Agent: ${logUserAgent}\n`);
    console.log(`🚨 Запрос к закрытому маршруту. IP: ${logIp}`);

    const safeIp = sanitizeForServer(ip);
    const safeUserAgent = sanitizeForServer(userAgent);
    const language = sanitizeForServer(req.headers['accept-language'] || 'Не определен');
    const referer = sanitizeForServer(req.headers['referer'] || 'Прямой переход');

    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>ACCESS DENIED</title>
<link rel="stylesheet" href="/hacker_style.css">
        </head>
        <body>
            <div class="container">
                <div class="scan-line"></div>
                
                <div class="header">
                    <div class="header-title">⚠️ ВТОРЖЕНИЕ</div>
                    <div class="header-badge">ЗАФИКСИРОВАНО</div>
                </div>
                
                <div class="grid">
                    <div class="card">
                        <div class="card-label">IP-адрес</div>
                        <div class="card-value danger">${safeIp}</div>
                    </div>
                    <div class="card">
                        <div class="card-label">Время атаки</div>
                        <div class="card-value">${time}</div>
                    </div>
                    <div class="card" style="grid-column: 1 / -1;">
                        <div class="card-label">Операционная система / Браузер</div>
                        <div class="card-value" style="font-size: 13px;">${safeUserAgent}</div>
                    </div>
                    <div class="card">
                        <div class="card-label">Язык системы</div>
                        <div class="card-value success">${language}</div>
                    </div>
                    <div class="card">
                        <div class="card-label">Источник перехода</div>
                        <div class="card-value" style="color: rgba(255,255,255,0.4);">${referer}</div>
                    </div>
                </div>
                
                <div class="footer">
                    ИНЦИДЕНТ ЗАРЕГИСТРИРОВАН В СИСТЕМЕ БЕЗОПАСНОСТИ<br>
                    ВСЕ ДАННЫЕ ПЕРЕДАНЫ АДМИНИСТРАТОРУ<br><br>
                    <strong>Ты оставил след.</strong> <span class="highlight">Удалиться невозможно.</span>
                </div>
            </div>
        </body>
        </html>
    `);
});

// ============================================
// БАЗА ДАННЫХ SQLite + ОДИН ADMIN
// ============================================

let db;

const ALLOWED_PRICE_KEYS = new Set([
    'pipe', 'chain', 'casting', 'model_3d', 'venzel',
    'stele_work', 'engraving', 'text_character_price', 'photo', 'photo_price', 'vase_base_price',
    'background_price_per_m2', 'table', 'bench', 'picnic_set',
    'delivery', 'install', 'fence_per_m', 'fence_pipe_per_m', 'fence_chain_per_m',
    'fence_casting_per_m', 'fence_model_3d_per_m', 'fence_venzel_per_m',
    'fence_base_height', 'gate_price',
    'path_work_per_m2', 'site_fill_work_per_m2',
    'site_base_preparation_per_m2', 'site_excavation_per_m3',
    'site_compaction_per_m3', 'path_tile_work_per_m2',
    'path_slab_work_per_m2', 'site_curb_install_per_m',
    'install_full_set', 'install_flowerbed_base', 'install_flowerbed_only', 'install_pedestal_percent', 'install_stele_pedestal', 'install_flowerbed_per_m',
    'tile_work_per_m2', 'decoration_volume', 'decoration_engraving'
]);


const ALLOWED_PRICE_SETTINGS = new Set([
    'include_install',
    'install_split',
    'tile_cladding_separate',
    'include_delivery',
    'tile_area_m2'
]);


const ALLOWED_PRICE_FLAGS = new Set([
    'zero_means_included'
]);


const DEFAULT_PRICES = {
    pipe: 800,
    chain: 600,
    casting: 2000,
    model_3d: 2500,
    venzel: 2200,

    stele_work: 5000,
    engraving: 1500,
    text_character_price: 80,
    photo: 2000,
    photo_price: 0,
    vase_base_price: 0,
    background_price_per_m2: 25000,

    table: 15000,
    bench: 12000,
    picnic_set: 25000,

    delivery: 3000,
    install: 5000,

    // Отдельные стартовые цены за погонный метр для каждого типа ограды.
    fence_pipe_per_m: 3500,
    fence_chain_per_m: 3500,
    fence_model_3d_per_m: 4500,
    fence_casting_per_m: 5000,
    fence_venzel_per_m: 5500,
    // Старый общий ключ оставлен для совместимости.
    fence_per_m: 1500,
    fence_base_height: 0.6,
    gate_price: 13500,
    path_work_per_m2: 1500,
    site_fill_work_per_m2: 0,
    site_base_preparation_per_m2: 0,
    site_excavation_per_m3: 0,
    site_compaction_per_m3: 0,
    path_tile_work_per_m2: 1200,
    path_slab_work_per_m2: 1000,
    site_curb_install_per_m: 0,
    install_full_set: 35000,
    install_flowerbed_base: 25000,
    install_flowerbed_only: 0,
    install_stele_pedestal: 5000,
    install_flowerbed_per_m: 1000,
    install_pedestal_percent: 10,
    tile_work_per_m2: 1000,
    decoration_volume: 0,
    decoration_engraving: 0
};


const DEFAULT_PRICE_SETTINGS = {
    include_install: '1',
    install_split: '0',
    tile_cladding_separate: '1',
    include_delivery: '0',
    tile_area_m2: '0'
};


const DEFAULT_PRICE_FLAGS = {};



const ADMIN_SESSION_DAYS = 7;

let pricesCache = null;
let pricesCacheTime = 0;


// ============================================
// ВСПОМОГАТЕЛЬНЫЕ PROMISE-ФУНКЦИИ
// ============================================

function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) {
                reject(err);
                return;
            }

            resolve({
                lastID: this.lastID,
                changes: this.changes
            });
        });
    });
}


function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) {
                reject(err);
                return;
            }

            resolve(row || null);
        });
    });
}


function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) {
                reject(err);
                return;
            }

            resolve(rows || []);
        });
    });
}


// ============================================
// ПАРОЛИ
// ============================================

function hashPassword(password) {
    return new Promise((resolve, reject) => {
        const salt = crypto.randomBytes(16).toString('hex');

        crypto.scrypt(
            String(password),
            salt,
            64,
            (err, derivedKey) => {
                if (err) {
                    reject(err);
                    return;
                }

                resolve(
                    `${salt}:${derivedKey.toString('hex')}`
                );
            }
        );
    });
}


function verifyPassword(password, storedHash) {
    return new Promise((resolve) => {
        try {
            if (!storedHash || !storedHash.includes(':')) {
                resolve(false);
                return;
            }

            const [salt, keyHex] = storedHash.split(':');

            crypto.scrypt(
                String(password),
                salt,
                64,
                (err, derivedKey) => {
                    if (err) {
                        resolve(false);
                        return;
                    }

                    const storedKey =
                        Buffer.from(keyHex, 'hex');

                    if (
                        storedKey.length !==
                        derivedKey.length
                    ) {
                        resolve(false);
                        return;
                    }

                    resolve(
                        crypto.timingSafeEqual(
                            storedKey,
                            derivedKey
                        )
                    );
                }
            );

        } catch (error) {
            resolve(false);
        }
    });
}


// ============================================
// ADMIN
// ============================================

function getFirstAdmin() {
    return dbGet(`
        SELECT *
        FROM admins
        ORDER BY id
        LIMIT 1
    `);
}


function getAdminByLogin(login) {
    return dbGet(`
        SELECT *
        FROM admins
        WHERE login = ?
        LIMIT 1
    `, [login]);
}


function getAdminById(id) {
    return dbGet(`
        SELECT
            id,
            login,
            name,
            active,
            created_at
        FROM admins
        WHERE id = ?
        LIMIT 1
    `, [id]);
}


// ============================================
// ГЛОБАЛЬНЫЕ ЦЕНЫ УСТАНОВКИ
// ============================================
//
// ВАЖНО:
// Цены НЕ привязаны к admin_id.
//
// Один клиент / одна установка
// использует одну общую таблицу prices.
//

async function getPrices() {
    const rows = await dbAll(`
        SELECT
            key,
            value
        FROM prices
        ORDER BY key
    `);

    const result = {};

    rows.forEach(row => {
        if (ALLOWED_PRICE_KEYS.has(row.key)) {
            result[row.key] = Number(row.value);
        }
    });

    return result;
}


async function getPriceFlags() {
    const rows = await dbAll(`
        SELECT
            key,
            flag,
            enabled
        FROM price_flags
        ORDER BY key, flag
    `);

    const result = {};

    rows.forEach(row => {
        if (!ALLOWED_PRICE_KEYS.has(row.key)) return;
        if (!result[row.key]) {
            result[row.key] = {};
        }

        result[row.key][row.flag] = Number(row.enabled) === 1;
    });

    return result;
}


async function getPriceSettings() {
    const rows = await dbAll(`
        SELECT
            key,
            value
        FROM price_settings
        ORDER BY key
    `);

    const result = {};

    rows.forEach(row => {
        result[row.key] = row.value;
    });

    return result;
}


async function ensurePrices() {
    let added = 0;

    for (const [key, value] of Object.entries(DEFAULT_PRICES)) {

        const result = await dbRun(`
            INSERT OR IGNORE INTO prices (
                key,
                value
            )
            VALUES (?, ?)
        `, [
            key,
            value
        ]);

        if (result.changes > 0) {
            added++;
        }
    }

    if (added > 0) {
        console.log(
            `💰 Добавлено недостающих цен: ${added}`
        );
    }
}


async function ensurePriceConfig() {
    await dbRun(`
        CREATE TABLE IF NOT EXISTS price_flags (
            key TEXT NOT NULL,
            flag TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 0,
            updated_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (key, flag)
        )
    `);

    await dbRun(`
        CREATE TABLE IF NOT EXISTS price_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP
        )
    `);

    for (
        const [key, value]
        of Object.entries(DEFAULT_PRICE_SETTINGS)
    ) {
        await dbRun(`
            INSERT OR IGNORE INTO price_settings (
                key,
                value
            )
            VALUES (?, ?)
        `, [
            key,
            String(value)
        ]);
    }

    for (
        const [key, flags]
        of Object.entries(DEFAULT_PRICE_FLAGS)
    ) {
        for (
            const [flag, enabled]
            of Object.entries(flags)
        ) {
            await dbRun(`
                INSERT OR IGNORE INTO price_flags (
                    key,
                    flag,
                    enabled
                )
                VALUES (?, ?, ?)
            `, [
                key,
                flag,
                enabled ? 1 : 0
            ]);
        }
    }
}


// ============================================
// МИГРАЦИЯ ТАБЛИЦЫ prices
// ============================================
//
// Поддерживаются:
//
// 1. Старый вариант:
//
// prices
//   id
//   key
//   value
//   updated_at
//
// 2. Текущий временный multi-admin вариант:
//
// prices
//   id
//   admin_id
//   key
//   value
//   updated_at
//
// После запуска будет:
//
// prices
//   id
//   key
//   value
//   updated_at
//
// Если сейчас есть admin_id,
// берём цены первого администратора.
//

async function migratePricesToSingleInstallation() {

    const tableInfo = await dbAll(`
        PRAGMA table_info(prices)
    `);


    // ========================================
    // Таблицы prices вообще нет
    // ========================================

    if (tableInfo.length === 0) {

        await dbRun(`
            CREATE TABLE prices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                key TEXT UNIQUE NOT NULL,
                value REAL NOT NULL,
                updated_at TIMESTAMP
                    DEFAULT CURRENT_TIMESTAMP
            )
        `);

        console.log(
            '✅ Создана таблица prices для установки'
        );

        return;
    }


    // ========================================
    // Проверяем multi-admin структуру
    // ========================================

    const hasAdminId = tableInfo.some(
        column => column.name === 'admin_id'
    );


    if (!hasAdminId) {

        console.log(
            '✅ Таблица prices уже имеет структуру одной установки'
        );

        return;
    }


    // ========================================
    // MULTI-ADMIN -> GLOBAL PRICES
    // ========================================

    console.log(
        '🔄 Обнаружена multi-admin структура prices'
    );

    console.log(
        '🔄 Перенос цен первого администратора в общую таблицу...'
    );


    const firstAdmin = await getFirstAdmin();


    // ========================================
    // Создаём временную таблицу
    // ========================================

    await dbRun(`
        CREATE TABLE prices_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key TEXT UNIQUE NOT NULL,
            value REAL NOT NULL,
            updated_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP
        )
    `);


    // ========================================
    // Переносим цены первого админа
    // ========================================

    if (firstAdmin) {

        const oldRows = await dbAll(`
            SELECT
                key,
                value,
                updated_at
            FROM prices
            WHERE admin_id = ?
            ORDER BY id
        `, [
            firstAdmin.id
        ]);


        for (const row of oldRows) {

            if (!ALLOWED_PRICE_KEYS.has(row.key)) {
                continue;
            }

            await dbRun(`
                INSERT OR IGNORE INTO prices_new (
                    key,
                    value,
                    updated_at
                )
                VALUES (?, ?, ?)
            `, [
                row.key,
                Number(row.value),
                row.updated_at ||
                    new Date().toISOString()
            ]);
        }


        console.log(
            `✅ Перенесено цен: ${oldRows.length}`
        );

    } else {

        console.log(
            '⚠️ Первый администратор не найден, будут использованы стандартные цены'
        );
    }


    // ========================================
    // Заменяем старую таблицу
    // ========================================

    await dbRun(`
        DROP TABLE prices
    `);


    await dbRun(`
        ALTER TABLE prices_new
        RENAME TO prices
    `);


    console.log(
        '✅ Таблица prices переведена на общие цены установки'
    );
}


// ============================================
// СОЗДАНИЕ ПЕРВОГО АДМИНА
// ============================================

async function createInitialAdmin() {

    let admin = await getFirstAdmin();


    if (!admin) {

        if (!ADMIN_PASSWORD) {
            throw new Error('ADMIN_PASSWORD обязателен для первичного создания администратора. Задайте его в .env.');
        }

        console.log(
            `👤 Создание администратора: ${ADMIN_LOGIN}`
        );


        const passwordHash =
            await hashPassword(
                ADMIN_PASSWORD
            );


        const result = await dbRun(`
            INSERT INTO admins (
                login,
                password_hash,
                name,
                active
            )
            VALUES (?, ?, ?, 1)
        `, [
            ADMIN_LOGIN,
            passwordHash,
            ADMIN_LOGIN
        ]);


        admin =
            await getAdminById(
                result.lastID
            );


        console.log(
            `✅ Создан администратор #${result.lastID}: ${ADMIN_LOGIN}`
        );

    } else {

        console.log(
            `👤 Используется администратор: ${admin.login}`
        );
    }


    return admin;
}


// ============================================
// СИНХРОНИЗАЦИЯ ПАРОЛЯ
// ============================================

async function resetAdminPasswordIfRequested() {

    if (
        String(
            process.env.ADMIN_RESET_PASSWORD
        ).toLowerCase() !== 'true'
    ) {
        return;
    }


    const login =
        ADMIN_LOGIN || 'admin';


    const admin =
        await getAdminByLogin(login);


    if (!admin) {

        console.warn(
            `⚠️ Администратор ${login} не найден для сброса пароля`
        );

        return;
    }


    if (!ADMIN_PASSWORD) {
        throw new Error('ADMIN_PASSWORD обязателен при ADMIN_RESET_PASSWORD=true.');
    }

    const passwordHash =
        await hashPassword(
            ADMIN_PASSWORD
        );


    await dbRun(`
        UPDATE admins
        SET password_hash = ?
        WHERE id = ?
    `, [
        passwordHash,
        admin.id
    ]);


    console.log(
        `🔐 Пароль администратора ${login} обновлён из .env`
    );
}


// ============================================
// ИНИЦИАЛИЗАЦИЯ БД
// ============================================

async function initDB() {

    db = new sqlite3.Database(
        DB_PATH
    );


    await dbRun(`
        PRAGMA foreign_keys = ON
    `);


    // ========================================
    // ADMINS
    // ========================================

    await dbRun(`
        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            login TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            name TEXT,
            active INTEGER DEFAULT 1,
            created_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP
        )
    `);


    console.log(
        '✅ Таблица admins готова'
    );


    // ========================================
    // ADMIN SESSIONS
    // ========================================

    await dbRun(`
        CREATE TABLE IF NOT EXISTS admin_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token TEXT UNIQUE NOT NULL,
            admin_id INTEGER NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            created_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (admin_id)
                REFERENCES admins(id)
                ON DELETE CASCADE
        )
    `);


    console.log(
        '✅ Таблица admin_sessions готова'
    );


    // ========================================
    // ПЕРВЫЙ / ЕДИНСТВЕННЫЙ АДМИН
    // ========================================

    const firstAdmin =
        await createInitialAdmin();


    // ========================================
    // МИГРАЦИЯ ЦЕН
    // ========================================

    await migratePricesToSingleInstallation();


    // ========================================
    // ДОБАВЛЯЕМ НЕДОСТАЮЩИЕ ЦЕНЫ
    // ========================================

    await ensurePrices();

    // Заполняем только нулевые значения новых тарифов; ручные цены администратора не перезаписываем.
    await dbRun("UPDATE prices SET value = 1200 WHERE key = 'path_tile_work_per_m2' AND value = 0");
    await dbRun("UPDATE prices SET value = 1000 WHERE key = 'path_slab_work_per_m2' AND value = 0");


    // ========================================
    // ФЛАГИ И ПАРАМЕТРЫ ПРАЙСА
    // ========================================

    await ensurePriceConfig();


    // ========================================
    // ЕДИНЫЙ КАТАЛОГ КЛИЕНТСКИХ ЦЕН ПО МАТЕРИАЛАМ
    // ========================================
    await dbRun(`
        CREATE TABLE IF NOT EXISTS material_price_rows (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            material TEXT NOT NULL,
            product TEXT NOT NULL,
            width_mm INTEGER NOT NULL DEFAULT 0,
            height_mm INTEGER NOT NULL DEFAULT 0,
            depth_mm INTEGER NOT NULL DEFAULT 0,
            thickness_mm INTEGER NOT NULL DEFAULT 0,
            finish TEXT NOT NULL DEFAULT '',
            price REAL NOT NULL CHECK(price >= 0),
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(material, product, width_mm, height_mm, depth_mm, thickness_mm, finish)
        )
    `);

    // Отдельный закупочный каталог. Не используется клиентским калькулятором.
    // Таблица создаётся без очистки и не зависит от material_price_rows.
    await dbRun(`
        CREATE TABLE IF NOT EXISTS supplier_material_price_rows (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            supplier TEXT NOT NULL DEFAULT '',
            material TEXT NOT NULL,
            product TEXT NOT NULL,
            width_mm INTEGER NOT NULL DEFAULT 0,
            height_mm INTEGER NOT NULL DEFAULT 0,
            depth_mm INTEGER NOT NULL DEFAULT 0,
            thickness_mm INTEGER NOT NULL DEFAULT 0,
            finish TEXT NOT NULL DEFAULT '',
            purchase_price REAL NOT NULL CHECK(purchase_price >= 0),
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(supplier, material, product, width_mm, height_mm, depth_mm, thickness_mm, finish)
        )
    `);

    // Рыночные ориентиры по брусчатке, ₽/м². Оба формата имеют одну цену за площадь.
    // INSERT OR IGNORE не затрагивает существующие и вручную отредактированные записи.
    const paverPrices = {
        tile_gray:{60:850,80:1120,100:1650},
        tile_black:{60:1200,80:1400,100:1700},
        tile_dark:{60:1200,80:1400,100:1700},
        tile_red:{60:1120,80:1400,100:1700},
        tile_beige:{60:2350,80:2350,100:2350},
        tile_light:{60:2350,80:2350,100:2350},
        tile_marble:{60:2350,80:2350,100:2350}
    };
    const initialMaterialPriceRows=[];
    for(const [material,thicknesses] of Object.entries(paverPrices)){
        for(const [thicknessText,price] of Object.entries(thicknesses)){
            const thickness=Number(thicknessText);
            initialMaterialPriceRows.push(
                [material,'tile',200,200,thickness,thickness,'paver',price],
                [material,'tile',200,100,thickness,thickness,'paver',price]
            );
        }
    }
    // Рыночные ориентиры по дополнительным типам мощения, ₽/м².
    // Цены материалов — ориентиры по розничным предложениям, не привязаны к поставщику.
    initialMaterialPriceRows.push(
        ['tile_gray','tile',0,0,40,40,'paver_old_city',1500],
        ['tile_gray','tile',0,0,60,60,'paver_old_city',1700],
        ['tile_beige','tile',0,0,40,40,'paver_old_city',1650],
        ['tile_beige','tile',0,0,60,60,'paver_old_city',1850],
        ['natural_stone','tile',0,0,20,20,'slab',1100],
        ['natural_stone','tile',0,0,30,30,'slab',1300],
        ['natural_stone','tile',0,0,40,40,'slab',1500]
    );
    // Бетонные бордюры: садовый, дорожный и усиленный; ₽/пог.м.
    initialMaterialPriceRows.push(
        ['concrete','curb',1000,200,80,80,'',400],
        ['concrete','curb',1000,300,150,150,'',650],
        ['concrete','curb',1000,300,180,180,'',800],
        // Компактные и промежуточные бетонные типоразмеры, цены за погонный метр.
        ['concrete','curb',1000,100,100,100,'',300],
        ['concrete','curb',1000,150,100,100,'',350],
        ['concrete','curb',1000,200,100,100,'',400],
        ['concrete','curb',1000,250,100,100,'',500],
        ['concrete','curb',1000,250,150,150,'',600],
        // Слои основания площадки: песок/щебень — ₽/м³, геотекстиль — ₽/м².
        ['sand','other',0,0,0,0,'site_layer:sand',1200],
        ['gravel','other',0,0,0,0,'site_layer:gravel',1700],
        ['geotextile','other',0,0,0,0,'site_layer:geotextile',50]
    );
    for (const row of initialMaterialPriceRows) {
        await dbRun(`INSERT OR IGNORE INTO material_price_rows
            (material, product, width_mm, height_mm, depth_mm, thickness_mm, finish, price)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, row);
    }

    // Закупочный каталог хранится отдельно. Старые таблицы поставщиков не удаляем.

    // ========================================
    // ПРАЙС РОМБАК (историческая таблица БД; не используется в интерфейсе или расчёте)

    // ========================================
    await dbRun(`
        CREATE TABLE IF NOT EXISTS rombak_price_items (
            item_key TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            thickness TEXT NOT NULL,
            size TEXT NOT NULL,
            sides INTEGER NOT NULL,
            supplier_price REAL NOT NULL DEFAULT 0,
            retail_override REAL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    await dbRun(`
        CREATE TABLE IF NOT EXISTS rombak_price_settings (
            key TEXT PRIMARY KEY,
            value REAL NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    await dbRun(`INSERT OR IGNORE INTO rombak_price_settings (key, value) VALUES ('markup_percent', 100)`);
    const rombakCount = await dbGet('SELECT COUNT(*) AS count FROM rombak_price_items');
    if (Number(rombakCount?.count || 0) === 0) {
        const rombakCatalog = {"stele":["Стела",{"0.012":[[3800,4080,5480],[4480,4960,6440],[5280,5960,8040],[5600,6890,9080]],"0.015":[[3750,4400,5480],[4480,4960,6440],[5280,6960,8040],[5600,7320,9080]],"0.020":[[7000,7750,8500],[8400,9300,10200],[8800,10360,11360],[10080,11160,12240]]}],"tumba":["Тумба",{"0.0043":[[1320,1680,2250],[1350,1730,2350],[1490,1910,2575],[1690,2160,2925]],"0.00675":[[1500,1880,2470],[1800,2250,2930],[1950,2500,3300],[2100,2810,3700]],"0.009":[[1800,2250,2970],[2150,2690,3500],[2350,2810,3715],[2500,3150,4070]],"0.01125":[[2090,2500,3355],[2400,2900,3715],[2600,3310,4000],[2850,3530,4580]],"0.01375":[[2500,3050,4030],[2850,3400,4540],[3100,3850,4850],[3350,4260,5275]],"0.018":[[2700,3400,4500],[3100,3790,5000],[3500,4200,5350],[3600,4680,5450]],"0.0225":[[3500,4100,5300],[3900,4640,5850],[4200,5130,6620],[4400,5650,7390]],"0.024":[[4200,4890,6320],[4680,5450,7020],[5200,6100,8150],[5390,6980,8800]],"0.036":[[5000,6000,8120],[5900,7110,8940],[7150,8100,10500],[7525,8650,11050]],"0.0432":[[5145,6300,8400],[6175,7550,8960],[7600,8790,11000],[7840,9160,12040]],"0.045":[[5400,6560,8770],[6480,7865,9450],[7865,9200,11000],[8100,9450,12100]]}],"stork":["Аист",{"0.108":[[4150,4995,6620],[4585,5500,7270],[5300,6110,8210],[5530,6610,8800]],"0.155":[[4450,5250,6950],[4900,5850,7550],[5600,6500,8790],[5950,6930,9290]],"0.17":[[4800,5680,7350],[5280,6350,8050],[6050,7100,9195],[6750,7760,9800]]}],"flowerbed":["Цветник",{"0.004":[[875,1000,1380],[900,1100,1530],[1000,1200,1680],[1030,1350,1850]],"0.0048":[[975,1200,1584],[1050,1300,1690],[1100,1400,2000],[1150,1600,2110]],"0.005":[[1000,1250,1650],[1100,1400,1750],[1180,1500,2120],[1250,1760,2400]],"0.0064":[[1100,1350,1950],[1150,1500,2100],[1350,1800,2450],[1450,1960,2700]],"0.007":[[1350,1700,2500],[1400,1800,2600],[1600,2100,2950],[1750,2300,3350]],"0.009":[[1500,1800,2600],[1700,2000,3000],[1900,2300,3400],[2100,2700,3900]],"0.018":[[1975,2425,3400],[2250,2760,3850],[2425,3100,4500],[2700,3500,4800]]}]};
        const rombakWidths = [600, 800, 1000, 1200];
        for (const [slug, definition] of Object.entries(rombakCatalog)) {
            const [category, thicknesses] = definition;
            for (const [thickness, sizeRows] of Object.entries(thicknesses)) {
                for (let rowIndex = 0; rowIndex < sizeRows.length; rowIndex++) {
                    const sides = 5;
                    const itemKey = `rombak_${slug}_${thickness.replace(/\\./g, '_')}_${rombakWidths[rowIndex]}_400_50_5`;
                    await dbRun('INSERT OR IGNORE INTO rombak_price_items (item_key, category, thickness, size, sides, supplier_price) VALUES (?, ?, ?, ?, ?, ?)', [itemKey, category, thickness, `${rombakWidths[rowIndex]}×400×50`, sides, sizeRows[rowIndex][2]]);
                }
            }
        }
    }


    // ========================================
    // В расчёте используется только полировка с пяти сторон.
    await dbRun('DELETE FROM rombak_price_items WHERE sides <> 5');

    // КАТАЛОГ СТЕЛ
    // ========================================

    await dbRun(`
        CREATE TABLE IF NOT EXISTS steles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,

            model_id TEXT UNIQUE NOT NULL,

            name TEXT NOT NULL,

            model_file TEXT NOT NULL,

            width REAL NOT NULL DEFAULT 0.6,

            height REAL NOT NULL DEFAULT 1.3,

            depth REAL NOT NULL DEFAULT 0.08,

            model_type TEXT NOT NULL
                DEFAULT 'vertical',

            rotation TEXT
                DEFAULT '',

            active INTEGER NOT NULL
                DEFAULT 1,

            created_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP,

            updated_at TIMESTAMP
                DEFAULT CURRENT_TIMESTAMP
        )
    `);


    // Миграция каталога моделей и производственных доплат.
    const steleMigrations = [
        ["category", "TEXT NOT NULL DEFAULT 'uncategorized'"],
        ["machine_hours", "REAL NOT NULL DEFAULT 0"], ["machine_rate", "REAL"],
        ["master_hours", "REAL NOT NULL DEFAULT 0"], ["master_rate", "REAL"],
        ["other_cost", "REAL NOT NULL DEFAULT 0"], ["polish_mode", "TEXT NOT NULL DEFAULT 'none'"],
        ["polish_hours", "REAL NOT NULL DEFAULT 0"], ["polish_cost", "REAL NOT NULL DEFAULT 0"], ["preview_file", "TEXT"],
        ["base_material", "TEXT"], ["base_material_price_row_id", "INTEGER"]
    ];
    for (const [column, definition] of steleMigrations) {
        try { await dbRun(`ALTER TABLE steles ADD COLUMN ${column} ${definition}`); }
        catch (error) { if (!/duplicate column name/i.test(String(error.message || error))) throw error; }
    }
    await dbRun(`CREATE TABLE IF NOT EXISTS stele_work_settings (
        key TEXT PRIMARY KEY, value REAL NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    await dbRun("INSERT OR IGNORE INTO stele_work_settings (key, value) VALUES ('machine_rate', 1300)");
    await dbRun("INSERT OR IGNORE INTO stele_work_settings (key, value) VALUES ('master_rate', 1300)");
    console.log('✅ Каталог стел и ставки доплат готовы');


    // ========================================
    // ПАРОЛЬ ИЗ .ENV
    // ========================================

    await resetAdminPasswordIfRequested();


    // ========================================
    // ОЧИСТКА СТАРЫХ СЕССИЙ
    // ========================================

    await dbRun(`
        DELETE FROM admin_sessions
        WHERE expires_at < datetime('now')
    `);


    console.log(
        '✅ База данных полностью инициализирована'
    );
}

// ============================================
// ADMIN SESSION
// ============================================

function generateSessionToken() {
    return crypto.randomBytes(32).toString('hex');
}


function parseCookies(req) {

    const header =
        req.headers.cookie;


    if (!header) {
        return {};
    }


    const cookies = {};


    header.split(';').forEach(part => {

        const index =
            part.indexOf('=');


        if (index === -1) {
            return;
        }


        const key =
            part.slice(0, index).trim();


        const value =
            part.slice(index + 1).trim();


        cookies[key] =
            decodeURIComponent(value);
    });


    return cookies;
}


async function createAdminSession(adminId) {

    const token =
        generateSessionToken();


    await dbRun(`
        INSERT INTO admin_sessions (
            token,
            admin_id,
            expires_at
        )
        VALUES (
            ?,
            ?,
            datetime(
                'now',
                '+${ADMIN_SESSION_DAYS} days'
            )
        )
    `, [
        token,
        adminId
    ]);


    return token;
}


async function getAdminFromSession(req) {

    const cookies =
        parseCookies(req);


    const token =
        cookies.admin_session;


    if (!token) {
        return null;
    }


    const row = await dbGet(`
        SELECT
            a.id,
            a.login,
            a.name,
            a.active
        FROM admin_sessions s
        JOIN admins a
            ON a.id = s.admin_id
        WHERE s.token = ?
          AND s.expires_at > datetime('now')
          AND a.active = 1
        LIMIT 1
    `, [
        token
    ]);


    if (!row) {
        return null;
    }


    return {
        id: row.id,
        login: row.login,
        name: row.name,
        active: row.active
    };
}


async function requireAdmin(req, res, next) {

    try {

        const admin =
            await getAdminFromSession(req);


        if (!admin) {

            return res.status(401).json({
                success: false,
                message: 'Требуется авторизация'
            });
        }


        req.admin = admin;


        next();

    } catch (error) {

        console.error(
            '❌ Ошибка проверки сессии:',
            error
        );


        res.status(500).json({
            success: false,
            message: 'Ошибка авторизации'
        });
    }
}


// ============================================
// API: ADMIN LOGIN
// ============================================

const adminLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Слишком много попыток входа. Повторите позже.' }
});

app.post(
    '/api/admin/login',
    adminLoginLimiter,
    async (req, res) => {

        try {

            const login =
                String(
                    req.body?.login || ''
                ).trim();


            const password =
                String(
                    req.body?.password || ''
                );


            if (!login || !password) {

                return res.status(400).json({
                    success: false,
                    message: 'Введите логин и пароль'
                });
            }


            const admin =
                await getAdminByLogin(
                    login
                );


            if (
                !admin ||
                !admin.active
            ) {

                return res.status(401).json({
                    success: false,
                    message: 'Неверный логин или пароль'
                });
            }


            const valid =
                await verifyPassword(
                    password,
                    admin.password_hash
                );


            if (!valid) {

                return res.status(401).json({
                    success: false,
                    message: 'Неверный логин или пароль'
                });
            }


            const token =
                await createAdminSession(
                    admin.id
                );


            res.setHeader(
                'Set-Cookie',
                [
                    `admin_session=${encodeURIComponent(token)}`,
                    'HttpOnly',
                    'SameSite=Lax',
                    'Path=/',
                    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
                    `Max-Age=${ADMIN_SESSION_DAYS * 24 * 60 * 60}`
                ].join('; ')
            );


            res.json({
                success: true,
                admin: {
                    id: admin.id,
                    login: admin.login,
                    name: admin.name
                }
            });


        } catch (error) {

            console.error(
                '❌ Ошибка входа администратора:',
                error
            );


            res.status(500).json({
                success: false,
                message: 'Ошибка сервера'
            });
        }
    }
);


// ============================================
// API: ADMIN LOGOUT
// ============================================

app.post(
    '/api/admin/logout',
    async (req, res) => {

        try {

            const cookies =
                parseCookies(req);


            const token =
                cookies.admin_session;


            if (token) {

                await dbRun(`
                    DELETE FROM admin_sessions
                    WHERE token = ?
                `, [
                    token
                ]);
            }


            res.setHeader(
                'Set-Cookie',
                [
                    'admin_session=',
                    'HttpOnly',
                    'SameSite=Lax',
                    'Path=/',
                    'Max-Age=0'
                ].join('; ')
            );


            res.json({
                success: true
            });


        } catch (error) {

            console.error(
                '❌ Ошибка выхода:',
                error
            );


            res.status(500).json({
                success: false,
                message: 'Ошибка сервера'
            });
        }
    }
);


// ============================================
// API: ТЕКУЩИЙ ADMIN
// ============================================

app.get(
    '/api/admin/me',
    requireAdmin,
    (req, res) => {

        res.json({
            success: true,
            admin: req.admin
        });
    }
);

// ============================================
// API: STELE CATALOG
const STELE_CATEGORIES=new Set(['carved','muslim','jewish','christian','uncategorized']);
const STELE_FIELDS='id,model_id,name,model_file,preview_file,width,height,depth,model_type,rotation,active,category,machine_hours,machine_rate,master_hours,master_rate,other_cost,polish_mode,polish_hours,polish_cost,base_material,base_material_price_row_id,created_at,updated_at';
app.get('/api/admin/stele-work-settings',requireAdmin,async(req,res)=>{try{const rows=await dbAll('SELECT key,value FROM stele_work_settings');res.json({success:true,settings:{machine_rate:1300,master_rate:1300,...Object.fromEntries(rows.map(x=>[x.key,Number(x.value)||0]))}});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось загрузить ставки'});}});
app.post('/api/admin/stele-work-settings',requireAdmin,async(req,res)=>{try{const x=req.body?.settings;if(!x||typeof x!=='object'||Array.isArray(x))return res.status(400).json({success:false,message:'Некорректные настройки'});for(const key of ['machine_rate','master_rate']){const n=Number(x[key]);if(!Number.isFinite(n)||n<0||n>1e7)return res.status(400).json({success:false,message:'Некорректная ставка'});await dbRun('INSERT INTO stele_work_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP',[key,n]);}const rows=await dbAll('SELECT key,value FROM stele_work_settings');res.json({success:true,settings:Object.fromEntries(rows.map(x=>[x.key,Number(x.value)||0]))});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось сохранить ставки'});}});
app.post('/api/admin/steles/upload',requireAdmin,express.raw({type:'application/octet-stream',limit:'50mb'}),(req,res)=>{try{const b=req.body;let name=String(req.headers['x-file-name']||'model.glb');try{name=decodeURIComponent(name);}catch{}if(!Buffer.isBuffer(b)||b.length<20)return res.status(400).json({success:false,message:'Файл пустой или повреждён'});if(!/\.glb$/i.test(name))return res.status(400).json({success:false,message:'Разрешены только .glb'});if(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)return res.status(400).json({success:false,message:'Некорректный GLB 2.0'});const filename='catalog_'+crypto.randomUUID().replace(/-/g,'')+'.glb',target=path.join(CATALOG_MODELS_DIR,filename),tmp=target+'.tmp';fs.writeFileSync(tmp,b,{flag:'wx'});fs.renameSync(tmp,target);res.json({success:true,filename,size:b.length});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось сохранить GLB'});}});
app.post('/api/admin/steles/preview-upload',requireAdmin,express.raw({type:'application/octet-stream',limit:'10mb'}),(req,res)=>{try{const b=req.body;if(!Buffer.isBuffer(b)||b.length<12)return res.status(400).json({success:false,message:'Файл пустой или повреждён'});let ext=null;if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';else if(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)ext='jpg';else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')ext='webp';if(!ext)return res.status(400).json({success:false,message:'Поддерживаются только PNG, JPG и WebP'});const filename='catalog_preview_'+crypto.randomUUID().replace(/-/g,'')+'.'+ext,target=path.join(CATALOG_PREVIEWS_DIR,filename),tmp=target+'.tmp';fs.writeFileSync(tmp,b,{flag:'wx'});fs.renameSync(tmp,target);res.json({success:true,filename,size:b.length});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось сохранить превью'});}});
app.get('/api/admin/steles',requireAdmin,async(req,res)=>{try{res.setHeader('Cache-Control','no-store');res.json({success:true,steles:await dbAll('SELECT '+STELE_FIELDS+' FROM steles ORDER BY id')});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось загрузить каталог'});}});
app.get('/api/steles',async(req,res)=>{try{const pair=await Promise.all([dbAll('SELECT '+STELE_FIELDS+' FROM steles WHERE active=1 ORDER BY id'),dbAll('SELECT key,value FROM stele_work_settings')]);const rows=pair[1];res.setHeader('Cache-Control','no-store');res.json({success:true,steles:pair[0],settings:{machine_rate:1300,master_rate:1300,...Object.fromEntries(rows.map(x=>[x.key,Number(x.value)||0]))}});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось загрузить каталог'});}});
function validateSteleNumber(v,k,max=1e7,optional=false){if(optional&&(v===undefined||v===null||v===''))return null;const n=Number(v??0);if(!Number.isFinite(n)||n<0||n>max)throw new Error('Некорректное поле: '+k);return n;}
app.post('/api/admin/steles',requireAdmin,async(req,res)=>{try{const x=req.body||{},name=String(x.name||'').trim().slice(0,200),file=String(x.model_file||'');if(!name||!/^catalog_[a-f0-9]{32}\.glb$/i.test(file)||!fs.existsSync(path.join(CATALOG_MODELS_DIR,file)))return res.status(400).json({success:false,message:'Укажи название и загрузи GLB'});const cat=STELE_CATEGORIES.has(x.category)?x.category:'uncategorized',polish=['none','hours','fixed'].includes(x.polish_mode)?x.polish_mode:'none';const width=x.width===undefined||x.width===null||x.width===''?.6:validateSteleNumber(x.width,'width',5),height=x.height===undefined||x.height===null||x.height===''?1.3:validateSteleNumber(x.height,'height',5),depth=x.depth===undefined||x.depth===null||x.depth===''?.08:validateSteleNumber(x.depth,'depth',1);
const baseRowId=cat==='carved'?Number(x.base_material_price_row_id):null;
if(cat==='carved'){
 const base=await dbGet("SELECT id,material,width_mm,height_mm,depth_mm,thickness_mm,finish,price FROM material_price_rows WHERE id=? AND product='stele'",[baseRowId]);
 const w=Math.round(width*1000),h=Math.round(height*1000),t=Math.round(depth*1000),bw=Number(base?.width_mm),bh=Number(base?.height_mm),legacy=String(base?.finish||'').trim().match(/^(\d+(?:[.,]\d+)?)$/),bt=Number(base?.thickness_mm)||(legacy?Number(legacy[1].replace(',','.')):0);
 if(!base||!(Number(base.price)>0)||base.material!==String(x.base_material||'')||!(((bw===w&&bh===h)||(bw===h&&bh===w))&&bt===t&&Number(base.depth_mm||0)===0))throw new Error('Базовая стела не найдена в клиентском прайсе для указанных размеров и материала');
}
const vals=['catalog_stele_'+crypto.randomUUID().replace(/-/g,''),name,file,width,height,depth,x.model_type==='horizontal'?'horizontal':'vertical',String(x.rotation||'').slice(0,100),x.active===false?0:1,cat,validateSteleNumber(x.machine_hours,'machine_hours',10000),validateSteleNumber(x.machine_rate,'machine_rate',1e7,true),validateSteleNumber(x.master_hours,'master_hours',10000),validateSteleNumber(x.master_rate,'master_rate',1e7,true),validateSteleNumber(x.other_cost,'other_cost'),polish,validateSteleNumber(x.polish_hours,'polish_hours',10000),validateSteleNumber(x.polish_cost,'polish_cost'),x.preview_file&&/^catalog_preview_[a-f0-9]{32}\.(png|jpg|webp)$/i.test(x.preview_file)&&fs.existsSync(path.join(CATALOG_PREVIEWS_DIR,x.preview_file))?x.preview_file:null,cat==='carved'?String(x.base_material):null,cat==='carved'?baseRowId:null];
const row=await dbRun('INSERT INTO steles(model_id,name,model_file,width,height,depth,model_type,rotation,active,category,machine_hours,machine_rate,master_hours,master_rate,other_cost,polish_mode,polish_hours,polish_cost,preview_file,base_material,base_material_price_row_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',vals);res.json({success:true,stele:await dbGet('SELECT '+STELE_FIELDS+' FROM steles WHERE id=?',[row.lastID])});}catch(e){console.error(e);res.status(400).json({success:false,message:e.message||'Не удалось добавить модель'});}});
app.put('/api/admin/steles/:id',requireAdmin,async(req,res)=>{try{const id=Number(req.params.id),old=await dbGet('SELECT * FROM steles WHERE id=?',[id]);if(!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:'Некорректный ID'});if(!old)return res.status(404).json({success:false,message:'Модель не найдена'});const x=req.body||{},name=String(x.name??old.name).trim().slice(0,200),file=String(x.model_file??old.model_file);if(!name||!/^catalog_[a-f0-9]{32}\.glb$/i.test(file)||!fs.existsSync(path.join(CATALOG_MODELS_DIR,file)))return res.status(400).json({success:false,message:'Название или GLB указаны неверно'});const n=(k,max=1e7,opt=false)=>x[k]===undefined?old[k]:validateSteleNumber(x[k],k,max,opt);const cat=STELE_CATEGORIES.has(x.category)?x.category:old.category,polish=['none','hours','fixed'].includes(x.polish_mode)?x.polish_mode:old.polish_mode;
const width=x.width===undefined||x.width===null||x.width===''?old.width:n('width',5),height=x.height===undefined||x.height===null||x.height===''?old.height:n('height',5),depth=x.depth===undefined||x.depth===null||x.depth===''?old.depth:n('depth',1);
const baseMaterial=cat==='carved'?String(x.base_material??old.base_material??''):null;
const baseRowId=cat==='carved'?Number(x.base_material_price_row_id??old.base_material_price_row_id)||null:null;
if(cat==='carved'){
 const base=await dbGet("SELECT id,material,width_mm,height_mm,depth_mm,thickness_mm,finish,price FROM material_price_rows WHERE id=? AND product='stele'",[baseRowId]);
 const w=Math.round(width*1000),h=Math.round(height*1000),t=Math.round(depth*1000),bw=Number(base?.width_mm),bh=Number(base?.height_mm),legacy=String(base?.finish||'').trim().match(/^(\d+(?:[.,]\d+)?)$/),bt=Number(base?.thickness_mm)||(legacy?Number(legacy[1].replace(',','.')):0);
 if(!base||!(Number(base.price)>0)||base.material!==baseMaterial||!(((bw===w&&bh===h)||(bw===h&&bh===w))&&bt===t&&Number(base.depth_mm||0)===0))throw new Error('Базовая стела не найдена в клиентском прайсе для указанных размеров и материала');
}
await dbRun('UPDATE steles SET name=?,model_file=?,width=?,height=?,depth=?,model_type=?,rotation=?,active=?,category=?,machine_hours=?,machine_rate=?,master_hours=?,master_rate=?,other_cost=?,polish_mode=?,polish_hours=?,polish_cost=?,preview_file=?,base_material=?,base_material_price_row_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',[name,file,width,height,depth,x.model_type==='horizontal'?'horizontal':(x.model_type==='vertical'?'vertical':old.model_type),String(x.rotation??old.rotation??'').slice(0,100),x.active===undefined?old.active:(x.active?1:0),cat,n('machine_hours',10000),n('machine_rate',1e7,true),n('master_hours',10000),n('master_rate',1e7,true),n('other_cost'),polish,n('polish_hours',10000),n('polish_cost'),x.preview_file===undefined?old.preview_file:(x.preview_file&&/^catalog_preview_[a-f0-9]{32}\.(png|jpg|webp)$/i.test(x.preview_file)&&fs.existsSync(path.join(CATALOG_PREVIEWS_DIR,x.preview_file))?x.preview_file:null),baseMaterial,baseRowId,id]);res.json({success:true,stele:await dbGet('SELECT '+STELE_FIELDS+' FROM steles WHERE id=?',[id])});}catch(e){console.error(e);res.status(400).json({success:false,message:e.message||'Не удалось изменить модель'});}});
app.delete('/api/admin/steles/:id',requireAdmin,async(req,res)=>{try{const id=Number(req.params.id),old=await dbGet('SELECT id FROM steles WHERE id=?',[id]);if(!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:'Некорректный ID'});if(!old)return res.status(404).json({success:false,message:'Модель не найдена'});await dbRun('DELETE FROM steles WHERE id=?',[id]);res.json({success:true,message:'Модель убрана из каталога. GLB-файл оставлен для старых проектов.'});}catch(e){console.error(e);res.status(500).json({success:false,message:'Не удалось убрать модель'});}});

// API: ЦЕНЫ
// ============================================

app.get(
    '/api/admin/prices',
    requireAdmin,
    async (req, res) => {

        try {

            const [
                prices,
                flags,
                settings
            ] = await Promise.all([
                getPrices(),
                getPriceFlags(),
                getPriceSettings()
            ]);


            res.json({
                success: true,
                prices,
                flags,
                settings
            });


        } catch (error) {

            console.error(
                '❌ Ошибка получения цен:',
                error
            );


            res.status(500).json({
                success: false,
                message: 'Ошибка получения цен'
            });
        }
    }
);


app.post(
    '/api/admin/prices',
    requireAdmin,
    async (req, res) => {

        try {

            const incomingPrices =
                req.body?.prices;

            const incomingFlags =
                req.body?.flags;

            const incomingSettings =
                req.body?.settings;


            if (
                !incomingPrices ||
                typeof incomingPrices !== 'object' ||
                Array.isArray(incomingPrices)
            ) {

                return res.status(400).json({
                    success: false,
                    message: 'Некорректные данные цен'
                });
            }


            let count = 0;


            for (
                const [key, rawValue]
                of Object.entries(incomingPrices)
            ) {

                if (
                    !ALLOWED_PRICE_KEYS.has(key)
                ) {
                    continue;
                }


                const value =
                    Number(rawValue);


                if (
                    !Number.isFinite(value) ||
                    value < 0 ||
                    value > 1000000000
                ) {

                    return res.status(400).json({
                        success: false,
                        message:
                            `Некорректная цена: ${key}`
                    });
                }


                const result =
                    await dbRun(`
                        UPDATE prices
                        SET
                            value = ?,
                            updated_at =
                                CURRENT_TIMESTAMP
                        WHERE key = ?
                    `, [
                        value,
                        key
                    ]);


                if (result.changes > 0) {

                    count++;

                } else {

                    await dbRun(`
                        INSERT OR IGNORE INTO prices (
                            key,
                            value
                        )
                        VALUES (?, ?)
                    `, [
                        key,
                        value
                    ]);

                    count++;
                }
            }


            if (
                incomingFlags &&
                typeof incomingFlags === 'object' &&
                !Array.isArray(incomingFlags)
            ) {

                for (
                    const [key, flags]
                    of Object.entries(incomingFlags)
                ) {

                    if (
                        !ALLOWED_PRICE_KEYS.has(key) ||
                        !flags ||
                        typeof flags !== 'object'
                    ) {
                        continue;
                    }

                    for (
                        const [flag, rawEnabled]
                        of Object.entries(flags)
                    ) {

                        if (
                            !ALLOWED_PRICE_FLAGS.has(flag)
                        ) {
                            continue;
                        }

                        const enabled =
                            rawEnabled === true ||
                            rawEnabled === 1 ||
                            rawEnabled === '1' ||
                            rawEnabled === 'true';

                        await dbRun(`
                            INSERT INTO price_flags (
                                key,
                                flag,
                                enabled
                            )
                            VALUES (?, ?, ?)
                            ON CONFLICT(key, flag)
                            DO UPDATE SET
                                enabled = excluded.enabled,
                                updated_at =
                                    CURRENT_TIMESTAMP
                        `, [
                            key,
                            flag,
                            enabled ? 1 : 0
                        ]);
                    }
                }
            }


            if (
                incomingSettings &&
                typeof incomingSettings === 'object' &&
                !Array.isArray(incomingSettings)
            ) {

                for (
                    const [key, rawValue]
                    of Object.entries(incomingSettings)
                ) {

                    if (
                        !ALLOWED_PRICE_SETTINGS.has(key)
                    ) {
                        continue;
                    }

                    const value =
                        String(rawValue);

                    await dbRun(`
                        INSERT INTO price_settings (
                            key,
                            value
                        )
                        VALUES (?, ?)
                        ON CONFLICT(key)
                        DO UPDATE SET
                            value = excluded.value,
                            updated_at =
                                CURRENT_TIMESTAMP
                    `, [
                        key,
                        value
                    ]);
                }
            }


            pricesCache = null;
            pricesCacheTime = 0;


            const [
                prices,
                flags,
                settings
            ] = await Promise.all([
                getPrices(),
                getPriceFlags(),
                getPriceSettings()
            ]);


            res.json({
                success: true,
                message:
                    `Обновлено ${count} цен`,
                prices,
                flags,
                settings
            });


        } catch (error) {

            console.error(
                '❌ Ошибка сохранения цен:',
                error
            );


            res.status(500).json({
                success: false,
                message: 'Ошибка сохранения цен'
            });
        }
    }
);


// ============================================
// API: КЛИЕНТСКИЙ ПРАЙС ПО МАТЕРИАЛАМ
// ============================================
app.get('/api/admin/material-prices', requireAdmin, async (req, res) => {
    try {
        const rows = await dbAll(`
            SELECT id, material, product, width_mm, height_mm, depth_mm,
                   thickness_mm, finish, price
            FROM material_price_rows
            ORDER BY material, product, width_mm, height_mm, depth_mm, thickness_mm, finish
        `);
        res.set('Cache-Control', 'no-store');
        res.json({ success: true, rows });
    } catch (error) {
        console.error('Ошибка загрузки клиентского прайса:', error);
        res.status(500).json({ success: false, message: 'Не удалось загрузить прайс' });
    }
});

app.post('/api/admin/material-prices', requireAdmin, async (req, res) => {
    const rows = req.body?.rows;
    const allowedMaterials = /^[a-z0-9_-]{1,64}$/;
    const allowedProducts = new Set(['stele', 'pedestal', 'flowerbed', 'grave_slab', 'tile', 'curb', 'other']);
    if (!Array.isArray(rows) || rows.length > 5000) {
        return res.status(400).json({ success: false, message: 'Некорректный список цен' });
    }
    const normalized = [];
    const seen = new Set();
    for (const row of rows) {
        const material = String(row?.material || '').trim();
        const product = String(row?.product || '').trim();
        const finish = String(row?.finish || '').trim().slice(0, 100);
        const dims = ['width_mm', 'height_mm', 'depth_mm', 'thickness_mm'].map(k => Number(row?.[k] || 0));
        // В прайсе стелы используется только ширина, высота и толщина.
        if (product === 'stele') dims[2] = 0;
        const price = Number(row?.price);
        if (!allowedMaterials.test(material) || !allowedProducts.has(product) ||
            dims.some(v => !Number.isInteger(v) || v < 0 || v > 10000) ||
            !Number.isFinite(price) || price < 0 || price > 100000000) {
            return res.status(400).json({ success: false, message: 'Проверьте материал, изделие, размеры и цену' });
        }
        const item = { material, product, width_mm:dims[0], height_mm:dims[1], depth_mm:dims[2], thickness_mm:dims[3], finish, price };
        const key = [material,product,...dims,finish].join('|');
        if (seen.has(key)) return res.status(400).json({ success:false, message:'Есть повторяющиеся строки прайса' });
        seen.add(key);
        normalized.push(item);
    }
    try {
        await dbRun('BEGIN TRANSACTION');
        // Сохраняем каталог добавлением/обновлением строк: отсутствие строки в форме
        // не должно удалять другие типоразмеры и цены из общей базы.
        for (const row of normalized) {
            await dbRun(`INSERT INTO material_price_rows
                (material, product, width_mm, height_mm, depth_mm, thickness_mm, finish, price)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(material, product, width_mm, height_mm, depth_mm, thickness_mm, finish)
                DO UPDATE SET price = excluded.price, updated_at = CURRENT_TIMESTAMP`,
            [row.material,row.product,row.width_mm,row.height_mm,row.depth_mm,row.thickness_mm,row.finish,row.price]);
        }
        await dbRun('COMMIT');
        res.set('Cache-Control', 'no-store');
        res.json({ success:true, rows:normalized, saved:normalized.length });
    } catch (error) {
        try { await dbRun('ROLLBACK'); } catch (_) {}
        console.error('Ошибка сохранения клиентского прайса:', error);
        res.status(500).json({ success:false, message:'Не удалось сохранить прайс' });
    }
});

app.get('/api/material-prices', async (req, res) => {
    try {
        const rows = await dbAll(`
            SELECT id, material, product, width_mm, height_mm, depth_mm,
                   thickness_mm, finish, price
            FROM material_price_rows
            ORDER BY material, product
        `);
        res.set('Cache-Control', 'no-store');
        res.json({ rows });
    } catch (error) {
        console.error('Ошибка выдачи клиентского прайса:', error);
        res.status(500).json({ error:'Ошибка сервера' });
    }
});



/* ============================================
   API: ОТДЕЛЬНЫЙ ЗАКУПОЧНЫЙ КАТАЛОГ
   Не участвует в публичном калькуляторе.
============================================ */
app.get('/api/admin/supplier-material-prices', requireAdmin, async (req, res) => {
    try {
        const rows = await dbAll(`
            SELECT id, supplier, material, product, width_mm, height_mm, depth_mm,
                   thickness_mm, finish, purchase_price
            FROM supplier_material_price_rows
            ORDER BY supplier, material, product, width_mm, height_mm, depth_mm, thickness_mm
        `);
        res.set('Cache-Control', 'no-store');
        res.json({ success:true, rows });
    } catch (error) {
        console.error('Ошибка загрузки закупочных цен:', error);
        res.status(500).json({ success:false, message:'Не удалось загрузить закупочные цены' });
    }
});

app.post('/api/admin/supplier-material-prices', requireAdmin, async (req, res) => {
    const rows = req.body?.rows;
    const allowedMaterials = /^[a-z0-9_-]{1,64}$/;
    const allowedProducts = new Set(['stele','pedestal','flowerbed','grave_slab','tile','curb','other']);
    if (!Array.isArray(rows) || rows.length > 5000) {
        return res.status(400).json({ success:false, message:'Некорректный список закупочных позиций' });
    }
    const normalized = [];
    const seen = new Set();
    for (const row of rows) {
        const supplier = String(row?.supplier || '').trim().slice(0,160);
        const material = String(row?.material || '').trim();
        const product = String(row?.product || '').trim();
        const finish = String(row?.finish || '').trim().slice(0,100);
        const dims = ['width_mm','height_mm','depth_mm','thickness_mm'].map(key => Number(row?.[key] || 0));
        if (product === 'stele') dims[2] = 0;
        const purchasePrice = Number(row?.purchase_price);
        if (!allowedMaterials.test(material) || !allowedProducts.has(product) ||
            dims.some(value => !Number.isInteger(value) || value < 0 || value > 10000) ||
            !Number.isFinite(purchasePrice) || purchasePrice < 0 || purchasePrice > 100000000) {
            return res.status(400).json({ success:false, message:'Проверьте поставщика, материал, изделие, размеры и закупочную цену' });
        }
        const item = { supplier, material, product, width_mm:dims[0], height_mm:dims[1], depth_mm:dims[2], thickness_mm:dims[3], finish, purchase_price:purchasePrice };
        const uniqueKey = [supplier,material,product,...dims,finish].join('|');
        if (seen.has(uniqueKey)) return res.status(400).json({ success:false, message:'В закупочном прайсе есть повторяющиеся строки' });
        seen.add(uniqueKey);
        normalized.push(item);
    }
    try {
        await dbRun('BEGIN TRANSACTION');
        // Только добавление и обновление по уникальному ключу; отсутствующие строки не удаляются.
        for (const row of normalized) {
            await dbRun(`INSERT INTO supplier_material_price_rows
                (supplier, material, product, width_mm, height_mm, depth_mm, thickness_mm, finish, purchase_price)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(supplier, material, product, width_mm, height_mm, depth_mm, thickness_mm, finish)
                DO UPDATE SET purchase_price = excluded.purchase_price, updated_at = CURRENT_TIMESTAMP`,
            [row.supplier,row.material,row.product,row.width_mm,row.height_mm,row.depth_mm,row.thickness_mm,row.finish,row.purchase_price]);
        }
        await dbRun('COMMIT');
        res.set('Cache-Control', 'no-store');
        res.json({ success:true, rows:normalized, saved:normalized.length });
    } catch (error) {
        try { await dbRun('ROLLBACK'); } catch (_) {}
        console.error('Ошибка сохранения закупочных цен:', error);
        res.status(500).json({ success:false, message:'Не удалось сохранить закупочные цены' });
    }
});

// ============================================
// API: ПУБЛИЧНЫЕ ЦЕНЫ
// ============================================
//
// Конструктор получает цены без авторизации.
//
// В Variant 1 это цены конкретной установки
// / конкретного клиента.
//
// Никакого admin_id здесь нет.
//

app.get(
    '/api/price-config',
    async (req, res) => {

        try {

            const [
                prices,
                flags,
                settings
            ] = await Promise.all([
                getPrices(),
                getPriceFlags(),
                getPriceSettings()
            ]);


            res.json({
                prices,
                flags,
                settings
            });


        } catch (error) {

            console.error(
                '❌ Ошибка получения конфигурации цен:',
                error
            );


            res.status(500).json({
                error: 'Ошибка сервера'
            });
        }
    }
);


app.get(
    '/api/prices',
    async (req, res) => {

        try {

            if (
                pricesCache &&
                (Date.now() - pricesCacheTime) < 30000
            ) {

                return res.json(
                    pricesCache
                );
            }


            const prices =
                await getPrices();


            pricesCache =
                prices;


            pricesCacheTime =
                Date.now();


            res.json(prices);


        } catch (error) {

            console.error(
                '❌ Ошибка получения публичных цен:',
                error
            );


            res.status(500).json({
                error: 'Ошибка сервера'
            });
        }
    }
);


// ============================================
// API: ЗАКАЗЫ (ПОЛНЫЙ ПАКЕТ: PDF + JSON)
// ============================================

app.post('/api/order', async (req, res) => {
    // ⭐ Санитизируем все входящие данные
    const rawData = req.body;
    const data = sanitizeObject(rawData);
    
    // ============================================================
    // 1. ИЗВЛЕКАЕМ ВСЕ ДАННЫЕ (ПОЛНАЯ СПЕЦИФИКАЦИЯ)
    // ============================================================
    
    // --- КЛИЕНТ ---
    const clientName = data.clientName || 'Не указано';
    const clientPhone = data.clientPhone || 'Не указан';
    const clientEmail = data.clientEmail || 'Не указан';
    const comment = data.comment || 'Нет';
    
    // --- ИНФОРМАЦИЯ О ПРОЕКТЕ ---
    const projectName = data.projectName || 'Без названия';
    const steleName = data.steleName || 'Стандартная';
    const fontFamily = data.fontFamily || 'Arial, sans-serif';
    
    // --- ПАРАМЕТРЫ СТЕЛЫ ---
    const steleW = data.steleWidth || 0.6;
    const steleH = data.steleHeight || 1.2;
    const steleMat = data.steleMaterial || 'Гранит';
    const steleType = data.steleType || 'rectangle';
    const graveW = data.graveWidth || 0.9;
    const graveL = data.graveLength || 1.5;
    const baseH = data.baseHeight || 0.15;
    
    // --- ТЕКСТ ---
    const fullName = data.fullName || 'Не указано';
    const dates = data.dates || 'Не указаны';
    const epitaph = data.epitaph || 'Не указана';
    const font = data.fontFamily || fontFamily;
    const textColor = data.textColor || '#FFFFFF';
    const nameFontSize = data.nameFontSize || 24;
    const datesFontSize = data.datesFontSize || 24;
    const epitaphFontSize = data.epitaphFontSize || 24;
    const textOffsetX = data.textOffsetX || 0;
    const textOffsetY = data.textOffsetY || 0;
    const epitaphOffsetX = data.epitaphOffsetX || 0;
    const epitaphOffsetY = data.epitaphOffsetY || 0;
    
    // --- ФОТО ---
    const hasPhoto = data.textureUrl ? 'Загружено' : 'Не загружено';
    const photoShape = data.photoShape || 'Овал';
    const photoScale = data.photoScale || 1.0;
    const photoWidthMm = data.photoWidthMm || 100;
    const photoHeightMm = data.photoHeightMm || 140;
    const photoOffsetX = data.photoOffsetX || 0;
    const photoOffsetY = data.photoOffsetY || 0;
    const textureUrl = data.textureUrl || null;
    
    // --- ЦВЕТНИК ---
    const flowerEnabled = data.flowerEnabled || false;
    const flowerW = data.flowerWidth || 0.6;
    const flowerL = data.flowerLength || 0.9;
    const flowerType = data.flowerbedType || 'Газон';
    const flowerColor = data.flowerColor || '#4caf50';
    const flowerPosX = data.flowerPosX || 0;
    const flowerPosZ = data.flowerPosZ || 0;
    
    // --- ДОРОЖКА ---
    const pathEnabled = data.pathEnabled || false;
    const pathMaterial = data.pathMaterial || 'tile_gray';
    const pathColor = data.pathColor || '#888888';
    const pathTileSize = data.pathTileSize || 0.3;
    const pathJointColor = data.pathJointColor || '#666666';
    const pathTileLayout = data.pathTileLayout || 'brick';

    // --- БОРДЮР ПЛОЩАДКИ ---
    const curbVisible = data.curbVisible === true;
    const curbMaterial = data.curbMaterial || 'granite';
    const curbWidth = data.curbWidth || 0.08;
    const curbHeight = data.curbHeight || 0.12;
    const curbInstallEnabled = data.curbInstallEnabled !== false;
    const curbGateOpeningEnabled = data.curbGateOpeningEnabled === true;
    
    // --- ОГРАДКА ---
    const fenceEnabled = data.fenceEnabled || false;
    const fenceW = data.fenceWidth || 1.5;
    const fenceL = data.fenceLength || 2.5;
    const fenceType = data.fenceType || 'Нет';
    const fenceH = data.fenceHeight || 0.6;
    const fenceMat = data.fenceMaterial || 'Черный металл';
    const gateSide = data.fenceGateSide || 'Нет';
    const gateW = data.gateWidth || 0.8;
    const fenceOffX = data.fenceOffsetX || 0;
    const fenceOffZ = data.fenceOffsetZ || 0;
    
    // --- ГРАВИРОВКИ ---
    const frontEngravings = data.engravingsFront || [];
    const backEngravings = data.engravingsBack || [];
    const engravingList = [];
    frontEngravings.forEach(e => engravingList.push(`• ${e.name || e.type} (перед) ×${e.scale || 1.0}`));
    backEngravings.forEach(e => engravingList.push(`• ${e.name || e.type} (зад) ×${e.scale || 1.0}`));
    
    // --- МЕБЕЛЬ И ВАЗЫ ---
    const furnitureScale = data.furnitureScale || 1.0;
    const showFurniture = data.showFurniture !== undefined ? data.showFurniture : true;
    const vaseScale = data.vaseScale || 1.0;
    const vaseMat = data.vaseMaterial || 'marble';
    const showVases = data.showVases !== undefined ? data.showVases : true;
    const tableCount = data.tableCount || 0;
    const benchCount = data.benchCount || 0;
    const picnicCount = data.picnicCount || 0;
    
    // --- 3D МОДЕЛИ ---
    const modelScale = data.modelScale || 1.0;
    const modelPosY = data.modelPosY || 0.31;
    const modelMaterial = data.modelMaterial || 'original';
    const modelFrontText = data.modelFrontText || '';
    const modelFrontFontSize = data.modelFrontFontSize || 36;
    const modelBackName = data.modelBackName || '';
    const modelBackDates = data.modelBackDates || '';
    const modelBackFontSize = data.modelBackFontSize || 48;
    const frontDecalSize = data.frontDecalSize || 0.85;
    const backDecalSize = data.backDecalSize || 0.65;
    const frontPosX = data.frontPosX || -0.05;
    const frontPosY = data.frontPosY || 0.74;
    const frontPosZ = data.frontPosZ || -0.76;
    const backPosX = data.backPosX || -0.07;
    const backPosY = data.backPosY || 0.64;
    const backPosZ = data.backPosZ || -0.69;
    
    // --- ДЕТАЛЬНАЯ СМЕТА ---
    const priceBreakdown = data.priceBreakdown && typeof data.priceBreakdown === 'object'
        ? data.priceBreakdown
        : { total: Number(data.totalPrice) || 0, rows: [], missingCatalogPrices: [] };
    const breakdownRows = Array.isArray(priceBreakdown.rows) ? priceBreakdown.rows.slice(0, 500) : [];
    const missingCatalogPrices = Array.isArray(priceBreakdown.missingCatalogPrices)
        ? priceBreakdown.missingCatalogPrices.slice(0, 200)
        : [];
    const hasMissingPrices = missingCatalogPrices.length > 0 || breakdownRows.some(row => row?.missing === true);
    const total = Number.isFinite(Number(priceBreakdown.total))
        ? Number(priceBreakdown.total)
        : (Number(data.totalPrice) || 0);
    const formatMoney = value => Number(value || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    const breakdownRowsHtml = breakdownRows.map(row => {
        const name = String(row?.name || 'Позиция');
        const description = String(row?.desc || '');
        const missing = row?.missing === true;
        const amount = Number(row?.price);
        const priceText = missing ? 'Цена не задана' : formatMoney(Number.isFinite(amount) ? amount : 0) + ' ₽';
        return `<tr><td>${name}</td><td>${description}</td><td>${priceText}</td></tr>`;
    }).join('');
    const missingPricesHtml = missingCatalogPrices.length
        ? `<p class="warning">Не заданы цены каталога: ${missingCatalogPrices.join('; ')}</p>`
        : '';
    
    // ============================================================
    // 2. ФОРМИРУЕМ ПУТИ К ФАЙЛАМ
    // ============================================================
    const dir = path.join(__dirname, 'storage', 'orders');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    
    const timestamp = Date.now();
    const pdfFileName = `${dir}/estimate_${timestamp}.pdf`;
    const jsonFileName = `${dir}/project_${timestamp}.json`;
    const fullPdfPath = path.resolve(pdfFileName);
    const fullJsonPath = path.resolve(jsonFileName);
    
    // ============================================================
    // 3. СОХРАНЯЕМ JSON-ФАЙЛ ПРОЕКТА (ПОЛНАЯ ВЕРСИЯ)
    // ============================================================
    const cleanProjectData = {
        // Сохраняем весь полученный state конструктора, а ниже нормализуем поля,
        // которые нужны PDF и совместимому восстановлению старых проектов.
        ...data,
        version: '3.1',
        savedAt: new Date().toISOString(),
        
        projectInfo: {
            name: projectName,
            steleName: steleName,
            steleType: steleType,
            fontFamily: fontFamily,
            material: steleMat,
            fullName: fullName,
            dates: dates,
            hasPhoto: !!textureUrl,
            createdAt: new Date().toISOString()
        },
        
        projectName: projectName,
        steleName: steleName,
        fontFamily: fontFamily,
        width: steleW,
        height: steleH,
        depth: data.depth || 0.08,
        material: steleMat,
        steleType: steleType,
        fullName: fullName,
        dates: dates,
        epitaph: epitaph,
        textColor: textColor,
        nameFontSize: nameFontSize,
        datesFontSize: datesFontSize,
        epitaphFontSize: epitaphFontSize,
        textOffsetX: textOffsetX,
        textOffsetY: textOffsetY,
        epitaphOffsetX: epitaphOffsetX,
        epitaphOffsetY: epitaphOffsetY,
        textureUrl: textureUrl,
        photoShape: photoShape,
        photoWidthMm: photoWidthMm,
        photoHeightMm: photoHeightMm,
        photoScale: photoScale,
        photoOffsetX: photoOffsetX,
        photoOffsetY: photoOffsetY,
        graveWidth: graveW,
        graveLength: graveL,
        baseHeight: baseH,
        flowerEnabled: flowerEnabled,
        flowerWidth: flowerW,
        flowerLength: flowerL,
        flowerbedType: flowerType,
        flowerColor: flowerColor,
        flowerPosX: flowerPosX,
        flowerPosZ: flowerPosZ,
        pathEnabled: pathEnabled,
        pathMaterial: pathMaterial,
        pathColor: pathColor,
        pathTileSize: pathTileSize,
        pathJointColor: pathJointColor,
        pathTileLayout: pathTileLayout,
        curbVisible: curbVisible,
        curbMaterial: curbMaterial,
        curbWidth: curbWidth,
        curbHeight: curbHeight,
        curbInstallEnabled: curbInstallEnabled,
        curbGateOpeningEnabled: curbGateOpeningEnabled,
        fenceEnabled: fenceEnabled,
        fenceWidth: fenceW,
        fenceLength: fenceL,
        fenceType: fenceType,
        fenceHeight: fenceH,
        fenceMaterial: fenceMat,
        fenceGateSide: gateSide,
        gateWidth: gateW,
        fenceOffsetX: fenceOffX,
        fenceOffsetZ: fenceOffZ,
        
        engravingsFront: frontEngravings,
        engravingsBack: backEngravings,
        
        furniture: data.furniture || [],
        furnitureScale: furnitureScale,
        showFurniture: showFurniture,
        tableCount: tableCount,
        benchCount: benchCount,
        picnicCount: picnicCount,

		monuments: data.monuments || [],
	
        vases: data.vases || [],
        vaseScale: vaseScale,
        vaseMaterial: vaseMat,
        showVases: showVases,
        
        modelScale: modelScale,
        modelPosY: modelPosY,
        modelMaterial: modelMaterial,
        modelFrontText: modelFrontText,
        modelFrontFontSize: modelFrontFontSize,
        modelBackName: modelBackName,
        modelBackDates: modelBackDates,
        modelBackFontSize: modelBackFontSize,
        frontDecalSize: frontDecalSize,
        backDecalSize: backDecalSize,
        frontPosX: frontPosX,
        frontPosY: frontPosY,
        frontPosZ: frontPosZ,
        backPosX: backPosX,
        backPosY: backPosY,
        backPosZ: backPosZ,
        totalPrice: total,
        priceBreakdown: priceBreakdown,
        clientName: clientName,
        clientPhone: clientPhone,
        clientEmail: clientEmail,
        comment: comment,
        
        metadata: {
            projectName: projectName,
            steleName: steleName,
            steleType: steleType,
            fontFamily: fontFamily,
            material: steleMat,
            hasPhoto: !!textureUrl,
            hasFurniture: (tableCount + benchCount + picnicCount) > 0,
            hasVases: (data.vases?.length || 0) > 0,
            savedAt: new Date().toISOString()
        },

        // JSON-вложение должно содержать исходный state конструктора.
        // sanitizeObject() предназначен только для отображаемых HTML-данных:
        // он заменяет символы в data URI и строках настроек HTML-сущностями.
        // Сохраняем исходные поля поверх нормализованных значений, не используя
        // rawData для HTML/PDF ниже — там остаются только санитизированные data.
        ...rawData,
        version: '3.1',
        savedAt: new Date().toISOString()
    };
        
    fs.writeFileSync(fullJsonPath, JSON.stringify(cleanProjectData, null, 2));
    console.log(`✅ JSON проекта сохранён: ${jsonFileName}`);
    
    // ============================================================
    // 4. ГЕНЕРИРУЕМ ДЕТАЛЬНЫЙ HTML ДЛЯ PDF (ПОЛНАЯ ВЕРСИЯ)
    // ============================================================
    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <title>Смета на памятник</title>
        <style>
            body { font-family: 'Times New Roman', serif; padding: 30px; background: #fff; color: #222; }
            h1 { color: #1a1a2e; border-bottom: 2px solid #1a1a2e; padding-bottom: 10px; }
            h2 { color: #1a1a2e; margin-top: 25px; border-bottom: 1px solid #ddd; padding-bottom: 5px; }
            .project-title { background: #f0f4f8; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
            .project-title h1 { border-bottom: none; margin: 0; color: #00a896; }
            table { width: 100%; border-collapse: collapse; margin: 15px 0; }
            th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
            th { background-color: #f2f2f2; font-weight: bold; }
            .price-total { font-size: 28px; font-weight: bold; color: #00a896; }
            .warning { color: #a33; background: #fff3cd; padding: 10px; border: 1px solid #e2c46d; }
            .detail-item { margin: 5px 0; }
            .highlight { background: #f9f9f9; padding: 15px; border-radius: 8px; margin: 15px 0; }
            .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
            .info-item { background: #f9f9f9; padding: 10px; border-radius: 6px; }
            .info-item strong { color: #1a1a2e; }
            .badge { display: inline-block; padding: 2px 12px; border-radius: 12px; font-size: 12px; font-weight: bold; }
            .badge-on { background: #00a896; color: #fff; }
            .badge-off { background: #e74c3c; color: #fff; }
        </style>
    </head>
    <body>
        <div class="project-title">
            <h1>📁 ${projectName}</h1>
            <p style="margin: 5px 0 0 0; color: #666;">${steleName} • ${steleMat} • ${steleW}×${steleH} м</p>
            <p style="margin: 5px 0 0 0; color: #888; font-size: 14px;">Шрифт: ${fontFamily}</p>
        </div>
        
        <p><strong>Клиент:</strong> ${clientName}<br>
        <strong>Телефон:</strong> ${clientPhone}<br>
        <strong>Email:</strong> ${clientEmail}<br>
        <strong>Комментарий:</strong> ${comment}</p>

        <h2>📐 ПАРАМЕТРЫ ПАМЯТНИКА</h2>
        <table>
            <tr><th>Стела</th><td>${steleW}×${steleH} м</td><th>Материал</th><td>${steleMat}</td></tr>
            <tr><th>Тип стелы</th><td>${steleName}</td><th>Основание</th><td>${graveW}×${graveL} м</td></tr>
            <tr><th>Высота основания</th><td>${baseH} м</td><th>Цветник</th><td>${flowerEnabled ? '<span class="badge badge-on">Включён</span>' : '<span class="badge badge-off">Отключён</span>'}</td></tr>
            <tr><th>Размер цветника</th><td>${flowerEnabled ? flowerW+'×'+flowerL+' м' : '—'}</td><th>Покрытие</th><td>${flowerEnabled ? flowerType : '—'}</td></tr>
            <tr><th>Дорожка</th><td colspan="3">${pathEnabled ? '<span class="badge badge-on">Включена</span>' : '<span class="badge badge-off">Отключена</span>'}</td></tr>
        </table>

        <h2>🖼️ ОФОРМЛЕНИЕ</h2>
        <table>
            <tr><th>ФИО</th><td>${fullName}</td><th>Даты</th><td>${dates}</td></tr>
            <tr><th>Эпитафия</th><td colspan="3">${epitaph}</td></tr>
            <tr><th>Шрифт</th><td>${font}</td><th>Цвет</th><td style="background:${textColor}; color:${textColor === '#FFFFFF' ? '#000' : '#fff'};">${textColor}</td></tr>
            <tr><th>Размер ФИО</th><td>${nameFontSize}</td><th>Размер дат</th><td>${datesFontSize}</td></tr>
            <tr><th>Размер эпитафии</th><td>${epitaphFontSize}</td><th>Сдвиг ФИО</th><td>X: ${textOffsetX}, Y: ${textOffsetY}</td></tr>
            <tr><th>Сдвиг эпитафии</th><td>X: ${epitaphOffsetX}, Y: ${epitaphOffsetY}</td><th>Фото</th><td>${hasPhoto}</td></tr>
            <tr><th>Форма фото</th><td>${photoShape}</td><th>Масштаб фото</th><td>${photoScale}</td></tr>
            <tr><th>Размер фото</th><td>${photoWidthMm}×${photoHeightMm} мм</td><th>Сдвиг фото</th><td>X: ${photoOffsetX}, Y: ${photoOffsetY}</td></tr>
        </table>

        <h2>🎨 ГРАВИРОВКИ (${engravingList.length} шт.)</h2>
        <div class="highlight">
            ${engravingList.length > 0 ? engravingList.join('<br>') : '— Гравировки не выбраны —'}
        </div>
        
        <h2>🪑 ДЕТАЛИ МЕБЕЛИ</h2>
        <table>
            <thead>
                <tr><th>Тип</th><th>Позиция X</th><th>Позиция Z</th><th>Масштаб</th></tr>
            </thead>
            <tbody>
                ${data.furniture && data.furniture.length > 0 ? 
                    data.furniture.map(f => `
                        <tr>
                            <td>${f.type}</td>
                            <td>${f.x.toFixed(2)}</td>
                            <td>${f.z.toFixed(2)}</td>
                            <td>${f.scale || 1.0}</td>
                        </tr>
                    `).join('') : 
                    '<tr><td colspan="4" style="text-align:center;color:#999;">Нет мебели</td></tr>'
                }
            </tbody>
        </table>

        <h2>🏺 ДЕТАЛИ ВАЗ</h2>
        <table>
            <thead>
                <tr><th>Тип</th><th>Позиция X</th><th>Позиция Z</th><th>Масштаб</th><th>Материал</th></tr>
            </thead>
            <tbody>
                ${data.vases && data.vases.length > 0 ? 
                    data.vases.map(v => `
                        <tr>
                            <td>${v.type}</td>
                            <td>${v.x.toFixed(2)}</td>
                            <td>${v.z.toFixed(2)}</td>
                            <td>${v.scale || 1.0}</td>
                            <td>${v.material || 'marble'}</td>
                        </tr>
                    `).join('') : 
                    '<tr><td colspan="5" style="text-align:center;color:#999;">Нет ваз</td></tr>'
                }
            </tbody>
        </table>
        
        <h2>🚧 ОГРАДКА</h2>
        <table>
            <tr><th>Статус</th><td>${fenceEnabled ? '<span class="badge badge-on">Включена</span>' : '<span class="badge badge-off">Отключена</span>'}</td></tr>
            <tr><th>Размер</th><td>${fenceW}×${fenceL} м</td><th>Тип</th><td>${fenceType}</td></tr>
            <tr><th>Материал</th><td>${fenceMat}</td><th>Высота</th><td>${fenceH} м</td></tr>
            <tr><th>Вход</th><td>${gateSide}</td><th>Ширина входа</th><td>${gateW} м</td></tr>
            <tr><th>Смещение</th><td colspan="3">X: ${fenceOffX}, Z: ${fenceOffZ}</td></tr>
        </table>

        <h2>🪑 ДЕКОР И МЕБЕЛЬ</h2>
        <table>
            <tr><th>Столы</th><td>${tableCount} шт.</td><th>Скамейки</th><td>${benchCount} шт.</td></tr>
            <tr><th>Наборы</th><td>${picnicCount} шт.</td><th>Масштаб мебели</th><td>${furnitureScale}</td></tr>
            <tr><th>Масштаб ваз</th><td>${vaseScale}</td><th>Материал ваз</th><td>${vaseMat}</td></tr>
            <tr><th>Показывать мебель</th><td>${showFurniture ? '✅ Да' : '❌ Нет'}</td><th>Показывать вазы</th><td>${showVases ? '✅ Да' : '❌ Нет'}</td></tr>
        </table>

        <h2>💰 ДЕТАЛЬНАЯ СМЕТА</h2>
        <table>
            <thead><tr><th>Позиция</th><th>Описание / материал / размер / количество</th><th>Стоимость</th></tr></thead>
            <tbody>${breakdownRowsHtml || '<tr><td colspan="3">Детализация не передана</td></tr>'}</tbody>
        </table>
        ${missingPricesHtml}
        <h2>${hasMissingPrices ? 'ПРЕДВАРИТЕЛЬНЫЙ ИТОГ' : 'ИТОГО'}</h2>
        <div class="price-total">${formatMoney(total)} ₽</div>

        <p style="margin-top: 30px; color: #888; font-size: 12px;">
            *Срок изготовления: 7-14 рабочих дней. Предоплата 50%.<br>
            Giga-NT 3D Конструктор Памятников<br>
            Файл проекта (.json) приложен к письму.
        </p>
    </body>
    </html>
    `;
    
    // ============================================================
    // 5. ГЕНЕРИРУЕМ PDF
    // ============================================================
    let pdfBrowser = null;
    try {
        const puppeteer = require('puppeteer');
        pdfBrowser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
        const page = await pdfBrowser.newPage();
        await page.setContent(htmlContent);
        await page.pdf({ path: fullPdfPath, format: 'A4', margin: { top: '20px', bottom: '20px' } });
        await pdfBrowser.close();
        pdfBrowser = null;
        console.log(`✅ PDF смета создана: ${pdfFileName}`);
    } catch (error) {
        console.error('❌ Ошибка генерации PDF:', error);
        if (pdfBrowser) {
            try { await pdfBrowser.close(); } catch (closeError) {
                console.error('❌ Ошибка закрытия браузера PDF:', closeError);
            }
        }
        // JSON проекта уже записан: не сообщаем клиенту, будто заявка потеряна.
        return res.status(200).json({
            success: true,
            filesSaved: true,
            jsonSaved: true,
            pdfCreated: false,
            emailSent: false,
            projectName,
            fileName: `project_${projectName.replace(/\s+/g, '_')}_${timestamp}.json`,
            message: 'Заявка и JSON проекта сохранены, но PDF сформировать не удалось. Мы свяжемся с вами.'
        });
    }
    
    // ============================================================
    // 6. ОТПРАВКА ПИСЬМА
    // ============================================================
    try {
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: EMAIL_USER,
                pass: EMAIL_PASS
            }
        });
        
        const mailOptions = {
            from: EMAIL_USER,
            to: EMAIL_USER,
            subject: `🪦 ${projectName} - Смета на памятник + JSON проект`,
            text: `Уважаемый клиент!\n\nПроект: ${projectName}\nКлиент: ${clientName}\nСтелa: ${steleName} (${steleW}×${steleH} м, ${steleMat})\nШрифт: ${fontFamily}\nСтоимость: ${formatMoney(total)} ₽${hasMissingPrices ? ' (предварительный расчёт: есть позиции без цены)' : ''}\n\nВо вложении:\n1. Смета.pdf — полный отчёт по заказу.\n2. project.json — проект для открытия в 3D конструкторе.\n\nС уважением, Giga-NT.`,
            attachments: [
                {
                    filename: `Смета_${projectName.replace(/\s+/g, '_')}_${timestamp}.pdf`,
                    path: fullPdfPath
                },
                {
                    filename: `project_${projectName.replace(/\s+/g, '_')}_${timestamp}.json`,
                    path: fullJsonPath
                }
            ]
        };
        
        await transporter.sendMail(mailOptions);
        console.log('✅ Письмо с PDF и JSON отправлено!');
        
        // 7. УДАЛЯЕМ ВРЕМЕННЫЕ ФАЙЛЫ
        fs.unlinkSync(fullPdfPath);
        fs.unlinkSync(fullJsonPath);
        console.log('🧹 Временные файлы удалены.');
        
        res.json({ 
            success: true, 
            message: '✅ Смета и проект отправлены на почту (PDF + JSON)!',
            projectName: projectName,
            fileName: `project_${projectName.replace(/\s+/g, '_')}_${timestamp}.json`
        });
        
    } catch (error) {
        console.error('❌ Ошибка отправки email:', error);
        // PDF и JSON уже сохранены на сервере: заказ принят, но письмо не доставлено.
        res.json({
            success: true,
            emailSent: false,
            filesSaved: true,
            projectName,
            fileName: `project_${projectName.replace(/\s+/g, '_')}_${timestamp}.json`,
            message: 'Заказ и файлы сохранены на сервере, но письмо не отправлено. Мы проверим доставку и свяжемся с вами.'
        });
    }
});

// ============================================
// API: ПРОЕКТЫ
// ============================================

app.get('/api/projects', requireAdmin, (req, res) => {
    try {
        const projectsFile = path.join(__dirname, 'data', 'projects.json');
        
        if (fs.existsSync(projectsFile)) {
            const data = fs.readFileSync(projectsFile, 'utf8');
            const projects = JSON.parse(data);
            res.json(projects);
        } else {
            res.json([]);
        }
    } catch (error) {
        console.error('Ошибка загрузки проектов:', error);
        res.status(500).json({ error: 'Ошибка загрузки проектов' });
    }
});

app.post('/api/projects', requireAdmin, (req, res) => {
    try {
        const rawProject = req.body;
        // ⭐ Санитизируем проект перед сохранением
        const project = sanitizeObject(rawProject);
        project.serverSavedAt = new Date().toISOString();
        
        const projectsFile = path.join(__dirname, 'data', 'projects.json');
        const dataDir = path.join(__dirname, 'data');
        
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
        
        let projects = [];
        if (fs.existsSync(projectsFile)) {
            const data = fs.readFileSync(projectsFile, 'utf8');
            projects = JSON.parse(data);
        }
        
        const existingIndex = projects.findIndex(p => p.id === project.id);
        if (existingIndex >= 0) {
            projects[existingIndex] = project;
        } else {
            projects.push(project);
        }
        
        fs.writeFileSync(projectsFile, JSON.stringify(projects, null, 2), 'utf8');
        
        res.json({ 
            success: true, 
            message: 'Проект сохранён',
            id: project.id
        });
    } catch (error) {
        console.error('Ошибка сохранения проекта:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Ошибка сохранения проекта' 
        });
    }
});

app.delete('/api/projects/:id', requireAdmin, (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const projectsFile = path.join(__dirname, 'data', 'projects.json');
        
        if (!fs.existsSync(projectsFile)) {
            return res.status(404).json({ error: 'Проектов не найдено' });
        }
        
        const data = fs.readFileSync(projectsFile, 'utf8');
        let projects = JSON.parse(data);
        projects = projects.filter(p => p.id !== id);
        fs.writeFileSync(projectsFile, JSON.stringify(projects, null, 2), 'utf8');
        
        res.json({ 
            success: true, 
            message: 'Проект удалён' 
        });
    } catch (error) {
        console.error('Ошибка удаления проекта:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Ошибка удаления проекта' 
        });
    }
});

// ============================================
// ЗАПУСК
// ============================================

preCacheFiles();
console.log(`✅ Кэшировано ${fileCache.size} файлов`);



app.post('/api/check-license', (req, res) => {
    const { deviceId } = req.body;
	const whitelistPath = path.join(__dirname, 'storage', 'whitelist.json');
    let whitelist = [];

    if (fs.existsSync(whitelistPath)) {
        try {
            const data = fs.readFileSync(whitelistPath, 'utf8');
            whitelist = JSON.parse(data);
        } catch (e) {}
    }

    // ⭐ ПРОВЕРЯЕМ СТРОГО: если ID есть в списке — true, иначе — false
    const isValid = whitelist.includes(deviceId);
    
    res.json({ valid: isValid });
});


// ============================================================
// ФИКС: ЯВНАЯ РАЗДАЧА ВСЕХ ПАПОК
// ============================================================

// Если modules лежит в корне проекта:
app.use('/modules', express.static(path.join(__dirname, 'modules')));
// Если modules лежит в storage (запасной вариант):
app.use('/modules', express.static(path.join(__dirname, 'storage', 'modules')));

// Если fonts лежит в корне:
app.use('/fonts', express.static(path.join(__dirname, 'fonts')));
// Если fonts лежит в storage:
app.use('/fonts', express.static(path.join(__dirname, 'storage', 'fonts')));

// Если engravings лежит в корне:
app.use('/engravings', express.static(path.join(__dirname, 'engravings')));
// Если engravings лежит в storage:
app.use('/engravings', express.static(path.join(__dirname, 'storage', 'engravings')));

// ============================================================


Promise.all([initDB(), threeJsDownloadPromise])
    .then(() => {
        app.listen(PORT, '0.0.0.0', () => {
            console.log(`🚀 Сервер запущен на порту ${PORT}`);
            console.log(`📍 Главная: http://localhost:${PORT}/`);
            console.log(`🔐 Админка: http://localhost:${PORT}/admin`);
            console.log(`📡 API: http://localhost:${PORT}/api/prices`);
            console.log(`📦 Кэш памяти: ${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1)}MB`);
        });
    })
    .catch(error => {
        console.error('❌ Критическая ошибка запуска сервера:', error);
        if (db) db.close();
        process.exit(1);
    });