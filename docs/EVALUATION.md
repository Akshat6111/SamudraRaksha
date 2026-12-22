# Evaluation (filled in by ml/ scripts — never by hand)

Early exploration (21 Dec 2026, GitHub copy of NOAA buoys near South India / Sri Lanka, 131 buoys, 15 years, year held out, no currents):
median area needed to contain the buoy at 48 h — circle 4,148 km², AI without track 2,628 km², AI with last-24 h track 1,260 km².
These are exploration numbers only; Step 1.5–1.6 replaces them with the official test on 2019–2021 Bay of Bengal buoys
(27,231 cases from 66 buoys, none of them used for training).

<!-- baselines:start -->

## Step 1.5: baselines on the test split (2019–2021)

Written by `python ml/03_baselines.py`; do not edit by hand. Truth is NOAA drifting buoys, not missing boats. Currents are GLORYS daily means (no tides) and the forcing is historical, so live forecasts will do worse. Area = π × error², the circle searched outward from the forecast until the buoy is reached. Brackets are 95% intervals from resampling whole buoys.

**Wind fraction fitted on train buoys**

| Fit | Wind fraction (95%) | Buoy-hours | Buoys |
| --- | --- | --- | --- |
| one | 0.26% (0.13 to 0.39) | 502,724 | 253 |
| drogued | -0.30% (-0.41 to -0.20) | 260,607 | 195 |
| undrogued | 0.92% (0.72 to 1.13) | 242,117 | 222 |

**Checks:** of 27,231 test cases, 0 had a path leave the stored forcing box and 165 had a path cross land (no beaching rule). A 10-minute step instead of 1 h moves the 48 h position by 0.001 km (median of 500 cases, largest 0.02 km).

### Gate 1 bar

- On all test cases the bar is **3b**: median area 1,906 km² at 48 h.
- On cases with a past track, persistence needs 1,632 km² and 3b needs 1,908 km² (difference -275 (-489 to -2)).
- Persistence is better, so **the AI must also beat persistence** there.

### All test cases, all cases: 27,231 cases, 66 buoys

| Method | Lead | Median error, km | Median area, km² | 90th pct area, km² |
| --- | --- | --- | --- | --- |
| 1. Circle (stays at start) | 24 h | 20.3 (19.0 to 21.8) | 1,292 (1,139 to 1,494) | 6,552 (5,736 to 7,583) |
| 1. Circle (stays at start) | 48 h | 38.8 (36.4 to 42.0) | 4,725 (4,160 to 5,551) | 24,259 (20,813 to 28,404) |
| 1. Circle (stays at start) | 72 h | 56.9 (53.1 to 61.4) | 10,158 (8,870 to 11,827) | 50,838 (44,201 to 60,335) |
| 2. Current only | 24 h | 13.7 (13.0 to 14.3) | 587 (533 to 641) | 2,324 (2,136 to 2,507) |
| 2. Current only | 48 h | 25.3 (24.0 to 26.7) | 2,013 (1,815 to 2,242) | 8,121 (7,326 to 8,875) |
| 2. Current only | 72 h | 36.9 (35.0 to 38.8) | 4,276 (3,858 to 4,735) | 17,136 (15,385 to 18,752) |
| 3a. Current + windage | 24 h | 13.8 (13.2 to 14.5) | 603 (549 to 660) | 2,334 (2,157 to 2,505) |
| 3a. Current + windage | 48 h | 25.8 (24.5 to 27.1) | 2,087 (1,880 to 2,304) | 8,131 (7,407 to 8,803) |
| 3a. Current + windage | 72 h | 37.5 (35.6 to 39.3) | 4,417 (3,990 to 4,848) | 17,151 (15,571 to 18,569) |
| 3b. Current + windage by drogue state | 24 h | 13.3 (12.7 to 13.9) | 558 (504 to 609) | 2,244 (2,068 to 2,419) |
| 3b. Current + windage by drogue state | 48 h | 24.6 (23.3 to 25.9) | 1,906 (1,703 to 2,105) | 7,806 (7,089 to 8,426) |
| 3b. Current + windage by drogue state | 72 h | 35.6 (33.7 to 37.5) | 3,991 (3,565 to 4,416) | 16,718 (14,951 to 18,113) |

