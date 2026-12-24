"""Release compose must declare the optional Issues filename without a raw secret."""
from pathlib import Path
import unittest

class IssuesComposeTest(unittest.TestCase):
    def test_issues_secret_uses_the_existing_read_only_directory(self):
        path = Path(__file__).resolve().parents[1] / 'deploy' / 'compose.yaml'
        compose = path.read_text()
        self.assertRegex(compose, r'(?m)^      PLANE_MCP_ISSUES_CLIENT_SECRET_FILE: '
                                  r'\$\{PLANE_MCP_ISSUES_CLIENT_SECRET_FILE:-\}$')
        self.assertNotRegex(compose, r'(?m)^\s+PLANE_MCP_ISSUES_CLIENT_SECRET:')
        self.assertIn('- /etc/oiksys/plane-mcp:/run/secrets/plane-mcp:ro', compose)
