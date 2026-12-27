import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(
    /googlesyndication|googletagmanager|google-analytics/,
    (route) => route.abort(),
  );
});
for (const locale of ["ja", "en"]) {
  test(`${locale}: static pitch, localized metadata and narrow layouts`, async ({
    page,
    request,
  }) => {
    const title = locale === "ja" ? "AIひとりサッカー" : "AI Solo Soccer";
    await page.goto(`/${locale}/ai-soccer/`);
    await expect(page.locator("h1")).toHaveText(title);
    await expect(page.getByTestId("soccer-pitch")).toBeVisible();
    await expect(page.getByTestId("soccer-steps")).toHaveText("0");
    const html = await (await request.get(`/${locale}/ai-soccer/`)).text();
    expect(html).toContain(title);
    expect(html).toContain('data-testid="soccer-pitch"');
    expect(html).toContain("WebApplication");
    expect(await (await request.get("/sitemap.xml")).text()).toContain(
      `/${locale}/ai-soccer`,
    );
    expect(
      (await request.get("/img/ai-soccer/180.png")).headers()["content-type"],
    ).toContain("image/png");
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      for (const button of await page
        .getByTestId("soccer-controls")
        .getByRole("button")
        .all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

test("uses shared Vuetify controls and theme colors while keeping pitch colors", async ({
  page,
}) => {
  await page.goto("/ja/ai-soccer/");
  const controls = page.getByTestId("soccer-controls");
  for (const button of await controls.getByRole("button").all()) {
    await expect(button).toHaveClass(/v-btn/);
  }
  await page.addStyleTag({
    content: `.v-theme--light {
      --v-theme-primary: 83, 50, 170;
      --v-theme-on-surface: 30, 35, 45;
      --v-theme-surface: 249, 248, 252;
    }`,
  });
  const start = controls.getByRole("button", { name: "学習開始", exact: true });
  await expect(start).toHaveCSS("background-color", "rgb(83, 50, 170)");
  await expect(controls.locator("h2").first()).toHaveCSS(
    "color",
    "rgb(30, 35, 45)",
  );
  const progress = controls.getByRole("progressbar", {
    name: "練習の進み具合",
  });
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await expect(progress).toHaveAttribute("aria-valuemax", "24000");
  await expect(
    page.getByTestId("soccer-pitch").locator("rect").first(),
  ).toHaveAttribute("fill", "#17634e");
  const fast = controls.getByRole("button", { name: "8倍", exact: true });
  await fast.focus();
  await page.keyboard.press("Enter");
  await expect(fast).toHaveAttribute("aria-pressed", "true");
  await expect(
    controls.getByRole("button", { name: "4倍", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await start.click();
  await expect
    .poll(async () => Number(await progress.getAttribute("aria-valuenow")))
    .toBeGreaterThan(0);
  await controls.getByRole("button", { name: "一時停止", exact: true }).click();
});

test("prioritizes playing and keeps learning internals behind one disclosure", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/ja/ai-soccer/");
  const controls = page.getByTestId("soccer-controls");
  const inspector = page.getByTestId("soccer-inspector");
  expect((await controls.boundingBox())!.y).toBeLessThan(
    (await inspector.boundingBox())!.y,
  );
  await expect(page.getByText("強化学習の実験", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: "練習中の得点率の推移" }),
  ).toHaveCount(0);
  await expect(
    inspector.getByText("ロボットの速さ", { exact: true }),
  ).toBeVisible();
  await expect(
    inspector.getByText("ボールの速さ", { exact: true }),
  ).toBeVisible();
  await expect(inspector.locator("[data-chosen=true]")).toHaveCount(0);
  const details = inspector.getByTestId("soccer-learning-details");
  await expect(details).not.toHaveAttribute("open");
  for (const label of [
    "直前の報酬",
    "ボールまでの距離",
    "ランダムに動く確率",
    "学習した行動数",
  ]) {
    await expect(details.getByText(label, { exact: true })).toBeHidden();
  }
  await expect(
    inspector.getByTestId("soccer-action-value").first(),
  ).toBeHidden();
  await controls.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(inspector.locator("[data-chosen=true]")).toHaveCount(1);
  await controls.getByRole("button", { name: "一時停止", exact: true }).click();
  await details.locator("summary").click();
  await expect(details).toHaveAttribute("open", "");
  await expect(details.getByTestId("soccer-action-value")).toHaveCount(5);
  await expect(
    details.getByTestId("soccer-action-value").first(),
  ).toBeVisible();
  await expect(details.getByTestId("soccer-steps")).not.toHaveText("0");
  await details.locator("summary").click();
  await expect(details.getByTestId("soccer-action-value").first()).toBeHidden();
  await page.screenshot({
    path: testInfo.outputPath("focused-phone.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("focused-desktop.png"),
    fullPage: true,
  });
});

test("actual worker starts, pauses, changes speed and resets; reload clears training", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect
    .poll(async () =>
      Number(
        (await page.getByTestId("soccer-steps").textContent())!.replaceAll(
          ",",
          "",
        ),
      ),
    )
    .toBeGreaterThan(10);
  await page.getByRole("button", { name: "8倍", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "8倍", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "学習再開", exact: true }),
  ).toBeVisible();
  const paused = await page.getByTestId("soccer-steps").textContent();
  await page.waitForTimeout(350);
  await expect(page.getByTestId("soccer-steps")).toHaveText(paused!);
  await page.reload();
  await expect(page.getByTestId("soccer-steps")).toHaveText("0");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect
    .poll(async () =>
      Number(
        (await page.getByTestId("soccer-steps").textContent())!.replaceAll(
          ",",
          "",
        ),
      ),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "もう一度遊ぶ", exact: true }).click();
  await page.waitForTimeout(250);
  await expect(page.getByTestId("soccer-steps")).toHaveText("0");
  expect(errors).toEqual([]);
});

test("reduced motion offers instant transfer tests without training or browser storage", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error("soccer must not save");
    };
  });
  await page.goto("/ja/ai-soccer/");
  await page
    .getByRole("button", { name: "応用10配置を試す", exact: true })
    .click();
  await expect(page.getByTestId("soccer-test-result")).toContainText("10");
  await expect(page.getByTestId("soccer-status")).toContainText("ひと巡り完了");
  await expect(page.getByTestId("soccer-steps")).toHaveText("0");
  await expect(
    page.getByRole("button", { name: "もう一度遊ぶ", exact: true }),
  ).toBeEnabled();
});

