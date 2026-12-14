# コーディング規約

<!--
導入するときに:
- このディレクトリを docs/coding-standards/ に置き、プロジェクトの規約を書く
- `/find-refactoring` は、このディレクトリの規約に従っていないコードを探し、規約ごとに issue を起票する
- docs/coding-standards/ を CODEOWNERS に入れる（例: `/docs/coding-standards/ @<owner>`）。規約が変わると起票される issue が変わるので、人間の承認なしには変えられないようにする
-->

## 書き方

- ファイルは分野ごとに分ける（例: `naming.md`・`error-handling.md`・`frontend.md`）
- 規約 1 つにつき見出しを 1 つ付ける。issue は「規約のファイル#見出し」で規約を指すので、見出しを変えると既存の issue のリンクが切れる
- 各規約には、守るべき状態と、その理由を書く。違反かどうかをコードを読んで判断できるように、良い例と悪い例を添える
- lint や型で機械的に検出できる規約は、ここに書くより lint のルールにする。issue にするのは、機械では検出できない規約

## 例外

規約に従わない箇所を例外として認めるときは、その箇所のコードにコメントで理由を書く。`/find-refactoring` は、例外だと書かれた箇所を違反として扱わない。

```ts
// 規約の例外（naming.md#真偽値の命名）: 外部 API のレスポンスの名前に合わせる
const flag = response.flag;
```

## 例

```markdown
## 真偽値の命名

真偽値の変数・プロパティは `is`・`has`・`can` で始める。名前だけで真偽値だと分かり、条件式が文として読めるため。

- 良い例: `isLoading`・`hasError`
- 悪い例: `loading`・`flag`
```
