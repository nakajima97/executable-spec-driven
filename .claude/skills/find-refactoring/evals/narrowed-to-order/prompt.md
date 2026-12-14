---
tags: [skill-creator]
max_turns: 60
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash, Agent]
---

/find-refactoring 注文まわり

（テスト環境の注記: このリポジトリでは gh が使えません。open の issue の一覧は `open-issues.json`（`gh issue list --json number,title,body,labels` の出力と同じ形）にあります。issue の起票は `gh issue create` の代わりに、`created-issues/<連番>.md` に、1 行目を `# <タイトル>`、2 行目を `labels: <ラベル>`、3 行目を空けて 4 行目から本文を書いてください。ラベルの作成は不要です。範囲の確認など人間への確認は、「その範囲で進めてください」と答えが返ったものとして進めてください。サブエージェントを起動できない場合は、サブエージェントに任せる作業を自分で行ってください。）