test("pauses on page visibility change", async ({ page }) => {
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "一時停止", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(
    page.getByRole("button", { name: "学習再開", exact: true }),
  ).toBeVisible();
});

test("pitch and controls remain usable in dark mode on a phone", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/ja/ai-soccer/");
  await expect(page.getByTestId("soccer-pitch")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "一時停止", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await page.screenshot({
    path: testInfo.outputPath("phone-dark.png"),
    fullPage: true,
  });
});

test("shows the robot icon and live decision readings that freeze when paused", async ({
  page,
}, testInfo) => {
  await page.goto("/ja/ai-soccer/");
  await expect(page.getByTestId("soccer-agent-icon")).toBeVisible();
  await expect(page.getByTestId("soccer-pitch").locator("text")).toHaveCount(0);
  const inspector = page.getByTestId("soccer-inspector");
  await expect(inspector).toBeVisible();
  await expect(inspector.getByTestId("soccer-action-value")).toHaveCount(5);
  await expect(inspector.getByTestId("soccer-action-value").first()).toHaveText(
    "—",
  );
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(
    inspector.getByTestId("soccer-action-value").first(),
  ).not.toHaveText("—");
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "学習再開", exact: true }),
  ).toBeVisible();
  const readings = await inspector.textContent();
  await page.waitForTimeout(300);
  await expect(inspector).toHaveText(readings!);
  await expect(inspector.locator("[data-chosen=true]")).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 900 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.screenshot({
    path: testInfo.outputPath("live-parameters.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "もう一度遊ぶ", exact: true }).click();
  await expect(inspector.getByTestId("soccer-action-value").first()).toHaveText(
    "—",
  );
});

test("shows body-relative controls and the robot heading", async ({ page }) => {
  await page.goto("/ja/ai-soccer/");
  const heading = page.getByTestId("soccer-agent-heading");
  await expect(heading).toBeVisible();
  const before = await heading.getAttribute("transform");
  const inspector = page.getByTestId("soccer-inspector");
  for (const label of ["前進", "後退", "左旋回", "右旋回", "加速しない"]) {
    await expect(
      inspector
        .locator(".soccer-inspector__compass")
        .getByLabel(label, { exact: true }),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(heading).not.toHaveAttribute("transform", before!);
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
});

test("keeps mobile play controls above observation and secondary tests", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/ja/ai-soccer/");
  const pitch = page.getByTestId("soccer-pitch");
  const controls = page.getByTestId("soccer-controls");
  const inspector = page.getByTestId("soccer-inspector");
  const tests = page.getByTestId("soccer-tests");
  expect((await pitch.boundingBox())!.y).toBeLessThan(
    (await controls.boundingBox())!.y,
  );
  expect((await controls.boundingBox())!.y).toBeLessThan(
    (await inspector.boundingBox())!.y,
  );
  await expect(tests).toBeVisible();
  expect((await inspector.boundingBox())!.y).toBeLessThan(
    (await tests.boundingBox())!.y,
  );
  await expect(page.getByText("練習中の得点率", { exact: true })).toBeVisible();
});

test("shows the recorded observation and preserves the selected observation tab while paused", async ({
  page,
}, testInfo) => {
  await page.goto("/ja/ai-soccer/");
  const inspector = page.getByTestId("soccer-inspector");
  const observation = inspector.getByRole("button", {
    name: "観測",
    exact: true,
  });
  await expect(observation).toBeVisible();
  await observation.click();
  await expect(inspector.getByTestId("soccer-observation")).toBeVisible();
  await expect(inspector.getByText("正面", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(inspector.getByTestId("soccer-observed-ball")).toBeVisible();
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "学習再開", exact: true }),
  ).toBeVisible();
  const position = await inspector
    .getByTestId("soccer-observed-ball")
    .getAttribute("transform");
  await page.waitForTimeout(250);
  await expect(inspector.getByTestId("soccer-observed-ball")).toHaveAttribute(
    "transform",
    position!,
  );
  await page.setViewportSize({ width: 320, height: 900 });
  await page.screenshot({
    path: testInfo.outputPath("observations-phone.png"),
    fullPage: true,
  });
  await inspector.getByRole("button", { name: "行動", exact: true }).click();
  await expect(
    inspector.getByLabel("5つの行動の評価", { exact: true }),
  ).toBeVisible();
});

test("resumes a paused test without returning to training", async ({
  page,
}) => {
  await page.goto("/ja/ai-soccer/");
  await page
    .getByRole("button", { name: "応用10配置を試す", exact: true })
    .click();
  await expect(page.getByTestId("soccer-status")).toContainText("実力テスト");
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await page.getByRole("button", { name: "テストを再開", exact: true }).click();
  await expect(page.getByTestId("soccer-status")).toContainText("実力テスト");
  await expect(page.getByTestId("soccer-steps")).toHaveText("0");
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await page.getByRole("button", { name: "練習へ戻る", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "学習開始", exact: true }),
  ).toBeEnabled();
});

