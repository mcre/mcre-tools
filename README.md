# mcre-tools

https://tools.mcre.info の SSG フロントエンド、Lambda API、CDK インフラ設定一式。

## Requirements

- Node.js `>=24 <25`
- npm
- Python `3.13`
- AWS CLI
- AWS CDK CLI は npm devDependency の `cdk` を使う

## Setup

```sh
npm install
cd backend/cdk
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
```

## Development

```sh
npm run dev
npm run test:unit
npm run build
npm run preview
```

SSG は `vite-ssg build` で生成する。通常の `vite build` へは変更しない。検索エンジン/crawler が評価する主要成果物は build 後の `dist/index.html` と静的 HTML なので、dev server の表示だけではなく `npm run build` 後の `npm run preview` で CSS 込みの表示を確認する。

Vuetify 4 と `vite-ssg` の組み合わせでは、Critical CSS 抽出が CSS cascade layer を崩し、`dist/index.html` や preview 表示の CSS が壊れるリスクがある。このため `vite.config.mts` では `ssgOptions.beastiesOptions: false` を設定し、Critical CSS 抽出を無効化している。

## Quality Checks

```sh
npm run lint
npm run format:check
npm run type-check
npm run test:unit
npm run build
npm run e2e
npm run lambda:test
npm run cdk:synth:dev
npm run cdk:synth:prod
npm audit --omit=dev
```

## Scripts

- `npm run dev`: Vite dev server を起動する。
- `npm run dev:vite`: Vite dev server を直接起動する。
- `npm run type-check`: TypeScript と Vue SFC の型検査を行う。
- `npm run build-only`: SSG build のみを実行する。
- `npm run build`: 型検査後に SSG build を実行する。
- `npm run preview`: build 済みの `dist/` を `vite preview` で確認する。
- `npm run test:unit`: Vitest を 1 回実行する。
- `npm run test:once`: Vitest を 1 回実行する。
- `npm run e2e`: `npm run build` 後の `vite preview` に対して Playwright E2E を実行する。
- `npm run lambda:test`: Lambda の unittest を実行する。
- `npm run cdk:synth:dev`: `CDK_ENV=dev` で CDK synth を実行する。
- `npm run cdk:synth:prod`: `CDK_ENV=prod` で CDK synth を実行する。

## Frontend Rules

- 生成物は直接編集しない。`src/auto-imports.d.ts`、`src/components.d.ts`、`dist/`、aspida 生成物は設定や生成コマンドから更新する。
- `AutoImport` と `Components` plugin の対象は明示 import しない。Vue API、Vue Router API、`src/composables`、`src/utils`、`src/router`、`src/components` は自動解決を優先する。
- `vue-tsc` に必要な公開型は `import type` として残す。
- 近代化やコンポーネント分割で、既存のコンテンツ量、リンク、カード、制作物、デザイン密度を減らさない。

## Environment

フロントエンドは次の Vite 環境変数を使う。

- `VITE_DISTRIBUTION_DOMAIN_NAME`
- `VITE_API_DOMAIN_NAME`
- `VITE_OGP_DOMAIN_NAME`

CDK は `CDK_ENV` で環境を切り替える。

```sh
CDK_ENV=dev npm run cdk -- synth --all
CDK_ENV=prod npm run cdk -- synth --all
```

## Deploy

GitHub Actions は次の branch mapping で deploy する。

- `dev`: dev 環境
- `main`: prod 環境

初回だけ GitHub Actions 用 IAM Role が存在しないため、ローカルから十分な権限で CDK deploy する。

```sh
npm run cdk:deploy:dev
npm run cdk:deploy:prod
```

## License

see [LICENSE](./LICENSE)

`npm run build` は、配布するJavaScriptに含まれる依存ライブラリのライセンスを
Viteで収集し、上記LICENSEと合わせて `dist/licenses.txt` を生成します。
サイトの「ライセンスに関して」から確認できます。

## AIひとりサッカー

`/ja/ai-soccer`・`/en/ai-soccer` にある、円形エージェントが体当たりでゴールを学ぶツール。学習はページ内メモリだけに保持し、リロードやページ移動で初期化する。

- 物理は120Hz、行動選択は10Hz。練習は24,000行動までで、4倍速で約10分、8倍速で約5分。
- DQNは12入力→32 ReLU→5出力。Double DQNの3行動分の目標値、Huber損失、Adam（学習率0.0005）、経験再利用20,000件・バッチ32を使う。16件の経験とそれぞれの左右反転を同じバッチに入れる。512件から学習し、500更新ごとにターゲットを同期する。
- 近距離から始め、位置と向きが変わる配置を段階的に増やす。24,000行動内で学べるよう調整し、0〜2,999行動が近距離、3,000〜5,999行動が基本と中程度の変化、6,000行動以降が基本と広い変化の交互配置。広い配置の向きはボール方向から±120度とする。配置の乱数は学習から分離し、停止・倍速・途中テストで学習経路が変わらないようにする。
- 500行動ごとに探索なしで基本配置を確認する。得点したモデルを別の確認5配置で比較し、得点数、成功時の合計所要時間、基本配置の所要時間の順で選ぶ。応用10配置は練習やモデル選びに使わず、学習前後を同じ条件で比較する。
- 補助報酬は `0.99 × Φ(next) − Φ(current)`。ゴールでは次のポテンシャルと将来報酬をゼロにし、12秒の時間切れではリセット前の観測から将来報酬を推定する。
- ロボットは向きを持ち、前進・後退・左旋回・右旋回・加速なしで動く。観測は身体を基準としたボール・ゴールの位置、自己速度、ボールの相対速度、前後左右の壁までの距離。全体座標や絶対方位は入力せず、視野角の制限は設けない。
- ピッチ内のMDIアイコンに、正面を示す三角を添える。観察パネルは行動と観測図を切り替えられ、行動の評価と観測図には同じ判断時点の記録を使う。評価の数値・距離・報酬・探索率・行動数は詳細にまとめる。表示用の乱数や再推論は学習ループに加えない。
- 基本配置での初成功を案内し、選定モデルの成功場面と直前の得点を各1本、Worker内だけに保持する。30Hzの録画を通常速度で再生し、終了・中断後は元の練習やテスト結果へ戻って一時停止する。
- ボールの軌跡は直近0.8秒、接触位置の表示は150ms。動きを減らす設定では演出を省き、リプレイは結果のみ表示する。途中で設定が有効になった場合も再生を止める。
- 物理・学習・Worker制御は `src/features/aiSoccer/` に置き、描画は計算速度と切り離す。外部API・機械学習ライブラリ・保存領域は使わない。

```sh
# 物理、勾配、配置、録画、Worker制御、5 seedの学習成績を検証
npm run test:unit -- aiSoccer

# 通常のE2E。長時間の実測テストは既定でskipする
npm run e2e

# 実Chromeで4倍速の練習、2種類のリプレイ、通常速度のテストを通す（約12分）
SOCCER_REALTIME_CHECK=1 PLAYWRIGHT_PORT=4273 npm run e2e -- src/tests/playwright/ai-soccer/duration.spec.ts
```

実測テストは所要時間・停止応答・最初の接触と完了画面をPlaywrightの結果に保存する。既存E2Eには4173番固定のケースがあるため、全件検証には既定ポートを使う。
