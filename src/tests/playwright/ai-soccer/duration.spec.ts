import { expect, test } from "@playwright/test";

test.use({ channel: "chrome" });

test("real Chrome: 4x practice and normal-speed tests fit a short session", async ({
  page,
}, testInfo) => {
  test.skip(
    process.env.SOCCER_REALTIME_CHECK !== "1",
    "Explicit real-time acceptance run (about 12 minutes)",
  );
  test.setTimeout(900_000);
  await page.route(
    /googlesyndication|googletagmanager|google-analytics/,
    (route) => route.abort(),
  );
  await page.addInitScript(() => {
    const original = window.Worker;
    (window as unknown as { soccerTelemetry: unknown[] }).soccerTelemetry = [];
    window.Worker = class extends original {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        let previous = -100;
        this.addEventListener("message", ({ data }) => {
          if (data.type !== "snapshot") return;
          const s = data.snapshot;
          if (s.steps - previous >= 100 || !s.running) {
            previous = s.steps;
            (
              window as unknown as { soccerTelemetry: unknown[] }
            ).soccerTelemetry.push({
              time: performance.now(),
              steps: s.steps,
              contacts: s.contacts,
              bestAt: s.bestAt,
              running: s.running,
              mode: s.mode,
            });
          }
        });
      }
    };
  });
  await page.goto("/ja/ai-soccer/");
  const started = Date.now();
  await page.getByRole("button", { name: "学習開始", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "一時停止", exact: true }),
  ).toBeVisible();
  // Exercise interruption after replay learning has started, then return to 4x.
  await page.waitForTimeout(18_000);
  const pauseAt = Date.now();
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "学習再開", exact: true }),
  ).toBeVisible();
  const pauseLatencyMs = Date.now() - pauseAt;
  expect(pauseLatencyMs).toBeLessThan(1000);
  const pausedSteps = await page.getByTestId("soccer-steps").textContent();
  await page.waitForTimeout(250);
  await expect(page.getByTestId("soccer-steps")).toHaveText(pausedSteps!);
  await page.getByRole("button", { name: "8倍", exact: true }).click();
  await page.getByRole("button", { name: "4倍", exact: true }).click();
  await page.getByRole("button", { name: "学習再開", exact: true }).click();
  while (Date.now() - started < 660_000) {
    if ((await page.getByTestId("soccer-steps").textContent()) === "24,000")
      break;
    await page.waitForTimeout(15_000);
    console.info(
      `4x soccer: ${Math.round((Date.now() - started) / 1000)}s, ${await page.getByTestId("soccer-steps").textContent()} actions`,
    );
  }
  await expect(page.getByTestId("soccer-steps")).toHaveText("24,000");
  await expect(page.getByTestId("soccer-status")).toContainText("練習完了", {
    timeout: 15_000,
  });
  const practiceMs = Date.now() - started;
  expect(practiceMs).toBeGreaterThan(590_000);
  expect(practiceMs).toBeLessThan(660_000);
  // Replays remain pausable after the learning cap, and never train or score again.
  const episodeCount = await page.getByTestId("soccer-episodes").textContent();
  const replayStarted = Date.now();
  await page.getByTestId("soccer-replay-learned").click();
  await expect(page.getByTestId("soccer-status")).toContainText("再生");
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "再生を再開", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "再生を再開", exact: true }).click();
  await expect(page.getByTestId("soccer-status")).toContainText("練習完了", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("soccer-steps")).toHaveText("24,000");
  await expect(page.getByTestId("soccer-episodes")).toHaveText(episodeCount!);
  await page
    .getByRole("button", { name: "基本配置で試す", exact: true })
    .click();
  await expect(page.getByTestId("soccer-test-result")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("soccer-test-result")).toContainText("1 / 1");
  await page.getByTestId("soccer-replay-last-goal").click();
  await expect(page.getByTestId("soccer-status")).toContainText("再生");
  await expect(page.getByTestId("soccer-status")).toContainText(
    "基本配置のテスト完了",
    {
      timeout: 15_000,
    },
  );
  await expect(page.getByTestId("soccer-test-result")).toContainText("1 / 1");
  await page
    .getByRole("button", { name: "応用10配置を試す", exact: true })
    .click();
  await expect(page.getByTestId("soccer-status")).toContainText("実力テスト");
  await page.getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "テストを再開", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "テストを再開", exact: true }).click();
  await expect(page.getByTestId("soccer-status")).toContainText(
    "ひと巡り完了",
    { timeout: 125_000 },
  );
  const totalMs = Date.now() - started;
  expect(totalMs).toBeLessThan(1_800_000);
  const telemetry = await page.evaluate(
    () =>
      (
        window as unknown as {
          soccerTelemetry: Array<{
            time: number;
            contacts: number;
            bestAt: number | null;
          }>;
        }
      ).soccerTelemetry,
  );
  const firstContact = telemetry.find((sample) => sample.contacts > 0);
  expect(firstContact).toBeDefined();
  expect(firstContact!.time).toBeLessThan(45_000);
  await testInfo.attach("timing.json", {
    contentType: "application/json",
    body: JSON.stringify(
      {
        practiceMs,
        totalMs,
        pauseLatencyMs,
        replayAndTestsMs: Date.now() - replayStarted,
        telemetry,
      },
      null,
      2,
    ),
  });
  await page.screenshot({
    path: testInfo.outputPath("completed.png"),
    fullPage: true,
  });
  console.info(
    JSON.stringify({
      practiceSeconds: practiceMs / 1000,
      totalSeconds: totalMs / 1000,
      pauseLatencyMs,
    }),
  );
});