const installSnapshotWorker = async (page: Page) => {
  await page.addInitScript(() => {
    const fixture = window as unknown as {
      soccerEmit: (
        snapshot: Record<string, unknown>,
        requestId?: number,
      ) => void;
      soccerCommands: Array<{ id: number; type: string }>;
    };
    fixture.soccerCommands = [];
    window.Worker = class {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: (() => void) | null = null;
      id = 0;
      constructor() {
        fixture.soccerEmit = (snapshot, requestId) =>
          this.onmessage?.({
            data: {
              type: "snapshot",
              snapshot: { ...snapshot, id: requestId ?? this.id },
            },
          });
      }

      postMessage(command: { id: number; type: string }) {
        this.id = command.id;
        fixture.soccerCommands.push(command);
      }

      terminate() {}
    } as unknown as typeof Worker;
  });
};

const playbackSnapshot = (mode: "basic" | "replay" = "basic") => ({
  id: 0,
  runId: 1,
  episodeId: 5,
  running: false,
  checking: false,
  mode,
  speed: 4,
  steps: 24_000,
  episodes: 200,
  exploration: 0,
  contacts: 10,
  bestAt: 3000,
  firstSuccessAt: 3000,
  world: {
    agent: { x: 30, y: 32, vx: 0, vy: 0, heading: 0 },
    ball: { x: 55, y: 32, vx: 0, vy: 0 },
    ticks: 120,
    contacts: 0,
    outcome: null,
  },
  history: [],
  test: { index: 0, total: 1, before: 0, after: 0, complete: false },
  decision: {
    action: 1,
    greedyAction: 1,
    exploring: false,
    values: [0, 1, 0, 0, 0],
    reward: 0,
    observation: [0.2, 0.1, 0.7, 0, 0, 0, 0, 0, 0.3, 0.2, 0.1, 0.4],
  },
  replay: {
    availableLearned: true,
    availableLastGoal: true,
    source: mode === "replay" ? "learned" : null,
    position: 1,
    duration: 4,
  },
  visual: { frames: [], collisions: [] },
});

