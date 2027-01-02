# v130 checkpoint (Jan 2, 2027) — SpO2 time-of-day layers
Mark: 3 daily SpO2 recordings too crowded; separately togglable layers.
- [x] Split single `spo2` layer into spo2Morning/spo2Midday/spo2Evening (existing series/colors), legacy saved `spo2` pref migrates to all three
- [x] Legend: 3 checkboxes in SpO2+HRV panel; hidden series: no line/points/tooltip rows; HRV untouched; axis stable
- [x] Tests updated + new toggle tests; 276/276 pass
- [x] v130 bump (index + sw), mobile bundle regenerated
- [ ] Push, verify live PWA v130, report URL + toggle how-to
- [x] RHR lag fix (Jan 2): seed-garmin stopped Dec 26 (59 bpm); Garmin pull Jan 2 added Dec27-Jan2 RHR/HRV/BB/sleep/SpO2avg (RHR 55,53,59,54,48,56,50; HRV 40,48,null,48,62,24,51); Jan2 stress null (partial day); tests 276/276; mobile bundle regenerated. Still unpushed with v130 — push both together after Mark approval, verify live v130.
