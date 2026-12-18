
from django.contrib.gis import admin
from .models import *

@admin.register(LithologyCatalog)
class LithologyCatalogAdmin(admin.ModelAdmin):
    list_display = ("code", "name_ru", "name_en", "name_kk", "color_hex", "pattern_type")
    search_fields = ("name_en", "code", "pattern_type")

@admin.register(Borehole)
class BoreholeAdmin(admin.GISModelAdmin):
    list_display = ("id", "name", "description", "location", "total_depth", "created_at", "updated_at")
    search_fields = ("id", "name", "description")

@admin.register(StratigraphyLayer)
class StratigraphyLayerAdmin(admin.ModelAdmin):
    list_display = ("id", "borehole", "lithology", "depth_from", "depth_to", "description", "created_at", "updated_at")
    search_fields = ("borehole__name", "lithology__code", "lithology__name_en")
    list_filter = ("borehole", "lithology")