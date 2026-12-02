import { DatasetQuestion } from "./types";

export const SAMPLE_DATASET_ID = "sample_kerala_gov_5q_v1";

export const SAMPLE_DATASET_QUESTIONS: DatasetQuestion[] = [
  {
    id: "Q001_ML",
    group_id: "GRP_INCOME_DOCS",
    question: "വരുമാന സർട്ടിഫിക്കറ്റ് ലഭിക്കാൻ ആവശ്യമായ രേഖകൾ എന്തൊക്കെയാണ്?",
    language: "Malayalam",
    category: "Income Certificate",
    reference_answer:
      "Required documents listed in the Income Certificate e-District guide (Affidavit, Salary Certificate, Ration Card, Land/Basic Tax Receipt, IT Return / Form 16, etc.).",
    expected_facts: [
      "Affidavit",
      "Ration Card",
      "Salary Certificate",
      "Tax Receipt",
    ],
    source_url: "https://edistrict.kerala.gov.in/",
    source_document: "Income Certificate",
  },
  {
    id: "Q002_MG",
    group_id: "GRP_INCOME_FEE",
    question:
      "Income certificateinu ethra feesum ethra divasam processing samayavum aanu?",
    language: "Manglish",
    category: "Income Certificate",
    reference_answer:
      "General and BPL fee details (Through Akshaya vs Portal), processing time in working days, and 1 year validity.",
    expected_facts: ["Processing time", "Validity", "General fee", "BPL fee"],
    source_url: "https://edistrict.kerala.gov.in/",
    source_document: "Income Certificate",
  },
  {
    id: "Q003_EN",
    group_id: "GRP_NATIVITY_DOCS",
    question: "Which documents are needed to apply for a Nativity Certificate?",
    language: "English",
    category: "Nativity Certificate",
    reference_answer:
      "Required documents listed in the Nativity Certificate e-District guide (Birth Certificate, Ration Card, School Certificate, School Certificate of parents, etc.).",
    expected_facts: ["Birth Certificate", "Ration Card", "School Certificate"],
    source_url: "https://edistrict.kerala.gov.in/",
    source_document: "Nativity Certificate",
  },
  {
    id: "Q004_ML",
    group_id: "GRP_BIRTH_APPLY",
    question:
      "ജനന സർട്ടിഫിക്കറ്റ് ലഭിക്കാൻ ആവശ്യമായ രേഖകളും ഫീസും എന്തൊക്കെയാണ്?",
    language: "Malayalam",
    category: "Birth Certificate",
    reference_answer:
      "Application details, required documents, and fee/processing details from the Birth Certificate document.",
    expected_facts: ["Birth Certificate details", "Required documents"],
    source_url: "",
    source_document: "Birth Certificate",
  },
  {
    id: "Q005_EN",
    group_id: "GRP_DEATH_APPLY",
    question:
      "What documents are required to obtain a Death Certificate in Kerala?",
    language: "English",
    category: "Death Certificate",
    reference_answer:
      "Required documents and details from the Death Certificate document.",
    expected_facts: ["Required documents for Death Certificate"],
    source_url: "",
    source_document: "Death Certificate",
  },
];
