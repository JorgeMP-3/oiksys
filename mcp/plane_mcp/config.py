import logging
import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import AliasChoices, model_validator, Field, PrivateAttr
from cryptography.fernet import Fernet


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix='PLANE_MCP_', hide_input_in_errors=True)
    public_base_url: str = 'http://localhost:8000'
    plane_base_url: str = 'http://api:8000'
    plane_public_url: str = 'http://localhost:3000'
    storage_base_url: str = 'http://plane-minio:9000'
    clickup_token_file: str = '/run/secrets/plane-mcp/clickup-token'
    clickup_audiovisual_mapping_file: str = ''
    clickup_state_dir: str = '/state/clickup-import'
    database_url: str = 'sqlite:////state/mcp.sqlite3'
    encryption_key: str = Field(default='', repr=False)
    encryption_key_file: str = ''
    service_secret: str = Field(default='', repr=False)
    service_secret_file: str = ''
    connect_enabled: bool = False
    page_drafts: bool = False
    connect_outbox_enabled: bool = False
    connect_receipt_signing_key_file: str = ''
    connect_receipt_kid: str = ''
    connect_workspace: str = ''
    plane_credential_client_enabled: bool = False
    plane_credential_url: str = ''  # Private https origin of Plane's credential service.
    plane_credential_ca_file: str = ''
    plane_credential_token_file: str = ''
    consent_areas_v2_enabled: bool = False
    connect_bff_keys_file: str = ''
    # With it, the portal can show the connections of each person and end them (oiksys.agent-connections.v1).
    connections_token_file: str = ''
    connections_token: str = Field(default='', repr=False)
    oiksys_bff_url: str = ''
    oiksys_bff_token_file: str = ''
    oiksys_bff_token: str = Field(default='', repr=False)
    oiksys_crm_token_file: str = ''
    _oiksys_crm_token: str = PrivateAttr(default='')
    # The providers of the CRM service and the rule of each one (crm_providers.py). Empty by default: no CRM tool.
    oiksys_crm_providers: str = ''
    # Some variables keep a Spanish name: installations set them. The setting has the English one.
    # Rate limits, high on purpose: fixed windows in ratebucket. To go back, set the variable to 60 (60 and 120 in
    # OAuth) and restart. Audit and permission checks do not depend on them.
    limit_plane_min: int = Field(default=6000, ge=1, validation_alias='PLANE_MCP_LIMITE_PLANE_MIN')  # each person's Plane token, and the cap for each workflow
    limit_nexo_min: int = Field(default=6000, ge=1, validation_alias='PLANE_MCP_LIMITE_NEXO_MIN')  # each connection, portal reads on /nexo/
    limit_issues_min: int = Field(default=6000, ge=1, validation_alias='PLANE_MCP_LIMITE_ISSUES_MIN')  # each connection, Issues
    limit_oauth_register_h: int = Field(default=2000, ge=1, validation_alias='PLANE_MCP_LIMITE_OAUTH_REGISTRO_H')  # each IP, public registration without authentication
    limit_oauth_authorize_h: int = Field(default=5000, ge=1, validation_alias='PLANE_MCP_LIMITE_OAUTH_AUTORIZAR_H')  # each IP, public authorization without authentication
    analysis_heavy_timeout_s: float = Field(default=10, gt=0, le=25, allow_inf_nan=False,
                                            validation_alias='PLANE_MCP_ANALYSIS_PESADA_TIMEOUT_S')
    analysis_heavy_concurrency: int = Field(default=1, ge=1, le=4, validation_alias='PLANE_MCP_ANALYSIS_PESADA_CONCURRENCIA')
    oauth_access_token_ttl_seconds: int = 3600
    oauth_refresh_token_ttl_days: int = 90
    oauth_cimd_enabled: bool = True
    nexo_client_secret: str = Field(default='', repr=False)
    nexo_client_secret_file: str = ''
    nexo_loopback_redirect_uri: str = ''
    issues_client_secret: str = Field(default='', repr=False)
    issues_client_secret_file: str = ''
    # The name before is read for one version. If both are set, the new one counts.
    nexo_format_approvals_enabled: bool = Field(default=False, validation_alias=AliasChoices(
        'OIKSYS_FORMAT_APPROVALS_ENABLED', 'NEXO_FORMAT_APPROVALS_ENABLED'))
    # The tools served by Anuncios. Whoever administers the installation provides the token, which is read on
    # each call; the list is empty by default, so no ad tool is available.
    anuncios_service_url: str = Field(default='', validation_alias='ANUNCIOS_SERVICE_URL')
    anuncios_service_token_file: str = Field(default='', validation_alias='ANUNCIOS_SERVICE_TOKEN_FILE')
    anuncios_tools: str = Field(default='', validation_alias='ANUNCIOS_TOOLS')
    capability_tools: str = Field(default='0', pattern='^[01]$', validation_alias='OIKSYS_MCP_CAPACIDADES')
    principal_mode: str = Field(default='plane', pattern='^(plane|shadow|person)$', validation_alias='OIKSYS_MCP_PRINCIPAL')
    # The connector as a subscriber of Eventos. When off, neither the route nor the tool exist. To go back, set the
    # variable to 0 and restart. Whoever administers the installation provides the secret (one or two whsec_), read on
    # each delivery.
    delegated_plane_enabled: bool = False  # No delegated entry point until the assertion contract is implemented.
    delegation_pilot_person_id: str = ''
    delegation_service_token_file: str = ''
    delegation_public_keys_file: str = ''
    delegation_bff_url: str = ''
    delegation_bff_ca_file: str = ''
    delegation_bff_client_cert_file: str = ''
    delegation_bff_client_key_file: str = ''
    whatsapp_agent_token_file: str = '/run/secrets/plane-mcp/whatsapp-agent-token'
    # OikSys agents v2 (oiksys.agents.v2 §5): each Hermes agent is its own principal. Off by default:
    # with the flag off the agent-bridge credential is never accepted. Rollback: set it to false and restart.
    agents_v2_enabled: bool = False
    agent_bridge_token_file: str = '/run/secrets/plane-mcp/agent-bridge-token'
    agent_public_keys_file: str = '/run/secrets/plane-mcp/agent-bridge-keys.json'
    agents_service_token_file: str = Field(default='/run/secrets/plane-mcp/agentes-service-token',
                                           validation_alias='PLANE_MCP_AGENTES_SERVICE_TOKEN_FILE')
    agent_plane_token_file: str = '/run/secrets/plane-mcp/agent-plane-bot-token'
    agent_plane_user_id: str = ''
    project_status_file: str = '/state/project-status.json'
    events_enabled: bool = Field(default=False, validation_alias='PLANE_MCP_EVENTOS_ENABLED')
    events_secrets_file: str = Field(default='', validation_alias='PLANE_MCP_EVENTOS_SECRETOS_FILE')
    events_origins: str = Field(default='', validation_alias='PLANE_MCP_EVENTOS_ORIGENES')  # IPs Eventos calls from, separated by commas

    @model_validator(mode='after')
    def secrets_from_files(self):
        if self.encryption_key_file:
            self.encryption_key = Path(self.encryption_key_file).read_text().strip()
        if self.service_secret_file:
            self.service_secret = Path(self.service_secret_file).read_text().strip()
        if self.oiksys_bff_token_file:
            self.oiksys_bff_token = Path(self.oiksys_bff_token_file).read_text().strip()
        if self.connections_token_file:
            self.connections_token = Path(self.connections_token_file).read_text().strip()
        if self.connections_token_file or self.connections_token:
            if len(self.connections_token) < 32 or self.connections_token in (self.oiksys_bff_token, self.service_secret):
                raise ValueError('The credential of the connections needs at least 32 characters and serves for nothing else')
        if self.oiksys_crm_token_file:
            self._oiksys_crm_token = Path(self.oiksys_crm_token_file).read_text().strip()
        if self.nexo_client_secret_file:
            self.nexo_client_secret = Path(self.nexo_client_secret_file).read_text().strip()
        if self.issues_client_secret_file:
            self.issues_client_secret = Path(self.issues_client_secret_file).read_text().strip()
        if self.issues_client_secret_file or self.issues_client_secret:
            if len(self.issues_client_secret) < 32:
                raise ValueError('Issues requires a client secret of at least 32 characters')
        if self.nexo_client_secret_file or self.nexo_client_secret:
            if len(self.nexo_client_secret) < 32:
                raise ValueError('Nexo requires a client secret of at least 32 characters')
        if self.nexo_loopback_redirect_uri:
            from urllib.parse import urlsplit
            parts = urlsplit(self.nexo_loopback_redirect_uri)
            parts.port
            if (parts.scheme != 'http' or parts.hostname not in ('127.0.0.1', '::1')
                    or parts.path != '/auth/callback' or parts.query or parts.fragment
                    or '#' in self.nexo_loopback_redirect_uri or parts.username or parts.password):
                raise ValueError('Nexo test callback must be an exact loopback /auth/callback URL')
        if self.connect_enabled and (not self.connect_bff_keys_file or not self.oiksys_bff_url or not self.oiksys_bff_token):
            raise ValueError('Connect requires BFF keys and service credentials')
        if self.plane_credential_url:
            from urllib.parse import urlsplit
            parts = urlsplit(self.plane_credential_url)
            if (parts.scheme != 'https' or not parts.hostname or parts.username or parts.password
                    or parts.query or parts.fragment or parts.path not in ('', '/')):
                raise ValueError('Plane credential URL must be an https origin without credentials, query or path')
        if self.connect_outbox_enabled:
            import re
            if (not self.connect_enabled or not self.consent_areas_v2_enabled or not self.plane_credential_client_enabled
                    or not self.plane_credential_url or not self.plane_credential_ca_file or not self.plane_credential_token_file
                    or not self.connect_receipt_signing_key_file
                    or not re.fullmatch(r'[A-Za-z0-9._-]{1,64}', self.connect_receipt_kid)
                    or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', self.connect_workspace)):
                raise ValueError('Connect outbox requires the v2 consent guard and pinned service credentials')
        if self.delegated_plane_enabled:
            raise ValueError('Direct Plane access for agents has been retired')
        Fernet(self.encryption_key.encode())  # Fail closed, without a fallback key.
        if len(self.service_secret) < 32:
            raise ValueError('A MCP service secret of at least 32 characters is required')
        for value in (self.public_base_url, self.plane_base_url, self.plane_public_url, self.storage_base_url):
            from urllib.parse import urlsplit
            parts = urlsplit(value)
            if parts.scheme not in ('http', 'https') or not parts.hostname or parts.query or parts.fragment or parts.username:
                raise ValueError('Base URLs must be absolute URLs without credentials, query or fragment')
        if self.oiksys_bff_url:
            from urllib.parse import urlsplit
            parts = urlsplit(self.oiksys_bff_url)
            if (parts.scheme not in ('http', 'https') or not parts.hostname or parts.username
                    or parts.password or parts.query or parts.fragment or parts.path not in ('', '/')):
                raise ValueError('BFF URL must be an origin without credentials, query or path')
        from plane_mcp.anuncios import parse_tools
        tools = parse_tools(self.anuncios_tools)  # an unknown name stops the start: it is never ignored
        if self.anuncios_service_url:
            from urllib.parse import urlsplit
            parts = urlsplit(self.anuncios_service_url)
            if (parts.scheme not in ('http', 'https') or not parts.hostname or parts.username
                    or parts.password or parts.query or parts.fragment or parts.path not in ('', '/')):
                raise ValueError('Anuncios URL must be an origin without credentials, query or path')
        if tools and not (self.anuncios_service_url and self.anuncios_service_token_file):
            raise ValueError('ANUNCIOS_TOOLS requires ANUNCIOS_SERVICE_URL and ANUNCIOS_SERVICE_TOKEN_FILE')
        # An invalid list stops the start: it is never read in part.
        if self.crm_providers and not (self.oiksys_bff_url and self._oiksys_crm_token):
            raise ValueError('PLANE_MCP_OIKSYS_CRM_PROVIDERS requires PLANE_MCP_OIKSYS_BFF_URL and PLANE_MCP_OIKSYS_CRM_TOKEN_FILE')
        if self.agents_v2_enabled and not self.oiksys_bff_url:
            raise ValueError('OikSys agents require the internal listener URL (OIKSYS_BFF_URL)')
        if self.events_enabled:
            import ipaddress
            if not self.events_secrets_file or not self.oiksys_bff_url or not self.oiksys_bff_token:
                raise ValueError('Eventos requires its secrets file and the BFF permission service')
            try:
                origins = self.events_origin_set
            except ValueError:
                raise ValueError('Eventos origins must be IP addresses') from None
            if not origins or any(ipaddress.ip_address(ip).is_unspecified for ip in origins):
                raise ValueError('Eventos requires at least one source IP')
        return self

    @property
    def events_origin_set(self):
        import ipaddress
        return frozenset(str(ipaddress.ip_address(v.strip())) for v in self.events_origins.split(',') if v.strip())

    @property
    def anuncios_tool_set(self):
        from plane_mcp.anuncios import parse_tools
        return parse_tools(self.anuncios_tools)

    @property
    def crm_providers(self):
        from plane_mcp.crm_providers import parse
        return parse(self.oiksys_crm_providers)

    @property
    def oiksys_crm_token(self):
        return self._oiksys_crm_token

    @property
    def jwt_secret(self):
        return self.encryption_key


@lru_cache
def get_settings():
    if 'NEXO_FORMAT_APPROVALS_ENABLED' in os.environ:
        logging.getLogger(__name__).warning('NEXO_FORMAT_APPROVALS_ENABLED is now called OIKSYS_FORMAT_APPROVALS_ENABLED: '
                                            'this version is the last one that reads the old name')
    settings = Settings()
    if settings.oiksys_crm_token and not settings.crm_providers:
        logging.getLogger(__name__).warning('The CRM tools are off: PLANE_MCP_OIKSYS_CRM_TOKEN_FILE is set, but '
                                            'PLANE_MCP_OIKSYS_CRM_PROVIDERS names no provider')
    return settings


def encrypt(value: str) -> str:
    return Fernet(get_settings().encryption_key.encode()).encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    return Fernet(get_settings().encryption_key.encode()).decrypt(value.encode()).decode()
