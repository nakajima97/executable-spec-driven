# バックエンドの構成

<!--
導入するときに:
- このファイルを docs/architecture/backend.md に置き、プロジェクトの構成を書く。バックエンドは規模・フレームワーク・デプロイ先で構成が変わるので、決め打ちにしない
- 仕様の役割の置き場所に [仕様: …] を付ける（例: `openapi.yaml  # [仕様: API 契約]`）。同じ場所を .claude/gate.config.json の specPatterns にも入れる。ずれると保護されない
- docs/architecture/ を CODEOWNERS に入れる（例: `/docs/architecture/ @<owner>`）
- プロジェクトにない役割は、末尾の一覧に「なし」と書く
-->

<フレームワーク>。<分け方（モジュールごと、レイヤーごと など）>。

```
<ツリー図>
```

## 仕様の役割の置き場所

| 役割 | 置き場所 |
|---|---|
| API 契約 | <例: `openapi.yaml`。生成する場合は、生成元のファイルと生成した契約のファイル> |
| DB | <migration の置き場所。migration の生成元があればそれも> と ER 図（`docs/er-diagram.md`） |
| 受け入れテスト | <例: `**/*.int.test.ts`、`tests/Feature/`> |
| テストデータ | <例: ファクトリ・fixture の置き場所> |
| オラクル | <置き場所、または「なし」> |
| テストの設定 | <例: `vitest.config.ts`、`phpunit.xml`> |

- API 契約の生成: <コマンド。手で書く場合は「生成しない」>
- migration の生成: <コマンド。手で書く場合は「生成しない」>
- 単体テストは純粋関数だけに書く。ファクトリ・DB を使うテストは受け入れテストにする
