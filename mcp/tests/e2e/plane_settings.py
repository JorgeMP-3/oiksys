"""Disposable Plane settings for local HTTP acceptance only."""
import os
REDIS_SSL=False
REDIS_URL=os.environ.get('REDIS_URL','redis://mcp-m1-redis:6379/0')
from plane.settings.test import *
CELERY_TASK_ALWAYS_EAGER=True
CELERY_TASK_EAGER_PROPAGATES=False
DEBUG=False
MCP_PUBLIC_BASE_URL=os.environ.get('MCP_PUBLIC_BASE_URL','http://localhost:38088')
MCP_SERVICE_SECRET_SHA256=''
import hashlib
MCP_SERVICE_SECRET_SHA256=hashlib.sha256(b'synthetic-mcp-service-secret-32-characters').hexdigest()
CSRF_TRUSTED_ORIGINS=[os.environ.get('MCP_PLANE_PUBLIC_URL','http://localhost:38087')]

APP_BASE_URL=os.environ.get('MCP_PLANE_PUBLIC_URL','http://localhost:38087')
WEB_URL=APP_BASE_URL
