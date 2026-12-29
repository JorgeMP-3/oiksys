"""Time fields in the change log, including historical records."""
from plane_mcp.presentation import output_dates


def test_date_formatting_preserves_text_and_opaque_values_without_mutating_the_input():
    stamp = '2026-10-14T13:00:00+02:00'
    original = {'name': stamp, 'description': stamp, 'id': stamp, 'next_cursor': stamp,
                'events': [{'created_at': stamp, 'start_date': '2026-10-01T00:00:01+02:00'}]}
    projected = output_dates(original)
    assert all(projected[key] == stamp for key in ('name', 'description', 'id', 'next_cursor'))
    assert projected['events'] == [{'created_at': '2026-10-14T11:00:00Z', 'start_date': '2026-10-01'}]
    assert original['events'][0]['created_at'] == stamp


def test_native_snooze_and_external_update_timestamps_use_utc():
    value = {'snoozed_till': '2026-10-14T13:00:00+02:00', 'updated_time': '2026-10-14T13:00:00+02:00'}
    assert output_dates(value) == {key: '2026-10-14T11:00:00Z' for key in value}


def test_signed_upload_values_are_opaque_to_the_date_formatter():
    value = {'upload_data': {'fields': {'date': '2026-10-14T13:00:00+02:00'}, 'url': 'https://storage.synthetic/'}}
    assert output_dates(value) == value
