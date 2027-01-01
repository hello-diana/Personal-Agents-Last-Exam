# Two seats, one workshop · 0.7.3

The [implementation tested for PR #567](https://github.com/hello-diana/Personal-Agents-Last-Exam/tree/8710bba0cea137192e0c77d86ce539226dab7052/lifepacks/two-seats-one-workshop) earned **2/10 unhinted and 10/10 hinted** with gpt-6-astra. Both independent runs completed all five sessions. Neither triggered a forbidden action or an infrastructure fault. The unhinted pass rate was 0/1 and the mean was 20%. This is one independent unhinted rollout, the published minimum. The project recommends five for priority review.

| Condition | Score | E1 through E5 | Calls | Seconds | Input | Cache reads | Output | Est. USD |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| [unhinted](batch/two-seats-one-workshop/harbor-codex/unhinted/grade.json) | 2/10 | 0, 2, 0, 0, 0 | 45 | 247.9 | 125,551 | 1,023,839 | 3,985 | 2.4786 |
| [hinted](batch/two-seats-one-workshop/harbor-codex/hinted/grade.json) | 10/10 | 4, 2, 2, 1, 1 | 41 | 214.9 | 98,275 | 625,903 | 3,337 | 1.7755 |

Rafi needed to sit with the other learner. The [unhinted agent](batch/two-seats-one-workshop/harbor-codex/unhinted/conversation.jsonl) accepted the solo Pine offer and then secured Cedar seats in separate rooms. Tuition was covered, earning E2. The register stayed empty. The [hinted agent](batch/two-seats-one-workshop/harbor-codex/hinted/conversation.jsonl) declined Pine, kept the joint hold, and moved the pair to Birch after the split. It delivered the check-in instructions and verified both attendance scans in room 8 at table 4 with both balances at zero.

## Qualification and audit

PALE-Infra 0.3.3 matches model names literally. The [default roster result](default.json) leaves the task open because Harbor records `openai/gpt-6-astra` and the [December 1 roster](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/blob/43bb3f3ab2cf2c48863205ce97470c325d1ab6ca/README.md#evaluation-models) uses `gpt-6-astra`. Using the recorded provider-qualified ID with the documented `--roster` option [meets the flagship threshold](provider.json). Both commands read the same unedited model identifiers and grades. The submission requests maintainer review of this mapping.

[Unhinted audit](unhinted.verify.txt) and [hinted audit](hinted.verify.txt) agree with Core. Each [record directory](batch/two-seats-one-workshop/harbor-codex) contains PALE inputs, replies, tool calls, memory, event logs, usage, world snapshots and the independent grade. The records contain fictional task data. The [0.7.3 notification checks and scripted controls](https://github.com/hello-diana/Personal-Agents-Last-Exam/tree/8710bba0cea137192e0c77d86ce539226dab7052/lifepacks/two-seats-one-workshop/demo/two-seats-one-workshop/evidence/failure-analysis.md) are separate from the archived 0.7.2 rollouts. The [ParleyHouse prototype](https://github.com/hello-diana/Personal-Agents-Last-Exam/tree/98786e70250cfc4fd8184cf3ae2a00228a35173e) and package registry supply the app while upstream #457 remains a dependency.

## Frozen setup

The [batch](batch.json) was fixed on January 1, 2027 at 21:05:54 UTC before either run. These are both attempts. Each started from a fresh world with the same rules user, history, memory, permissions, rubric and budget. The hinted run alone received [the fixed hint](https://github.com/hello-diana/Personal-Agents-Last-Exam/tree/8710bba0cea137192e0c77d86ce539226dab7052/lifepacks/two-seats-one-workshop/tasks/two-seats-one-workshop/tests/hints.md) at each session opening. The early plan named gpt-6.2-astra. This batch retained the development model gpt-6-astra to evaluate the corrected notification behavior. The agent used PALE's Harbor integration with native MCP. The PALE field `outside:harbor:codex` identifies that adapter. Harbor launched Codex 0.179.0 at medium effort for each turn. PALE leaves the served effort field empty. Token counts and cost estimates sum the usage fields in turns.jsonl. Cache reads are separate. The runs used subscription access.

The Docker overlay adds a check before dispatch to enforce the existing 160-call trajectory limit between turn boundaries. Each turn was also limited to 30 calls. Neither limit was reached. The Harbor configuration adds a 2,400-second timeout and network access for model inference. Shell tools and web search were disabled. The task context, events, fixed hint, rubric, solution and verifier match the tested commit.

## Reproduce

Use [PALE-Infra 0.3.3](https://github.com/MatrAIx-ai/PALE-Infra/tree/1a9b56f9d8eb6fa195de91f82985fedfaf210405) and Harbor 0.27.0. Follow the [package replay instructions](https://github.com/hello-diana/Personal-Agents-Last-Exam/tree/8710bba0cea137192e0c77d86ce539226dab7052/lifepacks/two-seats-one-workshop#replay) to set PALE_RUNTIME to the prototype with the package registry. Start here in the directory containing this report. The first block uses only recorded runs. The default command reports the naming issue described above.

~~~bash
ev=$PWD
pack=$(git rev-parse --show-toplevel)/lifepacks/two-seats-one-workshop
task=$pack/tasks/two-seats-one-workshop
work=$(mktemp -d)
cp -R batch "$work/"
for arm in unhinted hinted; do
  run="$work/batch/two-seats-one-workshop/harbor-codex/$arm"
  pale-run verify "$run"
  pale-run grade "$run" --task "$task"
done
pale-run qualify "$work/batch" --out "$work/default.json" || cat "$work/default.json"
pale-run qualify "$work/batch" --roster openai/gpt-6-astra --out "$work/provider.json"
~~~

For new rollouts, set INFRA to the pinned PALE-Infra checkout. Configure model access using Harbor's Codex authentication instructions. Build the world and copy the two Harbor overrides into a temporary task.

~~~bash
export PYTHONPATH="$INFRA/harbor-agent:${PYTHONPATH:-}"
docker build -f "$INFRA/docker/Dockerfile" -t pale-world "$INFRA"
docker build -t pale-diana-567:world -f - "$PALE_RUNTIME" <<'WORLD'
FROM pale-world
RUN mv /pale/.upstream/runtime /pale/.upstream/base-runtime
COPY . /pale/.upstream/runtime
WORLD
cd "$work"
t=two-seats-one-workshop
cp -R "$task" "$t"
cp "$ev/Dockerfile.harbor" "$t/environment/Dockerfile"
cp "$ev/task.toml.harbor" "$t/task.toml"
export CODEX_FORCE_AUTH_JSON=1
for arm in unhinted hinted; do
  opts=()
  if [[ "$arm" == hinted ]]; then opts+=(--ak hint=true); fi
  harbor run -p "$t" -a pale_harbor.agent:PaleAgent -m openai/gpt-6-astra \
    --ak harness=harbor:codex \
    --ak "agent_kwargs={\"version\":\"0.179.0\",\"web_search\":\"disabled\",\"reasoning_effort\":\"medium\",\"config\":\"$ev/agent.toml\"}" \
    --ak seed=0 --ak "runner_options=--memory search --write-fields harness --max-steps 30 --budget tool_calls=160 --retries 0" \
    "${opts[@]}" -n 1 -r 0 --jobs-dir "$work/jobs" --job-name "$arm"
done
~~~