### All test cases, cases with a 24 h past track: 26,652 cases, 66 buoys

| Method | Lead | Median error, km | Median area, km² | 90th pct area, km² |
| --- | --- | --- | --- | --- |
| 1. Circle (stays at start) | 24 h | 20.2 (19.0 to 21.7) | 1,279 (1,131 to 1,483) | 6,491 (5,654 to 7,534) |
| 1. Circle (stays at start) | 48 h | 38.6 (36.2 to 41.8) | 4,674 (4,126 to 5,495) | 24,001 (20,568 to 28,176) |
| 1. Circle (stays at start) | 72 h | 56.6 (52.9 to 61.1) | 10,067 (8,803 to 11,711) | 50,551 (43,784 to 60,057) |
| 2. Current only | 24 h | 13.7 (13.0 to 14.3) | 587 (532 to 643) | 2,311 (2,122 to 2,492) |
| 2. Current only | 48 h | 25.3 (24.0 to 26.7) | 2,011 (1,810 to 2,242) | 8,083 (7,258 to 8,838) |
| 2. Current only | 72 h | 36.9 (35.0 to 38.8) | 4,272 (3,841 to 4,733) | 17,008 (15,318 to 18,661) |
| 3a. Current + windage | 24 h | 13.8 (13.2 to 14.5) | 602 (548 to 660) | 2,317 (2,137 to 2,491) |
| 3a. Current + windage | 48 h | 25.8 (24.5 to 27.1) | 2,087 (1,879 to 2,307) | 8,072 (7,349 to 8,735) |
| 3a. Current + windage | 72 h | 37.5 (35.6 to 39.3) | 4,417 (3,989 to 4,857) | 16,974 (15,478 to 18,458) |
| 3b. Current + windage by drogue state | 24 h | 13.3 (12.7 to 13.9) | 560 (504 to 610) | 2,235 (2,054 to 2,410) |
| 3b. Current + windage by drogue state | 48 h | 24.6 (23.3 to 25.9) | 1,908 (1,701 to 2,110) | 7,787 (7,045 to 8,422) |
| 3b. Current + windage by drogue state | 72 h | 35.6 (33.7 to 37.5) | 3,990 (3,562 to 4,427) | 16,658 (14,875 to 18,071) |
| 4. Persistence | 24 h | 11.2 (10.5 to 11.9) | 396 (348 to 443) | 1,933 (1,753 to 2,156) |
| 4. Persistence | 48 h | 22.8 (21.4 to 24.4) | 1,632 (1,436 to 1,877) | 9,684 (8,391 to 11,107) |
| 4. Persistence | 72 h | 38.0 (35.7 to 40.4) | 4,525 (4,006 to 5,133) | 27,403 (23,737 to 32,357) |

**All test cases: paired differences of median area, km²** (negative = smaller search area than the reference)

| Method − reference | 24 h | 48 h | 72 h |
| --- | --- | --- | --- |
| 1. Circle (stays at start) − 3a | 690 (543 to 884) | 2,638 (2,064 to 3,449) | 5,741 (4,440 to 7,420) |
| 2. Current only − 3a | -16 (-24 to -7) | -74 (-108 to -35) | -141 (-222 to -53) |
| 3b. Current + windage by drogue state − 3a | -44 (-65 to -25) | -181 (-263 to -104) | -425 (-608 to -245) |
| 1. Circle (stays at start) − 3b | 734 (580 to 935) | 2,819 (2,224 to 3,649) | 6,167 (4,814 to 7,869) |
| 2. Current only − 3b | 29 (9 to 49) | 107 (31 to 197) | 284 (98 to 480) |
| 4. Persistence − 3a | -206 (-256 to -152) | -455 (-656 to -198) | 108 (-383 to 698) |
| 4. Persistence − 3b | -164 (-218 to -103) | -275 (-489 to -2) | 535 (4 to 1,186) |

### Undrogued at start, all cases: 5,809 cases, 35 buoys

