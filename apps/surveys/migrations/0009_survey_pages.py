from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("surveys", "0008_survey_app_survey_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="survey",
            name="pages",
            field=models.JSONField(default=list),
        ),
    ]
