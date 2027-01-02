# Progressive Tilt Haptics and fork README
Approved by the maintainer on 2027-01-02 for draft PR #2, v0.9.0. No merge or deploy authorized.
- README: explicit independent fork attribution, link upstream and list only fork additions, Polish collection, offline and optional network behavior, distinguish upstream APK.
- Classic and Czółko Tilt only; both directions, calibrated and smoothed eligible progress, 25% start. Pulses 12–32 ms, intervals 240–80 ms, linear. No amplitude control or new dependencies. Preserve verdicts and existing feedback (45 ms correct, [20,50,20] pass).
- Master Vibration gates independent default-on Progressive Tilt Haptics; persist preference with backward compatibility. Cancel progressive feedback when progress retreats, gesture locked/disarmed, phase changes, timeout, hidden, sensor missing or unmount. Avoid interrupting verdict feedback. No changes to thresholds or scoring. Physical interference/feel unverified; unsupported browsers remain playable.
