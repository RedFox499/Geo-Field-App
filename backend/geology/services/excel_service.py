from openpyxl import Workbook
from openpyxl.utils import get_column_letter
import io
from datetime import timezone
from geology.models import StratigraphyLayer, Borehole, LithologyCatalog

SUPPORTED_LANGS = ("ru", "kk", "en")
BOREHOLES_COLUMNS = ('id', 'name', 'description', 'latitude', 'longitude',
                'total_depth', 'updated_at')
LITHOLOGY_COLUMNS = ('code', 'name_en', 'name_kk', 'name_ru', 'color_hex', 'pattern_type')
LAYERS_COLUMNS = ('id', 'borehole_id', 'borehole_name', 'depth_from', 'depth_to', 
            'lithology_code', 'lithology_name', 'description', 'updated_at')
BOREHOLES_SHEET = 'Boreholes'
LITHOLOGY_SHEET = 'Lithology'
LAYERS_SHEET = 'Layers'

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
