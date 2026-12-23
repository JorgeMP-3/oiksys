# Third-party notices

## Attachment transfer helpers

Portions of `plane_mcp/tools/_attachment_transfer.py` are adapted from:

- [makeplane/plane-mcp-server, attachments.py @ 952c7d2140](https://github.com/makeplane/plane-mcp-server/blob/952c7d2140/plane_mcp/attachments.py): private-address normalization, DNS pinning, bounded reads and redirect validation. The adaptation uses asynchronous HTTPcore and disables proxy environment routing.
- [babazulu/plane-mcp, client.py @ 9023eb9f9d](https://github.com/babazulu/plane-mcp/blob/9023eb9f9d/src/plane_mcp/client.py): ordered presigned multipart upload and completion flow. The adaptation uses the consenting person's Plane bridge and never forwards its credentials to storage.

## Work item duplication helpers

The label/state mapping in `plane_mcp/tools/_work_item_workflows.py` is adapted from
[ItsJennyFiggy/plane-mcp, tools.go moveWorkItem @ c7c5bb4979](https://github.com/ItsJennyFiggy/plane-mcp/blob/c7c5bb4979/internal/tools/tools.go).
The copy preserves the original work item and uses the person's native Plane bridge.

## Name lookup helpers

UUID/name/email lookup in `plane_mcp/tools/_names.py` is adapted from
[ItsJennyFiggy/plane-mcp, resolver.go @ c7c5bb4979](https://github.com/ItsJennyFiggy/plane-mcp/blob/c7c5bb4979/internal/tools/resolver.go).
The adaptation keeps exact case-insensitive matching, but scopes its cache to one
call and identity, checks ambiguity and never refreshes twice on a miss.

These components are licensed under the following MIT terms:

```text
MIT License

Copyright (c) 2025 Plane MCP Server Contributors
Copyright (c) 2026 babazulu
Copyright (c) 2026 ItsJennyFiggy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Plane Python SDK (plane-sdk)

`_extract_detail` in `plane_mcp/plane.py` adapts
[plane/errors/errors.py at 721061d6f0d0047e431dd5fed66920d31296ba2b](https://github.com/makeplane/plane-python-sdk/blob/721061d6f0d0047e431dd5fed66920d31296ba2b/plane/errors/errors.py).

```text
MIT License

Copyright (c) 2025 Plane Software, Inc

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
