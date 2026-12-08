#!/usr/bin/env bash
# Asks the user before commands that can deploy, cost money or delete hosted data.
# Edit PATTERN to add more. Shared across projects via `copier update`.
input=$(cat)
cmd=$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).tool_input.command||"")}catch{}})')
PATTERN='(^|[;&| ])(fly|flyctl) +(deploy|launch|scale|machine +(run|clone)|volumes +create|postgres +create|apps +destroy)|supabase +(projects +create|db +push|db +reset)|npm +publish|terraform +apply'
if printf '%s' "$cmd" | grep -Eq "$PATTERN"; then
  cat <<JSON
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"This may deploy, cost money or change hosted data. Check docs/deploy-and-cost.md before approving."}}
JSON
fi
exit 0
