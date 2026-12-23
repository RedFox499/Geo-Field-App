from collections import defaultdict
from django.contrib.gis.geos import Point
from django.db import transaction
from django.db.models import Max
from datetime import date, datetime, timezone
from openpyxl import Workbook, load_workbook
from openpyxl.utils import get_column_letter
from openpyxl.utils.exceptions import InvalidFileException
import io
from geology.models import StratigraphyLayer, Borehole, LithologyCatalog
import math
import uuid
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile

from geology.models import Borehole, LithologyCatalog, StratigraphyLayer


SUPPORTED_LANGS = ("ru", "kk", "en")
BOREHOLES_COLUMNS = ('id', 'name', 'description', 'latitude', 'longitude',
                'total_depth', 'updated_at')
LITHOLOGY_COLUMNS = ('code', 'name_en', 'name_kk', 'name_ru', 'color_hex', 'pattern_type')
LAYERS_COLUMNS = ('id', 'borehole_id', 'borehole_name', 'depth_from', 'depth_to', 
            'lithology_code', 'lithology_name', 'description', 'updated_at')
BOREHOLES_SHEET = 'Boreholes'
LITHOLOGY_SHEET = 'Lithology'
LAYERS_SHEET = 'Layers'

REQUIRED_BOREHOLE_COLUMNS = ("name", "latitude", "longitude")
OPTIONAL_BOREHOLE_COLUMNS = ("id", "description", "updated_at")

REQUIRED_LAYER_COLUMNS = ("borehole_id", "depth_from", "depth_to", "lithology_code")
OPTIONAL_LAYER_COLUMNS = ("id", "description", "updated_at")

MAX_EXCEL_FILE_SIZE = 10 * 1024 * 1024  # 10 МБ
LWW_ROUNDTRIP_TOLERANCE_SEC = 0.005

def autofit_columns(ws, padding=3):
    for col in ws.columns:
        max_length = 0
        col_letter = get_column_letter(col[0].column)
        
        for cell in col:
            if cell.value is not None:
                lines = str(cell.value).split("\n")
                longest_line = max(len(line) for line in lines)
                if longest_line > max_length:
                    max_length = longest_line
                    
        ws.column_dimensions[col_letter].width = min(max(max_length + padding, 10), 60)

def build_excel_report(lang: str) -> io.BytesIO:
    # СОБРАТЬ ДАННЫЕ СО ВСЕХ МЕСТ
    boreholes = Borehole.objects.order_by("name", "id")
    lithologies = LithologyCatalog.objects.order_by("code")
    layers = (
        StratigraphyLayer.objects
        .select_related("borehole", "lithology")
        .order_by("borehole__name", "borehole_id", "depth_from", "id")
    )

    # INIT EXCEL FILE AND FIRST SHEET
    wb = Workbook()

    ws = wb.active
    ws.title = BOREHOLES_SHEET
    ws2 = wb.create_sheet(LITHOLOGY_SHEET)
    ws3 = wb.create_sheet(LAYERS_SHEET)
    
    ws.append(BOREHOLES_COLUMNS)
    ws2.append(LITHOLOGY_COLUMNS)
    ws3.append(LAYERS_COLUMNS)

    for borehole in boreholes:
        lon = borehole.location.x
        lat = borehole.location.y
        date = borehole.updated_at.astimezone(timezone.utc).replace(tzinfo=None)
        collected_data = [str(borehole.id), borehole.name, borehole.description, lat, lon, borehole.total_depth, date]
        ws.append(collected_data)

    for item in lithologies:
        collected_data = [item.code, item.name_en, item.name_kk, item.name_ru, item.color_hex, item.pattern_type]
        ws2.append(collected_data)

    for layer in layers:
        date = layer.updated_at.astimezone(timezone.utc).replace(tzinfo=None)
        lithology_name = getattr(layer.lithology, f'name_{lang}')
        collected_data = [str(layer.id), str(layer.borehole.id), layer.borehole.name, layer.depth_from, layer.depth_to, layer.lithology.code, lithology_name, layer.description, date]
        ws3.append(collected_data)

    autofit_columns(ws)
    autofit_columns(ws2)
    autofit_columns(ws3)

    buffer = io.BytesIO()

    wb.save(buffer)

    buffer.seek(0)

    return buffer

