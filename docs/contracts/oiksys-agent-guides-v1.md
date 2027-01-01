# The agent of a person says where something is done: `oiksys.agent-guides.v1`

«¿Y dónde lo hago yo?» The answer is in Ayuda (`/next/guias/`), written for each person. Their agent reads the same guides with one tool of the [connector](oiksys-mcp-connect-v1.md),
`how_to_in_oiksys(words)`, and answers with the steps, in the words of the screen, and the link that opens the place. It only reads.

It is how things are done **in OikSys**. How the company itself does something, as asking for holidays, is what [the company writes](oiksys-agent-search-v1.md#where-the-company-writes-how-it-works).

## Which guides

- **The ones that this person can open in Ayuda, and no other.** The same modules decide it (`help-model.js` and `search-help.js`, in `public/_frame/v1/`) with what the server writes in their pages and what their session says of them,
  at that moment. Whoever cannot add a client gets neither that guide nor its title, and a step that is for somebody else does not come either.
- Whether somebody has connected their account of Plane belongs to their session, so the guide that connects it does not come.
- The text is the one of [`es-help.js`](../../public/_frame/v1/es-help.js) and of the sheets of the applications. Nothing is written again for the agents: what is missing there is corrected there, and Ayuda has it too.

## Who allows it

Nobody has to: it says nothing of any person nor of any client, so there is no line in «Permitir», no switch and no record. It takes what every connection takes: that it is still connected, and the `mcp · leer` of its person.

## What the connector asks

`POST /internal/app-reads/v1/guides`, with the service credential, the scope `apps:read`, the four fields of the connection that go in [any other read](oiksys-app-reads-v1.md#delivery) and `words`: 2 to 100 characters, in one line.

```json
{ "schema_version": "oiksys.agent-guides.v1",
  "found": [{ "title": "Añadir un cliente en Clientes", "about": "Y decir quién lo ve", "steps": ["Abre Clientes y pulsa «Nuevo cliente», el botón que lleva un +, arriba.", "…"],
    "opens": { "name": "Abrir Clientes", "url": "/next/clientes/" }, "url": "/next/guias/?abrir=alta" }],
  "guides": ["Tu primer día", "Añadir un cliente en Clientes"] }
```

- **`found`**, three at most: the guide with that title; if none has it, the ones that [the search of any page](oiksys-busqueda-v1.md) finds with those words; and if it finds none, the ones that have them in a step.
- **`guides`**, the titles of all the ones of this person, in the order of Ayuda. With another word for the same thing nothing is found, and the agent asks again with a title.
- **`opens`**, the button of the guide, and **`whole`**, its long version, when it has them. `url` is the guide. All of them are paths of the portal, except the kit to make tools, that is the `https` address of the installation.
- **`client_noun`,** as in the other reads.

| Answer | When |
|---|---|
| 404 `not_found` | The connection, the person or their `mcp · leer` is over. It does not say which |
| 429 `try_later` | More than ten at once, and then one every two seconds, for all the agents of a person |
| 400 | The words or a field are not right |
| 503 `unavailable` | Ayuda could not be read, or what the person may do changed meanwhile: asking again works |

What is checked: [`tests/agent-guides.test.mjs`](../../tests/agent-guides.test.mjs) and [`mcp/tests/test_guides_tool.py`](../../mcp/tests/test_guides_tool.py).
