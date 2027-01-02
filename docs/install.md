# Install one company's OikSys

Use a dedicated **Linux x86-64** server with root access, Docker Engine, Compose v2 with `--wait`, BuildKit, Git, GNU tar, `sync -f` (coreutils) and Python 3.10 or later. Allow four processors, 4 GB of RAM and 10 GB of free space to start, plus room for data and backups. [With two, twenty people at once wait eleven seconds for a page](going-live.md#from-yes-to-the-first-person). Reserve that RAM even while the server is idle. If the host moves the sign-in processes to swap, the first person back waits for disk reads. On Ubuntu with Docker already installed, the extra packages are `docker-compose-v2 docker-buildx git python3`. Run the commands below from the repository root.

## Install

Choose [private access through Tailscale Serve](#private-access-through-tailscale-serve) or public access. For private access skip the public DNS and firewall changes in step 1 and use the private example below for the install command.

1. **Public access.** Point both DNS names directly at the server's public IPv4 address with **A records only**. Do not publish AAAA records for either name. Open TCP 80 and 443 over IPv4 for Caddy. The installation listens on IPv4 only so Docker preserves each source address for sign-in limits. Keep administrative access private. Use a trusted, self-contained SVG logo beginning with `<svg `. It becomes part of the portal HTML.
2. Get an authenticated SMTP relay with STARTTLS for invitations. It must accept the sender address you choose. This is separate from connecting personal mailboxes. Prepare a phone that asks for the face, the fingerprint or its PIN. If it cannot, install an app for time-based one-time passwords (TOTP) on it and check that the server and phone clocks are correct.
3. Check out the reviewed release. Only files committed in Git at `HEAD` go into the release. Anyone signed in, including guests, can download that exact tree. Keep site files, credentials, personal information and local changes outside it.

Use the full commit ID from the release you reviewed when prompted. On a private copy, use your own Git remote.

```sh
git clone https://github.com/JorgeMP-3/oiksys.git
cd oiksys
printf 'Reviewed commit ID? '
read -r revision
git switch --detach "$revision"
```

Replace the invented names, addresses and logo path below. The company name takes 1–60 characters, starting with a letter or digit. Letters with accents, digits, spaces, dots, commas, middle dots, hyphens, apostrophes, parentheses and an `&` between spaces are allowed, as in **Muebles Ñandú & Faro**. Type the owner's address a second time at the prompt. Read it from a trusted record. The installer stops before creating state or sending an invitation if the addresses differ. It then asks for the SMTP password without echo. It generates every other service credential locally.

```sh
sudo deploy/server/oiksys install portal.workshop.example id.workshop.example \
  "Blue Workshop" owner@workshop.example /root/logo.svg \
  --owner-name "Olga Ejemplo" \
  --smtp-host smtp.workshop.example --smtp-user invitations@workshop.example \
  --sender invitations@workshop.example --time-zone Atlantic/Canary \
  --client-noun alumno alumnos m
```

`--client-noun` is what the company calls its clients: the singular, the plural and the gender, `m` or `f`. A school with this one reads **Alumnos** in the menu and **Nuevo alumno** on the button. Without the option the portal says **clientes**. Write both forms in lower case, up to 40 characters each, and in quotes if one has several words, as in `--client-noun "persona usuaria" "personas usuarias" f`. The [contract](contracts/installation-vocabulary.md) says which texts follow it. The word, the name and the logo [can be changed later](#change-the-name-the-logo-or-the-word-for-clients).

`--time-zone` is where the company's day begins and ends. Inicio and its applications take today from there, wherever each person's phone is. Use the name of the zone in the [IANA database](https://www.iana.org/time-zones), such as `America/Mexico_City`. Without it the company gets `Europe/Madrid`. To change it later, edit `installation.timeZone` in `/var/lib/oiksys/site/site.json` and run `sudo deploy/server/oiksys stop` and then `start`. A name that does not exist stops the command, which says which one it is. If the server has no list to look for it in, the command asks for the package `tzdata`.

`--owner-name` is how the lists of people name the owner. Without it they say **Propietario**. Port 587 is the default. Use `--smtp-port` to change it. For public access Caddy obtains and renews certificates automatically. The portal and accounts each own a separate database on the private PostgreSQL server. The first start applies hundreds of Authentik migrations. The installer checks both addresses against the local proxy before reporting success. Open each address from outside the server too.

All persistent state lives under `/var/lib/oiksys`, accessible only to root. Keep it on a protected disk. The installation has its own network, accounts and data. The `site` subdirectory holds the branding, public addresses and `roles.json` with three initial roles, **Administrador**, **Equipo** and **Invitado**. Leave Plane, the password manager and personal mail disconnected. Adding an integration later requires its own setup and credentials. People can connect their own agents once you open [the door for agents](#the-door-for-agents), which stays closed until you ask for it.

## Private access through Tailscale Serve

**Check the server before installing, updating or restoring.** Run `sudo docker version --format '{{.Server.Version}}'` on the destination. Private access requires **Docker Engine 28.0.0 or later**. [Earlier engines](https://docs.docker.com/engine/network/port-publishing/#publishing-ports) can let other machines on the same network segment reach a port even when `docker port` shows `127.0.0.1`. The installer stops if the server version is older or cannot be verified.

Browsers send cookies across HTTPS ports on the same name. Share the machine name only with services you trust. Serve accepts only HTTPS on the OikSys ports. OikSys omits `Strict-Transport-Security` (HSTS) here so other ports on that name can still use HTTP. Tailscale supplies the certificate, whose public record includes the machine name. Leave Funnel off. Limit access in the private network to the intended people and ports. Start with the owner alone.

Use `tailscale serve status` and check for free local ports. Replace the example with the machine's full lower-case name and two different ports from 1024 to 65535. Keep TCP 80 and 443 closed. Use the same reviewed checkout, trusted SVG, owner confirmation and authenticated STARTTLS mail relay as above. Omit `--lab`, which would keep all mail in a test inbox.

```sh
sudo deploy/server/oiksys install school.music.ts.net:8471 school.music.ts.net:8472 \
  "Blue Workshop" owner@workshop.example /root/logo.svg \
  --owner-name "Olga Ejemplo" --smtp-host smtp.workshop.example \
  --smtp-user invitations@workshop.example --sender invitations@workshop.example
sudo docker port oiksys-proxy-1
```

Check for exactly `8083/tcp -> 127.0.0.1:8471` and `8084/tcp -> 127.0.0.1:8472`. The installer probes those HTTP listeners locally. If Serve runs outside, first [take the ports there](#when-serve-runs-outside-the-container). On the machine running Serve:

```sh
sudo tailscale serve --bg --https=8471 http://127.0.0.1:8471
sudo tailscale serve --bg --https=8472 http://127.0.0.1:8472
tailscale serve status
```

From an allowed device check `https://school.music.ts.net:8471/auth/metodos` and `https://school.music.ts.net:8472/if/flow/company-login/` with `curl -sS -D - -o /dev/null`. Both must return 200 without a `Strict-Transport-Security` header. Confirm that a device outside the group cannot connect.

**Each device has its own sign-in limit** of ten password submissions per minute, including successes, so the mistakes of one person keep nobody else out. It counts by address, so a device with an IPv4 and an IPv6 address has two counters and gets up to twenty. Serve writes the Tailscale address of the device in each request and removes any that the browser wrote. The proxy believes it only when the request comes from the server's side of the port and it is one Tailscale address. Without one, as with Funnel, those requests share a single limit. All the devices together have a ceiling of sixty per minute, because **a program that runs on the server itself could write any address**: it gets sixty attempts per minute instead of ten, and can still use up everybody's. **Six addresses also reach that ceiling, which is three devices with both**: for the rest of that minute nobody else signs in with a password, and open sessions go on. `sudo deploy/server/oiksys status` says so and for how long, and the event `company_login_limit` says which counter it was. The accounts service keeps that address in its events and sessions, as a public installation does. Signing in with the face types no password.

Keep [agents](#the-door-for-agents) closed at first. To open them later, use `sudo deploy/server/oiksys open-agents school.music.ts.net:8473` (or `--agents school.music.ts.net:8473` at install). Check for the extra `8085/tcp -> 127.0.0.1:8473`, restrict access and run `sudo tailscale serve --bg --https=8473 http://127.0.0.1:8473`. Remove that route with `sudo tailscale serve --https=8473 off` before `close-agents`. If Serve runs outside the container, [take the port away](#when-serve-runs-outside-the-container) after it.

The [recovery of a lost agent renewal](contracts/oiksys-mcp-connect-v1.md#a-renewal-whose-answer-was-lost)
uses the same device address check as sign-in. Keep the third port limited to the host and use Serve directly.
With a missing or invalid address, or a proxy from an earlier release, a repeated renewal ends the connection.
Programs running on the server itself are inside this trust boundary. Do not expose the connector container.

**For every maintenance command** use a checkout containing `deploy/server/tailnet.yaml`. Running `start` from the last checkout before private support removes the private listeners and takes the company offline. To bring it back, run `sudo deploy/server/oiksys start` from the compatible checkout. This took about a minute in testing.

The installer refuses a release without private support before switching or restoring it. Keep the same name and ports when restoring. Serve routes and network permissions live outside the backup. Repeat the binding and HTTPS checks after maintenance.

### When Serve runs outside the container

OikSys can live in a container of a server whose Tailscale is outside, for example one of Incus. The installer leaves the two ports on the loopback of the container, and a restricted Incus project refuses a `proxy` device. `deploy/server/forward` takes them out with units of systemd, on both sides. They come back after a restart of either. Here the container is `10.80.10.2` and the server is `10.80.10.1`.

**First, a network of its own for OikSys, with nobody else on it.** A neighbour that takes the address of OikSys reads the password that is typed in the sign-in, and one that takes the address of the server is taken for Serve. The container sees neither.

```sh
# On the server. Nothing comes in from its other networks: Incus would hand it over with the address of the server.
incus network create oiksys0 ipv4.address=10.80.10.1/24 ipv4.nat=true ipv6.address=none
incus network acl create only-the-server
incus network acl rule add only-the-server ingress action=allow source=10.80.10.1/32
incus network set oiksys0 security.acls=only-the-server security.acls.default.ingress.action=reject security.acls.default.egress.action=allow
```

A firewall of the server that already refuses what goes from one network to another does the work of the list. If other containers have to be on that network, **every one of them** needs the two filters of Incus, which keep it to its own address:

```sh
incus config device set NEIGHBOUR eth0 security.mac_filtering=true security.ipv4_filtering=true
```

If its card comes from a profile, set them there with `incus profile device set`. `incus config show -e NEIGHBOUR` has to show both. Then take the ports out:

```sh
# Inside the container, from the checkout. It needs socat.
sudo deploy/server/forward 10.80.10.2 127.0.0.1 8471 8472
# On the server, with a copy of the same file.
sudo bash forward 127.0.0.1 10.80.10.2 8471 8472
```

Inside, only one address may enter: the server. The order says which one. It is the way out of the container, as Incus makes it. If the server has another, say so with `--from 10.80.10.129` before the addresses. The program that carries the port looks at who calls, so a firewall that is changed, emptied or missing opens nothing. On the server the ports stay on its loopback, where Serve finds them. To open the door for agents later, repeat both orders with `8473` alone: the others stay as they were.

**Take a port away** on both sides when nothing of OikSys is behind it any more: `8473` after [closing the door for agents](#the-door-for-agents), and all of them before OikSys leaves that container. Otherwise whoever comes to have that port, or that address, receives what Serve sends.

```sh
sudo bash forward --remove 8473                 # on the server
sudo deploy/server/forward --remove 8473        # inside the container
```

**Look at a restored copy** at the same addresses, for example from another container of that network. Whoever is working at that moment would go on in the copy without noticing: it knows their session, and what they write is lost when you go back. So close the way in for everybody else first:

1. In Tailscale leave only your own device in the permission of these ports.
2. On the server run `sudo systemctl restart tailscaled`. A connection that is already open does not ask for permission again, and this ends it. Your terminal may stop for a moment.
3. Inside the copy, the first order with its address: `sudo deploy/server/forward 10.80.10.3 127.0.0.1 8471 8472`. On the server, the second one: `sudo bash forward 127.0.0.1 10.80.10.3 8471 8472`. The ports all close before any opens. If the order is cut, give it again.
4. Look, with your device.
5. Go back on the server with `sudo bash forward 127.0.0.1 10.80.10.2 8471 8472`, see that the portal is the good one, and only then give the others their permission again.

## First account and invitations

- **With the face, the fingerprint or the PIN.** Open the invitation on the device you will use, press **Abrir mi cuenta** and accept when the device offers to keep a key (a *passkey*) for this account. That leaves you in the portal. From then on, press **Entrar con la cara o la huella**: no password and no code. Whoever knows the PIN of that device can enter as you. The phone may copy the key to other devices of the same Apple or Google account. A computer without the key can ask the phone for it, and both need Bluetooth.
- **With a password and codes**, for whoever cannot or prefers it: press **Este aparato no puede**. The page that asks for the face offers this option too. Have a code app on the phone first (Google Authenticator, Microsoft Authenticator or the one you already use), then press **Ya la tengo**. Choose a password of at least 12 characters, scan the QR code with that app and enter a code. On a phone there is no QR code: press **Copiar la clave** and paste it into the app. From then on, sign in with the invited address, the password and a code. A code works once, so wait until the app shows another.
- Each person has one of the two. To change, or if the phone is lost, run `sudo deploy/server/oiksys recover <address>`: what they had stops working and the new link lets them choose again. The owner administers the portal. The Authentik console is private.
- Opening an invitation or a recovery link leaves any session of that browser alone. Confirming on either path closes it, in the portal too, before asking for the face or a password. Whoever stops there and opens the portal reaches the sign-in. Use a private window to keep both sessions.
- Each page says whose account it is. A browser holds one enrolment or sign-in at a time. If another invitation or the sign-in page is opened in another tab, the first one goes back to its first page when used, says that it has to start again and saves nothing typed until then. They delete the entry they had already added to their code app, because the key is new. A phone replaces the key of the face by itself. If the other person confirms or signs in, the enrolment that was halfway ends and its link no longer works: send them another one.
- Invitation and recovery links expire in 24 hours and work once. Confirming on the first page spends them. From then on the person has 15 minutes to finish in that same browser, where the same message also opens the enrolment again. After that time, or in another browser, the page says that the link no longer works. Resend it from their page in **Administración**, or repeat `recover`. If the page of the code is loaded again, it asks for the password again: the same or another. On a shared computer, do not leave before you are in the portal, and sign out when you go: during those 15 minutes, whoever sits down there could finish your enrolment with a password or a face of their own, and what you chose would not open your account. If you left the page of the code open on the screen, they could also type a code and be in without you noticing. If you must, press **¿No eres tú?** or close the private window, and ask for another link. Unopened links survive a restart of the delivery service. Before the owner's first sign-in, `sudo deploy/server/oiksys resend` sends a new link and invalidates the old one.
- With more than a few clients or people, [load them from a list](#fill-the-company-from-a-list).
- In Inicio, press **Añade tu primer cliente**. The first owner of a new company sees that client in **Clientes** and **Inicio**. Open it and under **Lo que sabemos** press **Escribir**, save the text and confirm it.
- The installer records [four personal permissions](contracts/oiksys-permisos-v1.md#the-first-owner-of-a-new-company) for all current and future clients. Find them under the owner's name in **Administración** and their history in **Registro**. An owner can change or withdraw them. An update, a restore or a restart preserves the company's choices. A later owner receives no automatic access. When changing owners, review the former owner's personal permissions too, because those remain. With them, somebody who stays as an administrator can still give an agent of the company every client.
- The rest of the team starts without access to any client. To share the list, open **Administración**, choose a person and press each client they are to see, or **Cambiar la lista** for all of them. For a whole role, open it in **Puestos**, press **Dar un permiso** and give **Clientes**. **This list is the limit of every application by client:** nobody has in one a client that is not here, so taking it from here takes it from all of them at once. To take one from somebody who has all, press it in their page: it says from where it disappears before you confirm. From then on, a client that is registered later has to be ticked for them.
- Open **Administración** at `/equipo/` and write the address at the foot of the list and press **Invitar** (on a phone, also **+** at the top). Enter a name and the least privileged role needed: the page calls it **puesto**. The person receives their own invitation, which stops working when they finish. The same second factor is required for every role. Confirm delivery in the list, under **Aún no han entrado**. In the page of that person you can resend or cancel an unfinished invitation.
- Only an owner can appoint, invite or remove an administrator, change their permissions or choose which roles administer. Existing administrators and grants stay in place after an update.
- Choose **De fuera del equipo** directly for a guest. In the page of a person, **Cambiar si es del equipo o de fuera**, under the three dots, changes an existing account on its next request.
- In the page of a person, press **Se va de la empresa**. It says what closes at once and what stays open until somebody closes it there. **Quitarle el acceso** does it. The portal closes the person's sessions and asks Authentik to sign them out and invalidate any unfinished enrolment. If Authentik is unavailable, the portal keeps the person disabled and retries. Reactivation waits for confirmation. It requires a fresh sign-in or, for an unfinished enrolment, a new invitation link. The account and audit history remain.
- Nobody can disable or unlink the owner or their own account through administration. The server checks this on every order.
- In **Mi perfil**, **Código fuente de esta versión** downloads the committed source. Guests have the same link on their page. The archive excludes the installation directory and Git history.
- Use **Salir** on shared computers. A successful sign-out ends both the portal and Authentik sessions in that browser. If the portal reports a failure, retry before leaving.

## Fill the company from a list

Whoever installs can load the clients and the people at once, from two lists, instead of writing them one by one in the portal. The program first says line by line what it would do. Nothing is saved until you say yes, and **it writes to nobody**: the invitations are asked for apart, in step 5.

**The real lists are personal data. Write them on the server of the company and nowhere else:** not in this repository, not in a chat, not on the machine where OikSys is developed. If the company already has them in a spreadsheet, save it as CSV there, take the file straight to the folder of step 1 with those same names, and delete every other copy.

1. **Make a folder that only root reads,** and write the clients in it. The first line names the columns. Only `Cliente` is needed. The rest is whom to call there.

   ```sh
   sudo install -d -m 700 /root/listas
   sudo nano /root/listas/clientes.csv
   ```

   ```text
   Cliente;Contacto;Teléfono;Correo
   Óptica Sol;Marta Ruiz;600 000 001;marta@optica-sol.test
   Panadería Luna;Recepción;600 000 002;
   Taller Río;;;
   ```

   **If the company uses Plane, the program writes this list from its projects,** and each client comes already linked to its own. In Plane, in the settings of your profile, under **Tokens de acceso personal**, make a key that ends tomorrow. Paste it when the program asks for it, and delete it there afterwards. Then take away the rows that are not clients: Plane also has projects that are of nobody. **A project is of one client for ever,** so read each address before you say yes. A name cannot have a vertical bar `|`: write it without one.

   ```sh
   sudo deploy/server/oiksys list-from-plane https://plane.example.test/demo /root/listas/clientes.csv
   ```

2. **Write the people,** with `sudo nano /root/listas/personas.csv`. `Puesto` is **Equipo** or **Invitado**, for somebody from outside the team. `Clientes` says which ones they see: their names as in the other list, with a vertical bar `|` between them, or `todos` for all, also the ones that come later. Empty, they see none until somebody gives them one. Somebody from outside the team has none.

   ```text
   Nombre;Correo;Puesto;Clientes
   Ana Vidal;ana@workshop.test;Equipo;Óptica Sol | Panadería Luna
   Luis Mora;luis@workshop.test;Equipo;todos
   Eva Gil;eva@outside.test;Invitado;
   ```

   A spreadsheet does the same: one column for each word of the first line, and **Guardar como → CSV**. It can separate with semicolons or commas and write the accents in its own way. Give the column of telephones the format of text before you fill it: otherwise a spreadsheet eats the `+` or the first zero.

3. **Read what would happen.** From the checkout of the release that is running, with the company started:

   ```sh
   sudo deploy/server/oiksys fill --clients /root/listas/clientes.csv --people /root/listas/personas.csv
   ```

   Each line is created, is there already or is wrong. **While one is wrong nothing can be saved:** correct in the file the lines that it names and give the same order again. Either list can go alone. The clients go first, or together with the people who see them.

4. **If it is what you want, type `sí`,** with or without the accent. All of it is saved, or nothing. If something changed in OikSys while you were reading, it saves nothing and shows it again. If the connection is cut, give the same order again: what is done is not done twice.

5. **Invite them when the company is ready.** Each person is already in **Administración**, under **Aún no han entrado**, with **Sin invitar todavía**. Look there at one or two, and then:

   ```sh
   sudo deploy/server/oiksys invite
   ```

   It says to whom it would write and asks you to type how many they are. **A mail cannot be taken back, and its link expires in 24 hours:** do it when they can open it. To write to only one, put their address at the end, or press **Enviar la invitación** in their page. If the link of somebody expires, send another one from their page too, with **Reenviar invitación**.

6. **Delete the lists** when everybody is in: `sudo rm -r /root/listas`. OikSys keeps no copy of them. In **Administración → Registro** it says when a list was loaded and how many came in, as **Quien lleva el servidor**.

**The same list again changes nothing.** With new rows it adds only those. It never takes anything away and never changes who is there: if a line says something else, such as another role or fewer clients, the program says the difference and somebody decides it in **Administración**. To take somebody away, use **Administración** too.

**An administrator does not come out of a list.** Load that person as **Equipo**, and the owner changes the role afterwards. The [contract](contracts/oiksys-lists-v1.md) has the limits of each column.

## Change the name, the logo or the word for clients

Whoever administers changes them in **Administración**, under **Empresa**, with the menu of each role. Everybody has it on the next page they open, and nobody is signed out. The page keeps the last twenty versions and goes back to any of them.

The same change can be made from the server. Give only what changes.

```sh
sudo deploy/server/oiksys company --client-noun alumno alumnos m
sudo deploy/server/oiksys company --name "Green Workshop" --logo /root/new-logo.svg
```

They follow the same rules as in [Install](#install). `--client-noun cliente clientes m` goes back to the usual word. The logo is an SVG; the page also takes a PNG, a JPG or a WebP.

- **What changes.** The portal, the sign-in pages and the next mails. Accounts, permissions, sessions, clients and the records of the applications stay as they are. Whoever has a page open reads the old word until they load another.
- **How long it takes.** A few seconds, with the portal open. The new pages are written first: if they cannot be written, nothing changes and the command says so. If it says that the change is saved and not shown yet, do not repeat it: the portal goes on trying.
- **Where it is kept.** In the portal's database, so a backup, a restore and an update take it along. The folder `/var/lib/oiksys/site` gives the first version and is not changed by this. A release from before the page of the company reads only that folder: after `rollback`, the name, the logo and the word are the ones of the folder, and they come back with the next `update`. Whatever is changed in the folder meanwhile, by hand or with `oiksys company` of that release, enters as one more version.
- **What it does not change.** The names of the roles and what people wrote. An application from outside says its own words. Citas follows the word from the release that introduced it: if yours is older, [update it](#citas-the-first-application).

## Lost phone or password

The server operator verifies the person's identity and access to their registered inbox first. For any active account, including the owner, run the following command with the original invitation address.

```sh
sudo deploy/server/oiksys recover owner@workshop.example
```

The portal closes previous sessions before requesting delivery. Authentik signs the person out, invalidates the old password, phone and activation links, and sends a fresh 24-hour invitation to the stored address. Complete both steps again. The identity audit records `recovery_requested` and `recovery_sent` with actor `host`.

If interrupted, run `sudo deploy/server/oiksys status` with the services running. It lists pending recoveries by person ID. Correct any delivery problem and **repeat the same command with the same address**. Each retry sends a fresh link for that pending recovery, even after a restart. **Use only the newest email.** Previous links and unfinished enrolments stop working. Disabling an employee cancels their pending recovery.

The original owner can recover even when disabled or unlinked. Start, restore and release changes still work and report the damaged account. Use the original installation address. The command checks the original identity record and restores the same account only after Authentik confirms it. It refuses missing or conflicting records. Other people must still be active and linked. Keep a second administrator available. There is no public recovery or self-registration.

### Emergency access without mail or Authentik

With the portal and database running, use the [emergency link](without-plane.md#emergency-sign-in) in a private browser window. An active team administrator who has already signed in can use it even while the sign-in service is down. On this server run the command in the portal container from a private terminal.

```sh
sudo docker exec oiksys-portal-1 node src/auth-oidc/emergency.mjs <administrator-uuid>
```

Replace the placeholder with the administrator's ID. Keep the link private. The reference lets the operator revoke the link or close its session. The proxy accepts the emergency exchange at `POST /auth/callback` and keeps Plane login and its browser callback closed.

## Tools handed in by the team

**Use invented data only.** The server builds each new version from its source and compares the entire page.
The code itself can still do harm. Only light tools that read can be published. Actions and tools with a server stay off.

The setting is off on every installation. It adds no service, key or network until the operator enables it. [It can be turned off again](#turn-them-off-and-on-again):

```sh
sudo deploy/server/oiksys tools
```

Then an owner of the company connects GitHub in the portal, in **Administración → Ajustes → GitHub**, without a terminal.
The page says each step. They need an account that owns the organisation in GitHub, and to have signed in there first, in the
same browser. Choose a dedicated organisation with only private repositories for tools. What is created in GitHub
[only reads](contracts/oiksys-handed-in-v1.md#connecting-github). **It has been rehearsed against a stand-in and never with the real GitHub.**

### With a token instead

An organisation can also be read with a token that the operator puts on the server. Give the collector a fine-grained
token scoped to that organisation, with **Contents read-only**, the required read-only metadata and a 30-day
expiry. Its repository selection determines what appears, including whether new repositories appear automatically.
Never paste the token into a command, environment variable or support message.

From a private terminal, substitute the name of the organisation in this example. The command displays the warning
and reads the key without echo. Run the same command with the same name to replace an expiring or refused key.

```sh
sudo deploy/server/oiksys tools empresa-ejemplo
```

The last decision counts. This command takes away what an owner connected, and connecting takes the place of the token.
Disconnecting does not bring the token back.

### What happens then

The collector checks on startup and every five minutes. Open **Herramientas → Entregadas → Mirar ahora** as an
administrator. Open a version, check the page and the roles shown, then publish. A colleague in an allowed role
can open the tool from their menu. A refused key or an unreachable Git host leaves the published tools available.
If the command is interrupted, run `sudo deploy/server/oiksys start`. This removes any uncommitted key inside
the private installation before backups can resume. Check the connection again and repeat the
command if the change did not take effect. A different organisation cannot be substituted in place.

The [isolated build](contracts/oiksys-handed-in-v1.md#rebuilding-on-an-installed-server) uses one CPU and up to
1 GiB of RAM. Allow space for the optional image. On the amd64 rehearsal host Docker reported 757 MB in total,
about 296 MB unique with the base image shared. Build caches need additional space. No dependency is installed
from a handed-in repository.

Earlier trials stay closed until the server checks the original commit. A published version keeps working.
If a page differs, cannot be built or the original commit is missing, ask the author to use the current kit and
deliver a higher version with `./devkit proponer`. Moving the tag cannot fix that version.

Only the collector mounts the private reader file and the private folder of the application that an owner connected. The portal mounts the tools read-only. A separate publisher
switches the version. The collector has no network interface to other services. An independent relay lets its
TLS connection reach only `api.github.com:443`. A lab never starts that relay and uses only the local test host.

`sudo deploy/server/oiksys status` shows how much disk space the trial copies and index take. The
[shared quota](contracts/oiksys-handed-in-v1.md#space-for-trials) keeps up to 256 MiB of trials and allows
up to 512 MiB in total during collection. If a row says the server is low on space, free space on the installation
filesystem and press **Mirar ahora**. Leave at least 608 MiB free and 8,192 inodes before a download. Under
load, repositories take turns automatically. Reclaiming a trial leaves published tools and grants in place.

The [private backup](#back-up-and-restore) includes the reader file, the key of the application, the tools, their history and permissions.
Protect the archive as carefully as the live keys. Restoring an old copy can restore an expired or revoked key.
Replace it with the command above, or connect GitHub again. A release from before that page does not know what an owner
connected or disconnected: after going back to one, it reads with the token of the server if there is one, and with nothing if not. Updates and rollback retain the installation folder. With tools enabled, a
release without support is refused before shutdown. See the [contract](contracts/oiksys-handed-in-v1.md).

### Turn them off, and on again

One order stops what comes in. It asks you to choose what happens with the pages that are already published:

```sh
sudo deploy/server/oiksys tools-off --keep-pages
sudo deploy/server/oiksys tools-off --close-pages
```

| | What the team makes | The published pages |
|---|---|---|
| `--keep-pages` | Nothing new arrives, and nobody can try, publish, return or withdraw | The same people open them. Take one away in **Administración → Puestos** |
| `--close-pages` | The same | Nobody opens them, by the menu or by their address |

- **Nothing is deleted.** The pages, what was waiting, the permissions and the key stay on the server and in its copies. You can go from one choice to the other with the same order.
- **It takes some seconds.** Pages wait for the portal to restart while the proxy stays up. If the command is cut, `sudo deploy/server/oiksys start` finishes what was ordered.
- **It stays off** after a restart, an update, a rollback and a restored copy. A copy made *before* you turned them off, or closed the pages, brings them back as they were that day.
  The restore says so before the portal opens. To have them closed from the first moment, ask for it in the same order: `restore COPY --close-pages`.
- **After a rollback to a release from before this order,** they are off and the published pages are closed too, whatever you chose. They open again with the next update.
- **`sudo deploy/server/oiksys status`** says whether they are on or off. Whoever administers reads it in **Administración → Ajustes**.
- **There can be another folder of tools,** if a release from before this order turned them on again. `status` names each one, and the application or the
  token that it left in GitHub. Nothing deletes it: keep it until you know that nothing in it is needed.

`sudo deploy/server/oiksys tools` turns them on again, with the pages, the deliveries, the permissions and the connection
that there were. With the name of the organisation it also asks for a new token. What the team handed in meanwhile arrives then.

**GitHub does not know that they are off.** The application or the token that you gave goes on being able to read the
organisation until somebody takes it away there. The order says which ones it knows of and where an owner of the
organisation [deletes the application](https://docs.github.com/en/apps/maintaining-github-apps/deleting-a-github-app) or
[revokes the token](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/reviewing-and-revoking-personal-access-tokens-in-your-organization).
Do it only if you are not going to turn them on again: afterwards GitHub has to be connected from the beginning. Whoever makes
tools can still hand them in, and they stay in GitHub.

### Rehearse tools on a disposable host

Use an **empty** host with the installer prerequisites, a committed checkout, the frozen dependencies and
Playwright Chromium. From the repository root, run as root under the machine's heavy-test queue.

```sh
node deploy/server/test/tools.mjs
```

This installs a fresh lab, uses the local Git stand-in, enables tools through the operator command, without a token and then with one, and walks the
administrator and colleague through the browser. It builds a tool with the kit, checks the refusal of a hand-edited
page at phone width, then publishes the same tool with the ordinary build. It connects the organisation as an owner does and leaves the token without effect. It updates to a second local commit of the same source, backs up,
moves the original away, restores into the empty state directory, rolls back and goes back to a token. Each time it reads from the Git
host again and checks the published files and grants. Only in a lab may the test feed its random key on standard
input. The private copy and original are left under `/var/lib/oiksys-test-*` on the disposable host.
On a fresh lab with its first invitation unused, the same walk starts at `node deploy/server/test/accounts.mjs --tools`.

For the disk reserve alone, run `node deploy/server/test/tool-space.mjs` as root on a disposable Linux host with
Docker and permission to mount tmpfs. It shares a 330 MiB disk with the installer's PostgreSQL, offers large
deliveries for six looks and checks that database writes and a checkpoint succeed.

## Install a reviewed application

This section is for a package that comes from outside. **Citas comes with OikSys and has [its own steps](#citas-the-first-application).**

Use only a [reviewed package](contracts/oiksys-modulo-v1.md#package-for-the-standalone-server) trusted as much as the
portal. **Its page runs on the portal's origin and can act with the visitor's session.** Review the whole package,
including its browser code, dependencies, licence and data retention. Provide its corresponding source to users as
required by its licence. The portal source download covers the release, not packages added later.

During review, record the name, version, owner and SHA-256 printed by this command. Check whether each agent read
requires one client or can return all permitted clients. Check the row limit, fields and maximum length of each text
before approving the package. `add-app` shows those same reads during installation.
The review needs neither root nor Docker and does not execute the package. Keep the approved digest separately from the package.

```sh
deploy/server/oiksys review-app ./cuts
```

Take a [backup](#back-up-and-restore) and schedule a short interruption to the portal. Use the installer matching the
running release. Docker must support isolated internal bridges (`gateway_mode_ipv4=isolated`, tested on Engine 29).
Set `REVIEWED_SHA256` to the 64 characters from the **reviewer's record**. Computing a fresh digest on delivery
would approve any changes made since review. With a reviewed package whose manifest says `"nombre": "cuts"`,
`"ruta": "/cortes/"` and `"menu": true` in `interfaz`, run

```sh
sudo deploy/server/oiksys add-app /root/cuts --digest "$REVIEWED_SHA256" --roles admin member
sudo deploy/server/oiksys status
```

Before stopping the portal, the installer checks the copied files against the digest, validates the manifest and
eligible team roles, flushes the package to disk and tests that Docker creates a bridge without a host gateway.
It assigns a private network and service credential, rebuilds the menu and checks the public health and protected addresses. A duplicate name or
route fails before publication. **Installation grants no access.** In **Administración**, with **Dar un permiso**, grant the
required actions to roles or people and select their clients. Reload the menu, open **Cortes** as a member and check another
person's access too. Guests cannot enter. An API-only application has no menu entry.

If a probe fails after publication, the application stays installed. Run `status` to see stopped containers,
exit codes, memory failures and the last recognized error, such as a missing import. Check bundled dependencies,
port 8080, the health path and timeout. Retry `start` or retire the application. The runtime keeps only fixed
diagnostic messages in a bounded log. It discards standard output, standard error and gateway logs. Reproduce
unrecognized errors offline with test data. While the application or its gateway is down, authorized visitors see
the portal's retry page and API calls still return errors.

After an interrupted installation run `sudo deploy/server/oiksys start`. It rechecks the pending package.
If files are missing or the digest differs, it cancels the installation, withdraws any published routes and grants,
retains private data under `/var/lib/oiksys/retired/` and brings the portal back without that application.
Resolve the cause and obtain the reviewed files again before retrying `add-app`.

The private installation stores each package and, when declared, its database under
`/var/lib/oiksys/applications/<id>/`. Stop, start, backup, restore, update and rollback include installed
applications. Portal updates and rollbacks change the portal release
and Node runtime, retaining application code and data. Before closing the portal, both commands ask the destination
release to read the installed applications. If it cannot read one, the installer names it and leaves the current
release running. Use a compatible release. For example, a release without agent reads cannot load Citas 1.2.0
or Tareas 1.4.2 with their read declarations, nor one without the search of the agents Citas 1.6.0, Campañas 1.6.0 or Tareas 1.14.0. Keep backups private, including those from before a removal.

**Disk space is shared with PostgreSQL.** There is no automatic quota on `/data`. An application can fill the
filesystem and interrupt the whole installation. Monitor free space and retention before enabling writes.
`status` reports each installed package's disk use including data and the free space on the installation
filesystem. Account for backups and retired data separately. Use filesystem quotas where available.

### Citas, the first application

The release brings one application ready to install, in `deploy/appointments`. **Citas** says who comes each day, at what
time and what for. Its identifier is `appointments` and its page `/citas/`. It has no dependencies outside Node.js.

**There is no digest to ask for.** Whoever reviews the release reviews this directory with it, and the commit ID that you typed
to [install](#install) or [update](#update-and-return) stands for all its files. The installer compares the ones you give it with
those of the running release, says their SHA-256 and refuses them if any is different. From the checkout of that release,

```sh
sudo deploy/server/oiksys backup /root/before-citas.tar.gz
sudo deploy/server/oiksys add-app deploy/appointments --roles admin member
sudo deploy/server/oiksys status
```

`--roles` says which roles may be given a permission in it. **At this point nobody can open it**, the owner included.
Register at least one client, open **Administración** and give, to a role or to a person, for all the clients or
some of them, what each one needs. **«Clientes → Ver» goes in every row:** without it they cannot open Citas, and the page of
permissions says so. While the company has no client, whoever has both opens Citas and reads that one is missing, and who can
register it.

| What they do | What to give |
|---|---|
| See the appointments in Citas, today's ones in Inicio, and the last and the next one on the page of the client | **Citas → Ver citas** and **Clientes → Ver** |
| Note them, move them to another day or time and cancel them | Also **Citas → Apuntar y anular citas** |
| Say that somebody has arrived, on the day of the appointment | Also **Citas → Decir que ha llegado** |

Citas keeps the identifier of a client and never its name, which the portal adds. Taking a client out of «Clientes → Ver» takes
its appointments away too, whatever Citas still says.

Reload the page as one of them. **Citas** is in the menu. Note an appointment for today with **Nueva cita** and check whose it is
there and in Inicio. Then sign in as somebody without the permission. Citas is not in their menu, Inicio says nothing of it and
`/citas/` answers that they have no access. An owner without the permission reads there where they give it to themselves.
Appointments of more than 730 days ago are deleted. To take the application away, see [Remove an application](#remove-an-application).

**What Citas does not do**, to know it before a company counts on it:

- **It does not say that two appointments clash.** It knows the client, the day and the time, and not who attends, where or for
  how long. Two at the same time are saved without a warning. Only [a move that an agent prepares](contracts/oiksys-proposals-v1.md#moving-an-appointment) warns its person.
- **It does not repeat an appointment.** A weekly class is noted once for each week.
- **It does not divide a client.** Whoever sees the appointments of a client sees all of them, with what each one is for, and
  «Ha llegado» is also for all. For a part that not everybody may see, register another client.

An installation that already has Citas gets the one of a new release in two steps, and its appointments stay: first
[`update`](#update-and-return), and then this, from the same checkout. It needs no digest either. The rest is as [below](#update-an-application).

```sh
sudo deploy/server/oiksys update-app appointments deploy/appointments
```

### Panel de anuncios, with invented figures

**Panel de anuncios** reads the assigned account's adverts each night from an
[invented Meta](../samples/ads/invented-meta/README.md#nightly-reader). All figures are invented.
There is no connection to real advertising networks. Use only a private test server with a name
ending in `.test`, trusted HTTPS and the fixture's reader enabled. An isolated lab can use HTTP
on the private network of the way out. The accepted origin also serves the pictures.
See the [company read contract](contracts/oiksys-adverts-v1.md).

Back up first. If the original storage-free sample is installed, record its permissions and run
`sudo deploy/server/oiksys remove-app adverts --keep-data` **after updating the portal and before
adding this version**. The first sample has no stored data. Its permissions must be given again.
`update-app` refuses a change of storage. For later compatible versions use `update` followed by
`update-app adverts deploy/adverts`. A version that only adds the panel to Inicio or a client's page
can now use [this update](#update-an-application) and keep its permissions.

By default the panel only shows adverts it has read. In the **sample agency only**, to keep the
example cards when updating, create an empty file before `update-app` with
`sudo touch /var/lib/oiksys/applications/adverts/data/sample-agency`. The panel checks for
that file at startup. Leave it absent in other companies.

From 2.0.2 keep the original assignment, data and key.
Update the portal, replace the private fixture with the current reader script at the same origin,
then run `sudo deploy/server/oiksys update-app adverts deploy/adverts`. Accept the two additional
queries in the terminal. Use **Leer ahora** for the first 90 days. Later nights refresh 35 days
and catch up missed days within the last 90, separately for each advert.
The old panel keeps its three queries during the portal update. The installer pauses automatic
reads while it tests the replacement panel on a copy, including when it restores the original.

For a new installation use these commands.

```sh
sudo deploy/server/oiksys backup /root/before-adverts.tar.gz
sudo deploy/server/oiksys add-app deploy/adverts --roles admin member --outside https://graph.example.test:8090
sudo deploy/server/oiksys status
```

1. In **Administración**, grant **Panel de anuncios → Ver anuncios** and **Clientes → Ver** for
   the same clients. Check individual overrides too. The administrator needs access to the panel for
   both clients when changing an assignment. A full grant allows transfer or removal after a client is archived.
2. In **Panel de anuncios → Lectura de Meta** (`/panel-de-anuncios/_key/`), assign account 100 to
   the bakery or 700 to the school itself. Use the same account as the private fixture.
   Paste only the fixture's invented word, 16–255 letters, digits, underscores or hyphens.
   Press **Leer ahora** or wait for the first hourly round from 02:00 in the company time zone.
   The page distinguishes the last successful read, last night and the manual attempt.
3. In `/panel-de-anuncios/` find **«El pan de la madrugada»** or **«Canta con nosotros los martes»**
   and open its picture. Someone without access to the assigned client must see neither the card
   nor its figures. The panel and the 30-day block on the client's
   page check access again on every request. The panel refreshes on return and every five minutes.

A transfer leaves yesterday and earlier days with the previous client. A correction moves the
entire current assignment to the right client. Removing the account discards that assignment's
figures. Reassigning it to the last client allows up to 90 days of its own period to be read again.
A different client starts today. Read before a transfer to fill any missing days. Only euros are accepted. There are
no writes to the network, agent operations, videos to play or entries in Inicio.

Copies include the SQLite figures, pictures and account assignments. The encrypted company key
stays outside in `/var/lib/oiksys-keys/adverts`. Root can open it. After restoring, check the assignments,
revoke old keys outside and connect again. Opening the agents' door leaves this key valid. Removal
writes `ties.json` in the retired keys folder and lists keys that might still work outside.
Keep the assignment file with the retired data. **Never put retired panel data beside an empty
`accounts.db`.** The first round discards history without a matching assignment. Restore a complete
backup with both databases together.

### Tareas, the tasks of Plane

The release also brings **Tareas**, in `deploy/plane-tasks`: each person sees the open tasks they have in your Plane, in Inicio and in
`/tareas/`, and opens them there. Its identifier is `plane-tasks`. It was made for Plane Community 1.5.1, which nobody has to modify. It is the first
application that [goes out](contracts/oiksys-way-out-v1.md) of the installation, so whoever installs it says to which address and accepts it:

```sh
deploy/server/oiksys review-app deploy/plane-tasks
sudo deploy/server/oiksys backup /root/before-tareas.tar.gz
printf 'Reviewed digest of Tareas? '
read -r REVIEWED_SHA256
sudo deploy/server/oiksys add-app deploy/plane-tasks --digest "$REVIEWED_SHA256" --roles admin member \
  --outside https://plane.example.test/demo
```

`--outside` is the address of Plane with its workspace, `https://` and without a final `/`. **It cannot be changed later:** the application is
taken out and installed again, and everybody connects again. `review-app` writes everything that may go there.

The command above uses public DNS. For a [private HTTPS destination](contracts/oiksys-way-out-v1.md#private-https-destinations),
first create the root-owned directory `/var/lib/oiksys/private-outside/plane-tasks/`. Put the hostname and private
IPv4 address on one line in `host`, for example `plane.example.test 10.10.30.12`, and the authority's public
certificate in `root.crt`. Use regular files and directories without symlinks. Set the certificate
file to mode 0644 and include only public PEM certificates. Keep private keys off the portal. Then use
`--outside https://plane.example.test/demo --private-outside` in the same command. Check the printed private
address. If the option and directory disagree, the installer stops. Move any leftover entry aside before
choosing public DNS. Only applications with personal keys support a private destination.

After repairing the directory or replacing the certificate file, run `sudo deploy/server/oiksys start`
and then `sudo deploy/server/oiksys status`. Check the private address and resolve any warning about
the running container. Try a read in Tareas to check that Plane presents a trusted certificate.
An invalid route stops changes to the agent door and both manual and nightly backups before the portal
closes. Repair the named route and repeat the missed backup.

Then, in this order:

1. In **Administración**, whoever is going to see their tasks needs **Tareas → Ver mis tareas** and **Clientes → Ver**, for the same clients.
   A client that is not in their list «Clientes» gives no tasks, and the same page says who is missing one. With **Terminar mis tareas y cambiar su día** as well, they finish theirs from Inicio, and their agent can prepare both things.
   With **Pasar mis tareas a otra persona**, they hand over one that is only theirs, from its page. Whoever receives it needs to have connected their account, to be in that project of Plane and to see that client in Tareas.
   With **Crear y copiar tareas**, they create in the clients where they also have **Ver mis tareas**, once there is [a file with the kinds](#the-kinds-of-piece-in-tareas).
2. In **Tareas**, whoever administers links each client to its project of Plane, with **Enlazar con Plane** in the notice that says how many have none. It asks for the address of the project, as the browser shows it in Plane.
   They need the first permission too, for those clients. **A project is of one client for ever,** also after the link is taken away.
3. In **Tareas → Tu conexión con Plane**, whoever administers writes the e-mail that each person has in Plane.
4. Each person opens the same page on their phone, makes a key in Plane with the steps it shows, and pastes it.

**Each person sees only what Plane also lets them see.** Someone who is not in a project there reads that they have to ask for it.

**The first visit to Plane 1.5.1 may stay blank.** Its web server gives 300 files a minute to each address, and a browser that comes for the first
time asks for between 318 and 394. It opens when it is loaded again a minute later. The people of an office share the address, and so the limit.
Whoever runs that Plane can avoid it without modifying it, with a cache for `/assets/` in the proxy in front of it: the names of those files change with what they have.

**Raise what Plane admits from each key.** It comes with 60 requests a minute for each person, and creating a piece and copying it at once to three clients needs more. Whoever runs that Plane
changes it without modifying it: `API_KEY_RATE_LIMIT=300/minute` in its `plane.env`, where it comes as `60/minute`, and starts its `api` again. In the folder of that Plane:

```sh
docker compose -f docker-compose.yml --env-file plane.env up -d --no-deps api
```

Plane does not answer until it has started, about a minute. **With 60 nothing is lost,** but it is slower: the page waits and goes on by itself, so the last of those three copies came a minute later. If somebody asks for much more, a part of their tasks can be missing for up to a minute, and Inicio says so.
Each person has their own count, so one does not hold back another.

The keys are in `/var/lib/oiksys-keys`, outside the installation, and **no copy has them**. Whoever has root on this server can open them. OikSys can delete
its copy of a key and not the key: when somebody leaves, the page of the connection says which ones may still work in Plane, and they
are deleted there.

Tareas keeps who created, copied, finished or handed over each task from OikSys, which one, to whom and when, and never its title, except the one of a piece that was left half way, for a week at most. What is more than 730 days old is deleted.

**Before updating Plane,** look at the new version in a Plane for tests, with [the command that does there all that Tareas needs](contracts/oiksys-plane-tasks-v1.md#another-version-of-plane). It says what fails.

#### The kinds of piece in Tareas

People create a task with its steps, and copy it to another client, once the company has said which kinds it has. It is a file, and without it nobody is offered to create:

```sh
sudo install -m 644 kinds.json /var/lib/oiksys/applications/plane-tasks/data/kinds.json
sudo docker exec oiksys-app-plane-tasks-1 node /server/kinds.mjs
```

In each kind, `waits` says which step waits for which: `"waits": { "Publicar": ["Diseño"] }`. Then «Publicar» is in the Inicio of whoever has it only when «Diseño» is finished, with since when it waits and where it goes out. 

`finishes` says in which state «Terminar» leaves each thing: `"finishes": { "step": "Hecho", "piece": "Publicado" }`. A board needs it when it has two final states, and **both have to be in each project of Plane, with that name and in the group «Completed»**. Without it, a project with two is only finished inside Plane.

**Update Tareas to 1.7.0 before writing either of them:** an earlier one refuses the whole file, and nobody could create.

The second command says which kinds it has read, or what is wrong. A change needs no restart. [The contract](contracts/oiksys-plane-tasks-v1.md#the-kinds-of-piece) says what each field is. The labels have to be in each project of Plane, with the same name. `backup` takes the file, as the rest of the data of Tareas.

#### From a Tareas before 1.3.0

**It must be taken out and installed again.** Reading the people of a project now requires «Ver mis tareas» instead
of «Pasar». `update-app` refuses to change the permission that protects an existing route.

```sh
sudo deploy/server/oiksys backup /root/before-tareas.tar.gz
sudo deploy/server/oiksys update
sudo deploy/server/oiksys remove-app plane-tasks --keep-data
```

Then install it as above, with the same `--outside`. **This is lost, and somebody has to do it again:** which account of Plane each person has, the key of each person, and the permissions of everybody in Tareas. `remove-app` writes who had a key: each of them deletes it in Plane, where it is called «OikSys», and makes another. The projects of the clients stay, and so does everything in Plane. The record of before stays in the retired folder, and the new one begins empty.

An installation that already has Tareas gets the one of a new release in this order: **first the portal,** with [`update`](#update-and-return), and then
`update-app plane-tasks deploy/plane-tasks`, as [below](#update-an-application). The other way round, a portal of before does not understand all that the new one answers: Inicio says
«No se ha podido leer Tareas» to whoever something is missing for, until the portal is updated. The page of Tareas works meanwhile, and nothing is lost.

### Buzón, what somebody has written to a person

The release includes **Buzón** (`mail`) in `deploy/mail`. Each person connects their own mailbox in `/buzon/` and can ask their agent «¿Qué me han escrito hoy?», «¿Qué me ha escrito Luis?», «Dile que sí» and «Escribe a Inés que las fotos son el viernes».
IMAP never marks a message as read. The original body is never stored. A reply is a personal draft in Inicio until approved. Buzón needs [the door for agents](#the-door-for-agents) open.

From 1.8 each person can see the [last five exchanges](contracts/oiksys-mail-v1.md#the-last-messages-with-a-client) with contacts on a client card.
IMAP needs the special-use flag `\Sent` to find sent mail. Shared mailboxes are excluded. Grant `mail.recent@1` separately in **Mi perfil → Tu agente** to let that agent see both directions. Existing inbox grants keep their scope.
**It has been tested with invented mail servers and never with a real account.** Without a password, see [Google](#the-mail-of-google-without-a-password) and [Microsoft 365](#the-mail-of-microsoft-365).

It reads through IMAP and sends through SMTP on port 465, both with TLS from the first byte, with the address and one password of each person. This is separate from the invitation relay.

```sh
deploy/server/oiksys review-app deploy/mail
sudo deploy/server/oiksys backup /root/before-buzon.tar.gz
printf 'Reviewed digest of Buzón? '
read -r REVIEWED_SHA256
sudo deploy/server/oiksys add-app deploy/mail --digest "$REVIEWED_SHA256" --roles admin member
```

**The release brings a list of providers,** IONOS and Gmail today. Nobody types a server for them: whoever administers allows them by their names in Buzón. With a server of the company there are two ways, and both are possible:

- `--outside imaps://mail.example.test`, when installing. It is the name of a server that receives and sends with the same name, without a port if it is 993 and with nothing behind. People can choose it from the first day.
  With another name for the same server the mail is read, and every sender says «sin comprobar»: the check is the one that the server signs with its own name.
- `--mail "NAME" imaps://imap.example.test smtps://smtp.example.test`, when installing or later. `NAME` is what people read, and the last address is only for a provider that sends with another name. Write it once for each one, up to eight. Whoever administers still has to allow it, and every sender says «sin comprobar».
  Later, it is the same package with one more server, and it asks for a yes: `sudo deploy/server/oiksys update-app mail deploy/mail --mail "NAME" imaps://imap.example.test`.

**None of them can be changed later,** because the keys of the people are tied to it. It can be turned off in Buzón. The servers of the company on a private network go [as in Tareas](#tareas-the-tasks-of-plane), with
`private-outside/mail/` and `--private-outside`: one row in `host` for each name, before accepting it. The providers of the list go on being public.

Then, in this order:

1. In **Administración**, whoever is going to use it needs **Buzón → Conectar mi correo y leerlo con mi agente**.
2. Whoever administers opens **Buzón → Qué correos se pueden conectar** and ticks the providers of the company. Turning one off ends what is connected with it, and the page says before how many mailboxes there are.
3. Each person opens **Buzón**, chooses their provider by its name, makes a key with the steps it shows, and pastes it.
4. In **Mi perfil → Tu agente** they allow their agent to read it. Without that yes, the agent reads nothing.
5. For draft replies, also grant **Buzón → Responder desde mi buzón tras revisar cada respuesta** and writing through the connector. On a writing connection allow preparing replies in **Mi perfil → Tu agente**. To send, open **Buzón → Conectar el envío**. This checks the same key separately. Only replies prepared after that can be sent. Review both addresses and edit the full text in Inicio, then press **Enviar respuesta**. A new letter, that answers none, has its own permission, **Buzón → Escribir desde mi buzón tras revisar cada correo**, and its own line in **Tu agente**: it goes only to a contact with an address in the card of a client that the person sees, or to somebody who has written to them. Whoever has their mail connected goes on as they are. Acceptance by the mail server does not prove delivery. An uncertain submission is never repeated. A Sent copy depends on the provider.
6. For a mailbox that several people read, such as `info`, whoever administers connects it at the end of the same page and says who reads it.

**Nobody else reads the mailbox of a person,** and neither does whoever administers. It ends at once when the person presses **Desconectar**, when their agent is cut or when they lose the permission.
What nobody can promise from here: a key of IMAP opens the whole mailbox. OikSys limits how it is used. Turning off submission leaves reading connected. Taken away here, the key still works in the mail until it is deleted there.

The keys are in `/var/lib/oiksys-keys/mail`, outside the installation, and **no copy has them**: after restoring on another server everybody connects again.
A release from before Buzón does not open with it installed: `rollback` says so and changes nothing, and `remove-app mail --keep-data` comes first.
**An update leaves the mailboxes as they are:** they go on with the server of `--outside`, and nobody connects again.
[The contract](contracts/oiksys-mail-v1.md) says the rest.

#### The mail of Google, without a password

For a company with Google Workspace, and for any account that signs in only with the page of Google. **It has been tested with an invented Google and never with the true one.** The release brings it, turned off. In this order:

1. **In Google, once for the company,** with an account that administers its Workspace, at <https://console.cloud.google.com>. The pages change their names: [its guide](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server) has the ones of today.
   1. A project of its own for OikSys, with the **Gmail API** and the **Gmail MCP API** enabled. It needs no payment method.
   2. In **Google Auth Platform → Audience,** `Internal`. For accounts that are not of the Workspace, `External` and published: in testing, each person would have to connect again every 7 days. Without the review of Google, `External` shows a warning and takes 100 people at most.
   3. In **Data Access,** `gmail.readonly` and `gmail.send`, and no other.
   4. In **Clients,** one of the type **Web application**, with **Use this client for an AI-powered agent** ticked and `https://PORTAL/buzon/_key/return` as the redirect URI. Buzón shows that address ready to copy.
2. **In Buzón,** whoever administers ticks **Google** in **Qué correos se pueden conectar** and pastes the client ID and the secret. Google shows the secret only once. OikSys asks Google before keeping them: if Google does not know them, it says so and nothing is kept. «Registro guardado, sin probar» means that nobody has signed in with them yet: the first person who does is the trial, so do it yourself. If Google refuses them then, Buzón and Inicio tell whoever administers. OikSys keeps the secret encrypted, with the keys of the people, and never shows it again.
3. **Each person** opens Buzón, chooses Google, writes their address and says yes in the page of Google. They come back connected. To send there is another button, and another yes.
4. **Google may ask each person** whether an agent can read what comes from outside the company. Buzón shows the question, and they answer it once. If the company wants an answer for every letter, no agent can read, and it says so. It is changed in the administration console of Google, in **AI and agents → Agent access controls → User review for external agents**.
5. **Google may ask before an agent sends too.** By default it asks about letters to people outside the company. The question comes in Inicio, after the yes to the letter, and that person answers it there. An answer «always» lasts 90 days, and each letter still waits for its yes in Inicio. Buzón says when it was given and where Google takes it back. Whoever administers Google can stop these questions in the same place, with **Allow**. That is a decision of the company: then the yes in Inicio is enough.

A new secret for the same client ID changes nothing for the people. **Another client ID disconnects everybody who uses Google.** No copy has the secret: after restoring on another server, it is pasted again before the people connect.

#### The mail of Microsoft 365

For a company with Microsoft 365. **It has been tested with an invented Microsoft and never with the true one.** The release brings it, turned off. It is free. In this order:

1. **In Microsoft, once for the company,** with an account that administers it, at <https://entra.microsoft.com>, in **App registrations → New registration**. The pages change their names: [its guide](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app) has the ones of today. It is done twice, because a key of Microsoft is good for everything that its registration was allowed, and reading must not allow sending.
   1. «OikSys lee», for a **single tenant**, the one of the company. In **API permissions**, the **delegated** permission `Mail.Read` of Microsoft Graph, and no other but `User.Read`, which is there from the start. Then **Grant admin consent**. Never one of the type **Application**: it would open the mailboxes of everybody, and OikSys would not use it.
   2. In **Certificates & secrets**, a new client secret. Copy its **Value**, not its **Secret ID**, and the day when it ends, 24 months at most.
   3. In **Authentication**, a platform of the type **Web** with `https://PORTAL/buzon/_key/return`. Buzón shows that address ready to copy.
   4. «OikSys envía», the same with `Mail.Send` as its only permission and a secret of its own. Without this one, the people only read.
2. **In Buzón,** whoever administers ticks **Microsoft 365** in **Qué correos se pueden conectar**, and pastes the directory (tenant) ID, the application (client) ID, the value of the secret and its last day. Then the other one. OikSys keeps the secrets encrypted, with the keys of the people, and never shows them again.
3. **Each person** opens Buzón, chooses Microsoft 365, writes their address and signs in on the page of Microsoft. They come back connected, only to read. To send, **Conectar el envío** takes them there once more.
4. **Before a secret ends,** Inicio tells whoever administers, from a month before. A new secret is made in the same registration and pasted in Buzón: nobody signs in again. If nobody does it, the mail of Microsoft stops for everybody that day, and comes back when it is done.

To choose who may connect their mailbox, in **Enterprise applications** each registration can ask for an **assignment**, with the people one by one.
**Another application ID disconnects everybody who uses it.** No copy has the secrets: after restoring on another server, they are pasted again before the people connect. A shared mailbox can be connected only if somebody can sign in with its own account.

### A program with an MCP of its own

An agent can read and write in a program of outside that has an MCP, with the account of each person and after their yes. The package is **only a card**, one `oiksys-modulo.json` with no `server/`: what runs is of the release.
[The contract](contracts/oiksys-outside-mcp-v1.md) says what a card has. It needs [the door for agents](#the-door-for-agents) open.
**It has been tested with invented programs, and never with a real one.** The release brings cards for [Slack](#slack) and [Canva](#canva).

```sh
deploy/server/oiksys review-app /root/canales
sudo deploy/server/oiksys backup /root/before-canales.tar.gz
printf 'Reviewed digest of the card? '
read -r REVIEWED_SHA256
sudo deploy/server/oiksys add-app /root/canales --digest "$REVIEWED_SHA256" --roles admin member \
  --outside https://mcp.example.test/mcp --sign-in https://chat.example.test
```

- `--outside` is the whole address of the MCP. `--sign-in` is where people sign in, without anything behind. If the program gives the keys in another name, write both: first the one that the browser opens, and then the one of the keys. **They cannot be changed later.**
- On a private network it goes [as in Tareas](#tareas-the-tasks-of-plane), with `--private-outside`, and `private-outside/<name>/host` has one line for each name that is called: the one of the MCP and the one of the keys.

Then, in this order:

1. In **Administración**, give whoever is going to use it the permission of reading. To write there too, the one of writing and the one of writing through the connector: without both, their agent is not offered it. Whoever administers needs the first one too.
2. Whoever administers opens the page of the program in the portal, registers OikSys in the program with the steps and the return address that it shows, and pastes the identifier and the secret there.
3. They connect their own account. Only then is it known what the program says of its actions.
4. In **Administración → Programas para agentes** they turn on the actions, one by one. **Until then nothing can be read or written.** If the program changes one, it closes for everybody until somebody reads it again there.
5. Each person connects their account in the same page, and allows their agent in **Mi perfil → Tu agente**.

The keys and the registration are in `/var/lib/oiksys-keys/<name>`, outside the installation, and **no copy has them**: after restoring on another server, OikSys is registered again and everybody connects again.
A release from before this does not open with one installed: `remove-app` with its name and `--keep-data` comes first.

### Slack

An agent tells what was said in a channel of its person, and writes there after their yes. The card comes with the release, in `deploy/slack`, so there is no digest to ask for. **It has been tested whole with an invented Slack and never with the true one:** [what is not known](contracts/oiksys-outside-mcp-v1.md#slack). It needs [the door for agents](#the-door-for-agents) open.

```sh
sudo deploy/server/oiksys backup /root/before-slack.tar.gz
sudo deploy/server/oiksys add-app deploy/slack --roles admin member \
  --outside https://mcp.slack.com/mcp --sign-in https://slack.com
```

Then, in this order:

1. In **Administración**, give **Slack → Conectar una cuenta y leer sus canales con un agente** to whoever is going to use it, also to whoever administers. To write too, **Escribir en esos canales tras revisar cada mensaje** and **Agentes → Editar**.
2. **In Slack, once,** whoever administers the workspace registers OikSys, as an application of their own. At <https://api.slack.com/apps?new_app=1>, choose to paste a manifest, with the address of the portal in the place of `PORTAL`:

   ```json
   { "display_information": { "name": "OikSys" },
     "oauth_config": { "redirect_urls": ["https://PORTAL/slack/_key/return"],
       "scopes": { "user": ["channels:read", "groups:read", "channels:history", "groups:history", "chat:write", "users:read", "users:read.email"] } },
     "settings": { "is_mcp_enabled": true, "token_rotation_enabled": true } }
   ```

   The name is what everybody reads under each message that leaves by OikSys. In **Agents**, look that **Slack Model Context Protocol (MCP) Server** is on. In **Basic Information** are the **Client ID** and the **Client Secret**. If the workspace approves its applications one by one, somebody has to approve this one too.
3. They open **Slack** in **Aplicaciones**, in the portal, paste the two and press **Guardar**.
4. **Conectar con Slack**, there too. Slack shows the five permissions, and the person says yes.
5. In **Administración → Ajustes → Programas para agentes** they turn on listing channels, reading and sending as needed.
6. Each person connects their own account in the same page, and allows their agent in **Mi perfil → Tu agente**.

**Optional, for client cards.** Only this feature needs the last two scopes in the manifest. On an existing Slack registration add those two before enabling it. Whoever administers turns on the membership action too. Each person chooses **Ver mensajes en las fichas** on their Slack page and signs in again with that same account. Their agent needs a separate permission for `slack.recent@1`. Ordinary channel reads and sending keep working without this choice. [What a client card needs from Slack](contracts/oiksys-outside-mcp-v1.md#the-channel-on-a-client-card) includes profile addresses. Where Slack gives only member IDs, this source reports that it could not be read.

| What is seen | What it is |
|---|---|
| After connecting, «Todavía no se sabe cómo son» instead of the actions | The switch of the MCP was off. Turn it on, **and then disconnect and connect again**: a key from before the switch is not good for it |
| «No sabemos si salió» | Slack did not say whether the message is there. Look in the channel before writing it again. Also in a channel shared with another company, where Slack lets nobody write by this way |
| The agent says that Slack does not answer, or answers something that is not understood, again and again | Slack may do something in another way now. `sudo docker logs oiksys-app-slack-1` says what, with the words covered: [what each line means](contracts/oiksys-outside-mcp-v1.md#what-the-log-says-to-whoever-corrects-the-card). The card has to be corrected with it, and a corrected card [goes in without a new release](#update-an-application) |
| The actions close by themselves | Slack has changed what one of them says or asks for. Whoever administers reads it and decides |

**What Slack asks of whoever connects an agent.** An application that is offered to other companies may keep only what it cannot do without, and may not export in bulk what it reads, nor train a model with it. **Whoever charges other companies for a program that connects to Slack needs an agreement with Slack first,** also when each company registers its own ([its terms](https://slack.com/terms-of-service/api), «Commercial Distribution»). The one that you register here is only of your company, and OikSys does not keep what it reads. The agent of each person does receive it, and it stays in their chat. A free workspace shows the last 90 days and takes 10 applications.

**Taking it away.** A person, with **Desconectar** in the page of Slack, or whoever administers, by taking their permission away: their agent stops at once, and the key is erased within the hour. **In Slack, OikSys is still authorized by that person,** although nobody has the key any more, and the last one ends in 12 hours at most. To take that away too, in Slack: **Tools & settings → Manage apps → Installed Apps → OikSys → App Details → Configuration**, and there **Revoke** for one person or **Remove App** for all.

A release from before this does not open with it installed: `sudo deploy/server/oiksys remove-app slack --keep-data` comes first.

### Canva

An agent reads the first comment of each thread on a design and proposes a new comment. The person checks the design and the words in **Inicio**. The card comes with the release. **Rehearsed only with [invented Canva](contracts/oiksys-outside-mcp-v1.md#canva).** Open [the door for agents](#the-door-for-agents) first.

```sh
sudo deploy/server/oiksys backup /root/before-canva.tar.gz
sudo deploy/server/oiksys add-app deploy/canva --roles admin member \
  --outside https://api.canva.com/connect/v1/mcp \
  --sign-in https://www.canva.com https://api.canva.com
```

1. In **Administración → Personas**, open your own entry, then **Lo que no abres → Canva → Cambiar**. Turn on **Conectar una cuenta y leer comentarios con un agente**. Writing also needs **Comentar en esos diseños tras revisar cada texto** and **Tu agente → Cambiar → Proponerte cambios**. For another tester look under **Lo que no abre** and **Su agente → Cambiar → Proponerle cambios**.
2. Open **Aplicaciones → Canva**. Copy its HTTPS return address, including any port and `/canva/_key/return`. In [Your apps](https://www.canva.com/developers/apps) choose **Create an app**. For a free test choose **Anyone on Canva** and leave it in draft. The audience cannot be changed later. Do not submit or release it. [Canva's instructions](https://www.canva.dev/docs/apps/quickstart/).
3. **Outside Canva → Start integrating → Configuration → Integration methods**. Enable **Canva MCP** only. Save the return address under **Redirect URLs**. In **Configuration → Credentials** copy **Client ID**, press **Generate secret** and paste both into the portal. **Guardar**. The secret appears only once.
4. **Conectar con Canva** as the maker first. Check the account and scope before agreeing. Expect design metadata and reading and writing comments. Stop if asked for more, payment or review. Each person must use their own account. OikSys cannot check which one it is.
5. Under **Elegir qué acciones pueden usar los agentes → Qué pueden hacer en Canva**, open **Cómo la explica Canva → Pide** for each action. Check for `query`, then `design_id` and `limit`, then `design_id` and `message_plaintext`. If the search is deprecated for this connection, an argument differs or a required field is missing from the card, leave it off. Otherwise press **Activar** on each. Each person connects and allows the two Canva operations under **Mi perfil → Tu agente**.
6. Start with a unique, short design title, two invented comments in separate threads and no mentions. Compare the answer with Canva. Ask for a new comment, check **Inicio** and press **Enviar mensaje**. Look for one new thread under the right name. Replies are out of scope. [Canva's usage policy](https://www.canva.dev/docs/apps/mcp/usage-policy/) limits reuse. The agent receives the comments and its chat may retain them. Keep model training off.

| What happens | What to check |
|---|---|
| The maker cannot connect, or another person cannot | Check the exact return address and the MCP switch. A draft may restrict testers. `invalid_scope` points to the requested permissions. `failed: keys` with `invalid_client` may mean a registration error or a different way of sending the secret. |
| No design, unexpected fields, no recent comment, or «No sabemos si salió» | Check the full title and Canva itself before writing or retrying. Only the first search page and first 100 threads are read, and at most 40 from 30 days reach the agent. Order on long designs is unverified. |
| A tool differs or the answer cannot be read | Before replacing the card, inspect `sudo docker logs oiksys-app-canva-1` for [covered diagnostics](contracts/oiksys-outside-mcp-v1.md#what-the-log-says-to-whoever-corrects-the-card). Compare `offers`, `failed`, `not_understood` and `not_confirmed` with [the known differences](contracts/oiksys-outside-mcp-v1.md#canva). [Update the card](#update-an-application) and recheck actions and agent permissions. |

**Desconectar** removes the person's key here. Revoke authorization in Canva as well. To remove the application use `sudo deploy/server/oiksys remove-app canva --keep-data` before returning to a release that cannot read it.

### Telegram, notices and messages by a bot of the company

Whoever wants gets in their Telegram the notice that somebody waits for them, and an agent leaves prepared a message for somebody of the company, that goes out after the yes of its person. It goes out
**by a bot of the company, and never by the personal account of anybody.** Its identifier is `telegram`. The package is only a card and comes with the release, so there is no digest to ask for:

```sh
sudo deploy/server/oiksys backup /root/before-telegram.tar.gz
sudo deploy/server/oiksys add-app deploy/telegram --roles admin member \
  --outside https://api.telegram.org --sign-in https://t.me
sudo deploy/server/oiksys status
```

`--outside` is the only name that is called. `--sign-in` is the one that the browser of a person opens to link theirs, and nobody calls it from here. **They cannot be changed later.** In a rehearsal with [an invented Telegram](../test-support/agency/telegram/README.md)
both are others, with `--private-outside` and one line in `private-outside/telegram/host`.

1. In **Administración**, give **Telegram → Enlazar mi Telegram y recibir ahí avisos y mensajes** to whoever is going to use it, also to whoever administers. To write too, **Telegram → Escribir por Telegram tras revisar cada mensaje** and writing through the connector.
2. Whoever administers opens **Administración → Programas para agentes → Ver el bot**, makes the bot in Telegram with the steps that it shows, and pastes its key there.
3. Each person opens **Mi perfil → Tus avisos → Telegram** and presses **Iniciar** in Telegram, or writes the code there from the phone. From then on their notices come there.
4. To send messages, they allow their agent in **Mi perfil → Tu agente**. It needs [the door for agents](#the-door-for-agents) open. The notices do not.

**Turning it off** in «Programas para agentes» stops the messages, and the notices go by mail meanwhile. The links stay.
The key and the links are in `/var/lib/oiksys-keys/telegram`, outside the installation, and **no copy has them**: after restoring on another server the key is pasted again, everybody links theirs again, and until then their notices go by mail.
A release from before this does not open with it installed: `sudo deploy/server/oiksys remove-app telegram --keep-data` comes first. It erases the key of the bot and every link here, and the notices go by mail. The bot goes on in Telegram until it is deleted in @BotFather. **It has been tested with an invented Telegram, and never with the real one.** [The contract](contracts/oiksys-telegram-v1.md) says the rest.

### Campañas, what somebody has to approve

The release also brings **Campañas**, in `deploy/campaigns`. Somebody uploads the picture of a piece, a poster for example, for a client. Who
looks after that client sees it on their phone, asks for a change or approves it, and later both know which file is the good one. Its identifier is `campaigns` and
its page `/campanas/`. It has no dependencies outside Node.js. Like [Citas](#citas-the-first-application), it comes with the release and there is no digest to ask for:

```sh
sudo deploy/server/oiksys backup /root/before-campanas.tar.gz
sudo deploy/server/oiksys add-app deploy/campaigns --roles admin member
sudo deploy/server/oiksys status
```

Then, in **Administración**, give each one what they need, for the same clients:

| What they do | What to give |
|---|---|
| See the pieces of a client, with every version and what was said of it | **Campañas → Ver las piezas** and **Clientes → Ver** |
| Upload a piece, and another version of it | Also **Campañas → Subir piezas y versiones** |
| Approve a version, or ask for changes | Also **Campañas → Aprobar o pedir cambios** |

**Whoever uploaded a version does not decide on it**, even with that permission: there have to be two people. A version that waits is in the Inicio of
everybody who may approve it, and a change that was asked for, in the one of whoever uploaded it. A version is approved, or sent back
with what has to change, in Campañas or in Inicio: in both, «Aprobar» waits until the picture of that version has loaded.

Starting with Campañas 1.3, the portal includes unopened versions awaiting approval in the same
[work email](contracts/oiksys-work-notices-v1.md) as questions. Each person can turn it off in «Mi perfil».
Opening it in Campañas stops the notice for that version. Its picture in a list or in Inicio leaves it waiting.

**A piece uploaded by mistake can be withdrawn** by whoever uploaded it, in Campañas, while nobody has approved it and every version of it is theirs. Nobody else can, not even an
administrator. It leaves Campañas, Inicio, the page of the client, the search and the work email for everybody at once, and **its pictures are deleted, with no way back** once the six seconds of
«Deshacer» have gone by. Whoever was going to approve it reads in Inicio, once and only that day, its name, who withdrew it and at what time. What it was stays for 730 days, without its pictures: its client, its name, its day, the names of its files, what was said of it, who withdrew it and when. No other page shows
it, and root reads it on the server. The backups that were already made still have the pictures:

```sh
sudo docker exec oiksys-app-campaigns-1 node /server/remove.mjs --withdrawn
```

**What is kept is a picture to look at, and not the file to print.** The browser draws it again as a JPEG of up to 2 MB, which leaves out where and when a photograph was
taken. The server takes it apart and writes it again with only what draws it. The browser also draws the small one of the list. Somebody who may upload and does it by hand
can send two that are not the same: what is approved is the one that the piece shows when it is opened. Beside each version is the name of the original file, which whoever made it keeps where they always do.

Everything is in one database, pictures too, and goes in the [backups](#back-up-and-restore). **Each version takes up to 2 MB of the disk that the
installation shares.** Campañas takes no more when what is free is less than twice what it keeps and 3 GB more, so that there is always room for the nightly copy. Of a disk
with 40 GB for the installation, it keeps up to 12. A piece is deleted, with all its versions, 730 days after the last thing that happened to it, or after the day it was for if that is later.
An upload that was left half way is deleted after a day.

**To take a piece away before that,** when the disk has no more room, or something that should not be there can no longer be withdrawn, root does it on the server. The first line says what each piece takes, the
heaviest first, with its identifier, which is also in its address after `item=`. The second says which one it would be, and with `--yes` at the end takes it away **for good**, with every
version, picture and decision. With the identifier of one that was withdrawn, what goes is its record. Everybody goes on working meanwhile. The backups that were already made still have it:

```sh
sudo docker exec oiksys-app-campaigns-1 node /server/remove.mjs
sudo docker exec oiksys-app-campaigns-1 node /server/remove.mjs IDENTIFIER
```

**What Campañas does not do**, to know it before a company counts on it:

- **An approval is not taken back**: what has been approved once is not withdrawn, and another version is uploaded. Nobody gives a piece another name.
- **It takes pictures only.** Of a PDF or a video, a picture of it is uploaded.
- **It is for the team.** A client who signs in as a guest does not open it.

An installation that already has Campañas gets the one of a new release in the two steps of Citas: `update`, and then
`update-app campaigns deploy/campaigns`. The pieces, the pictures and the permissions stay.

### Recover from a full disk

1. Check both space and inodes with `df -h /var/lib/oiksys` and `df -i /var/lib/oiksys`. If an application is
   still filling the disk, stop just its container, for example `sudo docker stop oiksys-app-cuts-1`.
   For [handed-in tools](#tools-handed-in-by-the-team), `sudo deploy/server/oiksys status` reports the trial
   copies and index in KiB. With the portal stopped, `sudo du -sk /var/lib/oiksys/tools/published/.handed-in`
   measures the same directory. The collector stops downloading at the reserve and reclaims older trials on
   the next look. Preserve the index, the published folders and the key.
2. Make room **before** running `start` or `remove-app`. Extend the filesystem or move an old backup to another
   private disk and verify the copy before freeing the original. Check the retention policy before disposing of
   archived data. Leave the live databases, credentials, maintenance markers and `.application-change` intact.
   Allow room for PostgreSQL, the portal rebuild and any pending data copy.
3. Correct the source of growth or apply a storage limit before reopening writes. Run
   `sudo deploy/server/oiksys start`, then `sudo deploy/server/oiksys status`. Check the portal, records and
   any writes attempted while full. If recovery returned to the previous version, check the available space
   before attempting the update again.

### Update an application

For an agent to read tasks, first update the portal, then run `sudo deploy/server/oiksys update-app plane-tasks deploy/plane-tasks`
from a terminal for Tareas 1.4.2. This adds a declaration to 1.3.x. From 1.3.x or 1.4.0, if «Crear y copiar piezas»
appears, check that its new name is «Crear y copiar tareas». The same people keep it and their Plane accounts and keys.
Versions before 1.3.0 still require reinstallation as described above.
The portal offers no read until the declaration is installed.

**When the portal is updated too, [`update --applications`](#update-and-return) does both in one closing.** Use
`update-app` for a correction or when a reviewed application asks for more. It keeps existing roles, grants,
records, service credentials and people's keys. [What it can add](contracts/oiksys-modulo-v1.md#package-for-the-standalone-server)
includes actions, a way out with more routes or fields at the same address, and new or changed
[agent reads](contracts/oiksys-app-reads-v1.md#declarations). Compare the previous and proposed limits before
accepting a changed read. It needs fresh consent on each connection. Update the portal first so it can carry
over existing consent before installing applications that reorder the keys in a declaration.
An older portal that still uses the original key order for consent will show the converted reads as off during
a rollback. They work again on returning to the newer portal. To withdraw one, do it in **Mi perfil** on the
newer portal before going back.

An application with a page and a read action (`leer`) can add rows to **Inicio**, a block on each client's
page if it works by client, or both. The installer shows each new place and its address. In Inicio people
can also finish rows when the application offers it and they have permission. Adding Tareas there also
shows agent proposals if enabled. People with read access see the same clients as before. Nobody gains access.

For changes to the title, description, instructions for creating a personal key or name of a permission,
compare the old and new wording in the terminal. An action keeps its key and permissions. Two actions
cannot share a label. A changed title must be distinct from those of the other installed applications.
Removing a place, replacing an address, dropping an action or changing what data is stored still needs a separate plan.

Back up the installation. Allow room for another copy of the application's data. Review the new directory as
above and set `REVIEWED_SHA256` to the new digest from the reviewer. On the running installation, use

```sh
sudo deploy/server/oiksys update-app cuts /root/cuts-v2 --digest "$REVIEWED_SHA256"
sudo deploy/server/oiksys status
```

**The first time it goes out**, add `--outside` with the address, just as when installing. For example, if a reviewed
version of Citas adds reminders through Agenda, use

```sh
sudo deploy/server/oiksys update-app appointments /root/citas-v2 --digest "$REVIEWED_SHA256" --outside https://agenda.example.test
```

For a private destination, prepare the directory and include `--private-outside` with that first `--outside`,
as for [Tareas](#tareas-the-tasks-of-plane). For later updates omit both options. The address and choice of
DNS stay the same. To change either, retire the application and install it again. Check the private address
or public DNS shown with new routes. Read the new permissions and what may go outside.
Lines beginning with `|` include text supplied by the application. Check the totals just above the question,
especially after long instructions for creating a personal key. Scroll back to read any changes you missed.
For additions, changed reads or wording changes, check the details and type **sí** in the terminal to continue.
A pipe, a blank answer or a refusal leaves the company running as it was. A new route can use a permission
people already have. **A new action belongs to nobody.**
Give it afterwards in **Administración**, for example to one role for one client. If the installer finds an old
permission record for the new action it stops. Check the records before trying again.

A change to code and version alone closes only the application. A change that needs confirmation briefly closes
the portal and the door for agents too, so both read the new catalogue. The installer stops the application's server and gateway, copies its private
data and checks the new server from a separate process on its private network. Keep the health endpoint independent
of the gateway and return 200 only after startup and data migrations succeed. The new server has **15 seconds**
to pass the check, or `timeout_s` plus 5 seconds if longer. Test the migration against a representative data
volume first. A failed startup returns an error and reopens the previous package with the untouched original data.
The installer flushes the code, copied data and startup writes to disk before confirming the update.
After an interruption run `oiksys start`.
It restores the previous version, data, manifest and way out unless the installer already recorded its
decision to open the new version. A later failure does not trigger an automatic rollback. Check the version in `status`, open the page and verify
the records with two team accounts. `rollback` changes the portal release only.

### Remove an application

**The following command revokes all its grants and keeps its data.** It moves the data to a new private directory
under `/var/lib/oiksys/retired/` and prints the path. Set a retention and disposal date for that directory and for
old backups. Reinstalling starts with fresh storage and no grants. The installer never reattaches retired data.

```sh
sudo deploy/server/oiksys remove-app cuts --keep-data
```

The command removes the page, API, server, gateway, network, active package and credential. The audit history remains.
An application with a damaged private route can still be removed. Other installed routes must be valid.
Its private directory stays in place. Check its contents before reusing the application name.
For an application that goes out, it also deletes the keys of the people and first writes who had one, on the screen and in a private file
under `/var/lib/oiksys/retired/`: those keys go on working in the other program until they are deleted there.
Verify that both the page and health URL return 404. Restoring an older backup can reinstate the application and its
grants. Repeat any later removals before opening the restored host to the team.

## The door for agents

**When only the portal restarts**, the proxy tries to reconnect for up to fifteen seconds. Pages and their files can arrive a few seconds later. The proxy never resends a write once connected. If the reply is lost, check what was saved before submitting again. The [update page](#update-and-return) and the monitor do not wait.

**Private page drafts are off by default.** With the agent door open, run `sudo deploy/server/oiksys open-drafts`.
Check `sudo deploy/server/oiksys status` for «Borradores privados activados» and a running rebuilder.
In Mi perfil → Tu agente each person selects their connection and enables **Borradores** individually.
The networkless compiler runs alone. Published tools, collector and publisher stay off unless enabled separately.
In a five-application lab a cold start took 167 s and 1.37 GiB of disk including build cache. Allow a brief portal restart (about 4 s here).
The services used 642 MiB before, 679 MiB idle with drafts and 1,215 MiB at peak during two successive 20 s builds.
These working sets exclude about 0.9 GiB already in swap. The compiler alone used 16 MiB idle and peaked at 503 MiB (1 GiB limit).
Run `sudo deploy/server/oiksys close-drafts` to hide previews and agent operations and stop the drafts-only compiler.
Repeating either command preserves the setting. Closing and a normal update keep grants and saved drafts, including the previous preview.
The [expiry and removal on departure](contracts/oiksys-private-pages-v1.md) still apply. An interrupted build can be retried.

**Trying a draft with the author's own clients is separately off by default.** With drafts open,
`sudo deploy/server/oiksys open-draft-clients` allows **Con mis clientes** on new builds whose
writing connection can read client context. Check `sudo deploy/server/oiksys status` for
«Puedes probar tus borradores con tus clientes». Read the [browser limit](contracts/oiksys-caja-v1.md#known-limit)
before enabling it. The page sees at most the ids and names the agent can already read.
`sudo deploy/server/oiksys close-draft-clients` returns previews to invented people. These commands
keep the setting across updates, preserve drafts and restart the portal when drafts are open.
The author’s choice is remembered only for that version and grant. Older drafts without a known writer
remain private and use only invented people until rebuilt. The author finds and removes pages in Aplicaciones.
An unused draft expires after seven days. Once used with the author's clients it lasts 60 days from each opening.

People connect their own agent, such as Claude Code or Codex, to the company. The agent enters as that person and does
nothing that they cannot do. **The door has an address of its own and is closed until you give it one.** While it is closed
nothing of it runs, no address answers and no page speaks of it. It needs no application and no Plane.

For [private access](#private-access-through-tailscale-serve) use a third port on the same name. For public access point a third DNS name at the server, like the other two. Give it during the installation with
`--agents agents.workshop.example`, or later on the running company:

```sh
sudo deploy/server/oiksys open-agents agents.workshop.example
sudo deploy/server/oiksys status
```

The first time, the command builds the connector, which takes a few minutes and needs network access. The portal stays
open meanwhile. If the build fails, the command says so and changes nothing. After it, the portal closes for about
half a minute. `status` says whether the door is open and where. The same command with another name asks you to close
the door first.

**Connect one.** «Mi perfil» gives each person the line to paste in a terminal of their computer. For this company:

```sh
claude mcp add --scope user --transport http blue-workshop https://agents.workshop.example/mcp; claude mcp logout blue-workshop; claude mcp login blue-workshop
codex mcp add blue-workshop --url https://agents.workshop.example/mcp
```

The browser opens the portal, asks for the usual sign-in and shows the [consent page](contracts/oiksys-mcp-connect-v1.md):
what the program calls itself, where the access goes and what it may do. Programs register by themselves, so the page
warns that nobody has verified the name. Then ask the agent who it is in the company. It answers with `whoami`.

**What the company knows of a client** is the first thing worth asking: «¿cómo paga la panadería?». The agent answers with
[the text of the portal](contracts/oiksys-context-v1.md), who confirmed it and when, or says that nobody has. The person needs that
client in **Clientes → Ver** and in **Lo que sabemos → Leer**. Afterwards the person sees in **Mi perfil → Tu agente** what it
read, what it asked the applications for and what became of each change that it proposed, of which client and when, and whoever administers, in **Administración → Registro**, [everybody's](contracts/oiksys-agent-reads-v1.md). What is of no client, as their mail, only the person sees. Which text it was, only
the portal's database keeps:

```sh
sudo docker exec oiksys-postgres-1 psql -U postgres -d bff -c \
  "SELECT to_timestamp(at / 1000), person_id, program, client_id, versions FROM oiksys_context_reads ORDER BY id DESC LIMIT 20"
```

**When nobody has written it,** the agent can [ask the area that knows](contracts/oiksys-requests-v1.md#for-the-agent-of-a-person), and the agent of somebody of
that area can draft the answer. A person approves it in the portal: no agent does. It takes two more permissions, in Administración: **Agentes → Editar** for whoever
asks or drafts, and **Lo que sabemos → Escribir** for whoever drafts, with **Confirmar** for whoever approves. **Agentes → Editar opens everything that an agent
can write,** also in other applications, wherever its person may and accepted it when they connected it.

**An agent connected with an earlier release goes on as it was, and cannot read this, or ask, until it is connected again,** because its
person never accepted it. The agent says so when it is asked, and that they paste the line of «Mi perfil» once more.

**Reading open tasks.** Update [Tareas](#tareas-the-tasks-of-plane) to 1.4.2 with the portal and connector.
Check that Inicio shows the person's tasks. In **Mi perfil → Tu agente** choose «Permitir» beside «Ver mis tareas abiertas con cliente, estado y fecha»
for that connection and ask «¿Qué tareas tengo?». The [read](contracts/oiksys-app-reads-v1.md) needs no separate
Plane token for the agent. Withdraw it with «Quitar permiso». Consent survives sign-out and restarts. A new connection or changed declaration starts off.
The agent may remember earlier answers.

**Reading appointments.** Update the portal and connector, then Citas to 1.12.0 or later. In **Mi perfil → Tu agente**
allow «Ver el día, la hora y el cliente de cada cita que veo en Citas» on the connection. Anyone who allowed
only the next appointment must allow this wider read again. Ask «¿Qué citas tengo esta semana?» or
«¿Cuándo viene la panadería?». The answer gives the client, date and time in the company zone. The reason remains private.

**Finding what the person finds.** In **Mi perfil → Tu agente** choose «Permitir» beside «Buscar en OikSys lo mismo que encuentro yo», on each
connection. Ask «¿Está aprobado ya el cartel de Reyes?» or «¿Qué cliente pide el número de pedido en la factura?». It answers with where it opens, and
[only finds what that person may see](contracts/oiksys-agent-search-v1.md) at that moment. It works without any application. What is in Citas and in Campañas is found
from 1.6.0 of each on, and the open tasks of the person from Tareas 1.14.0. Until you update one of them, the agent does not look there, and says so. Citas and Tareas need one of their own lines allowed too. **Administración → Ajustes → Programas para agentes** starts with «Búsqueda» on. Without it no agent searches.

**Where something is done.** Nothing to allow: once the portal, the connector and the `Caddyfile` of this version are in place, ask «¿Cómo doy de alta un cliente?». It answers with the steps and the link of
[the guides that this person has in Ayuda](contracts/oiksys-agent-guides-v1.md). Whoever may not add one hears who does.

**What waits in Inicio.** In **Mi perfil → Tu agente** choose «Permitir» beside «Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó», on each connection.
Ask «¿Qué tengo hoy?», «¿Qué citas tengo hoy?» or «¿Qué ha pasado con lo que me preparaste?». It answers with [what that person has in Inicio](contracts/oiksys-agent-home-v1.md), in the same order and words, and changes nothing there.
The rows of Citas and Campañas are read from 1.8.0 of each on, and those of Tareas from 1.15.0: until you update one of them, the agent says that it cannot read it. Citas and Tareas need one of their own lines allowed too.
**Administración → Ajustes → Programas para agentes** starts with «Inicio» on. Without it no agent reads it.

**What waits outside.** On the same page choose «Permitir» beside «Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta», and beside the line that reads your mail or the channels.
Ask «¿Cómo está todo?». What the agent finds there that waits for your answer is [in your Inicio](contracts/oiksys-left-waiting-v1.md) too, five things at most, until you press «Hecho» or seven days go by. Nobody else sees it.

**Moving an appointment.** Update [Citas](#citas-the-first-application) to 1.4.2 or later. Give the person **Agentes → Editar**
and permission to see and edit that client's appointments. On a connection that can write, allow «Preparar un cambio de día u hora
de una cita» in **Mi perfil**. Ask «Pasa la cita de la panadería al martes a las doce». Check the client, reason and both times
in **Inicio**. Only «Mover la cita» there [changes the appointment](contracts/oiksys-proposals-v1.md#moving-an-appointment).
If another appointment takes that time after preparation, the move stops. Ask for a fresh proposal to review the overlap.

**Making an appointment.** Update Citas to 1.10.0 or later. With the same permissions, allow «Preparar una cita nueva con un cliente»
in **Mi perfil**: it is a line of its own, and starts off. Ask «Apunta una cita con la panadería el lunes a las once, para cerrar el presupuesto».
If that hour already has another one that the person sees, the agent says so and asks whether they want both. Check the client, the day, the hour
and what it is for in **Inicio**. Only «Apuntar la cita» there [makes it](contracts/oiksys-proposals-v1.md#making-an-appointment).

**Giving somebody a task.** Update Tareas to 1.16.0 or later. Give the person **Agentes → Editar** and «Crear y copiar tareas» in Tareas. Whoever will have the task needs to see Tareas of that client,
to be in its project of Plane and to have connected their account. On a connection that can write, allow «Preparar una tarea nueva, para mí o para otra persona» in **Mi perfil**: it is a line of its own, and starts off.
Ask «Ponle a Luis una tarea en Cocinas Brizal: enviar el presupuesto, para el viernes». If that client already has an open one with that name, the agent says so and asks. Check the person, the client, the day and the words in **Inicio**,
where the title and the text can be corrected. Only «Poner la tarea» there [creates it in Plane](contracts/oiksys-proposals-v1.md#giving-somebody-a-task), under that person's name. OikSys does not take it back afterwards: it is deleted in Plane.

**Noting a task for oneself.** From Tareas 1.17.0 the same line does it. Update OikSys first: a portal of before does not take that package. Its words are new, so **whoever had allowed it has to allow it again,** and what was waiting because of it says so in **Inicio**. Ask «Apúntame que llame a Cocinas Brizal el jueves». **Inicio**
says «Una tarea para ti», and «Apuntar la tarea» there creates it in Plane. It is [in their tasks and in Inicio](contracts/oiksys-proposals-v1.md#for-oneself), by its day. There is no other reminder, and a thing of no client has no place here.

**Another day for their tasks.** Update OikSys first, and then Tareas to 1.18.0 or later: a portal of before does not take that package. The permission that finishes their tasks is called «Terminar mis tareas y cambiar su día» from then on, and whoever had it has both things.
Their agent still does nothing new by itself: «Preparar un cambio de día de tareas mías» is a line of its own in **Mi perfil**, and starts off. Ask «Pásame la más urgente al lunes» or «Todo lo de hoy, a mañana». **Inicio** has each task with the day that it has and the new one,
and only the yes there [changes it in Plane](contracts/oiksys-proposals-v1.md#another-day), under that person's name. A task of somebody else or a piece of Campañas is not moved like this.

**What ends a connection, for good.** Its person or an administrator ends it in the portal. «Quitar el acceso» and `recover`
end all those of that person, and [restoring a backup](#back-up-and-restore) ends everybody's. The next call of that
agent is refused, and so is renewing its access. To come back, the person pastes the same line again. In the one of
Claude Code, `logout` clears what it kept from before: after a restore the company may not know that program any more.

**Close the door** with the following command. It ends every connection, removes the connector and leaves the rest of the
company as it was. Opening it again starts from nothing.

```sh
sudo deploy/server/oiksys close-agents
```

If [Serve runs outside the container](#when-serve-runs-outside-the-container), then take its port away on both sides with `forward --remove 8473`: until then, any program of the container could take it and answer in its place.

If a command is interrupted, run `sudo deploy/server/oiksys start`. If the door does not answer, or the connector is
missing and cannot be built, the portal opens all the same and the command says so. Check the network, the DNS name,
`status` and `sudo docker logs oiksys-connector-1`, and then run `start`.

**The connector has no way out to the internet.** It talks only to the portal, through the private network, and keeps its
connections and keys under `/var/lib/oiksys/connector/`. A program that identifies itself with a page on the internet
instead of registering cannot enter.

## Stop, start and check

```sh
sudo deploy/server/oiksys status
sudo deploy/server/oiksys stop
sudo deploy/server/oiksys start
```

Services restart after a host reboot unless deliberately stopped. Keep logs, invitations, QR codes and archives private. Keep the state folder intact.

- **First installation interrupted**. Repeat the original `install` command with the same arguments. If no settings were saved yet, re-enter the confirmation and SMTP password. Once saved, `install` resumes with the original settings, keys and commit, just like `sudo deploy/server/oiksys start`. Keep that commit available in Git. The first PostgreSQL setup and Authentik migrations run in a temporary directory before invitations are possible. A retry can repeat those steps from scratch. Once sign-in is ready, the installer keeps the database even if the first invitation or the final HTTPS check is interrupted. If the owner account has not yet been created, `status` and `resend` direct you to `start`. After saving settings, installation and start continue across a terminal disconnect. Reconnect and check `status` before retrying.
- **Too many sign-in attempts**. The server allows ten password submissions per source IP in a 60-second interval, across all accounts and browsers. An eleventh attempt ends that login flow. Wait one minute and open the sign-in page again, or use another network. There is no account lock. A shared network shares this allowance. Connect clients directly to Caddy, since an extra proxy could make everyone appear to have the same address. While the services run, `status` reports submissions and addresses over the limit in active intervals, plus failed sign-in events and the number of times an allowance was exceeded in the last 24 hours. On a private installation it also gives the common ceiling of all the devices. Unknown addresses also use the allowance. Authentik does not create an event for every unknown address.
- **Wrong mail relay or `iam_unavailable`**. Check `sudo docker logs oiksys-invitations-1`. For `SSLCertVerificationError`, correct the relay's hostname and certificate chain. To replace the relay or password, run the command below. It asks for the new password, restarts delivery and resumes an unfinished installation. If interrupted, run `sudo deploy/server/oiksys start`. The settings and password switch together. Repeating `smtp` with the intended values is safe. Confirm delivery in the recipient's inbox. If the first invitation had already been accepted by SMTP, use `resend` for a new one.
- **Unavailable HTTPS**. Check `sudo docker logs oiksys-proxy-1`, both A records, the absence of AAAA records, TCP 80/443, the clock and outbound access to the certificate authority. Correct the cause, then run `sudo deploy/server/oiksys stop` followed by `sudo deploy/server/oiksys start` so Caddy retries without waiting for its own timer. For a failed image download, `start` alone retries.
- **Connection lost during maintenance**. Backup, restore, update, rollback and `company` continue without the terminal. Reconnect and run `sudo deploy/server/oiksys status`. If busy, it says which step it is in: wait and check again. If interrupted, run `sudo deploy/server/oiksys start`. It restores the last confirmed release and rebuilds the portal if needed. Check the revision and the backup destination before retrying. Use a fresh path for a new copy.

```sh
sudo deploy/server/oiksys smtp --smtp-host smtp.workshop.example \
  --smtp-user invitations@workshop.example --sender invitations@workshop.example
```

## Back up and restore

**For a copy every night, encrypted and on another machine, see [its own guide](nightly-copy.md).** What follows is one copy made by hand, for example before an update.

Schedule a short outage. If outgoing events are enabled, pause the reader and save its cursor with the backup. Use a fresh path on a local encrypted Linux volume outside the installation. The filesystem must allow anonymous temporary files (`O_TMPFILE`) and hard links, as ext4 does. Keep a protected copy on another machine.

```sh
sudo deploy/server/oiksys backup /root/workshop-01.tar.gz
```

This stops the services, checks the release against its Git archive, checks the required installation files and PostgreSQL page checksums, writes a cold archive and reads it back before publishing it. It then restarts the services. A power cut during writing leaves no partial archive to move or clean up. Run `start` if maintenance was interrupted. It includes both databases, sessions, the connections of agents, the exact source release, branding, certificates and secrets. **The archive is private and unencrypted.** Never email it, upload it to a ticket or put it in Git.

The versioned inventory records every archived path, owner, mode and file digest. Restore checks it again, including SHA-256 contents, the gzip checksum and PostgreSQL page checksums, before starting services. Keep a separate trusted record of `sudo sha256sum /root/workshop-01.tar.gz` and compare it on the recovery host before restoring. The inventory detects accidental loss and damage. An operator who can rewrite the archive can also replace its inventory. Rehearse a restore on an isolated host and verify records in both databases. A file check cannot prove the application's data was correct before the backup.

`restore -` takes the archive from a pipe instead of a file, without leaving it on the disk. The [nightly copy](nightly-copy.md#when-the-server-burns) comes back this way.

Only the complete cold archive is supported. It keeps the PostgreSQL cluster identifier and transaction numbers used by the [outgoing event cursor](contracts/oiksys-bff-event-outbox-v1.md#recovery). If the reader advanced after the backup, reconcile it with the restored registry before resuming. Once the restored counter passes the reader's transaction ID, a newer cursor can silently skip events.

A logical restore with `pg_dump` and `pg_restore` onto a new cluster can put new events behind an existing cursor. From schema 34, PostgreSQL rejects the copied checkpoint with `outbox_requires_physical_backup`, even with delivery off. Ignoring the error leaves the portal unable to start. Older dumps have no cluster identifier. The first upgrade also stops if the saved events or pruning cursor are ahead of the local transaction counter.

Leave a failed restore offline and restore the complete cold archive on an empty server. Never recreate the checkpoint by hand.

**When moving**, block traffic before the final backup and run `sudo deploy/server/oiksys stop` **after** it finishes. A backup restarts the services. Keep the old server offline during cutover, and once the new one works delete `/var/lib/oiksys-keys` in the old one: the keys of the people stayed there. On an empty server with the same prerequisites and hostnames, copy the trusted archive over a private channel, keep it mode 600 and run the same installer version that created the backup.

```sh
sudo deploy/server/oiksys restore /root/workshop-01.tar.gz
```

With `--close-pages`, the [tools of the team](#turn-them-off-and-on-again) come back off and with their pages closed, whatever the copy says.

The command refuses to overwrite an installation. If the terminal disconnects, reconnect and check `sudo deploy/server/oiksys status`. Wait for any maintenance in progress to finish.

After a **power failure during restore**, keep traffic blocked. If `/var/lib/oiksys` exists on the previously empty host, run `sudo deploy/server/oiksys start` and check the restored accounts. Otherwise repeat `restore` with the original archive. An interrupted extraction can leave a private directory named `/var/lib/.oiksys-restore-…` containing credentials. Once the operation has stopped, remove only the temporary directory you have verified belongs to that attempt. Never delete the installed directory.

If `restore` reports a startup failure, it takes the candidate down and frees the destination. Correct the cause and repeat `restore` with the original archive. It rebuilds the portal image from the archived release and needs network access to the pinned dependencies. Reconnect Serve or point the public names at the replacement. Verify the owner, a restricted user, a guest and a disabled user. A restore returns the access decisions and sessions **of people** to their state at backup time. Reapply later removals before reopening traffic.

**A restore ends every connection of an agent, also the good ones.** The archive cannot say who was cut after it was made. The connections end before the door answers anybody, also if the restore was interrupted and started again. Tell people that they have to connect their agents again.

**A restore also disconnects everybody from the programs that an application goes out to,** such as Plane, because the keys are in no copy. Whoever administers writes
again which account each person has, and each person connects. The command writes until what day and hour the copy knew of the keys. For the ones connected later, each person
looks in the other program for the ones called «OikSys» and deletes them. For the [company reader](#panel-de-anuncios-with-invented-figures)
the account assignments survive. Whoever administers reviews them and reconnects the company key.

## Update and return

If an older agency installation used Webs, keep its database and upload volume. [Returning to the earlier version](contracts/nexo-webs-v2.md) can reopen published links and make old keys usable again.

Use a maintenance window. Keep the old checkout available. For private access check [Serve and the installer version](#private-access-through-tailscale-serve). For public access verify that both names have A records pointing to this server and no AAAA records. Allow old IPv6 DNS entries to expire before switching. Check out the next reviewed commit, use its backup command on the running installation and then update. Archives made before the inventory was introduced need the original matching restore command. Make a fresh checked copy before upgrading.

```sh
git fetch origin
printf 'Reviewed commit ID? '
read -r revision
git switch --detach "$revision"
sudo deploy/server/oiksys backup /root/before-update.tar.gz
sudo deploy/server/oiksys update --applications
```

**`--applications` updates the installed applications of OikSys too, in the same closing:** the ones that this checkout brings with another package. Run it in a terminal and stay until it has asked.

1. With the company open it builds the image and says which applications change, from which version to which. **It asks about two of them by name, and without a «sí» each one stays as it is and the rest goes on:** one that is newer than the one of this checkout, because the older one may not understand what the newer one has saved, and one whose package is not the one that OikSys brought, because what your company changed in it would be lost. The second is also asked if the portal was updated alone more than once.
2. It says if you will not be able to go back with `rollback` afterwards. Then it asks for each application what [`update-app`](#update-an-application) asks. **Whatever is not a «sí» stops there, with nothing closed or changed.** So does a cut connection, and an application that now goes out for the first time, which needs `update-app` with its address. Update then without `--applications` and each application by itself.
3. From there on it goes on without you, as any update does. The portal and those applications start and are checked together.
4. **All of it stays, or all of it goes back:** if the portal or one of those applications does not start, the release of before returns with every application, its data and its permissions. After an interruption run `oiksys start` from the same checkout. It finishes in one of the two, and `oiksys status` says the release and the version of each application.

**If the order dies before it closes the company,** nothing has changed, and what it had prepared is thrown away. The next `start`, `update` or `rollback` says so and never installs it: give the order again. **Who enters each application is not touched.** A role that you add to `roles.json` or take out of it after answering, or while it updates, stays as you left it, also if the update goes back.

Applications of your own, with a name that OikSys does not bring, are not touched. Without `--applications` only the portal is updated.

**A later `rollback` changes the portal alone,** so the portal of before has to be able to read the applications of now. If it cannot, the order says so before its first question, and `rollback` refuses afterwards without closing anything. The way back is then to restore the copy made before the update, without what was saved since. This happens when you come from a release before 31 December 2026. It does not affect an update that fails: that one goes back by itself.

**First update from a release before [PR 68](https://github.com/JorgeMP-3/oiksys/pull/68).** The backup restarts the old release, which invalidates unopened links. After updating, resend unfinished invitations from **Administración**, one person at a time. For an owner who has never signed in, run `sudo deploy/server/oiksys resend`. Repeat any outstanding `recover` with the registered address. Tell recipients to open only the latest message. A rollback to that older version can invalidate unopened links again.

**Invitations and recoveries halfway through an update.** Links that nobody had continued still work after the update from a release before [PR 116](https://github.com/JorgeMP-3/oiksys/pull/116). The others answer «Este enlace ya no sirve»: resend them from the page of each person in **Administración**, or repeat `recover`. Do the same after a rollback to one of those releases, which does not open the newer links.

- An unopened link with less than 15 minutes left can stop working in an update too. Resend it.
- Whoever finishes during a rollback can read that the link no longer works when their account is already complete. They go in from the portal, with what they have just chosen.

**How long it is closed.** Once, for about two minutes: with `--applications` the installed applications go in the same closing. Measured on 31 December 2026, in an invented company with three of them and on a busy machine: the four orders one after another closed the portal four times, 95, 40, 57 and 40 seconds, 232 in all, and `update --applications` once, 108. An application that does not end when it is told to is waited for ten seconds. Nothing that was saved is lost.

**What people read meanwhile.** Whoever opens the portal or the sign-in reads «OikSys se está actualizando. Esta página vuelve sola en un minuto», and the page that they had asked for comes back by itself. A program or an agent gets `503` with `Retry-After`. What somebody was saving in the instant of the closing gets `502`, because nobody knows whether it was saved. The door is the last to stop and the first to start, and while it changes there is no answer for about ten seconds. The first update from a release without this page still shows «502» until the new door starts, and a return to one shows it all the time.

The image builds before the outage. A startup failure after the switch triggers a return to the previous release. Check sign-in, the revision in the source link and the account list. To return manually, run `sudo deploy/server/oiksys rollback`. It swaps the two releases. **Running rollback twice puts the newer version back.** Updates keep the current and previous portal image tags. Docker's shared build cache is left alone.

**A release before the sign-in with the face does not know it.** After going back to one, whoever enrolled with the face cannot sign in until you update again or run `recover` for them. After a `recover` there, the key from before no longer works once you update again. Rollback retains data and additive database migrations. `update` and `rollback` also change the pinned images of PostgreSQL, Authentik and Caddy when only the last number of their version differs, such as PostgreSQL 18.4 and 18.7. The new images are downloaded before the outage. Any other difference stops with «Infrastructure versions differ» before anything changes, and needs a separate migration plan. For an incompatible data change, restore the pre-update archive on an empty server and account for work since the backup.

**Update that brings Authentik 2026.8.7 and PostgreSQL 18.7.** The installer of an earlier release refuses these images, so run `update` and `rollback` from the checkout of the new one. Going back loses nothing written since the update: both versions of Authentik have the same migrations and PostgreSQL reads the same files. Authentik then logs «Unsupported downgrade detected» once, and starts. Going back also brings back the published faults, so use it only until the cause is corrected. No index needs rebuilding.

**The list «Clientes» is the limit of every application** from the release that brings database migration 40. The first start writes in each list the clients that each role and person already reached, so nobody loses or gains one in an application, nor what is known of one. The log of **Administración** shows those changes as «La actualización del portal». **A rollback to a release before it gives back what was only taken from the list,** because that release does not look at it. Before you roll back, take those clients from each application too, and shorten any list of more than 500 clients: that release cannot read it, and closes «Clientes» to whoever has it. **The lists are not written again when you update a second time.** What is given in an application meanwhile, also after an update that fails and returns by itself, needs its client in the list: the command says so when it goes back, and afterwards **Administración** says, under the people, which roles and people have a client in an application that is not in their list. Whoever was given **Todos los clientes** in an application has then those of their list, and **Administración** names them only if that list is empty.

**The door for agents** stays as it was, and an update disconnects nobody. The images of the connector are kept like those of the portal. An update does not open the door, and a company installed before it existed goes on with it closed until you run [`open-agents`](#the-door-for-agents). A rollback to a release without the door closes it and says so. When you return to one that has it, the door opens again at its name and everybody connects their agents again. A rollback to one with the door and without what is known of a client, or without the questions between areas, keeps every agent connected: they stop finding those tools, and have them back with the next update.

**[The tools of the team](#turn-them-off-and-on-again)** stay on or off, as they were. With them off, a rollback to a release without `tools-off` closes the published pages as well, and says so. They open again when you return to one that has it.

If a migration differs from the recorded database history, setup names the changed SQL file and stops. Restore the original file in the release and put the intended change in a new migration. Leave the database fingerprints intact.

### Keys of Webs, when Plane is connected

Historical instructions for installations still running Webs v1. The current version refuses every upload. This applied once, on the update that brought database migration 36. Without Plane or without Webs there is nothing to do.

From then on a key publishes only while the person who made it may publish, and what Plane says of that person is kept from the last time they used the portal with Plane connected. The update starts with nothing kept. **Until that person connects Plane, their key answers 401** if the web belongs to a Plane project or either read or publish permission depends on Plane. **Signing in without connecting Plane does not bring it back.** Owners' keys keep working. For a web without a project, other keys keep working without a pause only when OikSys grants **both read and publish** locally, by role or by name.

1. **Before.** Ask the portal's database who made each key in use, and whether its web belongs to a project. Tell those people the day and the hour. Stop what publishes by itself, or expect it to fail until step 2.

   ```sql
   SELECT w.slug AS web, COALESCE(NULLIF(i.name, ''), k.maker) AS made_by, w.project_id IS NOT NULL AS in_a_project
   FROM webs w
   CROSS JOIN LATERAL (SELECT COALESCE((SELECT a.actor_id FROM webs_admin_audit a
     WHERE a.web_id = w.id AND a.action = 'publish_token_rotated' ORDER BY a.id DESC LIMIT 1), w.created_by) AS maker) k
   LEFT JOIN identities i ON i.user_id = k.maker
   WHERE w.publish_token_hash <> '' ORDER BY made_by, web;
   ```

2. **After.** Each of them signs in and presses «Conectar con Plane». Then publish once with each key: the same one has to work.
3. **If somebody cannot,** an owner, or somebody else who may publish, opens that web, «Clave de publicación», and generates another. The earlier one stops, so put the new one where the publication runs.

The answer to a refused upload says which of these it is: `token_waits_for_plane` is step 2 and `token_without_permission` is step 3, with a sentence in Spanish.

## Rehearse without public DNS or outgoing mail

See the [measured installation, network checks and browser screenshots](installation-rehearsal.md).

This installs a whole company to try it, with invented names, mail that never leaves the server and a certificate that only you trust. Use an empty Docker host that can be thrown away. **Everything in it is for tests**: put no real person, client or password there.

Two machines take part, and they can be the same one. The **server** runs the installation. The **computer** has the browser.

### 1. Install

On the server, from the root of the repository. `--lab` asks for no mail relay and needs nothing in the public DNS. It accepts names ending in `.test`, as here, or the name of one machine in Tailscale with several ports. With that one the lab opens on a phone, and its steps are others: [Open a lab on a phone through Tailscale](tailnet-lab.md). The invented company has its logo in the repository.

```sh
sudo deploy/server/oiksys install portal.workshop.test id.workshop.test \
  "Taller Azul" owner@workshop.test deploy/server/test/workshop.svg \
  --owner-name "Olga Ejemplo" --lab
sudo python3 deploy/server/test/boundary.py
```

To try [the door for agents](#the-door-for-agents) too, add `--agents agents.workshop.test`, and that name in the next step. The program of the agent has to trust the certificate of step 3: `NODE_EXTRA_CA_CERTS=lab-ca.crt` for Claude Code and `SSL_CERT_FILE=lab-ca.crt` for Codex. A lab in Tailscale does not need it.

Type `owner@workshop.test` again when it asks for the owner's address. It is the only question. The first installation downloads the images and prepares the accounts database, which takes [several minutes](installation-rehearsal.md#resources). The terminal names each step when it begins and, when a step writes nothing for 30 seconds, says «Sigue en marcha». It ends with a line that starts with `Portal https://portal.workshop.test`. The second command checks the certificates, the public routes and the published ports.

### 2. Names

No DNS server knows those names, so the computer needs them in its hosts file: `/etc/hosts` on Linux and macOS, `C:\Windows\System32\drivers\etc\hosts` on Windows. Write the address at which the computer reaches the server, or `127.0.0.1` if they are the same one. Ports 80 and 443 of that address have to be the server's.

```text
192.0.2.10  portal.workshop.test id.workshop.test
```

### 3. Certificate

Caddy signs the certificates of the lab with an authority of its own, made during the installation. Copy only its public certificate, which is not secret, and leave everything else of that directory on the server.

```sh
sudo cat /var/lib/oiksys/caddy/caddy/pki/authorities/local/root.crt > lab-ca.crt
```

From the computer, check the names and the certificate together before opening the browser. It has to answer `200`.

```sh
curl --cacert lab-ca.crt -s -o /dev/null -w '%{http_code}\n' https://portal.workshop.test/auth/metodos
```

Trust it only in a browser profile that you can throw away.

- **Firefox**, on any system: create a profile in `about:profiles`. In its settings, search for **certificates**, open **View Certificates → Authorities → Import**, choose `lab-ca.crt` and tick the option for websites.
- **Chrome or Chromium on Linux**: `certutil`, in the package `libnss3-tools`, adds it for the current user. `-D` instead of the last three options takes it away again.

  ```sh
  mkdir -p ~/.pki/nssdb
  certutil -d sql:$HOME/.pki/nssdb -L >/dev/null 2>&1 || certutil -d sql:$HOME/.pki/nssdb -N --empty-password
  certutil -d sql:$HOME/.pki/nssdb -n oiksys-lab -A -t C,, -i lab-ca.crt
  ```

A new installation makes another authority. Take the old one away and repeat this step.

### 4. Mail

Every message of the lab stays in Mailpit, a private inbox on the server with no published port. Stopping the installation or making a backup empties it, so open the links before, or send them again. On the server, read the last message for an address:

```sh
INBOX=$(sudo docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' oiksys-mailbox-1)
curl -s "http://$INBOX:8025/view/latest.txt?query=to:owner@workshop.test"
```

To see the inbox in the browser of the computer instead, open a tunnel with that address and your SSH destination, keep it open and visit <http://127.0.0.1:8025/>.

```sh
ssh -N -L 127.0.0.1:8025:INBOX_IP:8025 user@lab-server
```

### 5. People and the first application

Open the owner's link in the prepared browser and follow [First account and invitations](#first-account-and-invitations). Invite the rest of the invented people with other `.test` addresses. Their messages reach the same inbox, one link for each. Use a separate profile or private window for each person, because a browser keeps one session. Any TOTP application works. Without a phone, **Copiar la clave**, under the QR code, copies the key for one on the computer.

Then install [Citas](#citas-the-first-application) and try it with somebody who has the permission and somebody who does not.

### 6. Afterwards

`sudo deploy/server/oiksys stop` frees the memory and keeps everything. When you finish, throw the server away and take the names, the certificate and the profile off the computer.

### Automated rehearsals

Instead of the steps from 2 on, a test can go through the whole of it in Chromium. Leave the first invitation unused and run the following on the server.

```sh
sudo node deploy/server/test/accounts.mjs --recovery
```

The last command needs the repository's test dependencies and Chromium installed for the test user, as in the [README](../README.md#test-it). Use a fresh lab once per run. It checks matching login errors, sets the lab counter to its limit, checks the refusal and the operator report, and then checks access from an unaffected network. It restarts delivery before opening the owner's first invitation, the employee and guest invitations, and a guest recovery message. In each case it uses the original link. The owner adds the first client from Inicio, sees it in both pages and writes and confirms a first text without changing permissions. A new team member sees no clients. It consumes the invitations, sets randomly generated passwords in memory and writes screenshots under `test-results/install/`. It never displays the credentials. The separate boundary check verifies certificates with Caddy's local CA and checks public routes and published ports.

**Use `--recovery` only on a disposable lab host.** It removes the owner link in the test database, stops the services, backs up, restores into an empty directory, upgrades, rolls back and tries a broken release. At each step it checks another administrator, a guest and a disabled employee, and verifies that the owner’s withdrawn permission stays withdrawn. It interrupts recovery after delivery, stops and starts the server, checks the pending request and signs in with a replacement link. It then disables the owner in the database and recovers again after restart. A test process checks the first outgoing event after restore with the cursor from before the backup. The original data and private archive stay under `/var/lib/oiksys-test-*` until you dispose of that host. Omit the flag for the account checks alone.

To rehearse an update with more permissions, use a fresh disposable lab with the first invitation unused.
Run `sudo node deploy/server/test/accounts.mjs --update-app` with Chromium and `script` (util-linux).
It creates three appointments and adds Citas to Inicio and the client's page. It checks both pages with and
without read access and compares the appointments, permissions and permission history before and after.
It then cuts a second update before confirmation, recovers with `start`, accepts the new action and address
and grants the action for one client in Administración.

For the application rehearsal, use a fresh disposable lab and leave the first invitation unused. In place of the
account recovery drill, run

```sh
sudo node deploy/server/test/accounts.mjs --applications
```

It installs [the cuts test package](../deploy/server/test/cuts), opens it from the menu, checks two team accounts
and two clients, a guest, immediate revocation, isolation, slow and failed responses, application update, automatic
recovery from a failed data migration, a change of the company's name and of its word for clients, restart, backup and
restore, portal upgrade, rollback and retirement.
It moves the original installation and retains the private copy on the lab host.

For the sign-in with the face, also on a fresh disposable lab with the first invitation unused, run

```sh
sudo node deploy/server/test/accounts.mjs --face
```

[It](../deploy/server/test/face.mjs) uses a device that Chromium pretends, so it says nothing about what a real phone shows. The owner,
a member, a guest and an administrator enrol with the face and enter again. It then tries what has to be refused: a window left open
while another person opens their link, a device that has not looked at the person, a key of another company, one deleted by a
recovery and one of somebody taken out. Whoever has a browser that cannot finishes with a password and codes.

For [the problems people tell](contracts/oiksys-problems-v1.md), also on a fresh disposable lab with the first invitation
unused, run

```sh
sudo node deploy/server/test/accounts.mjs --problems
```

It needs WebKit too, and both names in the `/etc/hosts` of the lab, because WebKit takes no other way to them. A member tells one
from a phone, with a picture, and sends it again after losing the answer. The owner finds it in Inicio, answers and solves it, and
the member reads it. Another member, a guest and nobody read nothing. The pictures stay in `test-results/install/`.

After a change to Authentik, Caddy or the `login` service, run

```sh
sudo python3 deploy/server/test/cancel.py
```

on a lab. For a minute, four clients leave before their answer while somebody else asks for the sign-in page every
second. It fails if anybody waits more than 5 seconds or does not get the page. Run it with nothing else heavy on the
machine: its limit is a time.

For unattended checks on a shared machine, `cancel.py --night` reports the number of people who waited more than
five seconds and the slowest answer. The check fails if anyone does not get the sign-in page or the login service
logs a `WORKER TIMEOUT` or `SIGABRT` during the check.

To check the first requests after an idle spell, run this on a **disposable lab** with disk swap and writable
cgroup v2 memory and I/O controls.

```sh
sudo python3 deploy/server/test/cold-login.py
```

It restarts `login`, pages out its memory and slows reads from the swap disk for that container while it runs
`cancel.py --night`. The first full Python garbage collection used to read the preloaded application back into
memory and stop the process from reporting that it was alive. The same processes must now keep serving people.

For a quick check without starting services, run `python3 deploy/server/test/site.py` after installing the repository's Node.js dependencies. It generates an isolated installation, checks file permissions and builds the standalone pages.

For the rehearsal of [the door for agents](#the-door-for-agents), use a fresh disposable lab installed with `--agents`
and leave the first invitation unused. The three names have to lead to the lab from the lab itself, and both programs
have to be on it. They start with an empty configuration and talk to a model made for the test, so no account is needed.

```sh
sudo CLAUDE=/path/to/claude CODEX=/path/to/codex node deploy/server/test/agents.mjs --restore
```

The owner opens their account, connects Claude Code and Codex on the consent page and `whoami` answers each program with
the name of the owner. It ends one of them and checks that its next call and the renewal of its access are refused while
the others go on. With `--restore` it goes back to a backup made before that, kills the restore at four points, starts it
again each time and calls the door all along with the earlier connections. None of them may come back. With
`--close` it closes the door, is killed half way, and opens it again. With `--application` it also installs [Citas](#citas-the-first-application) and takes it away, and the door has to stay as it was. With `--removed` it
invites a second person, removes them with a page of consent open and presses it afterwards, which may not connect. With
`--context` both programs read what is known of an invented client, confirmed and not, until it is taken away from the person. With
`--requests` both ask the area of a second person, the agent of that person drafts, they approve it by hand, and both programs read the answer.

`sh deploy/server/test/door.sh` needs only Docker and checks, with the real Caddy, what the address of the agents lets through. `sh deploy/server/test/waiting.sh` does the same with what each door says during an update.