class ExcelImportError(Exception):
    def __init__(self, errors: list[dict]):
        self.errors = errors
        super().__init__("Ошибка валидации Excel-файла")


def _err(sheet, row, field, message) -> dict:
    return {"sheet": sheet, "row": row, "field": field, "message": message}


def _is_blank(value) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def _clean_str(value) -> str:
    return "" if value is None else str(value).strip()


def _parse_uuid(value):
    if value is None or isinstance(value, bool):
        return None, "Некорректный UUID"
    raw = str(value).strip()
    if not raw:
        return None, "Пустой UUID"
    try:
        return uuid.UUID(raw), None
    except ValueError:
        return None, f"Некорректный UUID: '{raw}'"


def _parse_float(value):
    if value is None or isinstance(value, bool):
        return None, "Ожидается число"
    if isinstance(value, (int, float)):
        num = float(value)
    else:
        raw = str(value).strip().replace(",", ".")
        if not raw:
            return None, "Ожидается число"
        try:
            num = float(raw)
        except ValueError:
            return None, f"Некорректное число: '{value}'"
    if not math.isfinite(num):
        return None, "Число должно быть конечным (не NaN/Infinity)"
    return num, None


def _parse_utc_datetime(value):
    if _is_blank(value):
        return None, None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, date):
        dt = datetime(value.year, value.month, value.day)
    elif isinstance(value, str):
        raw = value.strip()
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            return None, f"Некорректная дата (ожидается ISO/UTC): '{value}'"
    else:
        return None, f"Некорректный тип даты: '{value}'"

    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc), None
    return dt.astimezone(timezone.utc), None


def _is_lww_skip(existing_dt, incoming_dt) -> bool:
    if incoming_dt is None or existing_dt is None:
        return False
    existing_utc = existing_dt.astimezone(timezone.utc)
    incoming_utc = incoming_dt.astimezone(timezone.utc)
    return (incoming_utc - existing_utc).total_seconds() <= LWW_ROUNDTRIP_TOLERANCE_SEC


def _read_sheet_rows(ws, sheet_name: str, required_cols, optional_cols):
    rows_iter = ws.iter_rows(values_only=True)
    raw_headers = next(rows_iter, None)
    if not raw_headers:
        return [], [_err(sheet_name, 1, "headers", "Пустой лист — нет строки заголовков")]

    headers = [str(h).strip().lower() if h is not None else None for h in raw_headers]
    required_norm = {c.lower() for c in required_cols}
    checked_norm = required_norm | {c.lower() for c in optional_cols}

    errors = []
    missing = required_norm - set(headers)
    if missing:
        errors.append(
            _err(sheet_name, 1, "headers", f"Нет обязательных колонок: {', '.join(sorted(missing))}")
        )

    duplicates = {h for h in headers if h in checked_norm and headers.count(h) > 1}
    if duplicates:
        errors.append(
            _err(sheet_name, 1, "headers", f"Дубли колонок: {', '.join(sorted(duplicates))}")
        )

    if errors:
        return [], errors

    rows = []
    for excel_row_num, row in enumerate(rows_iter, start=2):
        if all(_is_blank(v) for v in row):
            continue
        rows.append((excel_row_num, dict(zip(headers, row))))
    return rows, []