for (const mode of ["basic", "replay"] as const) {
  test(`allows ${mode} resume after the training limit`, async ({ page }) => {
    await installSnapshotWorker(page);
    await page.goto("/ja/ai-soccer/");
    await page.getByRole("button", { name: "学習開始", exact: true }).click();
    await page.evaluate(
      (snapshot) =>
        (window as unknown as { soccerEmit: (s: unknown) => void }).soccerEmit(
          snapshot,
        ),
      playbackSnapshot(mode),
    );
    const name = mode === "basic" ? "テストを再開" : "再生を再開";
    await expect(page.getByRole("button", { name, exact: true })).toBeEnabled();
    await expect(
      page
        .getByTestId("soccer-inspector")
        .getByText("ランダムに動く確率", { exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name, exact: true }).click();
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as { soccerCommands: Array<{ type: string }> }
          ).soccerCommands.at(-1)?.type,
      ),
    ).toBe("start");
  });
}

test("observes the input used for the decision and hides motion when the preference changes", async ({
  page,
}) => {
  await installSnapshotWorker(page);
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  const snapshot = playbackSnapshot("replay");
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    snapshot,
  );
  await page.getByRole("button", { name: "観測", exact: true }).click();
  const ball = page.getByTestId("soccer-observed-ball");
  await expect(ball).toHaveAttribute("data-forward", "0.2");
  await expect(ball).toHaveAttribute("data-right", "0.1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (
            window as unknown as { soccerCommands: Array<{ type: string }> }
          ).soccerCommands.at(-1)?.type,
      ),
    )
    .toBe("end-replay");
  await expect(page.getByTestId("soccer-ball-trail")).toHaveCount(0);
  await expect(page.getByTestId("soccer-contact")).toHaveCount(0);
});

