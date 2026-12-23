# Geo-Field-App

Offline-first мобильное приложение и GeoDjango/PostGIS-бэкенд для полевого геологического картирования и описания буровых скважин. Позволяет работать без интернета с локальной картой и SQLite, синхронизировать данные на сервер и обмениваться ведомостями в формате `.xlsx`.

## Возможности

**Мобильное приложение**
- Работа полностью оффлайн на локальной БД `@op-engineering/op-sqlite` (скважины, стратиграфические слои, справочник пород, очередь синхронизации `sync_queue`).
- Карта на базе MapLibre с поддержкой оффлайн-подложки `.mbtiles`, GPS-позиционированием и отображением точек выработок.
- Карточка скважины (`BoreholeDetailScreen`): паспорт точки, редактор интервалов глубин (`depth_from` — `depth_to`) с валидацией.
- 2D-визуализация стратиграфической колонки на React Native Skia с заливкой и паттернами штриховки пород.
- Локализация интерфейса и справочника пород: русский (`ru`), английский (`en`), казахский (`kk`).
- JWT-авторизация и отправка накопленных изменений на сервер (перевод записей `pending` → `synced`).

**Бэкенд и Excel-пайплайн**
- Хранение геоданных в PostgreSQL 16 + PostGIS 3.4 (`PointField`, `SRID 4326`, UUID в качестве первичных ключей).
- Модели `LithologyCatalog` (названия `ru`/`en`/`kk`, `color_hex`, `pattern_type`), `Borehole` и `StratigraphyLayer`.
- Пакетная атомарная синхронизация с разрешением конфликтов по стратегии **Last Write Wins (LWW)** по UTC `updated_at`.
- Экспорт и импорт `.xlsx` на чистом `openpyxl` (без `pandas` и без сохранения временных файлов на диск).
- Кнопки экспорта (`RU` / `EN` / `KK`) и страница импорта `.xlsx` с таблицей ошибок прямо в Django Admin (`/admin/geology/borehole/`).

## Стек

| Слой | Технологии |
| :--- | :--- |
| Mobile | React Native (Expo Development Build), TypeScript, `@op-engineering/op-sqlite`, MapLibre, React Native Skia |
| Backend | Python, Django, GeoDjango, Django REST Framework, SimpleJWT |
| Database | PostgreSQL 16 + PostGIS 3.4 (Docker Compose, порт `5433`) |
| Excel | `openpyxl` (потоковое чтение `read_only=True, data_only=True`, сборка в `io.BytesIO`) |
| Локализация | `ru`, `en`, `kk` (UI + справочник `LithologyCatalog`) |

## Структура проекта

```text
Geo-Field-App/
├── backend/              # GeoDjango, DRF, SimpleJWT, Docker Compose, PostGIS
│   └── geology/          # Модели, админка (с шаблонами Excel), API и сервис excel_service
├── mobile/               # React Native (Expo Dev Build), SQLite, MapLibre, Skia, i18n
└── README.md
```

## Быстрый старт

### 1. Клонирование

```bash
git clone [https://github.com/RedFox499/Geo-Field-App.git](https://github.com/RedFox499/Geo-Field-App.git)
cd Geo-Field-App
```

### 2. Бэкенд (Docker + PostGIS)

1. Настройте переменные окружения (`.env`) в папке бэкенда: параметры подключения к БД, `SECRET_KEY`, `DEBUG` и `ALLOWED_HOSTS` (укажите хосты без `http://` и без порта — например `localhost,127.0.0.1` и локальный IP машины для доступа с телефона).
2. Поднимите контейнеры и примените миграции:

```bash
docker compose up -d --build
docker compose exec <backend_service> python manage.py migrate
docker compose exec <backend_service> python manage.py createsuperuser
```

После запуска:
- Django Admin: `http://localhost:8000/admin/geology/borehole/`
- База PostGIS проброшена на порт `5433` (чтобы не конфликтовать с локальным PostgreSQL).

> `SessionAuthentication` в DRF подключается только при `DEBUG=True` для локального тестирования через Browsable API; мобильный клиент работает строго через JWT.

### 3. Мобильное приложение

Проект использует нативные модули (`op-sqlite`, `MapLibre`, `Skia`), поэтому требуется **Expo Development Build** (не Expo Go).

```bash
cd mobile
npm install
```

1. Укажите адрес бэкенда в конфигурации API (`api.ts` / локальные переменные окружения — не коммитьте локальный LAN IP в репозиторий).
2. Подготовьте и подключите файл оффлайн-тайлов `.mbtiles` для нужного участка.
3. Соберите и запустите dev-build под устройство/эмулятор (`npx expo run:android`).

