#!/usr/bin/env bash
# Asks the user before commands that can deploy, cost money, change hosted data or make something public.
# Edit PATTERN to add more. Shared across projects via `copier update`. Tested in tests/cost-guard.test.js
# of the idea-to-prototype repo.
input=$(cat)
cmd=$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).tool_input.command||"")}catch{}})')
# A command word starts the line, or follows a separator, a space or a path (so ~/.fly/bin/flyctl counts).
S='(^|[;&|( /])'
PATTERN="${S}(fly|flyctl) +(deploy|launch|scale|secrets +(set|unset|import)|machine +(run|clone)|volumes +create|postgres +create|apps +destroy)"
PATTERN+="|${S}supabase +(projects +create|db +push|db +reset)"
PATTERN+="|${S}(vercel|netlify) +(deploy|--prod)|${S}vercel *($|[;&|])"
PATTERN+="|${S}npm +(publish|run +(deploy|release|publish)[a-z:-]*)"
PATTERN+="|${S}terraform +(apply|destroy)"
PATTERN+="|${S}gh +(repo +create|repo +edit .*--visibility|release +create)"
# This project: paid model calls (the Q&A evals with --yes, and ask). Re-grading saved results is free.
PATTERN+="|(evals:qa|qa-run\.js)[^;&|]*--yes|${S}(npm +run +ask|node +src/ask\.js)"
if printf '%s' "$cmd" | grep -Eq "$PATTERN"; then
  cat <<JSON
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"This may deploy, cost money, change hosted data or make something public. Check docs/deploy-and-cost.md before approving."}}
JSON
fi
exit 0
