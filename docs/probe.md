# Test a live reload in Hero Lab

Use this diagnostic to check that Hero Lab loaded the current data files
and that changes on the Adjust tab reach In-Play. Use a disposable portfolio.

## Run the probe

Run `bun run probe` to build and simulate [Type20 Check](../diagnostics/probe.ts) alone. Install it with `bun run install --rule diagnostics/probe.ts`. This replaces `Type20-Check-DSL.user` and preserves the adjustment ID. Remove any old Type20 Fixed, Conferred or Draw test adjustments from saved test portfolios before updating.

1. Add **Type20 Check** under **Adjust → Spell Adjustments** on a disposable hero. The probe has two mock cards and never applies modifiers.
2. Select **Card 1** in the large menu, pick **Key** in the small suit menu and set the counter to **+1**. Set **Card 2** to **Hammer +2**. Switch back and forth to check that each card retains both values. Leave the Source and Duration fields alone. They contain the trace and the probe's saved state.
3. Enable the adjustment. Under **In-Play → Activated Abilities**, select a card and check its label. Check **Activate** and uncheck it to spend that card. Reopen the menu to see the remaining card. The closed menu can still display the previous selection.
4. Spend the other card and look for **2 USED**. Uncheck Type20 Check on Adjust to reset both uses while keeping the card settings.

## Verify a live reload

1. Enable **Develop → Enable Data File Debugging**. Save the test portfolio with Type20 Check off and **Adjust** visible. Ctrl+R can discard unsaved changes.
2. Press **Ctrl+R**. In **Develop → Floating Info Windows → Show Debug Output**, find the build marker printed by Bun. Changing the generated probe changes the marker.
3. Enable **Type20 Check**, then disable it. The expected snapshots are `10:10:10:OFF`, `01:01:01:ON`, then `00:00:00:OFF`. Each pair holds the load flag and checkbox state for First, Pre-levels and Render in order.

## Read snapshots automatically

If your automation host provides the `sky` window accessibility API, open one Hero Lab window and initialize the [reader](../tools/herolab-log.mjs) once per run. Call `verify()` after reload and after each click. Wait for each reading before advancing. The last call must return `PASS`.

```js
const { startProbeTest } = await import("./tools/herolab-log.mjs");
const verify = await startProbeTest(sky);
nodeRepl.write(await verify());
```

The reader checks the current build's **Source** text and appends changed snapshots to `output/herolab.log`. It never reads old log entries to pass a test. A hidden row or rapid toggles can cause missed readings. A custom Source value prevents reporting unless it starts with `T20:`. Source can be saved with a portfolio.

See the [developer forum's debug example](https://forums.wolflair.com/threads/generating-random-attributes-and-making-them-stick.67718/), [Quick Reload guide](https://hlkitwiki.wolflair.com/index.php?title=Data_File_Development_Process) and [state reference](https://hlkitwiki.wolflair.com/index.php?title=State_Context).
