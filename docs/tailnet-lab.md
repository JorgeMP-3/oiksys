# Open a lab on a phone through Tailscale

Use an empty [lab server](install.md#rehearse-without-public-dns-or-outgoing-mail), invented data and a phone
already on the same private Tailscale network as the computer running **Tailscale Serve**. Everyone allowed to
reach the inbox can use the invitations. Use a network and a machine you trust, close the inbox as soon as
you have the message and use a private browser window. Never enable Funnel.

1. On the computer run `tailscale serve status`. Choose three free ports and replace the example name below
   with this machine's full Tailscale name. Keep the ports of other demos as they are.
2. On the lab server, use Compose with `!override` support (tested with 2.40.3). Run the following from the
   repository root. Confirm the owner's address. The two ports must be different and between 1024 and 65535.

   ```sh
   sudo deploy/server/oiksys install school.music.ts.net:8471 school.music.ts.net:8472 \
     "Escuela de Música La Clave" owner@school.test deploy/server/test/workshop.svg \
     --owner-name "Olga Ejemplo" --lab
   sudo python3 deploy/server/test/boundary.py
   sudo docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' oiksys-mailbox-1
   ```

3. The installer checks the portal and sign-in on the server's loopback interface over HTTP. Tailscale supplies
   HTTPS. If the computer and server are separate, forward the two ports and Mailpit to the computer's loopback
   interface. Replace `INBOX_IP` with the last command's result and keep the tunnel open.

   ```sh
   ssh -N -L 127.0.0.1:8471:127.0.0.1:8471 -L 127.0.0.1:8472:127.0.0.1:8472 \
     -L 127.0.0.1:8473:INBOX_IP:8025 user@lab-server
   ```

   On one machine the first two ports are ready. Forward only the inbox, for example with the last
   `-L` option and an SSH connection to localhost. The inbox address can change when Docker recreates it.

4. On the computer run the following and check all three HTTPS addresses from the private network.

   ```sh
   sudo tailscale serve --bg --https=8471 http://127.0.0.1:8471
   sudo tailscale serve --bg --https=8472 http://127.0.0.1:8472
   sudo tailscale serve --bg --https=8473 http://127.0.0.1:8473
   tailscale serve status
   ```

   On the phone open the inbox at `https://school.music.ts.net:8473/` and tap **Activar mi cuenta** in the
   owner's message. Sign-in uses port 8472. Follow [First account and invitations](install.md#first-account-and-invitations).
   On a single phone use **Copy Secret** under the QR code to set up the code in an authenticator app.
   The portal opens at `https://school.music.ts.net:8471/`. Use **Salir** and sign in again.

5. **To connect agents,** open [their door](install.md#the-door-for-agents) at another free port of the same name, and
   serve it like the others. `--agents school.music.ts.net:8474` in the installation does the same.

   ```sh
   sudo deploy/server/oiksys open-agents school.music.ts.net:8474
   sudo python3 deploy/server/test/boundary.py
   sudo tailscale serve --bg --https=8474 http://127.0.0.1:8474
   ```

   On a computer of the same private network, connect Claude Code or Codex to `https://school.music.ts.net:8474/mcp`.
   They run there and not on the phone. The phone shows the connection and ends it.

6. Remove the inbox first. After the rehearsal remove just the other two addresses, close the tunnel and run
   `sudo deploy/server/oiksys stop` on the server.

   ```sh
   sudo tailscale serve --https=8473 off
   sudo tailscale serve --https=8472 off
   sudo tailscale serve --https=8471 off
   ```

The lab sends no Strict-Transport-Security header because that setting affects every port on the machine.
Its portal cookies have distinct names, but all HTTPS services on the host can receive them. Use a separate
browser profile for another Authentik installation on this name. Sign-in attempts through Serve share a
source address and a password attempt limit. This mode is only for rehearsals.
