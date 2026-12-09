// samples.js — small, fully synthetic example datasets for the example buttons.
//
// All values are fabricated. There is no real, personal, or genomic data here.
// The three files share a `sample_id` column but their rows are in DIFFERENT
// orders on purpose, so merging them demonstrates the whole point of the tool:
// rows are matched by ID value, not by position.

// Made-up staff records for the everyday example. A few IDs are written differently on
// purpose (lost leading zeros, a letter O typed for a zero, lower case, a missing dash, one
// person who is not in the first file), so the Match check has something to explain.
export const STAFF_FILES = [
  {
    name: 'staff.csv',
    csv: `staff_id,name,department,start_date
EMP-0731,Ama Owusu,Finance,2016-03-14
EMP-0852,Liam Chen,Operations,2017-09-01
EMP-0964,Sofia Marin,Sales,2018-01-22
EMP-1042,Noah Patel,Engineering,2019-06-10
EMP-1107,Zainab Bello,Engineering,2019-11-04
EMP-1163,Mateo Rossi,Sales,2020-02-17
EMP-1219,Hana Sato,Finance,2020-08-03
EMP-1285,Kwame Mensah,Operations,2021-01-11
EMP-1340,Elena Novak,Support,2021-05-24
EMP-1396,Omar Haddad,Support,2022-03-07
EMP-1452,Priya Nair,Engineering,2022-10-17
EMP-1508,Lucas Meyer,Sales,2023-04-03
`,
  },
  {
    name: 'payroll.csv',
    csv: `staff_id,pay_grade,bank_details_checked
EMP-1107,Grade 6,yes
EMP-731,Grade 5,yes
EMP-1452,Grade 4,no
EMP-0964,Grade 7,yes
EMP-1O42,Grade 6,yes
EMP-1285,Grade 5,yes
EMP-852,Grade 6,yes
EMP-1508,Grade 3,no
EMP-1163,Grade 5,yes
EMP-1396,Grade 4,yes
EMP-1219,Grade 7,yes
EMP-1340,Grade 4,yes
`,
  },
  {
    name: 'training.csv',
    csv: `staff_id,course,completed_on
emp-0731,Fire safety,2024-02-12
EMP-1107,Data protection,2024-03-05
emp-0964,Fire safety,2024-02-12
EMP1163,First aid,2024-04-18
EMP-1285,Data protection,2024-03-05
emp-1340,First aid,2024-04-18
EMP-1777,Fire safety,2024-02-12
EMP1452,Data protection,2024-03-05
emp-1508,First aid,2024-04-18
EMP-0852,Fire safety,2024-02-12
EMP-1042,Data protection,2024-03-05
`,
  },
];

/** The staff example again as one Excel workbook, a sheet per file, built in the browser. */
export function staffWorkbookFile() {
  const book = XLSX.utils.book_new();
  STAFF_FILES.forEach(({ name, csv }) => {
    const sheetName = name[0].toUpperCase() + name.slice(1, -'.csv'.length); // staff.csv -> Staff
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(Papa.parse(csv.trim()).data), sheetName);
  });
  return new File([XLSX.write(book, { type: 'array', bookType: 'xlsx' })], 'staff-records.xlsx');
}

// Made up: one register kept by three people, each writing the IDs their own way (A1, 1A, 1).
// The third list has 12 twice and no 13, exactly as in the owner's example, so the app has
// something to report and nothing to guess.
export const STYLE_FILES = [
  { name: 'register.csv', csv: `ID,name
A1,Ama Owusu
A10,Liam Chen
A11,Sofia Marin
A12,Noah Patel
A13,Zainab Bello
A14,Mateo Rossi
` },
  { name: 'results.csv', csv: `ID,score
1A,71
10A,64
11A,88
12A,59
13A,93
14A,77
` },
  { name: 'attendance.csv', csv: `ID,days_present
1,18
10,20
11,17
12,19
12,16
14,20
` },
];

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
