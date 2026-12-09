/** Plain-language safety and evidence text shown throughout the app. */

export const SAFETY = {
  physioReminder:
    "Follow your physiotherapist's instructions for every rehabilitation exercise and for running, including load, reps and interval length. This app records what you do; it never changes your rehabilitation.",
  neuro:
    "If you notice new, persistent or worsening symptoms such as pins and needles, numbness or weakness in the arm or hand, stop the exercise and contact your physiotherapist or GP. Don't push through them.",
  clinicalReview:
    'Stop aggravating exercises and seek clinical advice if giving way, locking or new swelling occurs. Contact your physiotherapist or GP, or NHS 111 if you can’t reach them.',
  kneeLoad: 'If gym leg work is compromising your physiotherapy, reduce the gym leg workload.',
  symmetry:
    'Symmetry is specific to each exercise and test. It is not a standalone measure of knee stability, and it is not clearance to return to sport. Interpret results with your physiotherapist.',
  acl: 'Stronger legs help you control the knee, but strengthening does not repair a ruptured ligament and does not guarantee a return to sport.',
  noEscalation:
    'The app never increases weight or difficulty for physiotherapy exercises, and never moves your running to a longer stage. You change the running stage yourself once your physiotherapist permits it.',
  running: 'Progress only when tolerated and permitted by your physiotherapist. Running remains once per week.',
  noRetest: 'The app does not recommend maximum-strength (1RM) retests. When and how to retest is your clinician’s decision.',
  notMedical:
    'Strength & Recovery is a personal logbook. It does not diagnose injuries, assess readiness for sport or replace advice from your physiotherapist, GP or surgeon.',
};

export const DATA_NOTICE =
  'Everything you enter is stored only in this browser on this device. It is not synced to your other devices or browsers, and it is deleted if you clear this site’s data or browsing data. Download a backup regularly.';

export const EVIDENCE = {
  title: 'How the training features are set up',
  source:
    'American College of Sports Medicine (2026). Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews. Medicine & Science in Sports & Exercise.',
  points: [
    'Consistency first: the 2026 ACSM position stand stresses that the programme you will keep doing matters more than a perfect one, and recommends training all major muscle groups at least twice a week.',
    'Progressive overload: double progression adds reps within a range, then offers the smallest practical load increase once every working set reaches the top of the range at the prescribed reps in reserve.',
    'Effort without failure: training to failure is not required. Each exercise has a target RIR (reps in reserve), and logging RIR lets suggestions wait until sets are controlled.',
    'Heavier work for strength: the main leg lifts use lower rep ranges (5–8) with longer rests, while accessories use moderate and higher ranges for muscle growth and endurance.',
    'Volume for muscle: the position stand suggests about 10 sets per muscle group per week for growth. Weekly sets per muscle are tracked against the planned sets in your programme.',
    'Split or full body: a 2024 meta-analysis (Ramos-Campo et al., Journal of Strength and Conditioning Research) found similar strength and muscle gains from split and full-body routines when weekly sets are equal, so the split is chosen for focus and session length. Each muscle is still trained at least twice a week, and focus days stay under about 11 sets per muscle per session, where a 2025 meta-regression (Remmert et al.) found the extra benefit levels off.',
    'Muscles that steady the knee: reviews of muscle forces at the knee find that the hamstrings and the soleus pull the shin backwards, opposing forward shear at the knee (Maniar et al., Sports Medicine, 2022). Both are trained every gym day, with hamstring and soleus endurance work on the left. Muscle strength supports the knee; it does not repair a ligament.',
    'Recovery and individualisation: rest days, sleep, energy and symptom tracking sit beside training so that you and your physiotherapist can adjust the plan to you.',
  ],
  caveat:
    'The position stand describes healthy adults. Your rehabilitation needs come first: physiotherapy exercises and running follow your physiotherapist’s prescription, not these general rules.',
};
