// Загрузчик для тестов: сопоставляет «голый» импорт 'three' с локальной копией
// библиотеки (src/lib/three), как это делает importmap в index.html.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register('./three-resolve.mjs', pathToFileURL(new URL('.', import.meta.url).pathname + '/'));
