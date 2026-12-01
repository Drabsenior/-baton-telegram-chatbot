# Matcher eval (Xenova/all-MiniLM-L6-v2)

Clock: 2026-12-02T10:00:00.000Z

**All: 101/112 correct, 7 clarified, 4 missed, 0 wrong (0.8s)**

## Bluebird Café (74 cases)

Correct 67 (91%) · clarified 5 · missed 2 · **wrong 0**

| Outcome | Message | Expected | Got | Top scores |
|---|---|---|---|---|
| clarified | are you guys still serving right now | open_now / hours | clarify [open_now, other] | open_now 0.53, menu 0.41, alcohol 0.37 · unfamiliar 0.00 |
| clarified | do you deliver to manchester | delivery | clarify [delivery, other] | delivery 0.43, takeaway 0.19, parking 0.17 · unfamiliar 0.57 |
| clarified | how long does breakfast take to come out | wait_time | clarify [wait_time, other] | wait_time 0.46, delivery 0.36, takeaway 0.33 · unfamiliar 0.00 |
| clarified | I'm coeliac, is there anything I can eat | allergens | clarify [menu, allergens, other] | menu 0.55, allergens 0.52, halal 0.33 · unfamiliar 0.00 |
| missed | my latte was lukewarm and took 20 minutes | complaint | no_match | offering 0.29, complaint 0.25, wait_time 0.24 · unfamiliar 0.32 |
| clarified | do you need any kitchen porters | jobs | clarify [jobs, other] | jobs 0.40, menu 0.17, catering 0.17 · unfamiliar 0.57 |
| missed | recommend me a good movie | no_match | clarify [reviews, other] | reviews 0.41, menu 0.22, custom_quote 0.15 · unfamiliar 0.42 |

## Abenezer Maregu (38 cases)

Correct 34 (89%) · clarified 2 · missed 2 · **wrong 0**

| Outcome | Message | Expected | Got | Top scores |
|---|---|---|---|---|
| clarified | show me something you built | portfolio / what_i_build | clarify [what_i_build, portfolio, other] | what_i_build 0.59, portfolio 0.54, timeline 0.40 · unfamiliar 0.00 |
| missed | can you give me a quote for a delivery app | custom_quote / rates | no_match | custom_quote 0.40, timeline 0.25, what_i_build 0.24 · unfamiliar 0.35 |
| missed | what sort of products has he shipped | portfolio / what_i_build | no_match | portfolio 0.28, what_i_build 0.26, timeline 0.21 · unfamiliar 0.85 |
| clarified | how quickly could he start | open_to_work | clarify [open_to_work, timeline, experience, other] | open_to_work 0.60, timeline 0.59, experience 0.51 · unfamiliar 0.00 |
