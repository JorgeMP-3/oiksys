"""Private host mapping and trust as seen by Node in an isolated test namespace."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import os
from pathlib import Path
import ssl
import subprocess
import tempfile
import threading


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


with tempfile.TemporaryDirectory() as work:
    pem = Path(work) / "root.crt"
    fd = os.memfd_create("ephemeral")
    try:
        key = "/proc/self/fd/" + str(fd)
        subprocess.run(["openssl", "req", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1",
                        "-subj", "/CN=plane.example.test", "-addext", "subjectAltName=DNS:plane.example.test",
                        "-keyout", key, "-out", pem], pass_fds=(fd,), stderr=subprocess.DEVNULL, check=True)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(pem, key)
    finally:
        os.close(fd)
    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        server.socket = context.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        for host, trusted, status in [("plane", True, 204), ("portal", True, 0), ("plane", False, 0)]:
            address = f"https://{host}.example.test:{server.server_port}/"
            subprocess.run(["node", "-e", """
              fetch(process.argv[1], {redirect: "error", signal: AbortSignal.timeout(3000)})
                .then(r => r.status, () => 0).then(status => process.exit(status === +process.argv[2] ? 0 : 1))
            """, address, str(status)], env={"PATH": os.environ["PATH"], **({"NODE_EXTRA_CA_CERTS": str(pem)} if trusted else {})}, check=True)
        server.shutdown()
        print("Private HTTPS OK. Wrong name and unknown CA refused.")
