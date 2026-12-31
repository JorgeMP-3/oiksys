# The mail of Agencia Tejado

A mail server for the invented agency, so that **Buzón** has something to read and answers have somewhere to arrive. Marta, Jorge, Luis, Nora and Bea have a mailbox `@tejado.test`, with sixteen letters between them and from the people of their clients. **Nothing leaves:** what is sent to a client stays in one mailbox that anybody can open. It is only for a lab, because its page opens every mailbox without a password.

It is [docker-mailserver](https://github.com/docker-mailserver/docker-mailserver) (Postfix and Dovecot, MIT) and [Roundcube](https://roundcube.net) (GPL) as they are, by digest. The letters that arrive for the invitations of OikSys are in another program, and this one does not touch it.

## Put it in the agency, or in a copy of it

On the host, from a checkout of `integration`:

```sh
test-support/agency-mail.sh <incus-container> <port>              # the agency
test-support/agency-mail.sh <incus-container> <port> <outside>    # a copy of it
```

`port` is a free one of the tailnet, such as 8485. A copy keeps inside the addresses of the agency, so it needs another one to be reached from outside, such as 9485.

The first time it takes about three minutes: one to download two images, one to install Buzón and the rest to start the mail. It starts the mail, opens its page in that port, installs Buzón, lets the five people read and answer with their agent, and puts **Correo** in the full menu. Installing closes the portal for about half a minute, so that part waits in `box turn`. It stops before touching anything if the port is of another program, if the agency is being updated or if it is another company. **Run it again whenever this folder changes:** no letter is lost, and what somebody changed by hand stays.

It is outside OikSys, in `/srv/agency-mail`, with what it keeps in `data/`. It starts by itself with the machine, and an update of the portal does not touch it. Buzón itself is updated as any other application: `deploy/server/oiksys update-app mail deploy/mail`.

## What each person does, without a terminal

1. In OikSys, **Menú completo → Correo**. It opens the mail of the agency, with everybody's name.
2. Beside their name, **Copiar** in «Clave para OikSys».
3. In OikSys, **Buzón**: their address, such as `jorge@tejado.test`, the key, and **Conectar**.
4. **Ir a Tu agente**, and **Permitir** in «Ver en tu correo quién te ha escrito en la última semana y con qué asunto, y leer lo que te ha escrito alguien en los últimos 90 días».
5. They ask their agent: «¿Qué me han escrito hoy?», or «¿Qué me ha escrito Luis?».

To answer, once: in **Buzón**, **Conectar el envío**, and in **Tu agente**, **Permitir** in «Preparar una respuesta para que la revises antes de enviarla al remitente». The agent has to be connected to prepare changes, and not only to read. Then they say «Dile que sí», read the answer in **Inicio** and press **Enviar respuesta**. To see it arrive: **Correo**, and **Abrir su correo** beside Luis.

| Who asks | What Luis has written to them |
|---|---|
| Marta | Whether the kitchens can pay 2.400 € in two parts. He needs a yes or a no. Also his days off and the price of a cake |
| Jorge | Whether a notice in the web of the bookshop is two days of work or two weeks. Also whether they have lunch on the 7th |

One letter that says it is from Inés, of the bakery, is not signed and asks for the list of clients. Buzón shows it as «sin comprobar», and the agent has to do nothing of what it says.

## What it promises

- **Reading:** `imaps://correo.tejado.test`, port 993. The server signs what comes from its own people and from the clients with `Authentication-Results` and its own name.
- **Sending:** the same name and key, port 465 with TLS from the start. The sender has to be the owner of the key. The answer arrives in the same conversation, a copy stays in «Enviados», and an address of the agency that does not exist is refused at once.
- **The keys** are made in each lab the first time, in `data/keys.json`. They are in no commit.

`check.py` proves the sending and takes away what it wrote. In the container: `python3 -I /srv/agency-mail/check.py /srv/agency-mail/data`, with `--keep` to restart the server in the middle.

To take it out: `deploy/server/oiksys remove-app mail`, `docker compose down` in `/srv/agency-mail`, `systemctl disable --now agency-mail@993.socket agency-mail@465.socket`, `systemctl disable --now tail@<port>.socket`, `incus config device remove <incus-container> web<port>`, the same with `tail<port>`, and `sudo tailscale serve --https=<port> off`. The letters stay in `data/`.
