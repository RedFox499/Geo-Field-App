from rest_framework import viewsets, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import MultiPartParser, FormParser 
from django.http import FileResponse
from django.db import transaction
from .serializers import StratigraphyLayerSerializer, BoreholeSerializer, LithologyCatalogSerializer, ExcelImportSerializer
from .models import StratigraphyLayer, Borehole, LithologyCatalog
from.services.excel_service import build_excel_report, SUPPORTED_LANGS, import_excel_report
from .services.excel_service import (
    ExcelImportError,
    MAX_EXCEL_FILE_SIZE,
    import_excel_report,
)


class LithologyCatalogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = LithologyCatalog.objects.all()
    serializer_class = LithologyCatalogSerializer
    permission_classes = [IsAuthenticated]

class BoreholeViewSet(viewsets.ModelViewSet):
    queryset = Borehole.objects.all()
    serializer_class = BoreholeSerializer
    permission_classes = [IsAuthenticated]

class StratigraphyLayerViewSet(viewsets.ModelViewSet):
    queryset = StratigraphyLayer.objects.all()
    serializer_class = StratigraphyLayerSerializer
    permission_classes = [IsAuthenticated]

class SyncPushView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        boreholes = request.data.get('boreholes', [])
        layers = request.data.get('layers', [])
        deleted_layer_ids = request.data.get('deleted_layer_ids', [])
        deleted_borehole_ids = request.data.get('deleted_borehole_ids', [])

        if not isinstance(deleted_layer_ids, list):
            return Response({'error': 'deleted_layer_ids is not a list'}, status=400)
        if not isinstance(deleted_borehole_ids, list):
            return Response({'error': 'deleted_borehole_ids is not a list'}, status=400)
        if not isinstance(layers, list):
            return Response({'error': 'Layers is not a list'}, status=400)
        if not isinstance(boreholes, list):
            return Response({'error': 'Borehole is not a list'}, status=400)

        stats = {
            'boreholes_created': 0, 'boreholes_updated': 0, 'boreholes_skipped': 0,
            'boreholes_deleted': 0, 'layers_created': 0, 'layers_updated': 0,
            'layers_skipped': 0, 'layers_deleted': 0,
        }

        with transaction.atomic():
            for item in boreholes:
                obj_id = item.get('id')
                existing = Borehole.objects.filter(id=obj_id).first()

                if existing is None:
                    serializer = BoreholeSerializer(data=item)
                    serializer.is_valid(raise_exception=True)
                    serializer.save()
                    stats['boreholes_created'] += 1
                else:
                    serializer = BoreholeSerializer(existing, data=item)
                    serializer.is_valid(raise_exception=True)
                    incoming_updated_at = serializer.validated_data.get('updated_at')
                    if incoming_updated_at is None or incoming_updated_at >= existing.updated_at:
                        serializer.save()
                        stats['boreholes_updated'] += 1
                    else:
                        stats['boreholes_skipped'] += 1

            for item in layers:
                obj_id = item.get('id')
                existing = StratigraphyLayer.objects.filter(id=obj_id).first()

                if existing is None:
                    serializer = StratigraphyLayerSerializer(data=item)
                    serializer.is_valid(raise_exception=True)
                    serializer.save()
                    stats['layers_created'] += 1
                else:
                    serializer = StratigraphyLayerSerializer(existing, data=item)
                    serializer.is_valid(raise_exception=True)
                    incoming_updated_at = serializer.validated_data.get('updated_at')
                    if incoming_updated_at is None or incoming_updated_at >= existing.updated_at:
                        serializer.save()
                        stats['layers_updated'] += 1
                    else:
                        stats['layers_skipped'] += 1

            _, layer_del_details = StratigraphyLayer.objects.filter(id__in=deleted_layer_ids).delete()
            stats['layers_deleted'] += layer_del_details.get('geology.StratigraphyLayer', 0)

            _, bh_del_details = Borehole.objects.filter(id__in=deleted_borehole_ids).delete()
            stats['boreholes_deleted'] += bh_del_details.get('geology.Borehole', 0)
            stats['layers_deleted'] += bh_del_details.get('geology.StratigraphyLayer', 0)
        return Response(stats)

class ExportExcel(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
    
        lang = request.query_params.get('lang', 'en').lower()

        if lang not in SUPPORTED_LANGS:
            return Response(
                {"error": f"Неподдерживаемый язык '{lang}'. Доступны: {', '.join(SUPPORTED_LANGS)}"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        buffer = build_excel_report(lang)

        return FileResponse(
            buffer, as_attachment=True,
            filename="report.xlsx",
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )

class ImportExcel(GenericAPIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    serializer_class = ExcelImportSerializer

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uploaded_file = serializer.validated_data["file"]

        if not uploaded_file.name.lower().endswith(".xlsx"):
            return Response(
                {"errors": [{"sheet": None, "row": None, "field": "file", "message": "Ожидается файл .xlsx"}]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if uploaded_file.size == 0:
            return Response(
                {"errors": [{"sheet": None, "row": None, "field": "file", "message": "Файл пуст"}]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if uploaded_file.size > MAX_EXCEL_FILE_SIZE:
            return Response(
                {"errors": [{"sheet": None, "row": None, "field": "file", "message": "Файл превышает лимит 10 МБ"}]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            stats = import_excel_report(uploaded_file)
        except ExcelImportError as exc:
            return Response({"errors": exc.errors}, status=status.HTTP_400_BAD_REQUEST)

        return Response(stats, status=status.HTTP_200_OK)