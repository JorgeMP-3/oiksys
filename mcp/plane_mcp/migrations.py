"""Small, reversible SQLite schema additions for the durable service state."""


def principal_columns(engine):
    """Keep legacy rows and tokens unchanged while adding the OikSys person."""
    with engine.connect() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')
        for table in ('agentconnection', 'oauthtoken', 'agentaction'):
            columns = {row[1] for row in connection.exec_driver_sql(f'PRAGMA table_info({table})')}
            if columns and 'person_id' not in columns:
                connection.exec_driver_sql(f'ALTER TABLE {table} ADD COLUMN person_id TEXT')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(agentconnection)')}
        if columns and 'plane_generation' not in columns:
            connection.exec_driver_sql('ALTER TABLE agentconnection ADD COLUMN plane_generation TEXT')
        connection.commit()


def action_projects_column(engine):
    with engine.connect() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(agentaction)')}
        if columns and 'projects' not in columns:
            connection.exec_driver_sql('ALTER TABLE agentaction ADD COLUMN projects TEXT')
        connection.commit()


def action_error_column(engine, *, reverse=False):
    """Add nullable action.error without rewriting actions or OAuth state.

    BEGIN IMMEDIATE serializes concurrent startup attempts before inspecting the
    schema. Rollback is explicit, after stopping the new image; old images can
    also keep the unused nullable column.
    """
    with engine.connect() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(agentaction)')}
        if reverse and 'error' in columns:
            connection.exec_driver_sql('ALTER TABLE agentaction DROP COLUMN error')
        elif not reverse and columns and 'error' not in columns:
            connection.exec_driver_sql('ALTER TABLE agentaction ADD COLUMN error TEXT')
        connection.commit()


def audit_confirmation_column(engine):
    with engine.connect() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(toolaudit)')}
        if columns and 'confirmation_mode' not in columns:
            connection.exec_driver_sql('ALTER TABLE toolaudit ADD COLUMN confirmation_mode TEXT')
        connection.commit()


def connection_elicitation_column(engine):
    with engine.connect() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(agentconnection)')}
        if columns and 'elicitation_declared' not in columns:
            connection.exec_driver_sql('ALTER TABLE agentconnection ADD COLUMN elicitation_declared BOOLEAN')
        connection.commit()


def connection_door_columns(engine):
    """What the portal shows and ends (oiksys.agent-connections.v1). A connection from before has no generation, so it
    is over and the person connects again."""
    with engine.connect() as connection:
        connection.exec_driver_sql('BEGIN IMMEDIATE')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(agentconnection)')}
        for name, kind in (('agents_generation', 'TEXT'), ('ended_by', 'TEXT'), ('expires_at', 'INTEGER'),
                           ('verified', 'BOOLEAN'), ('goes_to', 'TEXT')):
            if columns and name not in columns:
                connection.exec_driver_sql(f'ALTER TABLE agentconnection ADD COLUMN {name} {kind}')
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(connectconsent)')}
        if columns and 'agents_generation' not in columns:
            connection.exec_driver_sql('ALTER TABLE connectconsent ADD COLUMN agents_generation TEXT')
        # A window from an earlier test build has no proof for recovery. Keep
        # strict rotation until the next successful exchange replaces it.
        columns = {row[1] for row in connection.exec_driver_sql('PRAGMA table_info(renewalwindow)')}
        for name, kind in (('recoverable', 'BOOLEAN NOT NULL DEFAULT 0'), ('rotation_id', "TEXT NOT NULL DEFAULT ''"),
                           ('started', 'REAL NOT NULL DEFAULT 0')):
            if columns and name not in columns:
                connection.exec_driver_sql(f'ALTER TABLE renewalwindow ADD COLUMN {name} {kind}')
        connection.commit()


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Migrate the MCP action failure column; back up state first.')
    parser.add_argument('--reverse-action-error', action='store_true')
    args = parser.parse_args()
    from plane_mcp.db import _engine
    action_error_column(_engine, reverse=args.reverse_action_error)