test("routes the two replay controls and clears them on reset", async ({
  page,
}) => {
  await installSnapshotWorker(page);
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  const snapshot = { ...playbackSnapshot(), mode: "training", test: null };
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    snapshot,
  );
  await expect(page.getByTestId("soccer-success-notice")).toBeVisible();
  await page.getByTestId("soccer-replay-learned").click();
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { soccerCommands: Array<Record<string, unknown>> }
      ).soccerCommands.at(-1),
    ),
  ).toMatchObject({ type: "replay", source: "learned", instant: false });
  await page.getByTestId("soccer-replay-last-goal").click();
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { soccerCommands: Array<Record<string, unknown>> }
      ).soccerCommands.at(-1),
    ),
  ).toMatchObject({ type: "replay", source: "last-goal", instant: false });
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    snapshot,
  );
  await expect(page.getByTestId("soccer-success-notice")).toHaveCount(0);
  const oldRequestId = await page.evaluate(
    () =>
      (
        window as unknown as { soccerCommands: Array<{ id: number }> }
      ).soccerCommands.at(-1)!.id,
  );
  await page.getByRole("button", { name: "もう一度遊ぶ", exact: true }).click();
  await expect(page.getByTestId("soccer-replays")).toHaveCount(0);
  await expect(page.getByTestId("soccer-success-notice")).toHaveCount(0);
  await page.evaluate(
    ({ snapshot: s, requestId }) =>
      (
        window as unknown as {
          soccerEmit: (value: unknown, requestId: number) => void;
        }
      ).soccerEmit(s, requestId),
    { snapshot, requestId: oldRequestId },
  );
  await expect(page.getByTestId("soccer-steps")).toHaveText("0");
  await expect(page.getByTestId("soccer-replays")).toHaveCount(0);
  await expect(page.getByTestId("soccer-success-notice")).toHaveCount(0);
});

test("shows each contact once and draws the recorded ball trail", async ({
  page,
}) => {
  await installSnapshotWorker(page);
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  const snapshot = playbackSnapshot("replay");
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    snapshot,
  );
  const contacted = {
    ...snapshot,
    visual: {
      frames: [
        {
          world: {
            ...snapshot.world,
            ball: { ...snapshot.world.ball, x: 50 },
            ticks: 116,
          },
          decision: snapshot.decision,
        },
        { world: snapshot.world, decision: snapshot.decision },
      ],
      collisions: [{ sequence: 1, tick: 120, x: 52, y: 32 }],
    },
  };
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    contacted,
  );
  await expect(page.getByTestId("soccer-contact")).toHaveCount(1);
  await expect(page.getByTestId("soccer-ball-trail")).toHaveAttribute(
    "points",
    "50,32 55,32",
  );
  await page.waitForTimeout(250);
  await expect(page.getByTestId("soccer-contact")).toHaveCount(0);
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    contacted,
  );
  await expect(page.getByTestId("soccer-contact")).toHaveCount(0);
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    { ...contacted, episodeId: contacted.episodeId + 1 },
  );
  await expect(page.getByTestId("soccer-contact")).toHaveCount(1);
});

test("announces the first success once its replay is ready", async ({
  page,
}) => {
  await installSnapshotWorker(page);
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  const snapshot = {
    ...playbackSnapshot(),
    mode: "training",
    test: null,
    checking: true,
    replay: {
      ...playbackSnapshot().replay,
      availableLearned: false,
      availableLastGoal: false,
    },
  };
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    snapshot,
  );
  await expect(page.getByTestId("soccer-success-notice")).toHaveCount(0);
  await expect(page.getByTestId("soccer-replay-learned")).toHaveCount(0);
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    {
      ...snapshot,
      checking: false,
      replay: { ...snapshot.replay, availableLearned: true },
    },
  );
  await expect(page.getByTestId("soccer-success-notice")).toBeVisible();
  await expect(page.getByTestId("soccer-replay-learned")).toBeEnabled();
});

test("uses complete 50-episode averages after older history is trimmed", async ({
  page,
}) => {
  await installSnapshotWorker(page);
  await page.goto("/ja/ai-soccer/");
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  const snapshot = {
    ...playbackSnapshot(),
    mode: "training",
    test: null,
    history: Array.from({ length: 200 }, (_, index) => ({
      episode: index + 101,
      goal: index >= 49,
      steps: (index + 101) * 100,
      contacts: 1,
    })),
  };
  await page.evaluate(
    (s) =>
      (
        window as unknown as { soccerEmit: (value: unknown) => void }
      ).soccerEmit(s),
    snapshot,
  );
  const chart = page
    .getByRole("region", { name: "練習中の得点率の推移", exact: true })
    .locator("polyline");
  await expect(chart).toBeVisible();
  const points = (await chart.getAttribute("points"))!.split(" ");
  expect(points).toHaveLength(151);
  expect(points[0]).toBe("0,88.4");
  expect(points.at(-1)).toBe("600,10");
});