| Method | Lead | Median error, km | Median area, km² | 90th pct area, km² |
| --- | --- | --- | --- | --- |
| 1. Circle (stays at start) | 24 h | 21.4 (18.4 to 26.4) | 1,439 (1,058 to 2,188) | 6,225 (4,928 to 8,671) |
| 1. Circle (stays at start) | 48 h | 40.4 (34.9 to 50.1) | 5,124 (3,823 to 7,898) | 22,081 (17,099 to 30,392) |
| 1. Circle (stays at start) | 72 h | 58.5 (51.1 to 73.2) | 10,737 (8,197 to 16,817) | 45,221 (35,247 to 59,334) |
| 2. Current only | 24 h | 16.3 (14.6 to 18.0) | 834 (672 to 1,016) | 3,133 (2,593 to 3,819) |
| 2. Current only | 48 h | 30.4 (27.5 to 33.5) | 2,903 (2,371 to 3,523) | 10,945 (9,153 to 13,153) |
| 2. Current only | 72 h | 43.8 (40.4 to 48.5) | 6,029 (5,119 to 7,382) | 23,556 (19,675 to 28,042) |
| 3a. Current + windage | 24 h | 15.8 (14.2 to 17.4) | 785 (630 to 955) | 3,030 (2,509 to 3,642) |
| 3a. Current + windage | 48 h | 29.3 (26.4 to 32.5) | 2,691 (2,184 to 3,320) | 10,477 (8,824 to 12,336) |
| 3a. Current + windage | 72 h | 42.9 (38.7 to 46.2) | 5,776 (4,707 to 6,710) | 22,278 (18,758 to 26,413) |
| 3b. Current + windage by drogue state | 24 h | 15.0 (13.6 to 16.6) | 708 (577 to 871) | 2,887 (2,365 to 3,406) |
| 3b. Current + windage by drogue state | 48 h | 27.9 (24.5 to 31.0) | 2,453 (1,879 to 3,018) | 9,796 (8,059 to 11,837) |
| 3b. Current + windage by drogue state | 72 h | 40.5 (35.7 to 44.9) | 5,153 (4,014 to 6,340) | 20,619 (17,383 to 23,723) |

### Undrogued at start, cases with a 24 h past track: 5,716 cases, 35 buoys

| Method | Lead | Median error, km | Median area, km² | 90th pct area, km² |
| --- | --- | --- | --- | --- |
| 1. Circle (stays at start) | 24 h | 21.2 (18.2 to 26.2) | 1,410 (1,046 to 2,164) | 6,102 (4,823 to 8,510) |
| 1. Circle (stays at start) | 48 h | 40.1 (34.6 to 49.9) | 5,061 (3,771 to 7,808) | 21,561 (16,778 to 29,482) |
| 1. Circle (stays at start) | 72 h | 58.1 (50.8 to 72.6) | 10,622 (8,097 to 16,573) | 44,351 (35,086 to 58,536) |
| 2. Current only | 24 h | 16.3 (14.6 to 18.0) | 832 (667 to 1,015) | 3,122 (2,569 to 3,819) |
| 2. Current only | 48 h | 30.4 (27.4 to 33.5) | 2,898 (2,358 to 3,527) | 10,867 (9,048 to 13,106) |
| 2. Current only | 72 h | 43.8 (40.4 to 48.5) | 6,037 (5,119 to 7,379) | 23,518 (19,460 to 27,709) |
| 3a. Current + windage | 24 h | 15.8 (14.2 to 17.4) | 783 (631 to 956) | 3,018 (2,489 to 3,647) |
| 3a. Current + windage | 48 h | 29.3 (26.4 to 32.6) | 2,691 (2,183 to 3,330) | 10,438 (8,720 to 12,336) |
| 3a. Current + windage | 72 h | 42.9 (38.8 to 46.3) | 5,791 (4,721 to 6,738) | 22,257 (18,633 to 26,201) |
| 3b. Current + windage by drogue state | 24 h | 15.0 (13.6 to 16.7) | 711 (579 to 874) | 2,889 (2,365 to 3,408) |
| 3b. Current + windage by drogue state | 48 h | 28.0 (24.5 to 31.1) | 2,462 (1,881 to 3,044) | 9,804 (8,055 to 11,864) |
| 3b. Current + windage by drogue state | 72 h | 40.6 (35.8 to 45.0) | 5,179 (4,026 to 6,370) | 20,646 (17,406 to 23,738) |
| 4. Persistence | 24 h | 13.1 (11.3 to 15.4) | 542 (405 to 746) | 2,964 (2,213 to 3,833) |
| 4. Persistence | 48 h | 27.2 (23.1 to 32.4) | 2,331 (1,680 to 3,297) | 12,749 (8,905 to 18,512) |
| 4. Persistence | 72 h | 44.1 (38.9 to 51.9) | 6,116 (4,742 to 8,474) | 32,692 (24,067 to 45,996) |

