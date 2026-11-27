from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("surveys", "0009_survey_pages"),
    ]

    operations = [
        migrations.AddField(
            model_name="survey",
            name="archived_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
