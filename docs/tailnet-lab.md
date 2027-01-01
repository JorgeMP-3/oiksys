# Open a lab on a phone through Tailscale

Use an empty [lab server](install.md#rehearse-without-public-dns-or-outgoing-mail), invented data and a phone
already on the same private Tailscale network as the computer running **Tailscale Serve**. Everyone allowed to
reach the inbox can use the invitations. Use a network and a machine you trust, close the inbox as soon as
you have the message and use a private browser window. Never enable Funnel.

The invitation asks for the face, the fingerprint or the PIN of the phone. **For a password and codes instead**, have
an authenticator app ready. On the phone, press **Copiar la clave** and paste it into the app's manual setup. Keep the key
private. The key that the phone keeps for the face belongs to the name of the machine, without the port, so the phone offers
those of every lab on that machine. Each lab opens only with its own, and refuses the others.
Ask the server operator to be available until the owner has signed in.

1. On the computer run `tailscale serve status`. Choose three free ports and replace the example name below
   with this machine's full Tailscale name. The local listeners also need free ports on `127.0.0.1`,
   even when Serve and Docker run on one computer. Keep the ports of other demos as they are.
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

   The computer that runs Serve may not resolve its own Tailscale name, depending on its DNS. A check from there then
   fails with `Could not resolve host` although the phone can open the addresses. Give `curl` the address of the
   machine, and it still verifies the certificate. Each line has to end in 200.

   ```sh
   name=school.music.ts.net
   for page in 8471/auth/metodos 8472/if/flow/company-login/ 8473/; do
     curl -sS -o /dev/null -w "$page %{http_code}\n" \
       --resolve "$name:${page%%/*}:$(tailscale ip -4)" "https://$name:$page"
   done
   ```

   On the phone open the inbox at `https://school.music.ts.net:8473/` and tap **Activar mi cuenta** in the
   owner's message. Sign-in uses port 8472. Follow [First account and invitations](install.md#first-account-and-invitations).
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
browser profile for another Authentik installation on this name. For [private production access](install.md#private-access-through-tailscale-serve) install without `--lab` and share the name only with trusted services.

## If a rehearsal is interrupted

- After **Continuar** there are 15 minutes to finish, in that same browser. Then the link no longer works. A stop and
  start empties the temporary inbox. Before the owner's first sign-in, the operator can send a new invitation with
  `sudo deploy/server/oiksys resend`. For an unfinished team or guest account, resend from **Administración**, in
  the page of that person, with **Enviarla otra vez**. Use only the newest email.
- Each address of a device can submit ten passwords in a 60-second window, across users and including successful
  attempts: twenty for a device with IPv4 and IPv6. All of them together can submit sixty. Further attempts must wait until the window ends.
  If a code is refused repeatedly, wait before trying a fresh one.
- **Run all maintenance from a checkout that supports this lab** (one containing
  `deploy/server/tailnet.yaml`). An older `oiksys update` can take the lab offline and publish ports 80
  and 443 on every IPv4 interface. If this happens, run `sudo deploy/server/oiksys start` from the compatible
  checkout and repeat `sudo python3 deploy/server/test/boundary.py` to verify the loopback bindings.

## Automated checks

On a fresh lab, install the repository's test dependencies and Playwright's WebKit for the test user.
The browser must be able to reach both HTTPS addresses through Serve. Run
`sudo node deploy/server/test/accounts.mjs --shared-browser` on the lab server with the first invitation unused.
The test reads the private inbox directly. It uses the iPhone 13 profile and takes several people through one browser:
two invitations at once, a sign-in and a recovery in the browser of somebody else, stopping at every page. After each
one it checks in PostgreSQL whose password, device and sessions changed. It also works in a local lab with both `.test` names pointing to the server.
Run `python3 deploy/server/test/bindings.py` to check the published ports with Docker Compose alone.
Run `sudo sh deploy/server/test/headers.sh` to check header and cookie handling in a separate offline container.
