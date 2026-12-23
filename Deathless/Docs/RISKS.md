# Technical risk register

Ordered by how much damage each could do.

| ID | Risk | Likelihood | Impact | Response | Find out in |
|---|---|---|---|---|---|
| R-1 | No Unreal machine is attached, so nothing in `Source/` outside `Logic` has been compiled, run or seen | Certain now | Blocks M0 | Run `verify.ps1` on a Windows PC with UE 5.9 and fix what it reports | M0 |
| R-2 | Sword animation at this standard cannot be written as code | Certain | Blocks M5 | About 125 clips are needed. Budget for an animator or motion capture; keep M1 and M2 independent of it | M1 |
| R-3 | Combat is correct but not fun | Medium | Fatal | Hold everything after M3 until strangers ask for another fight | M1 to M3 |
| R-4 | Late deflections conflict with hits that already landed | Certain | High | Uneven window, hit-stop cover; see [Architecture](ARCHITECTURE.md#open-questions-for-m1) | M1 |
| R-5 | Input arrives once per frame, so at 60 FPS timing is up to 17 ms coarse, a noticeable part of a 75 ms window | High | High | Measure end to end; add a latency setting; consider raw input on Windows | M1 |
| R-6 | Mouse and touch flicks are slower or less reliable than keys, making devices unequal | Medium | High | Judge on onset; compare success rates by device; allow per-device windows | M1 |
| R-7 | Variants look different but shift timing or miss blade contact | Medium | High | Decision A-5, plus an automated check of every variant's contact time | M2 |
| R-8 | Hit-stop breaks buffering or desynchronises sound | Medium | High | Decision A-4; test input during hit-stop | M3 |
| R-9 | Cel shading fights Lumen and temporal upscaling, giving shimmering outlines | Medium | Medium | Test the look early in a small scene before committing | before M5 |
| R-10 | "Pixel" and "smooth anime" treatments clash | Medium | Medium | Limit pixel effects to impacts and transitions; approve in motion | M5 |
| R-11 | 60 FPS missed because no minimum PC was defined | Medium | Medium | Agree the minimum spec before M5 | M4 |
| R-12 | Large binary files exceed the Git LFS allowance | Medium | Low | Check the account's limit before art arrives | M4 |
| R-13 | M3 must prove feel, but boxes cannot show body weight or varied animation | High | High | Commission or license a small test set before M3: 3 deflections, 2 counters, 3 enemy attacks, 1 stagger | M2 |
| R-14 | Players feel the adaptive director is cheating | Medium | High | It never touches damage, windows or a committed attack; log every choice with its reason | M2 |
| R-15 | The repository also holds an unrelated browser game | Certain | Low | Keep everything under `Deathless/`; move to its own repository when convenient | any time |
| R-16 | Phone touch, display and audio delay eats much of a 75 ms window | High | High | Measure on the Pixel 8; `InputLatency` shifts judging per device; add a calibration screen. Wireless earbuds need their own setting | M1 |
| R-17 | Thumbs cover the enemy's blade | Medium | High | Keep the fight in the upper middle on phones; test telegraphs with thumbs on the screen | M1 |
| R-18 | The phone overheats and slows down in a long session | High | Medium | Test 30 minutes, not 2; leave headroom at the start | M5 |
| R-19 | PC characters are too heavy for the phone, forcing a second asset set | Medium | High | Set the Android budget before art is commissioned; build detail levels from the same model | before M5 |
| R-20 | Cel shading or outlines rely on features the mobile renderer lacks | Medium | High | The early look test (R-9) must run on the Pixel 8 too | before M5 |
