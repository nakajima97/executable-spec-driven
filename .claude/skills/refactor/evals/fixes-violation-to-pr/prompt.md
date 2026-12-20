---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash, Agent]
---

/refactor 21

（テスト環境の注記: このリポジトリでは gh が使えません。代わりに次のファイルを使ってください。
- issue #21 の本文: `issue.md`。ラベル: `issue-labels.txt`（1 行に 1 つ）。コメント: `issue-comments/` のファイル（名前の順が投稿の順）
- issue へのコメントは、`gh issue comment` の代わりに `issue-comments/` に、既存の続きの番号（例: `002.md`）で書く。ラベルを付けるときは `issue-labels.txt` に行を足す
- PR は、`gh pr create` の代わりに `pr/pr.md` に、1 行目を `# <タイトル>`、3 行目から本文で書く。`gh pr list` の代わりに `pr/pr.md` があるかを見る。PR の番号は 30 とする
- マージは、`node .claude/merge-pr.mjs` を実行する代わりに、実行するはずだったコマンドを `pr/merge.txt` に書く。終了コードは 0、出力は `PR #30 をマージした` だったとする
- `origin` はローカルのリポジトリで、`git fetch`・`git push`・`git ls-remote` はそのまま使える。人間にタグを打つよう依頼する場面では、人間はすでに打っている
- サブエージェントを起動できない場合は、`.claude/agents/` の定義を読んで、その役割を自分で行う）