**Undrogued at start: paired differences of median area, km²** (negative = smaller search area than the reference)

| Method − reference | 24 h | 48 h | 72 h |
| --- | --- | --- | --- |
| 1. Circle (stays at start) − 3a | 654 (291 to 1,310) | 2,434 (1,195 to 4,890) | 4,962 (2,548 to 10,515) |
| 2. Current only − 3a | 49 (7 to 83) | 212 (60 to 342) | 253 (0 to 766) |
| 3b. Current + windage by drogue state − 3a | -77 (-168 to 0) | -237 (-629 to 64) | -623 (-1,523 to 175) |
| 1. Circle (stays at start) − 3b | 731 (327 to 1,458) | 2,671 (1,233 to 5,390) | 5,584 (2,643 to 11,836) |
| 2. Current only − 3b | 126 (11 to 246) | 450 (8 to 962) | 876 (-131 to 2,231) |
| 4. Persistence − 3a | -240 (-408 to -64) | -360 (-982 to 377) | 325 (-1,026 to 2,345) |
| 4. Persistence − 3b | -169 (-373 to 49) | -131 (-930 to 810) | 938 (-944 to 3,442) |

### Start inside the demo box, all cases: 9,136 cases, 49 buoys

| Method | Lead | Median error, km | Median area, km² | 90th pct area, km² |
| --- | --- | --- | --- | --- |
| 1. Circle (stays at start) | 24 h | 26.0 (23.1 to 29.8) | 2,117 (1,671 to 2,797) | 9,826 (8,340 to 11,610) |
| 1. Circle (stays at start) | 48 h | 50.7 (44.9 to 58.5) | 8,071 (6,327 to 10,751) | 37,032 (31,459 to 44,012) |
| 1. Circle (stays at start) | 72 h | 75.5 (65.7 to 86.9) | 17,892 (13,555 to 23,733) | 79,259 (67,779 to 93,670) |
| 2. Current only | 24 h | 12.4 (11.2 to 13.5) | 486 (394 to 577) | 2,053 (1,611 to 2,448) |
| 2. Current only | 48 h | 23.1 (20.5 to 25.3) | 1,674 (1,321 to 2,018) | 7,088 (5,567 to 8,617) |
| 2. Current only | 72 h | 34.1 (30.0 to 37.4) | 3,664 (2,830 to 4,393) | 15,499 (12,549 to 18,269) |
| 3a. Current + windage | 24 h | 12.6 (11.5 to 13.8) | 500 (415 to 599) | 2,076 (1,657 to 2,408) |
| 3a. Current + windage | 48 h | 23.7 (21.0 to 25.8) | 1,759 (1,387 to 2,097) | 7,319 (5,836 to 8,515) |
| 3a. Current + windage | 72 h | 34.7 (31.1 to 38.0) | 3,788 (3,040 to 4,545) | 15,891 (12,838 to 18,387) |
| 3b. Current + windage by drogue state | 24 h | 12.1 (11.1 to 13.2) | 461 (384 to 551) | 1,997 (1,574 to 2,276) |
| 3b. Current + windage by drogue state | 48 h | 22.4 (20.0 to 24.7) | 1,577 (1,253 to 1,917) | 6,968 (5,478 to 7,913) |
| 3b. Current + windage by drogue state | 72 h | 32.9 (29.2 to 36.0) | 3,399 (2,673 to 4,066) | 15,542 (12,192 to 17,766) |

