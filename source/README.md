# Strength & Recovery

A mobile-first web app for running a strength and muscle-building programme alongside knee physiotherapy and a graded return to running. It tracks gym sessions (with supersets, reps in reserve and left/right work), physiotherapy, running intervals, clinical strength tests, body composition, recovery and, optionally, nutrition.

It runs entirely in the browser. There is no account and no server: your data is stored on the device you use, and you can back it up as a JSON file at any time.

> **Not medical software.** The app is a logbook. It does not diagnose, assess readiness for sport or change your rehabilitation. Physiotherapy exercises and running are only ever logged as prescribed.

## Current programme: 7 December 2026 – 13 January 2027

The plan restarted on Monday 7 December, with the split starting on Friday 11 December. Every gym day starts with legs, then one upper-body focus.

| Day | Session |
| --- | --- |
| Monday | Gym A: legs (heavy split squats, hamstring curls, left soleus), then chest, followed by rows, lateral raises and abs |
| Tuesday | Physiotherapy (step-up drivers, left banded split squats) |
| Wednesday | Gym B: legs (Romanian deadlifts, left hamstring and soleus endurance), then back, followed by chest press, rear delts and biceps |
| Thursday | Physiotherapy |
| Friday | Gym C: legs (single-leg leg press, left hamstring endurance, standing and left seated calf raises), then shoulders, arms and abs |
| Saturday | Recovery |
| Sunday | Running intervals & physiotherapy |

Built in:

- **Leg work unchanged by the split**: the same leg exercises, sets and rests as the 30 November plan, now first in every session. Left seated calf raises (soleus) every gym day and left hamstring endurance curls on Wednesday and Friday.
- **Upper body by focus day**, done as straight sets (no supersets), with each muscle getting a few more sets on another gym day so it is still trained at least twice a week. No leg extensions or overhead pressing unless a physiotherapist adds them.
- **Supersets** are supported if you add them in the programme editor (A1/A2): the logger moves you from A1 to A2 without a rest, then starts the pair's rest timer. The current plan has none.
- **Target RIR per exercise**, highlighted on the RIR buttons.
- **Left-only work** (left seated hamstring curl, left seated calf raise, left banded split squats) logged as left-leg sets; two-sided unilateral lifts log each leg separately.
- **Weeks 1–2 rules**: two working sets on heavy split squats, single-leg leg press and Romanian deadlifts, and about 3 RIR on lower-body work. Weeks 3–5 go to three sets where recovery permits. Until 20 December, upper-body sets stop about 2 reps short while you get used to the split; in weeks 3–5 the first chest, back and shoulder exercise has an optional fourth set. Week 6 (11–13 January) is the review week: loads are held steady.
- **Running ladder** (3 × 30 s up to 3 × 240 s, 30 s walks). The stage only changes when you record that your physiotherapist permitted it.
- **Weekly sets vs plan**: direct sets per muscle, legs counted per leg, against the planned sets (quads 6/6, hamstrings 9 left / 5 right, glutes 9, calves 9 left / 3 right, chest 9–10, back 9–10, side delts 9–10, rear delts 3, biceps 6, triceps 5, abs 6).

## Safety rules built into the code

Enforced in `src/lib/progression.ts` and `src/lib/session.ts`, and covered by unit tests:

- Weight increases are only ever **offered**, never applied, and only for gym programme exercises once every working set reaches the top of the rep range at the prescribed RIR with controlled technique.
- Physiotherapy exercises and running never receive suggestions to add weight, difficulty or a longer interval.
- Giving way, locking or new swelling show a clinical-review reminder. Shoulder logging includes an instruction not to push through new or worsening neurological symptoms.
- Symmetry results carry the caveat that they are exercise-specific and not a measure of knee stability or clearance to return to sport.

## Personal details stay off GitHub

This repository and its GitHub Pages site are public, so the code ships only the training programme. Body weight, medical context and clinical test results are **not** in the code. Load them on each device by restoring a private setup or backup file in **Settings › Your data › Restore backup**, or enter them in the app. Never commit backup files; `.gitignore` excludes the usual filenames.

## Upgrading saved data

Saved data is upgraded automatically the first time a new version opens, and a copy of the data from before the upgrade is kept in browser storage under `strength-recovery:pre-upgrade`.

