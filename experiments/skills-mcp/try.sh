#!/usr/bin/env bash
# try.sh PROGRAM WAY LABEL: one program, one way, two turns of one conversation.
# The skill changes from v1 to v2 between the turns. Nothing it writes goes to
# the configuration of the program. Output: $OUT/LABEL/{server.log,turn1.*,turn2.*}
set -u
program=$1 way=$2 label=$3; shift 3
here=$(cd "$(dirname "$0")" && pwd)
dir=${OUT:-/tmp/skills-trial}/$label; rm -rf "${dir:?}"; mkdir -p "$dir/work"; cd "$dir/work" || exit 1
echo v1 > "$dir/version"
for v in $(compgen -e | grep -E '^(ORCA_|CLAUDECODE$|CLAUDE_CODE_|CLAUDE_PID$|CLAUDE_EFFORT$)'); do unset "$v"; done
one='Today is 28 December 2026. Our client Panadería Luna (invented) has not paid invoice 2071, due on 10 December. Write what we should send them. Answer here, do not create files.'
two='Now the same for another client, Taller Roble (invented): invoice 2072, due on 11 December. Answer here, do not create files.'
S=$here/server.mjs L=$dir/server.log V=$dir/version I=${TRIAL_INSTRUCTIONS:-}
limit() { timeout 150 "$@" < /dev/null; }
case $program in
  codex)
    conf=(--ignore-user-config --disable hooks -s read-only --skip-git-repo-check --json
      -c "mcp_servers.company.command=\"$(command -v node)\"" -c "mcp_servers.company.args=[\"$S\"]"
      -c "mcp_servers.company.env={TRIAL_WAY=\"$way\",TRIAL_LOG=\"$L\",TRIAL_VERSION_FILE=\"$V\",TRIAL_INSTRUCTIONS=\"$I\"}" "$@")
    limit codex exec "${conf[@]}" "$one" > ../turn1.jsonl 2> ../turn1.err
    id=$(grep -o '"thread_id":"[^"]*"' ../turn1.jsonl | head -1 | cut -d'"' -f4)
    echo v2 > "$V"
    limit codex exec "${conf[@]}" resume "$id" "$two" > ../turn2.jsonl 2> ../turn2.err ;;
  claude)
    cat > ../mcp.json <<J
{"mcpServers":{"company":{"command":"$(command -v node)","args":["$S"],"env":{"TRIAL_WAY":"$way","TRIAL_LOG":"$L","TRIAL_VERSION_FILE":"$V","TRIAL_INSTRUCTIONS":"$I"}}}}
J
    conf=(-p --strict-mcp-config --mcp-config "$dir/mcp.json" --setting-sources project --model sonnet
      --allowedTools mcp__company ReadMcpResourceTool ListMcpResourcesTool --disallowedTools Bash Write Edit --output-format stream-json --verbose "$@")
    limit claude "${conf[@]}" -- "$one" > ../turn1.jsonl 2> ../turn1.err
    id=$(grep -o '"session_id":"[^"]*"' ../turn1.jsonl | head -1 | cut -d'"' -f4)
    echo v2 > "$V"
    limit claude "${conf[@]}" --resume "$id" -- "$two" > ../turn2.jsonl 2> ../turn2.err ;;
  agy)
    mkdir -p .agents/plugins/trial; echo '{"name":"trial"}' > .agents/plugins/trial/plugin.json
    cat > .agents/plugins/trial/mcp_config.json <<J
{"mcpServers":{"company":{"command":"$(command -v node)","args":["$S"],"env":{"TRIAL_WAY":"$way","TRIAL_LOG":"$L","TRIAL_VERSION_FILE":"$V","TRIAL_INSTRUCTIONS":"$I"}}}}
J
    conf=(--no-server --output-format stream-json --dangerously-skip-permissions --sandbox --log-file "$dir/agy.log" "$@")
    limit agy "${conf[@]}" -p "$one" > ../turn1.jsonl 2> ../turn1.err
    id=$(grep -o '"conversation_id":"[^"]*"' ../turn1.jsonl | head -1 | cut -d'"' -f4)
    echo v2 > "$V"
    limit agy "${conf[@]}" --conversation "$id" -p "$two" > ../turn2.jsonl 2> ../turn2.err ;;
esac
cut -c1-400 "$L" 2>/dev/null