### Start inside the demo box, cases with a 24 h past track: 8,895 cases, 48 buoys

| Method | Lead | Median error, km | Median area, km² | 90th pct area, km² |
| --- | --- | --- | --- | --- |
| 1. Circle (stays at start) | 24 h | 25.9 (23.1 to 29.7) | 2,105 (1,670 to 2,768) | 9,785 (8,192 to 11,569) |
| 1. Circle (stays at start) | 48 h | 50.5 (44.9 to 58.2) | 8,019 (6,338 to 10,637) | 37,046 (31,326 to 44,091) |
| 1. Circle (stays at start) | 72 h | 75.3 (66.0 to 86.5) | 17,816 (13,686 to 23,485) | 79,408 (67,544 to 93,470) |
| 2. Current only | 24 h | 12.4 (11.3 to 13.5) | 485 (398 to 575) | 2,048 (1,615 to 2,423) |
| 2. Current only | 48 h | 23.1 (20.6 to 25.3) | 1,674 (1,328 to 2,005) | 7,137 (5,662 to 8,603) |
| 2. Current only | 72 h | 34.2 (30.1 to 37.5) | 3,672 (2,843 to 4,408) | 15,524 (12,726 to 18,271) |
| 3a. Current + windage | 24 h | 12.6 (11.6 to 13.8) | 499 (419 to 597) | 2,065 (1,662 to 2,375) |
| 3a. Current + windage | 48 h | 23.7 (21.2 to 25.8) | 1,762 (1,408 to 2,099) | 7,319 (5,907 to 8,473) |
| 3a. Current + windage | 72 h | 34.8 (31.2 to 38.0) | 3,802 (3,066 to 4,543) | 15,873 (13,094 to 18,312) |
| 3b. Current + windage by drogue state | 24 h | 12.1 (11.1 to 13.2) | 462 (389 to 547) | 1,994 (1,601 to 2,262) |
| 3b. Current + windage by drogue state | 48 h | 22.5 (20.1 to 24.7) | 1,590 (1,271 to 1,918) | 7,002 (5,566 to 7,890) |
| 3b. Current + windage by drogue state | 72 h | 33.0 (29.3 to 36.1) | 3,423 (2,702 to 4,093) | 15,637 (12,302 to 17,799) |
| 4. Persistence | 24 h | 11.6 (10.5 to 12.6) | 421 (347 to 495) | 2,155 (1,913 to 2,445) |
| 4. Persistence | 48 h | 24.7 (22.3 to 27.0) | 1,920 (1,567 to 2,289) | 12,140 (9,907 to 14,463) |
| 4. Persistence | 72 h | 44.6 (40.4 to 48.4) | 6,259 (5,115 to 7,372) | 39,030 (32,156 to 45,578) |

**Start inside the demo box: paired differences of median area, km²** (negative = smaller search area than the reference)

| Method − reference | 24 h | 48 h | 72 h |
| --- | --- | --- | --- |
| 1. Circle (stays at start) − 3a | 1,617 (1,166 to 2,317) | 6,312 (4,524 to 9,064) | 14,104 (9,736 to 20,090) |
| 2. Current only − 3a | -14 (-36 to -1) | -85 (-157 to -16) | -125 (-322 to 19) |
| 3b. Current + windage by drogue state − 3a | -39 (-78 to -6) | -183 (-323 to -31) | -389 (-727 to -73) |
| 1. Circle (stays at start) − 3b | 1,656 (1,210 to 2,358) | 6,494 (4,701 to 9,295) | 14,493 (10,126 to 20,456) |
| 2. Current only − 3b | 26 (-7 to 53) | 98 (-18 to 208) | 265 (-21 to 529) |
| 4. Persistence − 3a | -78 (-183 to 20) | 158 (-219 to 593) | 2,457 (1,325 to 3,692) |
| 4. Persistence − 3b | -40 (-137 to 61) | 330 (-50 to 769) | 2,836 (1,709 to 4,092) |

<!-- baselines:end -->
