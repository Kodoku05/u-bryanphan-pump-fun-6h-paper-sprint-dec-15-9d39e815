# Replay evaluation

The process driver graded the published `src-calib` sample with 128,058 events. It reproduced both executions byte for byte. All tuning used the same sample, so these numbers can overstate performance on unseen coins.

| Official dev grade | First version | Selected strategy |
| --- | ---: | ---: |
| Net SOL | -3.840391784 | +11.200741032 |
| Fills | 394 | 462 |
| Qualifying distinct mints | 92 | 94 |
| Round trips | 152 | 94 |
| Maximum drawdown | 41.86% | 20.58% |
| Guardrails | Met | Met |
| Net SOL at double fees | -4.687681438 | +9.140650073 |

## Selection

The first version chased 32-slot momentum and added every 1.8 SOL of reserve growth. Buying selloffs alone also lost money. The selected strategy waits for at least five buyers in one slot with no wallet responsible for more than 60% of buying. It enters within 180 slots of creation, at least 4 SOL below the reserve peak. Adds require nonnegative slot flow and reserve at least as high as the previous rung. Purchases target up to 36% of equity per mint while reserving 56% of peak equity in cash when sizing new buys. It halves a position at 2x, trails by 27% and exits after 100 slots without a new price high.

The kit simulator gave the following approximate results when changing one setting at a time. Its failure draws and results differed from the official grade.

| Change | Net SOL | Max drawdown |
| --- | ---: | ---: |
| Selected settings | +10.34 | 22.1% |
| Four buyers | +7.43 | 28.2% |
| Six buyers | +8.57 | 18.7% |
| 3 SOL pullback | +8.00 | 27.2% |
| 5 SOL pullback | +6.23 | 23.7% |
| 20% stake | +7.93 | 22.9% |
| Require 1 SOL growth per add | +5.88 | 20.1% |
| Harvest at 1.7x | +7.06 | 23.1% |
| Harvest at 2.3x | +8.96 | 29.4% |

## Stress and participation

The official `--stress 10 --stress-jobs 2` run on strategy commit `6aa23d2` returned median **-3.75 SOL**, p10 **-4.16 SOL** and p90 **-0.76 SOL**. Nine of ten block surrogates lost money. The best earned 5.82 SOL. Three coins accounted for 63% of dev gains, and excluding them left a loss of 0.11 SOL. The strategy depends heavily on catching exceptional runs. The grader did not report individual surrogate drawdowns.

Seven consecutive 54,000-slot simulations starting at the first dev batch reset capital and included only coins created within each slice. They traded 24–31 distinct mints each and earned +2.94, -0.28, +1.29, -1.29, +2.50, +1.27 and +2.75 SOL. These slices overlap the tuning data. Small paced trades target 22 qualifying mints by slot 30,000. Sparse liquidity, transaction failures and abrupt price moves can still prevent either guardrail from being met.

Run from the committed repository with `KIT` pointing to the extracted competition kit.

```sh
node "$KIT/cli/makefun.mjs" grade-local --kit "$KIT" --bot "$PWD" --driver process --stress 10 --stress-jobs 2
```
