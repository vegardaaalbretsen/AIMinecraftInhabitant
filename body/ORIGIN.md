# Where this folder came from

This is a copy of [Mindcraft](https://github.com/mindcraft-bots/mindcraft) at commit
`a678dd2a9a63a701b5b6de41af6f2fc021310947` (14 December 2026, "Merge pull request #883"),
taken with `git archive` on 26 December 2026. Its MIT licence is in `LICENSE`.

## Changes made here

Every change to Mindcraft's own files is listed here, newest last.

1. `package.json`: every dependency pinned to the exact version that was installed on
   26 December 2026. Overrides pin the patched transitive packages (`prismarine-physics`,
   `protodef`). `postinstall` runs `patch-package --error-on-fail`, so a patch that does not
   apply makes `npm install` fail.
2. `patches/minecraft-data+3.97.0.patch` renamed to `minecraft-data+3.120.0.patch` with the
   same content. Mineflayer 4.39.0 needs `minecraft-data` 3.114.0 or newer, and only 3.115.0+
   has data for 1.21.11. The patch only touches 1.21.6 data and applies cleanly.
3. `.gitignore`: no longer ignores `package-lock.json`, which is now committed.
