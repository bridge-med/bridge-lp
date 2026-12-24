#!/usr/bin/env bash
# 配信(deploy.yml)を起こし、終わるまで見届ける。
# bot の push(GITHUB_TOKEN)では deploy.yml が起きないので、ここから起こす。
# 起こせなかったとき・配信が失敗したときに、呼んだ定期実行を失敗にする(緑のままだと、公開されていないことに誰も気づけない)。
# 要るもの: GH_TOKEN(actions: write)と GITHUB_REPOSITORY
set -euo pipefail
since=$(date -u -d '30 seconds ago' +%Y-%m-%dT%H:%M:%SZ) # 機械どうしの時計のずれの分だけ、少し前から探す
gh workflow run deploy.yml --repo "$GITHUB_REPOSITORY" --ref master
for _ in $(seq "${WAIT_TRIES:-80}"); do
  sleep "${WAIT_SECONDS:-15}"
  run=$(gh run list --repo "$GITHUB_REPOSITORY" --workflow deploy.yml --event workflow_dispatch --branch master --created ">=$since" \
    --limit 1 --json status,conclusion,url --jq '.[] | "\(.status) \(.conclusion) \(.url)"') || run=""
  case "$run" in
    "completed success "*) echo "配信しました: ${run##* }"; exit 0 ;;
    "completed cancelled "*) echo "::notice::あとから来た配信に置き換わりました: ${run##* }"; exit 0 ;;
    "completed "*) echo "::error::配信に失敗しました。前の版が出たままです: ${run##* }"; exit 1 ;;
  esac
done
echo "::error::配信の結果を確かめられませんでした。Actions の Deploy to GitHub Pages を見てください"
exit 1
