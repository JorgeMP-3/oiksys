"""Date formatting at the tool boundary; native values stay intact for undo."""
import re
from datetime import datetime, timezone

CALENDAR_DATES = {'start_date', 'target_date', 'end_date'}
TIMESTAMPS = {'timestamp', 'datetime', 'time', 'date', 'from', 'to', 'start', 'end', 'date_joined', 'last_sync', 'last_seen'}


def output_dates(value, field=None):
    if field == 'upload_data':
        return value  # signed multipart fields must round-trip byte for byte
    if isinstance(value, dict):
        return {key: output_dates(child, key) for key, child in value.items()}
    if isinstance(value, list):
        return [output_dates(child, field) for child in value]
    if isinstance(field, str) and (field == 'id' or field.endswith('_id') or field == 'cursor' or field.endswith('_cursor')):
        return value
    temporal = field in CALENDAR_DATES | TIMESTAMPS or isinstance(field, str) and field.endswith(('_at', '_time', '_till', '_until', '_on'))
    if temporal and isinstance(value, str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?', value):
        try:
            parsed = datetime.fromisoformat(value)
        except ValueError:
            return value
        if field in CALENDAR_DATES:
            return parsed.date().isoformat()
        # Plane stores timestamps in UTC; SQLite drops that zone on local logs.
        parsed = parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed
        return parsed.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')
    return value