- **From versions 2–4**: the plan restarts with week 1 on 7 December. Calendar moves, notes and links to logged sessions follow their dates, and the running stage is kept.
- **From version 3 (the split with supersets)**: the supersets become straight sets; everything else is kept.
- **From version 2 (full-body sessions, 30 November)**: Gym A, B and C are replaced by the split. Physiotherapy and running sessions, the running stage, calendar moves and notes, exercise set-up notes and every logged session are kept.
- **From version 1 (the October programme)**: the current sessions, dates and running stage are installed, calendar moves from the old plan are cleared, and every logged session, check-in, meal, photo and test result is kept. Exercises from the old programme stay in your history (Progress › Strength › Previous programme).

## Getting started

Requirements: **Node.js 20.19 or newer** (22 LTS recommended; `.nvmrc` pins 22) and npm.

```bash
cd source
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm test` | Unit tests (Vitest): progression and RIR rules, weeks 1–2 rules, the split's leg work and weekly sets, running stages, schedule, CSV, backup, upgrades from versions 1–4 and the plan restart |
| `npm run typecheck` | TypeScript project check |
| `npm run build` | Type-check, then production build into `source/dist/` |
| `npm run preview` | Serve the production build locally |

## Publishing to GitHub Pages

The site is served from the root of the `main` branch (Settings › Pages › Deploy from a branch › `main` / root). The built files live at the repository root and this source code lives in `source/`.

To publish a change:

```bash
cd source
npm run build
cp -r dist/* ..        # copy the built site to the repository root
cd ..
git add -A && git commit -m "Update app" && git push
```

Or, without the command line: build, then on github.com use **Add file › Upload files** and drag in the contents of `source/dist/`.

The build uses relative asset paths (`base: './'` in `vite.config.ts`) and hash-based routing (`#/workout`), so it works from any sub-path such as `https://<user>.github.io/gym/`.

**Install it on your phone:** open the site in Safari (iPhone) or Chrome (Android) and choose *Add to Home Screen*. It then opens full screen and works offline after the first visit (a small service worker caches the app; your data is never sent anywhere). After an update, close and reopen the app once to load the new version.

## Your data

- Stored in **this browser on this device** (localStorage; progress photos in IndexedDB). Not synchronised between devices.
- **Deleted if you clear site data or browsing data.** Settings › Your data can ask the browser to protect it.
- **Back up regularly:** Settings › Your data › *Download backup*. *Restore backup* replaces the current data and keeps one undo copy.
- **CSV exports:** exercise log (one row per set, with the prescription, superset position and programme week that applied), body and recovery, and nutrition.

## Repository structure

```
gym/
├── index.html, assets/, sw.js, …   Built site served by GitHub Pages
├── legacy/                          The original single-page Gym Tracker
└── source/
    ├── index.html                   App shell (development)
    ├── public/                      Icons, manifest, service worker, legacy app
    ├── src/
    │   ├── types.ts                 Data model
    │   ├── data/seed.ts             Programme, exercises, sessions, meals
    │   ├── data/content.ts          Safety and evidence text
    │   ├── lib/                     Pure, tested logic (progression, sessions, schedule, stats, backup…)
    │   ├── state/                   Store, router, rest timer, toasts, dialogs
    │   ├── components/              UI primitives, SVG charts, exercise card
    │   ├── pages/                   Dashboard, Workout, Calendar, Physio, Progress, Nutrition, Settings
    │   └── styles/app.css           Design tokens and styles
    ├── package.json
    └── vite.config.ts
```

## Evidence base

General training features follow the principles of the 2026 American College of Sports Medicine position stand, *Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews*: consistency, training all major muscle groups at least twice weekly, progressive overload, heavier loads for maximal strength, about 10 weekly sets per muscle for growth, no need to train to failure, and individualisation.

The split follows Ramos-Campo et al. (2024, *Journal of Strength and Conditioning Research*), a meta-analysis finding similar strength and muscle gains from split and full-body routines when weekly sets are equal, and Remmert et al. (2025), a meta-regression in which extra sets per session stopped adding detectable benefit at about 11 sets per muscle. Training the hamstrings and soleus every gym day reflects Maniar et al. (2022, *Sports Medicine*), a review in which both muscles opposed forward shear of the shin at the knee.

Rehabilitation and running follow the physiotherapist's prescription, not these general rules.