При тестировании с физического телефона в той же сети удобно раздать мобильную точку доступа с телефона на ПК — это исключает блокировку трафика на корпоративных и учебных Wi-Fi сетях.

## API эндпоинты

Все API-запросы (кроме получения токена) требуют заголовок `Authorization: Bearer <access_token>`.

| Метод | Путь | Назначение |
| :--- | :--- | :--- |
| `POST` | `/api/v1/token/` | Получение пары JWT-токенов (`username`, `password`) |
| `POST` | `/api/v1/sync/push/` | Пакетная синхронизация скважин и слоёв из мобильного `sync_queue` (`transaction.atomic`, LWW) |
| `GET` | `/api/v1/excel/export/?lang=en` | Выгрузка `.xlsx` ведомости; `lang`: `en` (по умолчанию), `ru`, `kk` |
| `POST` | `/api/v1/excel/import/` | Импорт `.xlsx` (`multipart/form-data`, поле `file`, лимит 10 МБ) |

Дополнительно доступны экспорт (`RU` / `EN` / `KK`) и загрузка `.xlsx` прямо из списка скважин в Django Admin.

## Формат Excel и правила импорта

Файл `.xlsx` содержит 3 листа с общими константами заголовков для экспорта и импорта:

- **`Boreholes`**: `id`, `name`, `description`, `latitude`, `longitude`, `total_depth`, `updated_at`
- **`Lithology`** *(справочный, при импорте не перезаписывается)*: `code`, `name_en`, `name_kk`, `name_ru`, `color_hex`, `pattern_type`
- **`Layers`**: `id`, `borehole_id`, `borehole_name`, `depth_from`, `depth_to`, `lithology_code`, `lithology_name`, `description`, `updated_at`

**Правила импорта (две фазы):**
1. **Валидация (без записи в БД):**
   - Чтение строго по именам заголовков (порядок колонок может отличаться).
   - Проверка существования обязательных листов (`Boreholes`, `Layers`), обязательных колонок, дубликатов колонок и `id` внутри файла.
   - Координаты: `latitude` в `[-90, 90]`, `longitude` в `[-180, 180]`; сохраняются как `Point(longitude, latitude, srid=4326)`.
   - Интервалы: `depth_from >= 0`, `depth_to > depth_from`, отсутствие пересечений слоёв внутри одной скважины (учитываются как строки файла, так и существующие записи в БД).
   - `lithology_code` проверяется по `LithologyCatalog`; `borehole_id` в `Layers` должен существовать в этом же файле или в БД.
   - Поля `total_depth`, `borehole_name`, `lithology_name` при импорте игнорируются.
   - При наличии ошибок возвращается `400` с полным списком `{sheet, row, field, message}` (нумерация строк соответствует Excel, начиная со 2-й).
2. **Атомарная запись (`transaction.atomic`):**
   - Пустой `id` генерирует новый `UUIDv4`.
   - **Last Write Wins:** существующая запись пропускается (`skipped`), если `updated_at` из файла не новее значения в БД (допуск 5 мс на округление float-дат Excel). Пустой `updated_at` перезаписывает запись текущим UTC-временем.
   - После сохранения слоёв `total_depth` затронутых скважин автоматически пересчитывается по `Max("depth_to")`.
   - Успешный ответ (`200`) возвращает статистику `created` / `updated` / `skipped` для скважин и слоёв.

## Принцип синхронизации (Offline-first)

1. На устройстве все создаваемые сущности сразу получают `UUIDv4` и UTC-метку `updated_at`.
2. Операции пишутся локально в SQLite и фиксируются в таблице `sync_queue` со статусом `pending`.
3. При наличии сети клиент отправляет пакет на `/api/v1/sync/push/`, сервер применяет изменения в транзакции по LWW, после чего клиент переводит записи в `synced`.

## Статус MVP

- [x] Мобильный каркас, `op-sqlite`, `sync_queue`, оффлайн-карта `.mbtiles` и GPS
- [x] Карточка скважины, редактор интервалов и 2D-колонка на Skia
- [x] Docker + PostGIS, модели GeoDjango, локализация справочника (`ru` / `en` / `kk`)
- [x] Django Admin, SimpleJWT, DRF API и пакетная синхронизация `/api/v1/sync/push/`
- [x] Авторизация и связка мобильного `sync_queue` с Django API
- [x] Экспорт и импорт `.xlsx` на `openpyxl` + кнопки в Django Admin
- [ ] Подготовка демо-участка, финального `.mbtiles` и сквозной прогон для презентации
