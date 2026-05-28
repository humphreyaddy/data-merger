// samples.js — small, fully synthetic example datasets for the "Load example" button.
//
// All values are fabricated. There is no real, personal, or genomic data here.
// The three files share a `sample_id` column but their rows are in DIFFERENT
// orders on purpose, so merging them demonstrates the whole point of the tool:
// rows are matched by ID value, not by position.

export const SAMPLE_FILES = [
  {
    name: 'sample-metadata.csv',
    csv: `sample_id,region,collection_date,source,host
S001,North,2023-01-12,Water,Environmental
S002,East,2023-02-03,Blood,Human
S003,South,2023-02-19,Stool,Human
S004,West,2023-03-01,Soil,Environmental
S005,North,2023-03-22,Blood,Human
S006,Central,2023-04-08,Poultry,Animal
S007,East,2023-04-30,Stool,Human
S008,South,2023-05-11,Water,Environmental
S009,West,2023-05-27,Blood,Human
S010,Central,2023-06-14,Poultry,Animal
S011,North,2023-07-02,Soil,Environmental
S012,East,2023-07-25,Stool,Human
`,
  },
  {
    // Rows shuffled relative to metadata.
    name: 'sample-typing.csv',
    csv: `sample_id,sequence_type,serotype
S007,ST19,Typhimurium
S001,ST11,Enteritidis
S010,ST34,Typhimurium
S003,ST313,Typhimurium
S012,ST11,Enteritidis
S005,ST198,Kentucky
S002,ST19,Typhimurium
S009,ST34,Typhimurium
S004,ST313,Typhimurium
S011,ST198,Kentucky
S006,ST11,Enteritidis
S008,ST19,Typhimurium
`,
  },
  {
    // Rows shuffled again, and one extra ID (S013) with no metadata match,
    // so the unmatched-key reporting is visible in the example.
    name: 'sample-resistance.csv',
    csv: `sample_id,ampicillin,ciprofloxacin,tetracycline
S004,Susceptible,Susceptible,Susceptible
S011,Resistant,Susceptible,Resistant
S002,Susceptible,Susceptible,Susceptible
S008,Resistant,Resistant,Resistant
S001,Susceptible,Susceptible,Not found
S013,Resistant,Resistant,Resistant
S006,Susceptible,Susceptible,Susceptible
S012,Resistant,Susceptible,Resistant
S003,Susceptible,Susceptible,Susceptible
S009,Resistant,Resistant,Resistant
S005,Susceptible,Susceptible,Not found
S010,Susceptible,Susceptible,Susceptible
S007,Resistant,Susceptible,Resistant
`,
  },
];
