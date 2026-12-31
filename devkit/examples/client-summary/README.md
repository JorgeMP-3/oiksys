# Example: list of clients

The simplest tool: it shows the clients each person can see, with `bff.my-clients`, which every company has. Look here for the states of a screen (loading, empty, no access, OikSys does not answer) and a test for each one. All the data is invented.

```sh
../../devkit preparar .
pnpm install --frozen-lockfile
pnpm dev
../../devkit comprobar .
```
