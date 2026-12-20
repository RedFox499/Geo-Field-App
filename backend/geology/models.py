from django.contrib.gis.db import models
import uuid
from django.utils import timezone
from django.db.models import F, Q
# Create your models here.

class LithologyCatalog(models.Model):

    class PatternType(models.TextChoices):
        DOTS = 'dots'
        DASHES = 'dashes'
        BRICKS = 'bricks'
        CROSSES = 'crosses'
        SOLID = 'solid'
       
    code = models.CharField(max_length=50, primary_key=True)
    name_ru = models.CharField(max_length=50)
    name_en = models.CharField(max_length=50)
    name_kk = models.CharField(max_length=50)
    color_hex = models.CharField(max_length=7)
    pattern_type = models.CharField(
        max_length=50,
        choices=PatternType, 
        default=PatternType.SOLID
    )

    class Meta:
        db_table = 'lithology_catalog'

    def __str__(self):
        return self.name_en

class Borehole(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4
    )
    name = models.CharField(max_length=50)
    description = models.TextField(blank=True)
    location = models.PointField(srid=4326, spatial_index=True)
    total_depth = models.FloatField(default=0.0)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    def __str__(self):
        return self.name
    

class StratigraphyLayer(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default = uuid.uuid4
    )
    borehole = models.ForeignKey( 
        to=Borehole,
        on_delete=models.CASCADE, 
        related_name='layers'
    )
    lithology = models.ForeignKey(
        to=LithologyCatalog,
        on_delete=models.PROTECT,
        db_column='lithology_code'
    )
    depth_from = models.FloatField()
    depth_to = models.FloatField()
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(depth_from__gte=0) & Q(depth_to__gt=F("depth_from")), name="check_depth_error"
            )
        ]

    def __str__(self):
        return self.borehole.name
    

    