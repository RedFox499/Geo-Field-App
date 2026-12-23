from .models import StratigraphyLayer, LithologyCatalog, Borehole
from rest_framework import serializers
from django.contrib.gis.geos import Point

class LithologyCatalogSerializer(serializers.ModelSerializer):
    class Meta:
        model = LithologyCatalog
        fields = ['code', 'name_en', 'name_ru', 
                  'name_kk', 'color_hex', 'pattern_type']

class StratigraphyLayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = StratigraphyLayer
        fields = ['id', 'borehole', 'lithology', 'depth_from',
                  'depth_to', 'description', 'created_at', 'updated_at']

    def validate(self, attrs):
        depth_from = attrs.get('depth_from')
        depth_to = attrs.get('depth_to')

        if depth_from is None or depth_to is None or depth_from < 0 or depth_to <= depth_from:
            raise serializers.ValidationError("Wrong depth value")
        return attrs

class BoreholeSerializer(serializers.ModelSerializer):
    latitude = serializers.FloatField(write_only=True)
    longitude = serializers.FloatField(write_only=True)
    class Meta:
        model = Borehole
        fields = ['id', 'name', 'description', 'location', 
                  'total_depth', 'created_at', 'updated_at', 'longitude', 'latitude']
        read_only_fields = ['location']

    def validate(self, attrs):

        lat = attrs.pop('latitude', None)
        lon = attrs.pop('longitude', None)

        if lat is not None and lon is not None:
            attrs['location'] = Point(lon, lat, srid=4326)

        return attrs

class ExcelImportSerializer(serializers.Serializer):
    file = serializers.FileField()