Evidence for the review of pull request 12. Not for merging.

- `test_removed_checks.py`: seven cases of the base revision on behaviour that is still alive. They pass at `e8ac617`.
- `break_four.py`: breaks those four behaviours in a copy of the connector.
- `widgets-before-after.png`: the widgets of both versions, with the invented data of `mcp/web/widget-test.mjs`.

To repeat it, inside a container and from a clone of the reviewed commit:

```sh
mcp/build.sh oiksys-mcp:test
cp -r . /tmp/copy && python3 review/pr-12/break_four.py /tmp/copy/mcp
cd /tmp/copy && MCP_TEST_IMAGE=oiksys-mcp:test mcp/test.sh        # nothing fails
cp review/pr-12/test_removed_checks.py mcp/tests/                 # six of its seven cases fail
```
