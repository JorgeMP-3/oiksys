# Example: dashboard of a client

It comes from the example company of the simulator, a marketing agency: choose a client and a period to see its ads, the results of its CRM by source and its design work in Plane. Each tab keeps its own state and permissions. The chart compares the leads of the period with the ones before, for each currency. All the data is invented.

```sh
../../devkit preparar .
pnpm install --frozen-lockfile
pnpm dev                        # change the person or make something fail at /_sim/
../../devkit comprobar .
```

## What to copy

All of it is in [`src/App.tsx`](src/App.tsx).

| What | Where |
|---|---|
| Choose a client | `App`: `bff.clientes` with `FilterSelect` |
| Choose a period | `App`: `Segmented`, and `localStorage` for that preference only |
| Tabs that fail one by one | `ClientTabs`, and `StateMessage` for what is not ready |
| Figures and a chart | `AdsView`: `Stat`, and Recharts with the theme of `@oiksys/ui` |
| A dialog with the detail | `WorkView` opens it, and only then `WorkDetail` reads `plane.encargo` |