def import_excel_report(uploaded_file) -> dict:
    if hasattr(uploaded_file, "seek"):
        uploaded_file.seek(0)

    try:
        wb = load_workbook(uploaded_file, read_only=True, data_only=True)
    except (InvalidFileException, BadZipFile, ParseError, KeyError):
        raise ExcelImportError([_err(None, None, "file", "Некорректный или повреждённый .xlsx файл")])

    try:
        missing_sheets = {BOREHOLES_SHEET, LAYERS_SHEET} - set(wb.sheetnames)
        if missing_sheets:
            raise ExcelImportError([
                _err(None, None, "sheets", f"Нет обязательных листов: {', '.join(sorted(missing_sheets))}")
            ])

        bh_rows, bh_hdr_errors = _read_sheet_rows(
            wb[BOREHOLES_SHEET], BOREHOLES_SHEET, REQUIRED_BOREHOLE_COLUMNS, OPTIONAL_BOREHOLE_COLUMNS
        )
        lr_rows, lr_hdr_errors = _read_sheet_rows(
            wb[LAYERS_SHEET], LAYERS_SHEET, REQUIRED_LAYER_COLUMNS, OPTIONAL_LAYER_COLUMNS
        )
        header_errors = bh_hdr_errors + lr_hdr_errors
        if header_errors:
            raise ExcelImportError(header_errors)
    finally:
        wb.close()

    errors = []

    # --- Фаза 1: парсинг и валидация обоих листов ---
    parsed_boreholes = []
    seen_bh_ids = set()

    for row_num, data in bh_rows:
        row_ok = True

        raw_id = data.get("id")
        if _is_blank(raw_id):
            bh_id = uuid.uuid4()
        else:
            bh_id, id_err = _parse_uuid(raw_id)
            if id_err:
                errors.append(_err(BOREHOLES_SHEET, row_num, "id", id_err))
                row_ok = False
            elif bh_id in seen_bh_ids:
                errors.append(_err(BOREHOLES_SHEET, row_num, "id", f"Дубликат id в файле: {bh_id}"))
                row_ok = False

        if bh_id is not None:
            seen_bh_ids.add(bh_id)

        name = _clean_str(data.get("name"))
        if not name:
            errors.append(_err(BOREHOLES_SHEET, row_num, "name", "Название скважины обязательно"))
            row_ok = False

        description = _clean_str(data.get("description"))

        lat, lat_err = _parse_float(data.get("latitude"))
        if lat_err:
            errors.append(_err(BOREHOLES_SHEET, row_num, "latitude", lat_err))
            row_ok = False
        elif not (-90 <= lat <= 90):
            errors.append(_err(BOREHOLES_SHEET, row_num, "latitude", "Широта должна быть в диапазоне [-90, 90]"))
            row_ok = False

        lon, lon_err = _parse_float(data.get("longitude"))
        if lon_err:
            errors.append(_err(BOREHOLES_SHEET, row_num, "longitude", lon_err))
            row_ok = False
        elif not (-180 <= lon <= 180):
            errors.append(_err(BOREHOLES_SHEET, row_num, "longitude", "Долгота должна быть в диапазоне [-180, 180]"))
            row_ok = False

        updated_at, dt_err = _parse_utc_datetime(data.get("updated_at"))
        if dt_err:
            errors.append(_err(BOREHOLES_SHEET, row_num, "updated_at", dt_err))
            row_ok = False

        if row_ok:
            parsed_boreholes.append({
                "row": row_num,
                "id": bh_id,
                "name": name,
                "description": description,
                "latitude": lat,
                "longitude": lon,
                "updated_at": updated_at,
            })

    valid_lith_codes = set(LithologyCatalog.objects.values_list("code", flat=True))
    parsed_layers = []
    seen_layer_ids = set()

    for row_num, data in lr_rows:
        row_ok = True

        raw_id = data.get("id")
        if _is_blank(raw_id):
            layer_id = uuid.uuid4()
        else:
            layer_id, id_err = _parse_uuid(raw_id)
            if id_err:
                errors.append(_err(LAYERS_SHEET, row_num, "id", id_err))
                row_ok = False
            elif layer_id in seen_layer_ids:
                errors.append(_err(LAYERS_SHEET, row_num, "id", f"Дубликат id слоя в файле: {layer_id}"))
                row_ok = False
            else:
                seen_layer_ids.add(layer_id)

        raw_bh_id = data.get("borehole_id")
        if _is_blank(raw_bh_id):
            bh_id = None
            errors.append(_err(LAYERS_SHEET, row_num, "borehole_id", "Обязательное поле borehole_id не заполнено"))
            row_ok = False
        else:
            bh_id, bh_id_err = _parse_uuid(raw_bh_id)
            if bh_id_err:
                errors.append(_err(LAYERS_SHEET, row_num, "borehole_id", bh_id_err))
                row_ok = False

        depth_from, df_err = _parse_float(data.get("depth_from"))
        if df_err:
            errors.append(_err(LAYERS_SHEET, row_num, "depth_from", df_err))
            row_ok = False
        elif depth_from < 0:
            errors.append(_err(LAYERS_SHEET, row_num, "depth_from", "Глубина начала должна быть >= 0"))
            row_ok = False

        depth_to, dto_err = _parse_float(data.get("depth_to"))
        if dto_err:
            errors.append(_err(LAYERS_SHEET, row_num, "depth_to", dto_err))
            row_ok = False

        if df_err is None and dto_err is None and depth_to <= depth_from:
            errors.append(_err(LAYERS_SHEET, row_num, "depth_to", "depth_to должна быть строго больше depth_from"))
            row_ok = False

        lith_code = _clean_str(data.get("lithology_code"))
        if not lith_code:
            errors.append(_err(LAYERS_SHEET, row_num, "lithology_code", "Код породы обязателен"))
            row_ok = False
        elif lith_code not in valid_lith_codes:
            errors.append(_err(
                LAYERS_SHEET, row_num, "lithology_code",
                f"Код породы '{lith_code}' не найден в LithologyCatalog"
            ))
            row_ok = False

        description = _clean_str(data.get("description"))

        updated_at, dt_err = _parse_utc_datetime(data.get("updated_at"))
        if dt_err:
            errors.append(_err(LAYERS_SHEET, row_num, "updated_at", dt_err))
            row_ok = False

        if row_ok:
            parsed_layers.append({
                "row": row_num,
                "id": layer_id,
                "borehole_id": bh_id,
                "depth_from": depth_from,
                "depth_to": depth_to,
                "lithology_code": lith_code,
                "description": description,
                "updated_at": updated_at,
            })

    # Проверка существования родительских скважин и классификация LWW
    all_bh_ids = {b["id"] for b in parsed_boreholes} | {l["borehole_id"] for l in parsed_layers}
    existing_boreholes = Borehole.objects.in_bulk(all_bh_ids)
    existing_layers = StratigraphyLayer.objects.in_bulk([l["id"] for l in parsed_layers])

    layer_ops = []
    for item in parsed_layers:
        if item["borehole_id"] not in seen_bh_ids and item["borehole_id"] not in existing_boreholes:
            errors.append(_err(
                LAYERS_SHEET, item["row"], "borehole_id",
                f"Скважина {item['borehole_id']} не найдена ни в файле, ни в БД"
            ))
            continue

        existing = existing_layers.get(item["id"])
        if existing is None:
            action = "create"
        elif _is_lww_skip(existing.updated_at, item["updated_at"]):
            action = "skip"
        else:
            action = "update"
        layer_ops.append({**item, "action": action})

    bh_ops = []
    for item in parsed_boreholes:
        existing = existing_boreholes.get(item["id"])
        if existing is None:
            action = "create"
        elif _is_lww_skip(existing.updated_at, item["updated_at"]):
            action = "skip"
        else:
            action = "update"
        bh_ops.append({**item, "action": action})

    # Проверка пересечения интервалов по итоговому состоянию каждой затронутой скважины
    touched_bh_ids = set()
    updating_layer_ids = set()
    for item in layer_ops:
        if item["action"] in ("create", "update"):
            touched_bh_ids.add(item["borehole_id"])
            if item["action"] == "update":
                updating_layer_ids.add(item["id"])
                touched_bh_ids.add(existing_layers[item["id"]].borehole_id)

    if touched_bh_ids:
        intervals_by_bh = defaultdict(list)
        db_layers = (
            StratigraphyLayer.objects
            .filter(borehole_id__in=touched_bh_ids)
            .exclude(id__in=updating_layer_ids)
            .values("borehole_id", "depth_from", "depth_to")
        )
        for db_l in db_layers:
            intervals_by_bh[db_l["borehole_id"]].append({
                "row": None,
                "depth_from": float(db_l["depth_from"]),
                "depth_to": float(db_l["depth_to"]),
            })

        for item in layer_ops:
            if item["action"] in ("create", "update"):
                intervals_by_bh[item["borehole_id"]].append({
                    "row": item["row"],
                    "depth_from": item["depth_from"],
                    "depth_to": item["depth_to"],
                })

        for intervals in intervals_by_bh.values():
            intervals.sort(key=lambda x: (x["depth_from"], x["depth_to"]))
            prev = intervals[0]
            for curr in intervals[1:]:
                if curr["depth_from"] < prev["depth_to"]:
                    if curr["row"] is not None or prev["row"] is not None:
                        if curr["row"] is not None and prev["row"] is not None:
                            err_row = curr["row"]
                            msg = (
                                f"Интервал {curr['depth_from']}–{curr['depth_to']} м пересекается "
                                f"со строкой {prev['row']} ({prev['depth_from']}–{prev['depth_to']} м)"
                            )
                        elif curr["row"] is not None:
                            err_row = curr["row"]
                            msg = (
                                f"Интервал {curr['depth_from']}–{curr['depth_to']} м пересекается "
                                f"со слоем в БД ({prev['depth_from']}–{prev['depth_to']} м)"
                            )
                        else:
                            err_row = prev["row"]
                            msg = (
                                f"Интервал {prev['depth_from']}–{prev['depth_to']} м пересекается "
                                f"со слоем в БД ({curr['depth_from']}–{curr['depth_to']} м)"
                            )
                        errors.append(_err(LAYERS_SHEET, err_row, "depth_from/depth_to", msg))
                if curr["depth_to"] > prev["depth_to"]:
                    prev = curr

    if errors:
        raise ExcelImportError(errors)

    # --- Фаза 2: атомарная запись в PostGIS ---
    now = datetime.now(timezone.utc)

    stats = {
        "boreholes": {"created": 0, "updated": 0, "skipped": 0},
        "layers": {"created": 0, "updated": 0, "skipped": 0},
    }

    with transaction.atomic():
        for item in bh_ops:
            action = item["action"]
            if action == "skip":
                stats["boreholes"]["skipped"] += 1
                continue

            point = Point(item["longitude"], item["latitude"], srid=4326)
            if action == "create":
                Borehole.objects.create(
                    id=item["id"],
                    name=item["name"],
                    description=item["description"],
                    location=point,
                    total_depth=0,
                )
                if item["updated_at"] is not None:
                    Borehole.objects.filter(pk=item["id"]).update(updated_at=item["updated_at"])
                stats["boreholes"]["created"] += 1
            else:
                Borehole.objects.filter(pk=item["id"]).update(
                    name=item["name"],
                    description=item["description"],
                    location=point,
                    updated_at=item["updated_at"] or now,
                )
                stats["boreholes"]["updated"] += 1

        for item in layer_ops:
            action = item["action"]
            if action == "skip":
                stats["layers"]["skipped"] += 1
                continue

            if action == "create":
                StratigraphyLayer.objects.create(
                    id=item["id"],
                    borehole_id=item["borehole_id"],
                    depth_from=item["depth_from"],
                    depth_to=item["depth_to"],
                    lithology_id=item["lithology_code"],
                    description=item["description"],
                )
                if item["updated_at"] is not None:
                    StratigraphyLayer.objects.filter(pk=item["id"]).update(updated_at=item["updated_at"])
                stats["layers"]["created"] += 1
            else:
                StratigraphyLayer.objects.filter(pk=item["id"]).update(
                    borehole_id=item["borehole_id"],
                    depth_from=item["depth_from"],
                    depth_to=item["depth_to"],
                    lithology_id=item["lithology_code"],
                    description=item["description"],
                    updated_at=item["updated_at"] or now,
                )
                stats["layers"]["updated"] += 1

        if touched_bh_ids:
            depths_map = dict(
                StratigraphyLayer.objects
                .filter(borehole_id__in=touched_bh_ids)
                .order_by()
                .values_list("borehole_id")
                .annotate(max_depth=Max("depth_to"))
            )
            for bh_id in touched_bh_ids:
                Borehole.objects.filter(pk=bh_id).update(total_depth=depths_map.get(bh_id) or 0)

    return stats